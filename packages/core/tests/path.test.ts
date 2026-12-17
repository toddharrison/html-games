import { describe, expect, it } from 'vitest';
import { dijkstra, type Neighbours } from '../src/index.ts';

/** A grid from rows ('#' is rock), 4-way, each step costing 1 (or 5 onto '~'). */
function grid(rows: string[]): { w: number; size: number; n: Neighbours; at: (x: number, y: number) => number } {
  const w = rows[0]!.length;
  const h = rows.length;
  const ch = (i: number) => rows[Math.floor(i / w)]![i % w]!;
  const n: Neighbours = (i, step) => {
    const x = i % w;
    const y = (i - x) / w;
    for (const [dx, dy] of [[0, -1], [1, 0], [0, 1], [-1, 0]] as const) {
      const nx = x + dx;
      const ny = y + dy;
      if (nx < 0 || ny < 0 || nx >= w || ny >= h) continue;
      const j = ny * w + nx;
      if (ch(j) !== '#') step(j, ch(j) === '~' ? 5 : 1);
    }
  };
  return { w, size: w * h, n, at: (x, y) => y * w + x };
}

describe('dijkstra', () => {
  const g = grid(['.....', '.###.', '.#~..', '.#.#.', '...#.']);

  it('finds the cheapest way, not counting the start', () => {
    const p = dijkstra(g.size, g.at(0, 0), g.at(2, 4), g.n)!;
    expect(p.length).toBe(6);
    expect(p[p.length - 1]).toBe(g.at(2, 4));
    expect(p).not.toContain(g.at(0, 0));
  });

  it('goes round a costly tile when that is cheaper', () => {
    const h = grid(['...', '.~.', '...']);
    const p = dijkstra(h.size, h.at(1, 0), h.at(1, 2), h.n)!;
    expect(p).not.toContain(h.at(1, 1));
    expect(p.length).toBe(4);
  });

  it('gives [] when already there and null when there is no way', () => {
    expect(dijkstra(g.size, g.at(0, 0), g.at(0, 0), g.n)).toEqual([]);
    const shut = grid(['.#.', '##.', '...']);
    expect(dijkstra(shut.size, shut.at(0, 0), shut.at(2, 2), shut.n)).toBeNull();
  });

  it('takes a goal test: the nearest node it accepts', () => {
    const p = dijkstra(g.size, g.at(0, 0), (i) => i % g.w === 4, g.n)!;
    expect(p[p.length - 1]).toBe(g.at(4, 0));
  });

  it('breaks ties the same way every time, to the lower ids', () => {
    const open = grid(['....', '....', '....', '....']);
    const a = dijkstra(open.size, open.at(0, 0), open.at(3, 3), open.n);
    expect(a).toEqual(dijkstra(open.size, open.at(0, 0), open.at(3, 3), open.n));
    // From (0,0) the lower-numbered way in is along the top row first.
    expect(a![0]).toBe(open.at(1, 0));
  });
});
