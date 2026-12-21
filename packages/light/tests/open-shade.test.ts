// A light's shadow that can fade (`OpenLight.shade`, `OpenLine.shade`), on the CPU twin, and the proof that a frame
// which says nothing of it draws what it drew before it existed.
import { hashValue } from '@html-games/core';
import { describe, expect, it } from 'vitest';
import { type Heights, LIGHT_MAX, lightHeights, type LightUniforms, MAX_LIGHTS, MAX_LINES, type OpenLight, type OpenLine, type OpenScene, packLights, shadowCasters, spotCone } from '../src/webgl/open.ts';

const DEG = Math.PI / 180;

/** Flat ground with boxes standing on it, a world unit a pixel; heights 0 to 255 of `top`. */
function world(things: [number, number, number, number, number][]): (x: number, y: number) => number {
  return (x, y) => {
    for (const [x0, y0, x1, y1, v] of things) if (x >= x0 && x < x1 && y >= y0 && y < y1) return v;
    return 0;
  };
}
function cut(at: (x: number, y: number) => number, w: number, h: number): Heights {
  const data = new Uint8Array(w * h);
  for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) data[j * w + i] = at(i, j);
  return { w, h, data };
}

const W = 48;
const H = 36;
const area = { x: 0, y: 0, w: W, h: H };
const morning = { bearing: 100 * DEG, elevation: 25 * DEG, color: [1, 0.95, 0.85] as const, strength: 1, sky: [0.3, 0.32, 0.36] as const };
const moon = { bearing: 200 * DEG, elevation: -0.1, color: [0.6, 0.7, 1] as const, strength: 0.3, sky: [0.06, 0.06, 0.08] as const };
const base: OpenScene = { area, top: 51, sun: morning, casters: 8, least: 0.05, steps: 6, shadow: 0.85 };
const town = cut(world([[14, 10, 20, 16, 120], [26, 18, 30, 26, 200], [34, 8, 35, 9, 160], [8, 24, 12, 27, 60]]), W, H);

const flash: OpenLight = { x: 22.5, y: 14.5, z: 4, color: [1, 0.8, 0.5], strength: 2, reach: 30, shadows: true, add: 0.4 };
const lamp: OpenLight = { x: 32, y: 12, z: 3, color: [0.9, 0.9, 1], strength: 1, reach: 18, shadows: false };
const beam: OpenLine = { x0: 4, y0: 6, x1: 40, y1: 30, z: 5, color: [1, 0.3, 0.3], strength: 1.5, reach: 14, shadows: true, add: 0.3 };
const glowLine: OpenLine = { x0: 6, y0: 32, x1: 44, y1: 32, z: 2, color: [0.3, 1, 0.5], strength: 0.8, reach: 8, shadows: false };
const spotlight: OpenLight = { x: 8, y: 18, z: 6, color: [1, 1, 0.9], strength: 2.5, reach: 40, shadows: true, add: 0.2, spot: { bearing: 80 * DEG, spread: 50 * DEG, edge: 15 * DEG } };
const dimSpot: OpenLight = { x: 40, y: 30, z: 5, color: [1, 0.9, 0.7], strength: 1.2, reach: 25, shadows: false, spot: { bearing: 300 * DEG, spread: 40 * DEG, edge: 10 * DEG } };

/** A head on legs over the ground, a tank under it, open air between (the heights' green and blue). */
function legs(): Heights {
  const data = new Uint8Array(W * H);
  const under = new Uint8Array(W * H);
  const below = new Uint8Array(W * H);
  for (let y = 12; y < 22; y++) {
    for (let x = 18; x < 30; x++) {
      const k = y * W + x;
      const leg = (x === 18 || x === 29) && (y === 12 || y === 21);
      data[k] = 150;
      under[k] = leg ? 0 : 100;
      below[k] = leg ? 0 : x >= 22 && x < 26 && y >= 15 && y < 19 ? 40 : 0;
    }
  }
  return { w: W, h: H, data, under, below };
}

