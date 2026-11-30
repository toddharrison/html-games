// GameState and commands (SPEC 17.3, 17.4). GameState is plain JSON: no classes, functions, or cycles.
// People are kept in ID order; nothing depends on object key order.

import type { LineId, PastId, TraitId, WantId } from '../content/crew.ts';
import type { Burn } from '../content/economy.ts';
import type { Good } from '../content/goods.ts';
import type { ComponentId } from '../content/ships/format.ts';
import type { Grade } from '../content/upkeep.ts';
import type { CreditorKind, Favour, Pledge } from '../content/credit.ts';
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
  | { kind: 'man'; station: string; spot?: number; doing: boolean; ordered?: boolean; skill?: Skill }
  | { kind: 'depart'; station: string; to: number; burn: Burn; doing: boolean; ordered?: boolean }
  /** SPEC 8.6: a repair with a spare of `grade`, or a jury-rig (no spare); at the fault's fixture, or a caught tell's. */
  | { kind: 'repair'; component: ComponentId; at: Node; out: boolean; doing: boolean; ordered?: boolean; grade?: Grade; jury?: boolean }
  /** SPEC 8.6: maintenance at a fixture of the component, until game time `until` (-1: until stood down or at the ceiling). */
  | { kind: 'maintain'; component: ComponentId; fixture: string; at: Node; out: boolean; until: number; doing: boolean; ordered?: boolean }
  /** SPEC 8.2: at the bench, two salvaged spares into one used; `done` ds of work at rate tenths. */
  | { kind: 'make'; station: string; done: number; doing: boolean; ordered?: boolean }
  /** SPEC 8.6: into a suit (on) or out of it at the suit lockers, `left` ds to go; then `then`. */
  | { kind: 'suit'; station: string; on: boolean; left: number; doing: boolean; ordered?: boolean; then?: Task }
  /** SPEC 8.1: shut or open the door at `at`, then step back to `back`. */
  | { kind: 'door'; at: Node; shut: boolean; back: Node | null; doing: boolean; ordered?: boolean }
  /** SPEC 8.8: an extinguisher on the fire round `at`. */
  | { kind: 'douse'; at: Node; doing: boolean; ordered?: boolean }
  /** SPEC 8.8: open or close a room's vent, at the engine board or a breaker panel. */
  | { kind: 'vent'; station: string; room: number; open: boolean; doing: boolean; ordered?: boolean }
  /** SPEC 13.4 (M4): `tons` of `good` moved into compartment `into` (-1: out to the open hold) at the hold's tie-downs; `left` ds of work. */
  | { kind: 'stow'; station: string; good: Good; tons: number; into: number; left: number; doing: boolean; ordered?: boolean }
  /** SPEC 11.5 (M4): treating person `who` beside them (`at`), `left` ds to go. */
  | { kind: 'treat'; who: number; at: Node; left: number; doing: boolean; ordered?: boolean };

/** A face for the service book's portrait (SPEC 12.5), as indices into content/crew.ts LOOK. */
export interface Look {
  build: number;
  skin: number;
  hair: number;
  hairTone: number;
  mark: number;
  wear: number;
}

/** A line of a service book (SPEC 12.5): a ship served on, her captain, the years, the berth. */
export interface BookLine {
  /** A ship of note, or -1 for one the chronicle never named (then `name`). */
  ship: number;
  name: string;
  /** Her captain then, a person of note, or -1. */
  captain: number;
  from: number;
  /** -1 while still aboard. */
  to: number;
  /** A text key's tail: what they were aboard. */
  berth: string;
  /** Struck out (a past they don't talk about). */
  struck: boolean;
}

/** A letter clipped into the book (SPEC 12.5): honest, generous, or written to be rid of them; or the captain's own. */
export interface Reference {
  kind: 'honest' | 'generous' | 'rid' | 'damning';
  /** The captain who wrote it (a person of note, or -1) and the ship. */
  from: number;
  ship: number;
  name: string;
  year: number;
  /** What the hand was really like: how an honest letter reads. */
  tone: 'good' | 'fair' | 'poor';
}

export interface Book {
  lines: BookLine[];
  refs: Reference[];
}

/** A past (SPEC 12.2): a template and what fills it from the chronicle, and the entry behind it. */
export interface Past {
  id: PastId;
  slots: Record<string, string | number>;
  entry: number;
}

