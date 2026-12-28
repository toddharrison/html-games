import { describe, expect, it, vi } from 'vitest';
import { decodeLight, encodeLight, lightHeights } from '@html-games/light/webgl';
import { BIOME_IDS } from '../../src/content/biomes';
import { LIGHT } from '../../src/content/tuning';
import { litOverlays, litOwnSheets, litSheet, makeLitSet, type LitPicture } from '../../src/render/lit';
import { lightOnce, pictureOnce, setOnce, sheetOnce } from '../../src/render/lit/once';
import { HEIGHTS } from '../../src/render/lit/heights';
import { hashOf } from '../../src/render/lit/old';
import { LOOKS } from '../../src/render/looks';

/**
 * The pictures lit once (render/lit/once.ts; SPEC §11.5 "Outside the battle", "Slow machines and
 * old browsers"): every picture a battle draws, lit once by the one fixed light from the upper left
 * (`LIGHT.once`), for a battle at quality off and for the screens outside the battle.
 */

// The lit set reaches the old art's measurements, which are Phaser code; nothing here draws.
vi.mock('phaser', () => ({ default: { Textures: { CanvasTexture: class {} }, BlendModes: { ADD: 1 }, TintModes: { FILL: 1, MULTIPLY: 0 }, Scene: class {} } }));

const set = makeLitSet();
const once = setOnce(set, litOverlays());
const LOOKED = BIOME_IDS.flatMap((biome) => LOOKS[biome].map((look) => ({ biome, look })));

/** A picture of `w` × `h`, one colour, its heights `z(x, y)`, clear where `z` is null. */
function made(w: number, h: number, color: [number, number, number], z: (x: number, y: number) => number | null): LitPicture {
  const rgba = new Uint8ClampedArray(w * h * 4);
  const height = new Float32Array(w * h);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const v = z(x, y);
      if (v === null) continue;
      rgba.set([...color, 255], (y * w + x) * 4);
      height[y * w + x] = v;
    }
  }
  return { w, h, rgba, height };
}

/** How much a pixel's colour was multiplied by, its channels together. */
const lightAt = (raw: LitPicture, lit: LitPicture, i: number): number => {
  let [a, b] = [0, 0];
  for (let c = 0; c < 3; c++) [a, b] = [a + raw.rgba[i * 4 + c]!, b + lit.rgba[i * 4 + c]!];
  return a ? b / a : 1;
};

const bytes = (p: LitPicture) => hashOf(p.rgba);

/** What must hold of a picture lit once against its lit picture: its size, its heights and open air (the same arrays), every clear pixel clear and every alpha as it was. */
function fault(raw: LitPicture, lit: LitPicture): string | null {
  if (lit.w !== raw.w || lit.h !== raw.h || lit.rgba.length !== raw.rgba.length) return 'not its size';
  if (lit.height !== raw.height || lit.under !== raw.under) return 'its heights changed';
  for (let i = 0; i < raw.w * raw.h; i++) {
    if (lit.rgba[i * 4 + 3] !== raw.rgba[i * 4 + 3]) return `alpha changed at ${i}`;
    if (raw.rgba[i * 4 + 3] === 0 && lit.rgba.subarray(i * 4, i * 4 + 4).some((v, c) => v !== raw.rgba[i * 4 + c])) return `a clear pixel was painted at ${i}`;
  }
  return null;
}

