import type { MaterialId } from '../../content/terrain';
import { TERRAIN_GEN } from '../../content/tuning';
import { hashSeed, Rng } from '../rng';
import { ART_SALT, cellNoise, expected, gates, inRanges } from './draws';
import type { Neighbor } from './features';
import { laneAt } from './lane';
import { lineCrossing, lineSideAt, lineSpan } from './railLine';
import { CHUNK, DEFAULT_RECIPE, mixOf, resolve, type Resolved, type TerrainRecipe } from './recipe';
import { roadRowAt } from './roads';
import { avenueWidth } from './settlements';

/** Rivers (SPEC §4.5): their course, their fords, bridges, and footbridges, and the approaches that lead to them. */

/**
 * A river crossing the whole field (SPEC §4.5), in tile units: shallows along both banks, a deep
 * channel between, fords (row ranges) that are shallow all the way across, and maybe a bridge.
 */
export interface River {
  /** Center column at the middle of the field. */
  col: number;
  amp: number;
  freq: number;
  phase: number;
  /** Columns the center shifts per row away from the middle of the field. */
  slant: number;
  /** Half the bank-to-bank width, and the width of the shallows along each bank. */
  half: number;
  bank: number;
  /** [first, end) rows of each ford. */
  fords: [number, number][];
  /** A bridge across it (rows it spans, and which kind), or null. */
  bridge: { rows: [number, number]; mat: MaterialId } | null;
  /** Rows of its footbridges (one row wide; troops only). */
  footbridges: number[];
  /** What it's made of (the biome's): the shallows and fords, and the channel. */
  shallows: MaterialId;
  channel: MaterialId;
}

/** Center column of a river at a (fractional) row. */
export function riverCenter(rv: River, row: number, rows: number): number {
  return rv.col + rv.amp * Math.sin(row * rv.freq + rv.phase) + rv.slant * (row - rows / 2);
}

/** Whether chunk `ci` rolled a river (before suppressing neighbors). */
function riverRoll(seed: number, ci: number, chance: number): boolean {
  return ci >= TERRAIN_GEN.riverFirstChunk && cellNoise(seed, ci, 0, 0x51fe) < chance;
}

/**
 * Whether chunk `ci` has a river: it rolled one and the chunk before doesn't have one. Worked out
 * forward from the first chunk that can have one, so a run of rolls alternates (river, none, river)
 * rather than suppressing itself.
 */
function hasRiver(seed: number, ci: number, rc: Resolved): boolean {
  // A river battle has its one river, down the length of the field (SPEC §W3): none cross it.
  if (rc.river) return false;
  const chance = Math.min(TERRAIN_GEN.riverMaxChance, mixOf(rc, 'rivers'));
  // An armored train's line forces a river in some chunks (it always crosses a bridge, SPEC §4.4).
  const forced = rc.line?.spec.rivers;
  // And none near a crossover: the line can't run level over a bridge while it's crossing the field.
  const clear = TERRAIN_GEN.railLine.crossover.cols / 2 + TERRAIN_GEN.railLine.riverFlat + CHUNK;
  const barred = (c: number) => (rc.line?.spec.crossovers ?? []).some((x) => (c + 1) * CHUNK > x - clear && c * CHUNK < x + clear);
  let prev = false;
  for (let c = TERRAIN_GEN.riverFirstChunk; c <= ci; c++) prev = !prev && !barred(c) && (riverRoll(seed, c, chance) || (forced?.includes(c) ?? false));
  return prev;
}

/**
 * The river whose center lies in chunk `ci`, or null. Drawn on its own random stream, so rivers
 * don't change the other features. Never in two neighboring chunks: a river spans at most about
 * 8 columns either side of its center, so rivers in chunks two apart never touch.
 */
export function chunkRiver(seed: number, ci: number, rows: number, recipe: TerrainRecipe = DEFAULT_RECIPE): River | null {
  return riverOf(seed, ci, rows, resolve(recipe));
}

