/**
 * Rock: how tall each part stands, in game pixels above the ground. Each group here joins the one
 * `HEIGHTS` (render/lit/heights.ts).
 */

export const rock = {
  /** A block's foot, where its sides come down to. */
  foot: 1.5,
  /** The top of the small block lying over the others where they meet, where a rock has one, the least and the most. */
  main: [4.2, 4.6],
  /** The tops of the blocks a rock is built of. */
  under: [3.2, 4.2],
  /** How steeply a block's sides rise from its foot, the gentlest and the steepest (rise per pixel). */
  slope: [0.5, 0.9],
  /** How steeply a block's top faces fall away (from their ridge, where a top has two). */
  tilt: 0.1,
  /** How deep a seam, a crack, or the swirl is cut. */
  seam: 0.3,
  /** A chunk of a blown rock's rubble: the least and the most its peak stands. */
  chunk: [0.8, 1.6],
  /** How far a chunk's sides fall a pixel out from its peak. */
  chunkSlope: 0.45,
} as const;
