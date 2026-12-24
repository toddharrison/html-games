import { describe, expect, it, vi } from 'vitest';
import { BIOME_IDS } from '../../../src/content/biomes';
import type { LitPicture } from '../../../src/render/lit';
import { matches } from '../../../src/render/lit/family';
import { HEIGHTS } from '../../../src/render/lit/heights';
import { oldPicture, oldSheets } from '../../../src/render/lit/old';
import { rgbaOf } from '../../../src/render/lit/picture';
import { FAMILY } from '../../../src/render/lit/terrain/ground';
import { LOOKS, lookPalette } from '../../../src/render/looks';
import { PAL } from '../../../src/render/palette';
import { softFrame } from '../../../src/render/views/softEdges';
import { sheetFrameNames } from '../../../src/render/views/tileFrames';

/** The ground's own tiles as lit pictures (render/lit/terrain/ground.ts): water, shallows, ice, thin ice, wadi, and glass. */

// The old art's measurements live beside its Phaser code; nothing here draws.
vi.mock('phaser', () => ({ default: { Textures: { CanvasTexture: class {} }, BlendModes: { ADD: 1 }, TintModes: { FILL: 1, MULTIPLY: 0 }, Scene: class {} } }));

/** The family's old pictures (its whole inventory, as its `pending` list was before it was emptied). */
const GROUND = ['tiles#water*', 'tiles#shallows*', 'tiles#ice*', 'tiles#thinIce_*', 'tiles#wadi*', 'tiles#glass*'];
const EVERY = BIOME_IDS.flatMap((biome) => LOOKS[biome].map((look) => ({ biome, look })));
const own = (biome: (typeof BIOME_IDS)[number], look: (typeof EVERY)[number]['look']) => FAMILY.sheets!(biome, look, lookPalette(biome, look)).tiles!;
const hex = (rgba: Uint8ClampedArray, i: number) => `#${[rgba[i * 4]!, rgba[i * 4 + 1]!, rgba[i * 4 + 2]!].map((n) => n.toString(16).padStart(2, '0')).join('')}`;
const L = HEIGHTS.groundLevel;

