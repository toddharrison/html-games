/**
 * The Skimmer: how tall each part stands, in game pixels above the ground. A low deck riding on a
 * ring of rubber skirt that reaches the ground (so it is solid to it). Each group here joins the
 * one `HEIGHTS` (render/lit/heights.ts).
 */

/** The Skimmer's own parts. */
export const skimmer = {
  /** Where its guns sit, as `GunRig` takes it (the Class II's is 8): the turret's foot stands on the spine. The add-ons ride the same. */
  deck: 5.5,
  /** The deck's roof along the spine and at its rounded edge; the spine's ridge over it. */
  top: 6,
  edge: 5,
  ridge: 0.5,
  /** A seam or a dent, a sensor pod's dome, the spray rail round the bow. */
  seam: 0.3,
  pod: 1.2,
  rail: 0.7,
  /** A lift fan's duct sunk in the deck, its blades at their roots and tips, and its hub. */
  duct: 2.2,
  blade: 3.9,
  bladeRise: 0.6,
  hub: 4.7,
  /** The skirt: its hem on the ground, the fingers rising from it, the rail it hangs from, and the bag inside, under the deck's edge. A tear is a gap this high. */
  hem: 0.8,
  finger: 1.2,
  fingerRise: 0.6,
  fray: 0.3,
  hang: 4,
  bag: 4.6,
  gap: 1,
  /** A gone section hangs slack: its scraps on the ground, its bag, and its top edge against the deck. */
  scrap: 0.8,
  slack: 2,
  slackTop: 3.2,
} as const;
