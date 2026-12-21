import { describe, expect, it } from 'vitest';
import type { MaterialId } from '../../src/content/terrain';
import { BIOME_IDS } from '../../src/content/biomes';
import type { Tile } from '../../src/sim/terrain';
import { paintGround, type GroundSource } from '../../src/render/ground';
import { LOOKS, lookFor, lookPalette, type Look } from '../../src/render/looks';

const T = 16;
const C = 16;
const ROWS = 21;

/** A field of open ground, with `mats` placing other materials at "col,row". */
function field(seed: number, mats: Record<string, MaterialId> = {}): GroundSource {
  return {
    seed,
    rows: ROWS,
    tile(col: number, row: number): Tile | undefined {
      if (row < 0 || row >= ROWS) return undefined;
      return { mat: mats[`${col},${row}`] ?? 'ground', state: 'intact', hp: 1, variant: 0 };
    },
  };
}

const summer = LOOKS.temperate.find((l) => l.id === 'summer')!;
const pal = lookPalette('temperate', summer);
const paint = (src: GroundSource, look: Look = summer, ci = 0) => paintGround(src, look, look === summer ? pal : lookPalette('temperate', look), ci, C, T);

/** The pixel's color at tile-local (xi, yi) of sim tile (col, row) in chunk 0, screen-oriented. */
function px(out: Uint8ClampedArray, col: number, row: number, xi: number, yi: number): string {
  const x = row * T + xi;
  const y = (C - 1 - col) * T + yi;
  const k = (y * ROWS * T + x) * 4;
  return `#${[out[k]!, out[k + 1]!, out[k + 2]!].map((n) => n.toString(16).padStart(2, '0')).join('')}`;
}

