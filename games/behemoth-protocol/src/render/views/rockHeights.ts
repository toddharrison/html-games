import { TERRAIN_GEN } from '../../content/tuning';
import { hashSeed } from '../../sim/rng';
import { generateChunk, type TerrainRecipe } from '../../sim/terrain';
import { HEIGHTS } from '../lit/heights';

/**
 * How tall each tile of rock is drawn (SPEC §11; docs/features/03-terrain.md "Rock at different
 * heights"): a look only, which nothing in the sim reads. A mass of rock is one piece with one
 * shape, worked out from the rock as the battle's terrain generated it and the battle's seed:
 *
 * Worked in levels (0 the lowest, 5 the tallest, between them where not whole), then drawn at the
 * nearest:
 *
 * - **It has a stature of its own.** The country is cut into cells about `spread` tiles across,
 *   each low, middling, or tall (`low`, `stature`, `tall`), and a mass stands round its cell's
 *   height; a mass across two cells is lower in one part than the other. A wall along the field's
 *   edge, where the rock stands out from it thick and long as a pass's walls do, stands `wall`
 *   taller. Each tile in from a mass's edge stands `layer` higher.
 * - **It is rough, broken up and down from tile to tile round its stature.** Each tile has its own
 *   seeded roughness (`rough`, over its whole span) and a craggy field over it (`crag`, points
 *   `cragSpread` tiles apart), so neighbours differ, often by two heights or more: crags, notches,
 *   and gaps, with no pattern by tile. A height past either end of the range is folded back
 *   inside it, so a tall mass is notched and a low one has its knobs, not flattened at the ends.
 * - **A low mass and a small outcrop** (`outcrop` tiles or fewer) stand no taller than `lowMost`, so
 *   a low mass is rough within the low heights.
 *
 * The rock is read from `generateChunk` (the terrain's own pure generation), never from the
 * battle's grid, so a tile's height depends on nothing but the seed and the rock as generated: not
 * on which chunks the world holds, the order tiles are seen in, or rock crumbled since.
 */

const M = HEIGHTS.rock.mass;
const LEVELS = HEIGHTS.rock.levels;
const CHUNK = TERRAIN_GEN.chunkCols;
/** The country's cells, the crags, and each tile's own roughness: their own draws. */
const SALT = 0x70c4;
const CRAG = 0x70c5;
const ROUGH = 0x70c6;
/** Chunks this far behind the furthest one asked for are let go (asked again, they are made again, the same). */
const KEEP = 4;

/** A level's top: its main block's, the highest a boulder drawn at it stands. */
export const levelTop = (level: number): number => LEVELS[level]!.foot + LEVELS[level]!.rise * (HEIGHTS.rock.main[1] - HEIGHTS.rock.foot);
/** The lowest and tallest a tile of rock is drawn. */
export const LOWEST = levelTop(0);
export const TALLEST = levelTop(LEVELS.length - 1);

/** The height of a level between two (`level` 0 to the last, in between where it is not whole): straight between their tops. */
const topAt = (level: number): number => {
  const k = Math.min(LEVELS.length - 2, Math.floor(level));
  return levelTop(k) + (levelTop(k + 1) - levelTop(k)) * (level - k);
};

/** A level folded back into the range at either end (a level past the tallest by so much is as far under it), so roughness is not flattened against the range's ends. */
const fold = (level: number): number => {
  const top = LEVELS.length - 1;
  const l = Math.abs(level);
  return Math.min(top, l > top ? 2 * top - l : l);
};

/** The level whose top is nearest a height. */
export function levelOf(top: number): number {
  let best = 0;
  for (let l = 1; l < LEVELS.length; l++) if (Math.abs(levelTop(l) - top) < Math.abs(levelTop(best) - top)) best = l;
  return best;
}

const smooth = (t: number) => t * t * (3 - 2 * t);

/** One chunk: which of its tiles are rock as generated; each tile's height and depth once worked out (NaN and 0 until then); and each column's `wall` at either edge (NaN until then). */
interface Chunk {
  rock: Uint8Array;
  top: Float64Array;
  depth: Uint8Array;
  walls: Float64Array;
}

export class RockHeights {
  private readonly chunks = new Map<number, Chunk>();
  private furthest = -Infinity;

