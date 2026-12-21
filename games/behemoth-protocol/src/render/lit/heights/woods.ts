/**
 * Woods, hedges, crops, and lawns: how tall each part stands, in game pixels above the ground.
 * Each group here joins the one `HEIGHTS` (render/lit/heights.ts).
 */

export const trees = {
  /** A crown's top, by kind (a clump is broadleaf). Each crown in a picture varies by up to `vary` either way. */
  broadleaf: 14,
  conifer: 16,
  birch: 12,
  vary: 1.5,
  /** A round crown's edge, as a share of its top. A conifer is a cone, its edge at `coneEdge` of its top. */
  edge: 0.55,
  coneEdge: 0.3,
  /** The leafy roughness over a crown, either way, and how far a pale tuft stands over, and a dark gap between crowns lies under, the leaves round it. */
  leaf: 0.4,
  tuft: 0.5,
  gap: 1.2,
  /** A burnt wood's crowns, as a share of a whole one's. */
  burnt: 0.7,
  /** A tree run over: its crown crushed flat on the ground, and its trunk lying. */
  crushed: 1.4,
  log: 1.2,
} as const;
