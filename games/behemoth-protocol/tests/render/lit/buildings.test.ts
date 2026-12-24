import { describe, expect, it, vi } from 'vitest';
import { litSheet, type LitPicture } from '../../../src/render/lit';
import { HEIGHTS } from '../../../src/render/lit/heights';
import { hashOf } from '../../../src/render/lit/old';
import { STRUCTURES, structuresOf, type StructureId } from '../../../src/content/structures';
import { FAMILY } from '../../../src/render/lit/terrain/buildings';
import { LOOKS, lookPalette } from '../../../src/render/looks';
import { frameName, sheetFrameNames } from '../../../src/render/views/tileFrames';

/** Houses and country buildings as lit pictures (render/lit/terrain/buildings.ts): what is particular to them. */

// The old art's measurements live beside its Phaser code; nothing here draws.
vi.mock('phaser', () => ({ default: { Textures: { CanvasTexture: class {} }, BlendModes: { ADD: 1 }, TintModes: { FILL: 1, MULTIPLY: 0 }, Scene: class {} } }));

/**
 * Stage 1's pictures (the house and the farmhouse, whole and damaged, in the temperate spring
 * look), each pinned as it was when the families were cut apart: the user passed them. Redraw one
 * on purpose and its line here is recorded again (the failure prints the new value).
 */
const STAGE1: Record<string, string> = {
  'tiles#s.house.0.0.0': '9c442bcf',
  'tiles#s.house.0.0.0.d': '15c89298',
  'tiles#s.house.1.0.0': '12a2fd55',
  'tiles#s.house.1.0.0.d': '60bd1ec8',
  'tiles#s.house.2.0.0': 'ab06deac',
  'tiles#s.house.2.0.0.d': 'adfb4b54',
  'tiles#s.house.3.0.0': 'c46460e1',
  'tiles#s.house.3.0.0.d': 'b6d27d62',
  'tiles#s.farmhouse.0.0.0': '25b25559',
  'tiles#s.farmhouse.0.0.0.d': '28bc254a',
  'tiles#s.farmhouse.1.0.0': 'b8ea7a6c',
  'tiles#s.farmhouse.1.0.0.d': '9c3db909',
};

const spring = litSheet('temperate', LOOKS.temperate.find((l) => l.id === 'spring')!);
const pin = (p: LitPicture) => hashOf(`${p.w}x${p.h}`, p.rgba, p.height, p.under);
const held = (sheet: typeof spring, name: string) => sheet.tiles.get(name.slice('tiles#'.length));

/** The colours a picture uses, each with how many pixels, most first. */
const tones = (pic: LitPicture) => {
  const count = new Map<string, number>();
  for (let i = 0; i < pic.w * pic.h; i++) if (pic.rgba[i * 4 + 3]! > 0) count.set(pic.rgba.slice(i * 4, i * 4 + 3).join(','), (count.get(pic.rgba.slice(i * 4, i * 4 + 3).join(',')) ?? 0) + 1);
  return [...count].sort((a, b) => b[1] - a[1]);
};

describe('houses as lit pictures', () => {
  it('holds stage 1’s pictures in the spring look, each byte for byte what it was', () => {
    expect(Object.fromEntries(Object.keys(STAGE1).map((name) => [name, held(spring, name) ? pin(held(spring, name)!) : 'missing']))).toEqual(STAGE1);
  });

  it('holds the house in its four styles and the farmhouse in its two, whole and damaged, in each temperate look', () => {
    for (const look of LOOKS.temperate) {
      const sheet = litSheet('temperate', look);
      for (const [id, styles] of [['house', 4], ['farmhouse', 2]] as const) {
        for (let style = 0; style < styles; style++) for (const d of [false, true]) expect(sheet.tiles.get(frameName.structure(id, style, 0, 0, d)), `${look.id} ${id} ${style} ${d}`).toBeDefined();
      }
      for (const name of Object.keys(STAGE1)) expect(held(sheet, name)!.height, `${look.id} ${name}`).toEqual(held(spring, name)!.height);
    }
  });

  it('keeps a roof its own pattern: its tiles, the courses marked on them, and the capping along its ridge, which is its highest line', () => {
    const roof = spring.tiles.get(frameName.structure('house', 0, 0, 0, false))!;
    const [tile, course, cap] = tones(roof).map(([c]) => c);
    expect(tones(roof)[2]![1]).toBeGreaterThanOrEqual(8);
    const capped = Array.from(roof.height).filter((_, i) => roof.rgba.slice(i * 4, i * 4 + 3).join(',') === cap);
    expect(Math.min(...capped)).toBeGreaterThan(HEIGHTS.building.ridge);
    expect([tile, course, cap].every((c) => c !== undefined)).toBe(true);
    expect(HEIGHTS.building.ridge).toBe(11);
  });

  it('stands solid on the ground: a roof has no open air under its eaves', () => {
    for (const name of Object.keys(STAGE1)) expect(held(spring, name)!.under, name).toBeUndefined();
  });
});

