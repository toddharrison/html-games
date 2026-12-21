import { describe, expect, it, vi } from 'vitest';
import { TREES, type TreeId } from '../../../src/content/structures';
import { litSheet, type LitPicture } from '../../../src/render/lit';
import { hashOf } from '../../../src/render/lit/old';
import { rgbaOf } from '../../../src/render/lit/picture';
import { LOOKS, lookPalette } from '../../../src/render/looks';
import { frameName } from '../../../src/render/tileFrames';

/** Woods as lit pictures (render/lit/terrain/woods.ts): what is particular to them. */

// The old art's measurements live beside its Phaser code; nothing here draws.
vi.mock('phaser', () => ({ default: { Textures: { CanvasTexture: class {} }, BlendModes: { ADD: 1 }, TintModes: { FILL: 1, MULTIPLY: 0 }, Scene: class {} } }));

/**
 * Stage 1's pictures (the temperate wood, in the spring look), each pinned as it was when the
 * families were cut apart: the user passed them. Redraw one on purpose and its line here is
 * recorded again (the failure prints the new value). `tiles#` and `clumps#` are the two sheets.
 */
const STAGE1: Record<string, string> = {
  'tiles#forest_flattened': '8e074994',
  'tiles#forest_flattened1': 'b9cdc52a',
  'tiles#forest_flattened2': '160f3caa',
  'tiles#forest_flattened3': '1bcfeb8b',
  'clumps#clump0': '6c8b25ba',
  'clumps#clump1': 'ba8b0ebd',
  'clumps#clump_damaged': '2eb85cb8',
  'clumps#t.broadleaf.0': '6686d1fe',
  'clumps#t.broadleaf.1': '7560a1a6',
  'clumps#t.conifer.0': '8cb919eb',
  'clumps#t.conifer.1': '40c97b3a',
  'clumps#t.birch.0': '1341da52',
  'clumps#t.birch.1': '2947d69d',
};

const TEMPERATE = LOOKS.temperate;
const spring = litSheet('temperate', TEMPERATE.find((l) => l.id === 'spring')!);
const pin = (p: LitPicture) => hashOf(`${p.w}x${p.h}`, p.rgba, p.height, p.under);
const held = (sheet: typeof spring, name: string) => sheet[name.startsWith('tiles#') ? 'tiles' : 'clumps'].get(name.slice(name.indexOf('#') + 1));

/** The colours a picture uses, each with how many pixels, most first. */
const tones = (pic: LitPicture) => {
  const count = new Map<string, number>();
  for (let i = 0; i < pic.w * pic.h; i++) if (pic.rgba[i * 4 + 3]! > 0) count.set(pic.rgba.slice(i * 4, i * 4 + 3).join(','), (count.get(pic.rgba.slice(i * 4, i * 4 + 3).join(',')) ?? 0) + 1);
  return [...count].sort((a, b) => b[1] - a[1]);
};
/** How unlike the two halves of a picture are in brightness, either side of a line through its middle: 0 when alike. */
const lean = (pic: LitPicture) => {
  const sum = [0, 0];
  const n = [0, 0];
  for (let y = 0; y < pic.h; y++) {
    for (let x = 0; x < pic.w; x++) {
      const i = (y * pic.w + x) * 4;
      if (pic.rgba[i + 3] === 0) continue;
      const side = x + y < (pic.w + pic.h) / 2 ? 0 : 1;
      sum[side]! += pic.rgba[i]! + pic.rgba[i + 1]! + pic.rgba[i + 2]!;
      n[side]!++;
    }
  }
  return Math.abs(sum[0]! / n[0]! - sum[1]! / n[1]!) / 3;
};

describe('woods as lit pictures', () => {
  it('holds stage 1’s pictures in the spring look, each byte for byte what it was', () => {
    expect(Object.fromEntries(Object.keys(STAGE1).map((name) => [name, held(spring, name) ? pin(held(spring, name)!) : 'missing']))).toEqual(STAGE1);
  });

  it('holds every species a temperate wood grows, both ways, the clumps, the burnt clump, and trees run over', () => {
    const clumps = ['clump0', 'clump1', 'clump_damaged'];
    for (const species of Object.keys(TREES.temperate) as TreeId[]) for (let v = 0; v < 2; v++) clumps.push(frameName.tree(species, v));
    for (const name of clumps) expect(spring.clumps.get(name), name).toBeDefined();
    for (const name of ['forest_flattened', 'forest_flattened1', 'forest_flattened2', 'forest_flattened3']) expect(spring.tiles.get(name), name).toBeDefined();
  });

  it('offers them in each temperate look, the same shapes coloured from that look’s palette', () => {
    for (const look of TEMPERATE) {
      const sheet = litSheet('temperate', look);
      const pal = lookPalette('temperate', look);
      for (const name of Object.keys(STAGE1)) {
        const [pic, was] = [held(sheet, name)!, held(spring, name)!];
        expect(pic, `${look.id} ${name}`).toBeDefined();
        expect(pic.height, `${look.id} ${name}`).toEqual(was.height);
      }
      // A broadleaf crown is mostly the look's own leaf colour.
      expect(tones(sheet.clumps.get('clump0')!)[0]![0], look.id).toBe(rgbaOf(pal.canopy).slice(0, 3).join(','));
    }
    // Autumn's leaves are not spring's.
    expect(tones(litSheet('temperate', TEMPERATE.find((l) => l.id === 'autumn')!).clumps.get('clump0')!)[0]![0]).not.toBe(tones(spring.clumps.get('clump0')!)[0]![0]);
  });

  it('keeps crowns and crushed crowns their own patterns: leaves, pale tops, and the dark between crowns, leaning no way', () => {
    for (const name of ['clump0', 'clump1', frameName.tree('broadleaf', 0), frameName.tree('conifer', 0), frameName.tree('birch', 0)]) {
      const wood = spring.clumps.get(name)!;
      expect(tones(wood).length, name).toBeGreaterThanOrEqual(3);
      expect(tones(wood)[2]![1], name).toBeGreaterThanOrEqual(4);
      expect(lean(wood), name).toBeLessThan(8);
    }
    expect(tones(spring.tiles.get('forest_flattened')!).length).toBeGreaterThanOrEqual(5);
  });

  it('stands a crown solid to the ground: no open air under any of stage 1’s', () => {
    for (const name of Object.keys(STAGE1)) expect(held(spring, name)!.under, name).toBeUndefined();
  });
});
