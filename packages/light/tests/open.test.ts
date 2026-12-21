import { describe, expect, it } from 'vitest';
import {
  addedOf,
  decodeLight,
  encodeLight,
  type Heights,
  LIGHT_MAX,
  lightHeights,
  lightSize,
  LONGEST_SHADOW,
  type OpenLight,
  type OpenScene,
  shadowCasters,
  shadowLength,
  spotCone,
  stackHeight,
  stepOf,
} from '../src/webgl/open.ts';

const DEG = Math.PI / 180;

describe('which lights throw shadows', () => {
  const l = (strength: number, shadows = true) => ({ strength, shadows });

  it('the strongest, at most the cap, and only those that may', () => {
    expect(shadowCasters([l(1), l(5), l(3), l(9, false), l(4)], 2)).toEqual([false, true, false, false, true]);
    expect(shadowCasters([l(1), l(5)], 0)).toEqual([false, false]);
    expect(shadowCasters([l(1), l(5)], 9)).toEqual([true, true]);
  });

  it('of two the same strength, the first in the list, whatever else is there', () => {
    expect(shadowCasters([l(2), l(3), l(3), l(3)], 2)).toEqual([false, true, true, false]);
    expect(shadowCasters([l(3), l(2), l(3)], 1)).toEqual([true, false, false]);
  });
});

describe('the sun and its shadows', () => {
  it('a sun 45° up throws a shadow as long as the thing is tall; lower, longer', () => {
    expect(shadowLength(20, 45 * DEG)).toBeCloseTo(20, 9);
    expect(shadowLength(20, 30 * DEG)).toBeCloseTo(20 * Math.sqrt(3), 9);
    expect(shadowLength(20, 60 * DEG)).toBeCloseTo(20 / Math.sqrt(3), 9);
    expect(shadowLength(20, 0)).toBe(Infinity);
  });
});

describe('the steps and the light picture', () => {
  it('a light value to its step, the ends included', () => {
    expect(stepOf(0, 5)).toBe(0);
    expect(stepOf(1, 5)).toBe(1);
    expect(stepOf(LIGHT_MAX, 5)).toBe(LIGHT_MAX);
    expect(stepOf(0.09, 5)).toBe(0);
    expect(stepOf(0.11, 5)).toBe(0.2);
    expect(stepOf(0.5, 4)).toBe(0.5);
    expect(stepOf(1.31, 5)).toBe(1.4);
  });

  it('encodes 0 to LIGHT_MAX in a byte and back, the colour itself at 128', () => {
    expect(encodeLight(0)).toBe(0);
    expect(encodeLight(1)).toBe(128);
    expect(encodeLight(LIGHT_MAX)).toBe(255);
    expect(encodeLight(9)).toBe(255);
    expect(encodeLight(-1)).toBe(0);
    for (let v = 0; v <= LIGHT_MAX; v += 0.01) expect(Math.abs(decodeLight(encodeLight(v)) - v)).toBeLessThanOrEqual(LIGHT_MAX / 255 / 2 + 1e-12);
    for (let b = 0; b < 256; b++) expect(encodeLight(decodeLight(b))).toBe(b);
  });
});

/** A world of flat ground with things standing on it, in world pixels, a texel each; heights 0 to 255 of `top`. */
function world(things: [number, number, number, number, number][]): (x: number, y: number) => number {
  return (x, y) => {
    for (const [x0, y0, x1, y1, v] of things) if (x >= x0 && x < x1 && y >= y0 && y < y1) return v;
    return 0;
  };
}
function cut(at: (x: number, y: number) => number, x: number, y: number, w: number, h: number): Heights {
  const data = new Uint8Array(w * h);
  for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) data[j * w + i] = at(x + i, y + j);
  return { w, h, data };
}
const noon = { bearing: 0, elevation: 45 * DEG, color: [1, 1, 1] as const, strength: 1, sky: [0.3, 0.3, 0.3] as const };
const base: Omit<OpenScene, 'area'> = { top: 51, sun: noon, casters: 4, least: 0.2, steps: 5, shadow: 1 };
const lightAt = (pic: Uint8ClampedArray, w: number, x: number, y: number) => decodeLight(pic[(y * w + x) * 4]!);

