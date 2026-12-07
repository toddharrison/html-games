// The sector (SPEC 5): its map, and everything its history made, as plain JSON (SPEC 17.3). Every list is
// in ID order and an entity's ID is its index in its list. Nothing is deleted: the fallen, the dead, the
// lost, and the abandoned stay, marked with when and why.
//
// A reference to an entity in a chronicle slot is a string: '#' then a letter for its kind and its ID
// ('#p12' a person). See `ref` in world.ts.

import type { RegionKind, StarClass } from '../../content/sky.ts';
import type { ComponentId } from '../../content/ships/format.ts';
import type { IndustryKind } from '../../content/goods.ts';
import type { GovClass, OwnClass, TradeClass } from '../../content/ships/classes.ts';
import type { GameState } from '../state.ts';

export type Fame = 0 | 1 | 2 | 3;

/** What the setup form says about the sector (SPEC 4.5): inputs to generation. */
export interface SectorForm {
  size: 'small' | 'standard' | 'large';
  settled: 'sparse' | 'standard' | 'crowded';
  /** Years of history: 100, 200, or 300 on the form. Tests use short histories (SPEC 5.2.9). */
  years: number;
  temper: 'peaceful' | 'mixed' | 'warTorn';
  /** How the sector stands when the run begins (SPEC 5.9). */
  start: 'asLeft' | 'peace' | 'war';
}

/** A name and the year it was first used. The last is the current one. */
export interface Named {
  name: string;
  from: number;
}

/** A chronicle entry (SPEC 5.2.4): what happened, when, to whom, and the earlier entries that caused it. */
export interface Entry {
  id: number;
  year: number;
  /** 1-12. */
  month: number;
  /** The text key is `chron.<kind>`. */
  kind: string;
  /** Slot values: '#p12' a reference, '@key' a text key, or plain text or a number. */
  slots: Record<string, string | number>;
  /** Earlier entries this one follows from. Empty only for the landing. */
  causes: number[];
  /** Everything the entry touches, as references, for the almanac's indexes. */
  refs: string[];
  /** People who act in it: they must be alive in its year (SPEC 5.2.9). */
  who: number[];
  /** 0 private, 1 local talk, 2 well known (in the almanac), 3 a headline. */
  fame: Fame;
}

export interface Culture {
  id: number;
  /** Index into content's naming families. */
  family: number;
  /** A daughter culture's parent, or -1. */
  parent: number;
  /** Vowel shifts a daughter culture applies to its names, as pairs. */
  shift: [string, string][];
  name: string;
  /** Where it took root. */
  hearth: number;
  entry: number;
}

/** SPEC 5.10.3: a disc (forming, debris, or accretion), a cluster (a giant's trojans), comets (an icy cloud at the edge). */
export type BodyKind = 'world' | 'moon' | 'belt' | 'disc' | 'cluster' | 'comets';
/** Why a body is as it is (SPEC 5.10.3). */
export type BodyWhy = 'scorched' | 'thawed' | 'locked' | 'irradiated' | 'molten' | 'young' | 'dead' | 'frozen' | 'cold';
export type Quality = 'fair' | 'marginal' | 'hostile';

export interface Body {
  id: number;
  system: number;
  kind: BodyKind;
  /** Worlds only; moons and belts are hostile ground. */
  quality: Quality;
  /** For a moon, its world. */
  parent: number;
  /** Position in its system, in system units (the system is about 2,200 across). */
  x: number;
  y: number;
  /** Reserves, in years of a mine's work at size 1; arable land in farms it can hold. */
  arable: number;
  ore: number;
  ice: number;
  gas: number;
  /** The entry that found what is there, or -1 if nobody has looked. */
  surveyed: number;
  /** Air enough to fly in: a port on it is reached by atmospheric entry (SPEC 5.4). */
  atmosphere: boolean;
  name: string;
  /** Why it is as it is, by its star (SPEC 5.10.3); absent in a sector made before the sky. */
  why?: BodyWhy;
}