/** A want (SPEC 12.2): what they are saving or staying for. */
export interface Want {
  id: WantId;
  sum: number;
  place: number;
  person: number;
  skill: Skill | '';
}

/** A hand looking for a berth (SPEC 12.1, 12.5): what their book says and what they ask. */
export interface Hand {
  id: number;
  /** Already a person of note (a former hand), or -1. */
  note: number;
  given: string;
  family: string;
  culture: number;
  age: number;
  home: number;
  trade: string;
  look: Look;
  skills: Record<Skill, number>;
  traits: TraitId[];
  lines: { id: LineId; polity: number }[];
  past: Past;
  want: Want;
  book: Book;
  wage: number;
  share: number;
  prefers: 'wage' | 'share';
  haggled: boolean;
}

/** A crew member's file (SPEC 12): who they are, what the captain knows, and how they stand. */
export interface CrewFile {
  hired: number;
  trade: string;
  look: Look;
  traits: TraitId[];
  lines: { id: LineId; polity: number }[];
  past: Past;
  want: Want;
  /** What the captain has learned: 'trait1', 'trait2', 'lines', 'want', 'past' (the first trait shows at hiring). */
  known: string[];
  /** 0-100 (SPEC 12.3). */
  mood: number;
  loyalty: number;
  terms: 'wage' | 'share';
  wage: number;
  share: number;
  /** Wages owed now, and paydays missed in a row (SPEC 12.4). */
  owed: number;
  missed: number;
  /** Paid to them aboard, toward their want. */
  saved: number;
  /** Their usual station (SPEC 9.4), and their berth. */
  post: string;
  berth: { station: string; spot: number };
  book: Book;
  /** Leaving at the next port, and why (a text key), or ''. */
  leaving: string;
  /** When the captain last talked with them, -1 never. */
  talked: number;
  /** The game time they will act on an alert in their trade (SPEC 9.4), or -1. */
  initiative: number;
  /** Systems they have seen, for a want to see the sector. */
  seen: number[];
  /** Days of the week just gone: hot meals, days ashore (for the mood step). */
  hotMeals: number;
  ashore: number;
}

export interface Person {
  id: number;
  role: 'captain' | 'crew';
  /** The tile they were last on. */
  at: Node;
  /** Tiles still to walk, the next first. */
  path: Node[];
  /** Millimetres walked from `at` toward `path[0]`. */
  along: number;
  task: Task | null;
  skills: Record<Skill, number>;
  /** Experience toward the next level of each skill, ds of work (SPEC 11.3). */
  xp: Record<Skill, number>;
  /** 0-100 in FATIGUE_POINT units (SPEC 10.6). */
  fatigue: number;
  /** Nodded off or dropped where they stand (SPEC 10.6), or down from harm (SPEC 8.8). */
  dozing: boolean;
  /** In a suit (SPEC 8.6). */
  suit: boolean;
  /** Harm, 0-100 (SPEC 8.8): grazed, wounded, grave at 100 (SPEC 11.5, content/upkeep.ts WOUNDS). */
  hurt: number;
  /** Grave: the game time they die unless treated, or -1 (SPEC 11.5). */
  dying: number;
  /** The wound has been treated: it heals faster (SPEC 11.5). */
  treated: boolean;
  /** The person of note in the sector this is (SPEC 5.2.6). */
  note: number;
  /** The crew member's file; null for the captain. */
  crew: CrewFile | null;
}

/** SPEC 8.5: a specific thing wrong with a component. Work done on its repair stays done. */
export interface Fault {
  kind: string;
  /** The fixture it names (SPEC 8.2); '' for the hull, which has none (then `at`, a tile of the room it opens). */
  fixture: string;
  at: number;
  /** How long it has gone unfixed, ds. */
  age: number;
  /** Repair work done, in ds x rate tenths; done when it reaches `need`. */
  done: number;
  need: number;
  /** Shut down to limp (SPEC 9.5): no more worse, the part gives nothing. */
  shut: boolean;
  /** Back after a jury-rig gave out: worse than before (SPEC 8.6). */
  back: boolean;
}

/** SPEC 8.4: a fault on its way, and its tell: when it arrives, and whether someone has caught it (a small job). */
export interface Tell {
  kind: string;
  fixture: string;
  at: number;
  /** Game time the fault arrives. */
  due: number;
  seen: boolean;
  done: number;
  need: number;
}