describe('the stepped look, on the CPU', () => {
  // A post one pixel across, 20 high (255 is 51, so 100 is 20), on flat ground.
  const post = world([[60, 20, 61, 21, 100]]);
  const W = 80;
  const H = 40;

  it('a tall post under a low sun from the east shades the ground west of it for its shadow\'s length, and nowhere else', () => {
    const elevation = 30 * DEG;
    const scene: OpenScene = { ...base, area: { x: 0, y: 0, w: W, h: H }, sun: { ...noon, bearing: 90 * DEG, elevation } };
    const pic = lightHeights(cut(post, 0, 0, W, H), scene);
    // A thing shades only where it stands more than a height level (51 / 255) over the way to the sun.
    const long = shadowLength(20 - 51 / 255, elevation);
    // Lit level ground: sky 0.3 + sun at 30° (sin 30° / 0.5 = 1) = 1.3, stepped to 1.4; in shadow, the sky's 0.3 to 0.4.
    for (let y = 0; y < H; y++) {
      for (let x = 0; x < W; x++) {
        if (x === 60 && y === 20) continue;
        // From the pixel's centre to the post's near face.
        const shaded = y === 20 && x < 60 && 60 - x - 0.5 < long;
        expect(lightAt(pic, W, x, y), `${x},${y}`).toBeCloseTo(shaded ? 0.4 : 1.4, 1);
      }
    }
    // The post's own top is in the sun.
    expect(lightAt(pic, W, 60, 20)).toBeCloseTo(1.4, 1);
  });

  it('cuts a shadow off at LONGEST_SHADOW', () => {
    const scene: OpenScene = { ...base, area: { x: 0, y: 0, w: 200, h: 3 }, sun: { ...noon, bearing: 90 * DEG, elevation: 2 * DEG } };
    const pic = lightHeights(cut(world([[190, 1, 191, 2, 255]]), 0, 0, 200, 3), { ...scene, sun: { ...scene.sun, strength: 8 } });
    const dark = lightAt(pic, 200, 189, 1);
    expect(lightAt(pic, 200, 190 - LONGEST_SHADOW, 1)).toBeCloseTo(dark, 5);
    expect(lightAt(pic, 200, 189 - LONGEST_SHADOW, 1)).toBeGreaterThan(dark);
  });

  it('a tall thing shades a low one, and a thing\'s own flat top is lit', () => {
    // A low box (x 30–40) just west of a tall wall (x 41–43), the sun low in the east.
    const at = world([[30, 0, 40, 10, 50], [41, 0, 43, 10, 250]]);
    const scene: OpenScene = { ...base, area: { x: 0, y: 0, w: 60, h: 10 }, sun: { ...noon, bearing: 90 * DEG, elevation: 30 * DEG } };
    const pic = lightHeights(cut(at, 0, 0, 60, 10), scene);
    expect(lightAt(pic, 60, 39, 5)).toBeCloseTo(0.4, 1);
    expect(lightAt(pic, 60, 42, 5)).toBeCloseTo(1.4, 1);
    // With the sun in the west, the box's top is lit all across.
    const west = lightHeights(cut(at, 0, 0, 60, 10), { ...scene, sun: { ...scene.sun, bearing: 270 * DEG } });
    for (let x = 30; x < 40; x++) expect(lightAt(west, 60, x, 5)).toBeCloseTo(1.4, 1);
  });

  it('a slope turned to the light is brighter than level ground, turned away darker', () => {
    // A ramp rising eastward (so facing west), 45°: 1 unit each pixel.
    const W2 = 40;
    const data = new Uint8Array(W2 * 3);
    for (let y = 0; y < 3; y++) for (let x = 10; x < 30; x++) data[y * W2 + x] = (x - 10) * 5;
    const h: Heights = { w: W2, h: 3, data };
    const scene: OpenScene = { ...base, area: { x: 0, y: 0, w: W2, h: 3 }, sun: { ...noon, sky: [0, 0, 0], bearing: 270 * DEG, elevation: 60 * DEG }, least: 0, steps: 20 };
    const west = lightHeights(h, scene);
    const east = lightHeights(h, { ...scene, sun: { ...scene.sun, bearing: 90 * DEG } });
    expect(lightAt(west, W2, 20, 1)).toBeGreaterThan(lightAt(west, W2, 5, 1));
    expect(lightAt(east, W2, 20, 1)).toBeLessThan(lightAt(east, W2, 5, 1));
  });

  it('a placed light throws shadows away from itself, and only if it may', () => {
    const at = world([[20, 20, 22, 22, 60]]);
    const night = { ...noon, elevation: -0.1, sky: [0.05, 0.05, 0.08] as const };
    const flash = { x: 10.5, y: 10.5, z: 4, color: [1, 0.8, 0.5] as const, strength: 2, reach: 40, shadows: true };
    const scene: OpenScene = { ...base, area: { x: 0, y: 0, w: 40, h: 40 }, sun: night, least: 0.05, lights: [flash] };
    const pic = lightHeights(cut(at, 0, 0, 40, 40), scene);
    // Behind the block, on the line from the flash: dark; as far off the other way: lit.
    expect(lightAt(pic, 40, 25, 25)).toBeLessThan(0.1);
    expect(lightAt(pic, 40, 15, 5)).toBeGreaterThan(0.5);
    const glow = lightHeights(cut(at, 0, 0, 40, 40), { ...scene, lights: [{ ...flash, shadows: false }] });
    expect(lightAt(glow, 40, 25, 25)).toBeGreaterThan(0.3);
    // Over the cap: none.
    const capped = lightHeights(cut(at, 0, 0, 40, 40), { ...scene, casters: 0 });
    expect(lightAt(capped, 40, 25, 25)).toBeCloseTo(lightAt(glow, 40, 25, 25), 5);
  });

  it('a line light throws shadows away from the line', () => {
    // A beam along y = 5 from x 5 to 35; a block at y 10–12 under it: the ground past the block (y 14) is dark there, lit beside it.
    const at = world([[18, 10, 22, 12, 80]]);
    const night = { ...noon, elevation: -0.1, sky: [0, 0, 0] as const };
    const scene: OpenScene = {
      ...base, area: { x: 0, y: 0, w: 40, h: 30 }, sun: night, least: 0.02,
      lines: [{ x0: 5, y0: 5, x1: 35, y1: 5, z: 6, color: [1, 0.2, 0.2], strength: 2, reach: 25, shadows: true }],
    };
    const pic = lightHeights(cut(at, 0, 0, 40, 30), scene);
    expect(lightAt(pic, 40, 20, 14)).toBeCloseTo(0.02, 1);
    expect(lightAt(pic, 40, 10, 14)).toBeGreaterThan(0.3);
  });

  it('nothing falls under the least light, and stepping keeps it', () => {
    const at = world([[10, 10, 20, 20, 200]]);
    const dark = { ...noon, elevation: -1, sky: [0, 0, 0] as const };
    for (const least of [0, 0.07, 0.15, 0.33]) {
      const pic = lightHeights(cut(at, 0, 0, 30, 30), { ...base, area: { x: 0, y: 0, w: 30, h: 30 }, sun: dark, least });
      for (let i = 0; i < pic.length; i += 4) for (let c = 0; c < 3; c++) expect(pic[i + c]).toBe(encodeLight(least));
    }
    // And under a low sun with a shadow left at full dark, the shadow is still the least light.
    const pic = lightHeights(cut(at, 0, 0, 30, 30), { ...base, area: { x: 0, y: 0, w: 30, h: 30 }, sun: { ...noon, sky: [0, 0, 0], bearing: 90 * DEG, elevation: 20 * DEG }, least: 0.15 });
    for (let i = 0; i < pic.length; i += 4) for (let c = 0; c < 3; c++) expect(pic[i + c]).toBeGreaterThanOrEqual(encodeLight(0.15));
  });

  it('moving the rectangle by whole pixels leaves every pixel that stays in the light picture the same', () => {
    // Boxes, posts, and a ramp scattered over a bigger world; a margin of LONGEST_SHADOW round the picture.
    const things: [number, number, number, number, number][] = [];
    let s = 7;
    const r = () => ((s = (Math.imul(s, 1664525) + 1013904223) >>> 0) / 4294967296);
    for (let k = 0; k < 60; k++) {
      const x = Math.floor(r() * 380);
      const y = Math.floor(r() * 330);
      const big = r() < 0.5;
      things.push([x, y, x + (big ? 4 + Math.floor(r() * 12) : 1), y + (big ? 4 + Math.floor(r() * 12) : 1), Math.floor(20 + r() * 235)]);
    }
    const at = world(things);
    const m = LONGEST_SHADOW;
    const w = 2 * m + 60;
    const h = 2 * m + 40;
    const scene = (x: number, y: number): OpenScene => ({
      ...base, top: 40, margin: m, area: { x, y, w, h },
      sun: { ...noon, bearing: 115 * DEG, elevation: 18 * DEG },
      lights: [{ x: 150.3, y: 140.7, z: 9, color: [1, 0.7, 0.4], strength: 1.5, reach: 70, shadows: true }],
      lines: [{ x0: 120.2, y0: 160, x1: 190.6, y1: 130.4, z: 12, color: [0.3, 0.6, 1], strength: 1.2, reach: 40, shadows: true }],
    });
    const [ow, oh] = lightSize(w, h, m);
    const a = lightHeights(cut(at, 40, 50, w, h), scene(40, 50));
    for (const [dx, dy] of [[3, 0], [0, -2], [5, 4], [-7, 1]] as const) {
      const b = lightHeights(cut(at, 40 + dx, 50 + dy, w, h), scene(40 + dx, 50 + dy));
      let shared = 0;
      for (let y = 0; y < oh; y++) {
        for (let x = 0; x < ow; x++) {
          const bx = x - dx;
          const by = y - dy;
          if (bx < 0 || by < 0 || bx >= ow || by >= oh) continue;
          shared++;
          for (let c = 0; c < 4; c++) expect(b[(by * ow + bx) * 4 + c], `${x},${y} by ${dx},${dy}`).toBe(a[(y * ow + x) * 4 + c]);
        }
      }
      expect(shared).toBeGreaterThan(1000);
    }
  }, 20000);
});

