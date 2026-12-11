// One try at the island (SPEC 5.2), its processes in order, each working on what the ones before it left. Every
// roll is on the island stream; per-cell choices go through `hash2` on a word rolled for the try, so a cell's
// result never depends on the order cells are visited.
//
// The pile is built as cells with a surface heightfield beside them (`top`, each column's first solid row). The
// island settles `settle` rows at step 6: everything before is laid down that much higher than it ends, against
// `sea`, the row the sea line will reach on it. Open cells are air until the end, when every open cell at or under
// the sea line becomes sea.
//
// The try rolls its aims first (its width at the sea line, each side's reach, the summit's height, the crater's
// width), and the processes are sized by them: flows run about as far as the side's reach and build toward a
// shield, and the ash falls build a cone of a set shape round the crater, each a share of what is left. The check
// (index.ts) throws out the tries that miss SPEC 5.1's sizes.
//
// The lava tube comes out of step 2: the first long gentle flow from the first third of the eruptions on, over a
// level stretch away from the cone, inflates into a flat-topped sheet and drains along its core. (A flat floor is
// what the base needs, and an inflated sheet flow is the kind that has one.)

import { chance, hash2, nextInt, nextRange, nextU32, type RngState } from '@html-games/core';
import { CELL } from '../../content/cells.ts';
import { ISLAND, type Range } from '../../content/island.ts';
import type { CellRect } from './site.ts';

const W = ISLAND.w;
const H = ISLAND.h;
const SEA = ISLAND.seaRow;

/** What a try leaves: the cells, and what the site and the picture need, in final rows. */
export interface Built {
  cells: number[];
  vent: number;
  wind: -1 | 1;
  magma: { cx: number; cy: number; rx: number; ry: number };
  tube: CellRect | null;
  /** The sea caves, at most one a side. */
  caves: CellRect[];
  fumaroles: { x: number; y: number }[];
}

interface Gen {
  r: RngState;
  word: number;
  cells: number[];
  top: number[];
  /** The row the sea line will reach on the island once it has settled. */
  sea: number;
  settle: number;
  /** How far the island means to reach from the vent at the sea line, west and east. */
  reachW: number;
  reachE: number;
  /** The row the crater's rim aims for (before settling). */
  peak: number;
  /** The shield the flows build, under the cone: its height over the sea line at `centre`. */
  shield: number;
  /** The summit vent, over the magma body's centre: the ash falls' vent, and the island's. */
  centre: number;
  /** The row the flows build up to on each column (`shieldOf`). */
  shieldAt: number[];
  /** The crater's width, and how far the cone reaches from the vent on each side (`coneOf`): the falls lie flat
   * over the crater and its rims, and their flanks reach to where they meet the shield. */
  craterW: number;
  coneW: number;
  coneE: number;
  /** The flows' vent, wandering about the summit's; the summit's again at the end. */
  vent: number;
  wind: -1 | 1;
  magma: { cx: number; cy: number; rx: number; ry: number };
  eruptions: number;
  /** Each eruption's run, in hundredths of a side's reach: 0 for an ash fall. */
  runs: number[];
  tube: CellRect | null;
  caves: CellRect[];
  fumaroles: { x: number; y: number }[];
  /** The crater's columns, from and to. */
  crater: [number, number];
  /** The magma body's domes, the columns of their crowns: the dikes leave from them. */
  cupolas: number[];
  /** The sides (-1, 1) a gully empties on. */
  gullyShores: number[];
}

// Salts for `hash2`, one per use.
const SALT = { pillow: 1, flowBase: 2, flowTop: 3, soil: 4, sand: 5, crest: 6, talus: 7, melt: 8 } as const;

const roll = (g: Gen, range: Range): number => nextRange(g.r, range[0], range[1]);
const clampX = (x: number): number => (x < 0 ? 0 : x >= W ? W - 1 : x);
const at = (g: Gen, x: number, y: number): number => g.cells[y * W + x]!;
function put(g: Gen, x: number, y: number, k: number): void {
  if (x >= 0 && x < W && y >= 0 && y < H) g.cells[y * W + x] = k;
}
const soft = (k: number): boolean => k === CELL.ash || k === CELL.scoria || k === CELL.soil || k === CELL.clinker || k === CELL.sand;
const reachOf = (g: Gen, side: number): number => (side < 0 ? g.reachW : g.reachE);

function refreshTop(g: Gen): void {
  for (let x = 0; x < W; x++) {
    let y = 0;
    while (y < H && g.cells[y * W + x] === CELL.air) y++;
    g.top[x] = y;
  }
}