export interface ComponentState {
  id: ComponentId;
  /** In units of CONDITION_POINT, 0 to 100 points. */
  condition: number;
  ceiling: number;
  fault: Fault | null;
  tell: Tell | null;
  /** Repairs done this run; each is drawn as a patch on the part (SPEC 18.1). */
  patches: number;
  /** The grade of the part last fitted (SPEC 8.6). */
  grade: Grade;
  /** Game time a jury-rig gives out and its fault comes back, or -1 (SPEC 8.6); the fault it holds. */
  jury: number;
  juryKind: string;
  /** Her past's quirks for this part (SPEC 8.11): a QUIRKS id and the chronicle entry behind it. */
  quirks: { id: string; entry: number }[];
}

/** Something left aboard (SPEC 8.11): found at a fixture during maintenance; `found` is when, or -1. */
export interface Find {
  kind: string;
  fixture: string;
  slots: Record<string, string | number>;
  found: number;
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
  /** SPEC 13.7 (M4): in a hidden compartment (its index), absent in the open hold; bought without the duty (the back room). */
  hidden?: number;
  dark?: boolean;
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
  /** A creditor's job (SPEC 7.3): the loan its pay goes against; demanded (signed in at the berth) or offered. Absent on others. */
  loan?: number;
  demanded?: boolean;
}

/**
 * The first job (SPEC 4.5, 7.1, 18.6): the contract signed with the papers (a copy, kept after it is handed
 * over), the rule that chose its port, whether it has been handed over ashore, and the shipper's slip: a tick
 * per step in content/tutorial.ts SLIP_STEPS order, and whether it is put away. The slip is null when the form
 * skipped it.
 */
export interface FirstJob {
  job: Job;
  /** How the destination was chosen: 'work' (every test passed), or the fallback that found it. */
  rule: 'work' | 'far' | 'reach' | 'nearest';
  handed: boolean;
  slip: { done: boolean[]; away: boolean } | null;
}

