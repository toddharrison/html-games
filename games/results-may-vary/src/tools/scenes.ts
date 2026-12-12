// Jump-to scenes (SPEC 18.10): a run brought to a given moment by playing real commands from a seed
// (tools/play.ts), never by writing state, so a scene is a real run: its setup and its record replay to the same
// hash. The dev server opens one at `/?scene=<name>&seed=<seed>` (platform/dev.ts); the tour (scripts/tour.mjs)
// takes its shots from them. With no seed a scene plays on its own: its pin's seed, else its name.
//
// A scene that needs something of a seed (a core the cabinet holds, a flaw, how a fight goes) names a pin
// (tools/pins.ts), whose rule (tools/pinRules.ts) is that the scene plays there. On a seed without what it needs it
// throws `Unfit`, and `playScene` says so; nothing searches. Tools may read the laws to decide; render/ and ui/ may
// not.

import { TICKS_PER_DAY, TICKS_PER_HOUR } from '../sim/clock.ts';
import { boxOf, feetCell, type Body } from '../sim/body.ts';
import { harmState } from '../sim/harm.ts';
import { driven } from '../sim/hook/held.ts';
import { heldCount, heldPieces, storeKinds } from '../sim/hook/pieces.ts';
import { covers, handCell } from '../sim/hook/ray.ts';
import { arrange, type Want } from '../sim/hook/router.ts';
import { chamberRoom } from '../sim/hook/stations.ts';
import type { Build, Trial } from '../sim/hook/types.ts';
import { feedOf } from '../sim/laws.ts';
import { newGame } from '../sim/newGame.ts';
import type { GameState, Recorded, Setup } from '../sim/state.ts';
import { fixtureAt, kindAt } from '../sim/world.ts';
import type { EnergyId } from '../content/bench.ts';
import { CELL } from '../content/cells.ts';
import { isCoreLook } from '../content/looks.ts';
import type { PrincipleId } from '../content/principles.ts';
import { player, topLadder, type Player } from './play.ts';
import { PINS, type Pin } from './pins.ts';

/** The page's view (render/camera.ts's `View`), or the whole island. */
type SceneView = { cx: number; cy: number; ppc: number } | 'fit';
/** A paper open over the cutaway (ui/papers' kinds and pages). */
type ScenePaper = { kind: 'workbench' | 'console' | 'notebook'; page?: string };

interface Scene {
  name: string;
  /** The pin it plays on when no seed is given, for a scene that needs something of a seed; else it plays on its name. */
  pin?: Pin;
  play(p: Player): void;
  view(s: GameState): SceneView;
  paper?: ScenePaper;
  /** It opens paused (a moment that would pass before it could be looked at). */
  paused?: boolean;
  /** It opens with the benchtop out (the page's, platform/app.ts `RunOptions.bench`): empty (null), or with this arrangement laid out. */
  bench?: (s: GameState) => Build | null;
}

export interface SceneRun {
  setup: Setup;
  state: GameState;
  recorded: Recorded[];
  view: SceneView;
  paper: ScenePaper | null;
  paused: boolean;
  /** The benchtop out at the start (see `Scene.bench`), or undefined: not out. */
  bench: Build | null | undefined;
}

/** A seed without what the scene needs. */
class Unfit extends Error {}

// --- What the scenes look for ----------------------------------------------------------------------------------