/** The outermost column on a side (-1 west, 1 east) whose ground stands above `line`, or null. */
function shoreOf(g: Gen, side: number, line: number): number | null {
  for (let i = 0; i < W; i++) {
    const x = side < 0 ? i : W - 1 - i;
    if (g.top[x]! < line) return x;
  }
  return null;
}

/** The share of ash falls at eruption i, out of 60. */
function ashShare(g: Gen, i: number): number {
  return ISLAND.ashFirst + Math.floor(((ISLAND.ashLast - ISLAND.ashFirst) * i) / (g.eruptions - 1));
}

// The aims: the vent's column (over the magma body's centre), the width at the sea line split between the two
// sides, the summit, the shield, and the crater and the cone round it.
function aims(g: Gen): void {
  g.vent = roll(g, ISLAND.magmaX);
  const width = roll(g, ISLAND.aimWidth);
  const west = Math.floor((width * roll(g, ISLAND.aimSplit)) / 100);
  g.reachW = Math.min(west, g.vent - ISLAND.deepEdge);
  g.reachE = Math.min(width - 1 - west, W - 1 - ISLAND.deepEdge - g.vent);
  g.peak = g.sea - roll(g, ISLAND.summit);
  g.shield = roll(g, ISLAND.shield);
  g.centre = g.vent;
  g.craterW = roll(g, ISLAND.craterWidth);
  shieldOf(g);
  // The cone's foot on each side: where its flank meets the shield.
  for (const side of [-1, 1] as const) {
    let d = flatOf(g);
    while (d < W && g.peak + Math.floor(((d - flatOf(g)) * ISLAND.coneSlope) / 100) < g.shieldAt[clampX(g.centre + side * d)]!) d++;
    if (side < 0) g.coneW = d;
    else g.coneE = d;
  }
}

/** How far the cone reaches from the vent on the side of column x. */
const coneOf = (g: Gen, x: number): number => (x < g.centre ? g.coneW : g.coneE);

/** How far from its vent an ash fall lies flat: over the crater-to-be and two columns of rim each side. */
const flatOf = (g: Gen): number => (g.craterW >> 1) + 2;

/**
 * The row the flows build up to on each column: the shield, falling from its height at the centre to a row over
 * the sea line at the side's reach, steeper above than at the shore; then a shelf under the shallow sea, and down
 * the submarine slope, unevenly, as talus does.
 */
function shieldOf(g: Gen): void {
  for (const side of [-1, 1] as const) {
    const reach = reachOf(g, side) + ISLAND.overbuild;
    let row = g.sea;
    for (let d = side < 0 ? 0 : 1; ; d++) {
      const x = g.centre + side * d;
      if (x < 0 || x >= W) break;
      const out = d - reach;
      if (out <= 0) row = g.sea - 1 - Math.floor((g.shield * (reach - d) * (2 * reach - d)) / (2 * reach * reach));
      else if (out <= ISLAND.shelf) row = g.sea + (out >> 1);
      else row += ISLAND.talus[0] + (hash2(g.word, x, 0, SALT.talus) % (ISLAND.talus[1] - ISLAND.talus[0] + 1));
      g.shieldAt[x] = row;
    }
  }
}

// Step 1: the old seafloor, a rise of pillow basalt flat on top and falling away to the edges, and the magma body.
function seafloor(g: Gen): void {
  const fc = roll(g, ISLAND.floorCentre) - g.settle;
  const fe = roll(g, ISLAND.floorEdge);
  const cx = g.vent;
  const rx = roll(g, ISLAND.magmaRx);
  const ry = roll(g, ISLAND.magmaRy);
  const topFinal = Math.min(SEA + roll(g, ISLAND.magmaTop), H - 1 - ISLAND.magmaFloor - 2 * ry);
  g.magma = { cx, cy: topFinal + ry - g.settle, rx, ry };
  for (let x = 0; x < W; x++) {
    const dx = x - cx;
    const reach = reachOf(g, dx) + ISLAND.floorBeyond;
    const q = dx * dx;
    const r2 = reach * reach;
    // Pillows heap in mounds a few columns across.
    const mound = (hash2(g.word, x >> 2, 0, SALT.pillow) % 3) - 1;
    const f = Math.min(fe, fc + Math.floor(((fe - fc) * q * q) / (r2 * r2))) + mound;
    for (let y = f; y < H; y++) put(g, x, y, CELL.pillowBasalt);
  }
  intrude(g);
  refreshTop(g);
}

