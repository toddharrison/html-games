import { describe, expect, it, vi } from 'vitest';
import type { MaterialId } from '../../src/content/terrain';
import { BIOME_IDS } from '../../src/content/biomes';
import type { Tile } from '../../src/sim/terrain';
import { paintGround, type GroundSource } from '../../src/render/views/ground';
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

import { GroundPainter } from '../../src/render/views/ground';
import { hashSeed } from '../../src/sim/rng';
/** The ground's own heights (render/lit/heights/ground.ts, part of `HEIGHTS`). */
import * as HEIGHTS from '../../src/render/lit/heights/ground';
import type { BiomeId } from '../../src/content/biomes';

describe("the ground under the light (the painter's `lit`)", () => {
  const W = ROWS * T;
  const H = C * T;
  const L = HEIGHTS.groundLevel;
  const OPEN = L.open;
  const painter = (src: GroundSource, look: Look, biome: BiomeId, ci: number, lit: boolean) => {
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
  /**
   * A made-up terrain (as tests/render/oldArt.test.ts's): blocks of three tiles by three, each one
   * material by a hash of where it is, so water, banks, woods, rock, roads, rails, dunes, drifts,
   * ice, wadis, and glass lie beside open ground and each other; the seed has old ruts in every look.
   */
  const MATS: MaterialId[] = ['ground', 'ground', 'ground', 'water', 'ground', 'forest', 'rock', 'ground', 'road', 'shallows', 'dune', 'ground', 'building', 'snowdrift', 'farmland', 'hedgerow', 'ice', 'thinIce', 'glass', 'rail', 'wadi', 'crater', 'mine', 'factory', 'tankTrap'];
  const matAt = (col: number, row: number) => MATS[hashSeed(Math.floor(col / 3), Math.floor(row / 3), 0x01d) % MATS.length]!;
  const TERRAIN: GroundSource = {
    seed: 7,
    rows: ROWS,
    tile: (col, row) => (col < 0 || row < 0 || row >= ROWS ? undefined : { mat: matAt(col, row), state: 'intact', hp: 1, variant: (col * 3 + row) & 3 }),
  };
  const LOOKED = BIOME_IDS.flatMap((biome) => LOOKS[biome].map((look) => ({ biome, look })));
  const hexAt = (px: Uint8ClampedArray, i: number) => `#${[px[i * 4]!, px[i * 4 + 1]!, px[i * 4 + 2]!].map((n) => n.toString(16).padStart(2, '0')).join('')}`;
  /** The sim tile under pixel `i` of chunk `ci`. */
  const tileOf = (ci: number, i: number) => matAt(ci * C + C - 1 - Math.floor(Math.floor(i / W) / T), Math.floor((i % W) / T));
  /** A colour darkened as an old rut darkens it (`RUTS.shade`, through the same clamped bytes). */
  const shaded = (hex: string) => {
    const n = parseInt(hex.slice(1), 16);
    const out = new Uint8ClampedArray([((n >> 16) & 255) * 0.78, ((n >> 8) & 255) * 0.78, (n & 255) * 0.78]);
    return `#${[...out].map((v) => v.toString(16).padStart(2, '0')).join('')}`;
  };

  it('without `lit` no heights are made; with it, one a pixel, the same bytes twice', () => {
    const plain = painter(TERRAIN, summer, 'temperate', 1, false);
    expect(plain.heights).toBeNull();
    expect(plain.pixels).toEqual(paintGround(TERRAIN, summer, pal, 1, C, T));
    const [a, b] = [painter(TERRAIN, summer, 'temperate', 1, true), painter(TERRAIN, summer, 'temperate', 1, true)];
    expect(a.heights).toBeInstanceOf(Float32Array);
    expect(a.heights!.length).toBe(W * H);
    expect(a.pixels).toEqual(b.pixels);
    expect(a.heights).toEqual(b.heights);
  });

  it('paints the same ground tone for tone in every look, with the light painted into it taken out', () => {
    for (const { biome, look } of LOOKED) {
      const p = lookPalette(biome, look);
      const rutless = { ...look, ruts: 0 };
      const stoneLit = new Set([p.stoneHi, p.stoneDark]);
      const leafLit = new Set([p.canopyLight, p.canopyShadow]);
      const shade = new Set([p.canopy, p.dirt, p.grassDark]);
      for (let ci = 0; ci < 3; ci++) {
        const old = painter(TERRAIN, rutless, biome, ci, false).pixels;
        const lit = painter(TERRAIN, rutless, biome, ci, true).pixels;
        for (let i = 0; i < W * H; i++) {
          const [o, l] = [hexAt(old, i), hexAt(lit, i)];
          if (o === l) continue;
          const mat = tileOf(ci, i);
          // A dune's or a drift's crest and slip face; a stone's lit and shaded pixels, now its own colour; a shrub's lit top and shadow, now its leaves; the canopy's shade in a wood's litter and floor.
          const ok = mat === 'dune' || mat === 'snowdrift' || (stoneLit.has(o) && l === p.stone) || (leafLit.has(o) && l === p.canopy) || (o === p.canopyShadow && shade.has(l));
          expect(ok, `${biome} ${look.id} chunk ${ci} pixel ${i % W},${Math.floor(i / W)} (${mat}): ${o} became ${l}`).toBe(true);
        }
      }
    }
  }, 60_000);

  it('leaves no pixel of a colour the old painter used only for light, in any look', () => {
    for (const { biome, look } of LOOKED) {
      const p = lookPalette(biome, look);
      const own = new Set<string>();
      const darkened = new Set<string>();
      let rutted = 0;
      for (let ci = 0; ci < 3; ci++) {
        const old = painter(TERRAIN, { ...look, ruts: 0 }, biome, ci, false).pixels;
        const withRuts = painter(TERRAIN, look, biome, ci, false).pixels;
        for (let i = 0; i < W * H; i++) {
          own.add(hexAt(old, i));
          if (hexAt(withRuts, i) !== hexAt(old, i)) rutted++;
        }
      }
      for (const c of own) darkened.add(shaded(c));
      // Only for light: a rut's darkening of every colour, a stone's lit pixel, the canopy's shade; but never a colour the ground has of itself.
      const lightOnly = new Set([...darkened, p.stoneHi, p.canopyShadow].filter((c) => c === p.stoneHi || c === p.canopyShadow || !own.has(c)));
      expect(rutted, `${biome} ${look.id} has old ruts`).toBeGreaterThan(100);
      for (let ci = 0; ci < 3; ci++) {
        const lit = painter(TERRAIN, look, biome, ci, true).pixels;
        for (let i = 0; i < W * H; i++) expect(lightOnly.has(hexAt(lit, i)), `${biome} ${look.id} chunk ${ci} pixel ${i % W},${Math.floor(i / W)}: ${hexAt(lit, i)}`).toBe(false);
      }
    }
  }, 180_000);

  it("a dune's or a drift's colours are its ground's own flecks, no crest or slip face painted", () => {
    for (const [mat, biome] of [['dune', 'desert'], ['snowdrift', 'arctic']] as const) {
      for (const look of LOOKS[biome]) {
        const lit = painter(band(11, mat, 6, 14), look, biome, 0, true).pixels;
        const count = new Map<string, number>();
        let n = 0;
        for (let y = 0; y < H; y++) {
          for (let x = 7 * T; x < 14 * T; x++) {
            count.set(hexAt(lit, y * W + x), (count.get(hexAt(lit, y * W + x)) ?? 0) + 1);
            n++;
          }
        }
        // Whatever ramp it is painted in, its base is most of it and its light and dark flecks are the painter's share of each (5% and 10%), not a third of it in bands.
        const [, ...rest] = [...count.values()].sort((a, b) => b - a);
        for (const c of rest) expect(c / n, `${mat} ${look.id}`).toBeLessThan(0.14);
      }
    }
  });

  it('lies level and lowest on water, level on ice, a wadi, and glass, and a bank meets the water at its height', () => {
    const seen = new Set<MaterialId>();
    for (const { biome, look } of LOOKED) {
      for (let ci = 0; ci < 3; ci++) {
        const lit = painter(TERRAIN, look, biome, ci, true);
        const h = lit.heights!;
        const p = lookPalette(biome, look);
        const water = new Set([p.water, p.waterDeep, p.shallow, p.silt]);
        let lowest = Infinity;
        for (let i = 0; i < W * H; i++) lowest = Math.min(lowest, h[i]!);
        expect(lowest).toBe(0);
        for (let i = 0; i < W * H; i++) {
          const [x, y] = [i % W, Math.floor(i / W)];
          // The middle of each tile with its own kind all round it, clear of anything lapping onto its edges.
          if (x % T < 4 || x % T > 11 || y % T < 4 || y % T > 11) continue;
          const [col, row] = [ci * C + C - 1 - Math.floor(y / T), Math.floor(x / T)];
          const mat = matAt(col, row);
          if ([-1, 0, 1].some((dc) => [-1, 0, 1].some((dr) => matAt(col + dc, row + dr) !== mat || row + dr < 0 || row + dr >= ROWS))) continue;
          const want = { water: 0, shallows: 0, thinIce: 0, ice: L.ice, wadi: L.wadi, glass: OPEN } as Partial<Record<MaterialId, number>>;
          if (want[mat] === undefined) continue;
          expect(h[i], `${biome} ${look.id} ${mat} at ${x},${y}`).toBeCloseTo(want[mat]!, 5);
          seen.add(mat);
        }
        // The painted water is at 0, and wherever it meets anything else that is a step of under a quarter of a pixel (mostly none: a bank lies level with the water as far as its edge wanders).
        for (let y = 0; y < H; y++) {
          for (let x = 0; x < W - 1; x++) {
            const [a, b] = [y * W + x, y * W + x + 1];
            if (water.has(hexAt(lit.pixels, a))) expect(h[a]).toBe(0);
            if (water.has(hexAt(lit.pixels, a)) !== water.has(hexAt(lit.pixels, b))) expect(Math.max(h[a]!, h[b]!), `${biome} ${look.id} chunk ${ci} at ${x},${y}`).toBeLessThan(0.25);
          }
        }
      }
    }
    expect([...seen].sort()).toEqual(['glass', 'ice', 'shallows', 'thinIce', 'wadi', 'water']);
  }, 60_000);

  it('is gentle everywhere and runs on across every chunk boundary', () => {
    for (const { biome, look } of LOOKED) {
      const chunks = [0, 1, 2].map((ci) => painter(TERRAIN, look, biome, ci, true).heights!);
      let within = 0;
      for (const h of chunks) {
        for (let y = 0; y < H; y++) {
          for (let x = 0; x < W; x++) {
            if (x + 1 < W) within = Math.max(within, Math.abs(h[y * W + x + 1]! - h[y * W + x]!));
            if (y + 1 < H) within = Math.max(within, Math.abs(h[(y + 1) * W + x]! - h[y * W + x]!));
          }
        }
      }
      // Nowhere does the ground step as much as a pixel from one pixel to the next: nothing in it throws a shadow that reads as a wall.
      expect(within, `${biome} ${look.id}`).toBeLessThan(1);
      for (let ci = 0; ci < 2; ci++) {
        // The lower chunk's top row and the upper one's bottom row are neighbours, no further apart than neighbours within a chunk, and mostly the same.
        let across = 0;
        let same = 0;
        for (let x = 0; x < W; x++) {
          const d = Math.abs(chunks[ci]![x]! - chunks[ci + 1]![(H - 1) * W + x]!);
          across = Math.max(across, d);
          if (d < 0.05) same++;
        }
        expect(across, `${biome} ${look.id} seam ${ci}`).toBeLessThanOrEqual(within);
        expect(same / W, `${biome} ${look.id} seam ${ci}`).toBeGreaterThan(0.6);
      }
    }
  }, 60_000);

  it('an old rut is a trough under the pixels the old painter darkened, lower than the ground beside it', () => {
    let darkened = 0;
    let dips = 0;
    for (const seed of [5, 9, 12]) {
      for (let ci = 0; ci < 4; ci++) {
        const rutted = { ...summer, ruts: 1 };
        const bare = { ...summer, ruts: 0 };
        const [old, oldBare] = [painter(field(seed), rutted, 'temperate', ci, false).pixels, painter(field(seed), bare, 'temperate', ci, false).pixels];
        const [h, hBare] = [painter(field(seed), rutted, 'temperate', ci, true).heights!, painter(field(seed), bare, 'temperate', ci, true).heights!];
        for (let i = 0; i < W * H; i++) {
          // A rut only ever lowers the ground.
          expect(h[i]!).toBeLessThanOrEqual(hBare[i]!);
          if (hexAt(old, i) === hexAt(oldBare, i)) continue;
          darkened++;
          expect(h[i]!, `seed ${seed} chunk ${ci} pixel ${i % W},${Math.floor(i / W)}`).toBeLessThan(hBare[i]!);
          dips += hBare[i]! - h[i]!;
          // Lower than the ground three pixels to either side of it.
          const x = i % W;
          if (x >= 3 && x < W - 3) expect(h[i]!).toBeLessThan(Math.max(h[i - 3]!, h[i + 3]!));
        }
      }
    }
    expect(darkened).toBeGreaterThan(300);
    expect(dips / darkened).toBeGreaterThan(HEIGHTS.ruts.depth * 0.5);
  }, 30_000);

  for (const [name, mat, biome, lookId] of [
    ['a dune field in pale sand', 'dune', 'desert', 'paleSand'],
    ['a dune field on the stony plain', 'dune', 'desert', 'hamada'],
    ['a drift in deep snow', 'snowdrift', 'arctic', 'deepSnow'],
    ['a drift on windswept snow', 'snowdrift', 'arctic', 'windswept'],
  ] as const) {
    it(`${name}: ridges rise and fall across the wind and fade at the patch's edge, running on across a chunk boundary`, () => {
      // Nothing stamped and no ruts, so open ground is level.
      const look = { ...LOOKS[biome].find((l) => l.id === lookId)!, decalDensity: 0, ruts: 0 };
      const D = HEIGHTS.drifts;
      const heap = { ...D[mat], ...(D.byLook as Record<string, { base: number; ridge: number }>)[lookId] };
      const lip = mat === 'snowdrift' ? HEIGHTS.fringeRise.snow : 0;
      const src = band(11, mat, 6, 14);
      const [low, high] = [painter(src, look, biome, 0, true).heights!, painter(src, look, biome, 1, true).heights!];
      const at = (h: Float32Array, x: number, y: number) => h[y * W + x]!;
      let top = 0;
      let climbs = 0;
      let falls = 0;
      for (const h of [low, high]) {
        for (let y = 0; y < H - 1; y++) {
          for (let x = 0; x < W - 1; x++) {
            // Clear of the patch and its blown fringe, the ground is open and level.
            if (x < 6 * T - 6 || x >= 15 * T + 6) expect(at(h, x, y), `${x},${y}`).toBeCloseTo(OPEN, 5);
            // At its very edge, it is as high as the fringe it spills.
            if (x === 6 * T || x === 15 * T - 1) expect(at(h, x, y) - OPEN, `${x},${y}`).toBeLessThan(lip + 0.05);
            top = Math.max(top, at(h, x, y));
            // Well inside it, along the wind (down and to the right of the screen): up the windward slope, down the slip face.
            if (x < 8 * T || x >= 13 * T) continue;
            const step = at(h, x + 1, y + 1) - at(h, x, y);
            if (step > 0) climbs++;
            else if (step < 0) falls++;
          }
        }
      }
      expect(top).toBeGreaterThan(OPEN + heap.base + heap.ridge * 0.8);
      expect(top).toBeLessThanOrEqual(OPEN + heap.base + heap.ridge + 1e-5);
      // The crest is 0.82 of the way along each wave, rounded by a pixel's width: two pixels in three climb, or more.
      expect(climbs / (climbs + falls)).toBeGreaterThan(0.64);
      expect(climbs / (climbs + falls)).toBeLessThan(0.9);
      // Across the seam: the lower chunk's top row and the upper chunk's bottom row are neighbours on one slope, no further apart than rows within a chunk are.
      let within = 0;
      let across = 0;
      for (let x = 6 * T; x < 15 * T; x++) {
        for (let y = 0; y < H - 1; y++) within = Math.max(within, Math.abs(at(low, x, y + 1) - at(low, x, y)));
        across = Math.max(across, Math.abs(at(low, x, 0) - at(high, x, H - 1)));
      }
      expect(across).toBeGreaterThan(0);
      expect(across).toBeLessThanOrEqual(within + 1e-6);
    });
  }
});

import { Terrain } from '../../src/sim/terrain';
import { TERRAIN_GEN } from '../../src/content/tuning';
import { hashOf } from '../../src/render/lit/old';

// render/lit/old.ts (for `hashOf`) loads Phaser.
vi.mock('phaser', () => ({ default: { Textures: { CanvasTexture: class {} }, BlendModes: { ADD: 1 }, TintModes: { FILL: 1, MULTIPLY: 0 }, Scene: class {} } }));

describe("a rail cutting's ground under the light (SPEC §4.6 \"Bridges that fall in a city\", part 2)", () => {
  const W = ROWS * T;
  const H = C * T;
  const OPEN = HEIGHTS.groundLevel.open;
  // A temperate city with its cuttings on: a one-track cutting in columns 70 to 72 (chunk 4) and a two-track one in 150 to 154 (chunk 9).
  const city = new Terrain(1, ROWS, { biome: 'temperate', approach: 'urban', cutting: 'on' });
  city.ensure(0, 11 * C * TERRAIN_GEN.tileSize - 1);
  const look = lookFor('temperate', city.seed);
  const painted = (ci: number, lit: boolean) => {
    const p = lit ? new GroundPainter(city, look, lookPalette('temperate', look), ci, C, T, { lit: true }) : new GroundPainter(city, look, lookPalette('temperate', look), ci, C, T);
    for (let lc = 0; lc < C; lc++) p.paintColumn(lc);
    return p;
  };
  const ofCut = (c: number, r: number) => city.tile(c, r)?.mat === 'cutting' || city.tile(c, r)?.under === 'cutting';
  const cutCols = (ci: number) => Array.from({ length: C }, (_, lc) => ci * C + lc).filter((c) => Array.from({ length: ROWS }, (_, r) => r).some((r) => ofCut(c, r)));
  /** The pixel index of tile-local (xi, yi) of (col, row) in chunk `ci`. */
  const at = (ci: number, col: number, row: number, xi: number, yi: number) => ((C - 1 - (col - ci * C)) * T + yi) * W + row * T + xi;
  const CHUNKS = [4, 9];

  it('lays the two kinds of cutting this test reads', () => {
    expect(cutCols(4)).toEqual([70, 71, 72]);
    expect(cutCols(9)).toEqual([150, 151, 152, 153, 154]);
  });

  it('is 0 under the floor and under every bridge over it, and under the crossing in its middle', () => {
    for (const ci of CHUNKS) {
      const h = painted(ci, true).heights!;
      const cols = cutCols(ci);
      for (const col of cols) {
        for (let r = 0; r < ROWS; r++) {
          const t = city.tile(col, r)!;
          const middle = col !== cols[0] && col !== cols.at(-1);
          if (t.mat !== 'cutting' && t.under !== 'cutting' && !middle) continue;
          for (let yi = 0; yi < T; yi++) for (let xi = 0; xi < T; xi++) expect(h[at(ci, col, r, xi, yi)], `${col},${r} ${t.mat}`).toBe(0);
        }
      }
    }
  });

  it("ramps the crossing's road in a shoulder's column from the street at the outer edge to the floor at the inner, with no step", () => {
    let ramps = 0;
    for (const ci of CHUNKS) {
      const h = painted(ci, true).heights!;
      const cols = cutCols(ci);
      const [lo, hi] = [cols[0]!, cols.at(-1)!];
      for (let r = 0; r < ROWS; r++) {
        if (ofCut(lo, r)) continue;
        // Down the screen across the whole cutting and a tile either side, along every pixel column of the crossing's row.
        for (let xi = 0; xi < T; xi++) {
          let prev: number | undefined;
          for (let col = hi + 1; col >= lo - 1; col--) {
            for (let yi = 0; yi < T; yi++) {
              const v = h[at(ci, col, r, xi, yi)]!;
              if (prev !== undefined) expect(Math.abs(v - prev), `row ${r} column ${col} at ${xi},${yi}`).toBeLessThan(1);
              prev = v;
            }
          }
          // The outer edge of the lower shoulder meets the street; its inner edge is all but the floor.
          expect(h[at(ci, lo, r, xi, T - 1)]!).toBeGreaterThan(OPEN);
          expect(h[at(ci, lo, r, xi, 0)]!).toBeLessThan(0.1);
        }
        ramps++;
      }
    }
    expect(ramps).toBeGreaterThanOrEqual(2 * 3);
  });

  it("ramps the crossing's rail in a track at a district's end, where the band has no shoulder on that side, from the street's ground at the chunk's edge to the floor, with no step", () => {
    // Battle seed 4's industrial city (its terrain seed): cuttings at columns 92 to 95 and 124 to 127, a track outermost at the top of each, the street beyond it in the next chunk.
    const ind = new Terrain(1321456100, ROWS, { biome: 'industrial', approach: 'urban', cutting: 'on' });
    ind.ensure(0, 10 * C * TERRAIN_GEN.tileSize - 1);
    const look = lookFor('industrial', ind.seed);
    const heightsOf = (ci: number) => {
      const p = new GroundPainter(ind, look, lookPalette('industrial', look), ci, C, T, { lit: true });
      for (let lc = 0; lc < C; lc++) p.paintColumn(lc);
      return p.heights!;
    };
    let ramps = 0;
    for (const hi of [95, 127]) {
      const ci = Math.floor(hi / C);
      expect(hi % C, 'the band ends at the chunk').toBe(C - 1);
      expect(ind.tile(hi, 0)!.mat === 'cutting' || ind.tile(hi, 0)!.under === 'cutting').toBe(true);
      expect(ind.tile(hi + 1, 0)!.mat === 'cutting' || ind.tile(hi + 1, 0)!.under === 'cutting').toBe(false);
      const [here, above] = [heightsOf(ci), heightsOf(ci + 1)];
      for (let r = 0; r < ROWS; r++) {
        const t = ind.tile(hi, r)!;
        if (t.mat === 'cutting' || t.under === 'cutting') continue;
        expect(t.mat).toBe('rail');
        for (let xi = 0; xi < T; xi++) {
          // Up the screen from the band's middle to the street beyond: this chunk's top rows, then the next one's bottom rows.
          const column = [...Array.from({ length: T }, (_, yi) => here[(T - 1 - yi) * W + r * T + xi]!), ...Array.from({ length: T }, (_, yi) => above[(H - 1 - yi) * W + r * T + xi]!)];
          for (let k = 1; k < column.length; k++) expect(Math.abs(column[k]! - column[k - 1]!), `row ${r} at ${xi}, ${k}`).toBeLessThan(1);
          expect(column[0]!).toBeLessThan(0.1);
          expect(column[T - 1]!).toBeGreaterThan(OPEN);
        }
        ramps++;
      }
    }
    expect(ramps).toBe(6);
  });

  it("keeps the old painter's pixels and the lit painter's colours, and every height but the cutting's and its bridges' ends, as they were", () => {
    const REACH = 7;
    const pins: Record<number, [string, string, string]> = { 4: ['e382cbec', '4664536c', '3357daff'], 9: ['36409e67', '9a9e180f', '17cd24cb'] };
    for (const ci of CHUNKS) {
      const lit = painted(ci, true);
      const h = Float32Array.from(lit.heights!);
      const cols = new Set(cutCols(ci));
      const bridges = [...cols].flatMap((c) => Array.from({ length: ROWS }, (_, r) => r).filter((r) => city.tile(c, r)!.under === 'cutting').map((r) => [c, r] as const));
      for (let y = 0; y < H; y++) {
        for (let x = 0; x < W; x++) {
          const col = ci * C + C - 1 - Math.floor(y / T);
          const near = cols.has(col) || bridges.some(([c, r]) => x >= r * T - REACH && x < r * T + T + REACH && y >= (C - 1 - (c - ci * C)) * T - REACH && y < (C - 1 - (c - ci * C)) * T + T + REACH);
          if (near) h[y * W + x] = 0;
        }
      }
      // Pinned from the painter before the cutting was drawn (section 3's record of what must not change).
      expect([hashOf(painted(ci, false).pixels), hashOf(lit.pixels), hashOf(h)], `chunk ${ci}`).toEqual(pins[ci]);
    }
  });
});
