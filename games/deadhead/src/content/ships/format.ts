// The deck plan format (SPEC 8.1). A ship class is data: one grid of 1-metre tiles per deck, the rooms,
// the stations, and where each component sits. Derelicts and stations (phase 2) use the same format.
//
// Tile legend, one character per tile:
//   ' ' outside   '#' bulkhead   '.' floor   '+' door   'O' hatch in the hull (closed)
//   'H' ladder (joins the same tile on the deck above and below)   'L' lift (the same, carrying cargo)
//
// Every deck of a plan has the same width and height, so a ladder at (x, y) meets (x, y) on the next deck.
// Rooms and component footprints are rectangles; a room holds the floor tiles inside its rectangle.

export type Facing = 'n' | 'e' | 's' | 'w';

export type RoomKind =
  | 'bridge'
  | 'engine'
  | 'hold'
  | 'galley'
  | 'quarters'
  | 'cabin'
  | 'medbay'
  | 'workshop'
  | 'airlock'
  | 'corridor'
  | 'plant'
  | 'stores';

/** SPEC 8.2, 9.3. */
export type StationKind =
  | 'helm'
  | 'console'
  | 'engine'
  | 'tiedown'
  | 'hatch'
  | 'stove'
  | 'berth'
  | 'desk'
  | 'cot'
  | 'bench'
  | 'lock';

/** SPEC 8.3. */
export type ComponentId = 'drive' | 'reactor' | 'lifeSupport' | 'helm' | 'sensors' | 'comms' | 'hull' | 'cargoGear';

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

/** A station is a floor tile where a job is done; the thing worked at is drawn on its `facing` side. */
export interface StationData extends Place {
  id: string;
  kind: StationKind;
  facing: Facing;
}

/**
 * A component. `at` is its footprint, which nobody can walk through; `work` is the tile to stand on to
 * work on it, facing it. The hull has neither: it is the whole ship.
 */
export interface ComponentData {
  id: ComponentId;
  at: { deck: number; x: number; y: number; w: number; h: number } | null;
  work: (Place & { facing: Facing }) | null;
}

export interface DeckPlanData {
  id: string;
  decks: { id: string; rows: string[] }[];
  rooms: RoomData[];
  stations: StationData[];
  components: ComponentData[];
  /** Where the captain stands at the start of a run. */
  start: Place;
}
