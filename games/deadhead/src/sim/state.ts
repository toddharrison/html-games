// GameState and commands (SPEC 17.3, 17.4). GameState is plain JSON: no classes, functions, or cycles.
// People are kept in ID order; nothing depends on object key order.

import type { LineId, PastId, TraitId, WantId } from '../content/crew.ts';
import type { Burn } from '../content/economy.ts';
import type { Good } from '../content/goods.ts';
import type { OwnClass, TradeClass } from '../content/ships/classes.ts';
import type { ComponentId, DeckPlanData, FixtureKind, RoomKind } from '../content/ships/format.ts';
import type { Grade } from '../content/upkeep.ts';
import type { CreditorKind, Favour, Pledge } from '../content/credit.ts';
import type { SKILLS } from '../content/start.ts';
import type { BadIdea, ContactKind } from '../content/living.ts';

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
  | { kind: 'depart'; station: string; to: number; burn: Burn; doing: boolean; ordered?: boolean; stops?: boolean }
  /** SPEC 8.6: a repair with a spare of `grade`, or a jury-rig (no spare); at the fault's fixture, or a caught tell's. */
  | { kind: 'repair'; component: ComponentId; at: Node; out: boolean; doing: boolean; ordered?: boolean; grade?: Grade; jury?: boolean }
  /** SPEC 8.6: maintenance at a fixture of the component, until game time `until` (-1: until stood down or at the ceiling). */
  | { kind: 'maintain'; component: ComponentId; fixture: string; at: Node; out: boolean; until: number; doing: boolean; ordered?: boolean }
  /** SPEC 8.2: at the bench, two salvaged spares into one used; `done` ds of work at rate tenths. */
  | { kind: 'make'; station: string; done: number; doing: boolean; ordered?: boolean }
  /** SPEC 10.3, 18.6: the accounts at the desk, `left` ds to go; the shoebox sorted into the ledger at the end. */
  | { kind: 'accounts'; station: string; left: number; doing: boolean; ordered?: boolean }
  /** SPEC 8.2: the beasts in the hold fed and watered at `station`, `left` ds to go. */
  | { kind: 'tend'; station: string; left: number; doing: boolean; ordered?: boolean }
  /** SPEC 8.6: a spare of `grade` taken from the racks at `station`, `left` ds to go; then the repair it is for. */
  | { kind: 'fetch'; station: string; grade: Grade; left: number; doing: boolean; ordered?: boolean; then: Task }
  /** SPEC 8.6: into a suit (on) or out of it at the suit lockers, `left` ds to go; then `then`. */
  | { kind: 'suit'; station: string; on: boolean; left: number; doing: boolean; ordered?: boolean; then?: Task }
  /** SPEC 8.1: shut or open the door at `at`, then step back to `back`. */
  | { kind: 'door'; at: Node; shut: boolean; back: Node | null; doing: boolean; ordered?: boolean; quiet?: boolean }
  /** SPEC 8.8: an extinguisher on the fire round `at`. */
  | { kind: 'douse'; at: Node; doing: boolean; ordered?: boolean }
  /** SPEC 8.8: open or close a room's vent, at the engine board or a breaker panel. */
  | { kind: 'vent'; station: string; room: number; open: boolean; doing: boolean; ordered?: boolean }
  /** SPEC 13.4 (M4): `tons` of `good` moved into compartment `into` (-1: out to the open hold) at the hold's tie-downs; `left` ds of work. */
  | { kind: 'stow'; station: string; good: Good; tons: number; into: number; left: number; doing: boolean; ordered?: boolean }
  /** SPEC 11.5 (M4): treating person `who` beside them (`at`), `left` ds to go. */
  | { kind: 'treat'; who: number; at: Node; left: number; doing: boolean; ordered?: boolean }
  /** SPEC 10.7 (M4b): `tons` of `good` put out of the cargo hatch under way, `left` ds of work. */
  | { kind: 'dump'; station: string; good: Good; tons: number; left: number; doing: boolean; ordered?: boolean };

/** Gear (SPEC 11.6, M4b): carried or worn by one person, a quality 1-2 (+10% or +20%). Kinds in content/trouble.ts GEAR. */
export interface GearItem {
  kind: string;
  quality: number;
}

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
  /** When they last told the captain something of themselves (SPEC 12.3), -1 never: the next waits on it. */
  opened: number;
  /** The game time they will act on an alert in their trade (SPEC 9.4), or -1. */
  initiative: number;
  /** Systems they have seen, for a want to see the sector. */
  seen: number[];
  /** Days of the week just gone: hot meals, days ashore (for the mood step). */
  hotMeals: number;
  ashore: number;
  /** M4b (SPEC 9.4, 8.8): fled a room on fire or losing its air, and the door they came out by (-1 none), to shut behind them. */
  fled?: { room: number; door: number };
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
  /** What they carry and wear (SPEC 11.6). */
  gear: GearItem[];
  /** A spare in hand, fetched from the racks for a repair (SPEC 8.6); it is fitted from the stores' count, and put back when the job is dropped. */
  carry?: Grade;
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
  /** SPEC 10.7 (M4b): hove to for a contact (no way made); overburning from the engine board. */
  hove: boolean;
  overburn: boolean;
  /** SPEC 5.10.5 (M5s): the regions she is in, as looked at each hour; absent before the sky. */
  sky?: number[];
  /** SPEC 10.10: the way stations she means to call at, still ahead, by progress; absent if none. */
  stops?: { at: number; lane: number }[];
  /** Alongside a way station: its lane, the ds left alongside, and whether the keeper's chit still waits. */
  along?: { lane: number; left: number; chit: boolean };
  /** A hull of the fleet in tow behind her Mule (SPEC 6.9.10): the call it answers, and the fee when they are in. */
  tow?: { call: number; fee: number };
}

