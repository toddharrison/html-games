// Pathfinding across decks (SPEC 9.1): the shortest way through open doors and up and down ladders, in
// eight directions, never cutting a corner. Dijkstra over the plan's tiles with integer costs; ties go to
// the lower tile index, so the same question always gets the same path. Interior paths only: the roof,
// superstructure, and open tiles are walked only by someone going outside (`out`, SPEC 8.6: suited in flight,
// or from the gantry or the ground in port), through the airlock's hatch, which takes the lock's cycle. A use
// spot inside a fixture (a berth in a bunk) can be walked to, never through.

import { DIAGONAL_MM, LADDER_DS, LIFT_DS, STEP_MM, WALK_MM_PER_DS } from '../content/tuning.ts';
import { EVA } from '../content/upkeep.ts';
import { canStand, canStandOut, index, inside, nodeAt, tileAt, type Plan } from './deck.ts';
import type { Node } from './state.ts';

/** Climbing costs its time at walking pace, so a path's cost is its walking time in mm. */
export const LADDER_MM = LADDER_DS * WALK_MM_PER_DS;
export const LIFT_MM = LIFT_DS * WALK_MM_PER_DS;
/** The lock's cycle (SPEC 8.6), as walking: stepping through the hatch costs it. */
export const LOCK_MM = EVA.lock * 10 * WALK_MM_PER_DS;

const DIRS: [number, number, number][] = [
  [0, -1, STEP_MM],
  [1, 0, STEP_MM],
  [0, 1, STEP_MM],
  [-1, 0, STEP_MM],
  [1, -1, DIAGONAL_MM],
  [1, 1, DIAGONAL_MM],
  [-1, 1, DIAGONAL_MM],
  [-1, -1, DIAGONAL_MM],
];

/** The cost of one move between neighbouring nodes. */
export function moveCost(a: Node, b: Node, plan?: Plan): number {
  if (a.deck !== b.deck) return LADDER_MM;
  if (plan && (plan.lockHatch[index(plan, a)] || plan.lockHatch[index(plan, b)])) return LOCK_MM / 2;
  return a.x !== b.x && a.y !== b.y ? DIAGONAL_MM : STEP_MM;
}

/** Each node one move from `n`, with its cost, in a fixed order. `goal` (a tile index) may be entered though it can't be walked. */
export function neighbours(plan: Plan, n: Node, goal = -1, outMode = false): [Node, number][] {
  const out: [Node, number][] = [];
  const stand = outMode ? canStandOut : canStand;
  for (const [dx, dy, cost] of DIRS) {
    const m = { deck: n.deck, x: n.x + dx, y: n.y + dy };
    if (!stand(plan, m) && !(goal >= 0 && inside(plan, m) && index(plan, m) === goal)) continue;
    if (dx !== 0 && dy !== 0) {
      if (!stand(plan, { deck: n.deck, x: n.x + dx, y: n.y })) continue;
      if (!stand(plan, { deck: n.deck, x: n.x, y: n.y + dy })) continue;
    }
    const hatch = outMode && (plan.lockHatch[index(plan, m)] || plan.lockHatch[index(plan, n)]);
    if (hatch && dx !== 0 && dy !== 0) continue;
    out.push([m, hatch ? LOCK_MM / 2 : cost]);
  }
  // Outside, from one deck's surface to the next where both are outside (over the edge of the hull).
  if (outMode && plan.outside[index(plan, n)]) {
    for (const dd of [-1, 1]) {
      const m = { deck: n.deck + dd, x: n.x, y: n.y };
      if (inside(plan, m) && plan.outside[index(plan, m)]) out.push([m, LADDER_MM]);
    }
  }
  const here = tileAt(plan, n);
  if (here === 'ladder' || here === 'lift') {
    for (const dd of [-1, 1]) {
      const m = { deck: n.deck + dd, x: n.x, y: n.y };
      if (tileAt(plan, m) === here) out.push([m, here === 'ladder' ? LADDER_MM : LIFT_MM]);
    }
  }
  return out;
}

/** A binary heap of [cost, tile index], smallest cost first, then smallest index. */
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

function less(a: number[], b: number[]): boolean {
  return a[0]! < b[0]! || (a[0] === b[0] && a[1]! < b[1]!);
}

/** The cheapest path's cost from `from` to every tile, and how each was reached. */
function search(plan: Plan, from: Node, to: Node | null, outMode = false): { cost: number[]; prev: number[] } {
  const size = plan.tiles.length;
  const cost = new Array<number>(size).fill(-1);
  const prev = new Array<number>(size).fill(-1);
  const goal = to ? index(plan, to) : -1;
  const start = index(plan, from);
  cost[start] = 0;
  const heap: number[][] = [[0, start]];
  const done = new Array<boolean>(size).fill(false);
  while (heap.length > 0) {
    const [c, i] = pop(heap) as [number, number];
    if (done[i]) continue;
    done[i] = true;
    if (i === goal) break;
    // Nothing is walked on from a tile that can only be walked to (except where the walk began).
    if (i !== start && !plan.walkable[i] && !(outMode && (plan.outside[i] || plan.lockHatch[i]))) continue;
    for (const [m, step] of neighbours(plan, nodeAt(plan, i), goal, outMode)) {
      const j = index(plan, m);
      const nc = c + step;
      if (done[j]) continue;
      if (cost[j] === -1 || nc < cost[j]! || (nc === cost[j] && i < prev[j]!)) {
        cost[j] = nc;
        prev[j] = i;
        push(heap, [nc, j]);
      }
    }
  }
  return { cost, prev };
}

/** Can a walk end here: a walkable tile, or a use spot inside a fixture. */
export function canReach(plan: Plan, n: Node, outMode = false): boolean {
  return canStand(plan, n) || (inside(plan, n) && plan.useOnly[index(plan, n)]!) || (outMode && inside(plan, n) && plan.outside[index(plan, n)]!);
}

/**
 * The tiles to walk from `from` to `to`, not counting `from`: [] if already there, null if there is no way.
 * `from` need not be standable (a person in a bunk, or caught where a fixture was put); `to` must be
 * walkable or a use spot.
 */
export function findPath(plan: Plan, from: Node, to: Node, outMode = false): Node[] | null {
  if (!canReach(plan, to, outMode)) return null;
  const start = index(plan, from);
  const goal = index(plan, to);
  if (start === goal) return [];
  const { cost, prev } = search(plan, from, to, outMode);
  if (cost[goal] === -1) return null;
  const out: Node[] = [];
  for (let i = goal; i !== start; i = prev[i]!) out.push(nodeAt(plan, i));
  return out.reverse();
}

/** Every tile reachable from `from`. */
export function reachable(plan: Plan, from: Node, outMode = false): boolean[] {
  return search(plan, from, null, outMode).cost.map((c) => c >= 0);
}

/** The cost in mm of walking a path from `from`. */
export function pathCost(from: Node, path: Node[]): number {
  let total = 0;
  let at = from;
  for (const n of path) {
    total += moveCost(at, n);
    at = n;
  }
  return total;
}