/** A river's course and fords, before its bridges: what an armored train's line plans its crossing from. */
export function riverShape(seed: number, ci: number, rows: number, rc: Resolved): River | null {
  if (!hasRiver(seed, ci, rc)) return null;
  const g = TERRAIN_GEN;
  const rng = new Rng(hashSeed(seed, ci, 0x7177));
  const rv: River = {
    col: ci * CHUNK + rng.range(3, CHUNK - 3),
    amp: rng.range(g.riverMeander[0], g.riverMeander[1]),
    freq: rng.range(g.riverMeanderFreq[0], g.riverMeanderFreq[1]),
    phase: rng.range(0, Math.PI * 2),
    slant: rng.range(-g.riverSlant, g.riverSlant),
    half: rng.range(g.riverHalfWidth[0], g.riverHalfWidth[1]),
    bank: rng.range(g.riverBank[0], g.riverBank[1]),
    fords: [],
    bridge: null,
    footbridges: [],
    shallows: rc.biome.river.shallows,
    channel: rc.biome.river.channel,
  };
  rv.fords = gates(rng, rng.int(g.fordsPerRiver[0], g.fordsPerRiver[1]), g.fordWidth, 0, rows);
  return rv;
}

/**
 * An armored train's line crosses the river on a rail bridge: a span as wide as the line, a track
 * down each edge. Fords keep a row clear of it, and the wide side (the Behemoth's) always has one.
 */
function lineBridge(seed: number, rv: River, rows: number, rc: Resolved): void {
  const width = TERRAIN_GEN.railLine.fordWidth;
  const x = lineCrossing(seed, rv, rows, rc);
  const [lo, hi] = lineSpan(seed, Math.floor(x.col), Math.floor(x.row), rc);
  rv.bridge = { rows: [lo, hi + 1], mat: 'railBridge' };
  rv.fords = rv.fords.filter(([a, b]) => b <= lo - 1 || a >= hi + 2);
  const side = lineSideAt(seed, Math.floor(x.col), rc);
  if (rv.fords.some(([a, b]) => (side < 0 ? a > hi + 1 : b < lo))) return;
  const want = Math.round(laneAt(seed, x.col, rows, rc) - width / 2);
  const a = side < 0 ? Math.max(hi + 3, Math.min(rows - width, want)) : Math.min(lo - 1 - width, Math.max(0, want));
  rv.fords.push([a, a + width]);
}

/** A river's crossings the Behemoth can use: its fords, and its bridge. */
function crossingsOf(rv: River): [number, number][] {
  return rv.bridge ? [...rv.fords, rv.bridge.rows] : rv.fords;
}

/**
 * The center row of a crossing's approach at a column (SPEC §4.2): the crossing's own middle row at
 * the bank, moving over to the lane's at up to `crossing.slope` rows a column. Null more than
 * `crossing.run` columns past the bank's margin (and inside the margin it's just the crossing's rows).
 */
function approachCenter(seed: number, rv: River, mid: number, col: number, rows: number, rc: Resolved): number | null {
  const g = TERRAIN_GEN.crossing;
  const d = Math.abs(col - riverCenter(rv, mid, rows)) - rv.half - TERRAIN_GEN.riverMargin;
  if (d > g.run) return null;
  const reach = g.slope * Math.max(0, d);
  return mid + Math.max(-reach, Math.min(reach, laneAt(seed, col, rows, rc) - mid));
}

/**
 * Whether a cell is on the approach to one of these rivers' crossings: ground rock never covers
 * (features, cliffs, and dead-end filling alike), so every ford and bridge leads to the lane.
 */
export function inApproach(seed: number, rivers: River[], col: number, row: number, rows: number, rc: Resolved): boolean {
  const g = TERRAIN_GEN.crossing;
  for (const rv of rivers) {
    for (const [a, b] of crossingsOf(rv)) {
      const center = approachCenter(seed, rv, (a + b) / 2, col + 0.5, rows, rc);
      if (center !== null && Math.abs(row + 0.5 - center) < Math.max(b - a, g.width) / 2) return true;
    }
  }
  return false;
}

