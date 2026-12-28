import { TERRAIN_GEN } from '../../content/tuning';
import { ART_SALT, cellNoise } from './draws';
import { cityRiver, cityShapes, laneCenter, riverLane } from './lane';
import { CHUNK, type Resolved } from './recipe';
import { riverCenter, type River } from './rivers';
import { districtHead, districtOf } from './settlements';

/**
 * A city's rail cuttings (SPEC §4.6 "Bridges that fall in a city", part 2): some of its lines across
 * the field run below the street in a cutting, a river with no water, where a railway would lay one,
 * straight across the field from edge to edge. Which lines do is a hash of the seed and where the line
 * is, never a draw, and nothing here reads the lane, so the lane can hold its row across each cutting
 * as it does across a river (`heldAtCuttings`), and a city with no line in a cutting is what it was.
 * What a cutting's tiles are is the district's layout (`layoutTown`).
 */

/** A district's line across the field run in a cutting: world columns. */
export interface Cutting {
  /** Its first and last columns, floor and all: the line's, and a shoulder of floor either side (inside its district). */
  c0: number;
  c1: number;
  /** The middle of the cutting (a column's edges are whole numbers; this is where the lane is held). */
  mid: number;
  /** The row the lane holds there (`cuttingOf`; NaN on a line not yet held). */
  held: number;
}

/** Chunks either side that a cutting's hold can reach: past `bridgeFlat` plus the widest the lane wanders, it gives way to the lane's own course. */
const REACH = 3;

/**
 * The line across the field of district `ci`, as a cutting: in a city's districts past the outskirts,
 * never on a battle with an armored train's line or a river down the field, nor within a column of
 * where a river crossing the field lies (its banks and margin), and in `shapes.share` of the lines by a
 * hash of the seed and the line's first column. Null for none.
 */
function candidate(seed: number, ci: number, rows: number, rc: Resolved): Cutting | null {
  const m = cityShapes(seed, rows, rc);
  let cut = m.cands.get(ci);
  if (cut !== undefined) return cut;
  cut = null;
  if (ci > TERRAIN_GEN.city.outskirts && !rc.line && !rc.river && m.share > 0) {
    const f = districtOf(ci, rows);
    const cols = [...districtHead(seed, ci, f).railCols.keys()];
    if (cols.length > 0) {
      const first = f.col0 + Math.min(...cols);
      const c0 = first - 1;
      const c1 = Math.min(f.col0 + Math.max(...cols) + 1, f.col0 + f.cols - 1);
      const clear = ![ci - 1, ci, ci + 1].some((k) => meets(cityRiver(seed, k, rows, rc), c0, c1, rows));
      if (cellNoise(seed, first, 0, ART_SALT.cutting) < m.share && clear) cut = { c0, c1, mid: (c0 + c1 + 1) / 2, held: NaN };
    }
  }
  m.cands.set(ci, cut);
  return cut;
}

/** Whether a river crossing the field comes within a column of columns [c0, c1] in any row: its water, its banks, or the margin beside them. */
function meets(rv: River | null, c0: number, c1: number, rows: number): boolean {
  if (!rv) return false;
  const reach = rv.half + TERRAIN_GEN.riverMargin + 1;
  for (let r = 0; r < rows; r++) {
    const x = riverCenter(rv, r + 0.5, rows);
    if (x + reach > c0 && x - reach < c1 + 1) return true;
  }
  return false;
}

/**
 * District `ci`'s cutting, if its line across the field is one (`candidate`) and the lane can hold its
 * row across it and across every river and earlier cutting nearby: within `bridgeFlat` columns of each
 * it keeps that one's row, and between them it eases no faster than `bridgeSlope` a column. The row it
 * holds here is the lane's as the rivers leave it (`riverLane`), moved only as far as it must be for
 * that; where no row will do, null, and the line crosses the boulevard on the level as before.
 */
export function cuttingOf(seed: number, ci: number, rows: number, rc: Resolved): Cutting | null {
  if (!rc.shapes) return null;
  const m = cityShapes(seed, rows, rc);
  const known = m.cuts.get(ci);
  if (known !== undefined) return known;
  const cand = candidate(seed, ci, rows, rc);
  let cut: Cutting | null = null;
  if (cand) {
    const c = TERRAIN_GEN.city;
    let lo = -Infinity;
    let hi = Infinity;
    const keep = (mid: number, held: number) => {
      const give = c.bridgeSlope * Math.max(0, Math.abs(cand.mid - mid) - 2 * c.bridgeFlat);
      lo = Math.max(lo, held - give);
      hi = Math.min(hi, held + give);
    };
    for (let k = ci - REACH; k <= ci + REACH; k++) {
      const rv = cityRiver(seed, k, rows, rc);
      if (rv) keep(rv.col, laneCenter(seed, rv.col, rows, rc.approach?.laneAmplitude));
      const before = k < ci ? cuttingOf(seed, k, rows, rc) : null;
      if (before) keep(before.mid, before.held);
    }
    if (lo <= hi) cut = { ...cand, held: Math.max(lo, Math.min(hi, riverLane(seed, cand.mid, rows, rc))) };
  }
  m.cuts.set(ci, cut);
  return cut;
}

/**
 * A city's lane held across its cuttings (after its rivers, `lane`): within `bridgeFlat` columns of a
 * cutting's middle it is the row it holds there, and further off it may ease from that row by
 * `bridgeSlope` a column. Every cutting nearby holds it at once (`cuttingOf` keeps only rows the lane
 * can hold together), so with none near it is the lane as the rivers left it, exactly.
 */
export function heldAtCuttings(seed: number, col: number, rows: number, rc: Resolved, lane: number): number {
  const c = TERRAIN_GEN.city;
  const ci = Math.floor(col / CHUNK);
  let lo = -Infinity;
  let hi = Infinity;
  for (let k = ci - REACH; k <= ci + REACH; k++) {
    const cut = cuttingOf(seed, k, rows, rc);
    if (!cut) continue;
    const give = Math.max(0, Math.abs(col - cut.mid) - c.bridgeFlat) * c.bridgeSlope;
    lo = Math.max(lo, cut.held - give);
    hi = Math.min(hi, cut.held + give);
  }
  return Math.max(lo, Math.min(hi, lane));
}