describe('ground painter', () => {
  it('is opaque and deterministic for a seed and look', () => {
    const a = paint(field(7));
    const b = paint(field(7));
    expect(a).toEqual(b);
    for (let k = 3; k < a.length; k += 4) expect(a[k]).toBe(255);
    expect(paint(field(8))).not.toEqual(a);
  });

  it('paints a mine exactly like the ground it hides in', () => {
    const open = paint(field(3));
    const mined = paint(field(3, { '5,10': 'mine', '6,10': 'mine', '5,11': 'crater', '9,4': 'tankTrap' }));
    expect(mined).toEqual(open);
  });

  it('lines water with the look\'s bank colors', () => {
    const mats: Record<string, MaterialId> = {};
    for (let r = 0; r < ROWS; r++) mats[`8,${r}`] = 'water';
    const out = paint(field(11, mats));
    const bank = new Set(summer.bank);
    const water = new Set([pal.water, pal.waterDeep]);
    // The pixels of the tiles either side touching the water are bank, or the water wandering over
    // the tile line (the shore is ragged).
    let banked = 0;
    let wet = 0;
    for (let r = 2; r < ROWS - 2; r++) {
      for (let xi = 0; xi < T; xi++) {
        for (const c of [px(out, 7, r, xi, 0), px(out, 9, r, xi, T - 1)]) {
          if (bank.has(c)) banked++;
          else if (water.has(c)) wet++;
        }
      }
    }
    const n = 2 * (ROWS - 4) * T;
    expect((banked + wet) / n).toBeGreaterThan(0.95);
    expect(banked / n).toBeGreaterThan(0.4);
    // The water's own tiles are water in the middle, and its edge isn't a straight line: going out
    // from the middle, where the water ends varies along the shore.
    expect(water.has(px(out, 8, 10, 8, 8))).toBe(true);
    const ends = new Set<number>();
    for (let r = 2; r < ROWS - 2; r++) {
      for (let xi = 0; xi < T; xi++) {
        let d = 0;
        while (d < 12 && water.has(px(out, 8, r, xi, 8 - d))) d++;
        ends.add(d);
      }
    }
    expect(ends.size).toBeGreaterThanOrEqual(4);
    // Well back from the river there's no bank.
    for (let xi = 0; xi < T; xi++) expect(bank.has(px(out, 2, 10, xi, 8))).toBe(false);
  });

  it('uses all three ground tones in sizable shares over a long stretch', () => {
    const counts = [0, 0, 0];
    const bases = summer.tones.map((t) => new Set(t));
    for (let ci = 0; ci < 12; ci++) {
      const out = paint(field(21), summer, ci);
      for (let k = 0; k < out.length; k += 4 * 7) {
        const hex = `#${[out[k]!, out[k + 1]!, out[k + 2]!].map((n) => n.toString(16).padStart(2, '0')).join('')}`;
        bases.forEach((s, i) => s.has(hex) && counts[i]!++);
      }
    }
    const total = counts.reduce((a, b) => a + b, 0);
    for (const c of counts) expect(c / total).toBeGreaterThan(0.12);
  });

  it('covers about the look\'s share of the ground with bare patches', () => {
    for (const look of [summer, LOOKS.arctic.find((l) => l.id === 'thaw')!]) {
      const bare = new Set(look.bare);
      let n = 0;
      let all = 0;
      for (let ci = 0; ci < 12; ci++) {
        const out = paintGround(field(5), look, lookPalette('temperate', look), ci, C, T);
        for (let k = 0; k < out.length; k += 4 * 5) {
          const hex = `#${[out[k]!, out[k + 1]!, out[k + 2]!].map((v) => v.toString(16).padStart(2, '0')).join('')}`;
          if (bare.has(hex)) n++;
          all++;
        }
      }
      // Decals and ruts take a few pixels; the noise is lumpy over 12 chunks.
      expect(n / all).toBeGreaterThan(look.bareCover * 0.4);
      expect(n / all).toBeLessThan(look.bareCover * 1.8);
    }
  });

  it('matches across a chunk boundary', () => {
    // The tone field is continuous in world space: the rows either side of the seam mostly agree.
    const below = paint(field(9), summer, 0);
    const above = paint(field(9), summer, 1);
    const W = ROWS * T;
    const H = C * T;
    const tone = (hex: string) => summer.tones.findIndex((t) => (t as readonly string[]).includes(hex));
    const at = (out: Uint8ClampedArray, x: number, y: number) => {
      const k = (y * W + x) * 4;
      return tone(`#${[out[k]!, out[k + 1]!, out[k + 2]!].map((v) => v.toString(16).padStart(2, '0')).join('')}`);
    };
    let same = 0;
    for (let x = 0; x < W; x++) if (at(below, x, 0) === at(above, x, H - 1)) same++;
    expect(same / W).toBeGreaterThan(0.85);
  });
});

describe('looks', () => {
  it('every biome has looks, picked deterministically from the seed', () => {
    for (const biome of BIOME_IDS) {
      expect(LOOKS[biome].length).toBeGreaterThan(1);
      expect(lookFor(biome, 42)).toBe(lookFor(biome, 42));
      const seen = new Set<string>();
      for (let s = 0; s < 60; s++) seen.add(lookFor(biome, s).id);
      expect(seen.size).toBe(LOOKS[biome].length);
    }
  });
});

import { GroundPainter } from '../../src/render/ground';

