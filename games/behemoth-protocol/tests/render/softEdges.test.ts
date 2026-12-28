import { describe, expect, it } from 'vitest';
import type { MaterialId } from '../../src/content/terrain';
import type { Tile } from '../../src/sim/terrain';
import { GroundPainter, groundKey, type GroundSource } from '../../src/render/views/ground';
import { LOOKS, lookPalette, type Look, type Pal } from '../../src/render/looks';
import { cornersOf, cutCorner, distToTile, ROUND } from '../../src/render/views/softEdges';
import { tileFrame } from '../../src/render/views/tileFrames';

const T = 16;
const ROWS = 21;

/** A chunk's ground as painted, every column. */
function chunkGround(src: GroundSource, look: Look, pal: Pal, ci: number, cols: number, tile: number): Uint8ClampedArray {
  const p = new GroundPainter(src, look, pal, ci, cols, tile);
  for (let c = 0; c < cols; c++) p.paintColumn(c);
  return p.pixels;
}

/** Open ground with other materials at "col,row". */
function at(mats: Record<string, MaterialId>) {
  return (col: number, row: number): Tile | undefined => {
    if (row < 0 || row >= ROWS) return undefined;
    return { mat: mats[`${col},${row}`] ?? 'ground', state: 'intact', hp: 1, variant: 0 };
  };
}

