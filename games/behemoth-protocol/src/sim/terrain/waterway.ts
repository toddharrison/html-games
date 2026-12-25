import type { MaterialId } from '../../content/terrain';
import { TERRAIN_GEN } from '../../content/tuning';
import { hashSeed } from '../rng';
import { cellNoise } from './draws';
import { laneAt } from './lane';
import { CHUNK, type Resolved } from './recipe';
import { boulevardRows } from './settlements';

/**
 * A river battle's river (SPEC §W3): a waterway the whole length of the field, off to one side as an
 * armored train's line is, crossing to the other side at each crossover. Its course, what it covers
 * tile by tile, its crossovers' bridges and fords, its shoals, and where the lane runs beside it.
 *
 * Everything here is a function of the seed, the field, and the recipe's `river`, worked with plain
 * arithmetic (no sine, no hypot), so every machine lays the same river.
 */

/** The river's own draws: its side, its banks' steps, and its plan. */
const SALT = { side: 0x21fe, step: 0x21ff, plan: 0x2201 } as const;

/** What the river is in a cell: nothing, the strip along a bank, the deep channel, or a ford (shallow gravel, bank to bank). */
export const WATER = { none: 0, bank: 1, channel: 2, ford: 3 } as const;

export interface WaterwayCrossover {
  /** Its middle column, where the lane crosses on the bridge. */
  col: number;
  /** The bridge on the lane: the rows it spans, [first, end), and which kind. */
  bridge: { rows: [number, number]; mat: MaterialId };
  /**
   * Its two fords, one at each bend: the columns [first, end) of the reach that are shallow all the
   * way across, and the side of the field that reach is on (-1 the low rows, 1 the high).
   */
  fords: { cols: [number, number]; side: 1 | -1 }[];
}

/** Where the river's set pieces are, for the seed and field asked for. */
export interface WaterwayPlan {
  /** The side of the field it starts down: -1 the low rows, 1 the high. */
  side: 1 | -1;
  crossovers: WaterwayCrossover[];
  /**
   * The reaches' own fords, one each (a reach too short has none): the columns [first, end) shallow
   * all the way across, and the bank its bar thins along past them (1 the near bank, the hull's; -1 the far).
   */
  shoals: { cols: [number, number]; inside: 1 | -1 }[];
}

/** A bank's last step: the column it stepped at and which way (1 away from the field's edge on the river's side, -1 toward it). */
interface Step {
  col: number;
  dir: number;
}

/**
 * A reach's course as far as it has been laid (a reach is the river between two crossovers, or
 * from the start to the first, or on from the last): where its banks are, in whole tiles counted
 * in from the river's own side of the field.
 */
export interface WaterwayReach {
  seed: number;
  /**
   * The banks from each column on, in order: `far` tiles of far bank, and the river out to `near`
   * (the first row of land on the hull's side). The first is the reach's start.
   */
  bends: { col: number; far: number; near: number }[];
  /** The next column a bank may step at; Infinity once the reach is laid to its end. */
  next: number;
  /** Each bank's last step: the far bank's, the near bank's. */
  last: [Step, Step];
}

const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v));

/** The river's memory on the recipe, emptied when it is asked about another seed or field. */
function memory(seed: number, rows: number, rc: Resolved): NonNullable<Resolved['river']> {
  const m = rc.river!;
  if (m.seed !== seed || m.rows !== rows) {
    m.seed = seed;
    m.rows = rows;
    m.masks.clear();
    m.kinds.clear();
    m.plan = null;
  }
  return m;
}

/** The side of the field the river starts down (-1 the low rows, 1 the high): the one asked for, or the seed's. */
function startSide(seed: number, rc: Resolved): 1 | -1 {
  return rc.river!.spec.side ?? (hashSeed(seed, SALT.side) & 1 ? 1 : -1);
}

/** The side of the field the river is on at a (fractional) column: it changes at each crossover's middle. */
export function waterwaySideAt(seed: number, col: number, rc: Resolved): 1 | -1 {
  const side = startSide(seed, rc);
  return reachOf(col, rc) % 2 ? (-side as 1 | -1) : side;
}

/**
 * The ways the banks step, as [the far bank's rows, the near bank's]: the whole river moves over a
 * row (a bend, as wide as it was), or one bank alone does (it widens or narrows). Never more than
 * a row.
 */
