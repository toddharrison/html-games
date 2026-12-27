import { CHASSIS, type ChassisDef, type ChassisId } from '../content/chassis';
import { COMMENDATION_IDS, COMMENDATIONS, type CommendationGoal, type CommendationId, type Unlock } from '../content/commendations';
import { DIFFICULTIES, DIFFICULTY_IDS, type DifficultyId } from '../content/difficulties';
import { DIRECTIVES, NO_EXTRACTION, type DirectiveId } from '../content/directives';
import type { EnemyId } from '../content/enemies';
import type { BattleModeId } from '../content/modes';
import { RECOGNITION, RECORD_KINDS, type RecordKind } from '../content/recognition';
import { OPEN_WEAPONS, TRIAL_IDS, TRIALS } from '../content/trials';
import { ENCOUNTER } from '../content/tuning';
import { WEAPONS, type WeaponId } from '../content/weapons';
import type { RunOutcome } from './run';
import type { ScoreEntry } from './scores';
import type { Arsenal } from './trials';

/**
 * The service record (SPEC §9.1): what the machine's file holds across runs, and the rules that
 * fill it. The kinds of enemy identified, how many of each have been destroyed, the counts the
 * commendations' deeds ask for (`content/commendations.ts`), and the commendations earned. Plain
 * data and pure functions: the save is `save/record.ts`, the page's copy `scenes/record.ts`.
 *
 * **What counts:** a sighting counts wherever it happens, but only at Normal or harder (`IDENTIFIES`).
 * Everything else, and every commendation, counts only in a real run (`applyDeed`'s `real`): not a
 * practice run, the title's preview, or a bot's run.
 */

/** Directives complete at one run length and difficulty: enough to judge any commendation's goal later. */
export interface Completions {
  directive: DirectiveId;
  sectors: number;
  difficulty: DifficultyId;
  runs: number;
}

export interface ServiceRecord {
  /** Kinds identified, in the order they were. */
  seen: RecordKind[];
  /** Enemies destroyed, by kind. */
  kills: Partial<Record<RecordKind, number>>;
  /** Battles won: all of them, and by mode (the battles an old save is credited with have no mode). */
  battles: number;
  battlesIn: Partial<Record<BattleModeId, number>>;
  /** Sector objectives taken. */
  objectives: number;
  /** The most enemies one reactor detonation has destroyed. */
  bestBlast: number;
  /** The farthest sector a run has reached (1-based; 0: none yet). */
  deepest: number;
  /** Runs that ended, however they ended. */
  runs: number;
  /** Directives complete, by Directive, run length, and difficulty. */
  complete: Completions[];
  /** Commendations earned, in the order they were. `run`: the seed of the run that earned it; null for one credited from an old save or granted by a dev switch. */
  earned: { id: CommendationId; run: number | null }[];
  /** What has been counted toward each field trial (SPEC §9.2). */
  trials: Partial<Record<WeaponId, number>>;
  /** Weapons whose trial was passed, in the order they were; `run` as in `earned`. */
  authorized: { id: WeaponId; run: number | null }[];
  /** How many kinds, commendations, and weapons authorized the record held when it was last opened; null: never opened. */
  viewed: { kinds: number; earned: number; weapons: number } | null;
  /** How many times the record has been erased. Of two copies, the one erased more often is the later one, and the other is void (`mergeRecords`). */
  erased: number;
}

export function emptyRecord(): ServiceRecord {
  return { seen: [], kills: {}, battles: 0, battlesIn: {}, objectives: 0, bestBlast: 0, deepest: 0, runs: 0, complete: [], earned: [], trials: {}, authorized: [], viewed: null, erased: 0 };
}

