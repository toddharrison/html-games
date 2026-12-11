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

/** Where a device is: on the workbench, in the scientist's hand, in the chamber's mount, or broken (burned out). */
export type DeviceWhere = 'bench' | 'hand' | 'mount' | 'broken';

/** Device N (SPEC 10.1): a ray around one core, with up to two modifiers, by kind, in the order built. */
export interface Device {
  /** Its number, which is also its id (`ScientistState.hand`); never reused. */
  n: number;
  core: string;
  mods: string[];
  charges: number;
  where: DeviceWhere;
}

/** Work at the workbench, progressing only on ticks the scientist is at it (`done` of `need` ticks). */
export type BenchWork =
  | { job: 'fever'; core: string; mods: string[]; done: number; need: number }
  | { job: 'recharge'; device: number; done: number; need: number };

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

/** Trial N: a use of the mounted device on the chamber's subject. Numbered as fired, never reused. */
export interface Trial {
  n: number;
  device: number;
  /** The subject's body id and kind. */
  subject: number;
  species: SpeciesId;
  dose: 1 | 2 | 3;
  firedAt: number;
  /** The device's one kind not yet inked when it fired; only that kind's page counts this trial (SPEC 11.5). */
  lone: string | null;
  expect: Expect | null;
  /** Its page has tallied a sign from this trial (once a trial; "no effect seen" aside). */
  signed: boolean;
}

/** A landing still to come (delay, or an echo). The sim's bookkeeping: it names what lands. */
export interface Landing {
  at: number;
  trial: number;
  body: number;
  principle: PrincipleId;
  steps: number;
  lasting: boolean;
  /** This landing is the echo flaw's second one. */
  echo: boolean;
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
  };
}

/** A notebook with nothing in it. */
export function emptyKnown(): Known {
  return { kinds: [], devices: [], lines: [] };
}
