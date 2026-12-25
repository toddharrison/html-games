import { describe, expect, it } from 'vitest';
import type { MaterialId } from '../../src/content/terrain';
import type { BiomeId } from '../../src/content/biomes';
import type { Tile } from '../../src/sim/terrain';
import { GroundPainter, type GroundSource } from '../../src/render/views/ground';
import { LOOKS, lookPalette, type Look } from '../../src/render/looks';
import { hashSeed } from '../../src/sim/rng';

/**
 * The desert's and the arctic's river, drawn (SPEC §W2: "real rivers in both"). The sim lays a river
 * battle's desert river as water and shallows, and its arctic river as water down the channel, ice
 * along the banks, and shallows at its fords; no other desert battle has water or shallows, so the
 * green along a desert river is drawn by the tiles alone. Every other battle paints as it did:
 * pinned below from the clean tree, before the green was drawn.
 */

const T = 16;
const C = 16;
const ROWS = 21;
const W = ROWS * T;
const H = C * T;

const tileOf = (mat: MaterialId): Tile => ({ mat, state: 'intact', hp: 1, variant: 0 });

/** A source from a material at each (col, row); off the field's sides, nothing. */
const source = (seed: number, mat: (col: number, row: number) => MaterialId): GroundSource => ({
  seed,
  rows: ROWS,
  tile: (col, row) => (row < 0 || row >= ROWS ? undefined : tileOf(mat(col, row))),
});

const painter = (src: GroundSource, look: Look, biome: BiomeId, ci: number, lit: boolean) => {
  const p = new GroundPainter(src, look, lookPalette(biome, look), ci, C, T, lit ? { lit: true } : {});
  for (let lc = 0; lc < C; lc++) p.paintColumn(lc);
  return p;
};

/** FNV-1a over the parts' bytes (render/lit/old.ts's `hashOf`, which needs Phaser). */
function hashOf(...parts: readonly ArrayBufferView[]): string {
  let h = 0x811c9dc5;
  for (const part of parts) {
    for (const byte of new Uint8Array(part.buffer, part.byteOffset, part.byteLength)) h = Math.imul(h ^ byte, 0x01000193);
    h = Math.imul(h ^ 0x1f, 0x01000193);
  }
  return (h >>> 0).toString(16).padStart(8, '0');
}

/** Old pixels, lit pixels, and lit heights for chunks 0 to 2, hashed. */
const pin = (src: GroundSource, look: Look, biome: BiomeId) =>
  hashOf(...[0, 1, 2].flatMap((ci) => {
    const lit = painter(src, look, biome, ci, true);
    return [painter(src, look, biome, ci, false).pixels, lit.pixels, lit.heights!];
  }));

/** tests/render/oldArt.test.ts's made-up terrain, with its water and shallows made open ground (no desert battle has either). */
const MATS: MaterialId[] = ['ground', 'ground', 'ground', 'water', 'ground', 'forest', 'rock', 'ground', 'road', 'shallows', 'dune', 'ground', 'building', 'snowdrift', 'farmland', 'hedgerow', 'ice', 'thinIce', 'glass', 'rail', 'wadi', 'crater', 'mine', 'factory', 'tankTrap'];
const madeUp = (col: number, row: number): MaterialId => MATS[hashSeed(Math.floor(col / 3), Math.floor(row / 3), 0x01d) % MATS.length]!;
const DRY: GroundSource = source(7, (col, row) => {
  const m = madeUp(col, row);
  return m === 'water' || m === 'shallows' ? 'ground' : m;
});

/** A desert's ordinary river: a dry wadi across the field, with dunes and an oilfield's derricks near it. */
const WADI: GroundSource = source(13, (col, row) => (col >= 18 && col <= 22 ? 'wadi' : col >= 6 && col <= 9 && row >= 4 && row <= 12 ? 'dune' : row === 16 && col % 3 === 0 ? 'derrick' : 'ground'));

/** The arctic as it is in every battle but a river's: a frozen river (ice at its banks, thin ice in its channel), a lake, and thin ice broken to water in both. */
const FROZEN: GroundSource = source(5, (col, row) => {
  if (col >= 4 && col <= 8) {
    if (col === 4 || col === 8) return 'ice';
    return (row === 9 || row === 10) && col === 6 ? 'water' : 'thinIce';
  }
  const [dc, dr] = [col - 30, row - 10];
  const d = dc * dc + dr * dr;
  if (d <= 9) return d <= 2 ? 'water' : 'thinIce';
  if (d <= 20) return 'ice';
  return col % 7 === 0 && row === 3 ? 'rock' : 'ground';
});