const MOVES: readonly (readonly [number, number])[] = [[1, 1], [-1, -1], [0, 1], [0, -1], [1, 0], [-1, 0]];

/**
 * The steps that bring a reach's banks to their least before column `hi` (the river at its
 * narrowest with its least far bank, as it must be at a crossover), from where they stand after a
 * step at `col`: each as soon as the banks' holds allow. Null if they cannot be there in time.
 */
function closing(far: number, near: number, last: readonly [Step, Step], col: number, hi: number): WaterwayReach['bends'] | null {
  const g = TERRAIN_GEN.waterway;
  const out: WaterwayReach['bends'] = [];
  let [lastFar, lastNear] = last;
  while (near > g.farBank[0] + g.width[0]) {
    const both = far > g.farBank[0];
    col = Math.max(col + g.step[0], both && lastFar.dir > 0 ? lastFar.col + g.back : 0, lastNear.dir > 0 ? lastNear.col + g.back : 0);
    if (col >= hi) return null;
    if (both) lastFar = { col, dir: -1 };
    lastNear = { col, dir: -1 };
    out.push({ col, far: (far -= both ? 1 : 0), near: (near -= 1) });
  }
  return out;
}

/**
 * Reach `r`'s course, laid at least through column `through` (remembered, and laid from its start
 * in order, so it is the same whatever is asked first). The river reads as slow bends: a bank steps
 * one row at a time; the steps come `step` columns apart, so a bank holds its row at least that
 * long; a bank never steps back within `back` columns of stepping out; and a step waits for the
 * first column where one is allowed, so the wander is spread along the reach. Within `taper` of a
 * crossover the banks are at their least, and no step is taken that would leave them unable to be.
 */
function course(seed: number, r: number, through: number, rc: Resolved): WaterwayReach['bends'] {
  const g = TERRAIN_GEN.waterway;
  const m = rc.river!;
  const xs = m.spec.crossovers;
  const lo = r === 0 ? 0 : xs[r - 1]! + g.crossover.taper;
  const hi = r < xs.length ? xs[r]! - g.crossover.taper : Infinity;
  const draw = (i: number, which: number) => cellNoise(seed, i, r * 4 + which, SALT.step);
  let reach = m.reaches.get(r);
  if (!reach || reach.seed !== seed) {
    const never: Step = { col: -Infinity, dir: 0 };
    let far: number = g.farBank[0];
    let near = far + g.width[0];
    // The river comes onto the field as the seed has it, if the first reach is long enough to bring it to its least.
    if (r === 0) {
      const f = g.farBank[0] + Math.floor(draw(0, 2) * (g.farBank[1] - g.farBank[0] + 1));
      const n = f + g.width[0] + Math.floor(draw(1, 2) * (g.width[1] - g.width[0] + 1));
      if (closing(f, n, [never, never], lo - g.step[0], hi)) [far, near] = [f, n];
    }
    reach = { seed, bends: [{ col: -Infinity, far, near }], next: lo + 1 + Math.floor(draw(0, 3) * g.step[1]), last: [never, never] };
    m.reaches.set(r, reach);
  }
  // A reach that ends at a crossover is laid whole: its last steps are placed from its end.
  while (reach.next <= through || (hi < Infinity && reach.next < Infinity)) {
    const at = reach.bends[reach.bends.length - 1]!;
    const i = reach.bends.length;
    const last = reach.last;
    let stepped = false;
    for (let col = reach.next; col < hi && !stepped; col++) {
      // The steps allowed here, each with what the banks' last steps would be after it.
      const open: { far: number; near: number; last: [Step, Step]; weight: number }[] = [];
      for (const [df, dn] of MOVES) {
        const far = at.far + df;
        const near = at.near + dn;
        if (far < g.farBank[0] || far > g.farBank[1] || near - far < g.width[0] || near - far > g.width[1]) continue;
        if ((df === -last[0].dir && col - last[0].col < g.back) || (dn === -last[1].dir && col - last[1].col < g.back)) continue;
        const after: [Step, Step] = [df ? { col, dir: df } : last[0], dn ? { col, dir: dn } : last[1]];
        if (hi < Infinity && !closing(far, near, after, col, hi)) continue;
        open.push({ far, near, last: after, weight: df && dn ? g.sway : 1 });
      }
      if (open.length === 0) continue;
      let pick = draw(i, 1) * open.reduce((sum, o) => sum + o.weight, 0);
      const to = open.find((o) => (pick -= o.weight) < 0) ?? open[open.length - 1]!;
      reach.bends.push({ col, far: to.far, near: to.near });
      reach.last = to.last;
      reach.next = col + g.step[0] + Math.floor(draw(i, 0) * (g.step[1] - g.step[0] + 1));
      stepped = true;
    }
    if (!stepped) {
      // The reach's end: no further step leaves room, so the banks go to their least.
      reach.bends.push(...closing(at.far, at.near, last, Math.max(at.col, lo - g.step[0]), hi)!);
      reach.next = Infinity;
    }
  }
  return reach.bends;
}