  constructor(
    readonly seed: number,
    readonly rows: number,
    readonly recipe: TerrainRecipe,
  ) {}

  /** A tile's top in game pixels over its ground, `LOWEST` to `TALLEST`; 0 where the terrain generated no rock. */
  heightAt(col: number, row: number): number {
    if (!this.isRock(col, row) || row < 0 || row >= this.rows) return 0;
    const c = this.chunk(Math.floor(col / CHUNK));
    const i = (col - Math.floor(col / CHUNK) * CHUNK) * this.rows + row;
    if (Number.isNaN(c.top[i]!)) {
      const rough = M.rough * ((hashSeed(this.seed, col, row, ROUGH) & 0xffff) / 0x10000 - 0.5) + M.crag * (this.country(col, row, M.cragSpread, CRAG) - 0.5);
      const stature = this.stature(col, row);
      let level = stature + M.layer * (this.depth(col, row) - 1) + rough;
      if (stature < M.stature || this.bulk(col, row) <= M.outcrop) level = Math.min(level, M.lowMost);
      c.top[i] = topAt(fold(level));
    }
    return c.top[i]!;
  }

  /** The level a tile of rock is drawn at (`HEIGHTS.rock.levels`). */
  levelAt(col: number, row: number): number {
    return levelOf(this.heightAt(col, row));
  }

  /**
   * The height a mass stands at round a tile, in levels: its country cell's (`low`, `stature`, or
   * `tall`), more by up to `wall` in a wall along the field's edge (the tile's column rock all the
   * way to the edge).
   */
  private stature(col: number, row: number): number {
    const edge = row <= this.rows - 1 - row ? 0 : this.rows - 1;
    return this.ground(col, row) + (this.runsToEdge(col, row) ? M.wall * this.wall(col, edge) : 0);
  }

  /**
   * How much the rock against the field's edge at a column (`edge`, the edge's row) is a wall, the
   * foot of the higher ground beyond, 0 to 1: by how thick the rock stands out from the edge on
   * average over the columns within `along` of it, none at `thin` rows or less, fully at `thick`.
   * A wall's thin places stand as tall as the rest of it; an outcrop that only touches the edge is
   * no wall.
   */
  private wall(col: number, edge: number): number {
    const ci = Math.floor(col / CHUNK);
    const walls = this.chunk(ci).walls;
    const i = (col - ci * CHUNK) * 2 + (edge ? 1 : 0);
    if (Number.isNaN(walls[i]!)) {
      let rows = 0;
      for (let c = col - M.along; c <= col + M.along; c++) rows += this.thickness(c, edge);
      walls[i] = Math.min(1, Math.max(0, (rows / (2 * M.along + 1) - M.thin) / (M.thick - M.thin)));
    }
    return walls[i]!;
  }

  /** How far a tile of rock lies from the nearest ground that is not rock, in whole tiles (rounded), 1 to `reach`. */
  depth(col: number, row: number): number {
    const ci = Math.floor(col / CHUNK);
    const depths = this.chunk(ci).depth;
    const i = (col - ci * CHUNK) * this.rows + row;
    if (!depths[i]) {
      let near: number = M.reach;
      for (let dc = -M.reach; dc <= M.reach; dc++) {
        for (let dr = -M.reach; dr <= M.reach; dr++) {
          if (!this.solid(col + dc, row + dr)) near = Math.min(near, Math.round(Math.hypot(dc, dr)));
        }
      }
      depths[i] = near;
    }
    return depths[i]!;
  }

  /** Rock, for a mass's depth: beyond the field's edge only behind a wall (`wall`); an outcrop that only touches the edge has its edge there. */
  private solid(col: number, row: number): boolean {
    return row >= 0 && row < this.rows ? this.isRock(col, row) : this.wall(col, row < 0 ? 0 : this.rows - 1) > 0;
  }