/** The first row of magma in a column of the magma body's box, or the row under the box. */
function roofAt(g: Gen, x: number): number {
  const m = g.magma;
  for (let y = m.cy - m.ry; y <= m.cy + m.ry; y++) if (at(g, x, y) === CELL.magma) return y;
  return m.cy + m.ry + 1;
}

/**
 * Melt a lens: its thickest column and its middle row there, how far it reaches west and east of that column, and
 * its half-thickness there, thinning to a row at its tips. Its roof and floor are ragged by a row here and there,
 * never past `ceiling`.
 */
function sill(g: Gen, xs: number, ys: number, west: number, east: number, hs: number, ceiling: number): void {
  for (let dx = -west; dx <= east; dx++) {
    const ws = dx < 0 ? west : east;
    const half = Math.floor((hs * (ws * ws - dx * dx)) / (ws * ws));
    const h = hash2(g.word, xs + dx, ys, SALT.melt);
    const from = Math.max(ceiling, ys - half - (h % 3 === 0 ? 1 : 0));
    const to = Math.max(ys, ys + half - ((h >> 4) % 3 === 0 ? 1 : 0));
    for (let y = from; y <= to; y++) put(g, xs + dx, y, CELL.magma);
  }
}

/**
 * The magma body, filling its box: magma came up a feeder from below the section and spread sideways along the
 * old seafloor's layering as lens-shaped sills, stacked and merging. The lowest is the thickest and the body's full
 * width, its floor sagging under its middle; domes (cupolas) rise into the roof where the melt worked upward, the
 * highest over the vent; and blocks of the roof have foundered into the melt. The vent's dike and the others leave
 * from the domes.
 */
function intrude(g: Gen): void {
  const { cx, cy, rx, ry } = g.magma;
  const top = cy - ry;
  const bottom = cy + ry;
  // The lowest sill, thickest over the feeder, off the box's middle: its floor the box's bottom there, its tips a
  // row thick at the box's sides.
  const xm = cx + nextRange(g.r, -(rx >> 2), rx >> 2);
  const hm = ry - roll(g, ISLAND.sillThinner);
  sill(g, xm, bottom - hm, xm - (cx - rx), cx + rx - xm, hm, top);
  // The feeder, wandering a little on its way up to the floor.
  const fw = roll(g, ISLAND.feeder);
  let fx = xm - (fw >> 1);
  for (let y = H - 1; y >= bottom - 1; y--) {
    if (y % 3 === 0) fx = Math.max(xm - 3, Math.min(xm + 3 - fw, fx + nextRange(g.r, -1, 1)));
    for (let x = fx; x < fx + fw; x++) put(g, x, y, CELL.magma);
  }
  // Thinner sills above it, under the box's top row, apart from it or merging into its back.
  const n = roll(g, ISLAND.sills);
  for (let k = 0; k < n; k++) {
    const ws = Math.floor((rx * roll(g, ISLAND.sillWidth)) / 100);
    const hs = roll(g, ISLAND.sillHalf);
    const xs = cx + nextRange(g.r, ws - rx, rx - ws);
    sill(g, xs, nextRange(g.r, top + 1 + hs, Math.max(top + 1 + hs, bottom - 2 * hm + hs)), ws, ws, hs, top + 1);
  }
  // The domes: the first over the vent, up to the box's top; the rest off to either side, lower.
  const count = roll(g, ISLAND.cupolas);
  g.cupolas = [];
  for (let k = 0; k < count; k++) {
    const xc = k === 0 ? cx : cx + (nextInt(g.r, 2) === 0 ? -1 : 1) * nextRange(g.r, 6, rx - 5);
    const base = roofAt(g, xc);
    const peak = k === 0 ? top : Math.max(top + 1, base - roll(g, ISLAND.cupolaRise));
    const hw = roll(g, ISLAND.cupolaWidth);
    for (let dx = -hw; dx <= hw; dx++) {
      const x = xc + dx;
      const dome = peak + Math.floor(((base - peak) * dx * dx) / (hw * hw));
      for (let y = dome; y < roofAt(g, x); y++) put(g, x, y, CELL.magma);
    }
    g.cupolas.push(xc);
  }
  // Blocks of roof rock foundered into the melt, away from the vent: only where melt closes round them.
  const blocks = roll(g, ISLAND.blocks);
  for (let k = 0; k < blocks; k++) {
    const bw = nextRange(g.r, 2, 4);
    const bh = nextRange(g.r, 1, 2);
    const bx = cx + (nextInt(g.r, 2) === 0 ? -1 : 1) * nextRange(g.r, 5, rx - bw - 2) - (bw >> 1);
    const by = roofAt(g, bx) + nextRange(g.r, 1, 2);
    let closed = true;
    for (let x = bx - 1; x <= bx + bw; x++) for (let y = by - 1; y <= by + bh; y++) if (at(g, x, y) !== CELL.magma) closed = false;
    if (closed) for (let x = bx; x < bx + bw; x++) for (let y = by; y < by + bh; y++) put(g, x, y, CELL.pillowBasalt);
  }
}