describe('the soft look, on the CPU', () => {
  // A block 10 high: its shadow under a sun 25° up is about 21 long, its end in the picture.
  const at = world([[30, 10, 34, 14, 50]]);
  const scene: OpenScene = { ...base, area: { x: 0, y: 0, w: 60, h: 24 }, sun: { ...noon, bearing: 90 * DEG, elevation: 25 * DEG } };

  it('has no steps, and a shadow\'s edge goes soft further from what throws it', () => {
    const soft = lightHeights(cut(at, 0, 0, 60, 24), scene, 'soft');
    const between = (v: number) => v > 0.45 && v < 1.2;
    // Along the shadow to its end, and across its side further off: pixels between shadow and light.
    expect(Array.from({ length: 30 }, (_, x) => lightAt(soft, 60, x, 12)).filter(between).length).toBeGreaterThan(1);
    expect(Array.from({ length: 24 }, (_, y) => lightAt(soft, 60, 18, y)).filter(between).length).toBeGreaterThan(0);
    // The stepped look has none.
    const stepped = lightHeights(cut(at, 0, 0, 60, 24), scene);
    for (let i = 0; i < stepped.length; i += 4) expect([51, 179]).toContain(stepped[i]);
    // Lit level ground and the deep shadow by the block are as the stepped look's, unstepped.
    expect(lightAt(soft, 60, 50, 3)).toBeCloseTo(1.3, 1);
    expect(lightAt(soft, 60, 29, 12)).toBeCloseTo(0.3, 1);
  });

  it('moving the rectangle by whole pixels leaves every shared pixel the same', () => {
    const big = world([[40, 30, 46, 36, 180], [70, 50, 71, 51, 255], [55, 20, 80, 24, 60]]);
    const m = LONGEST_SHADOW;
    const sc = (x: number, y: number): OpenScene => ({
      ...base, margin: m, area: { x, y, w: 2 * m + 40, h: 2 * m + 30 }, sun: { ...noon, bearing: 70 * DEG, elevation: 20 * DEG },
      lights: [{ x: 60.4, y: 44.2, z: 7, color: [1, 0.7, 0.4], strength: 1.5, reach: 50, shadows: true, add: 0.5 }], added: true,
    });
    const [ow, oh] = lightSize(2 * m + 40, 2 * m + 30, m);
    const a = lightHeights(cut(big, -60, -70, 2 * m + 40, 2 * m + 30), sc(-60, -70), 'soft');
    const b = lightHeights(cut(big, -57, -68, 2 * m + 40, 2 * m + 30), sc(-57, -68), 'soft');
    for (let half = 0; half < 2; half++) {
      for (let y = 2; y < oh; y++) for (let x = 3; x < ow; x++) {
        const i = (half * oh * ow + y * ow + x) * 4;
        const j = (half * oh * ow + (y - 2) * ow + (x - 3)) * 4;
        for (let c = 0; c < 3; c++) expect(b[j + c], `${half} ${x},${y}`).toBe(a[i + c]);
      }
    }
  }, 20000);
});

