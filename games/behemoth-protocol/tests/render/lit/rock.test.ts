import Phaser from 'phaser';
import { describe, expect, it, vi } from 'vitest';
import { LightPilot } from '../../../src/render/light/pilot';
import { LIT_ROCKS, litPicture, litSheet, makeLitSet, type LitPicture } from '../../../src/render/lit';
import { HEIGHTS } from '../../../src/render/lit/heights';
import { hashOf } from '../../../src/render/lit/old';
import { LOOKS } from '../../../src/render/looks';

/** Rock as lit pictures (render/lit/terrain/rock.ts): what is particular to it, and how the light pilot hands the stones out. */

// The old art's measurements live beside its Phaser code; nothing here draws.
vi.mock('phaser', () => ({ default: { Textures: { CanvasTexture: class {} }, BlendModes: { ADD: 1 }, TintModes: { FILL: 1, MULTIPLY: 0 }, Scene: class {} } }));

/**
 * Stage 1's pictures (the six stones, the old sheet's two rock frames and the rubble in the
 * temperate spring look), each pinned as it was when the families were cut apart. Redraw one on
 * purpose and its line here is recorded again (the failure prints the new value).
 */
const STAGE1: Record<string, string> = {
  'lit_rocks#0': 'e28c135f',
  'lit_rocks#1': '9bf27685',
  'lit_rocks#2': '5bbc19ec',
  'lit_rocks#3': '33e5eba1',
  'lit_rocks#4': 'e1bdb8ee',
  'lit_rocks#5': '2521f536',
  'tiles#rock_rubble': '49ac7ac4',
  'clumps#boulder0': 'e28c135f',
  'clumps#boulder1': '9bf27685',
};

const spring = litSheet('temperate', LOOKS.temperate.find((l) => l.id === 'spring')!);
const pin = (p: LitPicture) => hashOf(`${p.w}x${p.h}`, p.rgba, p.height, p.under);
const held = (name: string) => (name.startsWith('tiles#') ? spring.tiles.get(name.slice(6)) : name.startsWith('clumps#') ? spring.clumps.get(name.slice(7)) : litPicture(...(name.split('#') as [string, string])));
const top = (pic: LitPicture) => pic.height.reduce((a, b) => Math.max(a, b), 0);

/** The colours a picture uses, each with how many pixels, most first. */
const tones = (pic: LitPicture) => {
  const count = new Map<string, number>();
  for (let i = 0; i < pic.w * pic.h; i++) if (pic.rgba[i * 4 + 3]! > 0) count.set(pic.rgba.slice(i * 4, i * 4 + 3).join(','), (count.get(pic.rgba.slice(i * 4, i * 4 + 3).join(',')) ?? 0) + 1);
  return [...count].sort((a, b) => b[1] - a[1]);
};

const rocks = [...makeLitSet().get(LIT_ROCKS)!.values()];