/**
 * Lay `t` rows of a flow on column x: dense basalt, with rubbly clinker on its top and mostly on its base. A
 * flow one row thick is all one or the other.
 */
function layFlow(g: Gen, x: number, t: number, flow: number): void {
  const base = g.top[x]!;
  const newTop = base - t;
  const h1 = hash2(g.word, x, flow, SALT.flowBase);
  const h2 = hash2(g.word, x, flow, SALT.flowTop);
  for (let y = newTop; y < base; y++) {
    const fromTop = y - newTop;
    const fromBase = base - 1 - y;
    let k: number = CELL.basalt;
    if (t === 1) k = h1 % 2 === 0 ? CELL.clinker : CELL.basalt;
    else if (fromTop === 0 || (fromTop === 1 && t >= 5 && h2 % 4 === 0)) k = CELL.clinker;
    else if (fromBase === 0 && t >= 3 && h1 % 3 !== 0) k = CELL.clinker;
    put(g, x, y, k);
  }
  g.top[x] = newTop;
}

/** Fill the hollows along a lobe level, as lava ponds: each column up to the lower of the highest ground on each side. */
function pond(g: Gen, xs: number[]): void {
  const n = xs.length;
  const left: number[] = [];
  const right: number[] = new Array<number>(n).fill(0);
  let best = H;
  for (let j = 0; j < n; j++) {
    best = Math.min(best, g.top[xs[j]!]!);
    left.push(best);
  }
  best = H;
  for (let j = n - 1; j >= 0; j--) {
    best = Math.min(best, g.top[xs[j]!]!);
    right[j] = best;
  }
  for (let j = 0; j < n; j++) {
    const x = xs[j]!;
    const level = Math.max(left[j]!, right[j]!);
    if (level >= g.top[x]!) continue;
    for (let y = level; y < g.top[x]!; y++) put(g, x, y, y === level ? CELL.clinker : CELL.basalt);
    g.top[x] = level;
  }
}

/**
 * Where on a lobe's run the tube's sheet can lie: `span` columns in a row of the run, all at least
 * `tubeFromVent` from the vent, the ground falling at most `tubeDrop` rows and at most one in three, its highest
 * point at least 2 rows above the sea line (so the tube's floor is 4 above it) and its lowest not under the sea.
 * Of those, the one whose seaward end lies nearest `sheetShore` columns inside the side's reach, so the sheet
 * makes the coast there, as an index into the run, or -1.
 */
function sheetStretch(g: Gen, xs: number[], ground: number[], span: number, reach: number): number {
  let found = -1;
  let best = W;
  for (let j = 0; j + span <= xs.length; j++) {
    let lo = H;
    let hi = 0;
    let ok = true;
    for (let i = j; i < j + span && ok; i++) {
      if (Math.abs(xs[i]! - g.centre) < ISLAND.tubeFromVent) ok = false;
      lo = Math.min(lo, ground[i]!);
      hi = Math.max(hi, ground[i]!);
    }
    const miss = Math.abs(Math.abs(xs[j + span - 1]! - g.centre) - (reach - ISLAND.sheetShore));
    if (ok && hi - lo <= ISLAND.tubeDrop && (hi - lo) * 3 <= span && lo <= g.sea - 2 && hi <= g.sea && miss < best) {
      found = j;
      best = miss;
    }
  }
  return found;
}

