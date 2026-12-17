import { TRIAL_IDS, TRIALS } from '../content/trials';
import { WEAPONS, type RoundSpec, type WeaponId } from '../content/weapons';
import type { Enemy } from './entities';
import type { HardpointSnapshot, RunState } from './run';
import type { World } from './world';

/**
 * Field trials (SPEC §9.2): a depot lends a weapon the player hasn't used yet, and using it opens it.
 * The run carries what it needs (`RunState.arsenal`, `RunState.loan`), taken from the service record
 * when it starts, so the sim never reads the record. A run with no arsenal (practice, a bot's, one
 * saved before trials) has no locks and no trials: its depots sell everything.
 */

/** What the run's depots may sell, and how far along each trial is. */
export interface Arsenal {
  open: WeaponId[];
  /** Counted toward each trial's `need` so far. */
  progress: Partial<Record<WeaponId, number>>;
}

/** A weapon lent by a depot: the slot it is on, and what was there, which the depot holds. */
export interface Loan {
  weapon: WeaponId;
  slot: string;
  held: HardpointSnapshot;
}

/** The battle's count for the weapon on trial. */
export interface TrialState {
  weapon: WeaponId;
  /** The run's count as the battle began, and now. It stops at `need`. */
  from: number;
  have: number;
  need: number;
}

/** Whether the run's depots may sell a weapon: everything without an arsenal. */
export function isOpen(arsenal: Arsenal | undefined, weapon: WeaponId): boolean {
  return !arsenal || arsenal.open.includes(weapon);
}

/** The run's loan, once its trial is passed: to be kept or handed back at a depot. */
export function loanPassed(run: Pick<RunState, 'arsenal' | 'loan'>): boolean {
  return !!run.loan && isOpen(run.arsenal, run.loan.weapon);
}

/**
 * The trials a depot chooses its offer from, of the weapons `fits` allows: those of the lowest tier
 * still closed, and of those, any already begun.
 */
export function trialPool(arsenal: Arsenal, fits: (weapon: WeaponId) => boolean): WeaponId[] {
  const closed = TRIAL_IDS.filter((id) => !arsenal.open.includes(id) && fits(id));
  const tier = Math.min(...closed.map((id) => TRIALS[id]!.tier));
  const next = closed.filter((id) => TRIALS[id]!.tier === tier);
  const begun = next.filter((id) => (arsenal.progress[id] ?? 0) > 0);
  return begun.length > 0 ? begun : next;
}

/** The arsenal after `count` more toward a weapon's trial: authorized once it has what it needs. */
export function advanceTrial(arsenal: Arsenal, weapon: WeaponId, count: number): Arsenal {
  const def = TRIALS[weapon];
  if (!def || count <= 0 || arsenal.open.includes(weapon)) return arsenal;
  const have = Math.min(def.need, (arsenal.progress[weapon] ?? 0) + count);
  return { open: have >= def.need ? [...arsenal.open, weapon] : arsenal.open, progress: { ...arsenal.progress, [weapon]: have } };
}

/** The trial the run's next battle counts for: its loan's, until it is passed. */
export function battleTrial(run: RunState): { weapon: WeaponId; have: number } | null {
  if (!run.loan || !run.arsenal || loanPassed(run)) return null;
  return { weapon: run.loan.weapon, have: run.arsenal.progress[run.loan.weapon] ?? 0 };
}

export function startTrial(t: { weapon: WeaponId; have: number } | null | undefined): TrialState | null {
  const def = t && TRIALS[t.weapon];
  return t && def ? { weapon: t.weapon, from: t.have, have: t.have, need: def.need } : null;
}

/** Counts toward the battle's trial, up to its need; passing it is an event, once. */
export function countTrial(w: World, n = 1): void {
  const t = w.trial;
  if (!t || n <= 0 || t.have >= t.need) return;
  t.have = Math.min(t.need, t.have + n);
  if (t.have >= t.need) w.events.push({ type: 'trialPassed', weapon: t.weapon });
}

/** Whether a round is one the weapon on trial fires. */
function fromTrial(w: World, spec: RoundSpec): boolean {
  if (!w.trial) return false;
  const weapon = WEAPONS[w.trial.weapon];
  return spec === weapon.projectile || Object.values(weapon.shells ?? {}).includes(spec as never);
}

const goalOf = (w: World) => (w.trial ? TRIALS[w.trial.weapon]!.goal : null);

/** A round destroyed a unit. */
export function trialKill(w: World, e: Enemy, spec: RoundSpec): void {
  const goal = goalOf(w);
  if (goal?.counts !== 'kills' || !fromTrial(w, spec)) return;
  const any = !goal.classes && !goal.kinds;
  if (any || goal.classes?.includes(e.def.targetClass) || goal.kinds?.includes(e.def.id)) countTrial(w);
}

/** One shot struck this many units (a slug's line, a bolt's leaps). */
export function trialShot(w: World, spec: RoundSpec, struck: number): void {
  const goal = goalOf(w);
  if (goal?.counts === 'multiHits' && struck >= goal.units && fromTrial(w, spec)) countTrial(w);
}

/** A round set this many units burning that weren't. */
export function trialLit(w: World, spec: RoundSpec, lit: number): void {
  if (goalOf(w)?.counts === 'lit' && fromTrial(w, spec)) countTrial(w, lit);
}

/** A pulse caught this many vehicles. */
export function trialPulse(w: World, weapon: WeaponId, caught: number): void {
  if (goalOf(w)?.counts === 'stunned' && w.trial!.weapon === weapon) countTrial(w, caught);
}
