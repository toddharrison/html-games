// The hook's state (SPEC 10, 11): the component stock, devices, the bench's work, the chamber and its trials
// (`HookState`); and the notebook, what was observed, the tallies, the ink (`Known`, SPEC 11.4, 18.6). The screens
// read `known` and the hook's state, never the laws; nothing they may read says what an unknown component is (see
// docs/features/05-hook.md: `pending` and `effects` are the sim's bookkeeping and name what landed). Pencilled
// guesses are the UI's, never here.

import type { FlawId } from '../../content/flaws.ts';
import type { HumId } from '../../content/looks.ts';
import type { ModifierId } from '../../content/modifiers.ts';
import type { PrincipleId } from '../../content/principles.ts';
import type { SignId } from '../../content/signs.ts';
import type { SpeciesId } from '../../content/species.ts';
import type { Place } from '../body.ts';

/** How many of a kind of component lie in the cabinet. A kind is its look's id. */
export interface Stock {
  kind: string;
  n: number;
}

/**
 * Where a device is: on the workbench, in the scientist's hand, in the chamber's mount, lying on the floor (in the
 * cell `at`), broken (burned out), or taken apart at the workbench.
 */
export type DeviceWhere = 'bench' | 'hand' | 'mount' | 'floor' | 'broken' | 'apart';

/** Device N (SPEC 10.1): a ray around one core, with up to two modifiers, by kind, in the order built. */
export interface Device {
  /** Its number, which is also its id (as in `ScientistState.hand`); never reused. */
  n: number;
  core: string;
  mods: string[];
  charges: number;
  where: DeviceWhere;
  /** The cell it lies in while `where` is `floor`; null anywhere else. */
  at: { x: number; y: number } | null;
  /** Its own dial, 1, 2, or 3: the dose it is used at from the hand (SPEC 7.4). The chamber has its own. */
  dial: 1 | 2 | 3;
}

/**
 * Work at the workbench, progressing only on ticks the scientist is at it (`done` of `need` ticks). The fever
 * keeps whether it was broken off (a tick under way with the scientist away) and whether the scientist worked it
 * hurt or unrested: each adds a flaw to the device it makes (SPEC 10.8).
 */
export type BenchWork =
  | { job: 'fever'; core: string; mods: string[]; done: number; need: number; brokenOff: boolean; hurt: boolean }
  | { job: 'recharge'; device: number; done: number; need: number }
  | { job: 'dismantle'; device: number; done: number; need: number };

/** Work at the console, progressing only on ticks the scientist is at it. */
export interface ChamberJob {
  job: 'mount' | 'load' | 'trial';
  /** The body being loaded (`load`), else null. */
  body: number | null;
  /** The tick it began: for `trial`, the door sealed. */
  start: number;
  done: number;
  need: number;
}

export interface Chamber {
  /** The device in the mount, or null. */
  device: number | null;
  /** The subject in the chamber, or null. */
  subject: number | null;
  /** Where the subject came from, to go back to on release. */
  home: { place: Place; x: number; y: number } | null;
  /** The dial: 1, 2, or 3. */
  dose: 1 | 2 | 3;
  job: ChamberJob | null;
  /** The last trial run on the subject in the chamber, or null. */
  trial: number | null;
  /** The tick the subject goes back if still kept in (4 hours after its last trial), or null. */
  keptUntil: number | null;
}

/**
 * What the inked parts of a trial's device predict, worked out when it fired from the notebook alone (never the
 * laws), with its one uninked part left out. Null on a trial no page counts (none or two kinds uninked).
 */
export interface Expect {
  /** The core's inked principle, or null when the core is the uninked part. */
  core: PrincipleId | null;
  /** An odd number of inked inverts. */
  flip: boolean;
  /** Steps the inked parts give this subject, 0 to 6, before spread (null when the core is uninked). */
  steps: number | null;
  /** Lasting, as the inked principle is, turned by inked fix and fade (null when the core is uninked). */
  lasting: boolean | null;
  /** Inked delays. */
  delays: number;
  /** An inked kin. */
  kin: boolean;
}

