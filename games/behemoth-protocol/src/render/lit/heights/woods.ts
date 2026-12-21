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
  /** A tree run over: its crown crushed flat on the ground, and its trunk lying (a burning wood's fallen logs too). */
  crushed: 1.4,
  log: 1.2,
  /** A palm: the heart of its crown, where the fronds meet, and a frond's tip as a share of it (they arch down). A smaller palm stands a pixel lower for each pixel less across. */
  palm: 13,
  palmTip: 0.65,
  /** Scrub: a low round bush, its edge at `scrubEdge` of its top, each bush up to `scrubVary` either way. */
  scrub: 3,
  scrubEdge: 0.45,
  scrubVary: 0.5,
  /** A dead tree: its trunk where the limbs fork, and a limb's tip as a share of it. */
  dead: 11,
  limbTip: 0.6,
  /** Snow lying on a crown or a limb (the arctic), over the leaves. */
  snow: 0.3,
} as const;

/** A hedge: a low dense bank of bushes, steep at its sides, the dark between two bushes only a little lower. */
export const hedges = { top: 4.5, edge: 0.75, gap: 0.5 } as const;

/** A field's crops, standing in their rows (the furrows between on the ground): wheat, greens, each pixel up to `vary` either way; a crop run over lies flat. */
export const crops = { wheat: 1.8, greens: 1.1, vary: 0.25, crushed: 0.3 } as const;

/** A wood's floor: roots standing a little; what a blown-up wood leaves, a stump with its charred heart lower, and embers lying. */
export const woodFloor = { root: 0.4, stump: 2.2, charred: 1.6, ember: 0.2 } as const;
