// The hook's state (SPEC 10, 11): the pieces in the stores, devices as built, the bench's work, the chamber and its trials
// (`HookState`); and the notebook, what was observed, the tallies, the ink (`Known`, SPEC 11.4, 18.6). The screens
// read `known` and the hook's state, never the laws; nothing they may read says what an unknown component is (see
// docs/features/05-hook.md: `pending` and `effects` are the sim's bookkeeping and name what landed). Pencilled
// guesses are the UI's, never here.

import type { CaseId, ConduitId, EnergyId, FittingType, OutsideId, QualityId, ShapeId, Side, Turn, VialShapeId } from '../../content/bench.ts';
import type { FlawId } from '../../content/flaws.ts';
import type { HumId } from '../../content/looks.ts';
import type { ModifierId } from '../../content/modifiers.ts';
import type { PrincipleId } from '../../content/principles.ts';
import type { SignId } from '../../content/signs.ts';
import type { SpeciesId } from '../../content/species.ts';
import type { Place } from '../body.ts';

/** A fitting on a piece (SPEC 10.1), in the piece's own cells at turn 0: a point gives (`out`), a notch takes (`in`). */
export interface Fitting {
  x: number;
  y: number;
  side: Side;
  type: FittingType;
  dir: 'in' | 'out';
}

/**
 * A component as a piece (SPEC 10.1): its kind (its look's id), its own size and fittings, rolled as it entered the
 * stores and never changed. In the stores while `device` is null and it is not ruined; in Device `device` while that
 * holds it (a ruined one keeps the number of the device it burned out in). Ids from 1, never reused.
 */
export interface Piece {
  id: number;
  kind: string;
  shape: ShapeId;
  fittings: Fitting[];
  device: number | null;
  ruined: boolean;
}

/**
 * A source (SPEC 10.1): a glass vial or a battery pack, a thing in the stores like a piece, each its own and kept with
 * what it holds. A vial's shape is rolled as it enters the stores and never changes; it takes pneuma, caloric, or od,
 * whichever tool fills it, and only that until it is empty (`energy` is null exactly when `level` is 0). A pack's
 * energy is always galvanic. Nothing comes with anything in it. In the stores while `device` is null; in Device
 * `device` while that holds it. Ids from 1, never removed, so an id is its place in `HookState.sources` plus 1.
 */
export interface Source {
  id: number;
  thing: 'vial' | 'pack';
  /** A vial's shape; null for a pack. */
  shape: VialShapeId | null;
  energy: EnergyId | null;
  /** Measures held, 0 to what it holds full. */
  level: number;
  device: number | null;
}

/**
 * A device's whole arrangement, as the `build` command carries it (SPEC 10.1): the case, each piece placed (flipped
 * left to right, then turned; x, y its cells' top left), each length of conduit laid (the same), and each thing
 * screwed on, by mount number: a vial or a pack with its source's id; the grip with its cell's level only on a
 * device's own stored build (never trusted from a command).
 */
export interface Build {
  case: CaseId;
  placed: { piece: number; x: number; y: number; r: Turn; flip?: true }[];
  laid: { conduit: ConduitId; x: number; y: number; r: Turn; flip?: true }[];
  fitted: { mount: number; thing: OutsideId; source?: number; level?: number }[];
}

/**
 * Inlets of one energy fed on one core piece: how many, and the volume each is given at a use (1 to 3, one entry an
 * inlet, so `n` is its length). Untold (a device's stored ends, the bench's drawing), every fed inlet is volume 1; a
 * trial's ends carry the volumes of its use.
 */
export interface Feed {
  energy: EnergyId;
  n: number;
  volumes: number[];
}

/** A fill at the bench's tools: a source filled to the top with an energy at its tool, or the grip's cell charged at the dynamo. */
export type Fill = { source: number; energy: EnergyId } | { grip: true };

