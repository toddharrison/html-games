import { describe, expect, it } from 'vitest';
import { MODES } from '../../src/content/modes';
import { TERRAIN_GEN } from '../../src/content/tuning';
import { Terrain, type TerrainRecipe } from '../../src/sim/terrain';
import { neighborOf } from '../../src/sim/terrain/features';
import { overpassOf } from '../../src/sim/terrain/overpasses';
import { resolve, type FortressSpec } from '../../src/sim/terrain/recipe';
import { railLine } from '../../src/sim/world';

/**
 * The terrain's chunk cache (`neighborOf` in sim/terrain/features.ts) is shared by every terrain in a
 * process, so its key must hold everything of the recipe that what it caches (a chunk's features and
 * its river) reads. Two terrains that differ only in a part the key left out would share a chunk:
 * the second built would get the first's. Properties over several seeds, never a pinned layout.
 */

const TS = TERRAIN_GEN.tileSize;
const CHUNK = TERRAIN_GEN.chunkCols;
const ROWS = 21;
const plain: TerrainRecipe = { biome: 'temperate', approach: null };

/** Every tile of the first `chunks` chunks, written out. */
function tiles(seed: number, recipe: TerrainRecipe, chunks: number): string {
  const t = new Terrain(seed, ROWS, recipe);
  t.ensure(0, chunks * CHUNK * TS - 1);
  const out: string[] = [];
  for (let col = 0; col < chunks * CHUNK; col++) for (let row = 0; row < ROWS; row++) out.push(JSON.stringify(t.tile(col, row)));
  return out.join('\n');
}

/** Other seeds' chunks, enough of them to push everything else out of the cache (it holds 96). */
function flush(): void {
  for (let ci = 0; ci < 100; ci++) neighborOf(999, ci, ROWS, resolve(plain));
}

/**
 * Two recipes that differ only in one part: each terrain built after the other is the terrain built
 * alone, whichever comes first. Returns how many seeds the two differed on at all (so a test can
 * ask that the part mattered somewhere).
 */
function neverShared(seeds: readonly number[], a: TerrainRecipe, b: TerrainRecipe, chunks: number): number {
  let differed = 0;
  for (const seed of seeds) {
    flush();
    const aloneA = tiles(seed, a, chunks);
    flush();
    const aloneB = tiles(seed, b, chunks);
    if (aloneA !== aloneB) differed++;
    flush();
    expect(tiles(seed, a, chunks), `seed ${seed}: the first built`).toBe(aloneA);
    expect(tiles(seed, b, chunks), `seed ${seed}: built after the other`).toBe(aloneB);
    flush();
    expect(tiles(seed, b, chunks), `seed ${seed}: the first built`).toBe(aloneB);
    expect(tiles(seed, a, chunks), `seed ${seed}: built after the other`).toBe(aloneA);
  }
  return differed;
}

const SEEDS = [1, 2, 3, 4, 5, 6, 7, 8];

describe("the terrain's chunk cache: a rail line's crossovers", () => {
  const line = railLine();
  const withCrossovers: TerrainRecipe = { ...plain, line };
  const without: TerrainRecipe = { ...plain, line: { ...line, crossovers: [] } };
  /** Far enough to take in both crossovers and the chunks beside them. */
  const chunks = Math.ceil(Math.max(...line.crossovers!) / CHUNK) + 3;

  it('never hands two lines that differ only in their crossovers the same chunk, whichever is built first', { timeout: 120_000 }, () => {
    expect(neverShared(SEEDS, withCrossovers, without, chunks)).toBeGreaterThan(0);
  });

  it('keys a chunk by them', () => {
    // A river is barred from the chunks near a crossover (sim/terrain/rivers.ts), so the chunk's river reads them.
    for (let ci = 0; ci < chunks; ci++) expect(neighborOf(5, ci, ROWS, resolve(withCrossovers))).not.toBe(neighborOf(5, ci, ROWS, resolve(without)));
    expect(neighborOf(5, 4, ROWS, resolve({ ...plain, line: { ...line } }))).toBe(neighborOf(5, 4, ROWS, resolve(withCrossovers)));
  });
});

describe("the terrain's chunk cache: a fortress's gate widths", () => {
  const f = MODES.breach.fortress!;
  const spec = (gateWidth: readonly [number, number]): FortressSpec => ({ col: 9 * CHUNK + 6, guns: f.guns.normal, gates: f.gates, gateWidth });
  const narrow: TerrainRecipe = { ...plain, fortress: spec([3, 3]) };
  const wide: TerrainRecipe = { ...plain, fortress: spec([6, 6]) };

  it('never hands two fortresses that differ only in their gate widths the same chunk, whichever is built first', { timeout: 120_000 }, () => {
    expect(neverShared(SEEDS, narrow, wide, 11)).toBeGreaterThan(SEEDS.length / 2);
  });

  it('keys a chunk by them', () => {
    expect(neighborOf(5, 9, ROWS, resolve(narrow))).not.toBe(neighborOf(5, 9, ROWS, resolve(wide)));
    expect(neighborOf(5, 9, ROWS, resolve({ ...plain, fortress: spec([3, 3]) }))).toBe(neighborOf(5, 9, ROWS, resolve(narrow)));
  });
});

describe("the terrain's chunk cache and a city's overpasses", () => {
  // An overpass is painted over a column's lots as the column is painted (`overpassColumn`, asked by
  // `paintColumn` in sim/terrain/chunk.ts), outside the cache: a chunk's features and its river never
  // read the overpass's share, so the key need not hold it. If a later change made them read it, this fails.
  const city = (overpass?: 'on' | 'off'): TerrainRecipe => ({ biome: 'temperate', approach: 'urban', ...(overpass ? { overpass } : {}) });

  it("caches the same chunk for a city whatever the overpass's share", { timeout: 60_000 }, () => {
    let laid = 0;
    for (const seed of SEEDS) {
      const on = resolve(city('on'));
      for (let ci = 0; ci < 12; ci++) if (overpassOf(seed, ci, ROWS, on)) laid++;
      for (let ci = 0; ci < 12; ci++) {
        const made = [city('on'), city('off'), city()].map((rc) => {
          flush();
          return neighborOf(seed, ci, ROWS, resolve(rc));
        });
        expect(made[1], `seed ${seed} chunk ${ci}: none`).toEqual(made[0]);
        expect(made[2], `seed ${seed} chunk ${ci}: the tuning's share`).toEqual(made[0]);
      }
    }
    // The cities had overpasses to differ by.
    expect(laid).toBeGreaterThan(SEEDS.length);
  });
});
