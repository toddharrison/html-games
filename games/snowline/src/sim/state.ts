// The GameState type (SPEC 11.3, rule 7): plain, JSON-serialisable data with no class instances or
// functions. With the world (rebuilt from the seed), it is everything the simulation knows.

import type { AnimalKind } from '../content/animals.ts';
import type { ConditionId } from '../content/conditions.ts';
import type { SkillId } from '../content/protagonists.ts';
import type { Protagonist } from './protagonist.ts';
import type { RngState, StreamName } from './rng.ts';
import type { Rules } from './rules.ts';
import type { Arc } from './arc.ts';

/** Facing and movement directions: north, east, south, west. */
export type Dir = 0 | 1 | 2 | 3;

export interface PlayerState {
  x: number;
  y: number;
  facing: Dir;
  /** The tile the current step started from, for the renderer to slide between. */
  fromX: number;
  fromY: number;
  /** Ticks left in the current step, and its full length. 0 when standing. */
  stepLeft: number;
  stepTotal: number;
  /** The direction held down, or -1. */
  intent: Dir | -1;
  /** A direction pressed since the last step began; taken once even if already released. -1 if none. */
  queued: Dir | -1;
  /** Already bumped into what's in front; quiet until the survivor moves or turns. */
  bumped: boolean;
  /** How wet the clothes are, 0–100. */
  wet: number;
  /** Where a click sent the survivor (SPEC 5.2), or null. */
  route: Route | null;
  /** Walking slowly and quietly (Shift held; `sneak`): absent when not. */
  sneak?: boolean;
  /**
   * Free walking only (`GameState.walk` 'free'): where the survivor's feet are, in 1/256ths of a tile
   * (`x`, `y` are the tile under them), and where they were a tick ago (for the renderer); the way held
   * (-1, 0, or 1 on each axis); ticks a tap still walks (in the `queued` direction).
   */
  fx?: number;
  fy?: number;
  lastFx?: number;
  lastFy?: number;
  vx?: number;
  vy?: number;
  nudge?: number;
  /** Free walking: last tick's speed (1/256ths of a tile a tick), 0 when stopped; it eases toward the ground's. */
  pace?: number;
}

/**
 * A walk to somewhere and what to do there (SPEC 5.2). `path` is what is left to walk. On arrival the
 * survivor faces (tx, ty) and starts `action` on it (`at: 'front'`) or on their own tile (`'here'`).
 * `onto` walks onto (tx, ty) rather than beside it.
 */
export interface Route {
  path: Dir[];
  tx: number;
  ty: number;
  onto: boolean;
  action: string | null;
  at: 'front' | 'here';
  /** Times the path has been found again after something blocked it. */
  tries: number;
}

/** A trout in the water (SPEC 7.4). It holds near `hx, hy`; `spook` counts the darting moves left. */
export interface Fish {
  id: number;
  x: number;
  y: number;
  hx: number;
  hy: number;
  t: number;
  spook: number;
}

/** The five vitals and morale, each 0–100 (SPEC 7.1). */
export interface Vitals {
  health: number;
  hydration: number;
  nutrition: number;
  rest: number;
  warmth: number;
  morale: number;
}

/** A stack of items: kind, count, the dealt thing it is (`d`), and the tick the oldest was gathered (`t`). */
export interface Item {
  k: string;
  n: number;
  d?: number;
  t?: number;
}

/** An illness or injury in progress (SPEC 7.7). It shows from `since` and is gone at `until`. */
export interface Condition {
  id: ConditionId;
  sev: number;
  since: number;
  until: number;
}

/** A fire (SPEC 8.3): minutes of fuel left, then minutes the coals stay hot; banked coals keep all night. */
export interface Fire {
  x: number;
  y: number;
  fuel: number;
  coals: number;
  banked: boolean;
  /** Minutes of thick smoke left (green boughs, smoky wood): what search aircraft see. */
  smoke: number;
  /** Built as a signal fire on open high ground (SPEC 10). */
  signal: boolean;
  /** Minutes of high, bright flame left: quick wood or kindling just put on (2026-11-28). Absent in old saves. */
  flare?: number;
}