/** One lobe of a flow, down one side from `start`. */
function lobe(g: Gen, i: number, side: -1 | 1, start: number, late: boolean): void {
  // Walk the run first: how thick the lava lies on each column of the surface as it stands. It lays its share of
  // what is left to build to the shield there, shared with the later flows that run this far before they taper
  // (none where the ground already stands at the shield: there it runs over in a channel), and tapers over the
  // last fifth of its run as it gives out.
  const reach = reachOf(g, side);
  const run = Math.floor((reach * g.runs[i]!) / 100);
  const xs: number[] = [];
  const ground: number[] = [];
  const ts: number[] = [];
  for (let j = 0; j < run; j++) {
    const x = start + side * j;
    if (x < 1 || x > W - 2) break;
    const here = g.top[x]!;
    const gap = here - g.shieldAt[x]!;
    const d = Math.abs(x - g.centre) * 100;
    let later = 0;
    for (let k = i + 1; k < g.eruptions; k++) if (g.runs[k]! * reach * 4 >= d * 5) later++;
    let t = gap <= 0 ? 0 : Math.min(ISLAND.flowMost, Math.ceil((gap * 2) / (2 + later)));
    const left = run - j;
    if (left * 5 < run) t = Math.floor((t * left * 5) / run);
    t = Math.max(0, Math.min(t, here - 2));
    xs.push(x);
    ground.push(here);
    ts.push(t);
  }
  // The long gentle flow: inflated into a flat-topped sheet over a level stretch, the tube draining along its core.
  let made = false;
  if (late && g.tube === null) {
    const len = roll(g, ISLAND.tubeLength);
    const h = roll(g, ISLAND.tubeHeight);
    // The tube, then the sheet on past it to the coast: room for the waves to cut a cave beside the tube.
    const span = len + ISLAND.sheetSea;
    const j = sheetStretch(g, xs, ground, span, reach);
    if (j >= 0) {
      let lo = H;
      for (let k = j; k < j + span; k++) lo = Math.min(lo, ground[k]!);
      const sheetTop = lo - (h + 5);
      for (let k = 0; k < xs.length; k++) {
        // Past the sheet its edges fall away: gently up the slope, steeply at the coast.
        const off = k < j ? j - k : k >= j + span ? ISLAND.sheetEdge * (k - (j + span - 1)) : 0;
        ts[k] = Math.max(ts[k]!, ground[k]! - (sheetTop + off));
      }
      const a = xs[j]!;
      const b = xs[j + len - 1]!;
      g.tube = { x: Math.min(a, b), y: sheetTop + 3, w: len, h };
      made = true;
    }
  }
  const flow = i * 2 + (side > 0 ? 1 : 0);
  for (let k = 0; k < xs.length; k++) if (ts[k]! > 0) layFlow(g, xs[k]!, ts[k]!, flow);
  pond(g, xs);
  if (made && g.tube) {
    // Crusted over and drained: the tube's core is open. Later deposits lie only on the surface, and dikes pass
    // only through rock, so it stays open.
    const t = g.tube;
    for (let y = t.y; y < t.y + t.h; y++) for (let x = t.x; x < t.x + t.w; x++) put(g, x, y, CELL.air);
  }
}

/** A flow: lava down both sides of the vent, as far as its run (a share of each side's reach). */
function flow(g: Gen, i: number): void {
  const late = i * 3 >= g.eruptions;
  lobe(g, i, -1, g.vent, late);
  lobe(g, i, 1, g.vent + 1, late);
}

/** Lay up to `t` rows of a kind on column x (never closer than 2 rows to the grid's top). */
function lay(g: Gen, x: number, t: number, k: number): void {
  const base = g.top[x]!;
  const n = Math.max(0, Math.min(t, base - 2));
  for (let y = base - n; y < base; y++) put(g, x, y, k);
  g.top[x] = base - n;
}

/**
 * An ash fall from the summit vent (`centre`), in a few pulses: each pulse coarse scoria round the vent under a
 * parting of ash, and after the last fine ash on everything, thickest at the vent and downwind. Each pulse builds a
 * cone of the final cone's shape (flat over the crater-to-be, its flank falling `coneSlope` rows in a hundred
 * columns), lower by what is left to build at the summit after it: so the pulses are bands draped parallel to the
 * flank, the earliest nested deepest.
 */
function ashFall(g: Gen, i: number): void {
  const t0 = roll(g, ISLAND.ashThick);
  const up = roll(g, ISLAND.ashUpwind);
  const down = roll(g, ISLAND.ashDownwind);
  let falls = 0;
  for (let k = i; k < g.eruptions; k++) if (g.runs[k] === 0) falls++;
  const flat = flatOf(g);
  const before = Math.max(0, g.top[g.centre]! - g.peak);
  const after = Math.floor((before * (falls - 1)) / falls);
  const pulses = Math.max(1, Math.min(ISLAND.pulsesMost, Math.ceil((before - after) / ISLAND.pulseRows)));
  for (let p = 1; p <= pulses; p++) {
    const left = after + Math.floor(((before - after) * (pulses - p)) / pulses);
    for (let x = 0; x < W; x++) {
      const d = Math.abs(x - g.centre);
      const downwind = d === 0 || (x - g.centre > 0) === g.wind > 0;
      const reach = downwind ? down : up;
      const cone = coneOf(g, x);
      const ash = p < pulses ? (d < cone ? 1 : 0) : d < reach ? Math.floor((2 * t0 * (reach - d) + reach) / (2 * reach)) : 0;
      // Up to this pulse's cone; at its foot no steeper than two rows a column over lower ground.
      const gap = g.top[x]! - (g.peak + left + Math.floor((Math.max(0, d - flat) * ISLAND.coneSlope) / 100));
      lay(g, x, d < cone ? Math.min(2 * (cone - d), gap - ash) : 0, CELL.scoria);
      lay(g, x, ash, CELL.ash);
    }
  }
}

