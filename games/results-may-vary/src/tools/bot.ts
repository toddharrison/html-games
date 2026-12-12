// The bot (SPEC 18.9): plays whole runs through commands as a player's clicks would (tools/play.ts records each
// one the sim takes), so a run replays from its seed and record to the same state. It walks by `goto`, works the
// workbench, the console, and the bed by `use`, and does everything else with the sheets' and the hand's commands.
// It never writes state.
//
// Two modes. **Learning** knows what a player may: `known`, and what the screens may read (docs/features/05-hook.md);
// a kind's principle or modifier only once its page inks. It never reads the laws (tests/bot.test.ts checks that
// every read of them made from tools/ in a learning run is none). **Told** is handed the cores' principles and the
// modifiers (`laws.cores`, `laws.mods`) once, at the start, and uses them to pick doses, cores, and weapons; it never
// reads `laws.flaws`, so it still meets every flaw.
//
// The plan, the same in both: ink each core kind in the cabinet with a bare ray, in the cabinet's order, then each
// modifier kind on a ray of an inked core. A kind is tried on the caught animal, then the rats, then (a riskier
// trial) the applicant, until one sign has shown three times on two kinds (SPEC 11.5); a kind of subject that shows
// nothing at a dose twice is tried a dose higher. A kind is given up after `CAP` trials or when no subject can show
// it. Devices are swapped through the bench; one whose kinds are needed for a build is taken apart.
//
// Policies (SPEC 18.9) decide the riskier uses: firing from the hand at anything other than a test (here, a body
// that goes for the applicant), a trial on the applicant, and the caught animal above dose 1. **Careful** does them
// only with a device whose every kind is inked and which has shown no flaw in five uses; **bold** once each of its
// kinds has shown a sign; **reckless** with anything it builds. Without one, the applicant runs up the highest ladder.
//
// The day: to bed at 22:00 (or when badly hurt), up at 06:00; no fever begun after 20:00, nothing after 21:00. A run
// ends when the applicant is killed, when no station has been reached for a game day (stuck), or at `days`.

import type { ModifierId } from '../content/modifiers.ts';
import { PRINCIPLES, type PrincipleId } from '../content/principles.ts';
import { PRINCIPLE_SIGNS } from '../content/signs.ts';
import { SPECIES, type SpeciesId } from '../content/species.ts';
import { feetCell, type Body } from '../sim/body.ts';
import { TICKS_PER_DAY, TICKS_PER_HOUR, timeOf } from '../sim/clock.ts';
import { harmState, lying } from '../sim/harm.ts';
import { deviceOf } from '../sim/hook/bench.ts';
import { targetLoses } from '../sim/hook/effect.ts';
import { inkedAs, pageOf } from '../sim/hook/notebook.ts';
import type { Device, Trial } from '../sim/hook/types.ts';
import { foeOf, ownMind } from '../sim/minds.ts';
import { newGame } from '../sim/newGame.ts';
import { deviceInHand } from '../sim/scientist.ts';
import type { GameState, Recorded } from '../sim/state.ts';
import { hashState, step } from '../sim/step.ts';
import { player, topLadder, type Player } from './play.ts';
import { cabinet } from './pinRules.ts';
import type { Pin } from './pins.ts';

export type BotMode = 'learning' | 'told';
export type BotPolicy = 'careful' | 'bold' | 'reckless';
export const MODES: readonly BotMode[] = ['learning', 'told'];
export const POLICIES: readonly BotPolicy[] = ['careful', 'bold', 'reckless'];
/** The pins the bot plays (`npm run bot`): one deal each (tools/pinRules.ts). */
export const BOT_PINS: readonly Pin[] = ['scaleCores', 'eyeCore', 'temperCore', 'swapCore', 'harmCore', 'mendCore', 'stillCore', 'amplify', 'invert', 'watchedMod'];
/** The day limit `npm run bot` plays to. */
export const BOT_DAYS = 10;

export interface BotOptions {
  mode: BotMode;
  policy: BotPolicy;
  /** The run stops at the end of this day if it hasn't ended. */
  days: number;
}

