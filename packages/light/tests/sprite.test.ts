import { describe, expect, it } from 'vitest';
import { gridFromRows, type LightSource, lightField } from '../src/index.ts';
import { type LayerLight, type ShareCache, tileLight, TILE_FLOATS } from '../src/webgl/prep.ts';
import { lightSprite, type Sprite, type SpriteLighting, type SpriteStand } from '../src/webgl/sprite.ts';

/** A dome, `n` pixels across: grey, a height that rises to the middle, and two glint pixels near the top. */
function dome(n = 12, gloss = 0): Sprite {
  const rgba = new Uint8ClampedArray(n * n * 4);
  const height = new Float32Array(n * n);
  const shine = new Float32Array(n * n);
  const glint = new Uint8Array(n * n);
  const r = n / 2 - 0.5;
  for (let y = 0; y < n; y++) {
    for (let x = 0; x < n; x++) {
      const i = y * n + x;
      const d = Math.hypot(x - (n - 1) / 2, y - (n - 1) / 2) / r;
      if (d > 1) continue;
      rgba.set([170, 150, 130, 255], i * 4);
      height[i] = 1 + 5 * Math.sqrt(1 - d * d);
      shine[i] = gloss;
    }
  }
  glint[3 * n + 3] = 1;
  glint[3 * n + n - 4] = 1;
  return { w: n, h: n, rgba, height, gloss: shine, glint };
}

const rows = ['###########', '#.........#', '#.........#', '#.........#', '#.........#', '###########'];
const g = gridFromRows(rows, '#', 40);
const warm = [1, 0.62, 0.3] as const;
const cold = [0.45, 0.65, 1] as const;

/** Lights at whole tiles, the sim's sources the same, and what the sprite is lit by. */
function world(lights: readonly LayerLight[], over: Partial<SpriteLighting> = {}): SpriteLighting {
  const sources: LightSource[] = lights.map((l) => ({ x: Math.floor(l.x), y: Math.floor(l.y), power: l.power, radius: l.radius, ...(l.beam ? { beam: l.beam } : {}) }));
  return { grid: over.grid ?? g, field: lightField(over.grid ?? g, sources), lights, see: 20, exposure: 600, ...over };
}
const torch = (x: number, y: number, more: Partial<LayerLight> = {}): LayerLight => ({ x: x + 0.5, y: y + 0.5, color: warm, power: 600, radius: 7, ...more });
// It stands in the middle of the room, facing south (down the map, out at the viewer of a top-down game).
const stand: SpriteStand = { x: 5.5, y: 2.5, z: 0.8, facing: { dx: 0, dy: 1 } };

/** The summed red, green, and blue of the pixels in columns [x0, x1). */
function sum(out: Uint8ClampedArray, w: number, x0 = 0, x1 = w): number {
  let s = 0;
  for (let i = 0; i < out.length / 4; i++) if (i % w >= x0 && i % w < x1) s += out[i * 4]! + out[i * 4 + 1]! + out[i * 4 + 2]!;
  return s;
}
const halves = (out: Uint8ClampedArray, w: number) => [sum(out, w, 0, w / 2), sum(out, w, w / 2, w)] as const;