/** Recorded on the clean tree before the desert's green was drawn. */
const BEFORE: Record<string, string> = {
  desert_paleSand_dry: 'be6aa2c6',
  desert_paleSand_wadi: 'f2a931cb',
  desert_redSand_dry: '540536ef',
  desert_redSand_wadi: 'dd6b60a5',
  desert_hamada_dry: '7de11fb0',
  desert_hamada_wadi: 'f7b46159',
  arctic_deepSnow_frozen: '0c9f42e6',
  arctic_windswept_frozen: '59b24bfa',
  arctic_thaw_frozen: 'bf7ae24d',
};

describe('the desert and the arctic without a river paint as they did', { timeout: 60_000 }, () => {
  it('pinned from before', () => {
    const got: Record<string, string> = {};
    for (const look of LOOKS.desert) {
      got[`desert_${look.id}_dry`] = pin(DRY, look, 'desert');
      got[`desert_${look.id}_wadi`] = pin(WADI, look, 'desert');
    }
    for (const look of LOOKS.arctic) got[`arctic_${look.id}_frozen`] = pin(FROZEN, look, 'arctic');
    expect(got).toEqual(BEFORE);
  });
});

const hex = (px: Uint8ClampedArray, i: number) => `#${[px[i * 4]!, px[i * 4 + 1]!, px[i * 4 + 2]!].map((n) => n.toString(16).padStart(2, '0')).join('')}`;

/** A desert river battle's river down the field's whole length: shallows in rows 8 and 13, water between. */
const RIVER: GroundSource = source(11, (_col, row) => (row === 8 || row === 13 ? 'shallows' : row > 8 && row < 13 ? 'water' : 'ground'));
/** A pixel's distance (px) from the river's tiles, on its own bank: negative on the left (screen), positive on the right; 0 in the river. */
const bankOf = (x: number) => (x < 8 * T ? -(8 * T - x - 0.5) : x >= 14 * T ? x + 0.5 - 14 * T : 0);