/** An animal (SPEC 9). `t` counts ticks to its next step; `mode` is what it's doing; `gone` counts down a hunted one's return. */
export interface Animal {
  id: number;
  kind: AnimalKind;
  x: number;
  y: number;
  /** Its home. */
  hx: number;
  hy: number;
  /** `den`: down its burrow out of the rain or snow (marmots, pack rats), out of sight until it passes. */
  mode: 'wander' | 'flee' | 'warn' | 'leave' | 'stalk' | 'gone' | 'den';
  t: number;
  timer: number;
  /** Where it is heading (jays), or -1. */
  tx: number;
  ty: number;
  /** The survivor's distance walked when it began to warn (did they move?). */
  mark: number;
  /** What a pack rat is carrying home. */
  carry?: Item;
  /** The herd's bull (elk). */
  bull: boolean;
  gone: number;
}

/** A camp improvement (SPEC 7.6) on a tile; a cache holds items. */
export interface Build {
  kind: string;
  x: number;
  y: number;
  items?: Item[];
}

/**
 * Something learned about this valley's rules (SPEC 6.6). `key` is `<row>:<index>` (`plant:3`), or
 * `<row>:<index>:<outcome>` for a suspicion about one particular outcome.
 */
export interface Fact {
  key: string;
  level: 'suspected' | 'known';
  /** What the survivor believes it is: an outcome from the row's deck, or a word like `safe`. */
  value: string;
  /** How it was learned, for the notes ("tasted", "watched jays"). */
  how: string;
  tick: number;
}

/** Something the survivor is busy with (SPEC 5.2): it takes ticks and moving cancels it. */
export interface Task {
  action: string;
  /** The tile it is done to, or -1. */
  tile: number;
  /** The inventory slot it uses, or -1. */
  slot: number;
  left: number;
  total: number;
}

/** Items lying on the ground at a tile. */
/** Where things can be kept (sim/stores.ts): a pile on the ground, the woodpile, the hanging cache. */
export type StoreKind = 'ground' | 'woodpile' | 'cache';

export interface Stash {
  x: number;
  y: number;
  items: Item[];
}

/** A line in the message log. */
export interface LogEntry {
  t: number;
  text: string;
}

/** Something due to happen later: a taste's effect, an illness showing. */
export interface Pending {
  t: number;
  kind: 'taste' | 'eat' | 'water-ill' | 'wood' | 'sign';
  d: number;
}

/** How the run ended. */
export interface Outcome {
  kind: 'death' | 'rescue';
  cause: string;
  tick: number;
}

/**
 * The weather set by hand in the dev panel, part by part, over the forecast; a part left out follows the
 * forecast. Numbers 0–1. `thunder`: 0 none, 1 far off, 2 overhead (with lightning). `snow`: whether what
 * falls is snow (left out, the height and the cold decide).
 */
export interface SkySet {
  wind?: number;
  rain?: number;
  snow?: boolean;
  thunder?: number;
  cloud?: number;
  fog?: number;
}

/** A tree burning, from lightning or a fire spreading (sim/wildfire.ts): where, and until when. */
export interface TreeFire {
  x: number;
  y: number;
  until: number;
}

/** A run's options (`GameState.options`). */
export interface RunOptions {
  noBeacon?: boolean;
  /** No great storm (2026-11-28): its afternoon and night are ordinary heavy rain, and the slide still comes down after. */
  noStorm?: boolean;
  /** When the crash was (2026-11-28): early August or early September; absent, mid-August (content/weather.ts `SEASON_STARTS`). */
  season?: 'early' | 'late';
}