const rats = (s: GameState) => s.bodies.filter((b) => b.species === 'rat' && b.place === 'rack');
/** The caught animal (the one body of another kind than a rat and the scientist). */
const animal = (s: GameState): Body => s.bodies.find((b) => b.id !== s.scientist.body && b.species !== 'rat' && b.species !== 'human')!;
/** The scientist's own body (body 0), and the body the player drives. */
const own = (s: GameState): Body => s.bodies[0]!;
const chamber = (s: GameState) => chamberRoom(s)!;
const fixture = (s: GameState, kind: string) => s.fixtures.find((f) => f.kind === kind)!;
/** The growth core's kind: every seed deals one and stocks two (sim/hook/index.ts). */
const growth = (s: GameState) => s.laws.cores.find((c) => c.principle === 'growth')!.look;
/** The kind of a core of this principle in the cabinet, or Unfit. */
function stockedCore(s: GameState, principle: PrincipleId): string {
  const kind = s.laws.cores.find((c) => c.principle === principle)?.look;
  if (!kind || heldCount(s, kind) === 0) throw new Unfit(`no ${principle} core in the cabinet`);
  return kind;
}
/** A modifier kind in the cabinet, the plainest to see first (amplify, kin, damp at dose 3), else any. */
function stockedMod(s: GameState): string | null {
  const plain = ['amplify', 'kin', 'damp'];
  const rank = (kind: string) => {
    const i = plain.indexOf(s.laws.mods.find((m) => m.look === kind)!.modifier);
    return i < 0 ? plain.length : i;
  };
  const mods = storeKinds(s).filter((kind) => s.laws.mods.some((m) => m.look === kind));
  return mods.sort((a, b) => rank(a) - rank(b))[0] ?? null;
}

/** The energies the held pieces of a kind take, in the order first met. */
function energiesOf(s: GameState, kind: string): EnergyId[] {
  const out: EnergyId[] = [];
  for (const p of heldPieces(s, kind)) for (const f of p.fittings) if (f.dir === 'in' && f.type !== 'charge' && !out.includes(f.type)) out.push(f.type);
  return out;
}

/** An arrangement of the pieces held for what `want` asks of the first energy that works (in the order the pieces take them), or throws. */
function arranged(s: GameState, kind: string, want: (feed: EnergyId) => Want): Build {
  for (const e of energiesOf(s, kind)) {
    const b = arrange(heldPieces(s), want(e));
    if (b) return b;
  }
  throw new Error(`no arrangement of ${JSON.stringify(want('galvanic'))} from the pieces held`);
}

/** A view centred on a point in cells. */
const around = (cx: number, cy: number, ppc: number): SceneView => ({ cx, cy, ppc });
const onChamber = (s: GameState): SceneView => {
  const r = chamber(s);
  return around(r.x + r.w / 2, r.y + r.h / 2, 32);
};
/** A view on a body, its middle a cell above its feet. */
const onBody = (b: Body): SceneView => around(b.x / 1000, b.y / 1000 - 1, 32);
const onBench = (s: GameState): SceneView => {
  const f = fixture(s, 'workbench');
  return around(f.x + f.w / 2, f.y, 32);
};

/** A ray of one core and these modifiers, built, taken up, and mounted. */
function arm(p: Player, core: string, mods: string[] = []): void {
  p.build(core, mods);
  p.mount();
}

/**
 * Trials of the mounted device until `kind`'s page inks (SPEC 11.5: three sightings, two kinds): on the caught
 * animal at dose 1 until it has shown the sign (a dose-1 growth can't take it out of the chamber), else on the
 * rats in turn at dose 2. A bare ray of `kind` that burns out is built again while the cabinet holds one. Throws
 * after 20 trials.
 */
export function trialsUntilInked(p: Player, kind: string): Trial[] {
  const s = p.s;
  const page = s.known.kinds.find((k) => k.kind === kind)!;
  const done: Trial[] = [];
  const subject = animal(s);
  while (!page.ink) {
    if (done.length >= 20) throw new Error(`${kind} not inked after 20 trials`);
    if (s.hook.chamber.device === null && page.role === 'core' && heldCount(s, kind) > 0) arm(p, kind);
    const onAnimal = !page.tallies.some((t) => t.sign !== null && t.species === subject.species);
    const t = onAnimal ? p.trial(subject.id, 1) : p.trial(rats(s)[done.length % rats(s).length]!.id, 2);
    // The ray burned out (or the subject can't be loaded): on this seed the page can't be inked so.
    if (!t) throw new Unfit(`no trial could be run at tick ${s.tick}`);
    done.push(t);
  }
  return done;
}

/**
 * The test gone wrong (the `wrong` scene): growth on the caught animal at dose 3 (amplified if the cabinet has an
 * amplify; a ray that burned out built again from what is left) until it breaks out through the chamber wall.
 */
