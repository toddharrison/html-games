// What generation leaves for the rest of the game to stand on (SPEC 5.2 step 11, 6.8). Its owner (the island) may
// add fields, never remove these.
//
// The site's guarantees, which generation enforces and the base relies on (and on nothing else):
// - The tube's interior is 20 to 40 cells wide and 2 or 3 tall with a flat solid floor; its floor (the solid row
//   under the interior) at least 4 rows above the sea line; at least 2 rows of solid rock over its roof; and the
//   surface 3 to 25 rows above its ceiling over every column of it.
// - At least 8 rows of solid rock (not sea, not magma) lie directly under the tube's floor, from 10 columns before
//   the tube to 10 columns after it.
// - The sea cave is open to the sea at the sea line; its open interior above the water is at least 5 wide and 3
//   tall; its landward end is within 30 columns of one end of the tube; its floor is lower than the tube's floor.

/** A rectangle of cells: its top-left cell and its size. */
export interface CellRect {
  x: number;
  y: number;
  w: number;
  h: number;
}

/** A dressing animal on the surface: drawn only, with no behaviour in the sim (placed on the wildlife stream). */
export interface Dressing {
  kind: 'bird' | 'crab';
  x: number;
  y: number;
}

export interface Site {
  /** The lava tube's open interior. */
  tube: CellRect;
  /** The sea cave's open interior above the water. */
  cave: CellRect;
  /** For each column, the row of its top solid cell (under open sea, the seafloor). */
  surface: number[];
  /** The vent's column. */
  vent: number;
  /** The magma body's box: centre and half-sizes, in cells. The body fills it from side to side and top to
   * bottom (an intrusion of sills and domes, not an oval); its feeder runs on below it. */
  magma: { cx: number; cy: number; rx: number; ry: number };
  /** The prevailing wind: -1 west, 1 east, the way it blows (ash lies thickest on that side, SPEC 5.2). */
  wind: -1 | 1;
  // Added by the island for the picture; optional, so a hand-built site (tests/helpers.ts) needs neither.
  /** The open cells over the crater floor where a dike reaches it and steam rises (SPEC 5.2 step 4). */
  fumaroles?: { x: number; y: number }[];
  /** Birds over the coast and crabs on the beach, for the picture only. */
  animals?: Dressing[];
}
