// GameState and commands (SPEC 17.3, 17.4). GameState is plain JSON: no classes, functions, or cycles.
// People are kept in ID order; nothing depends on object key order.

import type { Burn } from '../content/economy.ts';
import type { Good } from '../content/goods.ts';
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
  | { kind: 'depart'; station: string; to: number; burn: Burn; doing: boolean }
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
  /** Progress, in ds x pilot factor x thrust percent x burn percent. The trip is over at `need`. */
  done: number;
  need: number;
  /** The progress at which this flight's scripted fault comes, or -1. */
  faultAt: number;
  burn: Burn;
  /** Casting off, under way, or coming in (SPEC 4.3: 2 h each end), and ds left in the stage. */
  stage: 'undock' | 'way' | 'dock';
  stageLeft: number;
  /** Game time she cast off. */
  left: number;
  /** She left with nothing in the hold (SPEC 7.1). */
  deadhead: boolean;
}

/** A load in the hold: the captain's own goods (job -1, bought at `cost` a ton) or a shipper's. */
export interface Lot {
  good: Good;
  tons: number;
  job: number;
  cost: number;
}

/** A port's market (SPEC 6.2): stock and target per good, in GOODS order, hundredths of a ton. */
export interface Market {
  place: number;
  stock: number[];
  target: number[];
}

/** What the captain saw of a market, and when (SPEC 6.5): prices a ton, in GOODS order, 0 if not traded. */
export interface Known {
  place: number;
  t: number;
  buy: number[];
  sell: number[];
}

/** A job (SPEC 7.1): on a board, or taken. */
export interface Job {
  id: number;
  kind: 'haul' | 'courier' | 'fare';
  /** Who gives it: a reference into the sector. */
  giver: string;
  from: number;
  to: number;
  good: Good | null;
  tons: number;
  pay: number;
  penalty: number;
  /** Game time it must be delivered by. */
  deadline: number;
  /** Game time the slip comes down from the board. */
  expires: number;
  /** A fare's one line (a text key). */
  who: string;
}

/** The plan (SPEC 10.3): the captain's hours, in blocks, from `start`. */
export type PlanAct = 'helm' | 'engine' | 'sensors' | 'sleep' | 'rest' | 'accounts' | 'charts';
export interface PlanBlock {
  act: PlanAct;
  hours: number;
}
export interface Plan {
  start: number;
  blocks: PlanBlock[];
  /** The block being played, or -1 before the first. */
  at: number;
  /** An incident broke it (SPEC 10.4): the player re-plans once nothing urgent remains. */
  broken: boolean;
}

/** A letter (SPEC 18.6): it waits for the captain at the next port. */
export interface Letter {
  t: number;
  key: string;
  slots: Record<string, string | number>;
  /** Waiting to be picked up, or picked up. */
  read: boolean;
}

/** The mortgage (SPEC 7.3). */
export interface Debt {
  lender: number;
  principal: number;
  /** What the lender wants paid now: this month's and any arrears. */
  due: number;
  missed: number;
  lien: boolean;
  paid: number;
  /** The month (counted from 0) of the last bill. */
  billed: number;
}

/** A receipt in the shoebox (SPEC 18.6): money in or out, with what it was for. */
export interface Receipt {
  t: number;
  kind: string;
  amount: number;
}

/** An event being shown (SPEC 14.1): its id and what fills its slots. */
export interface EventNow {
  id: string;
  slots: Record<string, string | number>;
  /** Chances of each choice's check, percent, or -1 for none. */
  odds: number[];
}

/** A charge on a sheet (SPEC 13.3): an offence (a key of content/law.ts OFFENCES), when and where, how bad, and whether it is cleared. */
export interface Charge {
  id: number;
  offence: string;
  severity: number;
  t: number;
  place: number;
  /** '' while open; paid (the fine), or lapsed (time, SPEC 13.3). */
  cleared: '' | 'paid' | 'lapsed';
}

/** A government's sheet on the captain and ship (SPEC 13.1-13.3). Only the government tier until M4. */
export interface Sheet {
  polity: number;
  charges: Charge[];
}

