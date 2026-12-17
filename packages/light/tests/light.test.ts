import { readdirSync, readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { determinismProblems, importProblems } from '@html-games/core/guard';
import { describe, expect, it } from 'vitest';
import { canSee, falloff, gridFromRows, lightAt, lightField, visibleFrom, type LightGrid } from '../src/index.ts';

/** A small seeded generator for random grids (tests only). */
function lcg(seed: number) {
  let s = seed >>> 0;
  return () => {
    s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

function randomGrid(seed: number, w = 16, h = 12, density = 0.28): LightGrid {
  const r = lcg(seed);
  const opaque = new Uint8Array(w * h);
  for (let i = 0; i < w * h; i++) opaque[i] = r() < density ? 1 : 0;
  return { w, h, opaque, reflect: new Uint8Array(w * h) };
}

describe('sight', () => {
  const room = gridFromRows([
    '#########',
    '#.......#',
    '#...#...#',
    '#.......#',
    '#########',
  ]);

  it('sees its own tile, the open room, and the walls round it', () => {
    const v = visibleFrom(room, 1, 2, 20);
    expect(v[2 * room.w + 1]).toBe(1);
    expect(v[1 * room.w + 7]).toBe(1);
    expect(v[0]).toBe(1); // a corner wall
  });

  it('is stopped by a wall', () => {
    expect(canSee(room, 1, 2, 7, 2)).toBe(false);
    expect(canSee(room, 1, 2, 3, 2)).toBe(true);
  });

  it('is symmetric between floor tiles, on random grids', () => {
    for (let seed = 1; seed <= 40; seed++) {
      const g = randomGrid(seed);
      const r = lcg(seed * 7919);
      for (let k = 0; k < 60; k++) {
        const ax = Math.floor(r() * g.w);
        const ay = Math.floor(r() * g.h);
        const bx = Math.floor(r() * g.w);
        const by = Math.floor(r() * g.h);
        if (g.opaque[ay * g.w + ax] || g.opaque[by * g.w + bx]) continue;
        expect(canSee(g, ax, ay, bx, by), `seed ${seed}: (${ax},${ay}) and (${bx},${by})`).toBe(canSee(g, bx, by, ax, ay));
      }
    }
  });

  it('respects the radius', () => {
    const open = gridFromRows(['...........'], '#');
    const v = visibleFrom(open, 0, 0, 4);
    expect(v[4]).toBe(1);
    expect(v[5]).toBe(0);
  });
});

describe('the field', () => {
  const hall = gridFromRows([
    '###########',
    '#.........#',
    '#.........#',
    '#.........#',
    '###########',
  ]);

  it('falls off with distance to nothing at the radius', () => {
    const f = lightField(hall, [{ x: 1, y: 2, power: 1000, radius: 8 }], null);
    let last = Infinity;
    for (let x = 1; x <= 9; x++) {
      const v = lightAt(f, x, 2);
      expect(v).toBeLessThanOrEqual(last);
      last = v;
    }
    expect(lightAt(f, 1, 2)).toBe(1000);
    expect(lightAt(f, 9, 2)).toBe(0);
    expect(falloff({ x: 0, y: 0, power: 1000, radius: 8 }, 16)).toBe(750);
  });

  it('never gives less light for more power', () => {
    const g = randomGrid(5);
    for (let p = 100; p <= 1000; p += 300) {
      const a = lightField(g, [{ x: 4, y: 4, power: p, radius: 7 }]);
      const b = lightField(g, [{ x: 4, y: 4, power: p + 300, radius: 7 }]);
      for (let i = 0; i < a.total.length; i++) expect(b.total[i]!).toBeGreaterThanOrEqual(a.total[i]!);
    }
  });

  it('adds sources together', () => {
    const one = lightField(hall, [{ x: 2, y: 2, power: 500, radius: 6 }], null);
    const two = lightField(hall, [{ x: 2, y: 2, power: 500, radius: 6 }, { x: 8, y: 2, power: 500, radius: 6 }], null);
    expect(lightAt(two, 5, 2)).toBeGreaterThan(lightAt(one, 5, 2));
  });

  it('keeps a beam to its spread', () => {
    // Pointing east with a half angle of 45° (tan² = 1).
    const f = lightField(hall, [{ x: 1, y: 2, power: 1000, radius: 9, beam: { dx: 1, dy: 0, num: 1, den: 1 } }], null);
    expect(lightAt(f, 5, 2)).toBeGreaterThan(0);
    expect(lightAt(f, 2, 3)).toBeGreaterThan(0); // 45°: on the edge
    const behind = lightField(gridFromRows(['.........']), [{ x: 4, y: 0, power: 1000, radius: 9, beam: { dx: 1, dy: 0, num: 1, den: 1 } }], null);
    expect(lightAt(behind, 2, 0)).toBe(0);
  });

  it('glows round a corner only by the bounce, off rock that throws light back', () => {
    // A passage east, turning south at the end. The source can't see round the bend.
    const rows = [
      '#########',
      '#.......#',
      '#######.#',
      '#######.#',
      '#########',
    ];
    const pale = gridFromRows(rows, '#', 60);
    const dull = gridFromRows(rows, '#', 0);
    const src = [{ x: 1, y: 1, power: 1000, radius: 10 }];
    const roundBend = (g: LightGrid) => lightField(g, src);
    expect(roundBend(pale).direct[3 * pale.w + 7]).toBe(0);
    expect(lightAt(roundBend(pale), 7, 3)).toBeGreaterThan(0);
    expect(lightAt(roundBend(dull), 7, 3)).toBe(0);
    expect(lightAt(lightField(pale, src, null), 7, 3)).toBe(0);
  });

  it('is the same every time', () => {
    const g = randomGrid(11, 24, 18, 0.3);
    const src = [{ x: 3, y: 3, power: 900, radius: 9 }, { x: 15, y: 9, power: 600, radius: 6 }];
    const a = lightField(g, src);
    const b = lightField(g, src);
    expect(Array.from(a.total)).toEqual(Array.from(b.total));
  });
});

describe('the root entry', () => {
  const src = resolve(import.meta.dirname, '../src');
  it('passes the determinism and import rules', () => {
    const files = readdirSync(src).filter((f) => f.endsWith('.ts'));
    expect(files.sort()).toEqual(['field.ts', 'fov.ts', 'grid.ts', 'index.ts']);
    for (const f of files) {
      const text = readFileSync(join(src, f), 'utf8');
      expect(determinismProblems(text), f).toEqual([]);
      expect(importProblems(text, join(src, f), { dirs: [src] }), f).toEqual([]);
    }
  });
});