/**
 * Another ship on the scope (SPEC 10.7, M4b): who she is, her class (how far off she is seen) and speed, what
 * she wants of us, and how far off she is. `seen` once the sensors have her; `known` once she is made out (until
 * then the scope says "unknown"). Range in metres, speed in km an hour; she closes at her speed less ours.
 */
export interface Contact {
  id: number;
  kind: 'patrol' | 'pirate' | 'collector' | 'hunter' | 'trader';
  /** Whose: a government (`#g`), a band (`#o`), a creditor's reference, or '' for a trader. */
  who: string;
  /** The person of note who speaks for them, or -1; the chronicle entry behind them (a band's founding), or -1. */
  head: number;
  reason: number;
  /** The government whose law a patrol (or a hunter's warrant) carries, -1 for none; a collector's loan, -1. */
  polity: number;
  loan: number;
  cls: OwnClass;
  /** A trader that is one of the fleet's hulls (SPEC 6.9.5): her number. */
  hull?: number;
  /** Her name, where she is a hull with one (SPEC 8.9.1): a navy's ship of note, a hull a band took, a capital's Palfrey. */
  name?: string;
  range: number;
  speed: number;
  /** 'pass': not after her (a trader, a patrol that waves her on); else what they want when they are alongside. */
  wants: 'pass' | 'inspect' | 'arrest' | 'cargo' | 'collect';
  seen: boolean;
  known: boolean;
  /** closing; chase (the last minutes, action pace); alongside (caught, or hove to); gone. */
  stage: 'closing' | 'chase' | 'alongside' | 'gone';
  /** Game time she came on, and when she gives up. */
  t: number;
  until: number;
  /** They have hailed her to heave to (at the chase's range), and when; she ran from the law (the charge laid). */
  hailed: number;
  ran: boolean;
  /** Fighters aboard her and their Fighting (SPEC 15.1). */
  crew: number;
  quality: number;
}

/**
 * Who is alongside (SPEC 10.7, 15.1, M4b): pirates' demand, a creditor's people, hunters, or the law come to
 * arrest her. Answered with pay, cargo, a bluff, surrender, or a fight.
 */
export interface Boarding {
  contact: number;
  kind: 'pirate' | 'collector' | 'hunter' | 'arrest';
  who: string;
  head: number;
  reason: number;
  polity: number;
  loan: number;
  /** What they want in marks (pirates and hunters: the price of going; collectors: due and fee). */
  sum: number;
  /** The chance a bluff comes off, percent. */
  bluffOdds: number;
  t: number;
}

/** A text fight (SPEC 15.1, M4b): who stands with the captain, who they face, and how it goes, round by round. */
export interface Fight {
  t: number;
  foe: 'pirate' | 'collector' | 'hunter' | 'law' | 'thugs';
  who: string;
  /** What they are after (SPEC 15.1). */
  goal: 'cargo' | 'person' | 'money' | 'away';
  where: 'ship' | 'shore';
  stage: 'sides' | 'rounds' | 'over';
  /** Person IDs standing with the captain (the captain first); who would not, and why (a text key). */
  side: number[];
  refused: { who: number; why: string }[];
  /** Hands who broke and ran from it. */
  fled: number[];
  /** Their fighters: harm 0-100 each (down at FIGHT.downAt), and their Fighting. */
  foes: number[];
  quality: number;
  /** How near they are to their goal, 0-3 (3: they have it), and their nerve, 0-100. */
  ground: number;
  nerve: number;
  round: number;
  /** What happened, newest last: text keys and slots. */
  lines: LogLine[];
  result: '' | 'won' | 'lost' | 'terms' | 'ran';
  /** Theirs killed (an officer killed is severity 5, SPEC 13.3). */
  killed: number;
  /** The contact or boarding it came from (-1 none), and the loan of a collector. */
  contact: number;
  loan: number;
  polity: number;
  sum: number;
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
  /** Livestock (SPEC 8.2): days it went without feed and water. */
  thin?: number;
}

/** A port's market (SPEC 6.2): stock and target per good, in GOODS order, hundredths of a ton. */
export interface Market {
  place: number;
  stock: number[];
  target: number[];
}

/**
 * A working ship (SPEC 6.9.1): one of the chronicle's (`note`, her name and master read from the sector) or a tramp
 * (her own `name` and `master`). At a berth (`to` -1, casting off at `due`) or under way from `at` to `to`, due at
 * `due`. `month`: what she has cleared this month; `months`: the months before it. `laid`: months she has been laid up, 0 while she works.
 */
