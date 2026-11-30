import { describe, expect, it } from 'vitest';
import { APPROACH_IDS } from '../../src/content/approaches';
import { BIOME_IDS } from '../../src/content/biomes';
import { TERRAIN_GEN } from '../../src/content/tuning';
import { chunkRiver, riverCenter, Terrain, type River, type TerrainRecipe } from '../../src/sim/terrain';

/**
 * The way forward at a river (SPEC §4.2; user's playtest, Nov 2026: "sometimes it's too tight,
 * sometimes there are rocks right at the exit to a river crossing"): the lane always has a ford,
 * and every ford and bridge leads to the lane over ground rock never covers.
 */

const FIELD = 21;
const TS = TERRAIN_GEN.tileSize;
const CHUNK = TERRAIN_GEN.chunkCols;
const CHUNKS = 16;
const SEEDS = [1, 2, 3, 4, 5, 6];
const RECIPES: TerrainRecipe[] = BIOME_IDS.flatMap((biome) => [null, ...APPROACH_IDS].map((approach) => ({ biome, approach })));
const name = (r: TerrainRecipe) => `${r.biome}/${r.approach ?? 'mix'}`;

/** Every river in the first chunks of a seed's battlefield, with the terrain generated round it. */
function rivers(seed: number, recipe: TerrainRecipe): { t: Terrain; rv: River }[] {
  const t = new Terrain(seed, FIELD, recipe);
  t.ensure(0, (CHUNKS + 3) * CHUNK * TS);
  const out: { t: Terrain; rv: River }[] = [];
  for (let ci = 0; ci < CHUNKS; ci++) {
    const rv = chunkRiver(seed, ci, FIELD, recipe);
    if (rv) out.push({ t, rv });
  }
  return out;
}

const crossings = (rv: River): [number, number][] => [...rv.fords, ...(rv.bridge ? [rv.bridge.rows] : [])];
const laneRow = (t: Terrain, col: number) => t.laneY((col + 0.5) * TS) / TS;

/**
 * Whether a hull leaving a crossing on one bank (`side` 1: ahead of it, -1: behind) can drive to
 * the lane without meeting rock: over tiles with rock-free ground three rows wide (the hull's
 * ground box is two), never turning back toward the river, and never steeper than a row a column.
 */
function reachesLane(t: Terrain, rv: River, [a, b]: [number, number], side: 1 | -1): boolean {
  const rock = (c: number, r: number) => r < 0 || r >= FIELD || t.tile(c, r)?.mat === 'rock';
  const clear = (c: number, r: number) => !rock(c, r - 1) && !rock(c, r) && !rock(c, r + 1);
  const mid = Math.floor((a + b) / 2);
  const c0 = Math.floor(riverCenter(rv, mid + 0.5, FIELD) + side * (rv.half + 1));
  let rows = new Set<number>([mid]);
  if (!clear(c0, mid)) return false;
  for (let d = 0; d <= TERRAIN_GEN.crossing.run + TERRAIN_GEN.riverMargin + 2; d++) {
    const col = c0 + side * d;
    if ([...rows].some((r) => Math.abs(r + 0.5 - laneRow(t, col)) < 1)) return true;
    const next = new Set<number>();
    for (const r of rows) for (const step of [-1, 0, 1]) if (clear(col + side, r + step) && (step === 0 || clear(col, r + step))) next.add(r + step);
    rows = next;
    if (rows.size === 0) return false;
  }
  return false;
}