describe('a sprite lit by the world', () => {
  const s = dome();

  it("lights the side turned to a light on the thing's left (the picture's right), and the mirror", () => {
    // The thing faces south, so its left is east.
    const [l1, r1] = halves(lightSprite(s, stand, world([torch(8, 2)])), s.w);
    expect(r1).toBeGreaterThan(l1 * 1.3);
    const [l2, r2] = halves(lightSprite(s, stand, world([torch(2, 2)])), s.w);
    expect(l2).toBeGreaterThan(r2 * 1.3);
    // Turned about, the same light is on its right.
    const [l3, r3] = halves(lightSprite(s, { ...stand, facing: { dx: 0, dy: -1 } }, world([torch(8, 2)])), s.w);
    expect(l3).toBeGreaterThan(r3);
  });

  it('takes no direct light from a flame behind rock, only the bounce from all round', () => {
    const bend = gridFromRows(['#########', '#.......#', '#######.#', '#######.#', '#.......#', '#########'], '#', 60);
    const at: SpriteStand = { x: 5.5, y: 4.5, z: 0.8, facing: { dx: 0, dy: -1 } };
    const o = world([torch(5, 1, { power: 900, radius: 8 })], { grid: bend, see: 5 });
    const i = 4 * bend.w + 5;
    expect(o.field.direct[i]).toBe(0);
    expect(o.field.bounce[i]).toBeGreaterThan(5);
    const out = lightSprite(s, at, o);
    expect(sum(out, s.w)).toBeGreaterThan(0);
    // No side is lit more than the other: the picture is its own mirror.
    for (let y = 0; y < s.h; y++) for (let x = 0; x < s.w; x++) for (let c = 0; c < 4; c++) expect(out[(y * s.w + x) * 4 + c]).toBe(out[(y * s.w + s.w - 1 - x) * 4 + c]);
  });

  it('draws a tile the sim calls dark black, but for the glint at its least', () => {
    const far = world([torch(1, 1, { power: 30, radius: 3 })]);
    expect(far.field.total[2 * g.w + 5]!).toBeLessThan(20);
    const out = lightSprite(s, stand, far);
    for (let i = 0; i < s.w * s.h; i++) {
      const rgb = out[i * 4]! + out[i * 4 + 1]! + out[i * 4 + 2]!;
      if (s.glint[i]) expect(rgb).toBeGreaterThan(30);
      else expect(rgb).toBe(0);
      expect(out[i * 4 + 3]).toBe(s.rgba[i * 4 + 3]);
    }
    // A brighter glint shows brighter; none shows nothing.
    expect(sum(lightSprite(s, stand, { ...far, glint: 0.4 }), s.w)).toBeGreaterThan(sum(out, s.w));
    expect(sum(lightSprite(s, stand, { ...far, glint: 0 }), s.w)).toBe(0);
    expect(sum(lightSprite({ ...s, glint: new Uint8Array(s.w * s.h) }, stand, far), s.w)).toBe(0);
  });

  it("never draws a dim lit tile under the layer's least light", () => {
    // Behind the thing and far off: almost nothing falls on its front.
    const o = world([torch(5, 1, { power: 140, radius: 4, flicker: 0.2 })]);
    const i = 2 * g.w + 5;
    expect(o.field.total[i]!).toBeGreaterThanOrEqual(20);
    const least = tileLight(g, o.field, o.lights, { see: 20, exposure: 600, floor: 0.3, shade: [0.5, 0.56, 0.7] });
    const out = lightSprite(s, stand, o);
    for (let p = 0; p < s.w * s.h; p++) {
      if (!s.rgba[p * 4 + 3]) continue;
      for (let c = 0; c < 3; c++) {
        const lin = (s.rgba[p * 4 + c]! / 255) ** 2.2 * least[i * TILE_FLOATS + 4 + c]!;
        const x = lin * 0.92;
        const screen = Math.round(255 * ((x * (2.51 * x + 0.03)) / (x * (2.43 * x + 0.59) + 0.14)) ** (1 / 2.2));
        expect(out[p * 4 + c]!).toBeGreaterThanOrEqual(screen);
      }
      expect(out[p * 4]! + out[p * 4 + 1]! + out[p * 4 + 2]!).toBeGreaterThan(0);
    }
  });

  it("takes the light's colour", () => {
    const grey = { ...s, rgba: Uint8ClampedArray.from(s.rgba, (v, i) => (i % 4 === 3 ? v : v && 140)) };
    const a = lightSprite(grey, stand, world([torch(5, 4)]));
    const b = lightSprite(grey, stand, world([torch(5, 4, { color: cold })]));
    const mid = (6 * s.w + 6) * 4;
    expect(a[mid]!).toBeGreaterThan(a[mid + 2]! + 20);
    expect(b[mid + 2]!).toBeGreaterThan(b[mid]! + 20);
  });

  it("scales with the flame's flicker, without working the light's reach out again", () => {
    const cache: ShareCache = new Map();
    const full = lightSprite(s, stand, world([torch(7, 3)], { cache }));
    const dim = lightSprite(s, stand, world([torch(7, 3, { flicker: 0.6 })], { cache }));
    expect(cache.size).toBe(1);
    expect(sum(dim, s.w)).toBeLessThan(sum(full, s.w));
    for (let i = 0; i < full.length; i++) expect(dim[i]!).toBeLessThanOrEqual(full[i]!);
  });

  it('gives a gloss a highlight that moves with the light', () => {
    const wet = dome(12, 1);
    const brightest = (out: Uint8ClampedArray) => {
      let best = -1;
      let at = 0;
      for (let i = 0; i < out.length / 4; i++) if (!wet.glint[i] && out[i * 4]! > best) [best, at] = [out[i * 4]!, i % wet.w];
      return at;
    };
    const fromLeft = lightSprite(wet, stand, world([torch(2, 3)]));
    const fromRight = lightSprite(wet, stand, world([torch(8, 3)]));
    expect(brightest(fromLeft)).toBeLessThan(wet.w / 2);
    expect(brightest(fromRight)).toBeGreaterThanOrEqual(wet.w / 2);
    // And the wet dome shines where the dry one doesn't.
    const dry = lightSprite(s, stand, world([torch(8, 3)]));
    expect(sum(fromRight, wet.w)).toBeGreaterThan(sum(dry, wet.w));
  });

  it('keeps transparent pixels transparent, and gives whole pixels of the same size', () => {
    const out = lightSprite(s, stand, world([torch(5, 3)]));
    expect(out).toBeInstanceOf(Uint8ClampedArray);
    expect(out.length).toBe(s.w * s.h * 4);
    for (let i = 0; i < s.w * s.h; i++) {
      expect(out[i * 4 + 3]).toBe(s.rgba[i * 4 + 3]);
      if (!s.rgba[i * 4 + 3]) expect([out[i * 4], out[i * 4 + 1], out[i * 4 + 2]]).toEqual([0, 0, 0]);
    }
  });

  it('gives the same picture for the same inputs', () => {
    const o = world([torch(3, 1), torch(7, 4, { color: cold, flicker: 0.9, z: 1.4 })]);
    expect(lightSprite(s, stand, o)).toEqual(lightSprite(s, stand, o));
  });

  it('never draws darker for more light', () => {
    const one = lightSprite(s, stand, world([torch(2, 1, { power: 300 })]));
    const two = lightSprite(s, stand, world([torch(2, 1, { power: 300 }), torch(8, 4, { color: cold, power: 300 })]));
    const stronger = lightSprite(s, stand, world([torch(2, 1, { power: 600 })]));
    for (let i = 0; i < one.length; i++) {
      expect(two[i]!).toBeGreaterThanOrEqual(one[i]!);
      expect(stronger[i]!).toBeGreaterThanOrEqual(one[i]!);
    }
  });
});