export interface Beacon {
  lane: number;
  x: number;
  y: number;
}

/** SPEC 5.10.2: where a star is in its life. */
export type StarStage = 'protostar' | 'main' | 'subgiant' | 'giant' | 'supergiant' | 'whiteDwarf' | 'neutron' | 'blackHole';

/** SPEC 5.10.2: a star by its mass and birth; what it is now follows from them (sim/sector/sky.ts `stageOf`). */
export interface Star {
  cls: StarClass;
  /** Hundredths of the sun's mass. */
  mass: number;
  /** Born this many thousand years ago. */
  born: number;
  stage: StarStage;
  /** A dead star: died this many thousand years ago; else -1. */
  died: number;
  /** A neutron star's kind; a giant that pulses; a young dwarf's flares (0-3). */
  neutron: 'pulsar' | 'magnetar' | null;
  pulsing: boolean;
  flare: number;
  /** A second star in the system (it has none of its own). */
  second: Star | null;
}

/** An ellipse on the map, map units. */
export interface Oval {
  x: number;
  y: number;
  rx: number;
  ry: number;
}

/** SPEC 5.10.1: a giant molecular cloud. */
export type Cloud = Oval;

/**
 * SPEC 5.10.4: a region between the systems: one oval, a ring (`ring` the inner edge, percent of the outer), or a
 * chain of blobs; a density 0-100; what made it (`cause` and its index: a cloud, a deep star, a system's star).
 */
export interface Region {
  id: number;
  kind: RegionKind;
  blobs: Oval[];
  ring: number;
  density: number;
  cause: 'cloud' | 'star' | 'system' | 'none';
  of: number;
  /** The chronicle entry that named it (SPEC 5.10.4), or -1; its name then. */
  charted: number;
  name: string;
}

/** SPEC 5.10.4: where a lane crosses a region, percent of the way from its `a` end. */
export interface Stretch {
  region: number;
  from: number;
  to: number;
}

/** A star of the deep sky: on the map, no lanes to it (SPEC 5.10.4). `cluster`: the clump it was born in, or -1. */
export interface DeepStar extends Star {
  x: number;
  y: number;
  cluster: number;
}

/** The sky (SPEC 5.10): the clouds, the deep sky's stars, the regions between the systems. */
export interface Sky {
  clouds: Cloud[];
  stars: DeepStar[];
  regions: Region[];
}

export interface StarSystem {
  id: number;
  /** Map position, 0-1000 by 0-700. */
  x: number;
  y: number;
  bodies: number[];
  beacons: Beacon[];
  /** Named when charted. */
  name: string;
  /** The entry that charted it, or -1. */
  charted: number;
  /** Its star (SPEC 5.10.2); absent in a sector made before the sky. */
  star?: Star;
}

export interface Lane {
  id: number;
  a: number;
  b: number;
  /** Days at cruise (SPEC 5.1), with the slow going and the bend in them (SPEC 5.10.5). */
  days: number;
  charted: number;
  /** SPEC 5.10.4-5.10.5: the regions it crosses; the days its dust and dark add; the days a black hole's bend adds. Absent before the sky. */
  stretches?: Stretch[];
  slow?: number;
  bend?: number;
}

export type { IndustryKind };

export interface Industry {
  kind: IndustryKind;
  size: number;
  since: number;
  entry: number;
  /** Who owns it: a company, or -1 for the place's own people. */
  org: number;
}

export type PlaceKind = 'settlement' | 'station';
export type StationRole = 'town' | 'hub' | 'depot' | 'customs' | 'yard' | 'platform' | 'haven';

