// Jump-to scenes (SPEC 18.10): a run brought to a given moment by playing real commands from a seed
// (tools/play.ts), never by writing state, so a scene is a real run: its setup and its record replay to the same
// hash. The dev server opens one at `/?scene=<name>&seed=<seed>` (platform/dev.ts); the tour (scripts/tour.mjs)
// takes its shots from them. With no seed a scene plays on its own.
//
// A scene that needs something of the deal (here only `notebook`: a first device that burns out, so a second can
// be mounted) says so by throwing `Unfit` on a seed without it, and is searched for: the seed given, then
// `<seed>-2`, `<seed>-3`, ... Tools may read the laws to decide; render/ and ui/ may not.

import { TICKS_PER_HOUR } from '../sim/clock.ts';
import type { Body } from '../sim/body.ts';
import type { Trial } from '../sim/hook/types.ts';
import { newGame } from '../sim/newGame.ts';
import type { GameState, Recorded, Setup } from '../sim/state.ts';
import { player, type Player } from './play.ts';

/** The page's view (render/camera.ts's `View`), or the whole island. */
export type SceneView = { cx: number; cy: number; ppc: number } | 'fit';
/** A paper open over the cutaway (ui/papers' kinds and pages). */
export type ScenePaper = { kind: 'workbench' | 'console' | 'notebook'; page?: string };

export interface Scene {
  name: string;
  /** The seed it plays on when none is given (where its search starts, for one that searches). */
  seed: string;
  play(p: Player): void;
  view(s: GameState): SceneView;
  paper?: ScenePaper;
  /** It opens paused. */
  paused?: boolean;
}

export interface SceneRun {
  setup: Setup;
  state: GameState;
  recorded: Recorded[];
  view: SceneView;
  paper: ScenePaper | null;
  paused: boolean;
}

/** A seed whose deal lacks what the scene needs: the search goes on to the next. */
class Unfit extends Error {}

/** Seeds a search tries before giving up. */
const SEARCH = 40;

// --- What the scenes look for ----------------------------------------------------------------------------------

const rats = (s: GameState) => s.bodies.filter((b) => b.species === 'rat' && b.place === 'rack');
/** The caught animal (the one body of another kind than a rat and the scientist). */
const animal = (s: GameState): Body => s.bodies.find((b) => b.id !== s.scientist.body && b.species !== 'rat')!;
const chamber = (s: GameState) => s.rooms.find((r) => r.kind === 'chamber')!;
/** The growth core's kind: every seed deals one and stocks two (sim/hook/index.ts). */
const growth = (s: GameState) => s.laws.cores.find((c) => c.principle === 'growth')!.look;
const held = (s: GameState, kind: string) => s.hook.stock.find((x) => x.kind === kind)?.n ?? 0;
/** A modifier kind in the cabinet, the plainest to see first (amplify, invert, kin, damp at dose 3), else any. */
function stockedMod(s: GameState): string | null {
  const plain = ['amplify', 'invert', 'kin', 'damp'];
  const rank = (kind: string) => {
    const i = plain.indexOf(s.laws.mods.find((m) => m.look === kind)!.modifier);
    return i < 0 ? plain.length : i;
  };
  const mods = s.hook.stock.filter((x) => x.n > 0 && s.laws.mods.some((m) => m.look === x.kind));
  return mods.sort((a, b) => rank(a.kind) - rank(b.kind))[0]?.kind ?? null;
}

/** A view centred on a point in cells. */
const around = (cx: number, cy: number, ppc: number): SceneView => ({ cx, cy, ppc });
const onChamber = (s: GameState): SceneView => {
  const r = chamber(s);
  return around(r.x + r.w / 2, r.y + r.h / 2, 32);
};

/** A ray of one core and these modifiers, built, taken up, and mounted. */
function arm(p: Player, core: string, mods: string[] = []): void {
  p.build(core, mods);
  p.mount();
}

/**
 * Trials of the mounted device until `kind`'s page inks (SPEC 11.5: three sightings, two kinds): on the caught
 * animal at dose 1 until it has shown the sign (a dose-1 growth can't take it out of the chamber), else on the
 * rats in turn at dose 2. Throws after `max` trials.
 */
export function trialsUntilInked(p: Player, kind: string, max = 20): Trial[] {
  const s = p.s;
  const page = s.known.kinds.find((k) => k.kind === kind)!;
  const done: Trial[] = [];
  const subject = animal(s);
  while (!page.ink) {
    if (done.length >= max) throw new Error(`${kind} not inked after ${max} trials`);
    const onAnimal = !page.tallies.some((t) => t.sign !== null && t.species === subject.species);
    const t = onAnimal ? p.trial(subject.id, 1) : p.trial(rats(s)[done.length % rats(s).length]!.id, 2);
    // The ray burned out (or the subject can't be loaded): on this seed the page can't be inked so.
    if (!t) throw new Unfit(`no trial could be run at tick ${s.tick}`);
    done.push(t);
  }
  return done;
}

// --- The scenes ----------------------------------------------------------------------------------------------------