describe('what a light adds', () => {
  const at = world([[20, 20, 24, 24, 60]]);
  const night = { ...noon, elevation: -0.1, sky: [0.05, 0.05, 0.08] as const };
  const flash = { x: 12.5, y: 12.5, z: 4, color: [1, 0.7, 0.3] as const, strength: 2, reach: 30, shadows: true };
  const scene: OpenScene = { ...base, area: { x: 0, y: 0, w: 40, h: 40 }, sun: night, least: 0.1, lights: [flash] };
  const added = (pic: Uint8ClampedArray, x: number, y: number) => [0, 1, 2].map((c) => pic[(40 * 40 + y * 40 + x) * 4 + c]! / 255);

  it('its colour, toward white over 1', () => {
    expect(addedOf([1, 0.5, 0], 0.5)).toEqual([0.5, 0.25, 0]);
    expect(addedOf([1, 0.5, 0], 1.5)).toEqual([1.5, 1, 0.5]);
    expect(addedOf([1, 0.5, 0], 2)).toEqual([2, 1.5, 1]);
  });

  for (const look of ['stepped', 'soft'] as const) {
    it(`${look}: nothing added, the light is as it was, the added picture black`, () => {
      const plain = lightHeights(cut(at, 0, 0, 40, 40), scene, look);
      const asked = lightHeights(cut(at, 0, 0, 40, 40), { ...scene, added: true, lights: [{ ...flash, add: 0 }] }, look);
      expect(Array.from(asked.subarray(0, plain.length))).toEqual(Array.from(plain));
      for (let i = plain.length; i < asked.length; i += 4) expect([asked[i], asked[i + 1], asked[i + 2]]).toEqual([0, 0, 0]);
    });

    it(`${look}: added light follows the light's reach and shadows, hottest at its heart, and leaves the light alone`, () => {
      const plain = lightHeights(cut(at, 0, 0, 40, 40), { ...scene, added: true }, look);
      const hot = lightHeights(cut(at, 0, 0, 40, 40), { ...scene, added: true, lights: [{ ...flash, add: 0.8 }] }, look);
      expect(Array.from(hot.subarray(0, 40 * 40 * 4))).toEqual(Array.from(plain.subarray(0, 40 * 40 * 4)));
      const heart = added(hot, 12, 12);
      const near = added(hot, 18, 12);
      expect(heart[0]! + heart[1]! + heart[2]!).toBeGreaterThan(near[0]! + near[1]! + near[2]!);
      expect(heart[2]).toBeGreaterThan(0.2); // toward white: blue, which the light has little of
      expect(added(hot, 30, 30)).toEqual([0, 0, 0]); // behind the block, in its shadow (shadow 1)
      expect(added(hot, 39, 0)).toEqual([0, 0, 0]); // out of reach
    });
  }
});

