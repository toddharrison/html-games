import type { MaterialId } from '../../content/terrain';
import { TERRAIN_GEN } from '../../content/tuning';
import { hashSeed } from '../rng';
import { cellNoise } from './draws';
import { CHUNK, type Resolved } from './recipe';
import { riverCenter, riverShape, type River } from './rivers';
import { BEND, LINK } from './tile';

/** An Intercept battle's rail line (SPEC §4.4): its course, its two tracks, its crossovers and tunnels, and its station. */

/** A crossover's tunnel: the columns the line is underground for. */
interface Tunnel {
  c0: number;
  c1: number;
}

/** Which side of the field an armored train's line starts down: -1 the low rows, 1 the high. */
export function lineSide(seed: number): 1 | -1 {
  return hashSeed(seed, 0x11e5) & 1 ? 1 : -1;
}

/**
 * Where the line is across the field at a column: -1 on its low-row course, 1 on its high-row one,
 * and in between through a crossover (`RailLineSpec.crossovers`), where it runs straight from one
 * to the other over `railLine.crossover.cols` columns.
 */
export function lineLean(seed: number, col: number, rc: Resolved): number {
  let lean: number = lineSide(seed);
  const half = TERRAIN_GEN.railLine.crossover.cols / 2;
  for (const x of rc.line?.spec.crossovers ?? []) {
    if (col >= x + half) lean = -lean;
    else if (col > x - half) return lean * (1 - (col - (x - half)) / half);
  }
  return lean;
}

/** Which side of the field the line is on at a column (-1 the low rows, 1 the high): its narrow side there. */
export function lineSideAt(seed: number, col: number, rc: Resolved): 1 | -1 {
  return lineLean(seed, col + 0.5, rc) < 0 ? -1 : 1;
}

/**
 * The tunnel a column is in, or null: the middle of a crossover (`railLine.crossover.under` of
 * the way either side of its center), where the line passes under the lane. `c0`..`c1` are its
 * columns; a portal stands over the line for `crossover.portal` columns at each end, and between
 * them the ground over it is whatever the battlefield has there.
 */
export function tunnelAt(col: number, rc: Resolved): Tunnel | null {
  const g = TERRAIN_GEN.railLine.crossover;
  const reach = (g.cols / 2) * g.under;
  for (const x of rc.line?.spec.crossovers ?? []) {
    // The columns whose centers are within `reach` of it.
    if (Math.abs(col + 0.5 - x) < reach) return { c0: Math.floor(x - reach - 0.5) + 1, c1: Math.ceil(x + reach - 0.5) - 1 };
  }
  return null;
}

/**
 * The line's own course (a fractional row) at a column, before rivers level it: its mean row plus a
 * wander between knots, level through the station at the start.
 */
function lineBase(seed: number, col: number, rows: number, rc: Resolved): number {
  const g = TERRAIN_GEN.railLine;
  // Its two courses and its knots sit on tile centers, so between two knots the course crosses each
  // row boundary once (a course hovering on a boundary would jog the track back and forth).
  const low = Math.floor(rows * g.meanRow) + 0.5;
  const high = Math.floor(rows * (1 - g.meanRow)) + 0.5;
  const mean = (low + high) / 2 + (lineLean(seed, col, rc) * (high - low)) / 2;
  const k = Math.floor(col / g.knotCols);
  const t = col / g.knotCols - k;
  // No wander through the station, or into and out of a crossover (it runs straight across).
  const level = (c: number) => c <= g.levelCols || (rc.line?.spec.crossovers ?? []).some((x) => Math.abs(c - x) <= g.crossover.cols / 2 + g.knotCols);
  const knot = (i: number) => (level(i * g.knotCols) ? 0 : Math.round((cellNoise(seed, i, 1, 0x11e5) * 2 - 1) * g.wander));
  return Math.max(g.edge + 0.5, Math.min(rows - g.edge - 0.5, mean + knot(k) + (knot(k + 1) - knot(k)) * t));
}

/** Where the line meets a river: the column of the river's center there, and the line's row (a tile's center). */
export function lineCrossing(seed: number, rv: River, rows: number, rc: Resolved): { col: number; row: number } {
  const col = riverCenter(rv, lineBase(seed, rv.col, rows, rc), rows);
  return { col, row: Math.floor(lineBase(seed, col, rows, rc)) + 0.5 };
}