/** The reach a (fractional) column is in: 0 before the first crossover's middle, 1 after it, and so on. */
function reachOf(col: number, rc: Resolved): number {
  let r = 0;
  for (const x of rc.river!.spec.crossovers) if (col >= x) r++;
  return r;
}

/** A reach's banks at a tile column, in whole tiles counted in from its own side: `far` of far bank, the river out to `near`. */
function band(seed: number, c: number, rc: Resolved): { far: number; near: number } {
  const bends = course(seed, reachOf(c + 0.5, rc), c, rc);
  let i = bends.length - 1;
  while (bends[i]!.col > c) i--;
  return bends[i]!;
}

/**
 * The near bank's course at a (fractional) column, in rows from the river's own side: its tiles'
 * edge, eased over `follow` columns either side of each step, so what follows it (the lane) turns
 * with the river and never jumps.
 */
function nearBank(seed: number, col: number, rc: Resolved): number {
  const g = TERRAIN_GEN.waterway;
  const bends = course(seed, reachOf(col, rc), col + g.follow, rc);
  let near = bends[0]!.near;
  for (let i = 1; i < bends.length; i++) near += (bends[i]!.near - bends[i - 1]!.near) * clamp((col - bends[i]!.col) / (2 * g.follow) + 0.5, 0, 1);
  return near;
}

/** The rows a reach covers at a tile column, first and last, on the side it is on there. */
function reachRows(seed: number, c: number, rows: number, rc: Resolved): [number, number] {
  const b = band(seed, c, rc);
  return waterwaySideAt(seed, c + 0.5, rc) < 0 ? [b.far, b.near - 1] : [rows - b.near, rows - 1 - b.far];
}

/**
 * A crossover's reach across the field: a straight run from the middle of the river on the side it
 * leaves (a) to its middle on the side it goes to (b), `run` columns apart, as wide as the river is
 * at its narrowest. `low` and `high` are the columns of the bends on the low rows and the high.
 */
function crossing(seed: number, i: number, rows: number, rc: Resolved): { x: number; ax: number; ay: number; bx: number; by: number; half: number; low: number; high: number } {
  const g = TERRAIN_GEN.waterway;
  const x = rc.river!.spec.crossovers[i]!;
  const off = g.farBank[0] + g.width[0] / 2;
  const from = waterwaySideAt(seed, x - 1, rc);
  const ax = x - g.crossover.run / 2;
  const bx = x + g.crossover.run / 2;
  const ay = from < 0 ? off : rows - off;
  return { x, ax, ay, bx, by: rows - ay, half: g.width[0] / 2, low: from < 0 ? ax : bx, high: from < 0 ? bx : ax };
}

/** The square of the distance from a point to a segment. */
function segmentDistance2(px: number, py: number, ax: number, ay: number, bx: number, by: number): number {
  const dx = bx - ax;
  const dy = by - ay;
  const t = clamp(((px - ax) * dx + (py - ay) * dy) / (dx * dx + dy * dy), 0, 1);
  const ox = px - (ax + dx * t);
  const oy = py - (ay + dy * t);
  return ox * ox + oy * oy;
}

