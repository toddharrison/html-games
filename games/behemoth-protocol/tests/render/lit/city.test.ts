import { describe, expect, it, vi } from 'vitest';
import { HALL_STYLES, STRUCTURES, structuresOf, type StructureId } from '../../../src/content/structures';
import { LIGHT } from '../../../src/content/tuning';
import { type LitPicture } from '../../../src/render/lit';
import { HEIGHTS } from '../../../src/render/lit/heights';
import { hashOf } from '../../../src/render/lit/old';
import { FAMILY } from '../../../src/render/lit/terrain/city';
import { LOOKS, lookPalette } from '../../../src/render/looks';
import { frameName, sheetFrameNames } from '../../../src/render/views/tileFrames';

/** The city's big buildings and the works as lit pictures (render/lit/terrain/city.ts): what is particular to them. */

vi.mock('phaser', () => ({ default: { Textures: { CanvasTexture: class {} }, BlendModes: { ADD: 1 }, TintModes: { FILL: 1, MULTIPLY: 0 }, Scene: class {} } }));

const BIOMES = Object.keys(LOOKS) as (keyof typeof LOOKS)[];
const KINDS: StructureId[] = ['midrise', 'tower', 'capitol', 'office', 'garage', 'shops', 'stadium', 'gasStation', 'gasholder', 'warehouse', 'smokestack', 'coolingTower'];
const FACTORY = ['factory_intact0', 'factory_intact1', 'factory_damaged', 'factory_destroyed'];
const pin = (p: LitPicture) => hashOf(`${p.w}x${p.h}`, p.rgba, p.height, p.under);

const everywhere = BIOMES.flatMap((biome) => LOOKS[biome].map((look) => ({ biome, look, tiles: FAMILY.sheets!(biome, look, lookPalette(biome, look)).tiles! })));
const mine = (biome: (typeof BIOMES)[number]) => [...sheetFrameNames(biome).tiles].filter((n) => FACTORY.includes(n) || n.startsWith('h.') || KINDS.some((k) => n.startsWith(`s.${k}.`)));
const kindOf = (name: string) => (name.startsWith('s.') ? (name.split('.')[1] as StructureId) : name.startsWith('h.') ? 'hall' : 'factory');
const top = (pic: LitPicture) => Math.max(...pic.height);

/** The colours a picture uses, each with how many pixels, most first. */
const tones = (pic: LitPicture) => {
  const count = new Map<string, number>();
  for (let i = 0; i < pic.w * pic.h; i++) if (pic.rgba[i * 4 + 3]! > 0) count.set(pic.rgba.slice(i * 4, i * 4 + 3).join(','), (count.get(pic.rgba.slice(i * 4, i * 4 + 3).join(',')) ?? 0) + 1);
  return [...count].sort((a, b) => b[1] - a[1]);
};

/** Every building's tiles by kind, style, and state; and each hall's nine pieces. */
const groups = (tiles: ReadonlyMap<string, LitPicture>, biome: (typeof BIOMES)[number]) => {
  const out: { label: string; rows: number; cols: number; at: (c: number, r: number) => LitPicture }[] = [];
  for (const id of KINDS) {
    if (!structuresOf(biome).includes(id)) continue;
    const def = STRUCTURES[id];
    for (let style = 0; style < def.styles; style++) {
      for (const d of [false, true]) out.push({ label: `${id} ${style} ${d}`, cols: def.rows, rows: def.cols, at: (c, r) => tiles.get(frameName.structure(id, style, def.cols - 1 - r, c, d))! });
    }
  }
  for (let style = 0; style < HALL_STYLES; style++) for (const d of [false, true]) out.push({ label: `hall ${style} ${d}`, cols: 3, rows: 3, at: (c, r) => tiles.get(frameName.hall(style, c, r, d))! });
  return out;
};