// Corner bits: 0 top-left, 1 top-right, 2 bottom-left, 3 bottom-right (screen; ahead is up, a row is a step right).
describe('soft edges', () => {
  it('rounds every corner of a lone tile, and fills nothing round it', () => {
    const tile = at({ '5,5': 'water' });
    expect(cornersOf(tile, 5, 5).mask).toBe(15);
    expect(cornersOf(tile, 5, 5).other).toEqual(['ground', 'ground', 'ground', 'ground']);
    // Its neighbors are never the odd one out at a corner.
    for (const [c, r] of [[6, 5], [4, 5], [5, 6], [5, 4], [6, 6], [4, 4]]) expect(cornersOf(tile, c!, r!).mask).toBe(0);
  });

  it('leaves straight edges alone', () => {
    const mats: Record<string, MaterialId> = {};
    for (let c = 0; c < 10; c++) for (let r = 0; r < 4; r++) mats[`${c},${r}`] = 'water';
    const tile = at(mats);
    expect(cornersOf(tile, 5, 3).mask).toBe(0);
    expect(cornersOf(tile, 5, 4).mask).toBe(0);
  });

  it('turns a one-tile step into an S: the outer corner rounded, the inner one filled', () => {
    // Water in rows 0–3 below col 5 and rows 0–4 from col 5 up: a step at the corner between them.
    const mats: Record<string, MaterialId> = {};
    for (let c = 0; c < 10; c++) for (let r = 0; r < (c >= 5 ? 5 : 4); r++) mats[`${c},${r}`] = 'water';
    const tile = at(mats);
    // The step's end (5, 4): water with ground right of it and below it; its bottom-right corner rounds.
    expect(cornersOf(tile, 5, 4)).toEqual({ mask: 8, other: [null, null, null, 'ground'] });
    // The ground tile in the step's corner (4, 4): water left of it and above it; its top-left fills.
    expect(cornersOf(tile, 4, 4)).toEqual({ mask: 1, other: ['deep', null, null, null] });
  });

  it("doesn't round where two tiles touch only at a corner", () => {
    const tile = at({ '5,5': 'water', '6,6': 'water' });
    // (5,5)'s top-right corner meets (6,6): neither rounds toward the other, and the open tiles between don't fill.
    expect(cornersOf(tile, 5, 5).mask & 2).toBe(0);
    expect(cornersOf(tile, 6, 5).mask).toBe(0);
    expect(cornersOf(tile, 5, 6).mask).toBe(0);
  });

  it('rounds deep water into shallows, and never toward hard tiles', () => {
    const mats: Record<string, MaterialId> = {};
    for (let c = 4; c <= 6; c++) for (let r = 4; r <= 6; r++) mats[`${c},${r}`] = 'shallows';
    mats['5,5'] = 'water';
    expect(cornersOf(at(mats), 5, 5)).toEqual({ mask: 15, other: ['shallow', 'shallow', 'shallow', 'shallow'] });
    const walled: Record<string, MaterialId> = {};
    for (let c = 4; c <= 6; c++) for (let r = 4; r <= 6; r++) walled[`${c},${r}`] = 'building';
    walled['5,5'] = 'water';
    expect(cornersOf(at(walled), 5, 5).mask).toBe(0);
  });

  it('cuts a quarter circle of half a tile, and the distance agrees with the cut', () => {
    expect(ROUND).toBe(T / 2);
    expect(cutCorner(15, 0, 0, T)).toBe(0);
    expect(cutCorner(15, 15, 15, T)).toBe(3);
    expect(cutCorner(15, 8, 0, T)).toBe(-1); // the middle of an edge stays
    expect(cutCorner(14, 0, 0, T)).toBe(-1); // top-left not rounded
    for (let y = 0; y < T; y++) {
      for (let x = 0; x < T; x++) expect(cutCorner(15, x, y, T) >= 0, `${x},${y}`).toBe(distToTile(x + 0.5, y + 0.5, 0, 0, T, 15) > 0);
    }
  });

  it('gives woods and hedges rounded frames from their neighbors', () => {
    const tile = at({ '5,5': 'water', '8,8': 'forest', '2,2': 'hedgerow' });
    const around = (col: number, row: number) => ({ seed: 1, col, row, tile });
    // Water is painted in the ground layer; its tile is only the ripples, never cut.
    expect(tileFrame(tile(5, 5)!, 0, around(5, 5))).toBe('water0');
    expect(tileFrame(tile(8, 8)!, 0, around(8, 8))).toBe('forest_floor.r15');
    expect(tileFrame(tile(2, 2)!, 0, around(2, 2))).toBe('hedge_floor.r15');
  });

  it('paints the ground through a rounded corner, and water into a filled one', () => {
    const summer = LOOKS.temperate.find((l) => l.id === 'summer')!;
    const pal = lookPalette('temperate', summer);
    const mats: Record<string, MaterialId> = {};
    for (let c = 0; c < 16; c++) for (let r = 0; r < (c >= 5 ? 5 : 4); r++) mats[`${c},${r}`] = 'water';
    const tile = at(mats);
    const out = chunkGround({ seed: 3, rows: ROWS, tile }, summer, pal, 0, 16, T);
    const color = (col: number, row: number, xi: number, yi: number) => {
      const k = (((16 - 1 - col) * T + yi) * ROWS * T + row * T + xi) * 4;
      return `#${[out[k]!, out[k + 1]!, out[k + 2]!].map((n) => n.toString(16).padStart(2, '0')).join('')}`;
    };
    const water = new Set([pal.water, pal.waterDeep]);
    // The ground tile in the step's corner, its top-left pixel: water.
    expect(water.has(color(4, 4, 0, 0))).toBe(true);
    // The step's end, its bottom-right pixel: cut back to the bank.
    expect(new Set(summer.bank).has(color(5, 4, 15, 15))).toBe(true);
  });

  it('leaves no litter where a wood was: the key changes so the chunk repaints, and nothing spills', () => {
    const summer = LOOKS.temperate.find((l) => l.id === 'summer')!;
    const pal = lookPalette('temperate', summer);
    const wood = (state: Tile['state']) => (col: number, row: number): Tile | undefined =>
      row < 0 || row >= ROWS ? undefined : { mat: col === 5 && row === 5 ? 'forest' : 'ground', state: col === 5 && row === 5 ? state : 'intact', hp: 1, variant: 0 };
    expect(groundKey(wood('intact')(5, 5))).not.toBe(groundKey(wood('destroyed')(5, 5)));
    expect(groundKey(wood('intact')(5, 5))).not.toBe(groundKey(wood('damaged')(5, 5)));
    const litter = new Set([pal.grassDark, pal.canopyLight, pal.canopyShadow]);
    const besideIt = (state: Tile['state']) => {
      const out = chunkGround({ seed: 3, rows: ROWS, tile: wood(state) }, summer, pal, 0, 16, T);
      // The pixel just right of the wood's tile, halfway down.
      const k = (((16 - 1 - 5) * T + 8) * ROWS * T + 6 * T + 0) * 4;
      return `#${[out[k]!, out[k + 1]!, out[k + 2]!].map((n) => n.toString(16).padStart(2, '0')).join('')}`;
    };
    expect(litter.has(besideIt('intact'))).toBe(true);
    expect(litter.has(besideIt('destroyed'))).toBe(false);
  });

  it('stands thin trees on open ground: painted under, no floor, no litter round them', () => {
    // The user's playtest (Dec 6, 2026): "the trees in the blasted lands still have the boxes around them".
    const grey = LOOKS.wasteland[0]!;
    const pal = lookPalette('wasteland', grey);
    const tree = (species: 'dead' | 'scrub' | 'palm' | 'broadleaf') => (col: number, row: number): Tile | undefined => {
      if (row < 0 || row >= ROWS) return undefined;
      const here = col === 5 && row === 5;
      return { mat: here ? 'forest' : 'ground', state: 'intact', hp: 1, variant: 0, ...(here ? { art: { kind: 'tree' as const, species } } : {}) };
    };
    for (const species of ['dead', 'scrub', 'palm'] as const) {
      expect(groundKey(tree(species)(5, 5))).toBe(groundKey(tree(species)(0, 0)));
      expect(tileFrame(tree(species)(5, 5)!, 0)).toBe('clear');
    }
    expect(groundKey(tree('broadleaf')(5, 5))).not.toBe(groundKey(tree('broadleaf')(0, 0)));
    // The same pixels as open ground all round, the tree's own tile too.
    const bare = chunkGround({ seed: 3, rows: ROWS, tile: at({}) }, grey, pal, 0, 16, T);
    const snag = chunkGround({ seed: 3, rows: ROWS, tile: tree('dead') }, grey, pal, 0, 16, T);
    expect(snag.every((v, i) => v === bare[i])).toBe(true);
  });

  it('digs bunkers and walls into open ground: painted under, no apron round them, standing or wrecked', () => {
    // The user's playtest (Dec 6, 2026): "bunkers have the same problem".
    const ground = groundKey(at({})(0, 0));
    for (const mat of ['bunker', 'wall', 'wreck'] as const) {
      for (const state of ['intact', 'damaged', 'destroyed', 'flattened'] as const) {
        const tile: Tile = { mat, state, hp: 1, variant: 0 };
        expect(groundKey(tile), `${mat} ${state}`).toBe(ground);
        expect(tileFrame(tile, 0)).toBe(mat === 'wreck' && state === 'intact' ? 'wreck_intact0' : `${mat}_${state}`);
      }
    }
  });
});
