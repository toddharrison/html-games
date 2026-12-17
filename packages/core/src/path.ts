// The shortest way through a graph of integer node ids (a tile grid's `y * w + x`): Dijkstra with integer costs,
// as Deadhead's and Results May Vary's own path code does it, without either game's floor rules. The game gives the
// neighbours of a node and what each step costs; the same question always gets the same answer, since the heap
// breaks ties on the lower node id and a node keeps the lower-numbered of two equally cheap ways in.

/** Calls `step(next, cost)` for each node reachable in one step from `node`. Costs are whole numbers above 0. */
export type Neighbours = (node: number, step: (next: number, cost: number) => void) => void;

/** [cost, node], the cheaper first, then the lower node. */
function less(a: readonly number[], b: readonly number[]): boolean {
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
 * The nodes to go through from `start` to `goal`, not counting `start`: [] if already there, null if there is no
 * way. `size` is the number of nodes (ids 0 to size - 1). `goal` may be a function: the first node it accepts, in
 * the order nodes are settled (nearest first), is the goal.
 */
export function dijkstra(size: number, start: number, goal: number | ((node: number) => boolean), neighbours: Neighbours): number[] | null {
  const isGoal = typeof goal === 'number' ? (n: number) => n === goal : goal;
  const cost = new Array<number>(size).fill(-1);
  const prev = new Array<number>(size).fill(-1);
  const done = new Array<boolean>(size).fill(false);
  cost[start] = 0;
  const heap: number[][] = [[0, start]];
  let found = -1;
  while (heap.length > 0) {
    const [c, i] = pop(heap) as [number, number];
    if (done[i]) continue;
    done[i] = true;
    if (isGoal(i)) {
      found = i;
      break;
    }
    neighbours(i, (j, step) => {
      if (j < 0 || j >= size || done[j]) return;
      const nc = c + step;
      if (cost[j] === -1 || nc < cost[j]! || (nc === cost[j] && i < prev[j]!)) {
        cost[j] = nc;
        prev[j] = i;
        push(heap, [nc, j]);
      }
    });
  }
  if (found < 0) return null;
  const path: number[] = [];
  for (let i = found; i !== start; i = prev[i]!) path.push(i);
  return path.reverse();
}