/** A gentle ramp with a box on it, in finer heights. */
function gentle(): Heights {
  const data = new Uint8Array(W * H);
  const fine = new Uint8Array(W * H);
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      const v = Math.round(Math.max(0, 20 - x / 3) * 256) + (x >= 20 && x < 24 && y >= 10 && y < 14 ? 40 * 256 : 0);
      data[y * W + x] = v >> 8;
      fine[y * W + x] = v & 0xff;
    }
  }
  return { w: W, h: H, data, fine };
}

/** A frame for each thing the twin does. */
const FRAMES: Record<string, { heights: Heights; scene: OpenScene }> = {
  sun: { heights: town, scene: base },
  lights: { heights: town, scene: { ...base, sun: moon, lights: [flash, lamp], lines: [beam, glowLine] } },
  spot: { heights: town, scene: { ...base, sun: moon, lights: [spotlight, dimSpot, flash] } },
  open: { heights: legs(), scene: { ...base, lights: [{ ...flash, x: 24, y: 24, z: 2 }], lines: [{ ...beam, z: 3 }] } },
  fine: { heights: gentle(), scene: { ...base, top: 255, sun: { ...morning, elevation: 15 * DEG }, lights: [{ ...flash, z: 60 }] } },
  // Five may throw shadows, three do: the strongest, and of the three the same strength, the first.
  cap: {
    heights: town,
    scene: {
      ...base, sun: moon, casters: 3,
      lights: [flash, { ...lamp, shadows: true }, { ...flash, x: 10, y: 8, strength: 1 }, { ...spotlight, strength: 1 }],
      lines: [beam],
    },
  },
  // Two world units a texel, the corner off the grid, a margin.
  scaled: {
    heights: town,
    scene: { ...base, area: { x: 13.3, y: -7.9, w: 2 * W, h: 2 * H }, margin: 4, lights: [{ ...flash, x: 50, y: 20, reach: 50 }], lines: [{ ...beam, x0: 20, y0: 10, x1: 80, y1: 60, reach: 20 }] },
  },
};

const LOOKS = ['stepped', 'soft'] as const;
const draw = (f: { heights: Heights; scene: OpenScene }, look: 'stepped' | 'soft', added: boolean) => lightHeights(f.heights, { ...f.scene, added }, look);

/**
 * Each frame's `lightHeights`, hashed (`hashValue`, FNV-1a), as the code gave them before `shade` existed: worked on
 * the package as it stood at 8d5542d, before anything under src/ was changed for it, and written in here by hand.
 */
const BEFORE: Record<string, string> = {
  'sun stepped': '2388317a',
  'sun stepped added': '7767a57a',
  'sun soft': 'c4ded248',
  'sun soft added': '5aad7548',
  'lights stepped': 'ef0a48c9',
  'lights stepped added': '2e83729e',
  'lights soft': 'c88df960',
  'lights soft added': 'e916a092',
  'spot stepped': 'f83ed36e',
  'spot stepped added': '24390de7',
  'spot soft': '17150ab5',
  'spot soft added': 'd8626e47',
  'open stepped': '800a0d8f',
  'open stepped added': 'e567b1ad',
  'open soft': '057ce149',
  'open soft added': 'b858e72f',
  'fine stepped': '8854d1e4',
  'fine stepped added': '159f9658',
  'fine soft': '058f8096',
  'fine soft added': '5e4de244',
  'cap stepped': '5942ca9e',
  'cap stepped added': 'a8203fba',
  'cap soft': 'dc8f923d',
  'cap soft added': '345eadad',
  'scaled stepped': '21d565fd',
  'scaled stepped added': 'fb187288',
  'scaled soft': 'abda08a7',
  'scaled soft added': 'c59c1939',
};

