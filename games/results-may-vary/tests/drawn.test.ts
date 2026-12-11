import { describe, expect, it } from 'vitest';
import { drawnSize } from '../src/render/bodies/size.ts';
import { boxOf } from '../src/sim/body.ts';

describe('a body drawn by its mass', () => {
  it('draws a grown rat larger and a shrunk one smaller', () => {
    const natural = drawnSize('rat', 300);
    expect(drawnSize('rat', 450).len).toBeGreaterThan(natural.len);
    expect(drawnSize('rat', 200).len).toBeLessThan(natural.len);
    expect(drawnSize('rat', 450).h).toBeGreaterThan(natural.h);
  });

  it('rises with mass and never jumps, across the magnified range and out of it', () => {
    let last = 0;
    for (let g = 20; g <= 200_000; g = Math.ceil(g * 1.05)) {
      const { len } = drawnSize('rat', g);
      expect(len).toBeGreaterThan(last);
      if (last > 0) expect(len / last).toBeLessThan(1.1);
      last = len;
    }
  });

  it('keeps every body inside its box, but for a quarter of a cell on one between half a cell and a cell', () => {
    for (const species of ['rat', 'boar', 'human'] as const) {
      for (let g = 50; g <= 5_000_000; g = Math.ceil(g * 1.2)) {
        const box = boxOf(species, g);
        const d = drawnSize(species, g);
        const over = box.w === 1 && !box.shares ? 0.25 : 1e-9;
        expect(d.len).toBeLessThanOrEqual(box.w + over);
        expect(d.h).toBeLessThanOrEqual(box.h + over);
      }
    }
  });

  it('draws the scientist and the boar true to size', () => {
    expect(drawnSize('human', 70_000).h).toBeCloseTo(1.8);
    expect(drawnSize('boar', 100_000)).toEqual({ len: 2, h: 0.9 });
  });

  it('draws a lab rat three times true size, to read at the zoomed view', () => {
    expect(drawnSize('rat', 300).len).toBeCloseTo(0.75);
  });
});