function breakOut(p: Player): void {
  const s = p.s;
  const boar = animal(s);
  for (let trials = 0; boar.place !== 'loose'; trials++) {
    if (trials >= 12) throw new Error('the animal still in the chamber after 12 trials');
    if (s.hook.chamber.device === null) {
      const core = growth(s);
      if (heldCount(s, core) === 0) throw new Unfit('both growth cores spent before the animal broke out');
      const mod = stockedMod(s);
      const amp = mod !== null && s.laws.mods.find((m) => m.look === mod)!.modifier === 'amplify';
      arm(p, core, amp ? [mod] : []);
    }
    p.trial(boar.id, 3);
  }
}

/**
 * After the breakout, the applicant left standing at the console: the animal bolts for its hour, then its temper
 * (7) takes over and it comes back for them (SPEC 11.8, 16.1). Stepped until `done`; unfit if that isn't so within
 * a game day, or the run ends first.
 */
function boarReturns(p: Player, done: (s: GameState) => boolean, what: string): void {
  breakOut(p);
  const why = `the animal did not ${what} within a day`;
  try {
    p.until(() => done(p.s) || p.s.ending !== null, TICKS_PER_DAY);
  } catch {
    throw new Unfit(why);
  }
  if (!done(p.s)) throw new Unfit(`${why}: the run ended first`);
}

/** Fire the device in hand at `at` (null: as F aims) until a use lands (one that misfires, or rolls no step, is fired again). */
function fireUntil(p: Player, at: { x: number; y: number } | 'self' | null, landed: () => boolean): void {
  const s = p.s;
  const d = s.hook.devices.find((x) => x.where === 'hand')!;
  while (!landed()) {
    if (d.where !== 'hand' || d.charges < d.dial) throw new Unfit(`Device ${d.n} spent or lost before a use landed`);
    p.hand(at === null ? { c: 'fire' } : { c: 'fire', at });
  }
}

// --- The scenes ----------------------------------------------------------------------------------------------------