/**
 * A core's charge (sim/hook/flow.ts): the core piece and its kind, its fed inlets, the charge driving it (or null),
 * and the modifier kinds it passes through after leaving that core, in the order met.
 */
export interface Charge {
  piece: number;
  kind: string;
  feeds: Feed[];
  by: Charge | null;
  mods: string[];
}

/** An end the charge comes out of, by mount number: one charge, or two joined. */
export interface End {
  mount: number;
  thing: 'barrel' | 'dish';
  charges: Charge[];
}

/**
 * Where a device is: on the workbench, hung on the device rack over it (on peg `peg`), in the scientist's hand, in the
 * chamber's mount, lying on the floor (in the cell `at`), broken (burned out), or taken apart at the workbench.
 */
type DeviceWhere = 'bench' | 'rack' | 'hand' | 'mount' | 'floor' | 'broken' | 'apart';

/**
 * Device N (SPEC 10.1): its case as built and the ends its charge comes out of, as its sources fed it when it was last
 * closed or filled at the bench (every inlet reached fed, at volume 1). What a use does is worked from what its sources
 * give then (sim/hook/trial.ts), never from these.
 */
export interface Device {
  /** Its number, which is also its id (as in `ScientistState.hand`); never reused. */
  n: number;
  /** The kind of the first core piece placed: its hum and its colour. */
  core: string;
  /** The modifier kinds in the case, in the order placed. */
  mods: string[];
  /** As closed; the grip's cell's level is kept here, on the grip's entry. */
  build: Build;
  ends: End[];
  /** An emitter switched on. */
  on: boolean;
  where: DeviceWhere;
  /** The cell it lies in while `where` is `floor`; null anywhere else. */
  at: { x: number; y: number } | null;
  /** The rack's peg it hangs on, 1 to `RACK.pegs`, while `where` is `rack`; absent anywhere else. */
  peg?: number;
  /** Its own dial, 1, 2, or 3: the dose it is used at from the hand (SPEC 7.4). The chamber has its own. */
  dial: 1 | 2 | 3;
  /** The tick an emitter last pulsed by its switch or its clock; absent until it first does. */
  pulsed?: number;
}

/**
 * Work at the workbench, progressing only on ticks the scientist is at it (`done` of `need` ticks). The fever
 * keeps whether it was broken off (a tick under way with the scientist away) and whether the scientist worked it
 * hurt or unrested: each adds a flaw to the device it makes (SPEC 10.8). A device the work is on (a reopened one, one
 * being filled or taken apart) lies on the bench and can't be taken up until it is done.
 */
type BenchWork =
  /**
   * `device`: the number Device N will take. `reopened`: Device `device`, made before, opened again: it lies on the
   * bench as it was until the work is done, then takes this `build` and these `ends` (the pieces, the sources, the
   * parts, and the fills were settled when the case was closed); broken off, it takes one more flaw only if the
   * arrangement changed (its own `build` still says what it was), four at most.
   */
  | { job: 'fever'; device: number; build: Build; ends: End[]; done: number; need: number; brokenOff: boolean; hurt: boolean; reopened: boolean }
  /**
   * Sources filled at the tools and sent by themselves, worked a measure at a time (each `BENCH.fillTicks` of work puts
   * one in, the fills in order): `device`, the device whose sources and grip's cell they may fill, lying on the bench
   * until they are done; null when every one is a source in the stores.
   */
  | { job: 'fill'; device: number | null; fills: Fill[]; done: number; need: number }
  | { job: 'dismantle'; device: number; done: number; need: number };

/** Work at the console, progressing only on ticks the scientist is at it. */
interface ChamberJob {
  job: 'mount' | 'load' | 'trial';
  /** The body being loaded (`load`), else null. */
  body: number | null;
  /** The tick it began: for `trial`, the door sealed. */
  start: number;
  done: number;
  need: number;
}

