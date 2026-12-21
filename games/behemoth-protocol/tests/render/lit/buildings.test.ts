import { describe, expect, it, vi } from 'vitest';
import { litSheet, type LitPicture } from '../../../src/render/lit';
import { HEIGHTS } from '../../../src/render/lit/heights';
import { hashOf } from '../../../src/render/lit/old';
import { LOOKS } from '../../../src/render/looks';
import { frameName } from '../../../src/render/tileFrames';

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