  /** How many tiles of a tile's mass (rock joined side to side, inside the field) lie within `reach` tiles of it, across and along: up to `outcrop + 1`. */
  private bulk(col: number, row: number): number {
    const seen = new Set([col * 64 + row]);
    const stack: [number, number][] = [[col, row]];
    while (stack.length && seen.size <= M.outcrop) {
      const [x, y] = stack.pop()!;
      for (const [nx, ny] of [[x + 1, y], [x - 1, y], [x, y + 1], [x, y - 1]] as const) {
        if (ny < 0 || ny >= this.rows || Math.abs(nx - col) > M.reach || Math.abs(ny - row) > M.reach || seen.has(nx * 64 + ny) || !this.isRock(nx, ny)) continue;
        seen.add(nx * 64 + ny);
        stack.push([nx, ny]);
      }
    }
    return seen.size;
  }

  /** Whether a tile's column is rock from it all the way to the field's nearer edge. */
  runsToEdge(col: number, row: number): boolean {
    const way = row <= this.rows - 1 - row ? -1 : 1;
    for (let r = row; r >= 0 && r < this.rows; r += way) if (!this.isRock(col, r)) return false;
    return true;
  }

  /** How many rows of rock a tile's column holds from the field's nearer edge in, unbroken (up to `thick`). */
  thickness(col: number, row: number): number {
    const top = row <= this.rows - 1 - row;
    let n = 0;
    while (n < M.thick && this.isRock(col, top ? n : this.rows - 1 - n)) n++;
    return n;
  }

  /** Whether the terrain generated rock at a tile; beyond the field's edges counts as rock (the higher ground the field lies between). */
  isRock(col: number, row: number): boolean {
    if (row < 0 || row >= this.rows) return true;
    const ci = Math.floor(col / CHUNK);
    return this.chunk(ci).rock[(col - ci * CHUNK) * this.rows + row] === 1;
  }

  /**
   * The stature of the country at a tile: the country is cut into cells, each round a seeded point
   * set somewhere in its own square of `spread` tiles, and a tile is in the cell of the nearest
   * point; each cell is low (`lowShare` of them, at `low`), tall (`tallShare`, at `tall`), or
   * middling (at `stature`), in levels. So a mass in one cell has one stature, and a mass across two
   * is lower in one part than the other.
   */
  private ground(col: number, row: number): number {
    const [i, j] = [Math.floor(col / M.spread), Math.floor(row / M.spread)];
    let [near, u] = [Infinity, 0];
    for (let a = i - 1; a <= i + 1; a++) {
      for (let b = j - 1; b <= j + 1; b++) {
        const h = hashSeed(this.seed, a, b, SALT);
        const [x, y] = [(a + (h & 0xff) / 0x100) * M.spread, (b + ((h >>> 8) & 0xff) / 0x100) * M.spread];
        const d = (x - col) ** 2 + (y - row) ** 2;
        if (d < near) [near, u] = [d, ((h >>> 16) & 0xffff) / 0x10000];
      }
    }
    return u < M.lowShare ? M.low : u >= 1 - M.tallShare ? M.tall : M.stature;
  }

  /** A smooth field over seeded points `spread` tiles apart, 0 to 1, drawn with `salt`. */
  private country(col: number, row: number, spread: number, salt: number): number {
    const [x, y] = [col / spread, row / spread];
    const [i, j] = [Math.floor(x), Math.floor(y)];
    const [u, v] = [smooth(x - i), smooth(y - j)];
    const at = (a: number, b: number) => (hashSeed(this.seed, a, b, salt) & 0xffff) / 0xffff;
    const low = at(i, j) + (at(i + 1, j) - at(i, j)) * u;
    const high = at(i, j + 1) + (at(i + 1, j + 1) - at(i, j + 1)) * u;
    return low + (high - low) * v;
  }

  private chunk(ci: number): Chunk {
    let c = this.chunks.get(ci);
    if (c) return c;
    const tiles = generateChunk(this.seed, ci, this.rows, this.recipe);
    const rock = new Uint8Array(CHUNK * this.rows);
    tiles.forEach((column, k) => column.forEach((t, row) => (rock[k * this.rows + row] = t.mat === 'rock' ? 1 : 0)));
    this.chunks.set(ci, (c = { rock, top: new Float64Array(CHUNK * this.rows).fill(NaN), depth: new Uint8Array(CHUNK * this.rows), walls: new Float64Array(CHUNK * 2).fill(NaN) }));
    if (ci > this.furthest) {
      this.furthest = ci;
      for (const k of this.chunks.keys()) if (k < ci - KEEP) this.chunks.delete(k);
    }
    return c;
  }
}