export interface Hull {
  id: number;
  note: number;
  name: string;
  master: string;
  cls: TradeClass;
  home: number;
  at: number;
  /** The port she came in from, or -1. */
  from: number;
  to: number;
  left: number;
  due: number;
  /** What she carries, and the freight owed on each lot when it is landed. */
  lots: { good: Good; tons: number; freight: number }[];
  /** The mail aboard (SPEC 6.9.6): sacks for a port, their oldest postmark. */
  sacks: { to: number; n: number; t: number }[];
  month: number;
  months: number[];
  idle: number;
  laid: number;
  /** Taken up by a navy at war (SPEC 6.9.8): whose, and until when. Absent otherwise. */
  req?: { polity: number; until: number };
  /** A packet's fares aboard (SPEC 6.9.1), under way. Absent otherwise. */
  fares?: number;
  /** A tug out on a tow (SPEC 8.8, 8.9.1): until when. Absent in her berth. */
  out?: number;
  /** Stopped on her way and calling (SPEC 6.9.10): since when. Absent while she makes way. */
  stop?: number;
  /** The time she has lain stopped on this voyage, once under way again: her day moved on by as much. */
  lost?: number;
  /** Coming in under tow (SPEC 6.9.10): the tug's number, or -1 behind the captain's own Mule. */
  tow?: number;
}

/**
 * A hull of the fleet stopped on her way and calling for help (SPEC 6.9.10): why, what she needs, whether a port
 * has heard, the tug that has put out for her and when it comes up, and the day she is given up.
 */
export interface Call {
  id: number;
  hull: number;
  t: number;
  cause: 'breakdown' | 'flare' | 'dry' | 'robbed' | 'fire';
  need: 'spares' | 'fuel' | 'off';
  heard: boolean;
  tug: number;
  tugAt: number;
  until: number;
  /** The captain has had the call; she passed it by; she has it in tow behind her own Mule. */
  told?: boolean;
  passed?: boolean;
  mine?: boolean;
}

/** A line on the harbours' boards (SPEC 6.9.5): a hull in, out, laid up, or fitted out at `place`; `other` where from or for. */
export interface Movement {
  t: number;
  hull: number;
  /** Her name and class then: the board still reads once she is gone. */
  name: string;
  cls: Hull['cls'];
  kind: 'in' | 'out' | 'laid' | 'fitted';
  place: number;
  other: number;
  tons: number;
  good: Good | null;
  /** In, and robbed on the way of this many tons (SPEC 6.9.7). */
  robbed?: number;
  /** In through a blockade, or back where she sailed from, turned by one (SPEC 6.9.8). */
  blockade?: 'ran' | 'turned';
  /** In under tow (SPEC 6.9.10): the tug's name, or '' behind the captain. */
  towed?: string;
}

/**
 * A band's raiders on a hull (SPEC 6.9.7): where (a lane, or a system with `lane` -1), and how it went. She
 * outran them, a cutter drove them off (`polity`), she was robbed of `tons` (mostly `good`), or taken whole.
 * A hull taken is still expected where she was bound until she is overdue: `from`, `to`, `due`.
 * A blockade's work is kept here too (SPEC 6.9.8; `band` -1, `polity` the blockader): she ran it, was turned
 * back, or was made a prize.
 */
export interface Raid {
  t: number;
  band: number;
  hull: number;
  name: string;
  master: string;
  cls: Hull['cls'];
  lane: number;
  system: number;
  what: 'outran' | 'drivenOff' | 'robbed' | 'taken' | 'ran' | 'turned' | 'prize' | 'missing';
  polity: number;
  tons: number;
  good: Good | null;
  from: number;
  to: number;
  due: number;
}

/** A piece of weather (SPEC 5.11.2): a flare season in a system, a storm over a port, a front on a lane (`more` days longer while it lasts). */
export interface Weather {
  kind: 'flare' | 'storm' | 'front';
  system: number;
  place: number;
  lane: number;
  from: number;
  until: number;
  more: number;
}

/** What the captain saw of a market, and when (SPEC 6.5): prices a ton, in GOODS order, 0 if not traded. */
export interface Known {
  place: number;
  t: number;
  buy: number[];
  sell: number[];
}

/**
 * The mail (SPEC 7.6, M5+): sacks waiting in a post office's pigeonhole, posted at `from` for `to`, `t` the oldest
 * postmark among them.
 */
export interface Pigeonhole {
  from: number;
  to: number;
  n: number;
  t: number;
}

/**
 * Sacks aboard (SPEC 7.6), for a mail job (`job`): from, to, how many, the oldest postmark; the news their post
 * office had heard when they came aboard (chronicle entries); contraband put in them (SPEC 13).
 */
export interface MailBag {
  job: number;
  from: number;
  to: number;
  n: number;
  t: number;
  heard: number[];
  /** When they came aboard: the letters posted before it ride with them. */
  loaded: number;
  /** Goods put in them by a fence (SPEC 7.6); `opened`: a sack opened by an inspection. */
  hidden?: { good: Good; tons: number; cost: number };
  opened?: boolean;
}

/**
 * A mail contract (SPEC 7.6): a post's run between two ports, signed at `from`; the retainer on the 1st for a month
 * with the pair's mail carried both ways (`out`: from to to, `back`), and the months missed in a row.
 */
export interface MailContract {
  id: number;
  post: string;
  from: number;
  to: number;
  retainer: number;
  since: number;
  out: boolean;
  back: boolean;
  missed: number;
}

