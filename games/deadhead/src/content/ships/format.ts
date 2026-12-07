// The deck plan format (SPEC 8.1, 8.2). A ship class is data: its decks, rooms, fixtures, and the start
// tile. Derelicts and stations (phase 2) use the same format. The ship builder (SPEC 8.12) reads and
// writes these files; hand edits stay possible.
//
// Decks: index 0 is the top deck. Each deck has its own size and shape, and is placed in one coordinate
// frame shared by every deck of the ship: row r, column c of a deck's `rows` is frame tile (x + c, y + r).
// So a ladder at frame (x, y) meets frame (x, y) on the deck above or below. Short rows are padded
// with outside.
//
// Tile legend, one character per tile:
//   ' ' outside        '#' bulkhead       '.' floor          '+' door        'O' hatch in the hull (shut)
//   'H' ladder         'L' lift           '=' catwalk (floor in a tall space)
//   '~' open: a hole in this deck over a tall space below; shows the deck beneath, can't be walked
//   '%' superstructure: struts, sponsons, booms outside the hull; walked only on EVA (M3)
// The roof surface is not drawn: it is derived wherever a deck has nothing over the next deck down's hull.
//
// Rooms are rectangles in the frame; a room holds the floor tiles inside it.
//
// Fixtures: everything that isn't floor or bulkhead. `shape` rows from (x, y): 'X' blocks walking, 'o' is
// part of it but can be stood on (a seat, a locker), '.' is not part of it. `use` spots are relative to
// (x, y) and face the thing used; a spot may sit inside the shape (a berth in a bunk). An external fixture
// sits outside the hull: on outside tiles next to it, on superstructure, or on the roof.

export type Facing = 'n' | 'e' | 's' | 'w';

export type RoomKind =
  | 'bridge'
  | 'engine'
  | 'hold'
  | 'galley'
  | 'mess'
  | 'gallery'
  | 'quarters'
  | 'cabin'
  | 'medbay'
  | 'head'
  | 'workshop'
  | 'airlock'
  | 'suitRoom'
  | 'sensorBay'
  | 'corridor'
  | 'plant'
  | 'stores'
  | 'stateroom'
  | 'mailRoom'
  | 'brig'
  | 'magazine';

/** SPEC 8.2: what a fixture is. The first group is inside the hull, the second outside. */
export const INTERIOR_KINDS = [
  'helm',
  'console',
  'breakers',
  'bed',
  'bunk',
  'desk',
  'locker',
  'shelf',
  'head',
  'cot',
  'medCabinet',
  'counter',
  'stove',
  'table',
  'coldStore',
  'crane',
  'bench',
  'racks',
  'toolChest',
  'suits',
  'lock',
  'hatch',
  'tiedown',
  'cargoHatch',
  'sensorRack',
  'gearWell',
  'scrubber',
  'waterTank',
  'airPlant',
  'reactor',
  'board',
  'drive',
  'pump',
  'winch',
] as const;

export const EXTERNAL_KINDS = [
  'heatShield',
  'thruster',
  'liftEngine',
  'wing',
  'elevon',
  'fuelTank',
  'radiator',
  'sensorMast',
  'commsMast',
  'beacon',
  'derrick',
  'collar',
  'bell',
  'cargoTank',
  'towHitch',
  'hardpoint',
] as const;

export type FixtureKind = (typeof INTERIOR_KINDS)[number] | (typeof EXTERNAL_KINDS)[number];

/** The kinds that are stations (SPEC 9.3): somewhere a person is told to stand, sit, or lie and stay. */
export const STATION_KINDS: FixtureKind[] = ['helm', 'console', 'board', 'desk', 'stove', 'cot', 'bench', 'lock', 'hatch', 'tiedown', 'crane', 'bed', 'bunk', 'table'];

/** SPEC 8.3: the components, in their groups (content/ships/components.ts). */
export type ComponentId =
  | 'drive'
  | 'reactor'
  | 'power'
  | 'cooling'
  | 'fuel'
  | 'helm'
  | 'thrusters'
  | 'liftEngines'
  | 'airframe'
  | 'heatShield'
  | 'landingGear'
  | 'lifeSupport'
  | 'sensors'
  | 'comms'
  | 'dockingCollar'
  | 'hull'
  | 'cargoGear';

export interface Place {
  deck: number;
  x: number;
  y: number;
}

export interface RoomData {
  id: string;
  kind: RoomKind;
  deck: number;
  x: number;
  y: number;
  w: number;
  h: number;
}

/** Where a person stands, sits, or lies to use a fixture, relative to the fixture's (x, y), facing it. */
export interface UseSpot {
  x: number;
  y: number;
  facing: Facing;
}

export interface FixtureData {
  id: string;
  kind: FixtureKind;
  deck: number;
  x: number;
  y: number;
  shape: string[];
  use: UseSpot[];
  component?: ComponentId;
  external?: boolean;
}

export interface DeckData {
  id: string;
  /** Where the deck's first row and column sit in the frame. */
  x: number;
  y: number;
  rows: string[];
}

export interface DeckPlanData {
  id: string;
  decks: DeckData[];
  rooms: RoomData[];
  fixtures: FixtureData[];
  /** Where the captain stands at the start of a run. */
  start: Place;
}

/** One character per fixture kind, for the drawing the ship builder writes above a plan's data. */
export const FIXTURE_GLYPH: Record<FixtureKind, string> = {
  helm: 'P',
  console: 'P',
  breakers: 'E',
  bed: 'B',
  bunk: 'N',
  desk: 'd',
  locker: 'l',
  shelf: 'p',
  head: 'W',
  cot: 'M',
  medCabinet: 'm',
  counter: 'C',
  stove: 'S',
  table: 'T',
  coldStore: 'F',
  crane: 'g',
  bench: 'w',
  racks: 'R',
  toolChest: 'k',
  suits: 'U',
  lock: 'K',
  hatch: 'J',
  tiedown: 'i',
  cargoHatch: 'z',
  sensorRack: 'I',
  gearWell: 'G',
  scrubber: 'Y',
  waterTank: 'V',
  airPlant: 'A',
  reactor: 'X',
  board: 'Q',
  drive: 'D',
  pump: 'q',
  winch: 'x',
  heatShield: 'h',
  thruster: 't',
  liftEngine: 'L',
  wing: 'v',
  elevon: 'e',
  fuelTank: 'f',
  radiator: 'r',
  sensorMast: 's',
  commsMast: 'a',
  beacon: 'b',
  derrick: 'c',
  collar: 'j',
  bell: 'u',
  cargoTank: 'n',
  towHitch: 'y',
  hardpoint: 'o',
};
