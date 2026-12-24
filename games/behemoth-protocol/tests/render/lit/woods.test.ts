import { describe, expect, it, vi } from 'vitest';
import { BIOME_IDS } from '../../../src/content/biomes';
import { TREE_IDS, TREES, type TreeId } from '../../../src/content/structures';
import { litSheet, type LitPicture } from '../../../src/render/lit';
import { matches } from '../../../src/render/lit/family';
import { HEIGHTS } from '../../../src/render/lit/heights';
import { hashOf, oldPicture, oldSheets } from '../../../src/render/lit/old';
import { FAMILY } from '../../../src/render/lit/terrain/woods';
import { rgbaOf } from '../../../src/render/lit/picture';
import { LOOKS, lookPalette } from '../../../src/render/looks';
import { SOFT_FRAMES, softFrame } from '../../../src/render/views/softEdges';
import { frameName, sheetFrameNames } from '../../../src/render/views/tileFrames';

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

/** The woods' old pictures (the family's whole inventory, as its `pending` list was before it was emptied). */
const WOODS = ['clumps#clump*', 'clumps#hedge*', 'clumps#t.*', 'tiles#forest_*', 'tiles#hedge_floor*', 'tiles#lawn', 'tiles#farm*'];
const EVERY = BIOME_IDS.flatMap((biome) => LOOKS[biome].map((look) => ({ biome, look })));
/** The family's own frames for a biome and look, made afresh, as `held` reads them. */
const own = (biome: (typeof BIOME_IDS)[number], look: (typeof EVERY)[number]['look']) => {
  const s = FAMILY.sheets!(biome, look, lookPalette(biome, look));
  return { tiles: s.tiles ?? new Map<string, LitPicture>(), clumps: s.clumps ?? new Map<string, LitPicture>() };
};
const top = (pic: LitPicture) => Math.max(...pic.height);
const count = (pic: LitPicture, color: string) => tones(pic).find(([c]) => c === rgbaOf(color).slice(0, 3).join(','))?.[1] ?? 0;
const T = HEIGHTS.trees;