/** Which rows of a tile column are river (1) at all: a reach's band, and a crossover's run across the field. */
function maskOf(seed: number, c: number, rows: number, rc: Resolved): Uint8Array {
  const m = memory(seed, rows, rc);
  const known = m.masks.get(c);
  if (known) return known;
  const g = TERRAIN_GEN.waterway.crossover;
  const out = new Uint8Array(rows);
  const mid = c + 0.5;
  const xs = rc.river!.spec.crossovers;
  // A reach runs up to the bend at each end of it; between a crossover's two bends there is only its run across.
  if (!xs.some((x) => Math.abs(mid - x) < g.run / 2)) {
    const [a, b] = reachRows(seed, c, rows, rc);
    for (let row = a; row <= b; row++) out[row] = 1;
  }
  for (let i = 0; i < xs.length; i++) {
    const k = crossing(seed, i, rows, rc);
    if (Math.abs(mid - k.x) > g.run / 2 + k.half + 1) continue;
    for (let row = 0; row < rows; row++) if (segmentDistance2(mid, row + 0.5, k.ax, k.ay, k.bx, k.by) < k.half * k.half) out[row] = 1;
  }
  m.masks.set(c, out);
  return out;
}

/** The rows either side of mid-field that neither of the river's two courses reaches at a crossover: first and last. */
function windowRows(rows: number): [number, number] {
  const g = TERRAIN_GEN.waterway;
  const taken = g.farBank[0] + g.width[0];
  return [taken, rows - 1 - taken];
}

/**
 * The river's set pieces (remembered): each crossover's bridge and fords, and each reach's shoal.
 * A bridge is as today's rivers choose theirs: a girder bridge or a light one by `lightBridgeShare`,
 * `bridgeWidth` rows on the lane; in a city, a girder bridge as wide as the boulevard is there.
 */
export function waterwayPlan(seed: number, rows: number, rc: Resolved): WaterwayPlan {
  const m = memory(seed, rows, rc);
  if (m.plan) return m.plan;
  const g = TERRAIN_GEN.waterway;
  const xs = m.spec.crossovers;
  const crossovers = xs.map((x, i): WaterwayCrossover => {
    const k = crossing(seed, i, rows, rc);
    const avenue = boulevardRows(seed, Math.floor(x), rows, rc);
    const first = Math.round(rows / 2 - TERRAIN_GEN.bridgeWidth / 2);
    const light = cellNoise(seed, i, 0, SALT.plan) < TERRAIN_GEN.lightBridgeShare;
    return {
      col: x,
      bridge: avenue ? { rows: [avenue[0], avenue[1] + 1], mat: 'bridge' } : { rows: [first, first + TERRAIN_GEN.bridgeWidth], mat: light ? 'lightBridge' : 'bridge' },
      fords: [
        { cols: [Math.ceil(k.ax - g.crossover.bar - 0.5), Math.ceil(k.ax - 0.5)], side: waterwaySideAt(seed, x - 1, rc) },
        { cols: [Math.floor(k.bx - 0.5) + 1, Math.floor(k.bx + g.crossover.bar - 0.5) + 1], side: waterwaySideAt(seed, x, rc) },
      ],
    };
  });
  // A reach's shoal sits where the river bends most: the stretch between two steps that stands
  // furthest out of line with the stretches either side of it (the river has moved over and comes
  // back), its bar along the bank on the inside of that bend. In a reach with no such stretch
  // clear of its ends, at its middle.
  const shoals: WaterwayPlan['shoals'] = [];
  for (let r = 0; r <= xs.length; r++) {
    const lo = r === 0 ? TERRAIN_GEN.clearStartCols : xs[r - 1]! + g.crossover.taper;
    const hi = r === xs.length ? m.spec.end : xs[r]! - g.crossover.taper;
    if (hi - lo < g.shoal.minReach) continue;
    const len = g.shoal.cols[0] + Math.floor(cellNoise(seed, r, 1, SALT.plan) * (g.shoal.cols[1] - g.shoal.cols[0] + 1));
    const pad = len / 2 + g.shoal.tail;
    const bends = course(seed, r, hi, rc);
    const center = (k: number) => (bends[k]!.far + bends[k]!.near) / 2;
    let at = Math.round((lo + hi) / 2);
    let turn = 0;
    for (let k = 1; k + 1 < bends.length; k++) {
      const mid = Math.round((bends[k]!.col + bends[k + 1]!.col) / 2);
      const d2 = center(k - 1) - 2 * center(k) + center(k + 1);
      if (mid < lo + pad || mid > hi - pad || (center(k) - center(k - 1)) * (center(k) - center(k + 1)) <= 0 || Math.abs(d2) <= Math.abs(turn)) continue;
      turn = d2;
      at = mid;
    }
    // Out toward mid-field and back, the river's inside bank is the far one; in toward the edge and back, the near one.
    const inside = turn > 0 ? 1 : turn < 0 ? -1 : cellNoise(seed, r, 2, SALT.plan) < 0.5 ? 1 : -1;
    const first = at - (len >> 1);
    shoals.push({ cols: [first, first + len], inside });
  }
  return (m.plan = { side: startSide(seed, rc), crossovers, shoals });
}