export interface Place {
  id: number;
  names: Named[];
  system: number;
  body: number;
  kind: PlaceKind;
  role: StationRole;
  /** Where in the system (a station at a beacon sits there). */
  x: number;
  y: number;
  founded: number;
  entry: number;
  founder: number;
  org: number;
  parent: number;
  culture: number;
  pop: number;
  wealth: number;
  industries: Industry[];
  owner: number;
  /** The entry that put it under its owner (or left it free). */
  ownerEntry: number;
  /** -100 to 100: how it feels about its owner, and the entries behind that (most recent first). */
  mood: number;
  moodCauses: number[];
  /** Years of hunger left, and its cause. */
  hunger: number;
  hungerCause: number;
  /** Blight on its fields: years left, and the entry. */
  blight: number;
  blightEntry: number;
  /** Plague this year: its entry, or -1. */
  plague: number;
  /** The entry that first found it crowded, or -1. */
  crowded: number;
  lastColony: number;
  /** A boom's entry and the year it runs to; a bust's entry (its works closed). -1 if none. */
  boom: number;
  boomUntil: number;
  bust: number;
  /** Last year's income, before tax. */
  income: number;
  governor: number;
  abandoned: number;
  abandonedEntry: number;
}

export type PolityKind = 'federation' | 'league' | 'charter' | 'junta' | 'congregation' | 'house' | 'commune' | 'protectorate';

export type LawStatus = 'legal' | 'licensed' | 'banned';
export type ArmsLaw = 'open' | 'concealed' | 'none';
export type GunsLaw = 'free' | 'permit' | 'forbidden';

/** One line of a law table, with the entry behind it (SPEC 5.3). */
export interface Law {
  /** A good's id (the good 'arms' is trade in weapons), 'carry' (carrying personal arms), or 'guns' (ship guns). */
  subject: string;
  status: string;
  since: number;
  entry: number;
}

export interface Polity {
  id: number;
  names: Named[];
  kind: PolityKind;
  founded: number;
  entry: number;
  fell: number;
  fellEntry: number;
  capital: number;
  culture: number;
  leader: number;
  /** The entry that put the leader in office. */
  leaderEntry: number;
  /** The navy's commander, or -1. */
  admiral: number;
  /** A ruling house's org, or -1. */
  house: number;
  parent: number;
  treasury: number;
  debt: number;
  debtTo: number;
  debtCauses: number[];
  /** Tax, percent of income, and the entry that set it. */
  tax: number;
  taxEntry: number;
  navy: number;
  laws: Law[];
  /** Places it claims and why. */
  claims: { place: number; entry: number }[];
  /** Companies that have bought officials, and the entries. */
  bought: { org: number; entry: number }[];
  /** Smuggling caught or tolerated in its space, with the entries. */
  smuggling: number[];
  /** The last law it passed or the year it last acted, so it doesn't legislate every year. */
  lastLaw: number;
  /** Hardships it has faced lately: losing a war, a rising, debt. Entries, most recent first. */
  troubles: number[];
  /** Last year's tax income. */
  income: number;
}

export interface Relation {
  a: number;
  b: number;
  /** -100 to 100. */
  score: number;
  /** The entries behind it, most recent first (the first is the first contact). */
  causes: number[];
  treaty: 'none' | 'pact' | 'alliance';
  treatyEntry: number;
  embargo: number;
  incidents: number;
}

export interface War {
  id: number;
  /** The side that declared, and the side declared on. */
  a: number;
  b: number;
  started: number;
  entry: number;
  /** The place the war is over. */
  goal: number;
  ended: number;
  endEntry: number;
  /** Positive is going a's way. */
  score: number;
  battles: number[];
  /** Navies when it began, for war-weariness. */
  navyA: number;
  navyB: number;
  blockade: number;
}

export type OrgKind = 'company' | 'lender' | 'congregation' | 'house' | 'union' | 'band';