export const SCENES: Scene[] = [
  // The lab at the start of a run.
  {
    name: 'start',
    play() {},
    view: (s) => {
      const lab = s.rooms.find((r) => r.kind === 'lab')!;
      return around(lab.x + lab.w / 2, lab.y + lab.h / 2, 24);
    },
  },
  // At the workbench with nothing under way: the benchtop out and empty, the starting stock in its bins.
  {
    name: 'bench',
    play(p) {
      p.goUse('workbench');
    },
    view: onBench,
    bench: () => null,
  },
  // The benchtop out with a ray arranged on it and flowing, not yet closed: a growth core fed its first energy, the
  // plainest modifier in the cabinet in its charge's way, a barrel, laid out by the router.
  {
    name: 'arranged',
    play(p) {
      p.goUse('workbench');
    },
    view: onBench,
    bench: (s) => {
      const mod = stockedMod(s);
      return arranged(s, growth(s), (e) => ({ cores: [{ kind: growth(s), feeds: [e] }], mods: mod ? [mod] : [] }));
    },
  },
  // A device of two cores in hand: the growth core, fed, driving the next core kind in the cabinet (fed nothing),
  // built in the fever and taken up. Its pairing's page is met (open it: `kind:drive:<a>:<b>`).
  {
    name: 'two',
    play(p) {
      const s = p.s;
      const a = growth(s);
      const b = storeKinds(s).find((k) => isCoreLook(k) && k !== a)!;
      p.make(arranged(s, a, (e) => ({ cores: [{ kind: a, feeds: [e] }, { kind: b, feeds: [] }], how: 'drive' })));
    },
    view: (s) => onBody(driven(s)),
  },
  // An emitter set down and switched on, its first pulse in sight: a growth core fed an energy that raises neither
  // the amount nor the reach, and a dish (at dial 1 its pulse is 0 steps, the step of spread aside), set down beside
  // the rat rack (the rats in its field), and switched on. Opens paused on the pulse. Pinned: the growth core must
  // take such an energy, and the pulse's spread must leave the applicant as they were.
  {
    name: 'emitter',
    pin: 'emitterScene',
    play(p) {
      const s = p.s;
      const core = growth(s);
      const e = energiesOf(s, core).find((x) => {
        const q = feedOf(s.laws, core, x);
        return q === 'holds' || q === 'lasts';
      });
      if (!e) throw new Unfit('the growth core takes no energy that raises how long it holds or whether it lasts');
      const b = arrange(heldPieces(s), { cores: [{ kind: core, feeds: [e] }], dish: true });
      if (!b) throw new Unfit(`no emitter of the growth core on ${e}`);
      p.make(b);
      const rack = fixture(s, 'ratRack');
      const bench = fixture(s, 'workbench');
      p.walk(rack.x + Math.sign(bench.x - rack.x), rack.y + rack.h - 1);
      p.hand({ c: 'drop' });
      const mass = own(s).mass;
      p.hand({ c: 'switch' });
      if (s.hook.pulses.length === 0) throw new Unfit('the emitter did not pulse when switched on');
      if (own(s).mass !== mass) throw new Unfit('the first pulse changed the applicant');
    },
    view: (s) => {
      const d = s.hook.devices.at(-1)!;
      return around(d.at!.x + 0.5, d.at!.y, 32);
    },
    paused: true,
  },
  // A device of two barrels fired from the hand, a beam from each mouth: a growth core fed, two barrels on the front,
  // built, taken up, and fired as F fires (at a rat in the rack) at dial 1. Opens paused on the beams.
  {
    name: 'beams',
    play(p) {
      const s = p.s;
      p.make(arranged(s, growth(s), (e) => ({ cores: [{ kind: growth(s), feeds: [e] }], barrels: 2 })));
      fireUntil(p, null, () => s.hook.beam !== null);
    },
    view: (s) => onBody(driven(s)),
    paused: true,
  },
  // A trial ready to run: a bare growth ray mounted, a rat in, the dose at 2, the console sheet open.
  {
    name: 'ready',
    play(p) {
      arm(p, growth(p.s));
      p.must({ c: 'load', body: rats(p.s)[0]!.id });
      p.until(() => p.s.hook.chamber.job === null);
      p.must({ c: 'dose', n: 2 });
    },
    view: onChamber,
    paper: { kind: 'console' },
  },
  // A trial's result: a rat grown in the chamber, the line on the console sheet.
  {
    name: 'result',
    play(p) {
      const s = p.s;
      arm(p, growth(s));
      for (let i = 0; ; i++) {
        if (i >= 6) throw new Error('no trial changed its subject in 6');
        const rat = rats(s)[i]!;
        const before = rat.mass;
        p.trial(rat.id, 2);
        if (rat.mass !== before) return;
      }
    },
    view: onChamber,
    paper: { kind: 'console' },
  },
  // The test gone wrong: the caught animal grown through the chamber wall, loose, the rubble where it went.
  {
    name: 'wrong',
    play: breakOut,
    view: (s) => {
      const r = chamber(s);
      const b = animal(s);
      return around((r.x + r.w / 2 + b.x / 1000) / 2, r.y + r.h / 2, 24);
    },
  },
  // The notebook: the growth core inked, its fed inlet with tallies, other kinds met and blank; Device 2 part legible.
  {
    name: 'notebook',
    pin: 'notebookScene',
    play(p) {
      const s = p.s;
      const core = growth(s);
      // Device 1 must burn out, so that Device 2 is mounted on a seed where the cabinet still has what it needs.
      arm(p, core);
      if (s.laws.flaws[0]!.flaw !== 'burnout') throw new Unfit(`Device 1's flaw is ${s.laws.flaws[0]!.flaw}`);
      trialsUntilInked(p, core);
      // With the core inked, the device's one unknown is what its fed inlet raises: each trial more tallies there.
      for (let i = 0; s.hook.devices[0]!.where !== 'broken'; i++) {
        if (i >= 30) throw new Unfit('Device 1 did not burn out in 30 more trials');
        p.trial(rats(s)[i % rats(s).length]!.id, 1);
      }
      const mod = stockedMod(s);
      if (mod === null || heldCount(s, core) === 0) throw new Unfit('no growth core or modifier left for Device 2');
      arm(p, core, [mod]);
      // Device 2's trials: with the feed and the modifier both uninked they tally on neither (SPEC 11.5).
      for (let i = 0; i < 4; i++) p.trial(rats(s)[i % rats(s).length]!.id, 3);
      if (!s.known.kinds.some((k) => k.role === 'feed' && k.ink === null && k.tallies.length > 0)) throw new Unfit('no tally on the fed inlet');
    },
    view: () => 'fit',
    paper: { kind: 'notebook', page: 'method' },
    paused: true,
  },
  // The island at night: 22:00 on day 1.
  {
    name: 'night',
    play(p) {
      p.until(() => p.s.tick >= 16 * TICKS_PER_HOUR);
    },
    view: () => 'fit',
  },
  // The scientist half way up the ladder to the hatch.
  {
    name: 'ladder',
    play(p) {
      const s = p.s;
      const up = topLadder(s);
      p.must({ c: 'goto', x: up.x, y: up.y + (up.h >> 1) });
      p.until(() => s.scientist.walk === null);
    },
    view: (s) => onBody(driven(s)),
  },
  // A device in hand, ready to fire: a bare growth ray taken off the bench, the dial at 2, facing the rat rack.
  {
    name: 'hand',
    play(p) {
      p.build(growth(p.s));
      p.hand({ c: 'dial', n: 2 });
    },
    view: (s) => onBody(driven(s)),
  },
  // A cell just changed by a ray: a set ray fired from the hand at the open air in front, at head height, held
  // solid (a cell of its own, drawn glassy). Opens paused, the change still showing.
  {
    name: 'cells',
    pin: 'cellsScene',
    play(p) {
      const s = p.s;
      p.build(stockedCore(s, 'set'));
      p.hand({ c: 'dial', n: 2 });
      // The first open cell in front at head height, two cells on or more: no fixture or body in it.
      const { x: hx, y } = handCell(s);
      const dir = driven(s).facing;
      const open = (x: number) => kindAt(s.world, x, y) === CELL.air && !fixtureAt(s, x, y) && !s.bodies.some((b) => covers(b, x, y));
      let x = hx + 2 * dir;
      while (Math.abs(x - hx) < 8 && !open(x)) x += dir;
      if (!open(x)) throw new Unfit('no open cell in front of the workbench');
      fireUntil(p, { x, y }, () => kindAt(s.world, x, y) === CELL.heldAir);
    },
    view: (s) => {
      const c = s.hook.changed.at(-1)!;
      return around(c.x + 0.5, c.y + 0.5, 32);
    },
    paused: true,
  },
  // A cage tag to open: a rat grown by a dose-1 growth in the chamber, weighed, and put back in its rack. The tag
  // is pinned by `window.rmv.tag(body)` (the tour) or a click on the rack.
  {
    name: 'tags',
    play(p) {
      const s = p.s;
      arm(p, growth(s));
      for (const rat of rats(s).slice(0, 3)) {
        p.trial(rat.id, 1);
        if (rat.mass !== 300) break;
      }
      p.must({ c: 'release' });
    },
    view: (s) => {
      const f = fixture(s, 'ratRack');
      return around(f.x + 0.5, f.y + f.h / 2, 32);
    },
  },
  // A fight under way: after the breakout and the animal's bolt, it has come back to the applicant at the console,
  // and its first blow has landed. Opens paused on that blow.
  {
    name: 'fight',
    pin: 'boarReturns',
    play: (p) => boarReturns(p, (s) => own(s).fight.hitAt !== null, 'land a blow'),
    view: (s) => {
      const a = own(s);
      const b = animal(s);
      return around((a.x + b.x) / 2000, a.y / 1000 - 1, 32);
    },
    paused: true,
  },
  // The applicant down: the same road, on until the blows have put them down (harm 90 to 99). Opens paused.
  {
    name: 'down',
    pin: 'boarReturns',
    play: (p) => boarReturns(p, (s) => harmState(own(s)) === 'down', 'put the applicant down'),
    view: (s) => onBody(own(s)),
    paused: true,
  },
  // The ending: the same road, on until the applicant is killed. The page holds on them, then drops the file copy.
  {
    name: 'ending',
    pin: 'boarReturns',
    play: (p) => boarReturns(p, (s) => s.ending?.kind === 'killed', 'kill the applicant'),
    view: (s) => onBody(own(s)),
  },
  // Swapped into a rat (SPEC 7.7): a bare swap ray, dial 2, set down at the closed end of the power room (a room
  // with a wall at one end, away from the rack and the pen); a rat carried there from the rack and set down, where
  // it backs into the corner; the ray taken up and fired at the applicant, whose nearest mind is the rat's. The
  // player drives the rat, loose; the applicant's body has the rat's mind.
  {
    name: 'rat',
    pin: 'ratScene',
    play(p) {
      const s = p.s;
      p.build(stockedCore(s, 'swap'));
      p.hand({ c: 'dial', n: 2 });
      // The power room's closed end (the cell past it solid, no door), and the cell inside it, on its floor.
      const r = s.rooms.find((x) => x.kind === 'power')!;
      const floor = r.y + r.h - 1;
      const closed = (x: number) => kindAt(s.world, x, floor) !== CELL.air && fixtureAt(s, x, floor)?.kind !== 'door';
      const end = closed(r.x - 1) ? r.x : r.x + r.w - 1;
      const inward = end === r.x ? 1 : -1;
      // Walked in to the end and back a cell, so the applicant faces out of the corner.
      const stand = () => {
        p.walk(end, floor);
        p.walk(end + inward, floor);
      };
      stand();
      p.hand({ c: 'drop' });
      const rack = fixture(s, 'ratRack');
      const bench = fixture(s, 'workbench');
      p.walk(rack.x + Math.sign(bench.x - rack.x), rack.y + rack.h - 1);
      p.hand({ c: 'take', body: rats(s)[0]!.id });
      stand();
      // Set down at the feet, it runs from the applicant, away from where they face: into the corner.
      p.hand({ c: 'drop' });
      p.hand({ c: 'take' });
      fireUntil(p, 'self', () => s.scientist.body !== 0);
      if (driven(s).species !== 'rat') throw new Unfit(`swapped with a ${driven(s).species}`);
    },
    view: (s) => onBody(driven(s)),
  },
  // The applicant grown a cell too tall (a growth ray fired on themself), back at the workbench, stooped, recharging
  // the ray (SPEC 7.1: a station worked stooped, slower). Pinned: on some islands the rock over the bench is open.
  {
    name: 'stoop',
    pin: 'stoopScene',
    play(p) {
      const s = p.s;
      p.build(growth(s));
      fireUntil(p, 'self', () => boxOf(own(s).species, own(s).mass).h > 2);
      // A step off the bench and back, so the grown body takes the station afresh.
      const f = fixture(s, 'workbench');
      const me = feetCell(own(s));
      p.walk(me.x + (me.x > f.x ? 1 : -1), me.y);
      p.goUse('workbench');
      p.must({ c: 'recharge' });
      p.until(() => s.hook.bench !== null && s.hook.bench.done > 0);
      if (!own(s).crawl) throw new Unfit('the workbench has headroom for the applicant grown');
    },
    view: (s) => onBody(own(s)),
  },
];

/** Play a scene on a seed (its own if none). Throws, saying why, on a seed without what the scene needs. */
export function playScene(name: string, seed?: string): SceneRun {
  const scene = SCENES.find((x) => x.name === name);
  if (!scene) throw new Error(`no scene named ${name}`);
  const setup: Setup = { seed: seed ?? (scene.pin ? PINS[scene.pin] : scene.name), applicant: '' };
  const p = player(newGame(setup));
  try {
    scene.play(p);
  } catch (e) {
    if (!(e instanceof Unfit)) throw e;
    const pin = scene.pin ? ` (its pin, ${scene.pin}, is ${PINS[scene.pin]})` : '';
    throw new Error(`seed ${setup.seed} does not suit the ${name} scene: ${e.message}${pin}`);
  }
  return { setup, state: p.s, recorded: p.recorded, view: scene.view(p.s), paper: scene.paper ?? null, paused: scene.paused ?? false, bench: scene.bench?.(p.s) };
}