export interface GameState {
  /** The save format's version (SPEC 11.6). */
  schema: number;
  seed: string;
  /**
   * How this run was set up, fixed at its start (2026-11-28): `noBeacon`, the tail holds no beacon, so only an
   * aircraft can bring rescue. Absent: as usual (old saves too).
   */
  options?: RunOptions;
  protagonist: Protagonist;
  tick: number;
  /** The play-time random streams. (The world and deal streams are used up at generation.) */
  rng: Record<StreamName, RngState>;
  player: PlayerState;
  /** How the survivor moves: 'grid', a step at a time from tile to tile, or 'free', over the grid (SPEC 5.2). Absent is 'grid'. */
  walk?: 'grid' | 'free';
  vitals: Vitals;
  conditions: Condition[];
  inventory: Item[];
  /** Experience in each skill; the level (0–5) comes from it (sim/skills.ts). */
  skills: Record<SkillId, number>;
  /** Explored tiles, as a bitset: tile i is bit (i & 31) of word (i >> 5). */
  explored: number[];
  /** Which of the world's viewpoints have been reached, by index. */
  viewpoints: boolean[];
  fires: Fire[];
  builds: Build[];
  /** Counts of things that have happened, for reflection and insights (SPEC 8.1). Looked up, never iterated. */
  memory: Record<string, number>;
  /** Trees burning (sorted by row, then column) and the tiles burnt out (tile index -> tick); absent until lightning first sets a tree alight (sim/wildfire.ts). Looked up, never iterated. */
  wild?: { burning: TreeFire[]; burnt: Record<string, number> };
  /** A lightning-struck snag still smouldering, and until when (SPEC 8.3, captured fire). */
  smoulder: { x: number; y: number; until: number } | null;
  /** The run's weather, fixed at the start (SPEC 6.5): an index into weather.ts's ALL for each 3-hour period. */
  weather: { f: number[]; severeDay: number };
  animals: Animal[];
  /** The trout near the survivor (SPEC 7.4); kept only within reach of them, and the next id. */
  fish: Fish[];
  nextFish: number;
  /** The run's arc: flights, the storm and slide, the wreckage, rescue (sim/arc.ts). */
  arc: Arc;
  /** What each dealt thing is in this valley (SPEC 6.6). Re-dealt from the seed on load. */
  rules: Rules;
  /**
   * What the survivor has learned: valley facts, techniques (SPEC 8.1), and the dealt things they have
   * come across (`seen`, keys like `plant:3`), which are the rows of the valley notes.
   */
  known: { facts: Fact[]; techniques: string[]; seen: string[] };
  task: Task | null;
  /**
   * Tasks broken off partway (2026-11-28, the user: "tasks should allow partial completion and then continuation
   * if they get interrupted"): what each was (`key`, `taskKey`), how many ticks of it were done, and when it was
   * left. Started again, a task carries on from there. The last few only. Absent in old saves.
   */
  progress?: { key: string; done: number; at: number }[];
  /** Asleep (or resting awake) until a tick. */
  /** Lying down or sitting: until when, asleep or only resting, since when; `dry`, up as soon as the rain or snow stops (waiting it out under cover). */
  sleep: { until: number; awake: boolean; from: number; dry?: true } | null;
  stashes: Stash[];
  /** Tile index (with a kind prefix: `l` loose things) -> the tick its food or wood comes back. Looked up, never iterated. */
  regrow: Record<string, number>;
  /** Harvests that never come back (content SUPPLY): `<kind><tile>` -> times taken. Looked up, never iterated. */
  taken: Record<string, number>;
  pending: Pending[];
  /** Recent drinks by water body, for working out which water made the survivor ill. */
  drinks: { w: number; t: number }[];
  log: LogEntry[];
  over: Outcome | null;
  /** Debug only (the dev panel's free roam, `debug-safe`, and the sky set by hand, `debug-sky`); absent in play. */
  dev?: { safe: boolean; sky?: SkySet; free?: boolean };
  stats: { discoveries: number; meals: number; distance: number };
  /** The survivor walked or worked this game minute (for the body's drains). */
  exerting: boolean;
}