/** Something that happened, for the record. */
export type Deed =
  /** Kinds that came into view, in a battle at this difficulty. */
  | { kind: 'sighted'; kinds: readonly RecordKind[]; difficulty: DifficultyId }
  | { kind: 'kills'; byKind: Partial<Record<RecordKind, number>> }
  /** A battle won (the extraction line reached). `taken`: it was a sector's objective, and taken. */
  | { kind: 'battleWon'; mode: BattleModeId; taken: boolean }
  /** The reactor went up and took `kills` enemies with it. */
  | { kind: 'detonation'; kills: number }
  /** The run reached this sector (1-based). */
  | { kind: 'sectorReached'; sector: number }
  /** The run is over. `sectors`: its length. */
  | { kind: 'runEnded'; outcome: RunOutcome; directive: DirectiveId; sectors: number; difficulty: DifficultyId }
  /** A battle counted this many toward a weapon's field trial (SPEC §9.2). */
  | { kind: 'trial'; weapon: WeaponId; count: number }
  /** An endless run is over (SPEC §3.2): a run finished, never a Directive complete. */
  | { kind: 'endlessEnded' };

/**
 * The difficulties a sighting identifies a kind at (SPEC §9.1; the user, Dec 15: "only normal should
 * give credit for discoveries"): Normal and harder. On Easy nothing is identified.
 */
export const IDENTIFIES: Record<DifficultyId, boolean> = { easy: false, normal: true, hard: true, veryHard: true, impossible: true };

/**
 * An endless run's battle threat from which a sighting identifies (SPEC §3.2: "once the ramp has
 * passed what Normal's first sector buys"): the opening battle's threat at the easiest difficulty
 * that identifies (`IDENTIFIES`: Normal), from the tables (7 × 0.925 = 6.475).
 */
export const IDENTIFY_THREAT = ENCOUNTER.baseThreat * DIFFICULTIES[DIFFICULTY_IDS.find((d) => IDENTIFIES[d])!].threat;

/**
 * The record after `deed`, and the commendations it earned. `real`: the run the deed comes from (its
 * seed) when that is a real run, null otherwise. Without a real run only a sighting changes the
 * record and nothing is earned. With one, every commendation whose deed now holds is earned,
 * stamped with that run, and returned once (one whose deed came to hold through a sighting outside a
 * real run is earned here, at the next real deed). A deed that changes nothing returns `record` itself.
 */
export function applyDeed(record: ServiceRecord, deed: Deed, real: { run: number } | null): { record: ServiceRecord; earned: CommendationId[] } {
  const next = real || deed.kind === 'sighted' ? count(record, deed, real) : record;
  if (!real) return { record: next, earned: [] };
  const earned = COMMENDATION_IDS.filter((id) => !isEarned(next, id) && holds(next, COMMENDATIONS[id].goal));
  if (earned.length === 0) return { record: next, earned };
  return { record: { ...next, earned: [...next.earned, ...earned.map((id) => ({ id, run: real.run }))] }, earned };
}

function count(r: ServiceRecord, deed: Deed, real: { run: number } | null): ServiceRecord {
  switch (deed.kind) {
    case 'sighted':
      return IDENTIFIES[deed.difficulty] ? identify(r, deed.kinds) : r;
    case 'kills': {
      const fell = (Object.entries(deed.byKind) as [RecordKind, number][]).filter(([, n]) => n > 0);
      if (fell.length === 0) return r;
      const kills = { ...r.kills };
      for (const [kind, n] of fell) kills[kind] = (kills[kind] ?? 0) + n;
      return { ...r, kills };
    }
    case 'battleWon':
      return { ...r, battles: r.battles + 1, battlesIn: { ...r.battlesIn, [deed.mode]: (r.battlesIn[deed.mode] ?? 0) + 1 }, objectives: r.objectives + (deed.taken ? 1 : 0) };
    case 'detonation':
      return deed.kills > r.bestBlast ? { ...r, bestBlast: deed.kills } : r;
    case 'sectorReached':
      return deed.sector > r.deepest ? { ...r, deepest: deed.sector } : r;
    case 'runEnded':
      return { ...r, runs: r.runs + 1, complete: deed.outcome === 'won' ? withCompletion(r.complete, deed) : r.complete };
    case 'endlessEnded':
      return { ...r, runs: r.runs + 1 };
    case 'trial': {
      const def = TRIALS[deed.weapon];
      if (!def || deed.count <= 0 || isAuthorized(r, deed.weapon)) return r;
      const have = Math.min(def.need, (r.trials[deed.weapon] ?? 0) + deed.count);
      return {
        ...r,
        trials: { ...r.trials, [deed.weapon]: have },
        authorized: have >= def.need ? [...r.authorized, { id: deed.weapon, run: real?.run ?? null }] : r.authorized,
      };
    }
  }
}