/**
 * Trial N: a use of a device the scientist saw (SPEC 11.6): the mounted device on the chamber's subject, or the one
 * in hand fired at a body, the scientist, a cell, or a door. Numbered as fired, never reused.
 */
export interface Trial {
  n: number;
  device: number;
  /** In the chamber, watched from the console; or from the hand, by eye. */
  from: 'chamber' | 'hand';
  /** The body it was used on and its kind; null for a use on a cell or a door. */
  subject: number | null;
  species: SpeciesId | null;
  dose: 1 | 2 | 3;
  firedAt: number;
  /** The device's one kind not yet inked when it fired; only that kind's page counts this trial (SPEC 11.5). */
  lone: string | null;
  expect: Expect | null;
  /** Its page has tallied a sign from this trial (once a trial; "no effect seen" aside). */
  signed: boolean;
}

/** A ray's line (sim/hook/ray.ts): from the cell (x, y), stepping toward (x + dx, y + dy) and on past it. */
export interface Ray {
  x: number;
  y: number;
  dx: number;
  dy: number;
}

/** A landing still to come (delay, or an echo). The sim's bookkeeping: it names what lands. */
export interface Landing {
  at: number;
  trial: number;
  /** The body it lands on; null when it lands on a cell or a door (`cells`). */
  body: number | null;
  principle: PrincipleId;
  steps: number;
  lasting: boolean;
  /** This landing is the echo flaw's second one. */
  echo: boolean;
  /** On the base: the ray's line and the step along it of the cell hit; with `door`, the door hit there. */
  cells?: { ray: Ray; hit: number; door: number | null };
  /** The kickback flaw's landing on the one who used it: never a sign. */
  kick?: true;
}

/** What a passing (or fixed) effect changed on a body, to undo exactly when it ends. */
export interface Undo {
  /**
   * Growth or shrink that passes (fade): the grams it added, the mass it left, and the ratio that takes it back.
   * If the mass is still as it was left the grams come off exactly; if something has changed it since (a lasting
   * growth or shrink), the ratio does, so the later change is kept.
   */
  mass: number;
  massAfter: number;
  massNum: number;
  massDen: number;
  /** What the effect adds to the stat, before the 0-to-10 clamp: the body's stat is its own plus every effect's. */
  speed: number;
  temper: number;
  heat: number;
  /** The scale reads mass × num ÷ den while it holds (lighten, weigh). */
  num: number;
  den: number;
  heldFast: boolean;
  asleep: boolean;
  unseen: boolean;
  /** Harm it added (wither) or took off (mend, negative), given back when a faded one ends. */
  harm: number;
  /** Swap: the body it exchanged minds with, to change back with; null for every other principle. */
  swapWith: number | null;
}

/** An effect in force on a body. The sim's bookkeeping, never on the body. */
export interface Effect {
  trial: number;
  body: number;
  principle: PrincipleId;
  steps: number;
  landedAt: number;
  /** The tick it ends, or null if lasting (fixed). */
  until: number | null;
  /** If still in force at this tick and watched, it has stayed past what the inked parts allow: fix's sign. */
  check: number | null;
  /** Its sign was seen when it landed. */
  visible: boolean;
  /** The body's own speed and temper, under every effect in force on it: what it goes back to when they end. */
  base: { speed: number; temper: number };
  undo: Undo;
  /** The kickback flaw's: never seen as a sign. */
  kick?: true;
}

/**
 * A passing change to the base (set, or a faded growth, shrink, mend, or wither; a frozen door), undone when it
 * ends: each cell set back to `was` if it is still `now` and no body stands in it, a door back to `stuck`. The
 * sim's bookkeeping: it names nothing, but the screens need only `hook.changed`.
 */
export interface CellEffect {
  trial: number;
  until: number;
  cells: { x: number; y: number; was: number; now: number }[];
  door: { id: number; stuck: boolean } | null;
}