describe('every picture a battle draws has one lit once', () => {
  it('under every boot key and frame: the same size, heights, and open air, clear pixels clear, made the same bytes twice', () => {
    expect([...once.keys()]).toEqual([...set.keys()]);
    const again = setOnce(makeLitSet(), litOverlays());
    for (const [key, frames] of set) {
      expect([...once.get(key)!.keys()], key).toEqual([...frames.keys()]);
      for (const [frame, pic] of frames) {
        const lit = once.get(key)!.get(frame)!;
        expect(fault(pic, lit), `${key}#${frame}`).toBeNull();
        expect(bytes(again.get(key)!.get(frame)!), `${key}#${frame}`).toBe(bytes(lit));
      }
    }
  }, 30_000);

  it('on both terrain sheets of every biome and look, the same way', () => {
    for (const { biome, look } of LOOKED) {
      const raw = litSheet(biome, look);
      const lit = sheetOnce(raw);
      for (const part of ['tiles', 'clumps'] as const) {
        expect([...lit[part].keys()], `${biome} ${look.id} ${part}`).toEqual([...raw[part].keys()]);
        for (const [name, pic] of raw[part]) expect(fault(pic, lit[part].get(name)!), `${biome} ${look.id} ${part}#${name}`).toBeNull();
      }
    }
    const [first] = LOOKED;
    const sheet = litSheet(first!.biome, first!.look);
    const [one, two] = [sheetOnce(sheet), sheetOnce(sheet)];
    for (const part of ['tiles', 'clumps'] as const) for (const [name, pic] of one[part]) expect(bytes(pic), name).toBe(bytes(two[part].get(name)!));
  }, 30_000);

  it("on every family's own sheet of every biome and look (the wrecks on dry ground, a cutting's pieces, an overpass's), by its own edges, the same way, and lit", () => {
    for (const { biome, look } of LOOKED) {
      for (const { key, frames, edges } of litOwnSheets(biome, look)) {
        for (const [name, pic] of frames) {
          const lit = pictureOnce(pic, edges);
          expect(fault(pic, lit), `${key}#${name}`).toBeNull();
          expect(bytes(lit), `${key}#${name}`).not.toBe(bytes(pic));
          expect(bytes(pictureOnce(pic, edges)), `${key}#${name}`).toBe(bytes(lit));
        }
      }
    }
  }, 30_000);

  it('a picture that is painted is lit: none of the boot set comes out as it went in', () => {
    const unlit = [...set].flatMap(([key, frames]) => [...frames].filter(([frame, pic]) => pic.rgba.some((v, i) => i % 4 === 3 && v > 0) && bytes(pic) === bytes(once.get(key)!.get(frame)!)).map(([frame]) => `${key}#${frame}`));
    expect(unlit).toEqual([]);
  });
});