const BIOMES = Object.keys(LOOKS) as (keyof typeof LOOKS)[];
const KINDS: StructureId[] = ['house', 'flat', 'terrace', 'block', 'church', 'farmhouse', 'barn', 'silo', 'cabin', 'quonset', 'radome', 'adobe', 'courtyard', 'domed', 'waterTower'];
const PLAIN = ['building_intact0', 'building_intact1', 'building_damaged0', 'building_damaged1', 'building_destroyed', 'building_flattened'];
/** The family's frames in every biome and look, by name. */
const everywhere = BIOMES.flatMap((biome) => LOOKS[biome].map((look) => ({ biome, look, tiles: FAMILY.sheets!(biome, look, lookPalette(biome, look)).tiles! })));
const mine = (biome: (typeof BIOMES)[number]) => [...sheetFrameNames(biome).tiles].filter((n) => PLAIN.includes(n) || KINDS.some((k) => n.startsWith(`s.${k}.`)));
const kindOf = (name: string) => (name.startsWith('s.') ? (name.split('.')[1] as StructureId) : 'plain');
const top = (pic: LitPicture) => Math.max(...pic.height);

describe('every building in every biome and look', () => {
  it('has nothing pending, and a picture for every frame of its kinds', () => {
    expect(FAMILY.pending).toEqual([]);
    for (const { biome, look, tiles } of everywhere) {
      for (const name of mine(biome)) expect(tiles.get(name), `${biome} ${look.id} ${name}`).toBeDefined();
    }
    // the kinds each biome has are all drawn (nothing in `structuresOf` that is this family's is missing)
    expect(structuresOf('desert')).toContain('waterTower');
  });

  it('joins its tiles with no step in height along a cut', () => {
    // A building's own edges (a unit on a roof, a coping) step; a cut adds none: the largest step across any cut is no more than the largest inside a tile.
    for (const { biome, look, tiles } of everywhere) {
      for (const id of KINDS) {
        if (!structuresOf(biome).includes(id)) continue;
        const def = STRUCTURES[id];
        for (let style = 0; style < def.styles; style++) {
          for (const d of [false, true]) {
            let inside = 0;
            let across = 0;
            for (let dc = 0; dc < def.cols; dc++) {
              for (let dr = 0; dr < def.rows; dr++) {
                const a = tiles.get(frameName.structure(id, style, dc, dr, d))!;
                const right = dr + 1 < def.rows ? tiles.get(frameName.structure(id, style, dc, dr + 1, d)) : undefined;
                const above = dc + 1 < def.cols ? tiles.get(frameName.structure(id, style, dc + 1, dr, d)) : undefined;
                for (let y = 0; y < 16; y++) for (let x = 0; x < 15; x++) inside = Math.max(inside, Math.abs(a.height[y * 16 + x]! - a.height[y * 16 + x + 1]!), Math.abs(a.height[x * 16 + y]! - a.height[(x + 1) * 16 + y]!));
                for (let k = 0; k < 16; k++) {
                  if (right) across = Math.max(across, Math.abs(a.height[k * 16 + 15]! - right.height[k * 16]!));
                  if (above) across = Math.max(across, Math.abs(a.height[k]! - above.height[15 * 16 + k]!));
                }
              }
            }
            expect(across, `${biome} ${look.id} ${id} ${style} ${d}`).toBeLessThanOrEqual(inside + 1e-4);
          }
        }
      }
    }
  });

  it('stands a ridge over its eaves and a chimney over its ridge, and a spire over its tower', () => {
    const b = HEIGHTS.building;
    expect(b.ridge).toBeGreaterThan(b.eaves);
    expect(b.chimney).toBeGreaterThan(b.ridge);
    const c = HEIGHTS.church;
    expect(c.naveRidge).toBeGreaterThan(c.naveEaves);
    expect(c.transeptRidge).toBeGreaterThan(c.transeptEaves);
    expect(c.spire).toBeGreaterThan(c.towerEaves);
    expect(c.towerEaves).toBeGreaterThan(c.naveRidge);
    const cold = HEIGHTS.cold;
    expect(cold.cabinRidge).toBeGreaterThan(cold.cabinEaves);
    expect(cold.cabinChimney).toBeGreaterThan(cold.cabinRidge);
    expect(HEIGHTS.farm.barnProfile[0]).toBeGreaterThan(HEIGHTS.farm.barnProfile.at(-1)!);
  });

  it('stands what the sim calls tall over what it calls low', () => {
    const tallest = new Map<StructureId, number>();
    for (const { biome, tiles } of everywhere) {
      for (const name of mine(biome)) {
        const kind = kindOf(name);
        if (kind !== 'plain') tallest.set(kind, Math.max(tallest.get(kind) ?? 0, top(tiles.get(name)!)));
      }
    }
    const tall = KINDS.filter((k) => STRUCTURES[k].tall);
    const low = KINDS.filter((k) => !STRUCTURES[k].tall);
    expect(tall.sort()).toEqual(['church', 'domed', 'radome', 'silo']);
    for (const t of tall) for (const l of low) expect(tallest.get(t)!, `${t} over ${l}`).toBeGreaterThan(tallest.get(l)!);
  });

  it('is lower somewhere in a damaged building than whole, and never higher but by the debris on it', () => {
    for (const { biome, look, tiles } of everywhere) {
      for (const id of KINDS) {
        if (!structuresOf(biome).includes(id)) continue;
        const def = STRUCTURES[id];
        for (let style = 0; style < def.styles; style++) {
          let lowered = 0;
          for (let dc = 0; dc < def.cols; dc++) {
            for (let dr = 0; dr < def.rows; dr++) {
              const whole = tiles.get(frameName.structure(id, style, dc, dr, false))!;
              const hit = tiles.get(frameName.structure(id, style, dc, dr, true))!;
              for (let i = 0; i < whole.height.length; i++) {
                expect(hit.height[i]!, `${biome} ${look.id} ${id} ${style}`).toBeLessThanOrEqual(whole.height[i]! + 3 * HEIGHTS.building.debris + 1e-4);
                lowered = Math.max(lowered, whole.height[i]! - hit.height[i]!);
              }
            }
          }
          expect(lowered, `${biome} ${look.id} ${id} ${style} is blown in`).toBeGreaterThan(1);
        }
      }
      for (const [whole, hit] of [['building_intact0', 'building_damaged0'], ['building_intact1', 'building_damaged1']] as const) {
        expect(Math.max(...Array.from(tiles.get(whole)!.height, (z, i) => z - tiles.get(hit)!.height[i]!))).toBeGreaterThan(1);
      }
    }
  });

  it('has open air under the water tower only', () => {
    for (const { biome, tiles } of everywhere) {
      for (const name of mine(biome)) {
        const pic = tiles.get(name)!;
        if (kindOf(name) === 'waterTower') {
          expect(pic.under, name).toBeDefined();
          expect(Math.max(...pic.under!)).toBeGreaterThan(5);
          for (let i = 0; i < pic.height.length; i++) expect(pic.under![i]!).toBeLessThanOrEqual(Math.max(0, pic.height[i]! - 1));
        } else expect(pic.under, name).toBeUndefined();
      }
    }
  });

  it('keeps each roof two or more tones, and a kind three or more over its tiles', () => {
    for (const { biome, tiles } of everywhere) {
      for (const id of KINDS) {
        if (!structuresOf(biome).includes(id)) continue;
        const def = STRUCTURES[id];
        for (let style = 0; style < def.styles; style++) {
          const all = new Set<string>();
          for (let dc = 0; dc < def.cols; dc++) {
            for (let dr = 0; dr < def.rows; dr++) {
              const t = tones(tiles.get(frameName.structure(id, style, dc, dr, false))!);
              if (def.cols * def.rows === 1) expect(t.length, `${biome} ${id} ${style}`).toBeGreaterThanOrEqual(2);
              for (const [c] of t) all.add(c);
            }
          }
          expect(all.size, `${biome} ${id} ${style}`).toBeGreaterThanOrEqual(3);
        }
      }
    }
  });

  it('is the same bytes twice', () => {
    for (const { biome, look, tiles } of everywhere) {
      const again = FAMILY.sheets!(biome, look, lookPalette(biome, look)).tiles!;
      for (const [name, pic] of tiles) expect(pin(again.get(name)!), `${biome} ${look.id} ${name}`).toBe(pin(pic));
    }
  });
});
