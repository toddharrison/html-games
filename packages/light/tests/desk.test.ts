import { describe, expect, it } from 'vitest';
import { type DeskEntry, type DeskPicture, handsOld, layFamily, levelOf, sceneOf, sunOf } from '../src/desk/scene.ts';
import type { Sun } from '../src/webgl/open.ts';

const DEG = Math.PI / 180;

describe("a picture's heights as the layer's heights picture", () => {
  // A 2 × 2 picture: a post 28 high, a head 21 high with open air under it from 14, a mark 0 high, and nothing.
  const pic: DeskPicture = {
    w: 2,
    h: 2,
    rgba: [200, 0, 0, 255, 0, 200, 0, 255, 0, 0, 200, 255, 9, 9, 9, 0],
    height: new Float32Array([28, 21, 0, 0]),
    under: new Float32Array([0, 14, 0, 0]),
  };
  const ground = [10, 20, 30] as const;
  const at = (a: Uint8ClampedArray, w: number, x: number, y: number) => [...a.slice((y * w + x) * 4, (y * w + x) * 4 + 4)];

  it('at a top: the top in red, the underside in green, the ground under it 0', () => {
    const { heights } = sceneOf([{ picture: pic, x: 1, y: 1 }], 4, 4, 28, ground);
    expect(at(heights, 4, 1, 1)).toEqual([255, 0, 0, 255]);
    expect(at(heights, 4, 2, 1)).toEqual([levelOf(21, 28), levelOf(14, 28), 0, 255]);
    expect(levelOf(21, 28)).toBe(191);
    expect(levelOf(14, 28)).toBe(128);
    expect(at(heights, 4, 1, 2)).toEqual([0, 0, 0, 255]);
  });

  it('the ground round it is level 0 and its own colour; the picture over it by its alpha', () => {
    const { heights, colors } = sceneOf([{ picture: pic, x: 1, y: 1 }], 4, 4, 28, ground);
    for (const [x, y] of [[0, 0], [3, 3], [0, 2], [3, 1]] as const) {
      expect(at(heights, 4, x, y)).toEqual([0, 0, 0, 255]);
      expect(at(colors, 4, x, y)).toEqual([10, 20, 30, 255]);
    }
    expect(at(colors, 4, 1, 1)).toEqual([200, 0, 0, 255]);
    // Alpha 0: the ground shows.
    expect(at(colors, 4, 2, 2)).toEqual([10, 20, 30, 255]);
  });

  it('heights over the top are held at 255; an underside at or over the top is no open air; no underside, solid', () => {
    const tall: DeskPicture = { w: 2, h: 1, rgba: [1, 1, 1, 255, 1, 1, 1, 255], height: [40, 10], under: [5, 12] };
    const { heights } = sceneOf([{ picture: tall, x: 0, y: 0 }], 2, 1, 28, ground);
    expect(at(heights, 2, 0, 0)).toEqual([255, levelOf(5, 28), 0, 255]);
    expect(at(heights, 2, 1, 0)).toEqual([levelOf(10, 28), 0, 0, 255]);
    const solid = sceneOf([{ picture: { ...pic, under: undefined }, x: 0, y: 0 }], 2, 2, 28, ground).heights;
    expect(at(solid, 2, 1, 0)).toEqual([191, 0, 0, 255]);
  });

  it('a smaller top gives finer levels; what hangs off the stretch is cut', () => {
    expect(sceneOf([{ picture: pic, x: 0, y: 0 }], 2, 2, 56, ground).heights[0]).toBe(128);
    const { heights } = sceneOf([{ picture: pic, x: -1, y: 1 }], 2, 2, 28, ground);
    expect(at(heights, 2, 0, 1)).toEqual([191, 128, 0, 255]);
    expect(at(heights, 2, 1, 1)).toEqual([0, 0, 0, 255]);
  });
});