describe("the desert's river green", { timeout: 30_000 }, () => {
  for (const look of LOOKS.desert) {
    it(`${look.id}: green by the water on both banks, fading to the look's own sand within two tiles, on across a chunk boundary`, () => {
      const verge = look.verge!;
      const near = new Set<string>(verge.near);
      const far = new Set<string>(verge.far);
      const sand = new Set<string>([...look.tones.flat(), ...look.bare]);
      const chunks = [0, 1].map((ci) => painter(RIVER, look, 'desert', ci, false).pixels);
      for (const side of [-1, 1]) {
        // By the distance from the water's tiles, in bands of 4 px: how much is green, and how far out each green lies.
        const green = new Array(12).fill(0);
        const all = new Array(12).fill(0);
        const [nd, fd] = [{ sum: 0, n: 0 }, { sum: 0, n: 0 }];
        for (const px of chunks) {
          for (let i = 0; i < W * H; i++) {
            const d = bankOf(i % W) * side;
            if (d <= 0) continue;
            const c = hex(px, i);
            const band = Math.floor(d / 4);
            if (band < 12) {
              all[band]++;
              if (near.has(c) || far.has(c)) green[band]++;
            }
            for (const [ramp, at] of [[near, nd], [far, fd]] as const) {
              if (ramp.has(c)) {
                at.sum += d;
                at.n++;
              }
            }
            // Two tiles out and past, the look's own sand (and its decals): never the green.
            if (d >= 2 * T) expect(near.has(c) || far.has(c), `${look.id} ${side} at ${i % W},${Math.floor(i / W)}`).toBe(false);
            if (d >= 3 * T) expect(sand.has(c) || !(near.has(c) || far.has(c))).toBe(true);
          }
        }
        const share = green.map((g, b) => g / all[b]);
        // Past the bank (7 px, ragged), green all along the water.
        expect(share[2]!, `${look.id} ${side}: 8-12 px`).toBeGreaterThan(0.9);
        expect(share[4]!, `${look.id} ${side}: 16-20 px`).toBeGreaterThan(0.7);
        // Thinning out to the sand: less and less, gone by two tiles.
        expect(share[6]!).toBeLessThan(share[4]!);
        expect(share[7]!).toBeLessThan(0.25);
        expect(share[8]!).toBe(0);
        // The green by the water is the fresh green; the olive lies further out.
        expect(nd.sum / nd.n).toBeLessThan(fd.sum / fd.n - 4);
      }
      // Across the seam: chunk 0's top row and chunk 1's bottom row are neighbours, green and sand mostly the same.
      let same = 0;
      let n = 0;
      for (let x = 0; x < W; x++) {
        const d = Math.abs(bankOf(x));
        if (d <= 0 || d >= 2 * T) continue;
        const isGreen = (px: Uint8ClampedArray, y: number) => near.has(hex(px, y * W + x)) || far.has(hex(px, y * W + x));
        if (isGreen(chunks[0]!, 0) === isGreen(chunks[1]!, H - 1)) same++;
        n++;
      }
      expect(same / n).toBeGreaterThan(0.85);
    });
  }

  it('grows tufts and bushes in its own colours where it reaches a tile clear of the bank', () => {
    // Water in rows 8 to 13 for a long stretch: the tiles two from it are clear of the bank, and the green swings over some of their middles.
    const look = LOOKS.desert[0]!;
    const green = new Set<string>([...look.verge!.near, ...look.verge!.far]);
    const tones = new Set<string>(look.tones.flatMap((t) => [t[1], t[2]]));
    let stamped = 0;
    for (let ci = 0; ci < 8; ci++) {
      const withDecals = painter(RIVER, look, 'desert', ci, false).pixels;
      const without = painter(RIVER, { ...look, verge: { ...look.verge!, decalDensity: 0 } }, 'desert', ci, false).pixels;
      for (let i = 0; i < W * H; i++) {
        const d = Math.abs(bankOf(i % W));
        if (d < T || d >= 2 * T || hex(withDecals, i) === hex(without, i)) continue;
        // A stamped pixel on the green is the green's own light or dark, or a bush's leaves: never a sand tone's.
        if (green.has(hex(without, i))) {
          stamped++;
          expect(tones.has(hex(withDecals, i))).toBe(false);
        }
      }
    }
    expect(stamped).toBeGreaterThan(20);
  });

  it('under the light: the same colours, no height of its own but its tufts and bushes, the water lowest, nothing steep', () => {
    for (const look of LOOKS.desert) {
      const green = new Set<string>([...look.verge!.near, ...look.verge!.far]);
      for (let ci = 0; ci < 2; ci++) {
        const old = painter(RIVER, look, 'desert', ci, false).pixels;
        const lit = painter(RIVER, look, 'desert', ci, true);
        const h = lit.heights!;
        // With nothing stamped, the ground with the green stands exactly as the same ground with none.
        const stampless = (l: Look) => ({ ...l, decalDensity: 0 });
        expect(painter(RIVER, stampless({ ...look, verge: { ...look.verge!, decalDensity: 0 } }), 'desert', ci, true).heights).toEqual(painter(RIVER, stampless({ ...look, verge: undefined }), 'desert', ci, true).heights);
        let lowest = Infinity;
        let steep = 0;
        let greens = 0;
        for (let i = 0; i < W * H; i++) {
          const [x, y] = [i % W, Math.floor(i / W)];
          lowest = Math.min(lowest, h[i]!);
          if (x + 1 < W) steep = Math.max(steep, Math.abs(h[i + 1]! - h[i]!));
          if (y + 1 < H) steep = Math.max(steep, Math.abs(h[i + W]! - h[i]!));
          // The green is painted as the old painter paints it: no light painted in.
          if (green.has(hex(lit.pixels, i))) {
            greens++;
            expect(hex(lit.pixels, i)).toBe(hex(old, i));
          }
        }
        expect(greens).toBeGreaterThan(W * H * 0.1);
        expect(lowest).toBe(0);
        expect(steep, `${look.id} chunk ${ci}`).toBeLessThan(1);
      }
    }
  });

  it('only the desert has it: the ordinary rivers of the other biomes, and the arctic, paint their banks as they did', () => {
    for (const biome of ['temperate', 'arctic', 'industrial', 'wasteland'] as const) for (const look of LOOKS[biome]) expect(look.verge, `${biome} ${look.id}`).toBeUndefined();
  });
});
