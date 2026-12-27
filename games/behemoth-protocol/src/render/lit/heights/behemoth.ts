/**
 * The Class II and the parts every hull shares: how tall each part stands, in game pixels above
 * the ground. Each group here joins the one `HEIGHTS` (render/lit/heights.ts).
 */

/** The Class II and its parts. */
export const behemoth = {
  /** The track's top run along a pod's outer edge, and how far a link's grouser bar stands proud of it. */
  track: 5,
  link: 0.4,
  /** The armored skirt over the inner part of a pod. */
  skirt: 6,
  /** The hull deck at its edge, along the spine, and at the tip of the prow's wedge. */
  deck: 8,
  spine: 9.5,
  prow: 6.5,
  /** How far the reactor's housing sits below the deck, and a heat-sink fin above it. */
  reactorWell: 1,
  fin: 0.6,
  /** A sensor pod's dome over the deck. */
  pod: 1.4,
  /** How deep a chevron seam or a dent is. */
  seam: 0.3,
  dent: 0.8,
  /** The turret at its foot and on its roof (a chamfer between, `bevel` px wide). */
  turretFoot: 9,
  turretTop: 11.5,
  bevel: 3,
  /**
   * The main gun's barrel along its top, its rings and muzzle brake, and its underside: a tube
   * carried clear of the deck, with open air under it (over the spine a little, over the deck's
   * edge, the prow, and the pods more, and all its height past them).
   */
  barrel: 13,
  ring: 13.5,
  barrelUnder: 11.9,
  /** A weapon mount on the deck: its housing's top, and its gun. */
  mount: 10.5,
  gun: 9.8,
  /**
   * The rest of the mounts, every one on the deck as those two: how far a clamp, a coil, a fin, or a
   * collar stands round a gun, how far a dish, a nozzle's mouth, or a rack's gaps sink into their
   * part, and the tops of what stands higher than a housing (a mortar's muzzle, a tesla coil's crown).
   */
  band: 0.4,
  well: 0.7,
  muzzleUp: 11.3,
  crown: 10.9,
  /**
   * The other main guns, each a tube at `barrel` with the heavy cannon's open air under it: a fat
   * tube's middle rows swell `swell` over its top, and a fume extractor, an emitter ball, or a missile
   * lying on its erector stands to `collar`.
   */
  swell: 0.4,
  collar: 14,
  /**
   * The dorsal ring's turret is raised to fire over the main one (SPEC §5.5 "raised aft"): it, its
   * gun, and whatever is on its ring stand this much higher than they would on the deck.
   */
  dorsal: 2.5,
  /** A length of thrown or shed track lying on the ground: the band of links (a link's bar stands `link` proud of it). */
  thrown: 1.2,
} as const;

/**
 * The kinds of armor on every hull's plates (render/lit/hulls/kinds.ts; SPEC §5.7 "Seen on the
 * hull"): how each kind's face stands over the plate's surface. A plate is drawn over the hull's
 * body, which is composite's, and the taller stands, so no pixel of a kind is lower than
 * composite's, and none more than `most` over it, so shadows stay as they are.
 */
export const armor = {
  /** The most a kind's plate stands over composite's at any pixel. */
  most: 1,
  /** Face-hardened: the slab's face over the surface; its chamfer, a pixel wide round its edge, at the surface. */
  slab: 0.5,
  /** Reactive: a brick's top over the surface (the gaps between, and a lost brick's socket, at composite's). */
  brick: 0.6,
  /** Ablative: the coat over the surface, how far it swells and sinks about that, softly, and a pit in it. */
  coat: 0.4,
  swell: 0.2,
  pit: 0.3,
} as const;