describe("the ground's heights under the light (the painter's `lit`)", () => {
  const W = ROWS * T;
  const H = C * T;
  /** Open ground over the lowest the ground goes, in game pixels: an old rut's depth (the trial relief's). */
  const OPEN = 0.35;
  const whole = (src: GroundSource, look: Look, biome: Parameters<typeof lookPalette>[0], ci: number, lit: boolean) => {
    const p = lit ? new GroundPainter(src, look, lookPalette(biome, look), ci, C, T, { lit: true }) : new GroundPainter(src, look, lookPalette(biome, look), ci, C, T);
    for (let lc = 0; lc < C; lc++) p.paintColumn(lc);
    return p;
  };
  /** A field of one material from tile row `r0` to `r1` (and open ground beside it), on and on up the field. */
  const band = (seed: number, mat: MaterialId, r0: number, r1: number): GroundSource => ({
    seed,
    rows: ROWS,
    tile: (_col, row) => (row < 0 || row >= ROWS ? undefined : { mat: row >= r0 && row <= r1 ? mat : 'ground', state: 'intact', hp: 1, variant: 0 }),
  });
  const desert = LOOKS.desert[0]!;
  const arctic = LOOKS.arctic[0]!;

  it('without `lit` no heights are made, and with it the colours are the same bytes', () => {
    for (const [src, look, biome] of [[field(7), summer, 'temperate'], [band(3, 'dune', 6, 14), desert, 'desert'], [band(4, 'snowdrift', 6, 14), arctic, 'arctic']] as const) {
      const plain = whole(src, look, biome, 1, false);
      const lit = whole(src, look, biome, 1, true);
      expect(plain.heights).toBeNull();
      expect(lit.heights).toBeInstanceOf(Float32Array);
      expect(lit.heights!.length).toBe(W * H);
      expect(lit.pixels).toEqual(plain.pixels);
      expect(plain.pixels).toEqual(paintGround(src, look, lookPalette(biome, look), 1, C, T));
      // Nowhere under the lowest the ground goes.
      expect(Math.min(...lit.heights!)).toBeGreaterThanOrEqual(0);
    }
  });

  it('open ground with no rut across it lies level', () => {
    const lit = whole(field(7), { ...summer, ruts: 0 }, 'temperate', 0, true);
    expect(new Set(lit.heights!)).toEqual(new Set([Math.fround(OPEN)]));
  });

  it('an old rut is a trough under the pixels the painter darkened, with no gaps in it, running on across a chunk boundary', () => {
    const rutted = { ...summer, ruts: 1 };
    const bare = { ...summer, ruts: 0 };
    let crossings = 0;
    let darkened = 0;
    for (const seed of [5, 9, 12]) {
      const chunks = [0, 1, 2, 3].map((ci) => ({ lit: whole(field(seed), rutted, 'temperate', ci, true), plain: whole(field(seed), bare, 'temperate', ci, false) }));
      for (const { lit, plain } of chunks) {
        const h = lit.heights!;
        for (let i = 0; i < W * H; i++) {
          // Darkened by the rut: its colour is not the rutless ground's.
          const dark = [0, 1, 2].some((c) => lit.pixels[i * 4 + c] !== plain.pixels[i * 4 + c]);
          if (!dark) continue;
          darkened++;
          expect(h[i]!, `seed ${seed}, pixel ${i % W},${Math.floor(i / W)}`).toBeLessThan(OPEN);
        }
        // A trough is a few pixels across and no deeper than a rut: most of the ground is untouched, and none of it is under 0.
        let dipped = 0;
        let lowest = Infinity;
        for (const v of h) {
          if (v < Math.fround(OPEN)) dipped++;
          lowest = Math.min(lowest, v);
        }
        expect(lowest).toBeGreaterThanOrEqual(0);
        expect(dipped).toBeLessThan(W * H * 0.06);
      }
      // Across each seam: the row above it (the next chunk's lowest) dips where the row below it does, to a pixel.
      for (let ci = 0; ci < 3; ci++) {
        const below = chunks[ci]!.lit.heights!.subarray(0, W);
        const above = chunks[ci + 1]!.lit.heights!.subarray((H - 1) * W);
        const dips = (row: Float32Array) => Array.from(row).flatMap((v, x) => (v < OPEN - 0.2 ? [x] : []));
        const [a, b] = [dips(below), dips(above)];
        if (a.length === 0 && b.length === 0) continue;
        crossings++;
        expect(Math.abs(a.length - b.length), `seed ${seed}, seam ${ci}`).toBeLessThanOrEqual(2);
        for (const x of a) expect(b.some((bx) => Math.abs(bx - x) <= 1), `seed ${seed}, seam ${ci}, x ${x}`).toBe(true);
      }
    }
    expect(darkened).toBeGreaterThan(300);
    expect(crossings).toBeGreaterThan(1);
  }, 20_000);

  for (const [name, mat, look, biome, rise] of [['a dune', 'dune', desert, 'desert', 1.4], ['a drift', 'snowdrift', arctic, 'arctic', 1]] as const) {
    it(`${name}'s ridges rise only where its tiles are, each a long climb to a crest and a short fall past it, and run on across a chunk boundary`, () => {
      const src = band(11, mat, 6, 14);
      const [low, high] = [whole(src, look, biome, 0, true).heights!, whole(src, look, biome, 1, true).heights!];
      const at = (h: Float32Array, x: number, y: number) => h[y * W + x]!;
      let top = 0;
      let climbs = 0;
      let falls = 0;
      for (const h of [low, high]) {
        for (let y = 0; y < H - 1; y++) {
          for (let x = 0; x < W - 1; x++) {
            const inside = x >= 6 * T && x < 15 * T;
            // Beside the patch the ground is level.
            if (!inside) expect(at(h, x, y), `${x},${y}`).toBeCloseTo(OPEN, 5);
            top = Math.max(top, at(h, x, y));
            // Well inside it, along the wind (down and to the right of the screen): up the windward slope, down the slip face.
            if (x < 8 * T || x >= 13 * T) continue;
            const step = at(h, x + 1, y + 1) - at(h, x, y);
            if (step > 0) climbs++;
            else if (step < 0) falls++;
          }
        }
      }
      expect(top).toBeGreaterThan(OPEN + rise * 0.9);
      expect(top).toBeLessThanOrEqual(OPEN + rise + 1e-6);
      // The crest is 0.82 of the way along each wave, rounded by a pixel's width: two pixels in three climb, or more.
      expect(climbs / (climbs + falls)).toBeGreaterThan(0.64);
      expect(climbs / (climbs + falls)).toBeLessThan(0.9);
      // Across the seam: the lower chunk's top row and the upper chunk's bottom row are neighbours on one slope, no further apart than rows within a chunk are.
      let within = 0;
      let across = 0;
      for (let x = 8 * T; x < 13 * T; x++) {
        for (let y = 0; y < H - 1; y++) within = Math.max(within, Math.abs(at(low, x, y + 1) - at(low, x, y)));
        across = Math.max(across, Math.abs(at(low, x, 0) - at(high, x, H - 1)));
      }
      expect(across).toBeGreaterThan(0);
      expect(across).toBeLessThanOrEqual(within + 1e-6);
    });
  }

  it("the ridge's crest is where the painter's lit crest ends and its shaded slip face begins", () => {
    // A drift is snow all over, in three tones: the slip face is the shaded one (and so is a fleck here and there).
    const src = band(11, 'snowdrift', 6, 14);
    const p = whole(src, arctic, 'arctic', 0, true);
    const h = p.heights!;
    const hex = (i: number) => `#${[p.pixels[i * 4]!, p.pixels[i * 4 + 1]!, p.pixels[i * 4 + 2]!].map((n) => n.toString(16).padStart(2, '0')).join('')}`;
    const count = new Map<string, number>();
    for (let y = 0; y < H; y++) for (let x = 8 * T; x < 13 * T; x++) count.set(hex(y * W + x), (count.get(hex(y * W + x)) ?? 0) + 1);
    // The drift's own three tones are what it is mostly painted in; the rarest of them is the shade.
    const [base, , shade] = [...count].sort((a, b) => b[1] - a[1]).map(([c]) => c);
    let shadedFalling = 0;
    let shaded = 0;
    let plainClimbing = 0;
    let plain = 0;
    for (let y = 0; y < H - 1; y++) {
      for (let x = 8 * T; x < 13 * T; x++) {
        const i = y * W + x;
        const falling = h[i + W + 1]! < h[i]!;
        if (hex(i) === shade) {
          shaded++;
          if (falling) shadedFalling++;
        } else if (hex(i) === base) {
          plain++;
          if (!falling) plainClimbing++;
        }
      }
    }
    expect(shaded).toBeGreaterThan(1000);
    // But for the flecks, a shaded pixel is on the slip face; and the plain snow is the windward slope.
    expect(shadedFalling / shaded).toBeGreaterThan(0.7);
    expect(plainClimbing / plain).toBeGreaterThan(0.9);
  });
});