describe('river crossings and the way forward', () => {
  it('every river is shallow all the way across where the lane meets it', { timeout: 60_000 }, () => {
    let seen = 0;
    for (const recipe of RECIPES) {
      for (const seed of SEEDS) {
        for (const { t, rv } of rivers(seed, recipe)) {
          seen++;
          const col = Math.floor(riverCenter(rv, FIELD / 2, FIELD));
          const lane = laneRow(t, Math.floor(riverCenter(rv, laneRow(t, col), FIELD)));
          if (recipe.approach === 'urban') {
            // A city's boulevard crosses on a road bridge as wide as it is, and a ford is kept elsewhere.
            const span = rv.bridge!.rows;
            expect(rv.bridge!.mat).toBe('bridge');
            expect(lane >= span[0] && lane <= span[1], `${name(recipe)} seed ${seed}: bridge rows ${span}, lane ${lane.toFixed(1)}`).toBe(true);
            expect(span[1] - span[0]).toBeGreaterThanOrEqual(TERRAIN_GEN.city.boulevard[0]);
            expect(span[1] - span[0]).toBeLessThanOrEqual(TERRAIN_GEN.city.boulevard[1]);
          } else {
            const ford = rv.fords.find(([a, b]) => lane >= a && lane <= b);
            expect(ford, `${name(recipe)} seed ${seed}: no ford on the lane (row ${lane.toFixed(1)}, fords ${JSON.stringify(rv.fords)})`).toBeDefined();
            expect(ford![1] - ford![0]).toBe(TERRAIN_GEN.crossing.laneFord);
          }
          // No deep water anywhere along the lane's middle three rows as it crosses. (Open water
          // only: an arctic river's thin ice can't be told from a frozen lake's beside it.)
          if (rv.channel !== 'water') continue;
          for (let c = col - 9; c <= col + 9; c++) {
            const r = Math.floor(laneRow(t, c));
            for (const row of [r - 1, r, r + 1]) expect(t.tile(c, row)!.mat, `${name(recipe)} seed ${seed} col ${c} row ${row}`).not.toBe('water');
          }
        }
      }
    }
    expect(seen).toBeGreaterThan(300);
  });

  it('every ford and bridge leads to the lane on both banks, over ground clear of rock', { timeout: 60_000 }, () => {
    let checked = 0;
    for (const recipe of RECIPES) {
      for (const seed of SEEDS) {
        for (const { t, rv } of rivers(seed, recipe)) {
          for (const rowsOf of crossings(rv)) {
            for (const side of [1, -1] as const) {
              checked++;
              expect(reachesLane(t, rv, rowsOf, side), `${name(recipe)} seed ${seed}: crossing rows ${rowsOf} of the river at column ${rv.col.toFixed(0)}, ${side > 0 ? 'far' : 'near'} bank`).toBe(true);
            }
          }
        }
      }
    }
    expect(checked).toBeGreaterThan(1000);
  });

  it('fords keep a row of deep water between them, and a bridge a row from any ford', { timeout: 60_000 }, () => {
    for (const recipe of RECIPES.slice(0, 12)) {
      for (const seed of SEEDS) {
        for (const { rv } of rivers(seed, recipe)) {
          const sorted = rv.fords.slice().sort((p, q) => p[0] - q[0]);
          for (let i = 1; i < sorted.length; i++) expect(sorted[i]![0]).toBeGreaterThan(sorted[i - 1]![1]);
          for (const [a, b] of rv.fords) {
            expect(a).toBeGreaterThanOrEqual(0);
            expect(b).toBeLessThanOrEqual(FIELD);
            if (rv.bridge) expect(rv.bridge.rows[0] >= b + 1 || rv.bridge.rows[1] <= a - 1).toBe(true);
          }
        }
      }
    }
  });

  it('rivers are still forded in two places about half the time, and the river approach is still mostly bridged', { timeout: 60_000 }, () => {
    const count = (recipe: TerrainRecipe) => {
      let n = 0;
      let fords = 0;
      let bridged = 0;
      for (let seed = 1; seed <= 20; seed++) {
        for (const { rv } of rivers(seed, recipe)) {
          n++;
          fords += rv.fords.length;
          if (rv.bridge) bridged++;
        }
      }
      return { fords: fords / n, bridged: bridged / n };
    };
    const mix = count({ biome: 'temperate', approach: null });
    expect(mix.fords).toBeGreaterThan(1.3);
    expect(mix.fords).toBeLessThan(1.8);
    expect(count({ biome: 'temperate', approach: 'river' }).bridged).toBeGreaterThan(0.5);
  });
});

describe('room between rock', () => {
  it('no gap in the rock is narrower than the minimum, outside rivers and the ground kept clear for crossings', { timeout: 60_000 }, () => {
    const need = TERRAIN_GEN.rockMinGap;
    expect(need).toBeGreaterThanOrEqual(5);
    expect(TERRAIN_GEN.laneWidth).toBeGreaterThan(need);
    let rock = 0;
    // No rivers on the plain's dry recipes would be simpler, but rivers are everywhere: skip columns near one.
    for (const recipe of [{ biome: 'temperate', approach: null }, { biome: 'desert', approach: 'pass' }, { biome: 'arctic', approach: 'pass' }] as TerrainRecipe[]) {
      for (const seed of SEEDS) {
        const t = new Terrain(seed, FIELD, recipe);
        t.ensure(0, (CHUNKS + 3) * CHUNK * TS);
        const wet = new Set<number>();
        for (let ci = 0; ci < CHUNKS + 2; ci++) {
          const rv = chunkRiver(seed, ci, FIELD, recipe);
          if (!rv) continue;
          const reach = Math.ceil(rv.half + rv.amp + Math.abs(rv.slant) * FIELD + TERRAIN_GEN.riverMargin + TERRAIN_GEN.crossing.run + 2);
          for (let c = Math.floor(rv.col) - reach; c <= rv.col + reach; c++) wet.add(c);
        }
        for (let c = TERRAIN_GEN.clearStartCols; c < CHUNKS * CHUNK; c++) {
          if (wet.has(c)) continue;
          let r = 0;
          while (r < FIELD) {
            if (t.tile(c, r)!.mat === 'rock') {
              rock++;
              r++;
              continue;
            }
            const start = r;
            while (r < FIELD && t.tile(c, r)!.mat !== 'rock') r++;
            expect(r - start, `${name(recipe)} seed ${seed} col ${c} rows ${start}-${r}`).toBeGreaterThanOrEqual(need);
          }
        }
      }
    }
    expect(rock).toBeGreaterThan(1000);
  });
});