describe('a spotlight', () => {
  const night = { ...noon, elevation: -0.1, sky: [0.05, 0.05, 0.08] as const };
  const lamp: OpenLight = { x: 30.5, y: 50.5, z: 3, color: [0.9, 0.95, 1], strength: 2, reach: 45, shadows: true };
  const north = { bearing: 0, spread: 40 * DEG, edge: 10 * DEG };
  const scene: OpenScene = { ...base, area: { x: 0, y: 0, w: 60, h: 60 }, sun: night, least: 0.05, steps: 20 };
  // A post north of the lamp, in its beam.
  const ground = world([[30, 30, 32, 32, 50]]);
  const W = 60;

  it('its cone: the way it points, full inside, none outside, never an undefined fade', () => {
    const [dx, dy, outer, inner] = spotCone(north);
    expect(dx).toBeCloseTo(0, 9);
    expect(dy).toBeCloseTo(-1, 9);
    expect(inner).toBeCloseTo(Math.cos(15 * DEG), 9);
    expect(outer).toBeCloseTo(Math.cos(25 * DEG), 9);
    const [ex, ey] = spotCone({ ...north, bearing: 90 * DEG });
    expect(ex).toBeCloseTo(1, 9);
    expect(ey).toBeCloseTo(0, 9);
    const hard = spotCone({ ...north, edge: 0 });
    expect(hard[2]).toBeLessThan(hard[3]);
  });

  for (const look of ['stepped', 'soft'] as const) {
    it(`${look}: lights the way it points and not behind or beside, and throws shadows away from itself`, () => {
      const pic = lightHeights(cut(ground, 0, 0, W, 60), { ...scene, lights: [{ ...lamp, spot: north }] }, look);
      const all = lightHeights(cut(ground, 0, 0, W, 60), { ...scene, lights: [lamp] }, look);
      expect(lightAt(pic, W, 30, 40)).toBeGreaterThan(0.8); // ahead
      expect(lightAt(pic, W, 30, 40)).toBeCloseTo(lightAt(all, W, 30, 40), 2); // inside the cone, as a light all round
      expect(lightAt(pic, W, 30, 58)).toBeLessThan(0.1); // behind
      expect(lightAt(pic, W, 50, 50)).toBeLessThan(0.1); // beside
      expect(lightAt(all, W, 50, 50)).toBeGreaterThan(0.5);
      // Behind the post, the way away from the lamp: the night's own light, where without the post the beam lights it.
      const bare = lightHeights(cut(world([]), 0, 0, W, 60), { ...scene, lights: [{ ...lamp, spot: north }] }, look);
      expect(lightAt(bare, W, 31, 24)).toBeGreaterThan(0.3);
      expect(lightAt(pic, W, 31, 24)).toBeLessThan(0.1);
    });

    it(`${look}: swung, it lights the other way`, () => {
      const pic = lightHeights(cut(ground, 0, 0, W, 60), { ...scene, lights: [{ ...lamp, spot: { ...north, bearing: 90 * DEG } }] }, look);
      expect(lightAt(pic, W, 50, 50)).toBeGreaterThan(0.5);
      expect(lightAt(pic, W, 30, 40)).toBeLessThan(0.1);
    });

    it(`${look}: what it adds keeps to its cone`, () => {
      const pic = lightHeights(cut(ground, 0, 0, W, 60), { ...scene, added: true, lights: [{ ...lamp, add: 0.5, spot: north }] }, look);
      const added = (x: number, y: number) => pic[(W * 60 + y * W + x) * 4]!;
      expect(added(30, 40)).toBeGreaterThan(40);
      expect(added(50, 50)).toBe(0);
      expect(added(30, 58)).toBe(0);
    });

    it(`${look}: a lamp at a vehicle's front edge, just over its top, lights the ground ahead as if the vehicle weren't there`, () => {
      // The vehicle: 10 across, 8 deep, 6 high (30 of 255 at top 51); the lamp at its front edge, 1 over its top.
      const vehicle = world([[26, 51, 36, 59, 30]]);
      const onIt: OpenLight = { ...lamp, x: 30.5, y: 51, z: 7, spot: north };
      const pic = lightHeights(cut(vehicle, 0, 0, W, 60), { ...scene, lights: [onIt] }, look);
      const bare = lightHeights(cut(world([]), 0, 0, W, 60), { ...scene, lights: [onIt] }, look);
      for (const [x, y] of [[30, 45], [30, 30], [26, 40], [35, 20]] as const) expect(lightAt(pic, W, x, y), `${x},${y}`).toBeCloseTo(lightAt(bare, W, x, y), 1);
      // Set below its top, the vehicle blacks out its own beam.
      const low = lightHeights(cut(vehicle, 0, 0, W, 60), { ...scene, lights: [{ ...onIt, y: 54, z: 3 }] }, look);
      expect(lightAt(low, W, 30, 40)).toBeLessThan(0.2);
    });
  }

  it('a light that says nothing of it is as before, and an all-round cone the same as none', () => {
    const plain = lightHeights(cut(ground, 0, 0, W, 60), { ...scene, lights: [lamp] });
    const round = lightHeights(cut(ground, 0, 0, W, 60), { ...scene, lights: [{ ...lamp, spot: { bearing: 0, spread: 3 * Math.PI, edge: 0 } }] });
    let most = 0;
    for (let i = 0; i < plain.length; i++) most = Math.max(most, Math.abs(plain[i]! - round[i]!));
    expect(most).toBeLessThanOrEqual(1);
  });
});

