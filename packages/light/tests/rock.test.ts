import { describe, expect, it } from 'vitest';
import { flickerOf } from '../src/webgl/flame.ts';
import { makeRelief, RELIEF_TALL } from '../src/webgl/relief.ts';
import { distanceAt, keepClear, rockField, wayOut } from '../src/webgl/rock.ts';

function roller(seed: number) {
  let s = seed;
  return () => ((s = (Math.imul(s, 1664525) + 1013904223) >>> 0) / 4294967296);
}

describe("the rock's outline", () => {
  it("keeps every tile's centre on its own side, however rough", () => {
    const w = 24;
    const h = 18;
    for (let seed = 1; seed <= 12; seed++) {
      const r = roller(seed);
      const solid = Uint8Array.from({ length: w * h }, () => (r() < 0.4 ? 1 : 0));
      for (const push of [0, 1, -1]) {
        const f = rockField(w, h, solid, 8, () => push);
        for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) expect(distanceAt(f, x + 0.5, y + 0.5) < 0, `${seed} ${push} ${x},${y}`).toBe(solid[y * w + x] === 1);
      }
    }
  });

  it('measures distance from a straight wall in tiles, and points away from it', () => {
    // Rock in the left five columns: the face is at x = 5.
    const solid = Uint8Array.from({ length: 12 * 12 }, (_, i) => (i % 12 < 5 ? 1 : 0));
    const f = rockField(12, 12, solid);
    expect(distanceAt(f, 8, 6)).toBeCloseTo(3, 1);
    expect(distanceAt(f, 3, 6)).toBeCloseTo(-2, 1);
    expect(wayOut(f, 4, 6)[0]).toBeCloseTo(1, 3);
    const [x, y] = keepClear(f, 4.6, 6, 0.2);
    expect(distanceAt(f, x, y)).toBeGreaterThan(0.15);
    expect(y).toBeCloseTo(6, 2);
  });

  it('turns a staircase of tiles into a slope', () => {
    const n = 16;
    const solid = Uint8Array.from({ length: n * n }, (_, i) => (i % n > Math.floor(i / n) ? 1 : 0));
    const f = rockField(n, n, solid);
    // The edge keeps close to the line halfway between the two sides' tiles, where the tiles' own corners stand 0.35 off it.
    let most = 0;
    for (let t = 5; t < 11; t += 0.125) most = Math.max(most, Math.abs(distanceAt(f, t + 0.25, t - 0.25)));
    expect(most).toBeLessThan(0.12);
  });
});

describe('the relief', () => {
  it('is level where the shape is, leans away from a rise, and keeps height and gloss', () => {
    const w = 8;
    const shape = Float32Array.from({ length: w * w }, (_, i) => Math.max(0, (i % w) - 4) * 0.1);
    const stand = new Float32Array(w * w).fill(RELIEF_TALL / 2);
    const gloss = new Float32Array(w * w).fill(1);
    const r = makeRelief(4, w, w, shape, stand, gloss);
    const at = (x: number, c: number) => r.data[(3 * w + x) * 4 + c]!;
    expect(Math.abs(at(1, 0) - 127.5)).toBeLessThanOrEqual(0.5);
    expect(at(6, 0)).toBeLessThan(110);
    expect(Math.abs(at(6, 1) - 127.5)).toBeLessThanOrEqual(0.5);
    expect(at(1, 2)).toBe(128);
    expect(at(1, 3)).toBe(255);
  });
});

describe('a flame', () => {
  it('flickers smoothly about its own brightness, and not at all when still', () => {
    let sum = 0;
    let before = flickerOf(3, 0).k;
    for (let t = 16; t <= 16000; t += 16) {
      const f = flickerOf(3, t);
      expect(f.k).toBeGreaterThan(0.75);
      expect(f.k).toBeLessThan(1.12);
      expect(Math.abs(f.dx)).toBeLessThan(0.05);
      expect(Math.abs(f.k - before)).toBeLessThan(0.08);
      before = f.k;
      sum += f.k;
    }
    expect(sum / 1000).toBeCloseTo(0.98, 1);
    const still = flickerOf(3, 1234, 0);
    expect([still.k, Math.abs(still.dx), Math.abs(still.dy)]).toEqual([1, 0, 0]);
  });
});