/**
 * Step 2: 8 to 14 eruptions, flows from a wandering vent and ash falls from the summit's, flows early and ash
 * falls more often later (the share of ash rising from a fifth to two thirds). Which are which is rolled first,
 * and how far each flow runs: the early flows, hot and fluid, run long and build the shore; the later ones,
 * cooler and thicker, stop short and build the slope.
 */
function eruptions(g: Gen): void {
  g.eruptions = roll(g, ISLAND.eruptions);
  g.wind = nextInt(g.r, 2) === 0 ? -1 : 1;
  const ash: boolean[] = [];
  for (let i = 0; i < g.eruptions; i++) ash.push(chance(g.r, ashShare(g, i), 60));
  const flows = ash.filter((a) => !a).length;
  let k = 0;
  for (let i = 0; i < g.eruptions; i++) {
    if (ash[i]) {
      g.runs.push(0);
      continue;
    }
    const [short, long] = ISLAND.flowRun;
    g.runs.push(long - Math.floor(((long - short) * k) / Math.max(1, flows - 1)) + nextRange(g.r, -ISLAND.flowRunJitter, ISLAND.flowRunJitter));
    k++;
  }
  const m = g.magma;
  const hold = m.rx >> 1;
  for (let i = 0; i < g.eruptions; i++) {
    if (i > 0) g.vent = Math.max(m.cx - hold, Math.min(m.cx + hold, g.vent + nextRange(g.r, -ISLAND.wander, ISLAND.wander)));
    if (ash[i]) ashFall(g, i);
    else flow(g, i);
  }
  // The flank vents fall quiet: the summit's is the island's vent.
  g.vent = g.centre;
}

/** The first row of magma in a column, or the body's top. */
function magmaTopAt(g: Gen, x: number): number {
  for (let y = 0; y < H; y++) if (at(g, x, y) === CELL.magma) return y;
  return g.magma.cy - g.magma.ry;
}

// Step 3: dikes, from the magma body's domes up through the pile, each leaning a little. The first is the vent's
// own feeder, straight up to the surface (the crater will cut it to its floor); the rest stop short.
function dikes(g: Gen): void {
  const n = roll(g, ISLAND.dikes);
  for (let k = 0; k < n; k++) {
    const x0 = k === 0 ? g.vent : g.cupolas[nextInt(g.r, g.cupolas.length)]! + nextRange(g.r, -1, 1);
    const w = nextInt(g.r, 4) === 0 ? 2 : 1;
    const stop = k === 0 ? 0 : roll(g, ISLAND.dikeShort);
    const lean = k === 0 ? 0 : nextRange(g.r, -1, 1);
    const every = roll(g, ISLAND.dikeLean);
    const from = magmaTopAt(g, x0);
    for (let y = from - 1; y >= 0; y--) {
      const x1 = x0 + Math.floor(((from - y) * lean) / every);
      if (y < g.top[clampX(x1)]! + stop) break;
      for (let x = x1; x < x1 + w; x++) if (x >= 0 && x < W && at(g, x, y) !== CELL.air && at(g, x, y) !== CELL.magma) put(g, x, y, CELL.dike);
    }
  }
}

