// The bot (SPEC 18.9): plays whole runs through commands as a player's clicks would (tools/play.ts records each
// one the sim takes), so a run replays from its seed and record to the same state. It walks by `goto`, works the
// workbench, the console, and the bed by `use`, and does everything else with the sheets' and the hand's commands.
// It never writes state.
//
// Two modes. **Learning** knows what a player may: `known`, what the screens may read (docs/features/05-hook.md), and
// the pieces' fittings; a page's principle, modifier, or quality only once it inks. It never reads the laws
// (tests/bot.test.ts checks that every read of them made from tools/ in a learning run is none). **Told** is handed
// the deal once, at the start (`laws.cores`, `laws.mods`, `laws.feeds`, `laws.pairings`), and uses it to pick doses,
// feeds, cores, and weapons; it never reads `laws.flaws`, so it still meets every flaw.
//
// The plan, the same in both, one unknown at a time (SPEC 11.5): each core kind in the cabinet, in the cabinet's
// order, on a ray fed one energy (told: one whose feed can show in the chamber), the kind's next energy if no subject
// the policy allows can show its sign; then for each core kind what its feed raises, on the same ray, else its next
// energy alone on the core, until one is inked; then each modifier kind on a ray of an inked core and its inked feed;
// then the core kinds' other energies. Bold and reckless also build two cores before the modifiers (the first two
// core kinds, the first driving the second, then the two joined) and an emitter, set down by the rat rack and switched
// on. A page is tried on the caught animal, then the rats, then (a riskier trial) the applicant, until one sign has
// shown three times on two kinds; a kind of subject that shows nothing at a dose twice is tried a dose higher. A page
// is given up after `CAP` trials or when no subject can show it. Devices are built at the bench through the router
// (sim/hook/router.ts `arrange`), every source it fits filled with the build, and swapped there; one whose pieces or
// sources are needed for a build is taken apart (a spent one first). A device whose line gives its inlets nothing at
// the dose wanted is topped up at the bench's tools by a `fill` (a lower dial never helps: what a line gives only
// grows with the dose); one its sources can't feed even full is taken apart and built again.
//
// Policies (SPEC 18.9) decide the riskier uses: firing from the hand at anything other than a test (here, a body
// that goes for the applicant), a trial on the applicant, the caught animal above dose 1, and switching an emitter on
// where it lands on the applicant too. **Careful** does them only with a device whose every page is inked and which
// has shown no flaw in five uses, and never loads the caught animal again once it weighs twice what it did; **bold**
// once each of its pages has shown a sign; **reckless** with anything it builds. Without one, the applicant runs up
// the highest ladder.
//
// The day: to bed at 22:00 (or when badly hurt), up at 06:00; no fever begun after 20:00, nothing after 21:00. A run
// ends when the applicant is killed, when no station has been reached for a game day (stuck), or at `days`.

import type { EnergyId, QualityId } from '../content/bench.ts';
import { isCoreLook } from '../content/looks.ts';
import type { ModifierId } from '../content/modifiers.ts';
import { PRINCIPLES, type PrincipleId } from '../content/principles.ts';
import { PRINCIPLE_SIGNS } from '../content/signs.ts';
import { SPECIES, type SpeciesId } from '../content/species.ts';
import { feetCell, type Body } from '../sim/body.ts';
import { TICKS_PER_DAY, TICKS_PER_HOUR, timeOf } from '../sim/clock.ts';
import { harmState, lying } from '../sim/harm.ts';
import { atWorkbench, deviceOf } from '../sim/hook/bench.ts';
import { targetLoses } from '../sim/hook/effect.ts';
import { partsFor } from '../sim/hook/flow.ts';
import { endParts, feedKey, inkedAs, keyOf, pageOf, pairingKey } from '../sim/hook/notebook.ts';
import { heldCount, heldPieces, storeKinds } from '../sim/hook/pieces.ts';
import { canUse, drawOf, fillMeasures } from '../sim/hook/lines.ts';
import { arrange, type Want } from '../sim/hook/router.ts';
import type { Device, KindPage, Trial } from '../sim/hook/types.ts';
import { foeOf, ownMind } from '../sim/minds.ts';
import { newGame } from '../sim/newGame.ts';
import { deviceInHand } from '../sim/scientist.ts';
import type { GameState, Recorded } from '../sim/state.ts';
import { hashState, step } from '../sim/step.ts';
import { player, refills, topLadder, type Player } from './play.ts';
import { cabinet } from './pinRules.ts';
import type { Pin } from './pins.ts';