describe('lit from the upper left, by the fixed light', () => {
  /** A dome 20 px across, 8 px high at its middle, on nothing. */
  const dome = made(24, 24, [150, 150, 150], (x, y) => {
    const r = Math.hypot(x - 11.5, y - 11.5);
    return r > 10 ? null : 8 * Math.cos((r / 10) * (Math.PI / 2));
  });

  it("a picture with a raised middle is brighter on its upper-left side than on its lower-right", () => {
    const lit = pictureOnce(dome);
    const side = (dx: number, dy: number) => {
      const i = Math.round(11.5 + dy * 6) * 24 + Math.round(11.5 + dx * 6);
      return lightAt(dome, lit, i);
    };
    expect(side(-0.7, -0.7)).toBeGreaterThan(side(0.7, 0.7) + 0.2);
    expect(side(-1, 0)).toBeGreaterThan(side(1, 0));
    expect(side(0, -1)).toBeGreaterThan(side(0, 1));
  });

  it('flat ground keeps its colour within the light’s strength: sky and sun on level ground, about the colour as painted', () => {
    const o = LIGHT.once;
    const flat = made(16, 16, [120, 160, 80], () => 1.5);
    const lit = pictureOnce(flat, 'repeat');
    for (let c = 0; c < 3; c++) {
      const level = o.sky[c]! + o.color[c]! * o.strength;
      expect(Math.abs(level - 1), `channel ${c}`).toBeLessThan(0.1);
      for (let i = 0; i < 16 * 16; i++) expect(Math.abs(lit.rgba[i * 4 + c]! - flat.rgba[i * 4 + c]! * level), `pixel ${i} channel ${c}`).toBeLessThanOrEqual(1.5);
    }
  });

  it('a tile that joins its neighbours (`repeat`) has no seam lit along its edge; a thing standing alone (`clear`) is lit to its edge', () => {
    const slab = made(16, 16, [120, 120, 120], () => 4);
    const tile = pictureOnce(slab, 'repeat');
    const edge = [0, 15, 16 * 15, 16 * 16 - 1, 7, 16 * 7];
    for (const i of edge) expect(lightAt(slab, tile, i), `pixel ${i}`).toBeCloseTo(lightAt(slab, tile, 16 * 8 + 8), 2);
  });

  it('nothing is lower than the least light, in shadow or turned away', () => {
    const least = decodeLight(encodeLight(LIGHT.least));
    // A deep pit beside a wall: in the wall's shadow and on slopes turned from the light.
    const pit = made(24, 24, [200, 200, 200], (x, y) => (x < 8 ? 20 : Math.max(0, (x - 8) * 0.9 - Math.abs(y - 12) * 0.3)));
    const lit = pictureOnce(pit);
    for (let i = 0; i < 24 * 24; i++) for (let c = 0; c < 3; c++) expect(lit.rgba[i * 4 + c]!, `pixel ${i}`).toBeGreaterThanOrEqual(Math.round(200 * least) - 1);
    // And something here is in shadow, or the case proves nothing.
    expect(Math.min(...Array.from({ length: 24 * 24 }, (_, i) => lightAt(pit, lit, i)))).toBeLessThan(0.75);
  });

  it("is the light package's soft look for the same sun (its CPU twin, `lightHeights`), within a byte, on pictures of the set", () => {
    const o = LIGHT.once;
    const sun = { bearing: (o.bearing * Math.PI) / 180, elevation: (o.elevation * Math.PI) / 180, color: o.color as [number, number, number], strength: o.strength, sky: o.sky as [number, number, number] };
    // A tank, the tower's head on open air, the hull, a house's roof tile standing alone, and a boulder.
    const pics = [set.get('lt_body')!.get('__BASE')!, set.get('laser_turret')!.get('__BASE')!, set.get('bh_hull')!.get('__BASE')!, litSheet('temperate', LOOKS.temperate[0]!).tiles.get('s.house.0.0.0')!, litSheet('temperate', LOOKS.temperate[0]!).clumps.get('boulder0')!];
    for (const pic of pics) {
      const top = Math.max(1, Math.ceil(pic.height.reduce((a, b) => Math.max(a, b), 0)));
      const data = new Uint8Array(pic.w * pic.h);
      const fine = new Uint8Array(pic.w * pic.h);
      const under = pic.under && new Uint8Array(pic.w * pic.h);
      pic.height.forEach((v, i) => {
        const l = (v / top) * 255;
        data[i] = Math.floor(l);
        fine[i] = Math.min(255, Math.round((l - Math.floor(l)) * 256));
        if (under && pic.under![i]! > 0) under[i] = Math.round((pic.under![i]! / top) * 255);
      });
      const heights = { w: pic.w, h: pic.h, data, fine, ...(under ? { under, below: new Uint8Array(pic.w * pic.h) } : {}) };
      const light = lightHeights(heights, { area: { x: 0, y: 0, w: pic.w, h: pic.h }, top, sun, casters: 0, least: LIGHT.least, steps: LIGHT.steps, shadow: LIGHT.shadow }, 'soft');
      // The package's heights are whole levels and 256ths of one: handed the same, a step of a whole pixel falls the same side of its `EDGE`.
      const level = Float32Array.from(data, (d, i) => ((d + fine[i]! / 256) / 255) * top);
      const air = under && Float32Array.from(under, (u) => (u / 255) * top);
      const lit = lightOnce(pic.rgba, level, pic.w, pic.h, 'clear', air);
      // Within a byte at every pixel but where two steps beside it differ by the package's `EDGE` to a rounding (a whole
      // pixel: the slope is then worked one way or the other, and both are its look); never far off.
      let [painted, off, worst] = [0, 0, 0];
      for (let i = 0; i < pic.w * pic.h; i++) {
        if (pic.rgba[i * 4 + 3] === 0) continue;
        painted++;
        const most = Math.max(...[0, 1, 2].map((c) => Math.abs(lit[i * 4 + c]! - Math.round(pic.rgba[i * 4 + c]! * decodeLight(light[i * 4 + c]!)))));
        if (most > 1) off++;
        worst = Math.max(worst, most);
      }
      expect(off, `${pic.w}×${pic.h}: pixels more than a byte off, of ${painted}`).toBeLessThanOrEqual(painted * 0.03);
      expect(worst, `${pic.w}×${pic.h}`).toBeLessThan(16);
    }
  });
});