describe('woods, hedges, crops, and lawns in every biome and look', () => {
  it('leaves nothing pending: every woods frame of both sheets has a picture, in every biome and look', () => {
    expect(FAMILY.pending).toEqual([]);
    for (const { biome, look } of EVERY) {
      const sheet = own(biome, look);
      const names = sheetFrameNames(biome);
      for (const kind of ['tiles', 'clumps'] as const) {
        for (const name of names[kind]) if (WOODS.some((w) => matches(w, kind, name))) expect(sheet[kind].get(name), `${biome} ${look.id} ${kind}#${name}`).toBeDefined();
      }
      // Nothing more than its own.
      for (const kind of ['tiles', 'clumps'] as const) for (const name of sheet[kind].keys()) expect(WOODS.some((w) => matches(w, kind, name)), name).toBe(true);
    }
  });

  it('cuts each rounded floor from its whole frame, at the corners the old one has cut', () => {
    for (const biome of BIOME_IDS) {
      const look = LOOKS[biome][0]!;
      const [sheet, old] = [own(biome, look), oldSheets(biome, look)];
      for (const name of SOFT_FRAMES.filter((n) => n.startsWith('forest') || n.startsWith('hedge'))) {
        const whole = sheet.tiles.get(name)!;
        for (let mask = 1; mask < 16; mask++) {
          const [cut, was] = [sheet.tiles.get(softFrame(name, mask))!, oldPicture(old.tiles, softFrame(name, mask))!];
          for (let i = 0; i < cut.w * cut.h; i++) {
            const at = `${biome} ${softFrame(name, mask)} pixel ${i}`;
            expect(cut.rgba[i * 4 + 3] === 0, at).toBe(was.rgba[i * 4 + 3] === 0);
            if (cut.rgba[i * 4 + 3] === 0) continue;
            expect([...cut.rgba.slice(i * 4, i * 4 + 4), cut.height[i]], at).toEqual([...whole.rgba.slice(i * 4, i * 4 + 4), whole.height[i]]);
          }
        }
      }
    }
  });

  it('stands each species in its own range, in every biome and look', () => {
    const range: Record<TreeId, readonly [number, number]> = {
      broadleaf: [T.broadleaf - T.vary - T.leaf, T.broadleaf + T.vary + T.leaf + T.tuft + T.snow],
      // A cone's apex falls between pixels, so its highest pixel stands up to a pixel and a half under it.
      conifer: [T.conifer - T.vary - T.leaf - 1.5, T.conifer + T.vary + T.leaf + T.tuft + T.snow],
      birch: [T.birch - T.vary - T.leaf, T.birch + T.vary + T.leaf + T.tuft + T.snow],
      palm: [T.palm - 1.5, T.palm],
      scrub: [T.scrub - T.scrubVary - T.leaf, T.scrub + T.scrubVary + T.leaf + T.tuft],
      dead: [T.dead, T.dead + T.snow],
    };
    for (const { biome, look } of EVERY) {
      const sheet = own(biome, look);
      for (const species of TREE_IDS) {
        for (let v = 0; v < 2; v++) {
          const h = top(sheet.clumps.get(frameName.tree(species, v))!);
          expect(h, `${biome} ${look.id} ${species} ${v}`).toBeGreaterThanOrEqual(range[species][0]);
          expect(h, `${biome} ${look.id} ${species} ${v}`).toBeLessThanOrEqual(range[species][1] + 1e-4);
        }
      }
      // A hedge is a low wall, under any tree but scrub; a palm's fronds arch down from its heart.
      for (const name of ['hedge0', 'hedge1']) expect(top(sheet.clumps.get(name)!), name).toBeLessThanOrEqual(HEIGHTS.hedges.top + T.leaf + T.tuft + T.snow);
    }
  });

  it('makes a conifer a cone and a broadleaf a dome: falling steadily from its peak, or flat on top', () => {
    /** How far a crown falls from 1 px to 3 px round its peak (the highest 3×3 mean): a cone falls steadily, a dome is flat on top. */
    const fall = (pic: LitPicture) => {
      const at = (x: number, y: number) => (x < 0 || y < 0 || x >= pic.w || y >= pic.h ? 0 : pic.height[y * pic.w + x]!);
      let [px, py, best] = [0, 0, -1];
      for (let y = 1; y < pic.h - 1; y++) {
        for (let x = 1; x < pic.w - 1; x++) {
          let sum = 0;
          for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++) sum += at(x + i, y + j);
          if (sum > best) [px, py, best] = [x, y, sum];
        }
      }
      const ring = (d: number) => {
        const all: number[] = [];
        for (let y = 0; y < pic.h; y++) for (let x = 0; x < pic.w; x++) if (Math.abs(Math.hypot(x - px, y - py) - d) < 0.5) all.push(at(x, y));
        return all.reduce((a, b) => a + b, 0) / all.length;
      };
      return ring(1) - ring(3);
    };
    for (const biome of BIOME_IDS) {
      const sheet = own(biome, LOOKS[biome][0]!);
      for (let v = 0; v < 2; v++) {
        expect(fall(sheet.clumps.get(frameName.tree('conifer', v))!), `${biome} conifer ${v}`).toBeGreaterThan(3);
        expect(fall(sheet.clumps.get(frameName.tree('broadleaf', v))!), `${biome} broadleaf ${v}`).toBeLessThan(2.2);
      }
    }
  });

  it('keeps a crown’s three tones in every look (pale top, body, dark join; a birch’s crowns stand apart, its pale trunks between), and lays snow on the arctic’s by its look', () => {
    for (const { biome, look } of EVERY) {
      const [sheet, pal] = [own(biome, look), lookPalette(biome, look)];
      const crowned: [string, readonly string[]][] = [
        ['clump0', [pal.canopyLight, pal.canopy, pal.canopyShadow]],
        ['clump1', [pal.canopyLight, pal.canopy, pal.canopyShadow]],
        ['hedge0', [pal.canopyHi, pal.canopyLight, pal.canopyShadow]],
        ['hedge1', [pal.canopyHi, pal.canopyLight, pal.canopyShadow]],
      ];
      for (let v = 0; v < 2; v++) {
        crowned.push([frameName.tree('broadleaf', v), [pal.canopyLight, pal.canopy, pal.canopyShadow]]);
        crowned.push([frameName.tree('conifer', v), [pal.pineHi, pal.pine, pal.pineDark]]);
        crowned.push([frameName.tree('birch', v), [pal.birchHi, pal.birch, pal.bark]]);
      }
      for (const [name, colors] of crowned) for (const c of colors) expect(count(sheet.clumps.get(name)!, c), `${biome} ${look.id} ${name} ${c}`).toBeGreaterThanOrEqual(3);
      const snow = count(sheet.clumps.get(frameName.tree('conifer', 0))!, pal.grassLight);
      if (biome === 'arctic') expect(snow, look.id).toBeGreaterThan(5);
      else expect(snow, `${biome} ${look.id}`).toBe(0);
    }
    const snowOn = (id: string) => {
      const look = LOOKS.arctic.find((l) => l.id === id)!;
      return count(own('arctic', look).clumps.get(frameName.tree('conifer', 0))!, lookPalette('arctic', look).grassLight);
    };
    expect(snowOn('deepSnow')).toBeGreaterThan(snowOn('windswept'));
    expect(snowOn('windswept')).toBeGreaterThan(snowOn('thaw'));
  });

  it('stands a burnt wood lower than a whole one, a blown-up one lower, and one run over lower still', () => {
    for (const { biome, look } of EVERY) {
      const sheet = own(biome, look);
      const whole = Math.min(top(sheet.clumps.get('clump0')!), top(sheet.clumps.get('clump1')!));
      const burnt = top(sheet.clumps.get('clump_damaged')!);
      const blown = Math.max(...['forest_destroyed', 'forest_destroyed1'].map((n) => top(sheet.tiles.get(n)!)));
      const flat = Math.max(...['forest_flattened', 'forest_flattened1', 'forest_flattened2', 'forest_flattened3', 'farm_flattened'].map((n) => top(sheet.tiles.get(n)!)));
      expect(burnt, `${biome} ${look.id}`).toBeLessThan(whole);
      expect(blown, `${biome} ${look.id}`).toBeLessThan(burnt);
      expect(flat, `${biome} ${look.id}`).toBeLessThan(blown);
    }
  });

  it('lays a lawn level and a floor flat, and stands crops a pixel or two in their rows', () => {
    for (const { biome, look } of EVERY) {
      const sheet = own(biome, look);
      const lawn = sheet.tiles.get('lawn')!;
      expect(new Set(lawn.height), `${biome} ${look.id}`).toEqual(new Set([0]));
      for (let i = 0; i < lawn.w * lawn.h; i++) expect(lawn.rgba[i * 4 + 3]).toBe(255);
      for (const name of ['forest_floor', 'hedge_floor']) expect(top(sheet.tiles.get(name)!), name).toBeLessThan(1);
      for (const name of ['farm0', 'farm1']) {
        const farm = sheet.tiles.get(name)!;
        const rows = [0, 0];
        for (let y = 0; y < farm.h; y++) for (let x = 0; x < farm.w; x++) if (farm.height[y * farm.w + x]! > 0) rows[y % 4 < 2 ? 0 : 1]!++;
        expect(rows[1], `${biome} ${look.id} ${name}: nothing stands in the furrows`).toBe(0);
        expect(rows[0], `${biome} ${look.id} ${name}: the rows stand`).toBeGreaterThan(farm.w * 7);
        expect(top(farm)).toBeGreaterThanOrEqual(1);
        expect(top(farm)).toBeLessThanOrEqual(2.5);
      }
    }
  });

  it('makes the same bytes twice', () => {
    for (const { biome, look } of [EVERY[3]!, EVERY[9]!, EVERY[12]!]) {
      const [a, b] = [own(biome, look), own(biome, look)];
      for (const kind of ['tiles', 'clumps'] as const) for (const [name, pic] of a[kind]) expect(pin(b[kind].get(name)!), `${biome} ${name}`).toBe(pin(pic));
    }
  });
});