export type BotMode = 'learning' | 'told';
export type BotPolicy = 'careful' | 'bold' | 'reckless';
export const MODES: readonly BotMode[] = ['learning', 'told'];
export const POLICIES: readonly BotPolicy[] = ['careful', 'bold', 'reckless'];
/** The pins the bot plays (`npm run bot`): one deal each (tools/pinRules.ts). */
export const BOT_PINS: readonly Pin[] = ['scaleCores', 'eyeCore', 'temperCore', 'swapCore', 'harmCore', 'mendCore', 'stillCore', 'amplify', 'damp', 'watchedMod'];
/** The day limit `npm run bot` plays to. */
export const BOT_DAYS = 10;

export interface BotOptions {
  mode: BotMode;
  policy: BotPolicy;
  /** The run stops at the end of this day if it hasn't ended. */
  days: number;
}

/** Killed (`GameState.ending`), stuck (no station reached for a game day), or still going at the day limit. */
type Ended = 'killed' | 'stuck' | 'going';

export interface Inked {
  /** What the page inked as: a principle (a core's, a pairing's), a modifier, or what a feed raises. */
  as: string;
  role: KindPage['role'];
  day: number;
  /** The trials that counted for the page (it was the device's one uninked page) up to its ink, by kind of subject. */
  trials: Partial<Record<SpeciesId, number>>;
}

/** A device made in the run: what its charge comes out of, and how many cores are in it. */
export interface Built {
  form: 'ray' | 'emitter' | 'both';
  cores: number;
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
  /** Every device made, in the order made. */
  built: Built[];
  /** Every trial by kind of subject; a use at a cell or a door is `cell`. */
  trials: Partial<Record<SpeciesId | 'cell', number>>;
  /** Rats dead, and rats out of the rack and not dead (loose). */
  rats: { dead: number; lost: number };
  /** Tests gone wrong (SPEC 11.8): breakouts, a body going for the applicant, kickbacks, the applicant swapped. */
  wrong: { breakouts: number; attacked: number; kickbacks: number; swaps: number };
  fills: Fills;
}

/**
 * The bot's fills at the bench's tools: devices built with fills, fills sent again for a device run dry, the measures
 * all of them put in (as sent), and devices taken apart for their sources.
 */
export interface Fills {
  built: number;
  again: number;
  measures: number;
  freed: number;
}

/** Trials given to one page before it is given up. */
const CAP: Readonly<Record<Goal['role'], number>> = { core: 10, pairing: 10, feed: 6, modifier: 8, emitter: 1 };
/** Trials with no sign at one dose before a kind of subject is tried a dose higher (the applicant: one). */
const BLANKS = 2;
/** Careful: the caught animal is not loaded again once it weighs more than this many times what it did at the start (it is the one other kind of subject; grown more, it breaks out). */
const GROWN = 2;
/** Steps toward a trial (walks, swaps of device, fills) before a page is given up as out of reach. */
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
  const { ended, swaps, fills } = drive(p, o);
  return summarise(seed, o, p, ended, swaps, fills);
}

/** Thrown out of a wait when the bot must decide afresh: a body goes for it, it is swapped or down, the run is over. */
class Interrupt extends Error {}

/** What the told bot is handed: each page's principle, modifier, or quality, by page key. */
type Deal = Record<string, PrincipleId | ModifierId | QualityId>;