/** Whether a crossing with its middle at row `mid` joins the lane on both banks: its approach lies inside the lane within its run. */
function joinsLane(seed: number, rv: River, mid: number, rows: number, rc: Resolved): boolean {
  const g = TERRAIN_GEN.crossing;
  const slack = Math.max(0, (TERRAIN_GEN.laneWidth - g.width) / 2);
  const edge = rv.half + TERRAIN_GEN.riverMargin;
  const c0 = riverCenter(rv, mid, rows);
  return [-1, 1].every((side) => {
    for (let d = 0; d <= g.run; d++) if (Math.abs(laneAt(seed, c0 + side * (edge + d), rows, rc) - mid) <= g.slope * d + slack) return true;
    return false;
  });
}

/**
 * The lane's own ford (SPEC §4.2): every river is shallow all the way across where the way forward
 * meets it. It stands in for whichever of the seed's fords was nearest; each of the others moves to
 * the nearest rows where it's clear of the rest and its approach joins the lane (or goes, if there
 * are none).
 */
function laneFord(seed: number, rv: River, rows: number, rc: Resolved, w: number = TERRAIN_GEN.crossing.laneFord): [number, number] {
  // Where the lane meets the river: the river slants and meanders, so look once more at the row found.
  let lane = laneAt(seed, rv.col, rows, rc);
  lane = laneAt(seed, riverCenter(rv, lane, rows), rows, rc);
  const a = Math.max(0, Math.min(rows - w, Math.round(lane - w / 2)));
  const placed: [number, number][] = [[a, a + w]];
  const off = ([x, y]: [number, number]) => Math.abs((x + y) / 2 - lane);
  const others = rv.fords.slice().sort((p, q) => off(p) - off(q)).slice(1);
  for (const [x, y] of others) {
    const fits = (r0: number) =>
      r0 >= 0 && r0 + (y - x) <= rows && placed.every(([p, q]) => r0 >= q + 1 || r0 + (y - x) <= p - 1) && joinsLane(seed, rv, r0 + (y - x) / 2, rows, rc);
    // Outward from where the seed drew it, a row at a time, toward the lane first.
    const toward = Math.sign(lane - (x + y) / 2) || 1;
    for (let d = 0; d < rows; d++) {
      const r0 = [x + toward * d, x - toward * d].find(fits);
      if (r0 === undefined) continue;
      placed.push([r0, r0 + (y - x)]);
      break;
    }
  }
  const own = placed[0]!;
  rv.fords = placed.sort((p, q) => p[0] - q[0]);
  return own;
}

/**
 * A city's river (user's call, Nov 2026: "should have bridges in the city"): the boulevard crosses
 * on a road bridge as wide as it is there, in place of the lane's ford. One ford is kept somewhere
 * else, so tracked units still have a way over if the bridge comes down.
 */
function boulevardBridge(seed: number, rv: River, rows: number, rc: Resolved): void {
  const width = avenueWidth(seed, Math.floor(rv.col), rc);
  // A river the seed gave one ford gets a second to keep (drawn at an edge; it moves in to where it joins the lane).
  if (rv.fords.length < 2) rv.fords.push([0, TERRAIN_GEN.fordWidth[0]]);
  const span = laneFord(seed, rv, rows, rc, width);
  rv.fords = rv.fords.filter((f) => f !== span);
  rv.bridge = { rows: span, mat: 'bridge' };
}

