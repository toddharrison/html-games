/**
 * Destructible tile grid (SPEC §4.5), generated in chunks ahead of the frame and dropped behind it.
 * Each chunk is generated purely from (seed, recipe, chunk index), so the same seed always produces
 * the same battlefield regardless of how fast the player drives or what order chunks are generated
 * in. The recipe is a biome (SPEC §4.6) × an approach (SPEC §3.1).
 */
// The door the rest of the game imports the terrain from: the pieces are in `sim/terrain/` (the
// live grid in `grid.ts`, the generation by what it makes), and this file only re-exports.

export { BEND, LINK, stopsShots, type Tile } from './terrain/tile';
export { DEFAULT_RECIPE, type FortressSpec, type RailLineSpec, type TerrainRecipe, type WaterwaySpec } from './terrain/recipe';
export { WATER, type WaterwayCrossover, type WaterwayPlan } from './terrain/waterway';
export type { FortressPlan } from './terrain/fortress';
export { laneCenter } from './terrain/lane';
export { chunkRiver, riverCenter, type River } from './terrain/rivers';
export { generateChunk } from './terrain/chunk';
export { settlementAt } from './terrain/settlements';
export { Terrain, type SalvageDrop, type TerrainBlast, type Underfoot } from './terrain/grid';