describe('rock as lit pictures', () => {
  it('holds stage 1’s pictures, each byte for byte what it was', () => {
    expect(Object.fromEntries(Object.keys(STAGE1).map((name) => [name, held(name) ? pin(held(name)!) : 'missing']))).toEqual(STAGE1);
  });

  it("lays an outcrop from six stone pictures, the first two under the old sheet's two frames", () => {
    expect(rocks.length).toBe(6);
    expect(pin(spring.clumps.get('boulder0')!)).toBe(pin(rocks[0]!));
    expect(pin(spring.clumps.get('boulder1')!)).toBe(pin(rocks[1]!));
    // No two alike.
    expect(new Set(rocks.map((r) => r.rgba.join(','))).size).toBe(rocks.length);
  });

  it('offers the rock frames and the rubble in each temperate look, the same shapes', () => {
    for (const look of LOOKS.temperate) {
      const sheet = litSheet('temperate', look);
      for (const name of ['boulder0', 'boulder1']) expect(sheet.clumps.get(name)!.height, `${look.id} ${name}`).toEqual(spring.clumps.get(name)!.height);
      expect(sheet.tiles.get('rock_rubble')!.height, look.id).toEqual(spring.tiles.get('rock_rubble')!.height);
    }
  });

  it('keeps a rock its own pattern: faces in three tones, each a fair share of it, and dark seams', () => {
    for (const [i, rock] of rocks.entries()) {
      const share = tones(rock).map(([, n]) => n / tones(rock).reduce((a, [, m]) => a + m, 0));
      // Three tones of stone and the seams: none of the four a speckle, none of them most of the rock.
      expect(share.length, `rock ${i}`).toBeGreaterThanOrEqual(4);
      expect(share[0]!, `rock ${i}`).toBeLessThan(0.6);
      expect(share[2]!, `rock ${i}`).toBeGreaterThan(0.1);
      expect(share[3]!, `rock ${i}`).toBeGreaterThan(0.03);
      // Big faces: a third of the rock or more lies in runs of one tone five pixels long or longer (of the old cobbled rock, a tenth).
      let [long, n] = [0, 0];
      for (let y = 0; y < rock.h; y++) {
        for (let x = 0, run = 0; x <= rock.w; x++) {
          const same = x > 0 && x < rock.w && rock.rgba[(y * rock.w + x) * 4 + 3]! > 0 && [0, 1, 2].every((c) => rock.rgba[(y * rock.w + x) * 4 + c] === rock.rgba[(y * rock.w + x - 1) * 4 + c]);
          if (same) run++;
          else {
            if (run + 1 >= 5) long += run + 1;
            run = 0;
          }
          if (x < rock.w && rock.rgba[(y * rock.w + x) * 4 + 3]! > 0) n++;
        }
      }
      expect(long / n, `rock ${i}`).toBeGreaterThan(0.35);
    }
  });

  it('cuts a rock from flat faces that meet with no step: a low sun gives a face one tone and a ridge no rim of glare', () => {
    const R = HEIGHTS.rock;
    for (const [i, rock] of rocks.entries()) {
      const z = (x: number, y: number) => (x >= 0 && y >= 0 && x < rock.w && y < rock.h ? rock.height[y * rock.w + x]! : 0);
      let [flat, n] = [0, 0];
      for (let y = 0; y < rock.h; y++) {
        for (let x = 0; x < rock.w; x++) {
          if (z(x, y) === 0) continue;
          // Stone to stone, never more than the steepest face and a seam's cut apart.
          for (const [dx, dy] of [[1, 0], [0, 1]] as const) if (z(x + dx, y + dy) > 0) expect(Math.abs(z(x + dx, y + dy) - z(x, y)), `rock ${i} at ${x},${y}`).toBeLessThanOrEqual(R.slope[1] + R.seam + 1e-4);
          // Along a face the height changes by the same amount every pixel: so it does for near half the rock or more (the rest is ridges and seams).
          if (z(x - 1, y) === 0 || z(x + 1, y) === 0) continue;
          n++;
          if (Math.abs(z(x - 1, y) - 2 * z(x, y) + z(x + 1, y)) < 1e-4) flat++;
        }
      }
      expect(flat / n, `rock ${i}`).toBeGreaterThan(0.45);
      // Low and gentle: its foot at the edge height, its top not three pixels over that.
      expect(top(rock), `rock ${i}`).toBeLessThan(R.edge + 3);
      expect(top(rock), `rock ${i}`).toBeGreaterThan(R.edge + 1);
    }
  });

  it('stands solid on the ground: no open air under any of it', () => {
    for (const name of Object.keys(STAGE1)) expect(held(name)!.under, name).toBeUndefined();
  });

  /** A canvas texture as far as the pilot reads one: its frames by name, and what was put on it. */
  class Texture extends (Phaser.Textures.CanvasTexture as unknown as new () => object) {
    /** By name as Phaser keeps them: a numbered frame answers to its number and to its digits alike. */
    readonly frames = new Map<string, { name: string | number; cutX: number; cutY: number; cutWidth: number; cutHeight: number; texture: Texture }>();
    puts = 0;
    constructor(readonly key: string) {
      super();
    }
    add(name: string | number, _source: number, x: number, y: number, w: number, h: number) {
      const frame = { name, cutX: x, cutY: y, cutWidth: w, cutHeight: h, texture: this };
      this.frames.set(String(name), frame);
      return frame;
    }
    has = (name: string | number) => this.frames.has(String(name));
    get = (name: string | number) => this.frames.get(String(name))!;
    getContext = () => ({ putImageData: () => this.puts++ });
    refresh = () => this;
  }

  it('the pilot lays the lit frames over whichever sheets a battle has made, in any look, and gives each lit rock tile one of the six stones', () => {
    vi.stubGlobal('ImageData', class {});
    const made = new Map<string, Texture>();
    const sheet = (key: string, frames: [name: string | number, w: number, h: number][]) => {
      const tex = new Texture(key);
      frames.forEach(([name, w, h], i) => tex.add(name, 0, i * 32, 0, w, h));
      made.set(key, tex);
      return tex;
    };
    const textures = {
      exists: (key: string) => made.has(key),
      get: (key: string) => made.get(key)!,
      createCanvas: (key: string) => sheet(key, []),
    } as unknown as Phaser.Textures.TextureManager;
    // A summer battle's overlay sheet (a rock, a wood, a car no family has drawn), a desert's, and a boot sheet with numbered frames.
    const summer = sheet('clumps_temperate_summer', [['boulder0', 22, 22], ['boulder1', 22, 22], ['clump0', 22, 22], ['c.v.0.0', 22, 22]]);
    const desert = sheet('clumps_desert_paleSand', [['boulder0', 22, 22]]);
    const tread = sheet('bh_tread', [[0, 64, 11], [1, 64, 11], [2, 64, 11], [3, 64, 11]]);
    const pilot = new LightPilot({} as HTMLCanvasElement, {} as never, 'soft');
    const stands = (tex: Texture, name: string | number) => pilot.heightsOf(tex.get(name) as unknown as Phaser.Textures.Frame);
    pilot.swap(textures);
    expect(summer.puts).toBe(3);
    expect(stands(summer, 'boulder0')?.pic).toBe(litSheet('temperate', LOOKS.temperate.find((l) => l.id === 'summer')!).clumps.get('boulder0'));
    expect(stands(summer, 'c.v.0.0')).toBeUndefined();
    expect(desert.puts).toBe(0);
    expect(stands(desert, 'boulder0')).toBeUndefined();
    expect(tread.puts).toBe(4);
    // Done once: a second pass puts nothing more.
    pilot.swap(textures);
    expect(summer.puts + tread.puts).toBe(7);
    // The stones' own sheet, one frame a stone.
    const stones = made.get(LIT_ROCKS)!;
    expect(stones.frames.size).toBe(6);

    /** A tile's overlay image at a place: what `vary` set it to, if anything. */
    const image = (tex: Texture, name: string | number, x: number, y: number) => {
      const o = { type: 'Image', x, y, rotation: 0, scaleX: 1, scaleY: 1, frame: tex.get(name) as unknown as Phaser.Textures.Frame, set: null as null | [string, string], flip: false };
      return Object.assign(o, { setTexture: (key: string, frame: string) => (o.set = [key, frame]), setFlipY: (flip: boolean) => (o.flip = flip) });
    };
    const used = new Set<string>();
    for (let i = 0; i < 60; i++) {
      const o = image(summer, i % 2 ? 'boulder0' : 'boulder1', 16 * (i % 10), 16 * Math.floor(i / 10));
      pilot.vary(o);
      expect(o.set?.[0], `tile ${i}`).toBe(LIT_ROCKS);
      used.add(`${o.set![1]}${o.flip ? ' turned' : ''}`);
    }
    // Every stone, and most of the twelve ways one can lie.
    expect(new Set([...used].map((u) => u[0])).size).toBe(6);
    expect(used.size).toBeGreaterThanOrEqual(9);
    // A rock with no lit picture (the desert's), a wood, and a numbered frame are left as they are.
    for (const o of [image(desert, 'boulder0', 0, 0), image(summer, 'clump0', 0, 0), image(tread, 2, 0, 0)]) {
      pilot.vary(o);
      expect(o.set).toBeNull();
    }
    vi.unstubAllGlobals();
  });
});