/**
 * What the river is in each row of a tile column (`WATER`; remembered): the tile along each bank
 * (one with land beside it, up, down, ahead, or behind) is its bank strip, the rest its channel;
 * a crossover's fords and a reach's shoal are fords bank to bank.
 */
export function waterwayKinds(seed: number, c: number, rows: number, rc: Resolved): Uint8Array {
  const m = memory(seed, rows, rc);
  const known = m.kinds.get(c);
  if (known) return known;
  const g = TERRAIN_GEN.waterway;
  const here = maskOf(seed, c, rows, rc);
  const behind = maskOf(seed, c - 1, rows, rc);
  const ahead = maskOf(seed, c + 1, rows, rc);
  const out = new Uint8Array(rows);
  for (let row = 0; row < rows; row++) {
    if (!here[row]) continue;
    out[row] = behind[row] && ahead[row] && here[row - 1] && here[row + 1] ? WATER.channel : WATER.bank;
  }
  const mid = c + 0.5;
  // A crossover's fords: each reach is shallow all the way across for `bar` columns at its bend
  // (and round the outside of the bend), on the rows the window between the two courses leaves.
  const [winLo, winHi] = windowRows(rows);
  for (let i = 0; i < m.spec.crossovers.length; i++) {
    const k = crossing(seed, i, rows, rc);
    const low = Math.abs(mid - k.low) <= g.crossover.bar;
    const high = Math.abs(mid - k.high) <= g.crossover.bar;
    for (let row = 0; row < rows; row++) if (out[row] && ((low && row < winLo) || (high && row > winHi))) out[row] = WATER.ford;
  }
  // A reach's shoal: shallow all the way across, then a bar thinning along the inside bank.
  for (const s of waterwayPlan(seed, rows, rc).shoals) {
    const past = c < s.cols[0] ? s.cols[0] - c : c >= s.cols[1] ? c - s.cols[1] + 1 : 0;
    if (past > g.shoal.tail) continue;
    const [a, b] = reachRows(seed, c, rows, rc);
    const near = waterwaySideAt(seed, mid, rc) < 0 ? b : a;
    const from = s.inside > 0 ? near : a + b - near;
    const reach = past === 0 ? b - a + 1 : Math.floor((b - a + 1) * (1 - past / (g.shoal.tail + 1)));
    if (reach < 2) continue;
    for (let row = a; row <= b; row++) if (Math.abs(row - from) < reach) out[row] = WATER.ford;
  }
  m.kinds.set(c, out);
  return out;
}

/** Whether a cell is within `reach` tiles of the river (along the field, across it, or cornerwise), the river's own cells included. */
export function waterwayNear(seed: number, c: number, row: number, rows: number, rc: Resolved, reach: number): boolean {
  for (let dc = -reach; dc <= reach; dc++) {
    const mask = maskOf(seed, c + dc, rows, rc);
    for (let dr = -reach; dr <= reach; dr++) if (mask[row + dr]) return true;
  }
  return false;
}

/**
 * The lane's center beside the river (SPEC §W3): `base` (its own wander) held `laneGap` rows off the
 * near bank on the land side. At a crossover it holds mid-field for `flat` columns either side of
 * the middle, where the bridge is, and eases back to its course on the new side over `ease` more.
 */
export function waterwayLane(seed: number, col: number, rows: number, rc: Resolved, base: number): number {
  const g = TERRAIN_GEN.waterway;
  const near = nearBank(seed, col, rc);
  const lo = near + g.laneGap[0];
  const hi = near + g.laneGap[1];
  const half = TERRAIN_GEN.laneWidth / 2;
  const own = clamp(waterwaySideAt(seed, col, rc) < 0 ? clamp(base, lo, hi) : clamp(base, rows - hi, rows - lo), half, rows - half);
  let d = Infinity;
  for (const x of rc.river!.spec.crossovers) d = Math.min(d, Math.abs(col - x));
  return rows / 2 + (own - rows / 2) * clamp((d - g.crossover.flat) / g.crossover.ease, 0, 1);
}

