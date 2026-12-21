/**
 * The Strider: how tall each part stands, in game pixels above the ground. Its body is slung high
 * between four legs with daylight under it. Each group here joins the one `HEIGHTS`
 * (render/lit/heights.ts).
 */

/** The Strider's own parts. */
export const strider = {
  /** Where its guns sit, as `GunRig` takes it (the Class II's is 8): the turret's foot stands on the spine. The add-ons ride the same. */
  deck: 10,
  /** The body's roof along the spine and at its edge, and at the tip of the head. */
  spine: 11,
  edge: 9.5,
  head: 8.8,
  /** The body's underside: open air beneath it down to the ground, between the legs. */
  belly: 6.5,
  /** A hip knuckle standing over the roof, a seam or a dent, the reactor's housing sunk, a sensor eye's dome. */
  knuckle: 0.8,
  seam: 0.3,
  well: 1,
  eye: 0.8,
  /** The hatch's coaming over the roof, its lid, and a wrecked bay's ash. */
  coaming: 0.5,
  lid: 0.8,
  ash: 0.2,
  /** A leg: the hip (inside the body's slab), the knee planted and lifted, the foot planted and lifted. A limb is round across by `round`. */
  hip: 8,
  knee: 13,
  kneeLifted: 14.5,
  foot: 1.6,
  footLifted: 4.2,
  round: 0.5,
  /** A limb's outline lies this far under its plating. */
  rim: 0.3,
  /** A lifted foot and the low part of its shin have air this far under them. */
  air: 2.2,
} as const;