export const SCENES: Scene[] = [
  // The lab at the start of a run.
  {
    name: 'start',
    seed: 'start',
    play() {},
    view: (s) => {
      const lab = s.rooms.find((r) => r.kind === 'lab')!;
      return around(lab.x + lab.w / 2, lab.y + lab.h / 2, 24);
    },
  },
  // At the workbench, its sheet open, nothing yet under way.
  {
    name: 'bench',
    seed: 'bench',
    play(p) {
      p.goUse('workbench');
    },
    view: (s) => {
      const f = s.fixtures.find((x) => x.kind === 'workbench')!;
      return around(f.x + f.w / 2, f.y, 32);
    },
    paper: { kind: 'workbench' },
  },
  // A trial ready to run: a bare growth ray mounted, a rat in, the dose at 2, the console sheet open.
  {
    name: 'ready',
    seed: 'ready',
    play(p) {
      arm(p, growth(p.s));
      p.must({ c: 'load', body: rats(p.s)[0]!.id });
      p.until(() => p.s.hook.chamber.job === null);
      p.must({ c: 'dose', n: 2 });
    },
    view: (s) => onChamber(s),
    paper: { kind: 'console' },
  },
  // A trial's result: a rat grown in the chamber, the line on the console sheet.
  {
    name: 'result',
    seed: 'result',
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
    view: (s) => onChamber(s),
    paper: { kind: 'console' },
  },
  // The test gone wrong: the caught animal grown through the chamber wall, loose, the rubble where it went.
  {
    name: 'wrong',
    seed: 'wrong',
    play(p) {
      const s = p.s;
      const boar = animal(s);
      for (let trials = 0; boar.place !== 'loose'; trials++) {
        if (trials >= 12) throw new Error('the animal still in the chamber after 12 trials');
        if (s.hook.chamber.device === null) {
          // Amplified if the cabinet has an amplify; a ray that burned out is built again from what is left.
          const core = growth(s);
          if (held(s, core) === 0) throw new Unfit('both growth cores spent before the animal broke out');
          const mod = stockedMod(s);
          const amp = mod !== null && s.laws.mods.find((m) => m.look === mod)!.modifier === 'amplify';
          arm(p, core, amp ? [mod] : []);
        }
        p.trial(boar.id, 3);
      }
    },
    view: (s) => {
      const r = chamber(s);
      const b = animal(s);
      return around((r.x + r.w / 2 + b.x / 1000) / 2, r.y + r.h / 2, 24);
    },
  },
  // The notebook: the growth core inked, a modifier with tallies, other kinds met and blank; Device 2 part legible.
  {
    name: 'notebook',
    seed: 'notebook',
    play(p) {
      const s = p.s;
      const core = growth(s);
      // Only one device can be in use: there is no setting one down (hand and mount hold one each), so the first
      // must burn out before a second is mounted. Its flaw is dealt in the fever.
      arm(p, core);
      if (s.laws.flaws[0]!.flaw !== 'burnout') throw new Unfit(`Device 1's flaw is ${s.laws.flaws[0]!.flaw}`);
      trialsUntilInked(p, core);
      for (let i = 0; s.hook.devices[0]!.where !== 'broken'; i++) {
        if (i >= 30) throw new Unfit('Device 1 did not burn out in 30 more trials');
        p.trial(rats(s)[i % rats(s).length]!.id, 1);
      }
      const mod = stockedMod(s);
      if (mod === null || held(s, core) === 0) throw new Unfit('no growth core or modifier left for Device 2');
      arm(p, core, [mod]);
      // Trials until the modifier shows a sign (one it never shows, such as fix on growth, leaves "nothing
      // unpredicted" tallies after four).
      const page = s.known.kinds.find((k) => k.kind === mod)!;
      for (let i = 0; i < 4 && !page.tallies.some((t) => t.sign !== null); i++) p.trial(rats(s)[i % rats(s).length]!.id, 3);
      if (page.tallies.length === 0) throw new Error('no tally on the modifier in 4 trials');
    },
    view: () => 'fit',
    paper: { kind: 'notebook', page: 'method' },
    paused: true,
  },
  // The island at night: 22:00 on day 1.
  {
    name: 'night',
    seed: 'night',
    play(p) {
      p.until(() => p.s.tick >= 16 * TICKS_PER_HOUR);
    },
    view: () => 'fit',
  },
  // The scientist half way up the ladder to the hatch.
  {
    name: 'ladder',
    seed: 'ladder',
    play(p) {
      const s = p.s;
      const ladders = s.fixtures.filter((f) => f.kind === 'ladder');
      const up = ladders.reduce((a, b) => (b.y < a.y ? b : a));
      p.must({ c: 'goto', x: up.x, y: up.y + (up.h >> 1) });
      p.until(() => s.scientist.walk === null);
    },
    view: (s) => {
      const b = s.bodies[s.scientist.body]!;
      return around(b.x / 1000, b.y / 1000 - 1, 32);
    },
  },
];

/** Play a scene from a seed (its own if none): that seed, or the first after it in the search that suits it. */
export function playScene(name: string, seed?: string): SceneRun {
  const scene = SCENES.find((x) => x.name === name);
  if (!scene) throw new Error(`no scene named ${name}`);
  const start = seed ?? scene.seed;
  const why: string[] = [];
  for (let i = 1; i <= SEARCH; i++) {
    const setup: Setup = { seed: i === 1 ? start : `${start}-${i}`, applicant: '' };
    const p = player(newGame(setup));
    try {
      scene.play(p);
    } catch (e) {
      if (!(e instanceof Unfit)) throw e;
      why.push(`${setup.seed}: ${e.message}`);
      continue;
    }
    return { setup, state: p.s, recorded: p.recorded, view: scene.view(p.s), paper: scene.paper ?? null, paused: scene.paused ?? false };
  }
  throw new Error(`no seed from ${start} suits ${name} in ${SEARCH}:\n${why.join('\n')}`);
}