describe('the city and the works as lit pictures', () => {
  it('has nothing pending, and a picture for every frame of its kinds, the halls, and the factory tiles', () => {
    expect(FAMILY.pending).toEqual([]);
    for (const { biome, look, tiles } of everywhere) {
      const names = mine(biome);
      expect(names.length).toBeGreaterThan(100);
      for (const name of names) expect(tiles.get(name), `${biome} ${look.id} ${name}`).toBeDefined();
    }
  });

  it('joins its tiles and a hall’s pieces with no step in height along a cut, and a hall’s middle repeats into itself', () => {
    for (const { biome, look, tiles } of everywhere) {
      for (const g of groups(tiles, biome)) {
        let inside = 0;
        let across = 0;
        for (let r = 0; r < g.rows; r++) {
          for (let c = 0; c < g.cols; c++) {
            const a = g.at(c, r);
            for (let y = 0; y < 16; y++) for (let x = 0; x < 15; x++) inside = Math.max(inside, Math.abs(a.height[y * 16 + x]! - a.height[y * 16 + x + 1]!), Math.abs(a.height[x * 16 + y]! - a.height[(x + 1) * 16 + y]!));
            if (c + 1 < g.cols) for (let k = 0; k < 16; k++) across = Math.max(across, Math.abs(a.height[k * 16 + 15]! - g.at(c + 1, r).height[k * 16]!));
            if (r + 1 < g.rows) for (let k = 0; k < 16; k++) across = Math.max(across, Math.abs(a.height[15 * 16 + k]! - g.at(c, r + 1).height[k]!));
          }
        }
        expect(across, `${biome} ${look.id} ${g.label}`).toBeLessThanOrEqual(inside + 1e-4);
      }
      // A hall bigger than three tiles repeats its middle pieces: each joins itself.
      for (let style = 0; style < HALL_STYLES; style++) {
        for (const d of [false, true]) {
          if (d) continue;
          const [mid, topEdge, leftEdge] = [tiles.get(frameName.hall(style, 1, 1, d))!, tiles.get(frameName.hall(style, 1, 0, d))!, tiles.get(frameName.hall(style, 0, 1, d))!];
          for (let k = 0; k < 16; k++) {
            expect(Math.abs(mid.height[k * 16 + 15]! - mid.height[k * 16]!), `hall ${style} mid across`).toBeLessThan(0.3);
            // (a sawtooth's drop from one crest to the next trough is its own step)
            expect(Math.abs(mid.height[15 * 16 + k]! - mid.height[k]!), `hall ${style} mid down`).toBeLessThanOrEqual(style === 0 ? HEIGHTS.hall.tooth + 1e-3 : 0.3);
            expect(Math.abs(topEdge.height[k * 16 + 15]! - topEdge.height[k * 16]!), `hall ${style} top edge`).toBeLessThan(0.3);
            expect(Math.abs(leftEdge.height[15 * 16 + k]! - leftEdge.height[k]!), `hall ${style} left edge`).toBeLessThanOrEqual(style === 0 ? HEIGHTS.hall.tooth + 1e-3 : 0.3);
          }
        }
      }
    }
  });

  it('keeps the kinds in their order: tower over midrise over shops; the stack and the cooling tower tall; the deck and shops low', () => {
    const tallest = new Map<string, number>();
    for (const { biome, tiles } of everywhere) {
      for (const name of mine(biome)) {
        const kind = kindOf(name);
        tallest.set(kind, Math.max(tallest.get(kind) ?? 0, top(tiles.get(name)!)));
      }
    }
    const t = (k: string) => tallest.get(k)!;
    expect(t('tower')).toBeGreaterThan(t('midrise'));
    expect(t('midrise')).toBeGreaterThan(t('shops'));
    for (const k of ['smokestack', 'coolingTower']) expect(t(k), k).toBeGreaterThan(t('midrise'));
    expect(t('smokestack')).toBeGreaterThan(t('coolingTower'));
    // The sim's tall kinds stand over 20, its low kinds under 19, as the country buildings' do.
    for (const k of KINDS) {
      if (STRUCTURES[k].tall) expect(t(k), k).toBeGreaterThan(20);
      else expect(t(k), k).toBeLessThan(19);
    }
    expect(KINDS.filter((k) => !STRUCTURES[k].tall).sort()).toEqual(['garage', 'gasStation', 'shops']);
    // A hall is a factory roof: higher than a house, lower than the city's blocks.
    expect(t('hall')).toBeGreaterThan(HEIGHTS.building.ridge);
    expect(t('hall')).toBeLessThan(t('midrise'));
  });

  it('stands nothing over the field’s top, and a roof’s plant on its roof', () => {
    for (const { biome, tiles } of everywhere) for (const name of mine(biome)) expect(top(tiles.get(name)!), name).toBeLessThanOrEqual(LIGHT.top);
    expect(HEIGHTS.works.smokestack.rim).toBeLessThanOrEqual(LIGHT.top);
    expect(HEIGHTS.skyline.midrise.machine).toBeGreaterThan(HEIGHTS.skyline.midrise.penthouse);
    expect(HEIGHTS.skyline.midrise.penthouse).toBeGreaterThan(HEIGHTS.skyline.midrise.roof);
    expect(HEIGHTS.skyline.tower.step3).toBeGreaterThan(HEIGHTS.skyline.tower.step2);
    expect(HEIGHTS.skyline.tower.step2).toBeGreaterThan(HEIGHTS.skyline.tower.step1);
    expect(HEIGHTS.skyline.tower.core).toBeGreaterThan(HEIGHTS.skyline.tower.slabA);
  });

  it('is lower somewhere in a damaged frame than in the whole one, and never higher but by the debris on it', { timeout: 20_000 }, () => {
    for (const { biome, look, tiles } of everywhere) {
      const wholes = groups(tiles, biome).filter((g) => g.label.endsWith('false'));
      for (const whole of wholes) {
        const hit = groups(tiles, biome).find((g) => g.label === whole.label.replace('false', 'true'))!;
        let lowered = 0;
        for (let r = 0; r < whole.rows; r++) {
          for (let c = 0; c < whole.cols; c++) {
            const [a, b] = [whole.at(c, r), hit.at(c, r)];
            for (let i = 0; i < a.height.length; i++) {
              expect(b.height[i]!, `${biome} ${look.id} ${whole.label}`).toBeLessThanOrEqual(a.height[i]! + 3 * HEIGHTS.building.debris + 1e-4);
              lowered = Math.max(lowered, a.height[i]! - b.height[i]!);
            }
          }
        }
        expect(lowered, `${biome} ${look.id} ${whole.label} is blown in`).toBeGreaterThan(1);
      }
      expect(Math.max(...Array.from(tiles.get('factory_intact0')!.height, (z, i) => z - tiles.get('factory_damaged')!.height[i]!))).toBeGreaterThan(1);
    }
  });

  it('has open air only under the gas station’s canopy and sign, never at their posts', () => {
    for (const { biome, tiles } of everywhere) {
      for (const name of mine(biome)) {
        const pic = tiles.get(name)!;
        if (kindOf(name) === 'gasStation') {
          expect(pic.under, name).toBeDefined();
          for (let i = 0; i < pic.height.length; i++) expect(pic.under![i]!).toBeLessThanOrEqual(Math.max(0, pic.height[i]! - 1));
        } else expect(pic.under, name).toBeUndefined();
      }
      if (!structuresOf(biome).includes('gasStation')) continue;
      const g = HEIGHTS.lowCity.gasStation;
      // Whole canopy: tile (dc 0, dr 0) is the forecourt's lower-left: the canopy covers its lower rows, posts at its corners.
      const bottom = tiles.get(frameName.structure('gasStation', 0, 0, 0, false))!;
      expect(Math.max(...bottom.under!)).toBeCloseTo(g.canopyUnder, 3);
      expect(bottom.under![(15 - 15 + 0) * 16 + 4]!, 'a post stands on the ground').toBe(0);
      expect(bottom.height[(15 - 15) * 16 + 4]!).toBeCloseTo(g.canopy, 3);
    }
  });

  it('draws the stadium’s bowl lower inside than at its rim, and the cooling tower open on top and the stack too', () => {
    const has = (id: StructureId) => everywhere.find((e) => structuresOf(e.biome).includes(id))!.tiles;
    const W = HEIGHTS.works;
    expect(W.stadium.rim).toBeGreaterThan(W.stadium.upper);
    expect(W.stadium.upper).toBeGreaterThan(W.stadium.middle);
    expect(W.stadium.middle).toBeGreaterThan(W.stadium.front);
    expect(W.stadium.front).toBeGreaterThan(W.stadium.pitch);
    const pitch = has('stadium').get(frameName.structure('stadium', 0, 1, 2, false))!;
    expect(pitch.height[0]).toBeCloseTo(W.stadium.pitch, 3);
    const rim = has('stadium').get(frameName.structure('stadium', 0, 1, 0, false))!;
    expect(rim.height[6]).toBeCloseTo(W.stadium.rim, 3);
    const cool = has('coolingTower').get(frameName.structure('coolingTower', 0, 1, 1, false))!;
    expect(cool.height[8 * 16 + 8]).toBeCloseTo(W.coolingTower.basin, 3);
    expect(top(has('coolingTower').get(frameName.structure('coolingTower', 0, 1, 0, false))!)).toBeCloseTo(W.coolingTower.rim, 3);
    const stack = has('smokestack').get(frameName.structure('smokestack', 0, 0, 0, false))!;
    expect(stack.height[7 * 16 + 7]).toBeCloseTo(W.smokestack.flue, 3);
    expect(top(stack)).toBeCloseTo(W.smokestack.rim, 3);
  });

  it('keeps each roof two or more tones, and a kind three or more over its tiles', () => {
    for (const { biome, tiles } of everywhere) {
      for (const g of groups(tiles, biome)) {
        if (g.label.endsWith('true')) continue;
        const all = new Set<string>();
        for (let r = 0; r < g.rows; r++) {
          for (let c = 0; c < g.cols; c++) {
            const t = tones(g.at(c, r));
            if (g.rows * g.cols === 1 || g.label.startsWith('hall')) expect(t.length, `${biome} ${g.label}`).toBeGreaterThanOrEqual(2);
            for (const [color] of t) all.add(color);
          }
        }
        expect(all.size, `${biome} ${g.label}`).toBeGreaterThanOrEqual(3);
      }
      for (const name of FACTORY) expect(tones(tiles.get(name)!).length, name).toBeGreaterThanOrEqual(3);
    }
  });

  it('is the same bytes twice', () => {
    for (const { biome, look, tiles } of everywhere) {
      const again = FAMILY.sheets!(biome, look, lookPalette(biome, look)).tiles!;
      for (const [name, pic] of tiles) expect(pin(again.get(name)!), `${biome} ${look.id} ${name}`).toBe(pin(pic));
    }
  });
});