describe('the ground’s own tiles in every biome and look', () => {
  it('leaves nothing pending: every frame of its kinds has a picture, and it has no other', () => {
    expect(FAMILY.pending).toEqual([]);
    for (const { biome, look } of EVERY) {
      const tiles = own(biome, look);
      for (const name of sheetFrameNames(biome).tiles) if (GROUND.some((g) => matches(g, 'tiles', name))) expect(tiles.get(name), `${biome} ${look.id} ${name}`).toBeDefined();
      for (const name of tiles.keys()) expect(GROUND.some((g) => matches(g, 'tiles', name)), name).toBe(true);
    }
  });

  it('is the old frame pixel for pixel, cut at the same rounded corners, with only its painted glints taken out', { timeout: 20_000 }, () => {
    for (const { biome, look } of EVERY) {
      const [tiles, old, pal] = [own(biome, look), oldSheets(biome, look), lookPalette(biome, look)];
      // A glint was the ice's or the glass's pale streak, or a lit pebble in a wadi's bed.
      const glints = new Set([PAL.iceHi, PAL.glassHi, pal.stoneHi]);
      for (const [name, pic] of tiles) {
        const was = oldPicture(old.tiles, name)!;
        let changed = 0;
        for (let i = 0; i < pic.w * pic.h; i++) {
          expect(pic.rgba[i * 4 + 3], `${biome} ${look.id} ${name} pixel ${i}`).toBe(was.rgba[i * 4 + 3]);
          if (pic.rgba[i * 4 + 3] === 0 || hex(pic.rgba, i) === hex(was.rgba, i)) continue;
          changed++;
          expect(glints.has(hex(was.rgba, i)), `${biome} ${look.id} ${name} pixel ${i}: ${hex(was.rgba, i)} became ${hex(pic.rgba, i)}`).toBe(true);
          expect(glints.has(hex(pic.rgba, i)), `${biome} ${look.id} ${name} pixel ${i}`).toBe(false);
        }
        if (/^(ice|glass)/.test(name) && !name.includes('.r')) expect(changed, `${biome} ${look.id} ${name}`).toBeGreaterThan(0);
      }
    }
  });

  it('lies level: water, shallows, ice, a wadi, and glass at the painted ground’s height under them, thin ice a sheet over the water but where it is holed', () => {
    for (const { biome, look } of EVERY) {
      const pal = lookPalette(biome, look);
      for (const [name, pic] of own(biome, look)) {
        const levels = new Set<number>();
        for (let i = 0; i < pic.w * pic.h; i++) {
          if (pic.rgba[i * 4 + 3] === 0) continue;
          // A hole in thin ice is open water, at the water's level.
          if (name.startsWith('thinIce') && hex(pic.rgba, i) === pal.waterDeep) expect(pic.height[i]).toBe(0);
          else levels.add(pic.height[i]!);
        }
        expect([...levels], `${biome} ${look.id} ${name}`).toEqual([name.startsWith('thinIce') ? Math.fround(L.thinIce) : 0]);
        expect(pic.under, name).toBeUndefined();
      }
    }
  });

  it('stands both frames of each pair a tile flips between the same: the ripples move, the water does not', () => {
    for (const { biome, look } of EVERY) {
      const tiles = own(biome, look);
      for (const [a, b] of [['water0', 'water1'], ['shallows0', 'shallows1']] as const) {
        expect(tiles.get(a)!.height, `${biome} ${look.id} ${a}`).toEqual(tiles.get(b)!.height);
        // The ripples are in the colours: the two frames differ there.
        expect(tiles.get(a)!.rgba).not.toEqual(tiles.get(b)!.rgba);
      }
    }
  });

  it('cuts each rounded frame from its whole one, at the corners the old one has cut', () => {
    const tiles = own('arctic', LOOKS.arctic[0]!);
    for (const name of ['ice0', 'ice1', 'thinIce_intact', 'thinIce_damaged']) {
      const whole = tiles.get(name)!;
      for (let mask = 1; mask < 16; mask++) {
        const cut = tiles.get(softFrame(name, mask))!;
        for (let i = 0; i < cut.w * cut.h; i++) {
          if (cut.rgba[i * 4 + 3] === 0) continue;
          expect(cut.rgba.slice(i * 4, i * 4 + 4)).toEqual(whole.rgba.slice(i * 4, i * 4 + 4));
          expect(cut.height[i]).toBe(whole.height[i]);
        }
      }
    }
  });

  it('keeps each surface its own pattern: bubbles in ice, cracks in thin ice, pebbles in a wadi, flecks in glass', () => {
    const arctic = own('arctic', LOOKS.arctic[0]!);
    const count = (pic: LitPicture, color: string) => {
      let n = 0;
      for (let i = 0; i < pic.w * pic.h; i++) if (pic.rgba.slice(i * 4, i * 4 + 3).join() === rgbaOf(color).slice(0, 3).join()) n++;
      return n;
    };
    expect(count(arctic.get('ice0')!, PAL.iceDark)).toBeGreaterThan(5);
    expect(count(arctic.get('thinIce_damaged')!, PAL.iceCrack)).toBeGreaterThan(3);
    const desert = LOOKS.desert[0]!;
    expect(count(own('desert', desert).get('wadi1')!, lookPalette('desert', desert).stone)).toBeGreaterThan(5);
    expect(count(own('wasteland', LOOKS.wasteland[0]!).get('glass0')!, PAL.glassDark)).toBeGreaterThan(5);
  });

  it('is the same bytes made twice', () => {
    const look = LOOKS.arctic[1]!;
    const [a, b] = [own('arctic', look), own('arctic', look)];
    for (const [name, pic] of a) {
      expect(pic.rgba, name).toEqual(b.get(name)!.rgba);
      expect(pic.height, name).toEqual(b.get(name)!.height);
    }
  });
});