export function riverOf(seed: number, ci: number, rows: number, rc: Resolved): River | null {
  const rv = riverShape(seed, ci, rows, rc);
  if (!rv) return null;
  const g = TERRAIN_GEN;
  // The bridge, on a stream of its own, clear of the fords by a row.
  const brng = new Rng(hashSeed(seed, ci, 0xb81d));
  if (rc.line) lineBridge(seed, rv, rows, rc);
  else if (rc.approach?.district) boulevardBridge(seed, rv, rows, rc);
  else {
    laneFord(seed, rv, rows, rc);
    if (brng.chance(Math.min(1, mixOf(rc, 'bridges')))) {
      const w = g.bridgeWidth;
      // Anywhere clear of the fords by a row, where its road leads back to the way forward.
      const spots: number[] = [];
      for (let r0 = 1; r0 <= rows - w - 1; r0++) {
        if (!rv.fords.some(([a, b]) => r0 < b + 1 && r0 + w > a - 1) && joinsLane(seed, rv, r0 + w / 2, rows, rc)) spots.push(r0);
      }
      if (spots.length > 0) {
        const r0 = brng.pick(spots);
        rv.bridge = { rows: [r0, r0 + w], mat: brng.chance(g.lightBridgeShare) ? 'lightBridge' : 'bridge' };
      }
    }
  }
  // Footbridges over open water, on a stream of their own, clear of the fords, the bridge, and each
  // other. A country road that reaches the river crosses it on one.
  if (rv.channel === 'water') {
    const frng = new Rng(hashSeed(seed, ci, ART_SALT.footbridge));
    const clear = (r: number) =>
      r >= 1 &&
      r < rows - 1 &&
      !rv.fords.some(([a, b]) => r >= a - 1 && r < b + 1) &&
      !(rv.bridge && r >= rv.bridge.rows[0] - 1 && r < rv.bridge.rows[1] + 1) &&
      !rv.footbridges.some((x) => Math.abs(x - r) < 3);
    const road = roadRowAt(seed, Math.floor(rv.col), rows, rc);
    if (road !== null && clear(road)) rv.footbridges.push(road);
    const n = expected(frng, mixOf(rc, 'footbridges'));
    for (let i = 0, attempts = 0; i < n && attempts < 12; attempts++) {
      const r = frng.int(1, rows - 2);
      if (!clear(r)) continue;
      rv.footbridges.push(r);
      i++;
    }
  }
  return rv;
}

/**
 * What a river does to a cell: shallows or deep water; 'approach' (open ground leading into a
 * ford or onto a bridge) or 'margin' (rock-free ground along the rest of the bank); or null outside
 * it. Materials are generic here ('shallows', 'water'); `paintColumn` maps them to the river's own.
 */
export function riverPaint(seed: number, rv: River, col: number, row: number, rows: number): 'water' | 'shallows' | 'approach' | 'margin' | null {
  const d = Math.abs(col + 0.5 - riverCenter(rv, row + 0.5, rows));
  const ford = inRanges(rv.fords, row);
  const bridge = rv.bridge !== null && row >= rv.bridge.rows[0] && row < rv.bridge.rows[1];
  // Ragged banks; the channel's edge wobbles less, so it stays unbroken outside the fords.
  const n = cellNoise(seed, col, row, 0x5a1d) - 0.5;
  if (d >= rv.half + n * 0.6) return d < rv.half + TERRAIN_GEN.riverMargin ? (ford || bridge ? 'approach' : 'margin') : null;
  return !ford && d < rv.half - rv.bank + n * 0.3 ? 'water' : 'shallows';
}

/**
 * Whether a river itself covers a cell: its water, its shallows, or the approach to a ford or a
 * bridge. Dead-end filling never turns these to rock. The rest of the bank (the margin, which rock
 * outcrops keep off) it may: a pocket between the bank and a cliff is a dead end like any other,
 * and left open it boxed a hull in at the field's edge (Dec 2026).
 */
export function inRiver(seed: number, neighbors: Neighbor[], col: number, row: number, rows: number): boolean {
  return neighbors.some((n) => {
    const paint = n.river && riverPaint(seed, n.river, col, row, rows);
    return !!paint && paint !== 'margin';
  });
}