interface Goal {
  /** The page it inks (a core's or modifier's look, a pairing's or feed's key); '' for the emitter. */
  page: string;
  role: KindPage['role'] | 'emitter';
  /** The device it is tried with (a router `Want`), once chosen. */
  spec: Want | null;
  /** A feed's: given up once its core kind has a feed inked (the core's other energies come after the modifiers). */
  first: boolean;
  tries: number;
  /** Attempts that came to nothing (a refusal, a walk cut short) since the last trial. */
  stalls: number;
  /** Per kind of subject: the dose it is tried at, trials at it with no sign, and given up on. */
  on: Record<SpeciesId, { dose: 1 | 2 | 3; blank: number; out: boolean }>;
  done: boolean;
}

/** A trial to run: on a body in the chamber, or on the applicant from the hand. */
type Pick = { species: SpeciesId; body: Body | null; dose: 1 | 2 | 3 };

/** What a device of this spec is, as its first end's pages: principle, modifiers, feeds (by inlet), and its ends. */
function specSig(w: Want): string {
  const [a, b] = w.cores;
  const principle = b ? pairingKey(w.how!, a!.kind, b.kind) : a!.kind;
  const feeds = w.cores.flatMap((c) => c.feeds.map((e) => feedKey(c.kind, e))).sort().join();
  return `${principle}|${(w.mods ?? []).join()}|${feeds}|${w.dish ? 'dish' : 'barrel'}`;
}
function deviceSig(d: Device): string {
  if (!d.ends.length) return '';
  const p = endParts(d.ends[0]!);
  const feeds = p.feeds.flatMap((f) => Array.from({ length: f.n }, () => f.key)).sort().join();
  return `${p.principle}|${p.mods.join()}|${feeds}|${d.ends.map((e) => e.thing).join()}`;
}

/**
 * Play a run from the player's state to its end or the day limit. Exported for the test that the learning bot
 * never reads the laws; `playBot` is the way in.
 */
