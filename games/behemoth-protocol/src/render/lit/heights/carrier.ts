/**
 * The Carrier: how tall each part stands, in game pixels above the ground. A broad flat deck, a
 * little under the Class II's (heights/behemoth.ts), with an island standing off it. Each group here
 * joins the one `HEIGHTS` (render/lit/heights.ts).
 */

export const carrier = {
  /** The deck, flat, and its bow where the chamfer falls away to the tip. */
  deck: 7,
  bow: 6,
  /** A bay's well floor: a module (drawn standing on nothing) rides it, its housing a little under the deck. */
  well: 4.2,
  /** The well's lip and the island's barbette over the deck; a sensor pod's dome; a heat-sink fin; the sunk reactor. */
  lip: -0.3,
  barbette: 0.6,
  pod: 1.4,
  fin: 0.6,
  reactorWell: 1,
  /** A hatch shut over its well stands this much over the deck (its outline a chamfer under that); open, its door stands up on its hinge by `door`. */
  hatch: 0.4,
  door: 5,
  /** The island's mast over its roof. */
  mast: 1.5,
  /**
   * The island is pictured as a turret on the Class II's deck; its view raises it this much more
   * than the deck's difference, so it stands as a tower off the deck, its gun on its roof.
   */
  islandRise: 2.5,
} as const;
