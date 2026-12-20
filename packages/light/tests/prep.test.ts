import { describe, expect, it } from 'vitest';
import { gridFromRows, lightField } from '../src/index.ts';
import { type LayerLight, nearWater, type ShareCache, tileLight, tileOf, TILE_FLOATS } from '../src/webgl/prep.ts';
import { makeRelief } from '../src/webgl/relief.ts';

describe("the layer's uploads", () => {
  const rows = ['#######', '#.....#', '#####.#', '#####.#', '#######'];
  const g = gridFromRows(rows, '#', 60);
  const n = g.w * g.h;
  const flame: LayerLight = { x: 1.5, y: 1.5, color: [1, 0.5, 0], power: 800, radius: 6 };
  const field = lightField(g, [{ x: 1, y: 1, power: 800, radius: 6 }]);
  const options = { see: 20, exposure: 800, floor: 0.3, shade: [0.5, 0.5, 0.5] as const };
  const at = (o: Float32Array, i: number, c: number) => o[i * TILE_FLOATS + c]!;

  it('marks exactly the tiles the sim calls lit, and gives each some light', () => {
    const o = tileLight(g, field, [flame], options);
    for (let i = 0; i < n; i++) {
      const lit = field.total[i]! >= 20;
      expect(at(o, i, 3)).toBe(lit ? 1 : 0);
      if (lit) expect(at(o, i, 4)).toBeGreaterThan(0.005);
    }
  });

  it('holds back what is out of sight, lit or not', () => {
    const sight = new Uint8Array(n);
    sight[1 * g.w + 1] = 1;
    const o = tileLight(g, field, [flame], { ...options, sight });
    expect(at(o, 1 * g.w + 1, 3)).toBe(1);
    expect(at(o, 1 * g.w + 2, 3)).toBe(0);
    expect(at(o, 1 * g.w + 2, 7)).toBe(0);
  });

  it('colours the bounce by its light, and finds the tile a light stands on', () => {
    expect(tileOf(flame)).toEqual([1, 1]);
    const o = tileLight(g, field, [flame], options);
    const bend = 3 * g.w + 5;
    expect(at(o, bend, 0)).toBeGreaterThan(0);
    expect(at(o, bend, 1)).toBeCloseTo(at(o, bend, 0) * 0.5, 5);
    expect(at(o, bend, 2)).toBe(0);
  });

  it('lights tiles by a soft glow with no tracing, where a flame leaves its direct light to be traced', () => {
    const here = 1 * g.w + 1;
    expect(at(tileLight(g, field, [{ ...flame, soft: true }], options), here, 0)).toBeGreaterThan(1);
    expect(at(tileLight(g, field, [flame], options), here, 0)).toBeLessThan(0.5);
  });

  it('gives the same answer from its cache, and flickers without working anything out again', () => {
    const cache: ShareCache = new Map();
    const first = tileLight(g, field, [flame], { ...options, cache });
    expect(tileLight(g, field, [flame], { ...options, cache })).toEqual(first);
    const dim = tileLight(g, field, [{ ...flame, flicker: 0.5 }], { ...options, cache });
    expect(cache.size).toBe(1);
    expect(at(dim, 1 * g.w + 2, 0)).toBeCloseTo(at(first, 1 * g.w + 2, 0) * 0.5, 5);
  });

  it('knows how near water a tile is', () => {
    const w = 8;
    const none = new Float32Array(w * 4 * w * 4);
    const gloss = none.map((_, i) => (i % (w * 4) < 4 ? 1 : 0.5));
    const near = nearWater(w, w, makeRelief(4, w * 4, w * 4, none, none, gloss));
    expect(near[3 * w]).toBe(255);
    expect(near[3 * w + 1]!).toBeGreaterThan(near[3 * w + 2]!);
    expect(near[3 * w + 4]).toBe(0);
    expect(nearWater(w, w, null).every((v) => v === 0)).toBe(true);
  });
});