export function drive(p: Player, o: BotOptions): { ended: Ended; swaps: number; fills: Fills } {
  const s = p.s;
  const limit = o.days * TICKS_PER_DAY;
  /** Told: every page's principle, modifier, or quality, handed over once. Learning: nothing. */
  const deal: Deal | null = o.mode === 'told' ? handed(s) : null;
  /** The energies each kind's pieces take, in the order first met (the pieces' fittings, as the bench shows them). */
  const energies = (kind: string): EnergyId[] => {
    const out: EnergyId[] = [];
    for (const x of s.hook.pieces) if (x.kind === kind) for (const f of x.fittings) if (f.dir === 'in' && f.type !== 'charge' && !out.includes(f.type)) out.push(f.type);
    return out;
  };
  /** Told: can a feed's quality show in the chamber on this core (SPEC 11.3's third table)? Learning tries them all. */
  const shows = (kind: string, e: EnergyId): boolean => {
    if (!deal) return true;
    const pr = deal[kind] as PrincipleId;
    const q = deal[feedKey(kind, e)] as QualityId;
    return q === 'amount' ? PRINCIPLE_SIGNS[pr].scale : q === 'holds' || q === 'lasts' ? !PRINCIPLES[pr].lasting : false;
  };
  const kinds = storeKinds(s);
  const cores = kinds.filter((k) => pageOf(s.known, k)!.role === 'core');
  const mods = kinds.filter((k) => pageOf(s.known, k)!.role === 'modifier');
  /** Each core kind's energies, the one it is first built on first: told, one whose feed can show; else the first that arranges. */
  const order: Record<string, EnergyId[]> = {};
  for (const k of cores) {
    const all = energies(k);
    const first = all.find((e) => shows(k, e) && arrange(heldPieces(s), { cores: [{ kind: k, feeds: [e] }] }, s.hook.sources)) ?? all.find((e) => arrange(heldPieces(s), { cores: [{ kind: k, feeds: [e] }] }, s.hook.sources));
    order[k] = first ? [first, ...all.filter((e) => e !== first)] : all;
  }
  const [ca, cb] = cores;
  const goal = (page: string, role: Goal['role'], spec: Want | null, first = false): Goal => ({ page, role, spec, first, tries: 0, stalls: 0, on: { rat: blank(), boar: blank(), human: blank() }, done: false });
  const feedGoals = (k: string, first: boolean) => order[k]!.filter((e) => shows(k, e)).map((e) => goal(feedKey(k, e), 'feed', { cores: [{ kind: k, feeds: [e] }] }, first));
  // Bold builds two cores and the emitter once each core kind's feed has been tried; reckless as soon as the cores are.
  const two = o.policy === 'careful' || !ca || !cb ? [] : [goal(pairingKey('drive', ca, cb), 'pairing', null), goal(pairingKey('join', ca, cb), 'pairing', null), goal('', 'emitter', null)];
  const goals: Goal[] = [
    ...cores.map((k) => goal(k, 'core', { cores: [{ kind: k, feeds: [order[k]![0]!] }] })),
    ...(o.policy === 'reckless' ? two : []),
    ...cores.flatMap((k) => feedGoals(k, true)),
    ...(o.policy === 'bold' ? two : []),
    ...mods.map((k) => goal(k, 'modifier', null)),
    ...cores.flatMap((k) => feedGoals(k, false)),
    // Told skips what can't ink in this build: mend on subjects that aren't hurt, kin (one kind near).
  ].filter((g) => !deal || (deal[g.page] !== 'mend' && deal[g.page] !== 'kin'));
  for (const g of goals) if (g.spec) startDoses(g);
  /** Bodies a load refused: not tried again. */
  const unloadable: number[] = [];
  /** The caught animal's mass at the start, as the scale and its tag show it. */
  const firstMass: Record<number, number> = {};
  for (const b of s.bodies) firstMass[b.id] = b.mass;
  let swaps = 0;
  const fills: Fills = { built: 0, again: 0, measures: 0, freed: 0 };
  let swapped = false;
  let blockedSince: number | null = null;
  let stuck = false;

  const me = () => s.bodies[s.scientist.body]!;
  const fixture = (kind: string) => s.fixtures.find((f) => f.kind === kind && f.use)!;
  const inHand = () => deviceOf(s, deviceInHand(s.scientist));
  const hour = () => timeOf(s.tick).hour;
  const night = () => hour() >= 22 || hour() < 6;
  const inked = (key: string) => inkedAs(s.known, key) !== null;
  const signed = (key: string) => !!pageOf(s.known, key)?.tallies.some((t) => t.sign !== null);
  /** A core kind's feed inked, by energy, or null. */
  const inkedFeed = (kind: string): EnergyId | null => order[kind]?.find((e) => inked(feedKey(kind, e))) ?? null;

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

  /** May the bot make a riskier use of a device with these pages (see the header)? */
  function mayRiskParts(parts: readonly string[], trials: number, flaws: number): boolean {
    if (o.policy === 'reckless') return true;
    if (o.policy === 'bold') return parts.every((k) => inked(k) || signed(k));
    return parts.every(inked) && trials >= 5 && flaws === 0;
  }
  function mayRisk(d: Device): boolean {
    const page = s.known.devices.find((x) => x.n === d.n);
    return !!page && mayRiskParts(page.parts, page.trials.length, page.flaws.length);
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

  /** A device the bot will fire at a body going for it: a barrel, allowed by the policy, fed at its dial; told, one that stops it. */
  function weapon(d: Device): boolean {
    if (!d.ends.some((e) => e.thing === 'barrel') || !mayRisk(d) || !canUse(d.build, s.hook.pieces, s.hook.sources, d.dial)) return false;
    if (!deal) return true;
    return STOPS.includes(deal[endParts(d.ends[0]!).principle] as PrincipleId);
  }

  // --- The devices ------------------------------------------------------------------------------------------------

  /**
   * One step toward a device of this spec in the mount (the applicant at the console) or in hand: the device, once
   * it is there; null if it can't be had; 'later' after a step (the turn decides again).
   */
  function ready(spec: Want, to: 'mount' | 'hand'): Device | null | 'later' {
    const c = s.hook.chamber;
    const want = have(spec);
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
    if (want && atWorkbench(want)) {
      if (at('workbench')) p.issue({ c: 'pickup', device: want.n });
      return 'later';
    }
    return build(spec);
  }

  /** A device of this spec that can be used (on the bench or its rack, in hand, or mounted), or null. */
  function have(spec: Want): Device | null {
    const sig = specSig(spec);
    return s.hook.devices.find((d) => (atWorkbench(d) || d.where === 'hand' || d.where === 'mount') && deviceSig(d) === sig) ?? null;
  }

  /** The kinds a device is built of, by its pieces (a piece's id is its place in `hook.pieces` plus 1). */
  const kindsIn = (d: Device) => d.build.placed.map((x) => s.hook.pieces[x.piece - 1]!.kind);

  /**
   * Build a device of this spec, arranged by the router with the fills that top up every source it fits, taking apart
   * one on the bench or its rack for a kind the stores lack, or for the sources they lack (a spent one first: see `spare`).
   */
  function build(spec: Want): null | 'later' {
    const need = [...spec.cores.map((c) => c.kind), ...(spec.mods ?? [])];
    for (const k of need) {
      if (heldCount(s, k) >= need.filter((x) => x === k).length) continue;
      const old = s.hook.devices.find((d) => atWorkbench(d) && kindsIn(d).includes(k));
      if (!old) return null;
      dismantle(old);
      return 'later';
    }
    if (s.hook.parts < partsFor(spec.dish ? { rays: 0, emitters: 1 } : { rays: 1, emitters: 0 })) return null;
    if (hour() >= 20) {
      idle(night);
      return 'later';
    }
    const arranged = arrange(heldPieces(s), spec, s.hook.sources);
    if (!arranged) {
      const old = spare(spec);
      if (!old) return null;
      if (dismantle(old)) fills.freed++;
      return 'later';
    }
    const measures = fillMeasures(arranged.build, s.hook.sources, arranged.fills);
    if (at('workbench') && wait(() => s.hook.bench === null, 2 * HOUR) && p.issue({ c: 'build', build: arranged.build, fills: arranged.fills })) {
      if (arranged.fills.length) fills.built++;
      fills.measures += measures;
      workBench();
      const d = s.hook.devices.at(-1);
      if (d && atWorkbench(d)) p.issue({ c: 'pickup', device: d.n });
    }
    return 'later';
  }

  /** Work at the bench until its job is done, or the applicant is moved off it. */
  function workBench(): void {
    const wb = fixture('workbench').id;
    wait(() => s.hook.bench === null || s.scientist.at !== wb, TICKS_PER_DAY);
  }

  /** Take a device on the bench or its rack apart, at the workbench, and wait the work out; true if it was begun. */
  function dismantle(d: Device): boolean {
    if (!at('workbench') || !wait(() => s.hook.bench === null, 2 * HOUR) || !p.issue({ c: 'dismantle', device: d.n })) return false;
    workBench();
    return true;
  }

  /**
   * A device on the bench or its rack whose sources, freed as they are, would let the router arrange this spec, or null: one
   * its sources can't use at dial 1 first, then the oldest.
   */
  function spare(spec: Want): Device | null {
    const lying = s.hook.devices.filter(atWorkbench);
    const spent = (d: Device) => (canUse(d.build, s.hook.pieces, s.hook.sources, 1) ? 1 : 0);
    for (const d of [...lying].sort((a, b) => spent(a) - spent(b) || a.n - b.n)) {
      const freed = s.hook.sources.map((x) => (x.device === d.n ? { ...x, device: null } : x));
      if (arrange(heldPieces(s), spec, freed)) return d;
    }
    return null;
  }

  /**
   * Top the device up at the bench's tools: off the mount, then at the workbench a `fill` of every source on a line short
   * of full (in hand, on the bench or its rack, the fills worked out there). One that holds all it can and still feeds nothing at
   * the dose is taken apart, so the router builds it afresh. `ready` then puts it where the trial wants it.
   */
  function refill(d: Device): void {
    if (d.where === 'mount') {
      if (s.scientist.hand) {
        if (at('workbench')) p.issue({ c: 'putdown' });
      } else if (at('console') && wait(() => s.hook.chamber.job === null, HOUR)) p.issue({ c: 'unmount' });
      return;
    }
    if (d.where !== 'hand' && !atWorkbench(d)) return;
    if (!at('workbench') || !wait(() => s.hook.bench === null, 2 * HOUR)) return;
    const more = refills(s, d);
    if (!more.length) {
      if (d.where === 'hand') p.issue({ c: 'putdown' });
      else dismantle(d);
      return;
    }
    const measures = fillMeasures(d.build, s.hook.sources, more);
    if (!p.issue({ c: 'fill', fills: more, device: d.n })) return;
    fills.again++;
    fills.measures += measures;
    workBench();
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

  /** Told: the principle whose sign the goal's trials look for (its device's core's or pairing's), its modifier, and its feed's quality. */
  function sought(g: Goal): { pr: PrincipleId; mod: ModifierId | null; q: QualityId | null } {
    const w = g.spec!;
    const [a, b] = w.cores;
    const pr = deal![b ? pairingKey(w.how!, a!.kind, b.kind) : a!.kind] as PrincipleId;
    return { pr, mod: g.role === 'modifier' ? (deal![g.page] as ModifierId) : null, q: g.role === 'feed' ? (deal![g.page] as QualityId) : null };
  }

  /**
   * The dose each kind of subject starts at for this goal (once its device is chosen). Learning: a core or a pairing
   * at 2 on the rats, else 1. Told: what the sign needs to be seen on that body, at most 3.
   */
  function startDoses(g: Goal): void {
    for (const sp of SUBJECTS) {
      if (!deal) {
        g.on[sp].dose = (g.role === 'core' || g.role === 'pairing') && sp === 'rat' ? 2 : 1;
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
    const { pr, mod, q } = sought(g);
    return mod !== 'amplify' && mod !== 'damp' && q !== 'amount' && PRINCIPLE_SIGNS[pr].eye !== null;
  }

  /** The next trial for a goal: the kinds that haven't shown its sign first, then more sightings. Null: none can. */
  function choose(g: Goal, d: Device): Pick | null {
    const page = pageOf(s.known, g.page);
    const shown = (sp: SpeciesId) => !!page?.tallies.some((t) => t.sign !== null && t.species === sp);
    const risk = mayRisk(d);
    const c = s.hook.chamber;
    const kept = (b: Body) => b.place === (b.species === 'rat' ? 'rack' : 'pen') || (b.place === 'chamber' && c.subject === b.id);
    const ok = (b: Body) => kept(b) && harmState(b) !== 'dead' && !unloadable.includes(b.id);
    const tried = (b: Body) => s.hook.trials.filter((t) => t.subject === b.id).length;
    const rat = s.bodies.filter((b) => b.species === 'rat' && ok(b)).sort((a, b) => tried(a) - tried(b) || a.id - b.id)[0] ?? null;
    const animal = s.bodies.find((b) => b.id !== 0 && b.species !== 'rat' && ok(b) && (o.policy !== 'careful' || b.mass <= GROWN * (firstMass[b.id] ?? b.mass))) ?? null;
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

  /**
   * The device a goal is tried with, chosen when it comes up; false if there is none to try, or nothing left to learn
   * with it (the goal is done).
   */
  function choice(g: Goal): boolean {
    if (g.role === 'feed') {
      const kind = keyOf(g.page).is === 'feed' ? (keyOf(g.page) as { kind: string }).kind : '';
      return inked(kind) && !(g.first && inkedFeed(kind));
    }
    if (g.spec) return true;
    if (g.role === 'pairing') {
      // The first two core kinds; each fed its inked feed, else the energy it was first built on; a driven core fed nothing.
      const k = keyOf(g.page) as { how: 'drive' | 'join'; a: string; b: string };
      const [a, b] = [ca!, cb!];
      const fa = inkedFeed(a) ?? order[a]![0]!;
      const fb = [inkedFeed(b), ...order[b]!].find((e) => e && (e !== 'od' || fa !== 'od')) ?? null;
      if (k.how === 'join' && !fb) return false;
      g.spec = { cores: [{ kind: a, feeds: [fa] }, { kind: b, feeds: k.how === 'join' ? [fb!] : [] }], how: k.how };
    } else if (g.role === 'modifier') {
      // An inked core with a feed inked: one the scale reads where the modifier needs it (amplify, damp), else any.
      const ready = cores.filter((k) => inked(k) && inkedFeed(k));
      const scale = ready.filter((k) => PRINCIPLE_SIGNS[inkedAs(s.known, k) as PrincipleId].scale);
      const m = deal?.[g.page];
      const wants = m === 'amplify' || m === 'damp' || (!deal && scale.length > 0);
      const core = (wants ? scale[0] : ready[0]) ?? null;
      if (!core) return false;
      g.spec = { cores: [{ kind: core, feeds: [inkedFeed(core)!] }], mods: [g.page] };
    } else if (g.role === 'emitter') {
      // The first core kind inked: bold on its inked feed (every page known), reckless on an energy not yet inked.
      const core = cores.find(inked);
      if (!core) return false;
      const e = o.policy === 'reckless' ? (order[core]!.find((x) => !inked(feedKey(core, x))) ?? order[core]![0]!) : inkedFeed(core);
      if (!e) return false;
      g.spec = { cores: [{ kind: core, feeds: [e] }], dish: true };
      return true;
    }
    startDoses(g);
    return true;
  }

  /**
   * The emitter: taken up, carried to the rat rack, set down beside it, and switched on, where it pulses on the rats
   * (and on the applicant standing by it) every hour until its sources are spent. Switched on only if the policy
   * allows a riskier use of its pages.
   */
  function placeEmitter(g: Goal): void {
    const spec = g.spec!;
    const parts = [spec.cores[0]!.kind, feedKey(spec.cores[0]!.kind, spec.cores[0]!.feeds[0]!)];
    if (!mayRiskParts(parts, 5, 0) || g.stalls > STALLS) {
      g.done = true;
      return;
    }
    const d = ready(spec, 'hand');
    if (d === null) {
      g.done = true;
      return;
    }
    if (d === 'later') {
      g.stalls++;
      return;
    }
    const rack = s.fixtures.find((f) => f.kind === 'ratRack')!;
    const bench = fixture('workbench');
    const x = rack.x + Math.sign(bench.x - rack.x);
    const y = rack.y + rack.h - 1;
    const feet = feetCell(me());
    if (feet.x !== x || feet.y !== y) {
      if (p.issue({ c: 'goto', x, y })) wait(() => s.scientist.walk === null, HOUR);
      g.stalls++;
      return;
    }
    if (p.issue({ c: 'drop' })) wait(() => s.hook.hand === null, HOUR);
    if (p.issue({ c: 'switch', device: d.n })) wait(() => s.hook.hand === null, HOUR);
    g.done = true;
  }

  /** One step toward the goal's ink. */
  function pursue(g: Goal): void {
    if ((g.page && inked(g.page)) || g.tries >= CAP[g.role] || g.stalls > STALLS || !choice(g)) {
      g.done = true;
      return;
    }
    if (g.role === 'emitter') return placeEmitter(g);
    const spec = g.spec!;
    const has = have(spec);
    const pick = has ? choose(g, has) : null;
    if (has && !pick) {
      // No subject can show a core's sign on this feed at the doses allowed: the core on its next energy, which may
      // give it more (a careful bot keeps the boar at dose 1, where a body principle loses a step).
      const next = g.role === 'core' ? order[g.page]![order[g.page]!.indexOf(spec.cores[0]!.feeds[0]!) + 1] : undefined;
      if (!next) {
        g.done = true;
        return;
      }
      g.spec = { cores: [{ kind: g.page, feeds: [next] }] };
      g.on = { rat: blank(), boar: blank(), human: blank() };
      startDoses(g);
      return;
    }
    if (has && pick && drawOf(has.build, s.hook.pieces, s.hook.sources, pick.dose).lines.some((l) => l.why !== null)) {
      refill(has);
      g.stalls++;
      return;
    }
    const d = ready(spec, pick && !pick.body ? 'hand' : 'mount');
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
    // A modifier's or a feed's sign may come later (delay, fix, fade; how long it holds, whether it lasts): watched
    // at the console while the subject is kept in, until bedtime. A feed's only if something was seen to land.
    const seen = !s.known.lines.some((l) => l.trial === t.n && l.phrases.some((x) => x.key === 'hook.obs.none'));
    const later = g.role === 'modifier' ? !deal || WATCHED.includes(deal[g.page] as ModifierId) : g.role === 'feed' && seen && (!deal || deal[g.page] === 'holds' || deal[g.page] === 'lasts');
    if (later && !t.signed && t.from === 'chamber') {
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
  return { ended: s.ending ? 'killed' : stuck ? 'stuck' : 'going', swaps, fills };
}

/** The told bot's deal, read from the laws once: each core kind's principle, each modifier kind's modifier, what each energy into each core kind raises, and each pairing's principle. */
function handed(s: GameState): Deal {
  const out: Deal = {};
  for (const c of s.laws.cores) out[c.look] = c.principle;
  for (const m of s.laws.mods) out[m.look] = m.modifier;
  for (const f of s.laws.feeds) out[feedKey(f.look, f.energy)] = f.raises;
  for (const x of s.laws.pairings) out[pairingKey(x.how, x.a, x.b)] = x.principle;
  return out;
}

const blank = () => ({ dose: 1 as 1 | 2 | 3, blank: 0, out: false });

/** What the run did, for the report. */
function summarise(seed: string, o: BotOptions, p: Player, ended: Ended, swaps: number, fills: Fills): BotRun {
  const s = p.s;
  const inked: Inked[] = [];
  for (const page of s.known.kinds) {
    if (!page.ink) continue;
    const trials: Partial<Record<SpeciesId, number>> = {};
    for (const t of s.hook.trials) if (t.shots.some((x) => x.lone === page.kind) && t.species && t.firedAt <= page.ink.tick) trials[t.species] = (trials[t.species] ?? 0) + 1;
    inked.push({ as: page.ink.as, role: page.role, day: timeOf(page.ink.tick).day, trials });
  }
  const built = s.hook.devices.map((d): Built => {
    const rays = d.ends.some((e) => e.thing === 'barrel');
    const dish = d.ends.some((e) => e.thing === 'dish');
    return { form: rays && dish ? 'both' : dish ? 'emitter' : 'ray', cores: d.build.placed.filter((x) => isCoreLook(s.hook.pieces[x.piece - 1]!.kind)).length };
  });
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
    built,
    trials,
    rats: { dead: rats.filter((b) => harmState(b) === 'dead').length, lost: rats.filter((b) => b.place === 'loose' && harmState(b) !== 'dead').length },
    wrong: {
      breakouts: keys.filter((x) => x.key === 'hook.incident.east' || x.key === 'hook.incident.west').length,
      attacked: keys.filter((x) => x.key === 'body.fight.attacked' && (x.slots?.whom as { key: string } | undefined)?.key === 'body.who.applicant').length,
      kickbacks: keys.filter((x) => x.key.startsWith('hook.flaw.kickback.')).length,
      swaps,
    },
    fills,
  };
}
