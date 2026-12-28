import { describe, expect, it, vi } from 'vitest';
import { BIOME_IDS } from '../../../src/content/biomes';
import { ROAD_STYLES } from '../../../src/content/structures';
import type { LitPicture } from '../../../src/render/lit';
import { matches } from '../../../src/render/lit/family';
import { HEIGHTS } from '../../../src/render/lit/heights';
import { hashOf, oldPicture, oldSheets } from '../../../src/render/lit/old';
import { rgbaOf } from '../../../src/render/lit/picture';
import { FAMILY, wreckSheet, wrecksFor } from '../../../src/render/lit/terrain/roads';
import { LOOKS, lookPalette } from '../../../src/render/looks';
import { frameName, sheetFrameNames, TILE, WRECK_KINDS } from '../../../src/render/views/tileFrames';

/** Roads, walls, bridges, and cars as lit pictures (render/lit/terrain/roads.ts): what is particular to them. */

// The old art's measurements live beside its Phaser code; nothing here draws.
vi.mock('phaser', () => ({ default: { Textures: { CanvasTexture: class {} }, BlendModes: { ADD: 1 }, TintModes: { FILL: 1, MULTIPLY: 0 }, Scene: class {} } }));

/** The family's whole inventory (its `pending` list before it was emptied). */
const ROADS = ['tiles#road0', 'tiles#road1', 'tiles#r.*', 'clumps#bend.road.*', 'tiles#w.*', 'tiles#wall_*', 'tiles#b.*', 'tiles#rb.*', 'tiles#sunk_*', 'tiles#fb.*', 'clumps#c.*'];
const EVERY = BIOME_IDS.flatMap((biome) => LOOKS[biome].map((look) => ({ biome, look })));
const own = (biome: (typeof BIOME_IDS)[number], look: (typeof EVERY)[number]['look']) => {
  const s = FAMILY.sheets!(biome, look, lookPalette(biome, look));
  return { tiles: s.tiles ?? new Map<string, LitPicture>(), clumps: s.clumps ?? new Map<string, LitPicture>() };
};
const SPRING = own('temperate', LOOKS.temperate[0]!);
const tile = (name: string) => SPRING.tiles.get(name)!;
const top = (pic: LitPicture) => Math.max(...pic.height);
const at = (pic: LitPicture, x: number, y: number) => pic.height[y * pic.w + x]!;
const opaqueAt = (pic: LitPicture, x: number, y: number) => pic.rgba[(y * pic.w + x) * 4 + 3]! > 0;
const pin = (p: LitPicture) => hashOf(`${p.w}x${p.h}`, p.rgba, p.height, p.under);
/** The footbridge's and the rail bridge's wrecks, old and lit, in temperate spring, as they were before the road bridges' had frames of their own. */
const SUNK_BEFORE: Record<string, [string, string]> = {
  sunk_girder0: ['414b4a02', '02f42d64'],
  sunk_girder1: ['3c8933d1', 'b7b40e10'],
  sunk_girder2: ['ae9c50e4', '6fa3d544'],
  sunk_girder3: ['b3c5bf74', 'b0164e43'],
  sunk_plank0: ['7aad0b6a', 'ace5efaa'],
  sunk_plank1: ['af7b801c', 'ac03193a'],
  sunk_plank2: ['f31073f2', '2d0e9549'],
  sunk_plank3: ['3a743bb9', 'ab4df404'],
};

/** The road bridges' wrecks in the water, lit, in temperate spring, as they were before the wrecks on dry ground were drawn beside them (the tree at e8bdf05). */
const ROAD_SUNK_BEFORE: Record<string, string> = {
  sunk_deck0: '665f9500',
  sunk_deck1: 'f4e0aa62',
  sunk_deck2: '70762385',
  sunk_deck3: '12e42be5',
  sunk_slab0: 'd9a08058',
  sunk_slab1: 'b4c4f573',
  sunk_slab2: '7eb23f7c',
  sunk_slab3: 'df3d522e',
};
/** The wrecks on dry ground, lit, in temperate spring, as section 1 drew them (the tree at 4f90132). */
const DRY_BEFORE: Record<string, string> = {
  dry_deck0: '493cbf19',
  dry_deck1: '57c8f0d5',
  dry_deck2: '82f67d24',
  dry_deck3: '8389e3b2',
  dry_slab0: 'ca45656d',
  dry_slab1: '3317c429',
  dry_slab2: 'f7fc07a8',
  dry_slab3: 'd5fadaa8',
  dry_girder0: '0a9c622c',
  dry_girder1: 'bab6da1b',
  dry_girder2: '1ab46db5',
  dry_girder3: '0bf8b1aa',
  dry_plank0: 'ad226e21',
  dry_plank1: 'cf4d8328',
  dry_plank2: 'ea61ba28',
  dry_plank3: '89b06415',
};
/** Every wreck on dry ground, by its frame and the wreck in the water it is drawn from. */
const DRY = WRECK_KINDS.flatMap((kind) => [0, 1, 2, 3].map((v) => ({ dry: frameName.dryWreck(kind, v), wet: `sunk_${kind}${v}` })));