/**
 * Whether a cell is ground rock never covers on a river battle (features, cliffs, and dead-end
 * filling alike): the river, its far bank, and everything between it and the lane, so the shallows
 * are always a short turn away and a unit on the far bank can always drive along it to a ford; and
 * the whole field round a crossover, so its bridge and both its fords lead to the lane.
 */
export function waterwayKeeps(seed: number, c: number, row: number, rows: number, rc: Resolved): boolean {
  const mid = c + 0.5;
  if (rc.river!.spec.crossovers.some((x) => Math.abs(mid - x) <= TERRAIN_GEN.waterway.crossover.taper)) return true;
  const lane = laneAt(seed, mid, rows, rc);
  return waterwaySideAt(seed, mid, rc) < 0 ? row + 0.5 < lane : row + 0.5 > lane;
}

/**
 * The rows of land on the hull's side of the river at a tile column, [first, end): what a fortified
 * line there covers, so its wall ends at the bank and never stands across the channel. Null near a
 * crossover, where the river crosses the field (no line is built there).
 */
export function waterwayLand(seed: number, c: number, rows: number, rc: Resolved): [number, number] | null {
  const g = TERRAIN_GEN.waterway.crossover;
  const reach = TERRAIN_GEN.fortLine.trapsAhead + TERRAIN_GEN.fortLine.bunkerBehind;
  if (rc.river!.spec.crossovers.some((x) => Math.abs(c + 0.5 - x) <= g.taper + reach)) return null;
  const [a, b] = reachRows(seed, c, rows, rc);
  return waterwaySideAt(seed, c + 0.5, rc) < 0 ? [b + 1, rows] : [0, a];
}

/**
 * Where a town stands on a river battle (SPEC §W3: "a town on a river battle stands at a crossing,
 * with its bridge"). A town the seed rolls in either of the two chunks round a crossover stands at
 * that end of its bridge, astride the bridge's road (its main street), and is at least as deep as
 * the window of rows there, so it has houses either side of the road. Any other town keeps its
 * place along the field and moves over onto the land side, a row clear of the bank. Moves `town`.
 */
export function siteTown(seed: number, ci: number, town: { col0: number; row0: number; cols: number; rows: number }, rows: number, rc: Resolved): void {
  const g = TERRAIN_GEN.waterway.crossover;
  for (const x of rc.river!.spec.crossovers) {
    const before = Math.floor((x - CHUNK / 2) / CHUNK);
    if (ci !== before && ci !== before + 1) continue;
    const [winLo, winHi] = windowRows(rows);
    town.rows = Math.max(town.rows, winHi - winLo + 1);
    town.col0 = ci === before ? Math.floor(x) - g.flat - town.cols : Math.ceil(x) + g.flat;
    town.row0 = clamp(Math.round(rows / 2 - town.rows / 2), 0, rows - town.rows);
    return;
  }
  let lo = 0;
  let hi = rows;
  for (let c = town.col0; c < town.col0 + town.cols; c++) {
    const [a, b] = reachRows(seed, c, rows, rc);
    if (waterwaySideAt(seed, c + 0.5, rc) < 0) lo = Math.max(lo, b + 2);
    else hi = Math.min(hi, a - 1);
  }
  town.row0 = clamp(town.row0, lo, Math.max(lo, hi - town.rows));
}

/**
 * Which side of the lane a block may stand on over columns [c0, c1] on a river battle (-1 the low
 * rows, 1 the high): the side away from the river, so a works or a tank farm never stands in the
 * water or on the strip between the lane and the bank. Null near a crossover, where the two change sides.
 */
export function waterwayYard(seed: number, c0: number, c1: number, rc: Resolved): 1 | -1 | null {
  const g = TERRAIN_GEN.waterway.crossover;
  const clear = g.flat + g.ease;
  if (rc.river!.spec.crossovers.some((x) => c0 - clear <= x && x <= c1 + clear)) return null;
  return -waterwaySideAt(seed, c0 + 0.5, rc) as 1 | -1;
}