/** What a use from the hand is aimed at: the scientist themself, or a ray's line up to `len` cells along it. */
export type Aim = { self: true } | { ray: Ray; len: number };

/**
 * Something the scientist's hands are doing (SPEC 7.4), timed in real seconds at 1×: done when `done` reaches
 * `need`. Standing still for it: it is dropped, nothing done, if the driven body moves from (x, y) (mm), changes
 * (a swap), falls asleep, or can't act.
 */
export type HandJob = { done: number; need: number; x: number; y: number; driven: number } & HandWork;

/** What a job of the hands is: taking up a device or a body, setting down what is held, a swap, the dial, a shot. */
export type HandWork =
  | { job: 'take'; device: number | null; body: number | null }
  | { job: 'drop' }
  | { job: 'exchange'; device: number }
  | { job: 'dial'; n: 1 | 2 | 3 }
  | { job: 'fire'; aim: Aim };

/** The beam of the last use from the hand, for the screens: from the hand's cell to the cell it struck, and when. */
export interface Beam {
  device: number;
  from: { x: number; y: number };
  to: { x: number; y: number };
  tick: number;
}

export interface HookState {
  /** The component cabinet, in the order stocked. */
  stock: Stock[];
  parts: number;
  /** Every device made, by number; broken ones stay. */
  devices: Device[];
  bench: BenchWork | null;
  chamber: Chamber;
  trials: Trial[];
  pending: Landing[];
  effects: Effect[];
  /** What the hands are doing, or null. */
  hand: HandJob | null;
  /** The last use from the hand that fired, or null. */
  beam: Beam | null;
  /** Cells a device changed (or that changed back) in the last hour, and when: for the screens to show it. */
  changed: { x: number; y: number; tick: number }[];
  /** Passing changes to the base, to undo. */
  cells: CellEffect[];
}

/** A phrase of a notebook line: a text key and its slots (a slot may be a phrase). Said by `sayLine`. */
export interface Phrase {
  key: string;
  slots?: Record<string, number | string | Phrase>;
}

/** A line in the notebook: a trial's, a later sighting's, or an incident's. */
export interface Line {
  tick: number;
  trial: number | null;
  phrases: Phrase[];
}

/** A tally: one sign seen `n` times on one kind of subject. `sign` null is "no effect seen", which counts for nothing. */
export interface Tally {
  sign: SignId | null;
  species: SpeciesId;
  n: number;
}

/** A page for a kind of component met (SPEC 11.4). How many are held is `hook.stock`. */
export interface KindPage {
  kind: string;
  role: 'core' | 'modifier';
  /** A core's hum; null for a modifier (silent). */
  hum: HumId | null;
  smell: string;
  /** The tick it was met. */
  met: number;
  tallies: Tally[];
  /** Once established: the principle or modifier its sign belongs to, and when. Never undone. */
  ink: { as: PrincipleId | ModifierId; sign: SignId; tick: number } | null;
}

/** A page for a device: its parts by kind in the order built (a line legible once its kind is inked), its trials, its flaws seen. */
export interface DevicePage {
  n: number;
  parts: string[];
  trials: number[];
  flaws: { flaw: FlawId; n: number }[];
}

export interface Known {
  /** In the order met. */
  kinds: KindPage[];
  devices: DevicePage[];
  /** Every trial's line, later sightings, and incidents, in order. */
  lines: Line[];
}

/** The hook's state before `startHook` (sim/hook/index.ts) stocks it. */
export function emptyHook(): HookState {
  return {
    stock: [],
    parts: 0,
    devices: [],
    bench: null,
    chamber: { device: null, subject: null, home: null, dose: 1, job: null, trial: null, keptUntil: null },
    trials: [],
    pending: [],
    effects: [],
    hand: null,
    beam: null,
    changed: [],
    cells: [],
  };
}

/** A notebook with nothing in it. */
export function emptyKnown(): Known {
  return { kinds: [], devices: [], lines: [] };
}
