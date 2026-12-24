import { MATERIALS, type MaterialId, type TileState } from '../../content/terrain';
import { STRUCTURES, type TileArt } from '../../content/structures';

/**
 * A tile of the battlefield (SPEC §4.5): what it is made of and in what state, whether it stops
 * shots, and the bits that say which neighbors a road, a wall, or a line's track joins.
 */

export interface Tile {
  mat: MaterialId;
  state: TileState;
  hp: number;
  /** Cosmetic variant (0..3) for the renderer. */
  variant: number;
  /** What a bridge is built over: the tile it falls back to once it's down. */
  under?: MaterialId;
  /**
   * The bridge that fell into this water (cosmetic): its wreckage is drawn in the river (user's
   * playtest, Dec 6, 2026: "bridge wreckage should show in the river").
   */
  sunk?: MaterialId;
  /** A hidden tile (a mine) the Behemoth's sensors have swept: drawn from now on. */
  seen?: boolean;
  /** What it's drawn as (cosmetic, content/structures.ts): a structure's piece, a tree species, a road's surface. */
  art?: TileArt;
  /**
   * Roads and walls (cosmetic): which neighbors they join, as `LINK` bits, so they're drawn running
   * the right way.
   */
  links?: number;
}

/**
 * Whether a tile stops direct fire and blocks a line of fire: its material does in its state, unless
 * it's a low or open structure (`StructureDef.open`) or a building holed to `damaged`
 * (`MaterialDef.openWhenDamaged`). Rounds pass those like trees (SPEC §4.6 "Settlements"). `over`:
 * the line runs to or from a hull that stands tall (the Strider, SPEC §5.5), so it passes low cover
 * (`lowCover`) too.
 */
export function stopsShots(t: Tile, over = false): boolean {
  const m = MATERIALS[t.mat];
  if (!m.blocksShots[t.state]) return false;
  if (t.state === 'damaged' && m.openWhenDamaged) return false;
  if (over && lowCover(t)) return false;
  return !(t.art?.kind === 'structure' && STRUCTURES[t.art.id].open);
}

/** Cover a tall hull fires over, and is fired at over (SPEC §5.5): a low material (`MaterialDef.low`) that isn't drawn as a tall structure. */
function lowCover(t: Tile): boolean {
  return !!MATERIALS[t.mat].low && !(t.art?.kind === 'structure' && STRUCTURES[t.art.id].tall);
}

/** `Tile.links` bits: the neighbor ahead (col + 1), to the right (row + 1), behind, to the left. */
export const LINK = { fwd: 1, right: 2, back: 4, left: 8 } as const;
/**
 * `Tile.links` bits for a tile of an armored train's track (`lineLinks`): the track steps a row to
 * the right or left in the column ahead of this one, or stepped in from one in the column behind.
 * The gravel between the two tracks has them too: it bends with them.
 */
export const BEND = { aheadRight: 16, aheadLeft: 32, behindRight: 64, behindLeft: 128 } as const;