// Step 4: the crater. The last eruption blows out the cone's flat top round the vent: a bowl 10 to 20 across,
// sunk under the lower of its two rims; where a dike reaches the floor, a fumarole.
function crater(g: Gen): void {
  // As deep as it is wide, in proportion, so a wide crater still reads as a bowl.
  const [narrow, wide] = ISLAND.craterWidth;
  const [shallow, deep] = ISLAND.craterDepth;
  const depth = shallow + Math.ceil(((g.craterW - narrow) * (deep - shallow)) / (wide - narrow));
  const a = g.vent - (g.craterW >> 1);
  const b = a + g.craterW - 1;
  const line = Math.max(g.top[a - 1]!, g.top[b + 1]!);
  // u runs in half columns from the bowl's middle; it reaches `half` a column past each edge.
  const half = b - a + 2;
  for (let x = a; x <= b; x++) {
    const u = 2 * x - a - b;
    const bowl = line + Math.floor((depth * (half * half - u * u)) / (half * half));
    for (let y = g.top[x]!; y < bowl; y++) put(g, x, y, CELL.air);
  }
  refreshTop(g);
  g.crater = [a, b];
  for (let x = a; x <= b; x++) if (at(g, x, g.top[x]!) === CELL.dike) g.fumaroles.push({ x, y: g.top[x]! - 1 });
}

// Step 5, rain: loose ash and scoria slide to their angle of repose; rain falls on the windward side, cuts gullies
// in soft rock, and weathers the loose rock at the surface to soil there, from half way down the cone to the shore.
function rain(g: Gen): void {
  for (let pass = 0; pass < ISLAND.reposePasses; pass++) {
    let moved = false;
    for (let x = 1; x < W - 1; x++) {
      for (const n of [x - 1, x + 1]) {
        const hi = g.top[x]!;
        // Never into the crater: what slides there is blown out again.
        if (g.top[n]! - hi <= ISLAND.repose || !soft(at(g, x, hi)) || hi >= g.sea || (n >= g.crater[0] && n <= g.crater[1])) continue;
        put(g, n, g.top[n]! - 1, at(g, x, hi));
        put(g, x, hi, CELL.air);
        g.top[x] = hi + 1;
        g.top[n]!--;
        moved = true;
      }
    }
    if (!moved) break;
  }
  const windward = -g.wind;
  const shoreW = shoreOf(g, windward, g.sea);
  const n = roll(g, ISLAND.gullies);
  for (let k = 0; k < n; k++) {
    const hw = 1 + nextInt(g.r, 3);
    const depth = roll(g, ISLAND.gullyDepth);
    if (shoreW === null) continue;
    const near = flatOf(g) + 4;
    const far = Math.abs(shoreW - g.vent) - 2;
    if (far <= near) continue;
    const gx = g.vent + windward * nextRange(g.r, near, far);
    for (let x = gx - hw; x <= gx + hw; x++) {
      const want = Math.ceil((depth * (hw + 1 - Math.abs(x - gx))) / (hw + 1));
      let cut = 0;
      while (cut < want && soft(at(g, x, g.top[x]!))) {
        put(g, x, g.top[x]!, CELL.air);
        g.top[x]!++;
        cut++;
      }
    }
    if (Math.abs(shoreW - gx) <= ISLAND.gullyMouth && !g.gullyShores.includes(windward)) g.gullyShores.push(windward);
  }
  const [thin, thick] = ISLAND.soilWindward;
  for (let x = 0; x < W; x++) {
    if (g.top[x]! >= g.sea - 1 || (x - g.vent) * windward < (flatOf(g) + coneOf(g, x)) >> 1) continue;
    const deep = thin + (hash2(g.word, x, 0, SALT.soil) % (thick - thin + 1));
    for (let y = g.top[x]!; y < g.top[x]! + deep && soft(at(g, x, y)) && at(g, x, y) !== CELL.sand; y++) put(g, x, y, CELL.soil);
  }
}

// Step 6, first half: the island settles against the sea. Everything moves down; the old shore drowns.
function settle(g: Gen): void {
  const k = g.settle;
  for (let y = H - 1; y >= 0; y--) for (let x = 0; x < W; x++) g.cells[y * W + x] = y >= k ? g.cells[(y - k) * W + x]! : CELL.air;
  if (g.tube) g.tube.y += k;
  for (const f of g.fumaroles) f.y += k;
  g.magma.cy += k;
  refreshTop(g);
}