/** The record with these kinds identified (those it hasn't yet, in order). */
function identify(r: ServiceRecord, kinds: readonly RecordKind[]): ServiceRecord {
  const fresh = [...new Set(kinds)].filter((k) => !r.seen.includes(k));
  return fresh.length > 0 ? { ...r, seen: [...r.seen, ...fresh] } : r;
}

function sameCompletion(c: Completions, d: { directive: DirectiveId; sectors: number; difficulty: DifficultyId }): boolean {
  return c.directive === d.directive && c.sectors === d.sectors && c.difficulty === d.difficulty;
}

function withCompletion(rows: readonly Completions[], won: { directive: DirectiveId; sectors: number; difficulty: DifficultyId }): Completions[] {
  const same = (c: Completions) => sameCompletion(c, won);
  if (rows.some(same)) return rows.map((c) => (same(c) ? { ...c, runs: c.runs + 1 } : c));
  return [...rows, { directive: won.directive, sectors: won.sectors, difficulty: won.difficulty, runs: 1 }];
}

/** How many of what a goal counts the record holds. */
function tally(r: ServiceRecord, goal: CommendationGoal): number {
  switch (goal.counts) {
    case 'battles':
      return goal.mode ? (r.battlesIn[goal.mode] ?? 0) : r.battles;
    case 'objectives':
      return r.objectives;
    case 'kinds': {
      const of = kindsOf(goal);
      return r.seen.filter((k) => of.includes(k)).length;
    }
    case 'kills':
      return goal.kind ? killsOf(r, goal.kind) : recordTotals(r).destroyed;
    case 'blast':
      return r.bestBlast;
    case 'sector':
      return r.deepest;
    case 'directives':
      return r.complete
        .filter((c) => (!goal.directive || c.directive === goal.directive) && c.sectors >= (goal.minSectors ?? 0) && (!goal.minDifficulty || DIFFICULTY_IDS.indexOf(c.difficulty) >= DIFFICULTY_IDS.indexOf(goal.minDifficulty)))
        .reduce((sum, c) => sum + c.runs, 0);
  }
}

/** The kinds a goal that counts kinds counts: one of Recognition's groups, or every kind. */
function kindsOf(goal: Extract<CommendationGoal, { counts: 'kinds' }>): readonly RecordKind[] {
  return goal.group ? RECOGNITION.find((g) => g.id === goal.group)!.kinds : RECORD_KINDS;
}

function needOf(goal: CommendationGoal): number {
  return goal.need !== 'all' ? goal.need : goal.counts === 'kinds' ? kindsOf(goal).length : RECORD_KINDS.length;
}

function holds(r: ServiceRecord, goal: CommendationGoal): boolean {
  return tally(r, goal) >= needOf(goal);
}

export function isEarned(record: ServiceRecord, id: CommendationId): boolean {
  return record.earned.some((e) => e.id === id);
}

/**
 * How far along a commendation is, where its deed is a count ("4 of 10"); null where it isn't (one
 * of something, or a sector reached). `have` stops at `need`, and is `need` for one earned. Parting
 * gift's is the best single detonation so far.
 */
export function progressOf(record: ServiceRecord, id: CommendationId): { have: number; need: number } | null {
  const goal = COMMENDATIONS[id].goal;
  const need = needOf(goal);
  if (goal.counts === 'sector' || need <= 1) return null;
  return { have: isEarned(record, id) ? need : Math.min(need, tally(record, goal)), need };
}

/**
 * What keeps a hull, a Directive, a difficulty, a run length, or No extraction out of the run setup: the commendation that opens
 * it, and the line that says so. Null when it's open (nothing locks it, its commendation is earned, or it is `released`).
 * A choice held back (`held`) is locked whatever is earned, unless its commendation is `released`: by a dev switch, or
 * with every lock open (SPEC §9.1 "The secret phrase"), when the page releases every commendation and nothing here is locked.
 */