const each = (fn: (name: string, f: { heights: Heights; scene: OpenScene }, look: 'stepped' | 'soft', added: boolean) => void) => {
  for (const [name, f] of Object.entries(FRAMES)) for (const look of LOOKS) for (const added of [false, true]) fn(name, f, look, added);
};
/** The frame with `shade` set on every light and line. */
const shaded = (scene: OpenScene, shade: number): OpenScene => ({
  ...scene,
  lights: scene.lights?.map((l) => ({ ...l, shade })),
  lines: scene.lines?.map((l) => ({ ...l, shade })),
});
/** The frame with one of its lights (or, past them, lines) changed. */
const withOne = (scene: OpenScene, j: number, change: Partial<OpenLight & OpenLine>): OpenScene => {
  const n = scene.lights?.length ?? 0;
  return {
    ...scene,
    lights: scene.lights?.map((l, i) => (i === j ? { ...l, ...change } : l)),
    lines: scene.lines?.map((l, i) => (n + i === j ? { ...l, ...change } : l)),
  };
};
const bytes = (pic: Uint8ClampedArray) => Array.from(pic);

// About three quarters of a second a case here; the timeout is well over that for a slower runner.
describe('a frame that says nothing of shade draws what it drew before shade existed', { timeout: 20_000 }, () => {
  it('every frame, both looks, with the added light and without: the hashes taken before the change', () => {
    const now: Record<string, string> = {};
    each((name, f, look, added) => (now[`${name} ${look}${added ? ' added' : ''}`] = hashValue(draw(f, look, added))));
    expect(now).toEqual(BEFORE);
  });

  it('shade 1 on every light and line is the frame without it, byte for byte', () => {
    each((name, f, look, added) => {
      expect(bytes(draw({ ...f, scene: shaded(f.scene, 1) }, look, added)), `${name} ${look}`).toEqual(bytes(draw(f, look, added)));
    });
  });

  it('shade 0 on a light or a line is it with shadows false, byte for byte', () => {
    each((name, f, look, added) => {
      if (name === 'cap') return;
      const n = (f.scene.lights?.length ?? 0) + (f.scene.lines?.length ?? 0);
      for (let j = 0; j < n; j++) {
        const none = draw({ ...f, scene: withOne(f.scene, j, { shadows: false }) }, look, added);
        expect(bytes(draw({ ...f, scene: withOne(f.scene, j, { shade: 0 }) }, look, added)), `${name} ${look} ${j}`).toEqual(bytes(none));
      }
    });
  });

  it('held to 0 to 1: over 1 is 1, under 0 is 0', () => {
    const f = FRAMES.lights!;
    for (const look of LOOKS) {
      expect(bytes(draw({ ...f, scene: shaded(f.scene, 3) }, look, true))).toEqual(bytes(draw(f, look, true)));
      expect(bytes(draw({ ...f, scene: shaded(f.scene, -2) }, look, true))).toEqual(bytes(draw({ ...f, scene: shaded(f.scene, 0) }, look, true)));
    }
  });
});

describe('shade and the cap', () => {
  it('shadowCasters picks the same lights whatever their shade', () => {
    const list = [1, 5, 3, 9, 4, 5].map((strength, i) => ({ strength, shadows: i !== 3 }));
    const want = shadowCasters(list, 3);
    for (const shades of [[0, 0, 0, 0, 0, 0], [1, 0, 0.5, 1, 0, 0.2], [0.1, 0.9, 0, 0, 1, 1]]) {
      expect(shadowCasters(list.map((l, i) => ({ ...l, shade: shades[i] })), 3)).toEqual(want);
    }
  });

  it('a caster at shade 0 frees no place under the cap; one past the cap is unchanged by it', () => {
    const f = FRAMES.cap!;
    const throws = shadowCasters([...f.scene.lights!, ...f.scene.lines!], f.scene.casters);
    expect(throws).toEqual([true, true, false, false, true]);
    for (const look of LOOKS) {
      const shade0 = bytes(draw({ ...f, scene: withOne(f.scene, 0, { shade: 0 }) }, look, true));
      // The same as giving up its shadow and the place with it.
      expect(shade0).toEqual(bytes(draw({ ...f, scene: { ...withOne(f.scene, 0, { shadows: false }), casters: f.scene.casters - 1 } }, look, true)));
      // Not as giving up its shadow alone, which hands its place to the next.
      expect(shade0).not.toEqual(bytes(draw({ ...f, scene: withOne(f.scene, 0, { shadows: false }) }, look, true)));
      // The second flash, past the cap, is drawn the same whatever its shade.
      expect(bytes(draw({ ...f, scene: withOne(f.scene, 2, { shade: 0 }) }, look, true))).toEqual(bytes(draw(f, look, true)));
    }
  });
});

