import { TERRAIN_GEN } from '../../content/tuning';
import { Rng } from '../rng';
import { cellNoise } from './draws';
import { lineAt, lineLean } from './railLine';
import { CHUNK, type Resolved } from './recipe';
import { heldAtCuttings } from './cuttings';
import { riverShape, type River } from './rivers';
import { waterwayLane, waterwayYard } from './waterway';

/** The guaranteed lane (SPEC §4.2): the way forward the generation keeps clear. */

/**
 * Center row of the guaranteed lane at a column (SPEC §4.2: there is always a way forward).
 * Linear between per-knot hashed offsets, so it depends only on (seed, col) and drifts at most
 * 2 × amplitude / knot spacing rows per column, well within the Behemoth's steering.
 */
export function laneCenter(seed: number, col: number, rows: number, amplitude: number = TERRAIN_GEN.laneAmplitude): number {
  const g = TERRAIN_GEN;
  const amp = Math.max(0, Math.min(amplitude, (rows - g.laneWidth) / 2));
  const k = Math.floor(col / g.laneKnotCols);
  const t = col / g.laneKnotCols - k;
  const knot = (i: number) => (cellNoise(seed, i, 0, 0x1a7e) * 2 - 1) * amp;
  return rows / 2 + knot(k) + (knot(k + 1) - knot(k)) * t;
}

/**
 * The lane's center for a recipe: `laneCenter`, pushed over to the wide side of an armored train's
 * line where there is one, so the way forward never runs down the track, or held beside a river
 * battle's river on its land side.
 */
export function laneAt(seed: number, col: number, rows: number, rc: Resolved): number {
  const base = laneCenter(seed, col, rows, rc.approach?.laneAmplitude);
  if (rc.river) return waterwayLane(seed, col, rows, rc, base);
  // (An armored train's battle has its own rule for the lane, city or not.)
  if (!rc.line) return rc.shapes ? heldAtCuttings(seed, col, rows, rc, heldAtRivers(seed, col, rows, rc, base)) : base;
  const g = TERRAIN_GEN;
  const line = lineAt(seed, Math.floor(col), rows, rc);
  const half = g.laneWidth / 2;
  // Above the line while it's on the low rows, below it on the high ones; through a crossover it
  // slides from one to the other, and crosses the line where the line is underground.
  const above = Math.min(rows - half, Math.max(base, line + g.railLine.laneGap));
  const below = Math.max(half, Math.min(base, line - g.railLine.laneGap));
  return above + ((below - above) * (lineLean(seed, col, rc) + 1)) / 2;
}

/**
 * A city's lane holds its row across a river (SPEC §4.6): for `city.bridgeFlat` columns either
 * side of the river's middle it stays where it is there, so the boulevard runs straight onto its
 * bridge and off it, and it eases back to its own course no faster than `city.bridgeSlope` rows a
 * column. (As an armored train's line does at its bridges, `lineAt`.)
 */
function heldAtRivers(seed: number, col: number, rows: number, rc: Resolved, base: number): number {
  const c = TERRAIN_GEN.city;
  let lane = base;
  let nearest = Infinity;
  const ci = Math.floor(col / CHUNK);
  for (let k = ci - 2; k <= ci + 2; k++) {
    const rv = cityRiver(seed, k, rows, rc);
    if (!rv) continue;
    const d = Math.abs(col - rv.col);
    if (d >= nearest) continue;
    nearest = d;
    const held = laneCenter(seed, rv.col, rows, rc.approach?.laneAmplitude);
    const give = Math.max(0, d - c.bridgeFlat) * c.bridgeSlope;
    lane = held + Math.max(-give, Math.min(give, base - held));
  }
  return lane;
}

/** A city's memory of its rivers, cuttings, and overpasses, for this seed and field (cleared when either changes). */
export function cityShapes(seed: number, rows: number, rc: Resolved): NonNullable<Resolved['shapes']> {
  const m = rc.shapes!;
  if (m.seed !== seed || m.rows !== rows) {
    m.seed = seed;
    m.rows = rows;
    m.memo.clear();
    m.cands.clear();
    m.cuts.clear();
    m.overpasses.clear();
  }
  return m;
}

/** The river crossing a city's chunk `k`, as `riverShape` draws it (before its bridges, so it never reads the lane), or null. */
export function cityRiver(seed: number, k: number, rows: number, rc: Resolved): River | null {
  const m = cityShapes(seed, rows, rc);
  let rv = m.memo.get(k);
  if (rv === undefined) m.memo.set(k, (rv = k < 0 ? null : riverShape(seed, k, rows, rc)));
  return rv;
}

/** A city's lane at a column as its rivers alone hold it, before its cuttings do (what a cutting holds the lane to). */
export function riverLane(seed: number, col: number, rows: number, rc: Resolved): number {
  return heldAtRivers(seed, col, rows, rc, laneCenter(seed, col, rows, rc.approach?.laneAmplitude));
}

/**
 * A first row for a block `height` rows tall over columns [c0, c1] that keeps clear of the lane
 * (wherever it wanders over those columns), on a side picked at random; null if neither side has
 * room.
 */
export function besideLane(seed: number, rows: number, rc: Resolved, rng: Rng, c0: number, c1: number, height: number): number | null {
  let lo = Infinity;
  let hi = -Infinity;
  for (let c = c0; c <= c1; c++) {
    const lc = laneAt(seed, c + 0.5, rows, rc);
    lo = Math.min(lo, lc - TERRAIN_GEN.laneWidth / 2);
    hi = Math.max(hi, lc + TERRAIN_GEN.laneWidth / 2);
  }
  const above = Math.floor(lo) - height; // last first-row that fits before the lane
  const below = Math.ceil(hi); // first first-row past it
  const sides: [number, number][] = [];
  // On a river battle, only the side of the lane away from the river.
  const yard = rc.river ? waterwayYard(seed, c0, c1, rc) : 0;
  if (above >= 0 && yard !== null && yard <= 0) sides.push([0, above]);
  if (below + height <= rows && yard !== null && yard >= 0) sides.push([below, rows - height]);
  if (sides.length === 0) return null;
  const [a, b] = sides[rng.int(0, sides.length - 1)]!;
  return rng.int(a, b);
}

export function inLane(seed: number, col: number, row: number, rows: number, rc: Resolved): boolean {
  return Math.abs(row + 0.5 - laneAt(seed, col + 0.5, rows, rc)) < TERRAIN_GEN.laneWidth / 2;
}
