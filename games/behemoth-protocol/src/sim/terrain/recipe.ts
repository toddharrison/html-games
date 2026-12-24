import { APPROACHES, type ApproachDef, type ApproachId } from '../../content/approaches';
import { BIOMES, type BiomeDef, type BiomeId, type MixKey } from '../../content/biomes';
import { TERRAIN_GEN } from '../../content/tuning';
import type { River } from './rivers';

/**
 * What a battle's terrain is built from (a biome, an approach, and a Breach fortress or an armored
 * train's line), and the recipe's content looked up once (`Resolved`), which every piece of the
 * generation reads.
 */

/** What a battle's terrain is built from. A null approach is the biome's own balanced mix. */
export interface TerrainRecipe {
  biome: BiomeId;
  approach: ApproachId | null;
  /** A Breach battle's fortress (SPEC §4.4): a fortified line forced at this column. */
  fortress?: FortressSpec;
  /** An Intercept battle's rail line (SPEC §4.4): a hardened double track the whole length of the field. */
  line?: RailLineSpec;
}

/** What an armored train's line needs beyond the seed (its course is `TERRAIN_GEN.railLine`'s). */
export interface RailLineSpec {
  /** Chunks that get a river, and so a rail bridge, whatever the biome rolls. */
  rivers: readonly number[];
  /**
   * Columns where the line crosses to the other side of the field (`railLine.crossover`), diving
   * under the lane on the way. No river comes near one.
   */
  crossovers?: readonly number[];
}

/** Where a Breach fortress stands and how many armed positions its wall holds. */
export interface FortressSpec {
  /** The wall's column. */
  col: number;
  guns: number;
  gates: number;
  gateWidth: readonly [number, number];
  /** Decapitation (SPEC §3): a paved pad behind the bunkers for the command post. */
  keep?: boolean;
}

export const DEFAULT_RECIPE: TerrainRecipe = { biome: 'temperate', approach: null };

export const CHUNK = TERRAIN_GEN.chunkCols;

/** The recipe's content looked up once. */
export interface Resolved {
  biome: BiomeDef;
  approach: ApproachDef | null;
  fortress: FortressSpec | null;
  /** The rail line, with its course remembered by column for the seed and field it was last asked for. */
  line: { spec: RailLineSpec; seed: number; rows: number; memo: Map<number, number> } | null;
  /** A city's rivers by chunk, as `riverShape` drew them (the lane holds straight across each one): remembered for the seed and field last asked for. */
  shapes: { seed: number; rows: number; memo: Map<number, River | null> } | null;
}

export function resolve(r: TerrainRecipe): Resolved {
  return {
    biome: BIOMES[r.biome],
    approach: r.approach ? APPROACHES[r.approach] : null,
    fortress: r.fortress ?? null,
    line: r.line ? { spec: r.line, seed: NaN, rows: 0, memo: new Map() } : null,
    shapes: r.approach && APPROACHES[r.approach].district ? { seed: NaN, rows: 0, memo: new Map() } : null,
  };
}

export function scaleOf(rc: Resolved, key: MixKey): number {
  return rc.approach?.scale[key] ?? 1;
}

/** A single-number mix entry scaled by the approach. */
export function mixOf(rc: Resolved, key: Exclude<MixKey, 'forests' | 'rock'>): number {
  return rc.biome.mix[key] * scaleOf(rc, key) + (rc.approach?.add?.[key] ?? 0);
}