/** A job (SPEC 7.1): on a board, or taken. */
export interface Job {
  id: number;
  kind: 'haul' | 'courier' | 'fare' | 'mail';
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
  /** Mail (SPEC 7.6): the sacks, and the contract they are carried under. */
  sacks?: number;
  mailContract?: number;
  /** A creditor's job (SPEC 7.3): the loan its pay goes against; demanded (signed in at the berth) or offered. Absent on others. */
  loan?: number;
  demanded?: boolean;
  /**
   * M5a (SPEC 7.1, 7.2): a contact's job: the person of note it is for; their own goods, not the market's (`stores`);
   * a load banned where it goes (`smuggle`); the chronicle entry behind it; a bad idea's steps.
   */
  contact?: number;
  stores?: boolean;
  smuggle?: boolean;
  /** Danger money in the pay (SPEC 6.9.7): percent over the rate, for raiders on the way. Absent if none. */
  danger?: number;
  why?: number;
  idea?: IdeaJob;
}

/** A bad idea (SPEC 7.1, M5a): its kind, the step she is on, each step's port, what fills its slips, the government it crosses. */
export interface IdeaJob {
  id: BadIdea;
  step: number;
  places: number[];
  slots: Record<string, string | number>;
  polity: number;
  /** The lift's passenger is aboard. */
  aboard: boolean;
}

/** A contact (SPEC 7.2, M5a): a person of note she deals with, where, how she met them, and how far they trust her. */
export interface Acquaintance {
  note: number;
  kind: ContactKind;
  place: number;
  /** 0-100. */
  trust: number;
  met: number;
  how: 'background' | 'introduced' | 'bar';
  /** Who introduced them (a person of note), or -1. */
  by: number;
  /** Burned (SPEC 7.2): they deal with her no more. */
  burned: boolean;
  done: number;
  failed: number;
  /** When she last stood them a drink, and last passed an hour with them (SPEC 7.2); -1 never. */
  drank: number;
  chatted: number;
  /** What an hour's talk has told her of them: how many things in all, and how many of their traits. */
  told: number;
  nature: number;
  /** When their jobs were last turned over, an introduction last made, a quiet word last said, a wreck last told; -1 never. */
  offered: number;
  intro: number;
  word: number;
  wreck: number;
}

/** What a rumour says (SPEC 14.2): a price paid, a hard search, pirates working a system, a wreck, someone with work, trouble coming. */
export type Claim =
  | { k: 'price'; place: number; good: Good; price: number }
  | { k: 'patrol'; polity: number; system: number }
  | { k: 'pirates'; band: number; system: number }
  | { k: 'wreck'; ship: number; system: number }
  | { k: 'work'; person: number; place: number }
  | { k: 'politics'; a: number; b: number; what: 'embargo' | 'war' };

/** What is going round the sector (SPEC 14.2): made from the real state at `t`, at a place, citing its cause. */
export interface Talk {
  t: number;
  origin: number;
  claim: Claim;
  entry: number;
}

/** A rumour she heard (SPEC 14.2): where, who told it, the claim as told, and how it turned out. The truth is never shown. */
export interface Rumour {
  id: number;
  t: number;
  place: number;
  via: 'bar' | 'contact' | 'crew' | 'post' | 'story';
  /** Who told it: a person of note, or '' (a stranger at the bar). */
  source: string;
  told: 'true' | 'exaggerated' | 'false';
  claim: Claim;
  /** When what it says was so (the talk's day). */
  from: number;
  entry: number;
  checked: '' | 'right' | 'stale' | 'overblown' | 'wrong';
}

/** A story she heard (SPEC 14.3): the entry it tells, how far grown in the telling (0-3), who told it, and the wreck it points at. */
export interface Heard {
  t: number;
  place: number;
  entry: number;
  teller: string;
  step: number;
  wreck: { ship: number; system: number } | null;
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
  /**
   * The postmaster's note (SPEC 18.6, 7.6): a tick per step in POST_STEPS order, whether it is put away, and the
   * first mail job taken (its id and port; -1 until then). Absent when the slip is off or there is no mail to teach.
   */
  post?: { done: boolean[]; away: boolean; job: number; to: number } | null;
}

/** The plan (SPEC 10.3): the captain's hours, in blocks, from `start`. */
export type PlanAct = 'helm' | 'engine' | 'sensors' | 'sleep' | 'rest' | 'accounts' | 'charts' | 'cook' | 'train' | 'talk' | 'maintain' | 'make' | 'tend';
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
  /**
   * Where it was posted (SPEC 7.6: her letters travel as mail), -1 for one handed to her; the ports her own sacks
   * brought it to before traffic did.
   */
  from: number;
  brought?: number[];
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
  /** Paid in advance against the next bill (SPEC 7.3): marks the lender holds to her account for the 1st. */
  ahead: number;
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

/**
 * A line of a delivery receipt (SPEC 7.1, 18.6): a job handed over (or not), what it paid, any penalty, whether
 * it was late or never delivered, and whether its pay went against a loan (SPEC 7.3) instead of into her hand.
 */
export interface DeliveryLine {
  kind: Job['kind'];
  giver: string;
  from: number;
  good: Good | null;
  tons: number;
  sacks?: number;
  pay: number;
  penalty: number;
  late: boolean;
  gone: boolean;
  loan: boolean;
}

/**
 * The consignee's receipt (SPEC 7.1, 18.6): what was handed over where, to be signed; signed, it goes in the
 * shoebox. `dark`: work the law objects to (a smuggled load, a bad idea): a scrap in pencil, never signed, pocketed.
 */
export interface Delivery {
  t: number;
  /** Where (a place), or -1 under way (a bad idea gone wrong). */
  place: number;
  dark: boolean;
  lines: DeliveryLine[];
}