/** Killed (`GameState.ending`), stuck (no station reached for a game day), or still going at the day limit. */
export type Ended = 'killed' | 'stuck' | 'going';

export interface Inked {
  /** What the page inked as: a principle or a modifier. */
  as: string;
  role: 'core' | 'modifier';
  day: number;
  /** The trials that counted for the page (it was the device's one uninked kind) up to its ink, by kind of subject. */
  trials: Partial<Record<SpeciesId, number>>;
}

export interface BotRun {
  seed: string;
  o: BotOptions;
  ended: Ended;
  /** The tick it ended or stopped at. */
  tick: number;
  hash: string;
  recorded: Recorded[];
  /** What the cabinet held at the start, by principle and modifier (read from the laws, for the report). */
  cabinet: { cores: PrincipleId[]; mods: ModifierId[] };
  inked: Inked[];
  /** Every trial by kind of subject; a use at a cell or a door is `cell`. */
  trials: Partial<Record<SpeciesId | 'cell', number>>;
  /** Rats dead, and rats out of the rack and not dead (loose). */
  rats: { dead: number; lost: number };
  /** Tests gone wrong (SPEC 11.8): breakouts, a body going for the applicant, kickbacks, the applicant swapped. */
  wrong: { breakouts: number; attacked: number; kickbacks: number; swaps: number };
}

/** Trials given to one kind before it is given up: a core, a modifier. */
const CAP = { core: 10, modifier: 8 } as const;
/** Trials with no sign at one dose before a kind of subject is tried a dose higher (the applicant: one). */
const BLANKS = 2;
/** Steps toward a trial (walks, swaps of device, recharges) before a kind is given up as out of reach. */
const STALLS = 30;
const HOUR = TICKS_PER_HOUR;
/** The kinds of subject: rats, the caught animal, the applicant. */
const SUBJECTS: readonly SpeciesId[] = ['rat', 'boar', 'human'];
/** Principles a told bot will fire at a body that goes for the applicant: they stop it or harm it. */
const STOPS: readonly PrincipleId[] = ['shrink', 'slow', 'wither', 'freeze', 'set', 'spark', 'drain', 'pacify'];
/** Modifiers a told bot watches for (their sign comes later, at the console). */
const WATCHED: readonly ModifierId[] = ['delay', 'fix', 'fade'];

/** A run of the bot on a seed. */
export function playBot(seed: string, o: BotOptions): BotRun {
  const p = player(newGame({ seed, applicant: '' }));
  const { ended, swaps } = drive(p, o);
  return summarise(seed, o, p, ended, swaps);
}

/** Thrown out of a wait when the bot must decide afresh: a body goes for it, it is swapped or down, the run is over. */
class Interrupt extends Error {}

interface Goal {
  kind: string;
  role: 'core' | 'modifier';
  /** A modifier's: the inked core kind it is tried on, once chosen. */
  core: string | null;
  tries: number;
  /** Attempts that came to nothing (a refusal, a walk cut short) since the last trial. */
  stalls: number;
  /** Per kind of subject: the dose it is tried at, trials at it with no sign, and given up on. */
  on: Record<SpeciesId, { dose: 1 | 2 | 3; blank: number; out: boolean }>;
  done: boolean;
}

/** A trial to run: on a body in the chamber, or on the applicant from the hand. */
type Pick = { species: SpeciesId; body: Body | null; dose: 1 | 2 | 3 };

/**
 * Play a run from the player's state to its end or the day limit. Exported for the test that the learning bot
 * never reads the laws; `playBot` is the way in.
 */