interface Chamber {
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
 * What the inked parts of a charge predict, worked out when it was used from the notebook alone (never the laws),
 * with its one uninked part left out.
 */
export interface Expect {
  /** The charge's inked principle (its core's, or its pairing's), or null when that page is the uninked part. */
  principle: PrincipleId | null;
  /** Steps the inked parts give this subject, 0 to 6, before spread (null when the principle is uninked). */
  steps: number | null;
  /** Lasting, as the inked principle is, turned by inked fix, fade, and feeds (null when the principle is uninked). */
  lasting: boolean | null;
  /** Inked delays. */
  delays: number;
  /** An inked kin. */
  kin: boolean;
  /** Ticks a step the inked feeds that raise how long it holds add to a passing effect. */
  hold: number;
  /** Cells the end reaches, with the inked feeds that raise the reach. */
  reach: number;
}

/**
 * One end's part in a trial (SPEC 10.1: each end carries the charge that reaches it): the body it is written
 * against, and the one page it can count for there (SPEC 11.5). A barrel's subject is the body its beam struck; a
 * dish's is the applicant if within its field, else the nearest body in it. Null: a cell or a door, or nobody in
 * the field.
 */
export interface Shot {
  /** The end, by mount number. */
  end: number;
  subject: number | null;
  species: SpeciesId | null;
  /**
   * The page this shot counts for: its charge's principle's (a core's or a pairing's) while that is uninked; once it
   * is inked, the charge's one modifier or feed not yet inked. Null when what was seen couldn't be laid to one page:
   * none or two uninked, another kind of charge landing on the same subject, or (for a modifier or a feed) any other
   * landing on it.
   */
  lone: string | null;
  expect: Expect | null;
  /** The bodies it landed on farther off than `expect` reaches: a change seen on one is the sign of a feed that raises the reach. */
  beyond: number[];
  /** Its page has tallied a sign from this trial (once a trial; "no effect seen" aside). */
  signed: boolean;
}

/**
 * Trial N: a use of a device the scientist saw (SPEC 11.6): the mounted device on the chamber's subject, the one in
 * hand fired at a body, the scientist, a cell, or a door, or an emitter's pulse by its switch or its clock. One use
 * is one trial, whatever came out of it: a shot for each end that fired. Numbered as fired, never reused.
 */
export interface Trial {
  n: number;
  device: number;
  /** In the chamber, watched from the console; from the hand, by eye; an emitter's pulse where it is, by eye. */
  from: 'chamber' | 'hand' | 'pulse';
  /** The first shot's subject and its kind: null for a use on a cell or a door, or a pulse with nobody in its field. */
  subject: number | null;
  species: SpeciesId | null;
  dose: 1 | 2 | 3;
  firedAt: number;
  /**
   * The ends that fired, as the device's sources fed it at this use (each fed inlet with its volume; an inlet given
   * nothing absent): what the trial's line and tallies were worked from, kept so nothing written is read again against
   * a later arrangement or a later level.
   */
  ends: End[];
  /** Each end that fired, barrels first, then the dish, in mount order. */
  shots: Shot[];
  /** A page has tallied a sign from this trial. */
  signed: boolean;
}

/** A ray's line (sim/hook/ray.ts): from the cell (x, y), stepping toward (x + dx, y + dy) and on past it. */
export interface Ray {
  x: number;
  y: number;
  dx: number;
  dy: number;
}

/** A landing: made at once, or still to come (delay, or an echo). The sim's bookkeeping: it names what lands. */
export interface Landing {
  at: number;
  /** The trial it is of; null for a pulse nobody saw. */
  trial: number | null;
  /** The end it came out of, by mount number; absent on a kickback. */
  end?: number;
  /** The body it lands on; null when it lands on the base (`cells` or `field`). */
  body: number | null;
  principle: PrincipleId;
  steps: number;
  lasting: boolean;
  /** This landing is the echo flaw's second one. */
  echo: boolean;
  /** Ticks a step its fed inlets add to how long a passing effect holds. */
  hold?: number;
  /** On the base: the ray's line and the step along it of the cell hit; with `door`, the door hit there. */
  cells?: { ray: Ray; hit: number; door: number | null };
  /** On the base round a dish: every cell and door within `reach` of (x, y), counted along rows and columns. */
  field?: { x: number; y: number; reach: number };
  /** Reached by kin, not struck. */
  kin?: true;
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
  /** The trial and the end it landed from (sim/hook/types.ts `Landing`). */
  trial: number | null;
  end?: number;
  body: number;
  principle: PrincipleId;
  steps: number;
  landedAt: number;
  /** The tick it ends, or null if lasting (fixed). */
  until: number | null;
  /** If still in force at this tick and watched, it has stayed past all the inked parts allow: fix's sign, or a feed's that makes it last. */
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
  trial: number | null;
  until: number;
  cells: { x: number; y: number; was: number; now: number }[];
  door: { id: number; stuck: boolean } | null;
}

/**
 * What a use from the hand is aimed at: the scientist themself, or a ray's line, ended at a pointed cell `len`
 * cells along it (each barrel stops sooner where its own reach ends).
 */
export type Aim = { self: true } | { ray: Ray; len: number };

/**
 * Something the scientist's hands are doing (SPEC 7.4), timed in real seconds at 1×: done when `done` reaches
 * `need`. Standing still for it: it is dropped, nothing done, if the driven body moves from (x, y) (mm), changes
 * (a swap), falls asleep, or can't act.
 */
export type HandJob = { done: number; need: number; x: number; y: number; driven: number } & HandWork;

/** What a job of the hands is: taking up a device or a body, setting down what is held, a swap, the dial, a shot, an emitter's switch. */
export type HandWork =
  | { job: 'take'; device: number | null; body: number | null }
  | { job: 'drop' }
  | { job: 'exchange'; device: number }
  | { job: 'dial'; n: 1 | 2 | 3 }
  | { job: 'fire'; aim: Aim }
  | { job: 'switch'; device: number };

/** The beam of the last use from the hand, for the screens: from the hand's cell to the cell it struck, and when. */
export interface Beam {
  device: number;
  from: { x: number; y: number };
  to: { x: number; y: number };
  tick: number;
}

export interface HookState {
  /** Every piece ever stocked, by id (the stores are those with no device and not ruined). */
  pieces: Piece[];
  /** Every vial and battery pack ever stocked, by id (the stores are those with no device). */
  sources: Source[];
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
  /** An emitter's pulses in the last hour, where it was and when, for the screens (never what landed). */
  pulses: { device: number; x: number; y: number; tick: number }[];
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

/**
 * A notebook page (SPEC 11.4): a kind of component met, a pairing, or a feed, by its key (sim/hook/notebook.ts
 * `keyOf`; a kind's key is its look's id). How many pieces of a kind are held is `heldCount` (sim/hook/pieces.ts).
 */
export interface KindPage {
  kind: string;
  role: 'core' | 'modifier' | 'pairing' | 'feed';
  /** A core's hum; null for anything else (a modifier is silent). */
  hum: HumId | null;
  smell: string;
  /** The tick it was met. */
  met: number;
  tallies: Tally[];
  /** Once established: the principle, modifier, or (a feed's) quality its sign belongs to, and when. Never undone. */
  ink: { as: PrincipleId | ModifierId | QualityId; sign: SignId; tick: number } | null;
}

/**
 * A page for a device: its blueprint's lines as page keys (each core kind, each pairing its ends carry, each modifier
 * kind, each feed fed, once each, in that order; a line legible once its page is inked), its trials, its flaws seen.
 */
interface DevicePage {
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
    pieces: [],
    sources: [],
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
    pulses: [],
  };
}

/** A notebook with nothing in it. */
export function emptyKnown(): Known {
  return { kinds: [], devices: [], lines: [] };
}