/** A command (SPEC 11.3, rule 4): the only way input reaches the simulation. `t` is its tick. */
export type Command =
  | { t: number; c: 'move'; dir: Dir }
  | { t: number; c: 'halt' }
  /** Free walking: the way held on each axis (-1, 0, 1), and the direction last pressed (for facing), or -1. */
  | { t: number; c: 'walk'; dx: number; dy: number; dir: Dir | -1 }
  | { t: number; c: 'face'; dir: Dir }
  | { t: number; c: 'act'; action: string; tile: number }
  | { t: number; c: 'use'; action: string; slot: number }
  | { t: number; c: 'craft'; recipe: string }
  /** Going through a store (sim/stores.ts): take up to `n` of a kind from it, or put up to `n` from a slot into it. */
  | { t: number; c: 'fetch'; store: StoreKind; tile: number; k: string; d?: number; n: number }
  | { t: number; c: 'stow'; store: StoreKind; tile: number; slot: number; n: number }
  | { t: number; c: 'sleep'; minutes: number; awake: boolean; dry?: boolean }
  | { t: number; c: 'wake' }
  | { t: number; c: 'cancel' }
  /** Shift held or let go: walking slowly and quietly, or not. */
  | { t: number; c: 'sneak'; on: boolean }
  | { t: number; c: 'goto'; x: number; y: number; onto: boolean; action: string | null; at: 'front' | 'here' }
  | { t: number; c: 'debug-teleport'; x: number; y: number }
  | { t: number; c: 'debug-fire' }
  | { t: number; c: 'debug-give'; k: string; d: number; n: number }
  | { t: number; c: 'debug-vital'; vital: keyof Vitals; value: number }
  /** Free builds (the dev panel): anything known or not is made and built from nothing, nothing used up. */
  | { t: number; c: 'debug-free'; on: boolean }
  /** Lightning strikes a tree near the survivor now (the dev panel), with its flash. */
  | { t: number; c: 'debug-strike' }
  /** Free roam (the dev panel): the survivor can't be hurt and has no thoughts to stop for. */
  | { t: number; c: 'debug-safe'; on: boolean }
  /** The weather from `ahead` forecast periods on (0 is now) becomes `w`, an index into weather.ts's ALL. */
  | { t: number; c: 'debug-weather'; w: number; ahead: number }
  /** Each part of the weather set by hand over the forecast (a part left out follows it); null goes back to the forecast. */
  | { t: number; c: 'debug-sky'; sky: SkySet | null }
  /** The clock jumps on by `minutes`, nothing in between happening. */
  | { t: number; c: 'debug-skip'; minutes: number };

/** What happened in a tick, for sound, text, and the HUD (SPEC 12.3: hooks from the start). */
export type SimEvent =
  | { type: 'step'; x: number; y: number; terrain: number }
  | { type: 'bump'; x: number; y: number }
  | { type: 'viewpoint'; index: number }
  | { type: 'hour'; hour: number }
  | { type: 'teleport' }
  | { type: 'fire-lit'; x: number; y: number }
  | { type: 'say'; text: string }
  /** A thought of the survivor's (sim/thoughts.ts), and how to act on it. */
  | { type: 'thought'; text: string; hint: string; at?: { x: number; y: number } }
  | { type: 'task-start'; action: string }
  | { type: 'task-done'; action: string }
  | { type: 'eat' }
  | { type: 'drink' }
  | { type: 'pickup' }
  /** The survivor is at a store and going through it: the page opens (ui/pack.ts). */
  | { type: 'sort'; store: StoreKind; tile: number }
  /** The kid is in a shelter or on a bed and ready to lie down: the screen asks how long (`place`: "in the lean-to"). */
  | { type: 'rest'; place: string }
  | { type: 'sick' }
  | { type: 'discovery'; key: string }
  | { type: 'sleep' }
  | { type: 'wake' }
  | { type: 'over'; kind: 'death' | 'rescue' }
  | { type: 'weather'; id: string }
  /** A flash of lightning; `near` when it struck a tree close by (a crack at once, not a rumble). */
  | { type: 'lightning'; near?: boolean }
  | { type: 'animal'; kind: string; what: string }
  | { type: 'aircraft' }
  | { type: 'storm' }
  | { type: 'slide' }
  | { type: 'snow'; band: number }
  | { type: 'notice'; x: number; y: number }
  /** Something the kid saw and said, and where: the screen marks the spot a moment (2026-11-28). */
  | { type: 'seen'; x: number; y: number }
  | { type: 'fish'; what: 'spooked' | 'caught' };
