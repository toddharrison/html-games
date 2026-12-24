/**
 * The ground itself under the light: the painted open ground (render/views/ground.ts `GroundPainter`
 * with `lit`) and the ground's own tiles (water, ice, wadi, glass: render/lit/terrain/ground.ts).
 * Every number is in game pixels over still water, which is 0, the lowest anything goes. Gentle on
 * purpose: this is ground, and no slope of it throws a shadow that reads as a wall. Each group here
 * joins the one `HEIGHTS` (render/lit/heights.ts).
 */

/**
 * The ground's levels. Water and shallows lie at 0; open ground stands `open` over them, and a bank
 * falls from it to the water's edge. A dry wadi's bed and the ice on a lake or a river lie low and
 * level between their banks, the ice at water level but for its own thickness; glass is fused open
 * ground, level at the ground's own height.
 */
export const groundLevel = { open: 1.2, wadi: 0.4, ice: 0.15, thinIce: 0.08 } as const;

/** An old tank rut: a trough `depth` deep along its middle, shallowing to nothing `half` px either side of it. */
export const ruts = { depth: 0.35, half: 1.6 } as const;

/**
 * How high a fringe stands over open ground where it meets the tile it spills from, falling smoothly
 * to nothing at its reach (render/views/ground.ts `FRINGE_WIDTH`): scree heaped at a rock's foot, the
 * apron a building or a road stands on, a rail's ballast bed, snow blown off a drift. The tile
 * itself stands on that much (a road on its apron, a rock on its scree). A bank does the other
 * thing: it falls from open ground to the water, the ice, or the wadi's bed at the edge.
 */
export const fringeRise = { scree: 0.6, apron: 0.3, ballast: 0.5, snow: 0.35 } as const;

/**
 * Dunes and snowdrifts: the patch rises `base` over the ground, smoothly over `fade` px in from its
 * edge (from a drift's own blown snow at its edge, `fringeRise.snow`), and its ridges run across the
 * wind on top of that, each `ridge` high: a long windward climb to a crest `crest` of the way along
 * a wave and a short slip face past it, rounded over `round` of a pixel either side, fading in over
 * the painter's own ridge fade. The rise is low: a patch's edge runs on the tile lines, and a tall
 * one reads by a low sun as a raised box. By look where a look's ground differs: the stony plain's
 * dunes are lower and flatter; deep snow lies thicker, the wind piles less of it but carves sharper
 * ridges in it, and a thaw slumps it.
 */
export const drifts = {
  dune: { base: 0.5, ridge: 1.4 },
  snowdrift: { base: 0.7, ridge: 1 },
  byLook: {
    hamada: { base: 0.3, ridge: 0.9 },
    windswept: { base: 0.4, ridge: 1.2 },
    thaw: { base: 0.4, ridge: 0.5 },
  },
  fade: 14,
  crest: 0.82,
  round: 0.75,
} as const;

/**
 * The small things stamped on open ground: a stone (its edge pixels at `stoneEdge`), a shrub (round,
 * its edge pixels at `shrubEdge`), a grass tuft. Flowers, scuffed earth, and soot lie flat.
 */
export const groundDecals = { stone: 0.6, stoneEdge: 0.4, shrub: 1.2, shrubEdge: 0.7, tuft: 0.25 } as const;