/** The customs paper after an arrest (SPEC 13.6): what was found and seized, the charges, and the penalty. */
export interface Notice {
  t: number;
  place: number;
  polity: number;
  /** Banned goods found in the hold, and seized. */
  found: { good: Good; tons: number }[];
  /** The charges laid at this arrest (ids on the sheet). */
  charges: number[];
  /** The sum of open charges the penalty was decided from, the fine, and days in a cell (0 for none). */
  sum: number;
  fine: number;
  days: number;
}

/** How the run ended (SPEC 4.6), or null. Free and Clear may fly on after its win. */
export interface Ending {
  kind: 'free' | 'repossessed' | 'sentenced';
  t: number;
  flyOn: boolean;
}

/** What the run has done, for the file and the bot (SPEC 14.4, 17.7). */
export interface Tally {
  earned: Record<'haul' | 'courier' | 'fare' | 'trade' | 'event', number>;
  spent: Record<'fuel' | 'rations' | 'dock' | 'goods' | 'mortgage' | 'fees' | 'penalty' | 'event' | 'fines', number>;
  trips: number;
  deadheads: number;
  jobs: number;
  late: number;
  failed: number;
  events: number;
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
    /** Game time she docked. */
    dockedAt: number;
    spares: number;
    /** In FUEL_UNIT and RATION_UNIT (content/economy.ts). */
    fuel: number;
    rations: number;
    cargo: Lot[];
    components: ComponentState[];
  };
  flight: Flight | null;
  flights: number;
  money: number;
  /** The course plotted on the chart (SPEC 10.1), or null. */
  course: { to: number; burn: Burn } | null;
  plan: Plan | null;
  /** Passing time in port until this game time (SPEC 4.3), or null. */
  wait: number | null;
  markets: Market[];
  /** Each good's output across the sector, percent of the table (sim/market.ts `outputScale`). */
  output: number[];
  /** Works stopped by a strike (SPEC 5.5): the place, the industry, until when, and the entry. */
  strikes: { place: number; kind: string; until: number; entry: number }[];
  known: Known[];
  board: Job[];
  contracts: Job[];
  debt: Debt;
  post: Letter[];
  receipts: Receipt[];
  /** When the accounts were last done (SPEC 10.3): the ledger covers receipts to here. -1 never. */
  ledgerAt: number;
  /** News of the run's own months: chronicle entries and where they happened (SPEC 5.8). */
  news: { entry: number; system: number; t: number }[];
  event: EventNow | null;
  /** Events seen: id and when, for cooldowns and `once`. */
  seen: { id: string; t: number }[];
  /** Chains waiting for their place: an event id and where it fires. */
  queued: { id: string; where: 'arrival' | 'transit' | 'port' }[];
  flags: string[];
  /** The next game time an event is rolled for in transit or in port. */
  nextEvent: number;
  ending: Ending | null;
  /** The sheets per government (SPEC 13.3), in polity order. */
  sheets: Sheet[];
  /**
   * The law and her (SPEC 13.6): the government whose fine holds her in port (-1 for none), the customs paper
   * waiting to be read, and the back rooms she has found (places, in order).
   */
  law: { held: number; notice: Notice | null; rooms: number[] };
  tally: Tally;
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
  | { c: 'depart'; who: number; to: number; burn?: Burn }
  | { c: 'plot'; to: number; burn: Burn }
  | { c: 'unplot' }
  | { c: 'burn'; burn: Burn }
  | { c: 'plan'; blocks: PlanBlock[] }
  | { c: 'wait'; hours: number }
  | { c: 'buy'; good: Good; tons: number }
  | { c: 'sell'; good: Good; tons: number }
  | { c: 'supply'; what: 'fuel' | 'rations'; units: number }
  | { c: 'take'; job: number }
  | { c: 'pay'; amount: number }
  | { c: 'backRoom' }
  | { c: 'fence'; side: 'buy' | 'sell'; good: Good; tons: number }
  | { c: 'payFines' }
  | { c: 'noted' }
  | { c: 'choose'; choice: number }
  | { c: 'flyOn' }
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
