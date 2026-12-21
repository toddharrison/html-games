/**
 * Rock: how tall each part stands, in game pixels above the ground. Each group here joins the one
 * `HEIGHTS` (render/lit/heights.ts).
 */

export const rock = {
  /** A stone's foot, where its sides come down to. */
  edge: 1.5,
  /** How steeply a stone's sides slope in from the foot, the gentlest and the steepest (rise per pixel). */
  slope: [0.16, 0.3],
  /** How steeply a stone's top faces fall from their ridge. */
  tilt: 0.07,
  /** How deep a seam is cut. */
  seam: 0.3,
  /** A stone of a broken boulder's rubble, the tallest and the least. */
  stone: 1.4,
  pebble: 0.8,
} as const;