describe('metal: a light’s brightness without its tint', () => {
  const grey = (gloss = 0) => {
    const d = dome(12, gloss);
    return { ...d, rgba: Uint8ClampedArray.from(d.rgba, (v, i) => (i % 4 === 3 ? v : v && 140)) };
  };
  const marked = (sp: Sprite, k: number): Sprite => ({ ...sp, metal: Float32Array.from(sp.height, (v) => (v > 0 ? k : 0)) });
  const scenes = [world([torch(2, 3)]), world([torch(8, 3, { color: cold, flicker: 0.7 }), torch(5, 4)]), world([torch(1, 1, { power: 30, radius: 3 })])];
  const mid = (6 * 12 + 6) * 4;

  it('a sprite unmarked, or marked 0, lights exactly as before', () => {
    for (const o of scenes) {
      const plain = lightSprite(dome(12, 0.6), stand, o);
      expect(lightSprite(marked(dome(12, 0.6), 0), stand, o)).toEqual(plain);
      expect(lightSprite({ ...dome(12, 0.6), metal: new Uint8Array(144) }, stand, o)).toEqual(plain);
    }
  });

  it('in white light, metal draws exactly as anything else', () => {
    const white = world([torch(2, 3, { color: [1, 1, 1] }), torch(8, 2, { color: [1, 1, 1], flicker: 0.8 })]);
    expect(lightSprite(marked(dome(12, 0.8), 1), stand, white)).toEqual(lightSprite(dome(12, 0.8), stand, white));
  });

  it('takes a warm light as grey, about as bright; a little marking takes a little of the tint', () => {
    const o = world([torch(5, 4)]);
    const plain = lightSprite(grey(), stand, o);
    const steel = lightSprite(marked(grey(), 1), stand, o);
    const some = lightSprite(marked(grey(), 0.8), stand, o);
    const warmth = (out: Uint8ClampedArray) => out[mid]! - out[mid + 2]!;
    expect(warmth(plain)).toBeGreaterThan(40);
    expect(Math.abs(steel[mid]! - steel[mid + 1]!)).toBeLessThanOrEqual(1);
    expect(Math.abs(steel[mid]! - steel[mid + 2]!)).toBeLessThanOrEqual(1);
    expect(warmth(some)).toBeGreaterThan(warmth(steel));
    expect(warmth(some)).toBeLessThan(warmth(plain) / 2);
    // As bright to the eye: its brightness is the light's, not more or less.
    const luma = (out: Uint8ClampedArray) => 0.2126 * out[mid]! + 0.7152 * out[mid + 1]! + 0.0722 * out[mid + 2]!;
    expect(Math.abs(luma(steel) - luma(plain))).toBeLessThan(0.1 * luma(plain));
  });

  it('is brighter and dimmer as the light is, and its shine still moves with the light', () => {
    const near = lightSprite(marked(grey(), 0.8), stand, world([torch(5, 4)]));
    const dim = lightSprite(marked(grey(), 0.8), stand, world([torch(5, 4, { flicker: 0.5 })]));
    expect(sum(near, 12)).toBeGreaterThan(sum(dim, 12) * 1.2);
    const wet = marked(grey(1), 0.8);
    const brightest = (out: Uint8ClampedArray) => {
      let best = -1;
      let at = 0;
      for (let i = 0; i < out.length / 4; i++) if (!wet.glint[i] && out[i * 4]! > best) [best, at] = [out[i * 4]!, i % 12];
      return at;
    };
    expect(brightest(lightSprite(wet, stand, world([torch(2, 3)])))).toBeLessThan(6);
    expect(brightest(lightSprite(wet, stand, world([torch(8, 3)])))).toBeGreaterThanOrEqual(6);
  });

  it('keeps agreement: a dark tile black but the glint, the least light kept, and more light never darker', () => {
    const steel = marked(dome(), 0.8);
    const far = world([torch(1, 1, { power: 30, radius: 3 })]);
    const out = lightSprite(steel, stand, far);
    for (let i = 0; i < 144; i++) if (!steel.glint[i]) expect(out[i * 4]! + out[i * 4 + 1]! + out[i * 4 + 2]!).toBe(0);
    expect(lightSprite(steel, stand, far)).toEqual(lightSprite(dome(), stand, far));
    const o = world([torch(5, 1, { power: 140, radius: 4, flicker: 0.2 })]);
    const least = tileLight(g, o.field, o.lights, { see: 20, exposure: 600, floor: 0.3, shade: [0.5, 0.56, 0.7] });
    const lit = lightSprite(steel, stand, o);
    const i = 2 * g.w + 5;
    for (let p = 0; p < 144; p++) {
      if (!steel.rgba[p * 4 + 3]) continue;
      for (let c = 0; c < 3; c++) {
        const x = (steel.rgba[p * 4 + c]! / 255) ** 2.2 * least[i * TILE_FLOATS + 4 + c]! * 0.92;
        expect(lit[p * 4 + c]!).toBeGreaterThanOrEqual(Math.round(255 * ((x * (2.51 * x + 0.03)) / (x * (2.43 * x + 0.59) + 0.14)) ** (1 / 2.2)));
      }
    }
    const one = lightSprite(steel, stand, world([torch(2, 1, { power: 300 })]));
    const two = lightSprite(steel, stand, world([torch(2, 1, { power: 300 }), torch(8, 4, { color: cold, power: 300 })]));
    for (let k = 0; k < one.length; k++) expect(two[k]!).toBeGreaterThanOrEqual(one[k]!);
  });
});
