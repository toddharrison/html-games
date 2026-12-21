/**
 * The Dreadnought: how tall each part stands, in game pixels above the ground. The tallest and
 * heaviest hull: its deck stands 3 px over the Class II's (heights/behemoth.ts) on taller tracks and
 * skirts. Each group here joins the one `HEIGHTS` (render/lit/heights.ts).
 */

export const dreadnought = {
  /** A pod's track top run and how far a link's bar stands proud of it; the skirt over its inner rows. */
  track: 6.5,
  link: 0.5,
  skirt: 8,
  /** The deck at its edge, along the spine, and at the tip of the prow's wedge. */
  deck: 11,
  spine: 12.5,
  prow: 8.5,
  /** A barbette's wall over the deck (its seat inside is lower), a casemate box over it, a sensor pod's dome, a heat-sink fin, and the sunk reactor. */
  barbette: 0.6,
  seat: 0.2,
  casemate: 1.6,
  pod: 1.4,
  fin: 0.6,
  reactorWell: 1,
  /** A rangefinder's ear on the turret's back corner. */
  ear: 0.5,
  /** The plow's cutting edge at the front, its top edge at the back, over the prow's tip. */
  plowEdge: 2.5,
  plowTop: 9.5,
  /**
   * The aft turret is carried over the dorsal ring's, which stands `behemoth.dorsal` over the deck
   * (the gun rig): this much higher still, so where they overlap the aft is on top.
   */
  aftOver: 2,
} as const;