/**
 * Two frames that join along an edge (`side`: b lies above a, or to its right) meet at the same
 * height there, wherever both have something painted; gives the first place they don't.
 */
function seam(a: LitPicture, b: LitPicture, side: 'up' | 'right'): string | null {
  for (let k = 0; k < TILE; k++) {
    const [ax, ay, bx, by] = side === 'up' ? [k, 0, k, TILE - 1] : [TILE - 1, k, 0, k];
    if (!opaqueAt(a, ax, ay) || !opaqueAt(b, bx, by)) continue;
    if (Math.abs(at(a, ax, ay) - at(b, bx, by)) > 1e-4) return `${k}: ${at(a, ax, ay)} against ${at(b, bx, by)}`;
  }
  return null;
}

describe('roads, walls, bridges, and cars as lit pictures', () => {
  it('leaves nothing pending: every frame of the family on both sheets has a picture, in every biome and look', () => {
    expect(FAMILY.pending).toEqual([]);
    for (const { biome, look } of EVERY) {
      const sheet = own(biome, look);
      const names = sheetFrameNames(biome);
      for (const kind of ['tiles', 'clumps'] as const) {
        for (const name of names[kind]) if (ROADS.some((r) => matches(r, kind, name))) expect(sheet[kind].get(name), `${biome} ${look.id} ${kind}#${name}`).toBeDefined();
        for (const name of sheet[kind].keys()) expect(ROADS.some((r) => matches(r, kind, name)), name).toBe(true);
      }
    }
  });

  it('meets a linked road at the same height along the edge they share, in every style', () => {
    for (const style of ROAD_STYLES) {
      for (let v = 0; v < 2; v++) {
        for (let a = 0; a < 16; a++) {
          for (let b = 0; b < 16; b++) {
            const [A, B] = [tile(frameName.road(style, a, v)), tile(frameName.road(style, b, v))];
            // b ahead of a (a links up, b down), with the same sides; and b to a's right.
            if (a & 1 && b & 4 && (a & 10) === (b & 10)) expect(seam(A, B, 'up'), `${style} ${a}↑${b}`).toBeNull();
            if (a & 2 && b & 8 && (a & 5) === (b & 5)) expect(seam(A, B, 'right'), `${style} ${a}→${b}`).toBeNull();
          }
        }
      }
    }
  });

  it('lays a road as good as flat, its kerb a step up from the carriageway', () => {
    const R = HEIGHTS.road;
    for (const style of ROAD_STYLES) {
      for (let links = 0; links < 16; links++) {
        const pic = tile(frameName.road(style, links, 0));
        expect(top(pic), `${style} ${links}`).toBeLessThanOrEqual(R.pavement + 1e-4);
      }
    }
    // A street running up the screen: kerb and pavement at its sides, the carriageway between.
    const street = tile(frameName.road('street', 5, 0));
    expect(at(street, 1, 8)).toBeCloseTo(R.pavement);
    expect(at(street, 3, 8)).toBeCloseTo(R.pavement);
    expect(at(street, 8, 8)).toBeCloseTo(R.surface);
    expect(top(tile('road0'))).toBeCloseTo(R.surface);
  });

  it('meets a linked wall and a span of deck at the same height along their shared edges', () => {
    for (const d of [false, true]) {
      for (let a = 0; a < 16; a++) {
        for (let b = 0; b < 16; b++) {
          const [A, B] = [tile(frameName.wall(a, d)), tile(frameName.wall(b, d))];
          if (a & 1 && b & 4) expect(seam(A, B, 'up'), `wall ${a}↑${b}`).toBeNull();
          if (a & 2 && b & 8) expect(seam(A, B, 'right'), `wall ${a}→${b}`).toBeNull();
        }
      }
      for (const light of [false, true]) {
        for (let e = 0; e < 4; e++) {
          const A = tile(frameName.bridge(light, e, d));
          // Along the span (the next tile ahead with the same edges), and across it (a left edge beside a right one).
          expect(seam(A, tile(frameName.bridge(light, e, d)), 'up'), `bridge ${light} ${e}`).toBeNull();
          expect(seam(tile(frameName.bridge(light, 1, d)), tile(frameName.bridge(light, 2, d)), 'right')).toBeNull();
        }
      }
      for (let e = 0; e < 4; e++) for (const r of [false, true]) expect(seam(tile(frameName.railBridge(e, r, d)), tile(frameName.railBridge(e, r, d)), 'up')).toBeNull();
    }
  });

  it('stands every deck and footbridge on open air over the water, and a fallen bridge on none', () => {
    const decks = [...SPRING.tiles].filter(([n]) => /^(b|rb|fb)\./.test(n));
    expect(decks.length).toBe(16 + 16 + 4);
    for (const [name, pic] of decks) {
      expect(pic.under, name).toBeDefined();
      for (let i = 0; i < pic.w * pic.h; i++) {
        if (pic.height[i]! === 0) continue;
        expect(pic.under![i], `${name} ${i}`).toBeGreaterThan(0);
        expect(pic.under![i], `${name} ${i}`).toBeLessThan(pic.height[i]!);
      }
    }
    for (const [name, pic] of SPRING.tiles) if (!/^(b|rb|fb)\./.test(name)) expect(pic.under, name).toBeUndefined();
    for (const [name, pic] of SPRING.clumps) expect(pic.under, name).toBeUndefined();
    // A deck lies over the water at a height that reads, under its girders and handrails.
    const D = HEIGHTS.bridgeDeck;
    expect(at(tile(frameName.bridge(false, 1, false)), 8, 8)).toBeCloseTo(D.girder.top);
    expect(at(tile(frameName.bridge(false, 1, false)), 0, 8)).toBeCloseTo(D.girder.beam);
    expect(at(tile(frameName.bridge(true, 2, false)), 15, 0)).toBeCloseTo(D.light.rail);
    // The handrail is open under its rail between its posts, down to the water.
    const light = tile(frameName.bridge(true, 1, false));
    expect(light.under![0]).toBeCloseTo(D.light.railUnder);
    expect(light.under![2 * TILE]).toBeCloseTo(D.light.under);
  });

  it('opens a damaged deck to the water where the old one is holed', () => {
    for (const { biome, look } of [EVERY[0]!, EVERY[7]!]) {
      const pal = lookPalette(biome, look);
      const old = oldSheets(biome, look);
      const sheet = own(biome, look);
      const water = rgbaOf(pal.waterDeep);
      const holeTone = rgbaOf(pal.hole);
      const names = [...sheet.tiles.keys()].filter((n) => /^(b|rb)\./.test(n));
      for (const name of names) {
        const [o, pic] = [oldPicture(old.tiles, name)!, sheet.tiles.get(name)!];
        let holes = 0;
        for (let i = 0; i < pic.w * pic.h; i++) {
          const tone = [o.rgba[i * 4]!, o.rgba[i * 4 + 1]!, o.rgba[i * 4 + 2]!];
          const wet = tone.every((c, k) => c === water[k]);
          const burnt = tone.every((c, k) => c === holeTone[k]);
          const see = pic.rgba[i * 4 + 3] === 0;
          if (wet) expect(see, `${name} ${i}: the old shows water`).toBe(true);
          // (The old girders, with the shadow painted beside the left one, covered six columns of the deck at its left edge and five at its right; these are three.)
          const x = i % pic.w;
          const girder = /\.[13](\.|$)/.test(name.slice(2)) ? x < 6 : false;
          const right = /\.[23](\.|$)/.test(name.slice(2)) ? x > 10 : false;
          if (see) expect(wet || burnt || girder || right, `${name} ${i}: open where the old is not holed`).toBe(true);
          if (see) holes++;
        }
        expect(holes > 0, name).toBe(name.endsWith('.d'));
      }
      for (const [s, d] of [['s', '.d'], ['w', '.d'], ['s', ''], ['w', '']]) {
        const fb = sheet.tiles.get(`fb.${s}${d}`)!;
        const open = Array.from({ length: 6 * TILE }, (_, k) => fb.rgba[((k % TILE) * TILE + 5 + Math.floor(k / TILE)) * 4 + 3] === 0).filter(Boolean).length;
        expect(open > 0, `fb.${s}${d}`).toBe(d === '.d');
      }
    }
  });

  it('lays a fallen bridge in the water, low and solid', () => {
    for (const name of [0, 1, 2, 3].flatMap((v) => [`sunk_girder${v}`, `sunk_plank${v}`, frameName.sunkDeck(v), frameName.sunkSlab(v)])) {
      const pic = tile(name);
      expect(top(pic), name).toBeGreaterThan(0);
      expect(top(pic), name).toBeLessThanOrEqual(HEIGHTS.sunkBridge.slabHigh + 1e-4);
      expect(pic.under, name).toBeUndefined();
    }
  });

  it("lays a road bridge's wreck across most of its tile, a girder bridge's heaviest, old and lit alike, and no other bridge's wreck changed", () => {
    const old = oldSheets('temperate', LOOKS.temperate[0]!).tiles;
    const painted = (rgba: Uint8ClampedArray) => rgba.filter((_, i) => i % 4 === 3 && rgba[i]! > 0).length;
    for (let v = 0; v < 4; v++) {
      // Mostly covered (it reads as shutting the channel), where a footbridge's planks and a rail bridge's slab and girder leave most of the tile open water.
      for (const [name, least] of [[frameName.sunkDeck(v), 0.5], [frameName.sunkSlab(v), 0.75]] as const) {
        expect(painted(tile(name).rgba), name).toBeGreaterThan(least * TILE * TILE);
        expect(painted(oldPicture(old, name)!.rgba), name).toBeGreaterThan(least * TILE * TILE);
      }
      for (const name of [`sunk_plank${v}`, `sunk_girder${v}`]) expect(painted(oldPicture(old, name)!.rgba), name).toBeLessThan(0.5 * TILE * TILE);
    }
    // A footbridge's and a rail bridge's wrecks, byte for byte what they were before the river's section 3 (recorded
    // from the tree at 85b7cd6), old and lit.
    const pins = Object.fromEntries([0, 1, 2, 3].flatMap((v) => [`sunk_girder${v}`, `sunk_plank${v}`]).map((name) => [name, [hashOf(oldPicture(old, name)!.rgba), pin(tile(name))]]));
    expect(pins).toEqual(SUNK_BEFORE);
  });

  it('stands a wall over a car and a car over a road; a breached wall lies low', () => {
    const W = HEIGHTS.fortWall;
    for (let links = 0; links < 16; links++) expect(top(tile(frameName.wall(links, false))), `w.${links}`).toBeCloseTo(W.top);
    expect(top(tile('wall_intact'))).toBeCloseTo(W.top);
    const cars = [true, false].flatMap((vertical) => [0, 1, 2, 3].map((v) => SPRING.clumps.get(frameName.car(vertical, v, 0))!));
    const highestCar = Math.max(...cars.map(top));
    expect(W.top).toBeGreaterThan(highestCar);
    expect(Math.min(...cars.map(top))).toBeGreaterThan(top(tile(frameName.road('street', 5, 0))));
    expect(top(tile('wall_destroyed'))).toBeLessThan(highestCar);
    expect(top(tile('wall_flattened'))).toBeLessThan(top(tile('wall_destroyed')));
    // A damaged wall is broken down somewhere, still a wall at its joins.
    for (let links = 1; links < 16; links++) expect(Math.min(...Array.from(tile(frameName.wall(links, true)).height).filter((z) => z > 1)), `w.${links}.d`).toBeLessThan(W.top - W.joint);
  });

  it('stands a burnt car lower than a whole one, and a crushed one lower still, in each of the four ways and both turns', () => {
    for (const vertical of [true, false]) {
      for (let v = 0; v < 4; v++) {
        const [whole, damaged, burnt, crushed] = [0, 1, 2, 3].map((s) => top(SPRING.clumps.get(frameName.car(vertical, v, s))!));
        expect(damaged).toBeGreaterThan(burnt!);
        expect(burnt).toBeLessThan(whole!);
        expect(crushed).toBeLessThan(burnt!);
      }
    }
  });

  it('paints no drop shadow, lit top, or lit edge: the old ones’ shadow tones are not in the pictures', () => {
    const pal = lookPalette('temperate', LOOKS.temperate[0]!);
    const carHi = rgbaOf(pal.carHi).slice(0, 3).join(',');
    const concreteHi = rgbaOf(pal.concreteHi).slice(0, 3).join(',');
    for (const [name, pic] of [...SPRING.tiles, ...SPRING.clumps]) {
      for (let i = 0; i < pic.w * pic.h; i++) {
        if (pic.rgba[i * 4 + 3] === 0) continue;
        expect(pic.rgba[i * 4 + 3], `${name}: no see-through shadow`).toBe(255);
        const c = Array.from(pic.rgba.slice(i * 4, i * 4 + 3)).join(',');
        if (name.startsWith('c.')) expect(c, name).not.toBe(carHi);
        if (name.startsWith('w') ) expect(c, name).not.toBe(concreteHi);
      }
    }
  });

  it("lays a bridge's wreck on dry or frozen ground low and solid, every panel where the wreck in the water has it at its height and nothing over it, no foam, and the ground's own picture showing between, on every biome's and look's sheet of them", () => {
    for (const { biome, look } of EVERY) {
      const pal = lookPalette(biome, look);
      const foam = [pal.foam, '#ffffff'].map((c) => rgbaOf(c).slice(0, 3).join(','));
      const wrecks = wrecksFor(biome, look);
      const water = own(biome, look).tiles;
      expect([...wrecks.keys()].sort(), `${biome} ${look.id}`).toEqual(DRY.map((d) => d.dry).sort());
      expect(wreckSheet(`${biome}_${look.id}`)).toBe(`lit_wrecks_${biome}_${look.id}`);
      for (const { dry, wet } of DRY) {
        const [pic, sunk] = [wrecks.get(dry)!, water.get(wet)!];
        const name = `${biome} ${look.id} ${dry}`;
        expect([pic.w, pic.h], name).toEqual([TILE, TILE]);
        expect(pic.under, name).toBeUndefined();
        expect(top(pic), name).toBeGreaterThan(0);
        expect(top(pic), name).toBeLessThanOrEqual(top(sunk) + 1e-4);
        let open = 0;
        for (let y = 0; y < TILE; y++) {
          for (let x = 0; x < TILE; x++) {
            const i = y * TILE + x;
            // A panel (anything of the wreck standing out of the water) lies where it lies in the water, as high, and solid.
            if (sunk.height[i]! > 0) {
              expect(opaqueAt(pic, x, y), `${name} ${x},${y}`).toBe(true);
              expect(at(pic, x, y), `${name} ${x},${y}`).toBeCloseTo(sunk.height[i]!, 5);
            }
            if (!opaqueAt(pic, x, y)) {
              open++;
              continue;
            }
            expect(pic.rgba[i * 4 + 3], name).toBe(255);
            expect(at(pic, x, y), `${name} ${x},${y}: nothing lies flat at the ground's own level`).toBeGreaterThan(0);
            expect(foam, name).not.toContain(Array.from(pic.rgba.slice(i * 4, i * 4 + 3)).join(','));
          }
        }
        // The ground under it shows between its panels.
        expect(open, name).toBeGreaterThan(0);
      }
    }
  });

  it("leaves the tile sheets as they were: no wreck on dry ground is on them, and the road bridges' wrecks in the water are byte for byte what they were", () => {
    for (const biome of BIOME_IDS) expect([...sheetFrameNames(biome).tiles, ...sheetFrameNames(biome).clumps].filter((n) => n.startsWith('dry_'))).toEqual([]);
    for (const { tiles } of EVERY.map(({ biome, look }) => own(biome, look))) expect([...tiles.keys()].filter((n) => n.startsWith('dry_'))).toEqual([]);
    expect(Object.fromEntries(Object.keys(ROAD_SUNK_BEFORE).map((name) => [name, pin(tile(name))]))).toEqual(ROAD_SUNK_BEFORE);
  });

  it("gives the wrecks on dry ground as a sheet of the family's own, by its own name and with its edges repeating, each byte for byte what it was before", () => {
    for (const { biome, look } of EVERY) {
      const sheets = FAMILY.own!(biome, look);
      expect(sheets.map((s) => [s.key, s.edges]), `${biome} ${look.id}`).toEqual([[wreckSheet(`${biome}_${look.id}`), 'repeat']]);
      expect(sheets[0]!.frames).toBe(wrecksFor(biome, look));
    }
    // Temperate spring's, as section 1 drew them (before the light pilot found them through the family).
    expect(Object.fromEntries([...FAMILY.own!('temperate', LOOKS.temperate[0]!)[0]!.frames].map(([name, pic]) => [name, pin(pic)]))).toEqual(DRY_BEFORE);
  });

  it('makes the wrecks on dry ground the same bytes twice', async () => {
    const pins = (m: ReadonlyMap<string, LitPicture>) => [...m].map(([name, pic]) => `${name} ${pin(pic)}`);
    const first = EVERY.map(({ biome, look }) => pins(wrecksFor(biome, look)));
    vi.resetModules();
    const again = await import('../../../src/render/lit/terrain/roads');
    expect(EVERY.map(({ biome, look }) => pins(again.wrecksFor(biome, look)))).toEqual(first);
  });

  it('makes the same bytes twice', () => {
    for (const { biome, look } of [EVERY[2]!, EVERY[8]!, EVERY[13]!]) {
      const [a, b] = [own(biome, look), own(biome, look)];
      for (const kind of ['tiles', 'clumps'] as const) for (const [name, pic] of a[kind]) expect(pin(b[kind].get(name)!), `${biome} ${name}`).toBe(pin(pic));
    }
  });
});
