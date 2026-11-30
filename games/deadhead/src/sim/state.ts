// GameState and commands (SPEC 17.3, 17.4). GameState is plain JSON: no classes, functions, or cycles.
// People are kept in ID order; nothing depends on object key order.

import type { ComponentId } from '../content/ships/format.ts';
import type { SKILLS } from '../content/start.ts';

export type Skill = (typeof SKILLS)[number];
import type { Streams } from './rng.ts';
import type { Sector } from './sector/types.ts';
import type { Setup } from './setup.ts';

export type Pace = 'action' | 'lapse';
export type Speed = 0 | 1 | 2;

/** A tile on a deck. */
export interface Node {
  deck: number;
  x: number;
  y: number;
}

/**
 * What a person is doing (SPEC 9.2). One at a time. `doing` is false while they walk to its place.
 * - man: stand at a station (a fixture, at its use spot `spot`, else its first); its effect lasts while they are there.
 * - depart: walk to the helm, cast off for `to`, then man the helm.
 * - repair: clear the fault on a component.
 */
export type Task =
  | { kind: 'man'; station: string; spot?: number; doing: boolean }
  | { kind: 'depart'; station: string; to: number; doing: boolean }
  | { kind: 'repair'; component: ComponentId; doing: boolean };

export interface Person {
  id: number;
  role: 'captain';
  /** The tile they were last on. */
  at: Node;
  /** Tiles still to walk, the next first. */
  path: Node[];
  /** Millimetres walked from `at` toward `path[0]`. */
  along: number;
  task: Task | null;
  skills: Record<Skill, number>;
  /** The person of note in the sector this is (SPEC 5.2.6). */
  note: number;
}

/** SPEC 8.5: a specific thing wrong with a component. Work done on its repair stays done. */
export interface Fault {
  kind: string;
  /** How long it has gone unfixed, ds. */
  age: number;
  /** Repair work done, in ds x rate tenths; done when it reaches `need`. */
  done: number;
  need: number;
}

export interface ComponentState {
  id: ComponentId;
  /** In units of CONDITION_POINT, 0 to 100 points. */
  condition: number;
  ceiling: number;
  fault: Fault | null;
  /** Repairs done this run; each is drawn as a patch on the part (SPEC 18.1). */
  patches: number;
}

export interface Flight {
  /** Places in the sector. */
  from: number;
  to: number;
  /** Progress, in ds x pilot factor x thrust percent. The trip is over at `need`. */
  done: number;
  need: number;
  /** The progress at which this flight's scripted fault comes, or -1. */
  faultAt: number;
}

/** An incident that needs action pace (SPEC 9.5). */
export interface Alert {
  id: number;
  kind: 'fault';
  component: ComponentId;
}

/** A line of the log: a text key and its slots. A slot `@key` is filled with that key's text. */
export interface LogLine {
  t: number;
  key: string;
  slots?: Record<string, string | number>;
}

export interface GameState {
  schema: number;
  seed: string;
  /** The lender's application this run was signed on (SPEC 4.5). */
  setup: Setup;
  /** The sector, as history left it and as the run goes on changing it (SPEC 5.2.5, 5.2.6). */
  sector: Sector;
  /** The year the run began: day 1, month 1 of it. */
  year: number;
  /** Steps taken. Commands are recorded against it. */
  tick: number;
  /** Game time, ds, counted from midnight of the run's first day. */
  time: number;
  clock: { pace: Pace; speed: Speed; paused: boolean };
  rng: Streams;
  ship: {
    plan: string;
    name: string;
    /** Her place in the sector's list of ships (SPEC 8.11). */
    note: number;
    /** The place she is docked at, or null in flight. */
    docked: number | null;
    spares: number;
    components: ComponentState[];
  };
  flight: Flight | null;
  flights: number;
  people: Person[];
  alerts: Alert[];
  log: LogLine[];
  /** Counts the sim's autosave points (SPEC 4.7); the platform saves when it changes. */
  saveMarks: number;
  nextId: number;
}

/** What the UI may ask for (SPEC 17.4). Applied at a step boundary. */
export type Command =
  | { c: 'walk'; who: number; to: Node }
  | { c: 'man'; who: number; station: string; spot?: number }
  | { c: 'depart'; who: number; to: number }
  | { c: 'repair'; who: number; component: ComponentId }
  | { c: 'standDown'; who: number }
  | { c: 'pause'; on: boolean }
  | { c: 'speed'; speed: Speed }
  | { c: 'pace'; pace: Pace };

/** A command as recorded: the tick it was applied before. A run is its seed plus a list of these. */
export interface Recorded {
  at: number;
  cmd: Command;
}