describe('open air under a thing', () => {
  const pack = (r: number, g = 0, b = 0) => r | (g << 8) | (b << 16);

  it('stacks heights: the top and underside of what is highest, the top of what is under it', () => {
    expect(stackHeight(0, 40, 0)).toBe(pack(40));
    expect(stackHeight(pack(10), 40, 30)).toBe(pack(40, 30, 10)); // a head over a tank
    expect(stackHeight(pack(40, 30, 0), 10, 0)).toBe(pack(40, 30, 10)); // a tank under a head
    expect(stackHeight(pack(40, 30, 0), 35, 0)).toBe(pack(40)); // poking into it: solid
    expect(stackHeight(pack(35), 40, 30)).toBe(pack(40)); // a head on something taller than its underside: solid
    expect(stackHeight(pack(40), 10, 0)).toBe(pack(40)); // under a solid thing: hidden
    expect(stackHeight(pack(10), 0, 0)).toBe(pack(10));
    expect(stackHeight(0xff000000 | pack(5), 9, 0) >>> 0).toBe((0xff000000 | pack(9)) >>> 0); // alpha kept
  });

  // A head (x 40–48, rows 3–7, top 40, underside 30) on four thin legs at its corners (solid to 40), the sun low in the east.
  function onLegs(gaps: boolean): Heights {
    const W = 60;
    const H = 10;
    const data = new Uint8Array(W * H);
    const under = new Uint8Array(W * H);
    const below = new Uint8Array(W * H);
    for (let y = 3; y < 7; y++) {
      for (let x = 40; x < 48; x++) {
        const i = y * W + x;
        data[i] = 200;
        const leg = (x === 40 || x === 47) && (y === 3 || y === 6);
        under[i] = leg || !gaps ? 200 : 150;
        below[i] = leg || !gaps ? 200 : 0;
      }
    }
    return { w: W, h: H, data, under, below };
  }
  const scene: OpenScene = { ...base, area: { x: 0, y: 0, w: 60, h: 10 }, sun: { ...noon, bearing: 90 * DEG, elevation: 20 * DEG } };

  for (const look of ['stepped', 'soft'] as const) {
    it(`${look}: a head on legs throws the legs' shadow and the head's, with light between`, () => {
      const solid = lightHeights(onLegs(false), scene, look);
      const open = lightHeights(onLegs(true), scene, look);
      // Just west of the legs, at row 5: a solid block shades it; the open legs let light through between.
      expect(lightAt(solid, 60, 37, 5)).toBeCloseTo(look === 'stepped' ? 0.4 : 0.3, 1);
      // (Soft, the legs either side shade it a little at its edges.)
      expect(lightAt(open, 60, 37, 5)).toBeGreaterThan(look === 'stepped' ? 1 : 0.8);
      // The head's own shadow falls beyond: 30 to 40 high, under a sun 20° up, from about 82 to 110 texels off; past the cut, so look nearer for a lower head.
      // Every pixel of the head's own top is lit alike either way.
      for (let x = 41; x < 47; x++) expect(lightAt(open, 60, x, 5)).toBeCloseTo(lightAt(solid, 60, x, 5), 5);
    });
  }

  it('the head\'s shadow falls apart from its legs\' when the sun is high enough', () => {
    const W = 60;
    const H = 10;
    const data = new Uint8Array(W * H);
    const under = new Uint8Array(W * H);
    const below = new Uint8Array(W * H);
    // A head 8 to 10 high (levels 40–50 of 51) on one leg at its north-east corner.
    for (let y = 3; y < 7; y++) for (let x = 44; x < 48; x++) {
      const i = y * W + x;
      const leg = x === 47 && y === 3;
      data[i] = 50;
      under[i] = leg ? 50 : 40;
      below[i] = leg ? 50 : 0;
    }
    const pic = lightHeights({ w: W, h: H, data, under, below }, scene);
    const row = Array.from({ length: 44 }, (_, x) => lightAt(pic, 60, x, 5));
    // From the head's west edge (44) the head's shadow is 8/tan 20° = 22 to 27 texels off: lit just west of it, dark further.
    expect(row[42]).toBeGreaterThan(1);
    expect(row[44 - 24]).toBeCloseTo(0.4, 1);
    expect(row[5]).toBeGreaterThan(1);
  });

  it('a picture that says nothing of it (grey, or red alone) is lit as before', () => {
    const at = world([[20, 3, 24, 7, 150]]);
    const plain = cut(at, 0, 0, 60, 10);
    const grey: Heights = { ...plain, under: plain.data, below: plain.data };
    const red: Heights = { ...plain, under: new Uint8Array(600), below: new Uint8Array(600) };
    for (const look of ['stepped', 'soft'] as const) {
      const a = lightHeights(plain, scene, look);
      expect(Array.from(lightHeights(grey, scene, look))).toEqual(Array.from(a));
      expect(Array.from(lightHeights(red, scene, look))).toEqual(Array.from(a));
    }
  });
});