/** An event being shown (SPEC 14.1): its id and what fills its slots. */
export interface EventNow {
  id: string;
  slots: Record<string, string | number>;
  /** Chances of each choice's check, percent, or -1 for none. */
  odds: number[];
  /** Who plays each crew role (SPEC 14.1): person IDs. */
  cast: Record<string, number>;
  /** M5a: the job it is a step of (a bad idea, SPEC 7.1), or the wreck it is the outing to (SPEC 7.1, salvage). */
  job?: number;
  wreck?: number;
  /** A call for help (SPEC 6.9.10): the call it is, or a band's false one. */
  call?: number;
  lure?: number;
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
  /** '' while open; paid (the fine), lapsed (time, SPEC 13.3), or a contact's quiet word (SPEC 7.2, M5a). */
  cleared: '' | 'paid' | 'lapsed' | 'word';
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
 * The declaration at a berth and the inspection it may bring (SPEC 13.4, 13.5). `declare`: the customs declaration
 * waits to be signed (at every berth under a government's customs). Signed, customs waves her through unless
 * `check`; checked, `called`: they mean to come aboard, and wait for an answer. `search`: the inspectors are aboard,
 * walking `stops` in turn (a compartment's index; -1 the open hold's look, at its deepest stack; `-2 - n` a glance
 * at stack `n` on the way in), each looked at for `look` ds; then `leave`. What they find
 * is gathered, and the notice laid when they go.
 */
export interface Inspection {
  t: number;
  place: number;
  polity: number;
  stage: 'declare' | 'called' | 'search' | 'leave';
  /** Customs means to look (rolled when the declaration is handed over, never shown until it is signed). */
  check: boolean;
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
  /** M4b: held by a patrol under way: the system's sheet the charges go on (absent at a berth). */
  auth?: string;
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
  /** `sold`: she sold up and left the trade (SPEC 8.10). */
  kind: 'free' | 'repossessed' | 'sentenced' | 'dead' | 'sold';
  t: number;
  flyOn: boolean;
  /**
   * Who: the court that sentenced her (a reference), how she died (a text key's tail), or who took the hull she
   * sold up (`#o<id>` a lender, `#l<place>` a yard). Absent for the others.
   */
  by?: string;
}

/** What the run has done, for the file and the bot (SPEC 14.4, 17.7). */
/** Someone at a card table (SPEC 7.7): a person of note, the master of a hull lying in port, a local, or the house's dealer. */
export interface CardSeat {
  kind: 'person' | 'master' | 'local' | 'dealer';
  /** The person of note (a master of a ship of note is one), or -1. */
  note: number;
  /** A tramp's master's name (a local's is a text key), and a master's ship; '' otherwise. */
  name: string;
  ship: string;
  /** Marks on the table in front of them, and what they sat down with. */
  purse: number;
  came: number;
  /** How they play (CARDS.traits): looser, readier to bluff, harder to read. */
  loose: number;
  bluff: number;
  guard: number;
  /** This hand: their cards, whether they are still in, what they have put in, how many they drew, what they last did. */
  cards: number[];
  in: boolean;
  paid: number;
  drew: number;
  did: '' | 'drew' | 'bet' | 'stayed' | 'folded';
  /** They opened on nothing. */
  bluffing: boolean;
  /** Cleaned out: they have got up. */
  out: boolean;
}

export interface CardTable {
  place: number;
  /** The ante, marks. */
  stake: number;
  seats: CardSeat[];
  deck: number[];
  /** Her three cards. */
  hand: number[];
  /**
   * Sat down with nothing dealt; cards dealt and hers to throw in; the betting hers to answer; the hand shown; the
   * watch in the door and hers to answer (`raid`); the raid over, and only getting up left (`raided`).
   */
  stage: 'sit' | 'draw' | 'bet' | 'shown' | 'raid' | 'raided';
  /**
   * A raid on a game against the law (SPEC 7.7): the sergeant's price and the chance he takes it, the chair that
   * told (-1 if none is known), her answer ('' not yet; `bought` a bribe taken, `refused` one that wasn't), what
   * of hers the watch took off the table, and whether a charge for gaming was laid.
   */
  raid?: { sum: number; odds: number; informer: number; answer: '' | 'quiet' | 'bought' | 'refused'; taken: number; charged: boolean };
  pot: number;
  /** What she has put in this hand; the bet standing against her, marks; who made it (a seat), or -1. */
  paid: number;
  toCall: number;
  opener: number;
  /** This sitting: hands played, the times she looked the table over, her marks up or down, and what the house has taken. */
  hands: number;
  looks: number;
  net: number;
  raked: number;
  /** Her read of the one who bet, this hand: '' not tried. */
  read: '' | 'strong' | 'bluff' | 'none';
  /** How the last hand went: the winners (-1 is her), the pot, the house's cut, each winner's share, hers of it. */
  last: { winners: number[]; pot: number; rake: number; share: number; net: number; shown: boolean; folded: boolean } | null;
}

export interface Tally {
  earned: Record<'haul' | 'courier' | 'fare' | 'mail' | 'trade' | 'event' | 'cards', number>;
  spent: Record<'fuel' | 'rations' | 'dock' | 'goods' | 'mortgage' | 'fees' | 'penalty' | 'event' | 'fines' | 'wages' | 'shares' | 'upkeep' | 'credit' | 'bribes' | 'papers' | 'medical' | 'gear' | 'pirates' | 'favours' | 'cards', number>;
  /** Way stations called at (SPEC 10.10); absent before them. */
  wayStops?: number;
  /** Calls for help (SPEC 6.9.10): hulls she stood by and it answered, calls she passed by, false calls she stood to. */
  stoodBy?: number;
  passedBy?: number;
  lured?: number;
  /** Hands of cards played (SPEC 7.7): `earned.cards` and `spent.cards` are each hand's winnings or losses. */
  cardHands?: number;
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
  /** M5a: contacts met; their jobs done; smuggled loads delivered; bad ideas seen through; wrecks stripped; rumours heard. */
  met: number;
  contactJobs: number;
  smuggled: number;
  ideas: number;
  salvaged: number;
  heard: number;
  /** M4b: contacts on the scope (not traders), by kind; chases; escapes; boardings; fights, won and lost; taken in. */
  contacts: number;
  patrols: number;
  pirates: number;
  chases: number;
  escapes: number;
  boarded: number;
  fights: number;
  won: number;
  lost: number;
  escorted: number;
  jobs: number;
  late: number;
  failed: number;
  events: number;
}

/** An incident that needs action pace (SPEC 9.5): a fault on a component; fire or vacuum in a room; adrift. */
export interface Alert {
  id: number;
  kind: 'fault' | 'fire' | 'vacuum' | 'adrift' | 'dying' | 'contact';
  component: ComponentId | null;
  /** Someone dying (SPEC 11.5): their person ID; a contact in a chase (SPEC 10.7): its id. */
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
    /** Her class (SPEC 8.9). */
    plan: string;
    /** Her own deck plan (SPEC 8.12): her class's as drawn until a yard changes it. Read through `planOf`. */
    decks: DeckPlanData;
    /** The plan's key (`sim/plans.ts` `planKey`): set with `decks`, by `setPlan`. */
    decksKey: string;
    name: string;
    /** Her place in the sector's list of ships (SPEC 8.11). */
    note: number;
    /** The place she is docked at, or null in flight. */
    docked: number | null;
    /** Game time she docked. */
    dockedAt: number;
    spares: Record<Grade, number>;
    /** Livestock aboard (SPEC 8.2): when its day's feed was last given (absent with none aboard). */
    fed?: number;
    /** Mail sacks aboard (SPEC 7.6). */
    mail: MailBag[];
    /** Packs of medical stores in the cabinet (SPEC 8.7, 11.5). */
    medical: number;
    /** Things left aboard by her past (SPEC 8.11). */
    finds: Find[];
    /** In FUEL_UNIT and RATION_UNIT (content/economy.ts). */
    fuel: number;
    rations: number;
    cargo: Lot[];
    /** Tiles where a refit cut a bulkhead out (SPEC 8.12, 8.11), sorted: the deck keeps the line of it. Absent with none. */
    seams?: number[];
    /** Hidden compartments (SPEC 13.7): tons each holds, and a grade 1-3. */
    compartments: { tons: number; grade: number }[];
    components: ComponentState[];
  };
  flight: Flight | null;
  flights: number;
  money: number;
  /** The course plotted on the chart (SPEC 10.1), or null. */
  /** The course plotted (SPEC 10.1); `stops`: calling at the way stations on it (SPEC 10.10). */
  course: { to: number; burn: Burn; stops?: boolean } | null;
  plan: Plan | null;
  /** Passing time in port until this game time (SPEC 4.3), or null. */
  wait: number | null;
  /** The card table she is sat at (SPEC 7.7, sim/cards.ts), or null. */
  table: CardTable | null;
  /** The hands of cards she has played at a port in a day (a table breaks up after an evening's worth), or null. */
  cardsDay: {
    place: number;
    day: number;
    hands: number;
    /** The watch has been through (SPEC 7.7). */
    raided?: boolean;
    /** She has looked the table over today: the informer's chair, a clean table, or nothing made of it. */
    looked?: { result: 'informer' | 'clean' | 'none'; seat: number };
  } | null;
  markets: Market[];
  /** Each good's output across the sector, percent of the table (sim/market.ts `outputScale`). */
  output: number[];
  /** Works stopped by a strike (SPEC 5.5): the place, the industry, until when, and the entry. */
  strikes: { place: number; kind: string; until: number; entry: number }[];
  known: Known[];
  /** The fleet (SPEC 6.9): every working hull, in ID order; the harbours' boards; the next hull's number. */
  fleet: Hull[];
  shipping: Movement[];
  /** The sky's motion (SPEC 5.11.1, sim/orbits.ts): each body's orbit as the run opened, and each place's offset from its body (null: it holds still). */
  orbits: { day0: number; bodies: { r: number; a0: number; period: number; ex: number; ey: number }[]; places: ({ dx: number; dy: number } | null)[] };
  /** The weather now (SPEC 5.11.2), in the order it began. */
  weather: Weather[];
  /** Rushes (SPEC 6.9.9): a place people have come to for a strike, a boom, or a founding, until when, and the entry behind it. */
  rushes: { place: number; until: number; entry: number }[];
  /** The raids of late (SPEC 6.9.7), oldest first. */
  raids: Raid[];
  /** The hulls stopped and calling now (SPEC 6.9.10), oldest first. */
  calls: Call[];
  nextHull: number;
  board: Job[];
  contracts: Job[];
  /** The set first contract and its slip (SPEC 4.5, 18.6), or null if the sector offered nowhere to send it. */
  first: FirstJob | null;
  debt: Debt;
  /** New debt besides the mortgage (SPEC 7.3). */
  credit: Credit;
  post: Letter[];
  receipts: Receipt[];
  /** Delivery receipts waiting on the counter (SPEC 7.1, 18.6), the first shown: the receipt, then any scrap. */
  deliveries: Delivery[];
  /** Signed delivery receipts in the shoebox (SPEC 18.6), oldest first; the ledger sorts those up to `ledgerAt`. */
  shoebox: Delivery[];
  /** The ship's gear locker (SPEC 11.6): gear nobody carries. Arms in it are stowed, not carried. */
  locker: GearItem[];
  /** When the accounts were last done (SPEC 10.3): the ledger covers receipts to here. -1 never. */
  ledgerAt: number;
  /** News of the run's own months: chronicle entries and where they happened (SPEC 5.8). */
  /** News of the month's history (SPEC 5.8); `brought`: ports she carried it to in the mail before traffic did (SPEC 7.6). */
  /** `heard`: the systems a hull has carried it to, and when (SPEC 6.9.6); its own system has it at once. */
  news: { entry: number; system: number; t: number; brought?: number[]; heard?: { system: number; t: number }[] }[];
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
    /** Taken in by the law under way (SPEC 10.7, M4b): the charges and what was found, decided at the port she is brought to. */
    escort: { polity: number; auth: string; charges: number[]; found: { good: Good; tons: number }[] } | null;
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
  adrift: { since: number; tow: number; fee: number; to: number; asked: boolean; offered: boolean; tug?: number } | null;
  /** When the rations ran out under way, or -1 (SPEC 8.7). */
  hungry: number;
  /** Yard work (SPEC 8.10): she can't cast off before this game time; -1 none. */
  yardUntil: number;
  log: LogLine[];
  /** The run's notable moments (SPEC 14.4): kept for the epitaph, unlike the log's last lines. */
  moments: LogLine[];
  /** Who died aboard (SPEC 11.5). */
  deaths: Death[];
  /**
   * Other ships (SPEC 10.7, M4b): the contacts on the scope, the one whose report is out (a contact seen hours
   * out: the paper waits to be answered), and the next game time one is rolled for.
   */
  scope: { contacts: Contact[]; slip: number; next: number };
  /** Someone alongside with a demand (SPEC 10.7), and a text fight under way (SPEC 15.1). */
  boarding: Boarding | null;
  fight: Fight | null;
  /** M5a (SPEC 7.2): her contacts, in the order she met them. */
  contacts: Acquaintance[];
  /** M5a (SPEC 14.2, 14.3): what is going round the sector, the rumours she has heard (the notebook), the stories. */
  talk: Talk[];
  rumours: Rumour[];
  stories: Heard[];
  /** Chronicle entries learned in play (SPEC 5.8), sorted: the almanac shows them beside the well known. */
  learned: number[];
  /** Salvage (SPEC 7.1): wrecks she has stripped (ships of note), and an outing under way. */
  salvage: { stripped: number[]; out: { ship: number; system: number; until: number } | null };
  /**
   * The mail (SPEC 7.6, M5+): the post offices' pigeonholes (by from, then to), her mail contracts, and her name
   * with each post (`g` + a government's id, or `p` + a free port's), -100 to 100.
   */
  mail: Pigeonhole[];
  mailContracts: MailContract[];
  postNames: { post: string; n: number }[];
  /** Her notes on each government (SPEC 5.8): berths under it, checks, bribes taken. In polity order. */
  lawSeen: { polity: number; berths: number; checks: number; bribes: number }[];
  /** Counts the sim's autosave points (SPEC 4.7); the platform saves when it changes. */
  saveMarks: number;
  nextId: number;
}

/**
 * One change of a refit (SPEC 8.12, sim/refit.ts), in the plan's frame: an inside tile made bulkhead, floor, or
 * door; a fitting moved (and turned clockwise by quarter turns), taken out, or fitted new from the yard's patterns
 * (it takes the first free id of its kind: `bunk`, `bunk2`...); a room drawn or redrawn by its id, or struck out.
 */
export type RefitChange =
  | { k: 'tile'; deck: number; x: number; y: number; to: 'wall' | 'floor' | 'door' }
  | { k: 'move'; id: string; deck: number; x: number; y: number; turn?: number }
  | { k: 'remove'; id: string }
  | { k: 'add'; kind: FixtureKind; deck: number; x: number; y: number; turn?: number }
  | { k: 'room'; id: string; kind: RoomKind; deck: number; x: number; y: number; w: number; h: number }
  | { k: 'unroom'; id: string };

/** What the UI may ask for (SPEC 17.4). Applied at a step boundary. */
export type Command =
  | { c: 'walk'; who: number; to: Node }
  | { c: 'man'; who: number; station: string; spot?: number }
  | { c: 'depart'; who: number; to: number; burn?: Burn; stops?: boolean }
  | { c: 'plot'; to: number; burn: Burn; stops?: boolean }
  | { c: 'wayFuel'; units: number }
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
  | { c: 'slip'; away: boolean; gone?: boolean }
  | { c: 'readPost' }
  | { c: 'postNote'; away: boolean; gone?: boolean }
  | { c: 'pay'; amount: number }
  /** Next month's payment made now (SPEC 7.3). */
  | { c: 'payAhead' }
  | { c: 'apply'; sum: number }
  | { c: 'borrow'; offer: number }
  | { c: 'declineLoan' }
  | { c: 'payLoan'; loan: number; amount: number }
  | { c: 'backRoom' }
  | { c: 'fence'; side: 'buy' | 'sell'; good: Good; tons: number }
  | { c: 'payFines' }
  | { c: 'declare'; goods: Good[]; answer: 'sign' | 'comply' | 'bluff' | 'bribe' }
  | { c: 'signDelivery' }
  | { c: 'permit'; good: Good }
  | { c: 'forge'; what: 'permit' | 'registry'; good?: Good }
  | { c: 'compartment'; grade: number }
  | { c: 'stow'; who: number; good: Good; tons: number; into: number }
  | { c: 'collector'; answer: 'pay' | 'cargo' | 'refuse' | 'fight' }
  | { c: 'treat'; who: number; patient: number }
  | { c: 'doctor'; patient: number }
  /** M4b (SPEC 10.7): the contact report answered; overburn from the engine board; cargo put out of the hatch. */
  | { c: 'contact'; answer: 'carryOn' | 'run' | 'turnBack' | 'heaveTo' }
  | { c: 'overburn'; on: boolean }
  | { c: 'dump'; who: number; good: Good; tons: number }
  /** M4b: someone alongside answered (SPEC 10.7); a text fight's sides, its rounds, and its end read (SPEC 15.1). */
  | { c: 'board'; answer: 'pay' | 'cargo' | 'bluff' | 'surrender' | 'fight' }
  | { c: 'fight'; side: number[] }
  | { c: 'round'; choice: 'press' | 'hold' | 'fallBack' | 'talk' | 'run' }
  | { c: 'fightOver' }
  /** M4b (SPEC 11.6): gear bought at the outfitter's for someone aboard. */
  | { c: 'gear'; who: number; kind: string; quality: number }
  /** Gear handed from one holder to another (a person's id, or -1 the locker), or sold back to the outfitter here. */
  | { c: 'hand'; from: number; to: number; kind: string; quality: number }
  | { c: 'sellGear'; from: number; kind: string; quality: number }
  /** M5a (SPEC 7.2, 14.2): a drink at the bar; sitting with a person of note; asking a contact for something; out to a wreck. */
  | { c: 'drink' }
  | { c: 'sit'; who: number }
  /** At the bar (SPEC 7.2): a drink stood for someone (`table`: for everyone at their table), an hour passed with them. */
  | { c: 'stand'; who: number; table?: boolean }
  | { c: 'chat'; who: number }
  /** The card table (SPEC 7.7): sit in at a stake, deal, throw cards in (their places in her hand), read the one who bet, answer, get up. */
  | { c: 'table'; stake: number }
  | { c: 'deal' }
  | { c: 'throwIn'; cards: number[] }
  | { c: 'read' }
  | { c: 'play'; answer: 'fold' | 'stay' | 'bet' }
  | { c: 'getUp' }
  /** SPEC 7.7, a game against the law: look the table over for an informer; answer the watch when it comes. */
  | { c: 'lookOver' }
  | { c: 'raid'; answer: 'quiet' | 'bribe' }
  | { c: 'ask'; who: number; what: 'report' | 'intro' | 'word' | 'wreck' | 'credit'; place?: number; sum?: number }
  | { c: 'salvage'; ship: number; system: number }
  | { c: 'noted' }
  | { c: 'choose'; choice: number }
  | { c: 'flyOn' }
  | { c: 'repair'; who: number; component: ComponentId; grade?: Grade; jury?: boolean }
  | { c: 'maintain'; who: number; component: ComponentId; fixture?: string; hours?: number }
  | { c: 'limp'; component: ComponentId }
  | { c: 'make'; who: number }
  | { c: 'accounts'; who: number }
  | { c: 'tend'; who: number }
  | { c: 'suit'; who: number; on: boolean }
  | { c: 'door'; who: number; at: Node; shut: boolean }
  | { c: 'douse'; who: number; at: Node }
  | { c: 'vent'; who: number; room: number; open: boolean }
  | { c: 'spares'; grade: Grade; n: number }
  | { c: 'medical'; n: number }
  | { c: 'mail'; to: number; n: number }
  | { c: 'mailContract'; to: number }
  | { c: 'endMailContract'; id: number }
  | { c: 'sack'; good: Good; tons: number }
  | { c: 'yard'; job: 'repair' | 'bringUp' | 'overhaul'; component: ComponentId }
  /** A refit at a yard (SPEC 8.12): the changes drawn on her plan, signed for. */
  | { c: 'refit'; changes: RefitChange[] }
  /**
   * The ship trade (SPEC 8.10): a hull off a lot taken in exchange for hers (`ship` the sector's ship id; `more`
   * whole marks down beyond what the lender requires), or hers sold up and the run ended.
   */
  | { c: 'buyShip'; ship: number; more: number }
  | { c: 'sellUp' }
  | { c: 'standDown'; who: number }
  | { c: 'pause'; on: boolean }
  | { c: 'speed'; speed: Speed }
  | { c: 'pace'; pace: Pace };

/** A command as recorded: the tick it was applied before. A run is its seed plus a list of these. */
export interface Recorded {
  at: number;
  cmd: Command;
}
