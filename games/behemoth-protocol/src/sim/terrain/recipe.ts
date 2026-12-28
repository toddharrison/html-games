import { APPROACHES, type ApproachDef, type ApproachId } from '../../content/approaches';
import { BIOMES, type BiomeDef, type BiomeId, type MixKey } from '../../content/biomes';
import { TERRAIN_GEN } from '../../content/tuning';
import type { Cutting } from './cuttings';
import type { Overpass } from './overpasses';
import type { River } from './rivers';
import type { WaterwayPlan, WaterwayReach } from './waterway';

/**
 * What a battle's terrain is built from (a biome, an approach, and a Breach fortress, an armored
 * train's line, or a river down its length), and the recipe's content looked up once (`Resolved`),
 * which every piece of the generation reads.
 */

/** What a battle's terrain is built from. A null approach is the biome's own balanced mix. */
export interface TerrainRecipe {
  biome: BiomeId;
  approach: ApproachId | null;
  /** A Breach battle's fortress (SPEC §4.4): a fortified line forced at this column. */
  fortress?: FortressSpec;
  /** An Intercept battle's rail line (SPEC §4.4): a hardened double track the whole length of the field. */
  line?: RailLineSpec;
  /**
   * A river battle's river (SPEC §W3): a waterway the whole length of the field, in place of the
   * rivers that cross it. Never beside a rail line: a recipe with both has the line and no river.
   */
  river?: WaterwaySpec;
  /**
   * Practice (`?cutting`): every city line across the field in a rail cutting (`on`) or none (`off`);
   * missing, `TERRAIN_GEN.city.cutting.share` of them (sim/terrain/cuttings.ts).
   */
  cutting?: 'on' | 'off';
  /**
   * Practice (`?overpass`): an overpass on every city main road that can have one (`on`) or none
   * (`off`); missing, `TERRAIN_GEN.city.overpass.share` of them (sim/terrain/overpasses.ts).
   */
  overpass?: 'on' | 'off';
}

/** What a river battle's river needs beyond the seed (its course is `TERRAIN_GEN.waterway`'s). */
export interface WaterwaySpec {
  /** The side of the field it starts down (-1 the low rows, 1 the high); missing, the seed's. */
  side?: 1 | -1;
  /** Columns where it crosses to the other side of the field, the lane crossing it on a bridge. */
  crossovers: readonly number[];
  /** The battle's last column (the extraction line's): the last reach's shoal lies before it. */
  end: number;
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
  /**
   * A city's rivers by chunk, as `riverShape` drew them, and its rail cuttings by chunk, the lines that
   * might be one (`cands`) and those that are (`cuts`, the lane holds straight across each of both):
   * remembered for the seed and field last asked for. `share`: of the lines across the field that run
   * in a cutting (the recipe's `cutting`, or the tuning's). Its overpasses by chunk (`overpasses`, those
   * laid), and `overShare`: of the main roads drawn to be one (the recipe's `overpass`, or the tuning's).
   */
  shapes: {
    seed: number;
    rows: number;
    memo: Map<number, River | null>;
    cands: Map<number, Cutting | null>;
    cuts: Map<number, Cutting | null>;
    share: number;
    overpasses: Map<number, Overpass | null>;
    overShare: number;
  } | null;
  /** The river down the field, with what it covers remembered by column for the seed and field it was last asked for, and each reach's course for its seed. */
  river: { spec: WaterwaySpec; seed: number; rows: number; masks: Map<number, Uint8Array>; kinds: Map<number, Uint8Array>; plan: WaterwayPlan | null; reaches: Map<number, WaterwayReach> } | null;
}

export function resolve(r: TerrainRecipe): Resolved {
  return {
    biome: BIOMES[r.biome],
    approach: r.approach ? APPROACHES[r.approach] : null,
    fortress: r.fortress ?? null,
    line: r.line ? { spec: r.line, seed: NaN, rows: 0, memo: new Map() } : null,
    shapes:
      r.approach && APPROACHES[r.approach].district
        ? {
            seed: NaN,
            rows: 0,
            memo: new Map(),
            cands: new Map(),
            cuts: new Map(),
            share: r.cutting === 'on' ? 1 : r.cutting === 'off' ? 0 : TERRAIN_GEN.city.cutting.share,
            overpasses: new Map(),
            overShare: r.overpass === 'on' ? 1 : r.overpass === 'off' ? 0 : TERRAIN_GEN.city.overpass.share,
          }
        : null,
    river: r.river && !r.line ? { spec: r.river, seed: NaN, rows: 0, masks: new Map(), kinds: new Map(), plan: null, reaches: new Map() } : null,
  };
}

export function scaleOf(rc: Resolved, key: MixKey): number {
  return rc.approach?.scale[key] ?? 1;
}

/** A single-number mix entry scaled by the approach. */
export function mixOf(rc: Resolved, key: Exclude<MixKey, 'forests' | 'rock'>): number {
  return rc.biome.mix[key] * scaleOf(rc, key) + (rc.approach?.add?.[key] ?? 0);
}