/** The plan (SPEC 10.3): the captain's hours, in blocks, from `start`. */
export type PlanAct = 'helm' | 'engine' | 'sensors' | 'sleep' | 'rest' | 'accounts' | 'charts' | 'cook' | 'train' | 'talk' | 'maintain' | 'make';
export interface PlanBlock {
  act: PlanAct;
  hours: number;
  /** A talk's other person; a training block's skill; a maintenance block's part (else the neediest). */
  with?: number;
  skill?: Skill;
  part?: ComponentId;
}
/** One person's line of the watch bill (SPEC 10.3): their blocks, and the one being played (-1 before the first). */
export interface PlanRow {
  who: number;
  blocks: PlanBlock[];
  at: number;
}
export interface Plan {
  start: number;
  /** The captain's row first, then the crew in ID order. */
  rows: PlanRow[];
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

/** An offer on the loan form (SPEC 7.3): a creditor of the sector, and its terms for the sum asked. */
export interface LoanOffer {
  /** A reference: '#o3' a concern, '#p12' a private person of note. */
  creditor: string;
  kind: CreditorKind;
  /** Where they work from (a place), for their jobs. */
  base: number;
  sum: number;
  rateBp: number;
  months: number;
  installment: number;
  pledge: Pledge;
  favour: Favour;
  worseBp: number;
  /** The head's trait that coloured the terms (content/credit.ts CHARACTER), or ''. */
  character: string;
}

/** What the money was for, done once the form is signed (SPEC 7.3): she gets what she was short of. */
export type LoanThen =
  | { k: 'none' }
  | { k: 'supply'; what: 'fuel' | 'rations'; units: number }
  | { k: 'yard'; job: 'repair' | 'bringUp' | 'overhaul'; component: ComponentId }
  | { k: 'passingFuel' };

/** The application for an advance (SPEC 7.3, 18.6), on the counter, come by comms, or asked for at a desk. */
export interface LoanForm {
  reason: 'tow' | 'fuel' | 'rations' | 'yard' | 'desk';
  /** Marks short, and the sum asked. */
  short: number;
  sum: number;
  t: number;
  by: 'counter' | 'comms' | 'desk';
  offers: LoanOffer[];
  /** Creditors in reach who won't, and why (a text key). */
  refused: { creditor: string; why: string }[];
  then: LoanThen;
}

/** A loan besides the mortgage (SPEC 7.3): its creditor, its terms, and how she stands with it. */
export interface Loan extends LoanOffer {
  id: number;
  /** Game time it was signed. */
  t: number;
  /** What is owed now, and what is due now (this month's and arrears). */
  owed: number;
  due: number;
  /** The month (counted from 0) of its first bill, and of the last. */
  first: number;
  billed: number;
  bills: number;
  missed: number;
  /** Repaid, all told (interest and fees in it). */
  paid: number;
  /** A favour of theirs to be pinned at her next port; a job they demand at her next berth (SPEC 7.3). */
  favourDue: boolean;
  demandDue: boolean;
  /** Favours refused. */
  refusedJobs: number;
  /** '' while open; paid. */
  closed: '' | 'paid';
  /** In default (three behind): its collectors come to the berth (sim/collectors.ts). */
  collect: boolean;
}

/** New debt (SPEC 7.3): the loans, the form when one is out, her name with lenders, and creditors who won't again. */
export interface Credit {
  loans: Loan[];
  form: LoanForm | null;
  /** -100 to 100 (SPEC 7.5). */
  name: number;
  /** Creditors she defaulted with (references, in order). */
  burned: string[];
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
  /** Who plays each crew role (SPEC 14.1): person IDs. */
  cast: Record<string, number>;
}

/**
 * A charge on a sheet (SPEC 13.3): an offence (a key of content/law.ts OFFENCES), when and where, how bad, and
 * whether it is cleared. A charge that travels (SPEC 13.3) is copied to the next sheet: the copy keeps its `root`
 * (the first charge's id), and `sent` marks one that has gone on.
 */
export interface Charge {
  id: number;
  root: number;
  sent: boolean;
  offence: string;
  severity: number;
  t: number;
  place: number;
  /** '' while open; paid (the fine), or lapsed (time, SPEC 13.3). */
  cleared: '' | 'paid' | 'lapsed';
}

/** An authority's sheet on the captain and ship (SPEC 13.1-13.3): `auth` is `p<place>`, `s<system>`, or `g<polity>`. */
export interface Sheet {
  auth: string;
  charges: Charge[];
}

/** A permit (SPEC 13.7): a licensed good under a government, until a game time; a forgery has a quality 1-3 (0 for a real one). */
export interface Permit {
  polity: number;
  good: Good;
  until: number;
  quality: number;
}

/** An inspector's figure on the deck (SPEC 13.4): a walker like a person, and what it is doing there. */
export interface Walker {
  at: Node;
  path: Node[];
  along: number;
}

/**
 * An inspection at a berth (SPEC 13.4, 13.5). `declare`: the customs declaration waits to be signed with an
 * answer. `search`: the inspectors are aboard, walking `stops` (tiles; -1 for the open hold) in turn, each looked
 * at for `look` ds; then `leave`. What they find is gathered, and the notice laid when they go.
 */
export interface Inspection {
  t: number;
  place: number;
  polity: number;
  stage: 'declare' | 'search' | 'leave';
  /** What the declaration lists (the open hold, and anything she ticks besides), by good. */
  declared: Good[];
  /** Thoroughness 0-5 (SPEC 13.4), the bribe asked, and the chances of a bluff and a bribe, percent. */
  thorough: number;
  bribe: number;
  bluffOdds: number;
  bribeOdds: number;
  /** The answer given, and whether it came off. */
  answer: '' | 'comply' | 'bluff' | 'bribe';
  passed: boolean;
  party: Walker[];
  /** The places to look (a compartment's index, -1 the open hold), and the one being looked at, and ds there. */
  stops: number[];
  stop: number;
  look: number;
  /** Compartments found, goods seized, something left off the declaration found, the charges laid so far (ids), and people taken off (notes). */
  opened: number[];
  found: { good: Good; tons: number }[];
  lied: boolean;
  charges: number[];
  taken: number[];
}

/** A creditor's collectors at the berth (SPEC 7.3.1, 10.7): the loan, and what they want. */
export interface Collector {
  loan: number;
  place: number;
  due: number;
  fee: number;
  t: number;
}

/** A death (SPEC 11.5, 14.4): who, when, where, and how. */
export interface Death {
  note: number;
  role: 'captain' | 'crew';
  t: number;
  place: number;
  cause: string;
  /** A hand's file, for the epitaph. */
  crew: CrewFile | null;
}

/** The customs paper after an arrest (SPEC 13.6): what was found and seized, the charges, and the penalty. */
export interface Notice {
  /** An arrest, or the ship impounded for a lien (SPEC 7.3, 13.6). */
  kind: 'arrest' | 'impound';
  t: number;
  place: number;
  /** The arresting authority (`p`/`s`/`g` + id), and the government over it (-1 for none). */
  auth: string;
  polity: number;
  /** A lien's creditor (a reference) and what she must pay to be let go; '' and 0 for an arrest. */
  creditor: string;
  due: number;
  /** A false declaration was found out; compartments opened; hands taken off (notes). */
  lied: boolean;
  opened: number;
  taken: number[];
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
  kind: 'free' | 'repossessed' | 'sentenced' | 'dead';
  t: number;
  flyOn: boolean;
  /** Who: the court that sentenced her (a reference), or how she died (a text key's tail). Absent for the others. */
  by?: string;
}

/** What the run has done, for the file and the bot (SPEC 14.4, 17.7). */
export interface Tally {
  earned: Record<'haul' | 'courier' | 'fare' | 'trade' | 'event', number>;
  spent: Record<'fuel' | 'rations' | 'dock' | 'goods' | 'mortgage' | 'fees' | 'penalty' | 'event' | 'fines' | 'wages' | 'shares' | 'upkeep' | 'credit' | 'bribes' | 'papers' | 'medical', number>;
  trips: number;
  /** New debt (SPEC 7.3): loans signed, and the marks borrowed. */
  loans: number;
  borrowed: number;
  /** Crew turnover (SPEC 17.7): signed on, signed off by the captain, quit. */
  hired: number;
  fired: number;
  quit: number;
  /** Upkeep (SPEC 8.5-8.8): faults that arrived, times adrift, tows, fires. */
  faults: number;
  adrift: number;
  tows: number;
  fires: number;
  deadheads: number;
  /** M4: inspections, bribes taken, bluffs believed, arrests, impounds, collectors met, deaths aboard, the best single payout. */
  inspections: number;
  bribes: number;
  bluffs: number;
  arrests: number;
  impounds: number;
  collectors: number;
  deaths: number;
  best: number;
  jobs: number;
  late: number;
  failed: number;
  events: number;
}

/** An incident that needs action pace (SPEC 9.5): a fault on a component; fire or vacuum in a room; adrift. */
export interface Alert {
  id: number;
  kind: 'fault' | 'fire' | 'vacuum' | 'adrift' | 'dying';
  component: ComponentId | null;
  /** Someone dying (SPEC 11.5): their person ID. */
  who?: number;
  /** The room (an index into the plan's rooms) for fire and vacuum, else -1. */
  room: number;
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
    spares: Record<Grade, number>;
    /** Things left aboard by her past (SPEC 8.11). */
    finds: Find[];
    /** In FUEL_UNIT and RATION_UNIT (content/economy.ts). */
    fuel: number;
    rations: number;
    cargo: Lot[];
    /** Hidden compartments (SPEC 13.7): tons each holds, and a grade 1-3. */
    compartments: { tons: number; grade: number }[];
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
  /** The set first contract and its slip (SPEC 4.5, 18.6), or null if the sector offered nowhere to send it. */
  first: FirstJob | null;
  debt: Debt;
  /** New debt besides the mortgage (SPEC 7.3). */
  credit: Credit;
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
  law: {
    /** The place she is held at for fines (-1 none); impounded at for a lien (-1 none). */
    held: number;
    impounded: number;
    notice: Notice | null;
    rooms: number[];
    /** SPEC 13.7: permits and forged permits; a forged registry's quality (0 none) and whether it has been seen through somewhere. */
    permits: Permit[];
    registry: number;
    /** An informer's tip-off: governments that will search her harder at her next inspection there (SPEC 13.4). */
    tips: number[];
    inspection: Inspection | null;
    collector: Collector | null;
  };
  tally: Tally;
  /** The captain's background, as the chronicle has it (SPEC 11.4): a past, and the first contact (a person of note, -1 for none). */
  captain: { past: Past | null; contact: number; contactKind: string };
  people: Person[];
  /** Bonds between crew (SPEC 12.3): pairs a < b in ID order, -100 to 100. */
  bonds: { a: number; b: number; n: number }[];
  /** The hiring hall's board where she is docked (SPEC 12.5), and when it was last turned over. */
  hall: Hand[];
  hallAt: number;
  /** Hands who left her, still in the sector (SPEC 12.5): where they went ashore, and whether they bear a grudge. */
  former: { hand: Hand; place: number; t: number; grudge: boolean; how?: 'fired' | 'quit' | 'content' | 'arrested'; saved?: number; want?: Want }[];
  /** The captain's name as an employer (SPEC 7.5), -100 to 100. */
  employer: number;
  /** What the crew said lately (SPEC 12.6): the speaker, a text key and slots, the tick. Never read by the sim. */
  said: { who: number; key: string; slots: Record<string, string | number>; tick: number }[];
  /** A talk being had at the mess table (SPEC 12.3): with whom, and ds sat together so far (-1 not yet sat). */
  talking: { who: number; since: number; quiet: boolean } | null;
  /** The last game time a cook was at the stove (SPEC 9.3), -1 never. */
  stove: number;
  alerts: Alert[];
  /** SPEC 8.1, 8.8: shut doors (tile indices, sorted), fires (tile index and 0-100, sorted), air by room (AIR_POINT units), vented rooms (sorted). */
  doors: number[];
  fires: { i: number; n: number }[];
  air: number[];
  vents: number[];
  /** Adrift (SPEC 8.7): since when, the tow on its way (game time it comes, -1 none), its fee, and the port it tows her to. */
  adrift: { since: number; tow: number; fee: number; to: number; asked: boolean; offered: boolean } | null;
  /** When the rations ran out under way, or -1 (SPEC 8.7). */
  hungry: number;
  /** Yard work (SPEC 8.10): she can't cast off before this game time; -1 none. */
  yardUntil: number;
  log: LogLine[];
  /** The run's notable moments (SPEC 14.4): kept for the epitaph, unlike the log's last lines. */
  moments: LogLine[];
  /** Who died aboard (SPEC 11.5). */
  deaths: Death[];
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
  | { c: 'plan'; blocks: PlanBlock[]; rows?: { who: number; blocks: PlanBlock[] }[] }
  | { c: 'haggle'; hand: number }
  | { c: 'hire'; hand: number; terms: 'wage' | 'share' }
  | { c: 'discharge'; who: number; letter: 'honest' | 'generous' | 'damning' }
  | { c: 'payCrew'; who: number }
  | { c: 'talk'; who: number }
  | { c: 'wait'; hours: number }
  | { c: 'buy'; good: Good; tons: number }
  | { c: 'sell'; good: Good; tons: number }
  | { c: 'supply'; what: 'fuel' | 'rations'; units: number }
  | { c: 'take'; job: number }
  | { c: 'readBoard' }
  | { c: 'slip'; away: boolean }
  | { c: 'pay'; amount: number }
  | { c: 'apply'; sum: number }
  | { c: 'borrow'; offer: number }
  | { c: 'declineLoan' }
  | { c: 'payLoan'; loan: number; amount: number }
  | { c: 'backRoom' }
  | { c: 'fence'; side: 'buy' | 'sell'; good: Good; tons: number }
  | { c: 'payFines' }
  | { c: 'declare'; goods: Good[]; answer: 'comply' | 'bluff' | 'bribe' }
  | { c: 'permit'; good: Good }
  | { c: 'forge'; what: 'permit' | 'registry'; good?: Good }
  | { c: 'compartment'; grade: number }
  | { c: 'stow'; who: number; good: Good; tons: number; into: number }
  | { c: 'collector'; answer: 'pay' | 'cargo' | 'refuse' }
  | { c: 'treat'; who: number; patient: number }
  | { c: 'doctor'; patient: number }
  | { c: 'noted' }
  | { c: 'choose'; choice: number }
  | { c: 'flyOn' }
  | { c: 'repair'; who: number; component: ComponentId; grade?: Grade; jury?: boolean }
  | { c: 'maintain'; who: number; component: ComponentId; fixture?: string; hours?: number }
  | { c: 'limp'; component: ComponentId }
  | { c: 'make'; who: number }
  | { c: 'suit'; who: number; on: boolean }
  | { c: 'door'; who: number; at: Node; shut: boolean }
  | { c: 'douse'; who: number; at: Node }
  | { c: 'vent'; who: number; room: number; open: boolean }
  | { c: 'spares'; grade: Grade; n: number }
  | { c: 'yard'; job: 'repair' | 'bringUp' | 'overhaul'; component: ComponentId }
  | { c: 'standDown'; who: number }
  | { c: 'pause'; on: boolean }
  | { c: 'speed'; speed: Speed }
  | { c: 'pace'; pace: Pace };

/** A command as recorded: the tick it was applied before. A run is its seed plus a list of these. */
export interface Recorded {
  at: number;
  cmd: Command;
}