/**
 * The line's course at a column (a fractional row; its tile is the floor): its own course, held
 * level `riverFlat` columns either side of each river it crosses (its bridge), and bending back to
 * its own course from there. The nearest river has the last word.
 */
export function lineAt(seed: number, col: number, rows: number, rc: Resolved): number {
  const L = rc.line!;
  if (L.seed !== seed || L.rows !== rows) {
    L.seed = seed;
    L.rows = rows;
    L.memo.clear();
  }
  const known = L.memo.get(col);
  if (known !== undefined) return known;
  const g = TERRAIN_GEN.railLine;
  let v = lineBase(seed, col + 0.5, rows, rc);
  const ci = Math.floor(col / CHUNK);
  const near: { d: number; row: number }[] = [];
  for (let c = ci - 2; c <= ci + 2; c++) {
    const rv = riverShape(seed, c, rows, rc);
    if (!rv) continue;
    const x = lineCrossing(seed, rv, rows, rc);
    near.push({ d: Math.abs(col + 0.5 - x.col), row: x.row });
  }
  near.sort((a, b) => b.d - a.d);
  for (const n of near) {
    const cone = Math.max(0, n.d - g.riverFlat) * g.riverSlope;
    v = Math.max(n.row - cone, Math.min(n.row + cone, v));
  }
  L.memo.set(col, v);
  return v;
}

/** The row of the train's track tile at a column (the line's second track is `lineSpan` away). */
export function lineRowOf(seed: number, col: number, rows: number, rc: Resolved): number {
  return Math.floor(lineAt(seed, col, rows, rc));
}

/**
 * The rows the whole line takes up at a column, beside a track row `row` (inclusive): the train's
 * track, the gravel, and the second track `railLine.twin` rows off on the narrow side there.
 */
export function lineSpan(seed: number, col: number, row: number, rc: Resolved): [number, number] {
  const other = row + lineSideAt(seed, col, rc) * TERRAIN_GEN.railLine.twin;
  return [Math.min(row, other), Math.max(row, other)];
}

/**
 * What the line paints in a column: the rows of the train's track (one, or the run that joins it
 * to the column behind where two rivers' level stretches meet), and whether the station's platforms
 * and building stand beside the line here.
 */
export function lineColumn(seed: number, col: number, rows: number, rc: Resolved): { row: number; lo: number; hi: number; side: 1 | -1; platform: boolean; hall: boolean } {
  const st = TERRAIN_GEN.railLine.station;
  const row = lineRowOf(seed, col, rows, rc);
  const prev = lineRowOf(seed, col - 1, rows, rc);
  const lo = row - prev >= 2 ? prev + 1 : row;
  const hi = prev - row >= 2 ? prev - 1 : row;
  const at = col - st.col;
  return { row, lo, hi, side: lineSideAt(seed, col, rc), platform: at >= 0 && at < st.cols, hall: at >= 2 && at < st.cols - 2 && at % st.gap !== 0 };
}

/**
 * How a line tile is drawn (`Tile.links`), on either track: a bridge tile that carries rails, or
 * which way the track bends into the next row ahead and out of the one behind (`BEND`).
 */
export function lineLinks(seed: number, col: number, row: number, rows: number, rc: Resolved, mat: MaterialId): number {
  const r = lineRowOf(seed, col, rows, rc);
  const [a, b] = lineSpan(seed, col, r, rc);
  if (row < a || row > b) return 0;
  // A span's deck carries rails down its two edges; the gravel between the tracks bends with them.
  if (mat === 'railBridge') return row === a || row === b ? LINK.fwd : 0;
  const next = lineRowOf(seed, col + 1, rows, rc);
  const prev = lineRowOf(seed, col - 1, rows, rc);
  return (next === r + 1 ? BEND.aheadRight : next === r - 1 ? BEND.aheadLeft : 0) | (prev === r + 1 ? BEND.behindRight : prev === r - 1 ? BEND.behindLeft : 0);
}

/** What the railbed (the tile either side of the line) leaves as it is; anything else is cleared to open ground. */
export const RAILBED_KEEPS: ReadonlySet<MaterialId> = new Set(['ground', 'road', 'farmland', 'crater', 'shallows', 'water', 'ice', 'thinIce', 'wadi', 'glass', 'railBridge', 'footbridge', 'track', 'tunnel']);