export function lockFor(record: ServiceRecord, choice: Unlock, released: readonly CommendationId[] = []): { commendation: CommendationId; line: string } | null {
  // Each is one key and its value.
  const is = (u: Unlock | null | undefined) => JSON.stringify(u) === JSON.stringify(choice);
  const held = COMMENDATION_IDS.find((c) => is(COMMENDATIONS[c].held));
  if (held) return released.includes(held) ? null : { commendation: held, line: 'Locked. Not yet authorized.' };
  const id = COMMENDATION_IDS.find((c) => is(COMMENDATIONS[c].authorizes));
  if (!id || isEarned(record, id) || released.includes(id)) return null;
  const progress = progressOf(record, id);
  return { commendation: id, line: `Locked. ${COMMENDATIONS[id].deed}${progress ? `: ${progress.have} of ${progress.need}` : ''}.` };
}

const NUMBER_WORDS = ['zero', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine'];

/** What a commendation opens, by name: "Skimmer hull", "Interdiction Directive", "Hard difficulty", "five-sector runs", "No extraction". */
export function unlockName(opens: Unlock): string {
  if ('noExtraction' in opens) return NO_EXTRACTION.name;
  if ('hull' in opens) return `${CHASSIS[opens.hull].name} hull`;
  if ('directive' in opens) return `${DIRECTIVES[opens.directive].name} Directive`;
  if ('difficulty' in opens) return `${DIFFICULTIES[opens.difficulty].name} difficulty`;
  return `${NUMBER_WORDS[opens.sectors] ?? opens.sectors}-sector runs`;
}

/** What a commendation opened, as the banner and the record say it: "Skimmer hull authorized", "Five-sector runs authorized". */
export function authorizedLine(opens: Unlock): string {
  const name = unlockName(opens);
  return `${name[0]!.toUpperCase()}${name.slice(1)} authorized`;
}

/** A commendation earned, as the banner calls it: its name, over what it opens (or, when it opens nothing, its deed). */
export function announceLines(id: CommendationId): [string, string] {
  const def = COMMENDATIONS[id];
  return [`Commendation: ${def.name}`, def.authorizes ? authorizedLine(def.authorizes) : def.deed];
}

export function isSeen(record: ServiceRecord, kind: RecordKind): boolean {
  return record.seen.includes(kind);
}

export function killsOf(record: ServiceRecord, kind: RecordKind): number {
  return record.kills[kind] ?? 0;
}

/** The page's count: "Identified `have` of `of`". */
export function identified(record: ServiceRecord): { have: number; of: number } {
  return { have: record.seen.length, of: RECORD_KINDS.length };
}

/** Whether a weapon's field trial has been passed (a hull's own guns are open another way: `arsenalOf`). */
export function isAuthorized(record: ServiceRecord, weapon: WeaponId): boolean {
  return record.authorized.some((a) => a.id === weapon);
}

/** The guns a hull brings (SPEC §9.2): those it starts with, and any it once started with. */
function hullGuns(c: ChassisDef): WeaponId[] {
  return [...Object.values(c.loadout), ...(c.authorizes ?? [])];
}

/**
 * What a new run's depots may sell, and the trials begun (SPEC §9.2): the weapons open from the
 * start, those whose trial was passed, and the guns every hull the record has open comes with.
 * `everything`: every lock open (SPEC §9.1 "The secret phrase"), and with it every weapon a field
 * trial would authorize; what has been counted toward each trial is the record's all the same.
 */
export function arsenalOf(record: ServiceRecord, everything = false): Arsenal {
  const hulls = Object.values(CHASSIS).filter((c) => !lockFor(record, { hull: c.id }));
  const open = new Set<WeaponId>([...OPEN_WEAPONS, ...record.authorized.map((a) => a.id), ...hulls.flatMap(hullGuns), ...(everything ? TRIAL_IDS : [])]);
  return { open: [...open], progress: { ...record.trials } };
}

/**
 * A run under way's arsenal as it is picked up again (SPEC §9.1 "The secret phrase"), so its next
 * depot goes by the locks as they stand. With every lock open (`everything`), every weapon a field
 * trial would authorize is open too. With them back as earned, a trial weapon stays open only where
 * the record has it open now (`arsenalOf`), the run's own hull came with it, or the run passed its
 * trial. What has been counted toward each trial is never touched, so a trial opened this way and
 * closed again is as far along as it was. The same arsenal back when nothing changes.
 */
export function resumedArsenal(arsenal: Arsenal, record: ServiceRecord, hull: ChassisId, everything: boolean): Arsenal {
  const earned = new Set<WeaponId>([...arsenalOf(record, everything).open, ...hullGuns(CHASSIS[hull])]);
  const passed = (w: WeaponId) => (arsenal.progress[w] ?? 0) >= (TRIALS[w]?.need ?? Infinity);
  const open = [...arsenal.open.filter((w) => !TRIALS[w] || earned.has(w) || passed(w)), ...(everything ? TRIAL_IDS.filter((w) => !arsenal.open.includes(w)) : [])];
  // It only takes away (closed) or only adds (open): the same length is the same list.
  return open.length === arsenal.open.length ? arsenal : { ...arsenal, open };
}

/** The weapons the run with this seed had authorized, in the order it did. */
export function authorizedInRun(record: ServiceRecord, run: number): WeaponId[] {
  return record.authorized.filter((a) => a.run === run).map((a) => a.id);
}

/** A field trial passed, as the banner calls it. */
export function trialLines(weapon: WeaponId): [string, string] {
  return ['Field trial passed', `${WEAPONS[weapon].name} authorized`];
}

/** The header's totals. */
export function recordTotals(record: ServiceRecord): { runsFinished: number; directivesComplete: number; destroyed: number } {
  return {
    runsFinished: record.runs,
    directivesComplete: record.complete.reduce((sum, c) => sum + c.runs, 0),
    destroyed: Object.values(record.kills).reduce((sum, n) => sum + n, 0),
  };
}

/** What the run with this seed earned, in the order it did. */
export function earnedInRun(record: ServiceRecord, run: number): CommendationId[] {
  return record.earned.filter((e) => e.run === run).map((e) => e.id);
}

/** Something is new since the record was last opened: a kind identified, a commendation earned. A record never opened is new. */
export function hasNews(record: ServiceRecord): boolean {
  return !record.viewed || record.seen.length > record.viewed.kinds || record.earned.length > record.viewed.earned || record.authorized.length > record.viewed.weapons;
}

export function markViewed(record: ServiceRecord): ServiceRecord {
  return { ...record, viewed: { kinds: record.seen.length, earned: record.earned.length, weapons: record.authorized.length } };
}

/**
 * What a browser's old saves prove, and nothing more (SPEC §9.1 "A browser that has played before").
 * Every discovered kind is identified. A score entry is a real run that ended, and shows:
 * - how far it got: the sector reached, and a battle won for every sector behind it (a sector is
 *   left only by extracting from its objective battle);
 * - a run that wasn't destroyed extracted from its last battle too, one more battle won;
 * - a won run took its last objective and completed its Directive, at its length and difficulty.
 * Whether the earlier objectives were taken, which modes were fought, and what was destroyed were
 * never kept: kills start at zero and no battle has a mode. The commendations those counts earn are
 * credited with no run.
 */
export function creditFromOldSaves(discovered: readonly EnemyId[], scores: readonly ScoreEntry[]): ServiceRecord {
  let r = identify(emptyRecord(), discovered.filter((k) => RECORD_KINDS.includes(k)));
  for (const e of scores) {
    const sectors = Math.max(1, Math.floor(e.sectors));
    const reached = Math.min(sectors, Math.max(1, Math.floor(e.reached)));
    const won = e.outcome === 'won';
    r = {
      ...r,
      runs: r.runs + 1,
      deepest: Math.max(r.deepest, reached),
      battles: r.battles + reached - 1 + (e.outcome === 'destroyed' ? 0 : 1),
      objectives: r.objectives + (won ? 1 : 0),
      complete: won ? withCompletion(r.complete, { directive: e.directive, sectors, difficulty: e.difficulty }) : r.complete,
    };
  }
  return { ...r, earned: COMMENDATION_IDS.filter((id) => holds(r, COMMENDATIONS[id].goal)).map((id) => ({ id, run: null })) };
}

/**
 * The record as it loads, with every commendation its counts already prove credited, with no run (the
 * user, Dec 27, 2026: "credit commendations on load"): one added to the table after its deed was done is
 * open at once. Only real runs fill those counts, but a sighting counts outside one too, so a goal that
 * counts kinds still waits for the next real deed (`applyDeed`). The same record back when nothing is new.
 */
export function creditProven(record: ServiceRecord): ServiceRecord {
  const proven = COMMENDATION_IDS.filter((id) => COMMENDATIONS[id].goal.counts !== 'kinds' && !isEarned(record, id) && holds(record, COMMENDATIONS[id].goal));
  return proven.length === 0 ? record : { ...record, earned: [...record.earned, ...proven.map((id) => ({ id, run: null }))] };
}

/** Dev: every kind identified, every commendation earned, and every weapon authorized, over what the record holds. */
export function withEverything(record: ServiceRecord): ServiceRecord {
  const r = COMMENDATION_IDS.reduce((x, id) => withCommendation(x, id, true), identify(record, RECORD_KINDS));
  return TRIAL_IDS.reduce((x, id) => withWeapon(x, id, true), r);
}

/** Dev: the record with one weapon authorized (no run), or back on trial with nothing counted. */
export function withWeapon(record: ServiceRecord, id: WeaponId, on: boolean): ServiceRecord {
  if (on) return isAuthorized(record, id) ? record : { ...record, authorized: [...record.authorized, { id, run: null }] };
  const { [id]: _, ...trials } = record.trials;
  return { ...record, trials, authorized: record.authorized.filter((a) => a.id !== id) };
}

/** Dev: the record with one commendation granted (no run) or taken back. Its counts stay as they are. */
export function withCommendation(record: ServiceRecord, id: CommendationId, on: boolean): ServiceRecord {
  if (on === isEarned(record, id)) return record;
  return { ...record, earned: on ? [...record.earned, { id, run: null }] : record.earned.filter((e) => e.id !== id) };
}

/**
 * The record erased (SPEC §9.1 "Starting over"): empty, and one erasure later than `record`, so no
 * older copy can be merged back into it. It reads as opened: the player erased it from its own screen.
 */
export function erasedRecord(record: ServiceRecord): ServiceRecord {
  return { ...markViewed(emptyRecord()), erased: record.erased + 1 };
}

/**
 * Two copies of the record as one (the stored one and a page's, which another tab may have moved on
 * from): every kind either has seen, every commendation either has earned (`a`'s stamp where both
 * have it), and the larger of each count. A copy erased more often than the other is the later one
 * and is returned as it is: what the other holds was erased.
 */
export function mergeRecords(a: ServiceRecord, b: ServiceRecord): ServiceRecord {
  if (a.erased !== b.erased) return a.erased > b.erased ? a : b;
  const larger = <K extends string>(x: Partial<Record<K, number>>, y: Partial<Record<K, number>>): Partial<Record<K, number>> => {
    const out = { ...x };
    for (const k of Object.keys(y) as K[]) out[k] = Math.max(out[k] ?? 0, y[k] ?? 0);
    return out;
  };
  return {
    seen: [...a.seen, ...b.seen.filter((k) => !a.seen.includes(k))],
    kills: larger(a.kills, b.kills),
    battles: Math.max(a.battles, b.battles),
    battlesIn: larger(a.battlesIn, b.battlesIn),
    objectives: Math.max(a.objectives, b.objectives),
    bestBlast: Math.max(a.bestBlast, b.bestBlast),
    deepest: Math.max(a.deepest, b.deepest),
    runs: Math.max(a.runs, b.runs),
    complete: [
      ...a.complete.map((c) => ({ ...c, runs: Math.max(c.runs, b.complete.find((d) => sameCompletion(c, d))?.runs ?? 0) })),
      ...b.complete.filter((d) => !a.complete.some((c) => sameCompletion(c, d))),
    ],
    earned: [...a.earned, ...b.earned.filter((e) => !isEarned(a, e.id))],
    trials: larger(a.trials, b.trials),
    authorized: [...a.authorized, ...b.authorized.filter((x) => !isAuthorized(a, x.id))],
    viewed: a.viewed && b.viewed ? { kinds: Math.max(a.viewed.kinds, b.viewed.kinds), earned: Math.max(a.viewed.earned, b.viewed.earned), weapons: Math.max(a.viewed.weapons, b.viewed.weapons) } : (a.viewed ?? b.viewed),
    erased: a.erased,
  };
}