// Step 5, waves, at the sea line as it stands after the island settled (an older notch sank with the island):
// they cut the shore back to a platform under the water, a cliff where the shore stands high, a notch at its foot,
// and a sea cave where the notch runs into soft rock.
function waves(g: Gen): void {
  for (const side of [-1, 1] as const) {
    const shore = shoreOf(g, side, SEA);
    if (shore === null) continue;
    const high = g.top[clampX(shore - side * 4)]! <= SEA - ISLAND.cliff;
    const cut = roll(g, high ? ISLAND.cutHigh : ISLAND.cutLow);
    const face = shore - side * cut;
    for (let x = face + side; x >= 0 && x < W; x += side) for (let y = g.top[x]!; y <= SEA + 1; y++) put(g, x, y, CELL.air);
    refreshTop(g);
    // The notch at the cliff's foot, in soft rock.
    for (let y = SEA - 1; y <= SEA; y++) if (soft(at(g, face, y))) put(g, face, y, CELL.air);
    // The cave: as deep as the soft rock lets the waves into it, and roofed by at least 2 rows.
    const ch = roll(g, ISLAND.caveHeight);
    const most = roll(g, ISLAND.caveDepth);
    let depth = 0;
    while (depth < most) {
      const x = face - side * depth;
      if (g.top[x]! > SEA - ch - 2) break;
      // Not under the tube or the 10 columns either side of it: the inflated sheet is too hard for the waves.
      if (g.tube && x >= g.tube.x - 10 && x < g.tube.x + g.tube.w + 10) break;
      if (depth >= ISLAND.caveDepth[0] && !soft(at(g, x, SEA - 1))) break;
      depth++;
    }
    if (depth < ISLAND.caveDepth[0]) continue;
    const x0 = side > 0 ? face - depth + 1 : face;
    for (let y = SEA - ch; y <= SEA; y++) for (let x = x0; x < x0 + depth; x++) put(g, x, y, CELL.air);
    g.caves.push({ x: x0, y: SEA - ch, w: depth, h: ch });
  }
  refreshTop(g);
}

// Step 6, second half: at the sea line as it is now, a beach where the shore is gentle; off it a sand lagoon and
// a fringing reef of coral grown up from the shelf, where the water is shallow and no gully empties.
function reef(g: Gen): void {
  for (const side of [-1, 1] as const) {
    const shore = shoreOf(g, side, SEA);
    if (shore === null) continue;
    for (let i = 0; i < 8; i++) {
      const x = shore - side * i;
      if (x < 0 || x >= W || g.top[x]! < SEA - 4) break;
      if (Math.abs(g.top[x]! - g.top[clampX(x - side)]!) > 2) continue;
      const deep = 1 + (hash2(g.word, x, 0, SALT.sand) % 2);
      for (let y = g.top[x]!; y < g.top[x]! + deep; y++) put(g, x, y, CELL.sand);
    }
    const lagoon = roll(g, ISLAND.lagoon);
    const width = roll(g, ISLAND.reefWidth);
    const gully = g.gullyShores.includes(side);
    for (let i = 1; i <= lagoon + width; i++) {
      const x = shore + side * i;
      if (x < 0 || x >= W) break;
      const floor = g.top[x]!;
      const depth = floor - SEA;
      if (depth > ISLAND.reefDepth) break;
      if (i <= lagoon || gully) {
        if (depth >= 3) put(g, x, floor - 1, CELL.sand);
        put(g, x, floor, CELL.sand);
      } else {
        const crest = SEA + 1 + (hash2(g.word, x, 0, SALT.crest) % 2);
        for (let y = Math.min(crest, floor); y <= floor; y++) put(g, x, y, CELL.coral);
      }
    }
  }
  refreshTop(g);
}

/** One try, from a word of the island stream for its per-cell hash. */
export function buildIsland(r: RngState): Built {
  const g: Gen = {
    r,
    word: nextU32(r),
    cells: new Array<number>(W * H).fill(CELL.air),
    top: new Array<number>(W).fill(H),
    sea: SEA,
    settle: 0,
    reachW: 0,
    reachE: 0,
    peak: 0,
    shield: 0,
    centre: 0,
    shieldAt: new Array<number>(W).fill(H),
    craterW: 0,
    coneW: 0,
    coneE: 0,
    vent: 0,
    wind: 1,
    magma: { cx: 0, cy: 0, rx: 0, ry: 0 },
    eruptions: 0,
    runs: [],
    tube: null,
    caves: [],
    fumaroles: [],
    crater: [0, 0],
    cupolas: [],
    gullyShores: [],
  };
  g.settle = roll(g, ISLAND.settle);
  g.sea = SEA - g.settle;
  aims(g);
  seafloor(g);
  eruptions(g);
  dikes(g);
  crater(g);
  rain(g);
  settle(g);
  waves(g);
  reef(g);
  // The sea: every open cell at or under the sea line.
  for (let y = SEA; y < H; y++) for (let x = 0; x < W; x++) if (at(g, x, y) === CELL.air) put(g, x, y, CELL.sea);
  return { cells: g.cells, vent: g.vent, wind: g.wind, magma: g.magma, tube: g.tube, caves: g.caves, fumaroles: g.fumaroles };
}
