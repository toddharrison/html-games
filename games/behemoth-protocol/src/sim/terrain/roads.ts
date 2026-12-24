import { TERRAIN_GEN } from '../../content/tuning';
import { ART_SALT, cellNoise } from './draws';
import type { Road } from './features';
import { CHUNK, mixOf, type Resolved } from './recipe';

/** Country roads: winding along the field between knots, or straight across it. */

/** Columns between the winding road's knots. */
export const ROAD_KNOT = TERRAIN_GEN.road.knotChunks * CHUNK;

/** Whether the stretch between knots `k` and `k + 1` has a country road (the same all along a stretch). */
function roadHas(seed: number, k: number, rc: Resolved): boolean {
  const stretch = Math.floor((k * TERRAIN_GEN.road.knotChunks) / TERRAIN_GEN.road.stretch);
  return cellNoise(seed, stretch, 0, ART_SALT.road) < Math.min(1, mixOf(rc, 'roads'));
}

/**
 * The country road's row at knot `k` (column `k * ROAD_KNOT`): within `swing` of mid-field with a
 * road either side; past a side of the field where it comes in or leaves.
 */
function roadKnot(seed: number, k: number, rows: number, rc: Resolved): number {
  if (roadHas(seed, k - 1, rc) && roadHas(seed, k, rc)) return rows / 2 + (cellNoise(seed, k, 1, ART_SALT.road) * 2 - 1) * TERRAIN_GEN.road.swing;
  return cellNoise(seed, k, 2, ART_SALT.road) < 0.5 ? -2 : rows + 1;
}

/** The knots either side of a chunk's stretch of road, and the column of the first. */
export function roadKnots(seed: number, ci: number, rows: number, rc: Resolved): { k: number; knots: [number, number] } | null {
  const k = Math.floor((ci * CHUNK) / ROAD_KNOT);
  return roadHas(seed, k, rc) ? { k, knots: [roadKnot(seed, k, rows, rc), roadKnot(seed, k + 1, rows, rc)] } : null;
}

/** The winding road's center row at a (fractional) column (eased between the knots). */
function roadCenterAt(knotCol: number, [a, b]: [number, number], col: number): number {
  const t = Math.max(0, Math.min(1, (col - knotCol) / ROAD_KNOT));
  return a + ((b - a) * (1 - Math.cos(Math.PI * t))) / 2;
}

/** Whether a country road covers a cell. Each column covers the rows to the next one's, so it never breaks. */
export function onRoad(f: Road, col: number, row: number): boolean {
  if (f.cross) return col === f.cross.col && row >= f.cross.rows[0] && row < f.cross.rows[1];
  if (col < f.col0 || col >= f.col0 + CHUNK) return false;
  const y0 = roadCenterAt(f.knotCol, f.knots!, col);
  const y1 = roadCenterAt(f.knotCol, f.knots!, col + 1);
  const pad = (f.width - 1) / 2;
  return row >= Math.round(Math.min(y0, y1) - pad) && row <= Math.round(Math.max(y0, y1) + pad);
}

/** The row a chunk's winding road crosses a column at, or null (none, or off the field). */
export function roadRowAt(seed: number, col: number, rows: number, rc: Resolved): number | null {
  const ci = Math.floor(col / CHUNK);
  const at = roadKnots(seed, ci, rows, rc);
  if (!at) return null;
  const row = Math.round(roadCenterAt(at.k * ROAD_KNOT, at.knots, col + 0.5) - 0.5);
  return row >= 0 && row < rows ? row : null;
}
