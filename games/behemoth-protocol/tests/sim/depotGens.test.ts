import { afterEach, describe, expect, it } from 'vitest';
import { DEPOT_WEAPONS } from '../../src/content/depot';
import { DEPOT } from '../../src/content/tuning';
import type { Gen } from '../../src/content/upgrades';
import type { WeaponId } from '../../src/content/weapons';
import { openDepot, topGen, type DepotState } from '../../src/sim/depot';
import { newRun, type BehemothSnapshot } from '../../src/sim/run';

/**
 * The generations the player is offered, by sector (SPEC §8.2a, §15 "Generations the player is offered, by
 * sector (Dec 28)"): how many of a depot's weapons come at Gen 2 and Gen 3, by sector (`DEPOT.weaponGens`:
 * none in sector 1, 1 or 2 at Gen 2 in sector 2, 2 or 3 in sector 3, 1 or 2 at Gen 3 in sector 4 and 2 or 3
 * from sector 5, Gen 2 kept at 2 or 3 there where there is room), the armor's grade up to the sector's top
 * (`DEPOT.topGen`) at its chance, and nothing else a depot offers moved.
 */

/** The five unique types: Gen 1 to 3 as any weapon since Dec 28, 2026, stocked at Gen 2's odds (`stockGen`) as before. */
const FIVE: WeaponId[] = ['titanCannon', 'heavyLaser', 'railgun', 'arcProjector', 'ballisticMissile'];
const RUN = { seed: 7, battle: 1 };
const stock = newRun(7).behemoth;
const trailer = newRun(7, 'class2', ['trailer']).behemoth;
/** Sector indices 0 (sector 1) to past the tables' ends. */
const SECTORS = [0, 1, 2, 3, 4, 5, 6, 7];
const N = 1500;
/** Today's top by sector index, the last for every later one. */
const top = (sector: number) => [1, 2, 2, 3][Math.min(sector, 3)]!;
/** The user's counts by sector index (Dec 28, 2026), the last for every later one: Gen 3, then Gen 2, each lowest and highest. */
const COUNTS = [
  { gen3: [0, 0], gen2: [0, 0] },
  { gen3: [0, 0], gen2: [1, 2] },
  { gen3: [0, 0], gen2: [2, 3] },
  { gen3: [1, 2], gen2: [2, 3] },
  { gen3: [2, 3], gen2: [2, 3] },
];
const counts = (sector: number) => COUNTS[Math.min(sector, 4)]!;
/** How many of a depot's weapons are named at `gen` (above their first). */
const named = (d: DepotState, gen: Gen) => d.stock.filter((i) => i.gen === gen).length;

const made = new Map<string, DepotState[]>();
/** The depots of a sector beside a hull, over `N` keys (made once). */
function depots(s: BehemothSnapshot, sector: number): DepotState[] {
  const k = `${s === stock ? 'stock' : s === trailer ? 'trailer' : JSON.stringify(s.armorFit)}:${sector}`;
  if (!made.has(k)) made.set(k, Array.from({ length: N }, (_, key) => openDepot(RUN, s, key, sector)));
  return made.get(k)!;
}

/** Every item of a depot but the weapons' generations and the armor offer. */
const rest = (d: DepotState) => {
  const { armorOffer: _, ...others } = d;
  return { ...others, stock: d.stock.map((i) => ({ weapon: i.weapon, sold: i.sold })) };
};

describe('the tables', () => {
  it('the top by sector: Gen 1 in sector 1, Gen 2 in sectors 2 and 3, Gen 3 from sector 4; the counts by sector within it', () => {
    expect(DEPOT.topGen).toEqual([1, 2, 2, 3]);
    expect([-1, 0, 1, 2, 3, 4, 99].map(topGen)).toEqual([1, 1, 2, 2, 3, 3, 3]);
    // Shares of the weapons from the first look at section 1 until the user's counts (Dec 28, 2026).
    expect(DEPOT.weaponGens).toEqual(COUNTS);
    expect(DEPOT.weaponGens.length).toBe(DEPOT.genOdds.length);
    DEPOT.weaponGens.forEach((row, sector) => {
      if (top(sector) < 3) expect(row.gen3[1], `sector ${sector + 1}`).toBe(0);
      if (top(sector) < 2) expect(row.gen2[1], `sector ${sector + 1}`).toBe(0);
    });
  });
});

