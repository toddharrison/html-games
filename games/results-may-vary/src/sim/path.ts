// The way to a place (SPEC 7.2, 18.4): Deadhead's sim/path.ts made side-on. Dijkstra over cells, from where a
// body's feet are to where they are to be: along a floor to the next cell, and up or down a ladder for a species
// that climbs. No drops and no jumps. Integer costs in walking time: a cell walked costs the ladder's rate, a cell
// climbed the body's walking rate, so the ratio is the times'. Ties go to the lower cell index, so the same
// question always gets the same path.

import { CELL } from '../content/cells.ts';
import type { GameState } from './state.ts';
import { LADDER_RATE, walkRate } from './walk.ts';
import { cellIndex, inGrid, isSolid, kindAt, ladderAt, standable } from './world.ts';

/** Who is walking: their height in cells, whether they climb ladders, and their speed. */
export interface Mover {
  h: number;
  climbs: boolean;
  speed: number;
}

/** May the mover stand with its feet in (x, y): room for its height, on a floor, or on a ladder if it climbs. */
function canStand(s: GameState, x: number, y: number, m: Mover): boolean {
  if (!inGrid(s.world, x, y)) return false;
  if (m.climbs) return standable(s, x, y, m.h);
  for (let i = 0; i < m.h; i++) if (kindAt(s.world, x, y - i) !== CELL.air) return false;
  return isSolid(s.world, x, y + 1);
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
    const next: [number, number, number][] = [
      [x - 1, y, walk],
      [x + 1, y, walk],
    ];
    if (m.climbs && ladderAt(s, x, y)) {
      next.push([x, y - 1, climb], [x, y + 1, climb]);
    }
    for (const [nx, ny, step] of next) {
      if (nx !== x && !canStand(s, nx, ny, m)) continue;
      if (ny !== y && (!ladderAt(s, nx, ny) || !canStand(s, nx, ny, m))) continue;
      const j = cellIndex(s.world, nx, ny);
      const nc = c + step;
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