export interface Org {
  id: number;
  names: Named[];
  kind: OrgKind;
  /** What a company does. */
  trade: 'mining' | 'shipping' | 'yards' | 'trading' | '';
  founded: number;
  entry: number;
  founder: number;
  head: number;
  headEntry: number;
  base: number;
  wealth: number;
  /** A house's family name; a house's polity. */
  family: string;
  polity: number;
  ended: number;
  endEntry: number;
  outlawed: number;
  /** A feud with another org, and the entry. */
  rival: number;
  rivalEntry: number;
  /** Followers, members, or hands, coarse. */
  strength: number;
  lastAct: number;
}

export type Trait =
  | 'ambitious' | 'cautious' | 'cruel' | 'generous' | 'greedy' | 'honest' | 'pious' | 'proud' | 'reckless'
  | 'shrewd' | 'stubborn' | 'warlike' | 'peaceable' | 'loyal' | 'vain' | 'brave';

export interface Office {
  /** A text key's tail: 'leader', 'admiral', 'head', 'governor', 'captain'. */
  kind: string;
  /** The polity, org, place, or ship, as a reference. */
  of: string;
  from: number;
  to: number;
}

export interface PersonOfNote {
  id: number;
  given: string;
  family: string;
  culture: number;
  born: number;
  died: number;
  deathEntry: number;
  /** The first entry they appear in. */
  first: number;
  home: number;
  parents: number[];
  spouse: number;
  /** The marriage's entry, or -1. */
  marriage: number;
  children: number[];
  trade: string;
  traits: Trait[];
  offices: Office[];
  friends: number[];
  /** Grudges and rivalries, each with the entry that began it. */
  rivals: { who: number; entry: number }[];
  /** An org they belong to (a house, a band, a company), or -1. */
  org: number;
  /** Wealth of their own, for captains who own their ships. */
  purse: number;
}

export type ShipClass = TradeClass | GovClass | 'colony';
/** The parts the history knows about (accidents, refits, salvage): M1a's eight, kept so chronicles don't change. */
export type ComponentPast = 'drive' | 'reactor' | 'lifeSupport' | 'helm' | 'sensors' | 'comms' | 'hull' | 'cargoGear';

export interface ShipOfNote {
  id: number;
  names: Named[];
  cls: ShipClass;
  built: number;
  /** The yard's place, or -1 for a hull built outside the sector. */
  yard: number;
  entry: number;
  /** Owner as a reference ('#p3', '#o2', '#g1'). */
  owner: string;
  owners: { ref: string; from: number; entry: number }[];
  captain: number;
  captains: { who: number; from: number }[];
  /** The port she works from, or -1 once she is gone. */
  at: number;
  lost: number;
  lostEntry: number;
  /** Where she was lost: a place, or a system (for a lane or open space). */
  wreck: { system: number; place: number; lane: number } | null;
  /** A loan against her: the lender, what is owed, the entry. */
  loan: { lender: number; owed: number; entry: number; missed: number } | null;
  /** What happened to each part: damage and refits, as entries. */
  marks: { part: ComponentPast; kind: 'damage' | 'refit' | 'salvage'; entry: number }[];
  lastRefit: number;
  /** The entry behind her owner's bad years (a raid, a blockade, an accident), or -1. */
  trouble: number;
  /** Her state as she left a captain's hands in the ship trade (SPEC 8.10); absent until she is sold. */
  kept?: KeptHull;
}

/** A hull as she was sold (SPEC 8.10): what a captain left of her, read when she is surveyed or flown again. */
export interface KeptHull {
  /** Her own deck plan; absent, her class's drawing (SPEC 8.12). */
  decks?: GameState['ship']['decks'];
  /** Where a refit cut a bulkhead out. */
  seams?: GameState['ship']['seams'];
  components?: GameState['ship']['components'];
  /** Her hidden compartments (SPEC 13.7). */
  compartments?: GameState['ship']['compartments'];
  /** Things left aboard and not yet found (SPEC 8.11). */
  finds?: GameState['ship']['finds'];
}