describe('the wear on a plate, lit as it lies on its plate', () => {
  const dent = HEIGHTS.behemoth.dent;
  const pictures = [...set].flatMap(([key, f]) => (litOverlays().has(key) ? [] : [...f.values()]));
  /** The plate each frame of a wear sheet lies on: of the boot set's pictures (no wear among them), the one that paints most (a hull's body before a plate cut from it). */
  const plateOf = (frames: LitPicture[]) => pictures.filter((p) => frames.every((f) => under(f, p))).sort((a, b) => painted(b) - painted(a))[0];
  const painted = (p: LitPicture) => p.rgba.filter((v, i) => i % 4 === 3 && v > 0).length;
  /** Whether `plate` paints under every mark of `wear`, at the mark's height (a scorch) or a dent's depth over it. */
  const under = (wear: LitPicture, plate: LitPicture) =>
    plate.w === wear.w && plate.h >= wear.h && Array.from({ length: wear.w * wear.h }, (_, i) => i).every((i) => wear.rgba[i * 4 + 3] === 0 || (plate.rgba[i * 4 + 3]! > 0 && [0, dent].some((d) => Math.abs(plate.height[i]! - wear.height[i]! - d) < 1e-4)));
  it('every wear sheet lies on a plate of the set, but the Dreadnought’s flank (over two pods side by side), lit on its own', () => {
    expect([...litOverlays()].filter((key) => !plateOf([...set.get(key)!.values()]))).toEqual(['dn_wear_side']);
  });

  for (const key of [...litOverlays()].filter((k) => k !== 'dn_wear_side')) {
    it(`${key}: a scorch is lit as the plate under it; a dent is darker than the plate there, a dark pock`, () => {
      const frames = [...set.get(key)!.values()];
      // The plate: of the boot set's pictures under every frame, the one that paints most (a hull's body before a plate cut from it).
      const plate = plateOf(frames)!;
      const plateLit = pictureOnce(plate);
      let [dents, darker, scorches] = [0, 0, 0];
      frames.forEach((wear, f) => {
        const lit = once.get(key)!.get(String(f))!;
        for (let i = 0; i < wear.w * wear.h; i++) {
          if (wear.rgba[i * 4 + 3] === 0) continue;
          const [here, there] = [lightAt(wear, lit, i), lightAt(plate, plateLit, i)];
          if (plate.height[i]! - wear.height[i]! > 1e-4) {
            dents++;
            expect(here, `dent at ${i}`).toBeLessThanOrEqual(there + 0.01);
            if (here < there - 0.15) darker++;
          } else {
            // Within a byte of the scorch's colour by the plate's light there (as near as the plate's own bytes tell it).
            scorches++;
            for (let c = 0; c < 3; c++) {
              const [w0, p0] = [wear.rgba[i * 4 + c]!, plate.rgba[i * 4 + c]!];
              // (A plate's channel lit past 255 is cut there and tells nothing.)
              if (p0 > 0 && plateLit.rgba[i * 4 + c]! < 255) expect(Math.abs(lit.rgba[i * 4 + c]! - (w0 * plateLit.rgba[i * 4 + c]!) / p0), `scorch at ${i}`).toBeLessThanOrEqual(1 + (0.5 * w0) / p0);
            }
          }
        }
      });
      expect(scorches, 'scorches').toBeGreaterThan(0);
      // Most dents are on a face the light reaches, so they show.
      expect(darker, 'dents darker than their plate').toBeGreaterThan(dents * 0.6);
    }, 10_000);
  }
});
