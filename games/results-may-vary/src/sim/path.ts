// The way to a place (SPEC 7.2, 18.4): Deadhead's sim/path.ts made side-on. Dijkstra over cells, from where a
// body's feet are to where they are to be: along a floor to the next cell, up or down a ledge of up to its height
// less one to the next column (a step, SPEC 8.3, at a walk's cost), and up or down a ladder for a species that
// climbs. No drops and no jumps, and never through a door jammed shut (sim/world.ts `doorStuckAt`). Integer costs
// in walking time: a cell walked costs the ladder's rate, a cell climbed the body's walking rate, so the ratio is
// the times'. An upright body (`crawls`) more than a cell tall goes where a gap one cell lower than it leaves room,
// a cell crawled costing four walked (SPEC 8.3). Ties go to the lower cell index, so the same question always gets
// the same path.

import { CELL } from '../content/cells.ts';
import { PACE } from '../content/harm.ts';
import type { GameState } from './state.ts';
import { LADDER_RATE, walkRate } from './walk.ts';
import { cellIndex, doorStuckAt, inGrid, isSolid, kindAt, ladderAt, standable } from './world.ts';

/** Who is walking: their height in cells, whether they climb ladders, their speed, and whether they crawl (upright). */
export interface Mover {
  h: number;
  climbs: boolean;
  speed: number;
  crawls?: boolean;
}

/** The rows the mover needs: its height, or one less if it crawls and is more than a cell tall. */
function need(m: Mover): number {
  return m.crawls && m.h > 1 ? m.h - 1 : m.h;
}

/**
 * May the mover stand with its feet in (x, y): room for the rows it needs, none of it a stuck door's, on a floor, or
 * on a ladder if it climbs.
 */
function canStand(s: GameState, x: number, y: number, m: Mover): boolean {
  if (!inGrid(s.world, x, y)) return false;
  const h = need(m);
  for (let i = 0; i < h; i++) if (doorStuckAt(s, x, y - i)) return false;
  if (m.climbs) return standable(s, x, y, h);
  for (let i = 0; i < h; i++) if (kindAt(s.world, x, y - i) !== CELL.air) return false;
  return isSolid(s.world, x, y + 1);
}

/** Is cell (x, y) open to walk through: in the grid, air, and no stuck door's? */
function open(s: GameState, x: number, y: number): boolean {
  return inGrid(s.world, x, y) && kindAt(s.world, x, y) === CELL.air && !doorStuckAt(s, x, y);
}

/** Would the mover crawl with its feet in (x, y): its whole height not open there? */
function low(s: GameState, x: number, y: number, m: Mover): boolean {
  if (need(m) === m.h) return false;
  for (let i = 0; i < m.h; i++) if (!open(s, x, y - i)) return true;
  return false;
}

/**
 * The cell a step from (x, y) to column `nx` lands in, or null: up a ledge of `k` cells where the mover fits on top
 * with headroom over where it stands, or down one onto a floor `k` cells lower, `k` from 1 to its height less one.
 * Only from a floor: never off a ladder.
 */
function stepTo(s: GameState, x: number, y: number, nx: number, m: Mover): { x: number; y: number } | null {
  if (!isSolid(s.world, x, y + 1)) return null;
  const h = need(m);
  for (let k = 1; k < m.h; k++) {
    let room = isSolid(s.world, nx, y - k + 1) && canStand(s, nx, y - k, m);
    for (let i = 1; i <= k && room; i++) room = open(s, x, y - h + 1 - i);
    if (room) return { x: nx, y: y - k };
  }
  for (let k = 1; k < m.h; k++) {
    let room = isSolid(s.world, nx, y + k + 1);
    for (let r = y - h + 1; r <= y + k && room; r++) room = open(s, nx, r);
    if (room) return { x: nx, y: y + k };
  }
  return null;
}

/** [cost, cell index] pairs, smallest cost first, then smallest index. */
function less(a: number[], b: number[]): boolean {
  return a[0]! < b[0]! || (a[0] === b[0] && a[1]! < b[1]!);
}

function push(heap: number[][], item: number[]): void {
  heap.push(item);
  let i = heap.length - 1;
  while (i > 0) {
    const p = (i - 1) >> 1;
    if (!less(heap[i]!, heap[p]!)) break;
    [heap[i], heap[p]] = [heap[p]!, heap[i]!];
    i = p;
  }
}

function pop(heap: number[][]): number[] {
  const top = heap[0]!;
  const last = heap.pop()!;
  if (heap.length > 0) {
    heap[0] = last;
    let i = 0;
    for (;;) {
      const l = 2 * i + 1;
      const r = l + 1;
      let m = i;
      if (l < heap.length && less(heap[l]!, heap[m]!)) m = l;
      if (r < heap.length && less(heap[r]!, heap[m]!)) m = r;
      if (m === i) break;
      [heap[i], heap[m]] = [heap[m]!, heap[i]!];
      i = m;
    }
  }
  return top;
}

/**
 * The cells (indices, `y * w + x`) to walk from `from` to `to`, not counting `from`: [] if already there, null if
 * there is no way. `from` need not be standable (a body caught mid-rung is on its ladder's cell); `to` must be.
 */
export function findPath(s: GameState, from: { x: number; y: number }, to: { x: number; y: number }, m: Mover): number[] | null {
  if (!canStand(s, to.x, to.y, m) || !inGrid(s.world, from.x, from.y)) return null;
  const w = s.world.w;
  const start = cellIndex(s.world, from.x, from.y);
  const goal = cellIndex(s.world, to.x, to.y);
  if (start === goal) return [];
  const walk = LADDER_RATE;
  const climb = walkRate(m.speed);
  const size = w * s.world.h;
  const cost = new Array<number>(size).fill(-1);
  const prev = new Array<number>(size).fill(-1);
  const done = new Array<boolean>(size).fill(false);
  cost[start] = 0;
  const heap: number[][] = [[0, start]];
  while (heap.length > 0) {
    const [c, i] = pop(heap) as [number, number];
    if (done[i]) continue;
    done[i] = true;
    if (i === goal) break;
    const x = i % w;
    const y = (i - x) / w;
    const next: [number, number, number][] = [];
    for (const nx of [x - 1, x + 1]) {
      if (canStand(s, nx, y, m)) next.push([nx, y, walk]);
      else {
        const to = stepTo(s, x, y, nx, m);
        if (to) next.push([to.x, to.y, walk]);
      }
    }
    if (m.climbs && ladderAt(s, x, y)) {
      for (const ny of [y - 1, y + 1]) {
        const lad = ladderAt(s, x, ny);
        // On the rungs (between its standing places) the shaft must fit the mover's whole height.
        if (lad && canStand(s, x, ny, m) && (ny === lad.y || ny === lad.y + lad.h - 1 || !low(s, x, ny, m))) next.push([x, ny, climb]);
      }
    }
    for (const [nx, ny, step] of next) {
      const j = cellIndex(s.world, nx, ny);
      const nc = c + (step === walk && low(s, nx, ny, m) ? Math.floor((walk * 100) / PACE.crawl) : step);
      if (done[j]) continue;
      if (cost[j] === -1 || nc < cost[j]! || (nc === cost[j] && i < prev[j]!)) {
        cost[j] = nc;
        prev[j] = i;
        push(heap, [nc, j]);
      }
    }
  }
  if (!done[goal]) return null;
  const path: number[] = [];
  for (let i = goal; i !== start; i = prev[i]!) path.push(i);
  return path.reverse();
}