export function drive(p: Player, o: BotOptions): { ended: Ended; swaps: number } {
  const s = p.s;
  const limit = o.days * TICKS_PER_DAY;
  /** Told: each kind's principle or modifier, handed over once. Learning: nothing. */
  const deal: Record<string, PrincipleId | ModifierId> | null = o.mode === 'told' ? handed(s) : null;
  const goals: Goal[] = s.hook.stock
    .map((st): Goal => ({ kind: st.kind, role: pageOf(s.known, st.kind)!.role, core: null, tries: 0, stalls: 0, on: { rat: blank(), boar: blank(), human: blank() }, done: false }))
    .sort((a, b) => (a.role === b.role ? 0 : a.role === 'core' ? -1 : 1))
    // Told skips what can't ink in this build: mend on subjects that aren't hurt, kin (one kind near).
    .filter((g) => !deal || (deal[g.kind] !== 'mend' && deal[g.kind] !== 'kin'));
  for (const g of goals) if (g.role === 'core') startDoses(g);
  /** Bodies a load refused: not tried again. */
  const unloadable: number[] = [];
  let swaps = 0;
  let swapped = false;
  let blockedSince: number | null = null;
  let stuck = false;

  const me = () => s.bodies[s.scientist.body]!;
  const fixture = (kind: string) => s.fixtures.find((f) => f.kind === kind && f.use)!;
  const inHand = () => deviceOf(s, deviceInHand(s.scientist));
  const held = (kind: string) => s.hook.stock.find((x) => x.kind === kind)?.n ?? 0;
  const hour = () => timeOf(s.tick).hour;
  const night = () => hour() >= 22 || hour() < 6;
  const signed = (kind: string) => pageOf(s.known, kind)!.tallies.some((t) => t.sign !== null);

  /** A body that goes for the one the applicant drives. */
  function threat(): Body | null {
    const d = me();
    return s.bodies.find((b) => ownMind(s, b) && foeOf(s, b, false)?.id === d.id) ?? null;
  }

  function tick(): void {
    step(s);
    const now = s.scientist.body !== 0;
    if (now && !swapped) swaps++;
    swapped = now;
  }

  /** Step until `done` (true) or `max` ticks (false). Throws `Interrupt` if the run ends or the bot must decide afresh. */
  function wait(done: () => boolean, max: number, calm = false): boolean {
    const end = s.tick + max;
    while (!done()) {
      if (s.ending || s.tick >= limit) throw new Interrupt();
      if (s.tick >= end) return false;
      tick();
      if (s.scientist.body !== 0 || lying(me()) || (!calm && threat())) throw new Interrupt();
    }
    return true;
  }

  /** Step until `done`, the run's end, or the day limit, whatever happens. */
  function idle(done: () => boolean): void {
    while (!done() && !s.ending && s.tick < limit) tick();
  }

  const pass = (n: number) => {
    const end = s.tick + n;
    idle(() => s.tick >= end);
  };

  /** A station refused or not reached: an hour lost, and a game day of it is stuck. */
  function blocked(): false {
    blockedSince ??= s.tick;
    if (s.tick - blockedSince >= TICKS_PER_DAY) stuck = true;
    else pass(HOUR);
    return false;
  }

  /** Walk to a station and work it (`goto` with `use`). */
  function at(kind: 'workbench' | 'console'): boolean {
    const f = fixture(kind);
    if (s.scientist.at === f.id) return true;
    if (!p.issue({ c: 'goto', x: f.use!.x, y: f.use!.y, use: f.id })) return blocked();
    wait(() => s.scientist.at === f.id || s.scientist.walk === null, TICKS_PER_DAY);
    if (s.scientist.at !== f.id) return blocked();
    blockedSince = null;
    return true;
  }

  // --- The policies ---------------------------------------------------------------------------------------------

  /** May the bot make a riskier use of this device (see the header)? */
  function mayRisk(d: Device): boolean {
    const kinds = [d.core, ...d.mods];
    if (o.policy === 'reckless') return true;
    if (o.policy === 'bold') return kinds.every((k) => inkedAs(s.known, k) !== null || signed(k));
    const page = s.known.devices.find((x) => x.n === d.n);
    return kinds.every((k) => inkedAs(s.known, k) !== null) && !!page && page.trials.length >= 5 && page.flaws.length === 0;
  }

  // --- The day ----------------------------------------------------------------------------------------------------

  function sleep(): void {
    const bed = fixture('bed');
    if (!p.issue({ c: 'goto', x: bed.use!.x, y: bed.use!.y, use: bed.id })) return pass(HOUR);
    wait(() => s.clock.asleep || s.scientist.walk === null, TICKS_PER_DAY);
    if (!s.clock.asleep) return pass(HOUR);
    idle(() => !s.clock.asleep);
  }

  /** A body goes for the applicant: fire at it with a device the policy allows, else up the highest ladder. */
  function defend(t: Body): void {
    const c = s.hook.chamber;
    const mounted = deviceOf(s, c.device);
    if (!inHand() && mounted && s.scientist.at === fixture('console').id && !c.job && weapon(mounted)) p.issue({ c: 'unmount' });
    const d = inHand();
    if (d && weapon(d) && p.issue({ c: 'fire', at: feetCell(t) })) {
      wait(() => s.hook.hand === null, HOUR, true);
      return;
    }
    const up = topLadder(s);
    const cell = { x: up.x, y: up.y + (up.h >> 1) };
    const feet = feetCell(me());
    if ((feet.x !== cell.x || feet.y !== cell.y) && p.issue({ c: 'goto', ...cell })) wait(() => s.scientist.walk === null, HOUR, true);
    else pass(25);
  }

  /** A device the bot will fire at a body going for it: allowed by the policy, charged; told, one that stops it. */
  function weapon(d: Device): boolean {
    if (!mayRisk(d) || d.charges < d.dial) return false;
    if (!deal) return true;
    const inverts = d.mods.filter((m) => deal[m] === 'invert').length;
    const p = deal[d.core] as PrincipleId;
    return STOPS.includes(inverts % 2 ? PRINCIPLES[p].opposite : p);
  }

  // --- The devices ------------------------------------------------------------------------------------------------

  /**
   * One step toward the ray of these kinds in the mount (the applicant at the console) or in hand: the device, once
   * it is there; null if it can't be had; 'later' after a step (the turn decides again).
   */
  function ready(core: string, mods: string[], to: 'mount' | 'hand'): Device | null | 'later' {
    const c = s.hook.chamber;
    const want = ray(core, mods);
    const mounted = deviceOf(s, c.device);
    const hand = inHand();
    if (want && to === 'mount' && mounted === want) return at('console') ? want : 'later';
    if (want && to === 'hand' && hand === want) return want;
    if (s.scientist.hand && (hand !== want || (mounted && mounted !== want))) {
      // The hand cleared onto the bench: for another device, or to take another off the mount.
      if (at('workbench')) p.issue({ c: 'putdown' });
      return 'later';
    }
    if (mounted && (mounted !== want || to === 'hand')) {
      if (at('console') && wait(() => c.job === null, HOUR)) p.issue({ c: 'unmount' });
      return 'later';
    }
    if (want?.where === 'hand') {
      if (at('console') && p.issue({ c: 'mount' })) wait(() => c.job === null, HOUR);
      return 'later';
    }
    if (want?.where === 'bench') {
      if (at('workbench')) p.issue({ c: 'pickup', device: want.n });
      return 'later';
    }
    return build(core, mods);
  }

  /** A device of exactly these kinds that can be used (on the bench, in hand, or mounted), or null. */
  function ray(core: string, mods: string[]): Device | null {
    const fits = (d: Device) => d.core === core && d.mods.length === mods.length && d.mods.every((m, i) => m === mods[i]);
    return s.hook.devices.find((d) => (d.where === 'bench' || d.where === 'hand' || d.where === 'mount') && fits(d)) ?? null;
  }

  /** Build a ray of these kinds, taking apart one on the bench for a kind the cabinet lacks. */
  function build(core: string, mods: string[]): null | 'later' {
    for (const k of [core, ...mods]) {
      if (held(k) >= [core, ...mods].filter((x) => x === k).length) continue;
      const old = s.hook.devices.find((d) => d.where === 'bench' && (d.core === k || d.mods.includes(k)));
      if (!old) return null;
      if (at('workbench') && wait(() => s.hook.bench === null, 2 * HOUR) && p.issue({ c: 'dismantle', device: old.n })) workBench();
      return 'later';
    }
    if (s.hook.parts < 4) return null;
    if (hour() >= 20) {
      idle(night);
      return 'later';
    }
    if (at('workbench') && wait(() => s.hook.bench === null, 2 * HOUR) && p.issue({ c: 'build', core, mods })) {
      workBench();
      const d = s.hook.devices.at(-1);
      if (d?.where === 'bench') p.issue({ c: 'pickup', device: d.n });
    }
    return 'later';
  }

  /** Work at the bench until its job is done, or the applicant is moved off it. */
  function workBench(): void {
    const wb = fixture('workbench').id;
    wait(() => s.hook.bench === null || s.scientist.at !== wb, TICKS_PER_DAY);
  }

  /** Charge the device: off the mount, into the hand at the bench, an hour's recharge, left in hand (`ready` puts it where the trial wants it). */
  function recharge(d: Device): void {
    if (d.where === 'mount') {
      if (at('console') && wait(() => s.hook.chamber.job === null, HOUR) && !s.scientist.hand) p.issue({ c: 'unmount' });
      return;
    }
    if (!at('workbench') || !wait(() => s.hook.bench === null, 2 * HOUR)) return;
    if (d.where === 'bench') p.issue(s.scientist.hand ? { c: 'putdown' } : { c: 'pickup', device: d.n });
    else if (d.where === 'hand' && p.issue({ c: 'recharge' })) workBench();
  }

  // --- Trials -----------------------------------------------------------------------------------------------------

  /** A trial at the console on this body: loaded, the dose set, fired. The trial, or 'later'. */
  function chamberTrial(b: Body, n: 1 | 2 | 3): Trial | 'later' {
    const c = s.hook.chamber;
    if (!wait(() => c.job === null, HOUR)) return 'later';
    if (c.subject !== b.id) {
      if (c.subject !== null) p.issue({ c: 'release' });
      if (!p.issue({ c: 'load', body: b.id })) {
        unloadable.push(b.id);
        return 'later';
      }
      wait(() => c.job === null, HOUR);
      if (c.subject !== b.id) return 'later';
    }
    if (c.dose !== n) p.issue({ c: 'dose', n });
    return fired(() => p.issue({ c: 'trial' }), () => c.job === null);
  }

  /** A trial on the applicant: the device off the mount, the dial set, fired at themself. The trial, or 'later'. */
  function selfTrial(d: Device, n: 1 | 2 | 3): Trial | 'later' {
    if (d.where === 'mount') {
      if (wait(() => s.hook.chamber.job === null, HOUR) && !s.scientist.hand) p.issue({ c: 'unmount' });
      return 'later';
    }
    if (d.dial !== n) {
      if (p.issue({ c: 'dial', n })) wait(() => s.hook.hand === null, HOUR);
      return 'later';
    }
    return fired(() => p.issue({ c: 'fire', at: 'self' }), () => s.hook.hand === null);
  }

  /** Issue a trial and wait for it to be written. */
  function fired(go: () => boolean, over: () => boolean): Trial | 'later' {
    const n = s.hook.trials.length;
    if (!go()) return 'later';
    wait(() => s.hook.trials.length > n || over(), 2 * HOUR);
    return s.hook.trials.length > n ? s.hook.trials.at(-1)! : 'later';
  }

  /** Told: the principle whose sign the goal's trials look for (an inverted core's opposite), and its modifier. */
  function sought(g: Goal): { pr: PrincipleId; mod: ModifierId | null } {
    const mod = g.role === 'modifier' ? (deal![g.kind] as ModifierId) : null;
    const core = deal![g.role === 'core' ? g.kind : g.core!] as PrincipleId;
    return { pr: mod === 'invert' ? PRINCIPLES[core].opposite : core, mod };
  }

  /**
   * The dose each kind of subject starts at for this goal (a modifier's once its core is chosen). Learning: a core at
   * 2 on the rats, else 1. Told: what the sign needs to be seen on that body, at most 3.
   */
  function startDoses(g: Goal): void {
    for (const sp of SUBJECTS) {
      if (!deal) {
        g.on[sp].dose = g.role === 'core' && sp === 'rat' ? 2 : 1;
        continue;
      }
      const { pr, mod } = sought(g);
      const need = mod === 'damp' ? 3 : mod === 'amplify' ? 1 : (PRINCIPLE_SIGNS[pr].eye ?? 1) + targetLoses(pr, SPECIES[sp]);
      g.on[sp].dose = Math.min(3, need) as 1 | 2 | 3;
    }
  }

  /** Could a trial from the hand show the goal's sign? Told knows the eye alone reads it there; learning tries. */
  function byEye(g: Goal): boolean {
    if (!deal) return true;
    const { pr, mod } = sought(g);
    return mod !== 'amplify' && mod !== 'damp' && PRINCIPLE_SIGNS[pr].eye !== null;
  }

  /** The next trial for a goal: the kinds that haven't shown its sign first, then more sightings. Null: none can. */
  function choose(g: Goal, d: Device): Pick | null {
    const page = pageOf(s.known, g.kind)!;
    const shown = (sp: SpeciesId) => page.tallies.some((t) => t.sign !== null && t.species === sp);
    const risk = mayRisk(d);
    const c = s.hook.chamber;
    const kept = (b: Body) => b.place === (b.species === 'rat' ? 'rack' : 'pen') || (b.place === 'chamber' && c.subject === b.id);
    const ok = (b: Body) => kept(b) && harmState(b) !== 'dead' && !unloadable.includes(b.id);
    const tried = (b: Body) => s.hook.trials.filter((t) => t.subject === b.id).length;
    const rat = s.bodies.filter((b) => b.species === 'rat' && ok(b)).sort((a, b) => tried(a) - tried(b) || a.id - b.id)[0] ?? null;
    const animal = s.bodies.find((b) => b.id !== 0 && b.species !== 'rat' && ok(b)) ?? null;
    const can: Record<SpeciesId, boolean> = {
      boar: !!animal && !g.on.boar.out && (g.on.boar.dose === 1 || risk),
      rat: !!rat && !g.on.rat.out,
      human: risk && !g.on.human.out && s.scientist.body === 0 && byEye(g),
    };
    const pick = (sp: SpeciesId): Pick => ({ species: sp, body: sp === 'rat' ? rat : sp === 'boar' ? animal : null, dose: g.on[sp].dose });
    if (can.boar && !shown('boar')) return pick('boar');
    if (can.rat && !shown('rat')) return pick('rat');
    const kinds = SUBJECTS.filter(shown);
    if (kinds.length === 1 && !can.boar && can.human && !shown('human')) return pick('human');
    if (kinds.length < 2) return null;
    const more = kinds.find((sp) => can[sp]);
    return more ? pick(more) : null;
  }

  /** One step toward the goal's ink. */
  function pursue(g: Goal): void {
    const page = pageOf(s.known, g.kind)!;
    if (page.ink || g.tries >= CAP[g.role] || g.stalls > STALLS) {
      g.done = true;
      return;
    }
    if (g.role === 'modifier' && !g.core) {
      // An inked core to try it on: one the scale reads where the modifier needs it (amplify, damp), else any.
      const cores = goals.filter((x) => x.role === 'core' && inkedAs(s.known, x.kind) !== null).map((x) => x.kind);
      const scale = cores.filter((k) => PRINCIPLE_SIGNS[inkedAs(s.known, k) as PrincipleId].scale);
      const m = deal?.[g.kind];
      const wants = m === 'amplify' || m === 'damp' || (!deal && scale.length > 0);
      g.core = (wants ? scale[0] : cores[0]) ?? null;
      if (!g.core) {
        g.done = true;
        return;
      }
      startDoses(g);
    }
    const core = g.role === 'core' ? g.kind : g.core!;
    const mods = g.role === 'core' ? [] : [g.kind];
    const have = ray(core, mods);
    const pick = have ? choose(g, have) : null;
    if (have && !pick) {
      g.done = true;
      return;
    }
    if (have && pick && have.charges < pick.dose) {
      recharge(have);
      g.stalls++;
      return;
    }
    const d = ready(core, mods, pick && !pick.body ? 'hand' : 'mount');
    if (d === null) {
      g.done = true;
      return;
    }
    if (d === 'later' || !pick) {
      g.stalls++;
      return;
    }
    const t = pick.body ? chamberTrial(pick.body, pick.dose) : selfTrial(d, pick.dose);
    if (t === 'later') {
      g.stalls++;
      return;
    }
    g.tries++;
    g.stalls = 0;
    // A modifier's sign may come later (delay, fix, fade): watched at the console while the subject is kept in, until bedtime.
    if (g.role === 'modifier' && !t.signed && t.from === 'chamber' && (!deal || WATCHED.includes(deal[g.kind] as ModifierId))) {
      const c = s.hook.chamber;
      const con = fixture('console').id;
      wait(() => t.signed || c.subject !== t.subject || s.scientist.at !== con || night(), 4 * HOUR);
    }
    const on = g.on[pick.species];
    if (t.signed) return;
    if (++on.blank < (pick.species === 'human' ? 1 : BLANKS)) return;
    on.blank = 0;
    // A dose higher; on the animal above 1 that waits for the policy to allow it (`choose`).
    if (on.dose < 3) on.dose++;
    else on.out = true;
  }

  /** The day's work: the next goal, or false if none is left or it is too late to start. */
  function work(): boolean {
    if (hour() >= 21) return false;
    const g = goals.find((x) => !x.done);
    if (!g) return false;
    pursue(g);
    return true;
  }

  function turn(): void {
    if (s.clock.asleep) return idle(() => !s.clock.asleep);
    if (s.scientist.body !== 0 || lying(me())) return idle(() => s.scientist.body === 0 && !lying(me()));
    const t = threat();
    if (t) return defend(t);
    if (night() || harmState(me()) === 'badly') return sleep();
    if (!work()) idle(() => night() || threat() !== null);
  }

  while (!s.ending && s.tick < limit && !stuck) {
    const t0 = s.tick;
    const r0 = p.recorded.length;
    try {
      turn();
    } catch (e) {
      if (!(e instanceof Interrupt)) throw e;
    }
    // Every turn moves the run on: one that did nothing steps a tick.
    if (s.tick === t0 && p.recorded.length === r0 && !s.ending && !stuck) tick();
  }
  return { ended: s.ending ? 'killed' : stuck ? 'stuck' : 'going', swaps };
}