describe('what a depot offers, by sector', () => {
  it('no weapon above the sector’s top but at its first generation', { timeout: 30000 }, () => {
    for (const sector of SECTORS)
      for (const s of [stock, trailer])
        for (const d of depots(s, sector))
          for (const item of d.stock) {
            if (item.gen === undefined) continue;
            expect(item.gen, `sector ${sector + 1}: ${item.weapon}`).toBeGreaterThan(1);
            expect(item.gen, `sector ${sector + 1}: ${item.weapon}`).toBeLessThanOrEqual(top(sector));
          }
  });

  it('every depot has its sector’s count of weapons at Gen 3, then of Gen 2 among those left, over many seeds', { timeout: 60000 }, () => {
    for (const seed of [7, 11, 23, 101])
      for (const sector of SECTORS) {
        const seen = { 2: new Set<number>(), 3: new Set<number>() };
        for (const s of [newRun(seed).behemoth, newRun(seed, 'class2', ['trailer']).behemoth])
          for (let key = 0; key < 400; key++) {
            const d = openDepot({ seed, battle: 1 }, s, key, sector);
            const { gen3, gen2 } = counts(sector);
            const at = `seed ${seed}, sector ${sector + 1}, key ${key}`;
            const three = named(d, 3);
            expect(three, at).toBeGreaterThanOrEqual(Math.min(gen3[0]!, d.stock.length));
            expect(three, at).toBeLessThanOrEqual(gen3[1]!);
            // Gen 2 from what Gen 3 left.
            const room = d.stock.filter((i) => i.gen !== 3).length;
            const two = named(d, 2);
            expect(two, at).toBeGreaterThanOrEqual(Math.min(gen2[0]!, room));
            expect(two, at).toBeLessThanOrEqual(gen2[1]!);
            seen[3].add(three);
            seen[2].add(two);
          }
        const { gen3, gen2 } = counts(sector);
        // Both ends of each range come up (Gen 2's top may be crowded out by Gen 3 from sector 5).
        for (let n = gen3[0]!; n <= gen3[1]!; n++) expect(seen[3].has(n), `seed ${seed}, sector ${sector + 1}: ${n} at Gen 3`).toBe(true);
        expect(seen[2].has(gen2[0]!), `seed ${seed}, sector ${sector + 1}: ${gen2[0]} at Gen 2`).toBe(true);
        if (sector < 4) expect(seen[2].has(gen2[1]!), `seed ${seed}, sector ${sector + 1}: ${gen2[1]} at Gen 2`).toBe(true);
      }
  });

  it('a weapon the hull carries at a generation takes that step only when no other weapon can', { timeout: 30000 }, () => {
    // A hull whose every weapon is fitted at Gen 2, and one with each at Gen 3. A depot's sure
    // pick of each size passes over what the hull carries, so each count is held at 4 for this to come up (Gen 2 in
    // sectors 2 and 3, which have no Gen 3; Gen 3 in sectors 4 and 5).
    const saved = DEPOT.weaponGens;
    try {
      (DEPOT as { weaponGens: unknown }).weaponGens = saved.map((row) => ({ ...row, gen2: [4, 4] }));
      check(2, [1, 2]);
      (DEPOT as { weaponGens: unknown }).weaponGens = saved.map((row) => ({ ...row, gen3: [4, 4] }));
      check(3, [3, 4]);
    } finally {
      (DEPOT as { weaponGens: unknown }).weaponGens = saved;
    }
    function check(gen: 2 | 3, sectors: number[]) {
      const s = newRun(7).behemoth;
      s.hardpoints = s.hardpoints.map((h) => (h.weapon ? { ...h, gen } : h));
      const carried = (id: WeaponId) => s.hardpoints.some((h) => h.weapon === id);
      let tried = 0;
      for (const sector of sectors)
        for (let key = 0; key < 600; key++) {
          const d = openDepot(RUN, s, key, sector);
          if (!d.stock.some((i) => i.gen === gen && carried(i.weapon))) continue;
          tried++;
          // Every other weapon that could take the step took it (or a higher one).
          for (const i of d.stock) if (!carried(i.weapon)) expect(i.gen, `sector ${sector + 1}, key ${key}: ${i.weapon}`).toBeGreaterThanOrEqual(gen);
        }
      expect(tried, `Gen ${gen}`).toBeGreaterThan(0);
    }
  });

  it('the five unique types are stocked in every sector, plain in sector 1, and at Gen 2 and Gen 3 where any weapon is', { timeout: 30000 }, () => {
    for (const sector of SECTORS) {
      const five = [stock, trailer].flatMap((s) => depots(s, sector).flatMap((d) => d.stock.filter((i) => FIVE.includes(i.weapon))));
      expect(new Set(five.map((i) => i.weapon)).size, `sector ${sector + 1}`).toBe(FIVE.length);
      const at = (gen: Gen) => five.filter((i) => (i.gen ?? 1) === gen).length;
      expect(at(1), `sector ${sector + 1}`).toBeGreaterThan(0);
      if (top(sector) >= 2) expect(at(2), `sector ${sector + 1}`).toBeGreaterThan(0);
      else expect(at(2), `sector ${sector + 1}`).toBe(0);
      if (top(sector) >= 3) expect(at(3), `sector ${sector + 1}`).toBeGreaterThan(0);
      else expect(at(3), `sector ${sector + 1}`).toBe(0);
    }
  });

  it('the armor: in about a fifth of depots in every sector where one may be offered, never over the sector’s top', { timeout: 30000 }, () => {
    const gen2 = { ...stock, armorFit: { gen: 2 as const } };
    for (const sector of SECTORS)
      for (const s of [stock, gen2]) {
        const offers = depots(s, sector).flatMap((d) => (d.armorOffer ? [d.armorOffer] : []));
        for (const o of offers) expect(o.gen, `sector ${sector + 1}`).toBeLessThanOrEqual(top(sector));
        // A Gen 2 armor fitted can be bettered only at Gen 2 (a kind) or over: nothing in sector 1.
        if (s === gen2 && sector === 0) {
          expect(offers.length).toBe(0);
          continue;
        }
        const p = DEPOT.armorStock;
        expect(Math.abs(offers.length - N * p), `sector ${sector + 1}: ${offers.length}`).toBeLessThan(4 * Math.sqrt(N * p * (1 - p)));
      }
  });
});