describe('a shadow of any depth', () => {
  const night = { ...moon, sky: [0.1, 0.1, 0.1] as const };
  const kinds: Record<string, OpenScene> = {
    'a placed light': { ...base, sun: night, lights: [flash] },
    'a spotlight': { ...base, sun: night, lights: [spotlight] },
    'a line': { ...base, sun: night, lines: [beam] },
  };
  const at = (scene: OpenScene, shade: number, look: 'stepped' | 'soft') => draw({ heights: town, scene: shaded(scene, shade) }, look, true);

  for (const [kind, scene] of Object.entries(kinds)) {
    for (const look of LOOKS) {
      it(`${kind}, ${look}: deeper as shade grows, never darker for less; half lies between none and all; unshaded ground the same`, () => {
        // Soft, every channel; stepped, the step of each pixel's brightest channel, which is what is stepped (the others
        // keep its hue, so within a step one can rise a level as the light's colour weighs less against the sky's; and a
        // step on a half byte encodes either side of it, as the doubles fall).
        const values = (pic: Uint8ClampedArray) => {
          const out: number[] = [];
          for (let i = 0; i < pic.length; i += 4) {
            if (look === 'soft') out.push(pic[i]!, pic[i + 1]!, pic[i + 2]!);
            else out.push(Math.round((Math.max(pic[i]!, pic[i + 1]!, pic[i + 2]!) / 255) * (i < pic.length / 2 ? LIGHT_MAX : 1) * base.steps));
          }
          return out;
        };
        const pics = [0, 0.25, 0.5, 0.75, 1].map((shade) => values(at(scene, shade, look)));
        const [none, , mid, , all] = pics as [number[], number[], number[], number[], number[]];
        const half = none.length / 2;
        let shadedLight = 0;
        let shadedAdded = 0;
        let between = 0;
        for (let i = 0; i < none.length; i++) {
          for (let k = 1; k < pics.length; k++) expect(pics[k]![i]!, `${i} at ${k}`).toBeLessThanOrEqual(pics[k - 1]![i]!);
          if (none[i] === all[i]) expect(mid[i]).toBe(all[i]);
          else {
            if (i < half) shadedLight++;
            else shadedAdded++;
            if (mid[i]! < none[i]! && mid[i]! > all[i]!) between++;
          }
        }
        // There is a shadow, in the light and in what it adds, and a half shadow strictly between at some of it.
        expect(shadedLight).toBeGreaterThan(20);
        expect(shadedAdded).toBeGreaterThan(20);
        expect(between).toBeGreaterThan(shadedLight / 4);
      });
    }
  }
});