/** The told bot's deal: each core kind's principle and each modifier kind's modifier, read from the laws once. */
function handed(s: GameState): Record<string, PrincipleId | ModifierId> {
  const out: Record<string, PrincipleId | ModifierId> = {};
  for (const c of s.laws.cores) out[c.look] = c.principle;
  for (const m of s.laws.mods) out[m.look] = m.modifier;
  return out;
}

const blank = () => ({ dose: 1 as 1 | 2 | 3, blank: 0, out: false });

/** What the run did, for the report. */
function summarise(seed: string, o: BotOptions, p: Player, ended: Ended, swaps: number): BotRun {
  const s = p.s;
  const inked: Inked[] = [];
  for (const page of s.known.kinds) {
    if (!page.ink) continue;
    const trials: Partial<Record<SpeciesId, number>> = {};
    for (const t of s.hook.trials) if (t.lone === page.kind && t.species && t.firedAt <= page.ink.tick) trials[t.species] = (trials[t.species] ?? 0) + 1;
    inked.push({ as: page.ink.as, role: page.role, day: timeOf(page.ink.tick).day, trials });
  }
  const trials: BotRun['trials'] = {};
  for (const t of s.hook.trials) trials[t.species ?? 'cell'] = (trials[t.species ?? 'cell'] ?? 0) + 1;
  const rats = s.bodies.filter((b) => b.species === 'rat');
  const keys = s.known.lines.flatMap((l) => l.phrases);
  return {
    seed,
    o,
    ended,
    tick: s.tick,
    hash: hashState(s),
    recorded: p.recorded,
    cabinet: cabinet(s),
    inked,
    trials,
    rats: { dead: rats.filter((b) => harmState(b) === 'dead').length, lost: rats.filter((b) => b.place === 'loose' && harmState(b) !== 'dead').length },
    wrong: {
      breakouts: keys.filter((x) => x.key === 'hook.incident.east' || x.key === 'hook.incident.west').length,
      attacked: keys.filter((x) => x.key === 'body.fight.attacked' && (x.slots?.whom as { key: string } | undefined)?.key === 'body.who.applicant').length,
      kickbacks: keys.filter((x) => x.key.startsWith('hook.flaw.kickback.')).length,
      swaps,
    },
  };
}