describe('nothing else moves', () => {
  const saved = { weaponGens: DEPOT.weaponGens };
  const mutable = DEPOT as { weaponGens: unknown };
  afterEach(() => Object.assign(mutable, saved));

  it('whole depots, the weapons’ generations and the armor aside, are the same with no weapon stepped at all', { timeout: 30000 }, () => {
    // Every weapon open, and every one but the five open (so a trial is offered too).
    const runs = [RUN, { ...RUN, arsenal: { open: (Object.keys(DEPOT_WEAPONS) as WeaponId[]).filter((id) => !FIVE.includes(id)), progress: {} } }];
    const none = DEPOT.weaponGens.map(() => ({ gen3: [0, 0], gen2: [0, 0] }));
    let trials = 0;
    for (const run of runs)
      for (const s of [stock, trailer])
        for (const sector of SECTORS)
          for (let key = 0; key < 100; key++) {
            Object.assign(mutable, saved);
            const now = openDepot(run, s, key, sector);
            Object.assign(mutable, { weaponGens: none });
            const plain = openDepot(run, s, key, sector);
            expect(plain.stock.every((i) => i.gen === undefined)).toBe(true);
            expect(rest(now)).toEqual(rest(plain));
            if (now.trial) trials++;
          }
    expect(trials).toBeGreaterThan(0);
  });
});