/** What the present makes of a polity: a government (SPEC 5.3). Every value cites its entries. */
export interface Government {
  polity: number;
  strictness: { value: number; causes: number[] };
  corruption: { value: number; causes: number[] };
  reach: { days: number; causes: number[] };
  relations: { other: number; word: 'allied' | 'cordial' | 'cold' | 'hostile' | 'war'; causes: number[] }[];
}

/** What the present makes of a place: a port (SPEC 5.4). */
/** How a ship reaches a port (SPEC 5.4): entry through air, a powered landing on airless ground, or docking at a station. */
export type Approach = 'entry' | 'powered' | 'dock';

export interface Port {
  place: number;
  size: number;
  approach: Approach;
  /** The entry behind it: the founding that put the port where it is. */
  approachEntry: number;
  authority: 'government' | 'local' | 'none';
  /** The entry behind the authority (its owner's, or the haven's founding). */
  authorityEntry: number;
  yard: boolean;
  lender: number;
  /** Local corruption by distance from the capital: the government's plus this. */
  farFromCapital: number;
  /** Entries the description is drawn from, in order. */
  story: number[];
}

/** The run's start (SPEC 4.5, 8.11): the lender's port, the lender, and the ship in its hands. */
export interface Start {
  port: number;
  lender: number;
  ship: number;
  /** How she came to the lender: the entry. */
  howEntry: number;
  /** `surplus`: bought for the lot when a government struck her off (SPEC 8.9.1). */
  how: 'repossessed' | 'auctioned' | 'inherited' | 'surrendered' | 'bought' | 'surplus';
  /** Her components' starting condition and ceiling, 0-100, and the entries behind them. */
  /** Every component's condition at the start (SPEC 8.3, 8.11). */
  parts: { id: ComponentId; condition: number; ceiling: number; causes: number[] }[];
  /** The price on the bill of sale, in marks. */
  price: number;
  /** The game time of the trade that made her the captain's (SPEC 8.10); absent for the run's opening hull. */
  t?: number;
  /** The hull she gave in part exchange (a ship id), what it fetched in marks, and who took it (a reference as in `Ending.by`). */
  gave?: { ship: number; fetched: number; by: string };
}

export interface Sector {
  seed: string;
  /** The seed actually generated from: the same as `seed` unless validation asked for another (SPEC 5.7). */
  used: string;
  attempts: number;
  form: SectorForm;
  /** The present year: the run begins in it. Year 1 is the landing. */
  year: number;
  cultures: Culture[];
  systems: StarSystem[];
  lanes: Lane[];
  bodies: Body[];
  places: Place[];
  polities: Polity[];
  relations: Relation[];
  wars: War[];
  orgs: Org[];
  people: PersonOfNote[];
  ships: ShipOfNote[];
  chronicle: Entry[];
  /** Filled in once history is done. */
  governments: Government[];
  ports: Port[];
  /** Travel hours between every pair of ports in a system (SPEC 5.1). */
  distances: { a: number; b: number; hours: number }[];
  /**
   * The hours from each port to each beacon of its system, reckoned with `distances` (SPEC 5.11.1): a route is
   * reckoned from these and not from where the bodies are today, so a route is the same whenever it is asked
   * for between two reckonings. Absent in a sector not yet in play (nothing has moved).
   */
  approaches?: { place: number; lane: number; hours: number }[];
  start: Start | null;
  /** The same for the other classes (SPEC 8.9, 4.5): a Whippet or a Bullock in a lender's hands, if the sector has one. */
  others: Partial<Record<Exclude<OwnClass, 'dray'>, Start | null>>;
  /**
   * M5b (SPEC 16.3): rolled on from an earlier run, the ship she flew and the contacts who remember it (the warm
   * and the burned). Absent in a sector made fresh.
   */
  remembered?: { ship: number; contacts: { note: number; trust: number; burned: boolean }[] };
  /** The sky between the systems (SPEC 5.10); absent in a sector made before it. */
  sky?: Sky;
}
