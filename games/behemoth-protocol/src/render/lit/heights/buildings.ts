/**
 * Houses and country buildings: how tall each part stands, in game pixels above the ground. Each
 * group here joins the one `HEIGHTS` (render/lit/heights.ts).
 */

export const building = {
  /** A roof at its eaves and its ridge (and how far the ridge's capping course stands over it); a chimney's top. */
  eaves: 8,
  ridge: 11,
  cap: 0.3,
  chimney: 12.5,
  /** A porch's lean-to roof at the wall and at its edge. */
  porchHigh: 3.5,
  porchLow: 2.5,
  /** A fence or log pile in the yard. */
  fence: 0.8,
  /** Where a damaged roof is blown in: the floor inside, and debris lying on what is left. */
  floor: 1,
  debris: 0.3,
} as const;