describe('a family laid out at game scale', () => {
  const sizes = [
    { w: 30, h: 20 },
    { w: 12, h: 40 },
    { w: 50, h: 10 },
    { w: 8, h: 8 },
    { w: 70, h: 30 },
    { w: 16, h: 16 },
    { w: 40, h: 60 },
    { w: 5, h: 5 },
    { w: 140, h: 12 },
  ];
  const gap = 6;
  const pages = layFamily(sizes, 120, 100, gap);

  it('every picture once, in order', () => {
    expect(pages.flatMap((p) => p.at.map((a) => a.i))).toEqual(sizes.map((_, i) => i));
  });

  it('none overlaps another or its gap, and each is inside its page with its gap round it', () => {
    for (const p of pages) {
      const r = p.at.map(({ i, x, y }) => ({ x, y, w: sizes[i]!.w, h: sizes[i]!.h }));
      for (const a of r) {
        expect(a.x).toBeGreaterThanOrEqual(gap);
        expect(a.y).toBeGreaterThanOrEqual(gap);
        expect(a.x + a.w + gap).toBeLessThanOrEqual(p.w);
        expect(a.y + a.h + gap).toBeLessThanOrEqual(p.h);
        for (const b of r) {
          if (a === b) continue;
          const apart = a.x + a.w + gap <= b.x || b.x + b.w + gap <= a.x || a.y + a.h + gap <= b.y || b.y + b.h + gap <= a.y;
          expect(apart).toBe(true);
        }
      }
    }
  });

  it('pages keep to the size asked for, but for one too big for it', () => {
    expect(pages.length).toBeGreaterThan(1);
    for (const p of pages) {
      const tooBig = p.at.some(({ i }) => sizes[i]!.w + 2 * gap > 120);
      if (!tooBig) expect([p.w, p.h]).toEqual([120, 100]);
    }
    const last = pages[pages.length - 1]!;
    expect(last.at.map((a) => a.i)).toContain(8);
    expect(last.w).toBe(140 + 2 * gap);
  });

  it('nothing, no pages', () => {
    expect(layFamily([], 100, 100, 4)).toEqual([]);
  });
});

describe('the sun set by hand', () => {
  const moon: Sun = { bearing: 1, elevation: 0.5, color: [0.6, 0.7, 1], strength: 0.3, sky: [0.1, 0.1, 0.2] };

  it("degrees to the layer's radians, its colour, strength, and sky kept", () => {
    const s = sunOf(moon, 90, 30);
    expect(s.bearing).toBeCloseTo(90 * DEG, 12);
    expect(s.elevation).toBeCloseTo(30 * DEG, 12);
    expect([s.color, s.strength, s.sky]).toEqual([moon.color, moon.strength, moon.sky]);
  });

  it('swung past round comes back round; raised no higher than overhead nor lower than the horizon', () => {
    expect(sunOf(moon, 370, 10).bearing).toBeCloseTo(10 * DEG, 12);
    expect(sunOf(moon, -30, 10).bearing).toBeCloseTo(330 * DEG, 12);
    expect(sunOf(moon, 0, 120).elevation).toBeCloseTo(90 * DEG, 12);
    expect(sunOf(moon, 0, -5).elevation).toBe(0);
  });
});

describe('the old figure', () => {
  const picture: DeskPicture = { w: 1, h: 1, rgba: [1, 2, 3, 255], height: [4] };
  const plain: DeskEntry = { name: 'plain', picture };
  const withOld: DeskEntry = { name: 'with old', picture, old: { w: 1, h: 1, rgba: [5, 6, 7, 255] } };

  it('a game that hands no old picture on any entry gets none: nothing opened, or every family without', () => {
    expect(handsOld([])).toBe(false);
    expect(handsOld([[plain], [], [plain, plain]])).toBe(false);
  });

  it('one entry with an old picture, in any family opened, and the figure is there', () => {
    expect(handsOld([[plain], [plain, withOld]])).toBe(true);
    expect(handsOld(new Map([['a', [withOld]]]).values())).toBe(true);
  });
});