describe('finer heights', () => {
  const pack = (r: number, g = 0, b = 0, a = 0) => (r | (g << 8) | (b << 16) | (a << 24)) >>> 0;

  it('stacks by the top with its finer part, and keeps the finer part of whichever is on top', () => {
    // Two tops in one level: the finer decides, in either order.
    expect(stackHeight(pack(40, 0, 0, 10), 40, 0, 200)).toBe(pack(40, 0, 0, 200));
    expect(stackHeight(pack(40, 0, 0, 200), 40, 0, 10)).toBe(pack(40, 0, 0, 200));
    // A thing under a level high stands, as its finer part alone.
    expect(stackHeight(0, 0, 0, 90)).toBe(pack(0, 0, 0, 90));
    expect(stackHeight(pack(0, 0, 0, 90), 0, 0, 0)).toBe(pack(0, 0, 0, 90));
    // A head over a tank: the tank's top goes beneath as a whole level, the head's finer part is kept.
    expect(stackHeight(pack(10, 0, 0, 77), 40, 30, 5)).toBe(pack(40, 30, 10, 5));
    // A tank under a head, in its open air: what is beneath is kept at or over the tank's top.
    expect(stackHeight(pack(40, 30, 0, 5), 10, 0, 77)).toBe(pack(40, 30, 11, 5));
    expect(stackHeight(pack(40, 30, 0, 5), 10, 0, 0)).toBe(pack(40, 30, 10, 5));
    // Up to the underside and no further: still under it; a 256th over, into it, and the air is gone.
    expect(stackHeight(pack(40, 30, 0, 5), 30, 0, 0)).toBe(pack(40, 30, 30, 5));
    expect(stackHeight(pack(40, 30, 0, 5), 30, 0, 1)).toBe(pack(40, 0, 0, 5));
    // A head whose underside is a 256th under what is there: no air between them.
    expect(stackHeight(pack(30, 0, 0, 1), 40, 30, 0)).toBe(pack(40));
    expect(stackHeight(pack(30), 40, 30, 0)).toBe(pack(40, 30, 30));
    // Under a solid thing: hidden.
    expect(stackHeight(pack(40, 0, 0, 5), 39, 0, 255)).toBe(pack(40, 0, 0, 5));
  });

  it('a stamp that says nothing of finer parts is the old one: the alpha kept, whatever it holds', () => {
    for (const there of [0, pack(10), pack(40, 30, 0), pack(40, 30, 10), pack(35, 0, 0, 255), pack(40, 30, 0, 9)]) {
      for (const [top, under] of [[0, 0], [10, 0], [35, 0], [40, 30], [50, 45], [30, 0]] as const) {
        const got = stackHeight(there, top, under);
        expect(got >>> 24, `${there} ${top} ${under}`).toBe(there >>> 24);
        // And the three heights are what a pixel with no alpha gives.
        expect(got & 0xffffff).toBe(stackHeight(there & 0xffffff, top, under));
      }
    }
  });

  // A gentle ramp, a third of a level a texel, falling eastward under a low sun from the east: it faces the sun all along.
  const W = 60;
  const ramp = (x: number) => Math.max(0, 20 - x / 3);
  function gentle(fine: boolean): Heights {
    const data = new Uint8Array(W * 5);
    const part = new Uint8Array(W * 5);
    for (let y = 0; y < 5; y++) {
      for (let x = 0; x < W; x++) {
        const v = Math.round(ramp(x) * 256);
        data[y * W + x] = fine ? v >> 8 : Math.round(ramp(x));
        part[y * W + x] = v & 0xff;
      }
    }
    return fine ? { w: W, h: 5, data, fine: part } : { w: W, h: 5, data };
  }
  // A level is 1 world unit: the ramp falls a third of a unit a texel.
  const scene: OpenScene = { ...base, top: 255, area: { x: 0, y: 0, w: W, h: 5 }, sun: { ...noon, bearing: 90 * DEG, elevation: 20 * DEG }, least: 0 };

  for (const look of ['stepped', 'soft'] as const) {
    it(`${look}: a gentle slope in whole levels is lit in bands, and with the finer part evenly`, () => {
      const row = (pic: Uint8ClampedArray) => Array.from({ length: 40 }, (_, i) => pic[(2 * W + 8 + i) * 4]!);
      const coarse = row(lightHeights(gentle(false), { ...scene, steps: 40 }, look));
      const even = row(lightHeights(gentle(true), { ...scene, steps: 40 }, look));
      expect(new Set(coarse).size).toBeGreaterThan(1);
      expect(Math.max(...coarse) - Math.min(...coarse)).toBeGreaterThan(6);
      // One slope, one light: the same value all along, to the rounding of a 256th of a level.
      expect(Math.max(...even) - Math.min(...even)).toBeLessThanOrEqual(1);
      // And it is the slope's own light: brighter than level ground, by what a third of a unit a texel gives.
      const level = lightHeights({ w: W, h: 5, data: new Uint8Array(W * 5) }, { ...scene, steps: 40 }, look)[(2 * W + 20) * 4]!;
      expect(even[20]!).toBeGreaterThan(level + 20);
    });

    it(`${look}: finer parts that are all nothing light the picture as none do, byte for byte`, () => {
      const at = world([[20, 1, 24, 4, 150], [30, 0, 31, 5, 40]]);
      const plain = cut(at, 0, 0, W, 5);
      const lit = lightHeights(plain, scene, look);
      expect(Array.from(lightHeights({ ...plain, fine: new Uint8Array(W * 5) }, scene, look))).toEqual(Array.from(lit));
    });
  }

  it('the finer part is what fractions of a level in the tops themselves would be', () => {
    const fine = gentle(true);
    const whole: Heights = { w: W, h: 5, data: Float64Array.from({ length: W * 5 }, (_, i) => Math.round(ramp(i % W) * 256) / 256) };
    for (const look of ['stepped', 'soft'] as const) expect(Array.from(lightHeights(fine, scene, look))).toEqual(Array.from(lightHeights(whole, scene, look)));
  });
});