describe('what the layer hands its shader', () => {
  /** The layer's packing as it stood before `shade` (open-layer.ts at 8d5542d, its lines copied here unchanged). */
  function before(f: OpenScene, s: number) {
    const lightAt = new Float32Array(MAX_LIGHTS * 4);
    const lightColor = new Float32Array(MAX_LIGHTS * 4);
    const lightAdd = new Float32Array(MAX_LIGHTS * 4);
    const lightSpot = new Float32Array(MAX_LIGHTS * 4);
    const lineAdd = new Float32Array(MAX_LINES * 4);
    const lineEnds = new Float32Array(MAX_LINES * 4);
    const lineMore = new Float32Array(MAX_LINES * 4);
    const lineColor = new Float32Array(MAX_LINES * 3);
    const lights = (f.lights ?? []).slice(0, MAX_LIGHTS);
    const lines = (f.lines ?? []).slice(0, MAX_LINES);
    const throws = shadowCasters([...lights, ...lines], f.casters);
    lights.forEach((l, i) => {
      lightAt.set([l.x / s, l.y / s, l.z / s, l.reach / s], i * 4);
      lightColor.set([l.color[0] * l.strength, l.color[1] * l.strength, l.color[2] * l.strength, throws[i] ? 1 : 0], i * 4);
      lightAdd.set([l.color[0], l.color[1], l.color[2], (l.add ?? 0) * l.strength], i * 4);
      lightSpot.set(l.spot ? spotCone(l.spot) : [0, 0, -2, -2], i * 4);
    });
    lines.forEach((l, i) => {
      lineEnds.set([l.x0 / s, l.y0 / s, l.x1 / s, l.y1 / s], i * 4);
      lineMore.set([l.z / s, l.reach / s, throws[lights.length + i] ? 1 : 0, 0], i * 4);
      lineColor.set([l.color[0] * l.strength, l.color[1] * l.strength, l.color[2] * l.strength], i * 3);
      lineAdd.set([l.color[0], l.color[1], l.color[2], (l.add ?? 0) * l.strength], i * 4);
    });
    return { counts: [lights.length, lines.length], uniforms: { lightAt, lightColor, lightAdd, lightSpot, lineEnds, lineMore, lineColor, lineAdd } };
  }
  const empty = (): LightUniforms => ({
    lightAt: new Float32Array(MAX_LIGHTS * 4),
    lightColor: new Float32Array(MAX_LIGHTS * 4),
    lightAdd: new Float32Array(MAX_LIGHTS * 4),
    lightSpot: new Float32Array(MAX_LIGHTS * 4),
    lineEnds: new Float32Array(MAX_LINES * 4),
    lineMore: new Float32Array(MAX_LINES * 4),
    lineColor: new Float32Array(MAX_LINES * 3),
    lineAdd: new Float32Array(MAX_LINES * 4),
  });
  const plain = (u: LightUniforms) => Object.fromEntries(Object.entries(u).map(([k, v]) => [k, Array.from(v as Float32Array)]));

  it('for a frame without shade, the numbers it handed before, every one', () => {
    // Every frame above, and one with more lights and lines than the layer takes.
    const many: OpenScene = { ...base, casters: 5, lights: Array.from({ length: 40 }, (_, i) => ({ ...flash, x: i, strength: 1 + (i % 7) })), lines: Array.from({ length: 10 }, (_, i) => ({ ...beam, y0: i, strength: 1 + (i % 3) })) };
    for (const { heights, scene } of [...Object.values(FRAMES), { heights: town, scene: many }]) {
      const s = scene.area.w / heights.w;
      const want = before(scene, s);
      const into = empty();
      expect(packLights(scene, s, into)).toEqual(want.counts);
      expect(plain(into)).toEqual(plain(want.uniforms));
    }
  });

  it('a caster\'s shade in the fourth number of its colour and the third of a line\'s more, held to 0 to 1; a light that throws none, 0', () => {
    const scene: OpenScene = {
      ...base, casters: 3,
      lights: [{ ...flash, shade: 0.5 }, { ...lamp, shade: 0.5 }, { ...flash, shade: 7 }, { ...flash, strength: 0.1, shade: 0.5 }],
      lines: [{ ...beam, shade: -1 }],
    };
    const into = empty();
    packLights(scene, 1, into);
    expect([0, 1, 2, 3].map((i) => into.lightColor[i * 4 + 3])).toEqual([0.5, 0, 1, 0]);
    expect(into.lineMore[2]).toBe(0);
  });
});
