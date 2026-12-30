import { describe, expect, it } from 'vitest';
import { APPROACH_IDS } from '../../src/content/approaches';
import { BIOME_IDS, type BiomeId } from '../../src/content/biomes';
import { CHASSIS, type ChassisId } from '../../src/content/chassis';
import { ENEMIES, type EnemyId } from '../../src/content/enemies';
import { MATERIALS, type MaterialId } from '../../src/content/terrain';
import { BEARING, SKI, TERRAIN_GEN, WALKER } from '../../src/content/tuning';
import { dryWreck, tileFrame } from '../../src/render/views/tileFrames';
import { tailX } from '../../src/sim/ai/steer';
import { IDLE_COMMAND, loadMass, speedLimits, treadSets } from '../../src/sim/behemoth';
import { devDropSpan } from '../../src/sim/dev';
import { spawnEnemy } from '../../src/sim/enemies';
import type { SimEvent } from '../../src/sim/events';
import { newRun } from '../../src/sim/run';
import { openSpot } from '../../src/sim/spawner';
import { Terrain, type TerrainRecipe } from '../../src/sim/terrain';
import { createWorld, stepWorld, type World } from '../../src/sim/world';
import { hush } from './hush';

/**
 * Rail cuttings in a city (SPEC §4.6 "Bridges that fall in a city", part 2): some of a city's lines
 * across the field run in a cutting (a floor no vehicle enters), the boulevard over it on a girder
 * bridge as wide as it is, the streets along the field on light bridges, one level crossing kept.
 * Its spans fall as a river's do; the hull drops in, is held to cruise, and climbs out; the enemy's
 * vehicles cross only on a bridge or the crossing. Pinned on laid-out ground and over many seeds,
 * never on how one seeded battle plays out.
 */

const ROWS = 21;
const TS = TERRAIN_GEN.tileSize;
const CHUNK = TERRAIN_GEN.chunkCols;
const CHUNKS = 16;
const LONG = { timeout: 120_000 };

/** A cutting as its tiles show it: its columns, and the rows of its girder bridge, light bridges, and level crossing. */
interface Cut {
  c0: number;
  c1: number;
  girder: number[];
  light: number[];
  crossing: number[];
}

const city = (biome: BiomeId = 'temperate', cutting?: 'on' | 'off'): TerrainRecipe => ({ biome, approach: 'urban', ...(cutting ? { cutting } : {}) });

/** A city's terrain made `CHUNKS` chunks long. */
function terrain(seed: number, recipe: TerrainRecipe, chunks = CHUNKS): Terrain {
  const t = new Terrain(seed, ROWS, recipe);
  t.ensure(0, chunks * CHUNK * TS - 1);
  return t;
}

/** Whether a tile is part of a cutting: its floor, or a bridge over it. */
const ofCut = (t: Terrain, c: number, r: number) => {
  const x = t.tile(c, r);
  return x?.mat === 'cutting' || x?.under === 'cutting';
};

/** Every cutting in the first `chunks` chunks, read from the tiles. */
function cuttings(t: Terrain, chunks = CHUNKS): Cut[] {
  const out: Cut[] = [];
  for (let c = 0; c < chunks * CHUNK; c++) {
    if (!Array.from({ length: ROWS }, (_, r) => r).some((r) => ofCut(t, c, r))) continue;
    const last = out.at(-1);
    if (last && last.c1 === c - 1) {
      last.c1 = c;
      continue;
    }
    out.push({ c0: c, c1: c, girder: [], light: [], crossing: [] });
  }
  for (const cut of out) {
    for (let r = 0; r < ROWS; r++) {
      const m = t.tile(cut.c0, r)!.mat;
      if (m === 'bridge') cut.girder.push(r);
      else if (m === 'lightBridge') cut.light.push(r);
      else if (m === 'road' || m === 'rail') cut.crossing.push(r);
    }
  }
  return out;
}

/** The terrain's seed of a world made with this seed (as `createWorld` gives it). */
function quiet(w: World): World {
  w.encounter.off = true;
  hush(w);
  return w;
}

/** A quiet city battle with a cutting (the first seed with one past chunk 3), and that cutting. */
function battle(opts: { chassis?: ChassisId; biome?: BiomeId; light?: boolean } = {}): { w: World; cut: Cut } {
  for (let seed = 1; seed <= 60; seed++) {
    const w = quiet(createWorld({ seed, frameWidth: 324, fieldRows: ROWS, recipe: city(opts.biome), cutting: 'on', ...(opts.chassis ? { behemoth: newRun(seed, opts.chassis).behemoth } : {}) }));
    w.terrain.ensure(0, CHUNKS * CHUNK * TS - 1);
    const cut = cuttings(w.terrain).find((c) => c.c0 > 3 * CHUNK && (!opts.light || c.light.length > 0));
    if (cut) return { w, cut };
  }
  throw new Error('no city battle with a cutting');
}

/** Tiles in a box as text, for comparing terrains byte for byte. */
function dump(t: Terrain, c0: number, c1: number): string {
  const out: string[] = [];
  for (let c = c0; c < c1; c++) for (let r = 0; r < ROWS; r++) out.push(JSON.stringify(t.tile(c, r)));
  for (let c = c0; c < c1; c++) out.push(String(t.laneY((c + 0.5) * TS)));
  return out.join('\n');
}

/** The lines across the field a city has, as the tiles show them with cuttings kept out: districts whose columns hold a rail across. */
function lines(t: Terrain): number {
  let n = 0;
  for (let ci = 2; ci < CHUNKS; ci++) {
    let found = false;
    for (let c = ci * CHUNK; c < (ci + 1) * CHUNK && !found; c++) for (let r = 0; r < ROWS && !found; r++) found = t.tile(c, r)?.art?.kind === 'rail' && t.tile(c, r)!.mat === 'rail';
    if (found) n++;
  }
  return n;
}

describe('rail cuttings in a city: where they are', () => {
  it('half the lines across the field are drawn to be one (a hash of the seed and the line), the lane holding for some of those; on puts every one it can hold, off none; the same seed gives the same cuttings', LONG, () => {
    let all = 0;
    let drawn = 0;
    let on = 0;
    for (let seed = 1; seed <= 30; seed++) {
      all += lines(terrain(seed, city('temperate', 'off')));
      const a = cuttings(terrain(seed, city('temperate')));
      drawn += a.length;
      on += cuttings(terrain(seed, city('temperate', 'on'))).length;
      expect(cuttings(terrain(seed, city('temperate', 'off')))).toEqual([]);
      if (seed <= 6) expect(dump(terrain(seed, city('temperate')), 0, CHUNKS * CHUNK)).toBe(dump(terrain(seed, city('temperate')), 0, CHUNKS * CHUNK));
    }
    // Every line it can hold the lane across with `on` (a river's banks and other cuttings near refuse some), about half that by default.
    expect(on / all).toBeGreaterThan(0.4);
    expect(drawn / on).toBeGreaterThan(0.3);
    expect(drawn / on).toBeLessThan(0.7);
  });

  it('runs from one side of the field to the other: the boulevard over it on a girder bridge as wide as it is, the lane holding its row either side; light bridges where streets along the field meet it; a level crossing three rows wide that vehicles drive from side to side; its floor everywhere else', LONG, () => {
    let seen = 0;
    let lights = 0;
    for (const biome of BIOME_IDS) {
      for (let seed = 1; seed <= 8; seed++) {
        const t = terrain(seed, city(biome, 'on'));
        for (const cut of cuttings(t)) {
          const name = `${biome} seed ${seed} cols ${cut.c0}-${cut.c1}`;
          seen++;
          expect(cut.c1 - cut.c0 + 1, name).toBeGreaterThanOrEqual(3);
          // Every row of every column is the cutting's: floor, a bridge over its floor, or the crossing.
          for (let c = cut.c0; c <= cut.c1; c++) {
            for (let r = 0; r < ROWS; r++) {
              const x = t.tile(c, r)!;
              const want: MaterialId[] = cut.crossing.includes(r) ? ['road', 'rail'] : cut.girder.includes(r) ? ['bridge'] : cut.light.includes(r) ? ['lightBridge'] : ['cutting'];
              expect(want, `${name} ${c},${r}`).toContain(x.mat);
              if (x.mat === 'bridge' || x.mat === 'lightBridge') expect(x.under).toBe('cutting');
            }
          }
          // The girder bridge is the boulevard's rows there, whole, 4 to 7 wide, and the boulevard runs on straight either side.
          const band = t.mainRoad((cut.c0 + 0.5) * TS)!.map((y) => y / TS);
          expect(cut.girder, name).toEqual(Array.from({ length: band[1]! - band[0]! }, (_, i) => band[0]! + i));
          expect(cut.girder.length).toBeGreaterThanOrEqual(4);
          expect(cut.girder.length).toBeLessThanOrEqual(7);
          // (The next district may have it another width from its head on.)
          for (const c of [cut.c0 - 1, cut.c1 + 1].filter((c) => Math.floor(c / CHUNK) === Math.floor(cut.c0 / CHUNK))) expect(t.mainRoad((c + 0.5) * TS)!.map((y) => y / TS), name).toEqual(band);
          const mid = (cut.c0 + cut.c1 + 1) / 2;
          for (let c = Math.ceil(mid - TERRAIN_GEN.city.bridgeFlat); c <= mid + TERRAIN_GEN.city.bridgeFlat; c++) expect(t.laneY(c * TS), name).toBe(t.laneY(mid * TS));
          // A light bridge carries a street: road on both sides.
          // (A trap belt, a crater field, or a minefield painted over the city may lie across the street there.)
          for (const r of cut.light) for (const c of [cut.c0 - 1, cut.c1 + 1]) expect(['road', 'car', 'tankTrap', 'crater', 'mine'], `${name} light row ${r}`).toContain(t.tile(c, r)!.mat);
          lights += cut.light.length;
          // The level crossing: three rows, every one clear of the bridges, a street running onto it from both sides.
          expect(cut.crossing.length, name).toBe(TERRAIN_GEN.city.cutting.crossing);
          expect(cut.crossing.at(-1)! - cut.crossing[0]!, name).toBe(cut.crossing.length - 1);
          // Tracked vehicles get from one side to the other without a bridge: by the crossing alone.
          expect(crossesWithoutBridges(t, cut), name).toBe(true);
        }
      }
    }
    expect(seen).toBeGreaterThan(20);
    expect(lights).toBeGreaterThan(seen / 2);
  });

  it('has no standing car on its line, and a city railway gun still stands on whole rail on the level', LONG, () => {
    let guns = 0;
    for (let seed = 1; seed <= 24; seed++) {
      const t = terrain(seed, city('temperate', 'on'));
      const cuts = cuttings(t);
      for (let ci = 2; ci < CHUNKS; ci++) {
        for (const car of t.parkedCars(ci)) {
          const col = Math.floor(car.x / TS);
          const span = car.heading === 0 ? [col - 1, col, col + 1] : [col];
          for (const cut of cuts) for (const c of span) expect(c < cut.c0 || c > cut.c1, `seed ${seed} car at ${col}`).toBe(true);
        }
      }
      if (cuts.length === 0) continue;
      const w = createWorld({ seed, frameWidth: 324, fieldRows: ROWS, recipe: city(), cutting: 'on', cityGun: 'on' });
      if (!w.cityGun) continue;
      guns++;
      const tile = w.terrain.tileAt(w.cityGun.x, w.cityGun.y)!;
      expect(tile.mat).toBe('rail');
      expect(tile.state).toBe('intact');
    }
    expect(guns).toBeGreaterThan(3);
  });

  it('is never off the urban approach, beside an armored train, or on a river battle, whatever the address asks', LONG, () => {
    for (const approach of APPROACH_IDS.filter((a) => a !== 'urban')) {
      for (let seed = 1; seed <= 3; seed++) expect(cuttings(terrain(seed, { biome: 'temperate', approach, cutting: 'on' }), 10), approach).toEqual([]);
    }
    for (let seed = 1; seed <= 3; seed++) {
      expect(cuttings(terrain(seed, { biome: 'temperate', approach: null, cutting: 'on' }), 10)).toEqual([]);
      for (const mode of ['intercept', 'gauntlet'] as const) {
        const w = createWorld({ seed, frameWidth: 324, fieldRows: ROWS, recipe: city(), cutting: 'on', objective: { mode, strength: 'normal' } });
        w.terrain.ensure(0, 10 * CHUNK * TS);
        expect(cuttings(w.terrain, 10), mode).toEqual([]);
      }
      const river = createWorld({ seed, frameWidth: 324, fieldRows: ROWS, recipe: city(), cutting: 'on', river: 'on' });
      river.terrain.ensure(0, 10 * CHUNK * TS);
      expect(cuttings(river.terrain, 10)).toEqual([]);
    }
  });

  it('a city with no line in a cutting is the city it was: the same tiles, lane, and cars with cuttings kept out', LONG, () => {
    let none = 0;
    for (let seed = 1; seed <= 40 && none < 4; seed++) {
      for (const share of [undefined, 'on'] as const) {
        const t = terrain(seed, city('temperate', share), 10);
        if (cuttings(t, 10).length > 0) continue;
        none++;
        const off = terrain(seed, city('temperate', 'off'), 10);
        expect(dump(t, 0, 10 * CHUNK), `seed ${seed} ${share ?? 'default'}`).toBe(dump(off, 0, 10 * CHUNK));
        for (let ci = 0; ci < 10; ci++) expect(t.parkedCars(ci)).toEqual(off.parkedCars(ci));
      }
    }
    expect(none).toBeGreaterThanOrEqual(4);
    // And the param reaches the terrain's recipe from a battle's options.
    expect(createWorld({ seed: 1, frameWidth: 324, fieldRows: ROWS, recipe: city(), cutting: 'off' }).terrain.recipe.cutting).toBe('off');
    expect(createWorld({ seed: 1, frameWidth: 324, fieldRows: ROWS, recipe: city() }).terrain.recipe.cutting).toBeUndefined();
  });
});

/**
 * Whether tracked vehicles can get from a street in the column before a cutting to the column after it
 * without a bridge's deck: across its crossing. (What lies beyond is the city's: a trap belt may cross the street there.)
 */
function crossesWithoutBridges(t: Terrain, cut: Cut): boolean {
  const open = (c: number, r: number) => {
    const x = t.tile(c, r);
    return !!x && x.mat !== 'bridge' && x.mat !== 'lightBridge' && t.speedAt((c + 0.5) * TS, (r + 0.5) * TS, 'tracked') > 0;
  };
  const lo = cut.c0 - 1;
  const hi = cut.c1 + 1;
  const seen = new Set<string>();
  const queue: [number, number][] = [];
  for (let r = 0; r < ROWS; r++) if (open(lo, r) && ['road', 'car'].includes(t.tile(lo, r)!.mat)) queue.push([lo, r]);
  while (queue.length) {
    const [c, r] = queue.pop()!;
    const key = `${c},${r}`;
    if (seen.has(key) || c < lo || c > hi || r < 0 || r >= ROWS || !open(c, r)) continue;
    seen.add(key);
    if (c === hi) return true;
    queue.push([c + 1, r], [c - 1, r], [c, r + 1], [c, r - 1]);
  }
  return false;
}

describe('rail cuttings in a city: its spans fall as a river span does', () => {
  it('one tile shot out brings a girder or a light span down whole, every row in one collapse, onto the floor as rubble, its wreck drawn on every tile it covered for the rest of the battle; no splash', LONG, () => {
    for (const biome of ['temperate', 'desert', 'arctic'] as const) {
      const { w, cut } = battle({ biome, light: true });
      for (const [mat, rows] of [['bridge', cut.girder], ['lightBridge', cut.light.slice(0, 1)]] as const) {
        const tiles = rows.flatMap((r) => Array.from({ length: cut.c1 - cut.c0 + 1 }, (_, i) => [cut.c0 + i, r] as const));
        const events: SimEvent[] = [];
        const [sc, sr] = tiles[Math.floor(tiles.length / 2)]!;
        w.terrain.damage(sc, sr, MATERIALS[mat].maxHp, events);
        const collapses = events.filter((e) => e.type === 'bridgeCollapse');
        expect(collapses, `${biome} ${mat}`).toHaveLength(1);
        expect(collapses[0]).toMatchObject({ tiles: tiles.length, mat, dry: true });
        for (const [c, r] of tiles) {
          const t = w.terrain.tile(c, r)!;
          expect(t).toMatchObject({ mat: 'cutting', sunk: mat, state: 'destroyed' });
          expect(MATERIALS.cutting.obstacle[t.state]).toBe('rubble');
          expect(dryWreck(t)).toMatch(/^dry_(slab|deck)[0-3]$/);
          // The floor has no frame on the tile sheet: the terrain view lays its piece of the look's cutting sheet, with the wreck over it (tests/render/cuttingView.test.ts).
          expect(tileFrame(t, 0)).toBe('clear');
        }
      }
      // A minute on, heavy shells on it, the hull's treads over it: every wreck where it fell.
      for (let i = 0; i < 60; i++) stepWorld(w, { ...IDLE_COMMAND, aimX: w.behemoth.x + 200, aimY: w.behemoth.y });
      for (const r of cut.girder) {
        for (let c = cut.c0; c <= cut.c1; c++) {
          w.terrain.damage(c, r, 1000, []);
          w.terrain.crush(c, r, []);
          expect(w.terrain.tile(c, r)).toMatchObject({ mat: 'cutting', sunk: 'bridge' });
        }
      }
    }
  });

  it('a hull over the limit brings the girder span down under itself with one jolt, and one within crosses with it standing: every stock hull, a Class II at 400 t and at 401; a light span by 300 t and 301', LONG, () => {
    const cross = (w: World, cut: Cut) => {
      const b = w.behemoth;
      b.x = cut.c0 * TS - 2 * TS - b.chassis.length / 2;
      b.y = w.terrain.laneY(b.x);
      // Drops into the floor with no span falling that step: the jolt a drive off the edge gives (none here, on the bridge or with it).
      let drops = 0;
      let collapses = 0;
      let jolt = 0;
      for (let i = 0; i < 60 * 30 && tailX(b) <= (cut.c1 + 2) * TS; i++) {
        // Down the lane as a player steers: easing off before it, by where its sideways drift takes it in 0.6 s.
        const lane = w.terrain.laneY(b.x + 3 * TS);
        const ahead = b.y + b.vy * 0.6;
        const before = treadSets(b).reduce((n, t) => n + t.integrity.hp, 0);
        const wasIn = b.inCutting;
        w.events.length = 0;
        stepWorld(w, { ...IDLE_COMMAND, steer: Math.abs(lane - ahead) < 2 ? 0 : lane > ahead ? 1 : -1, aimX: b.x + 200, aimY: b.y });
        const n = w.events.filter((e) => e.type === 'bridgeCollapse').length;
        if (n) jolt = before - treadSets(b).reduce((s, t) => s + t.integrity.hp, 0);
        else if (b.inCutting && !wasIn) drops++;
        collapses += n;
      }
      expect(tailX(b)).toBeGreaterThan((cut.c1 + 2) * TS);
      return { fell: cut.girder.every((r) => w.terrain.tile(cut.c0, r)!.mat === 'cutting'), drops, jolt, collapses };
    };
    const limit = MATERIALS.bridge.bearing!.limit;
    for (const chassis of Object.keys(CHASSIS) as ChassisId[]) {
      const { w, cut } = battle({ chassis });
      const mass = loadMass(w.behemoth);
      const got = cross(w, cut);
      expect(got.fell, `${chassis} ${mass} t`).toBe(mass > limit);
      expect(got.collapses).toBe(mass > limit ? 1 : 0);
      // The fall is the only jolt: the drop it lands is the same one, and it climbs out without another.
      if (got.fell) expect(got.jolt, chassis).toBeCloseTo(BEARING.collapseTreads, 6);
      expect(got.drops, chassis).toBe(0);
    }
    for (const mass of [limit, limit + 1]) {
      const { w, cut } = battle();
      const h = w.behemoth.hardpoints.find((hp) => hp.weapon && hp.slot.position !== 'trailer' && hp.slot.position !== 'deck')!;
      h.weapon = { ...h.weapon!, mass: (h.weapon!.mass ?? 0) + mass - loadMass(w.behemoth) };
      expect(cross(w, cut).fell, `Class II at ${mass} t`).toBe(mass > limit);
    }
    const light = MATERIALS.lightBridge.bearing!.limit;
    for (const mass of [light, light + 1]) {
      const { w, cut } = battle({ light: true });
      const r = cut.light[0]!;
      w.terrain.bear({ x0: cut.c0 * TS, y0: r * TS, x1: (cut.c0 + 1) * TS, y1: (r + 1) * TS }, mass, 1 / 60, []);
      expect(w.terrain.tile(cut.c1, r)!.mat, `light span at ${mass} t`).toBe(mass > light ? 'cutting' : 'lightBridge');
    }
  });

  it('a vehicle on a span that falls is lost, a hovercraft too; troops on foot, ski troops, and a spider walker on it land on the floor and live', LONG, () => {
    const { w, cut } = battle();
    const r = cut.girder[0]!;
    const on: [EnemyId, boolean][] = [
      ['lightTank', false],
      ['gunTruck', false],
      ['hovercraft', false],
      ['infantry', true],
      ['skiTroops', true],
      ['spiderWalker', true],
    ];
    const units = on.map(([id, lives], i) => {
      const e = spawnEnemy(w, id, (cut.c0 + 0.5 + (i % 3)) * TS, (r + 0.5 + Math.floor(i / 3) * 2) * TS);
      e.def = { ...e.def, fireRange: 0, maxSpeed: 0 };
      return { e, id, lives };
    });
    w.terrain.damage(cut.c0, r, 1000, w.events);
    stepWorld(w, { ...IDLE_COMMAND, aimX: w.behemoth.x + 200, aimY: w.behemoth.y });
    for (const { e, id, lives } of units) expect(e.alive, id).toBe(lives);
  });
});

describe('rail cuttings in a city: the hull in one', () => {
  /** The ground round a cutting laid out by hand: road for ten columns either side, and the cutting's columns all floor but for its crossing. */
  function laidOut(w: World, cut: Cut, floorOnly: boolean): void {
    for (let c = cut.c0 - 10; c <= cut.c1 + 10; c++) {
      for (let r = 0; r < ROWS; r++) {
        const t = w.terrain.tile(c, r)!;
        const inCut = c >= cut.c0 && c <= cut.c1;
        const mat: MaterialId = !inCut ? 'road' : floorOnly || !cut.crossing.includes(r) ? 'cutting' : t.mat;
        Object.assign(t, { mat, state: 'intact', hp: 0 });
        delete t.under;
        delete t.sunk;
        delete t.art;
      }
    }
  }

  /** The hull driven across at a row, on full surge, steering nowhere: what it lost and how fast it went on the floor. */
  function drive(w: World, cut: Cut, y: number) {
    const b = w.behemoth;
    b.x = cut.c0 * TS - 4 * TS - b.chassis.length / 2;
    b.y = y;
    b.vy = 0;
    const start = treadSets(b).reduce((n, t) => n + t.integrity.hp, 0);
    let jolts = 0;
    let slowest = Infinity;
    let fastestIn = 0;
    let wasIn = false;
    let label: string | null = null;
    for (let i = 0; i < 60 * 20 && tailX(b) <= (cut.c1 + 2) * TS; i++) {
      const before = treadSets(b).reduce((n, t) => n + t.integrity.hp, 0);
      stepWorld(w, { ...IDLE_COMMAND, throttle: 1, aimX: b.x + 200, aimY: b.y });
      if (before - treadSets(b).reduce((n, t) => n + t.integrity.hp, 0) >= BEARING.collapseTreads - 1e-6) jolts++;
      slowest = Math.min(slowest, b.vx);
      // Wholly over the floor (the cap blends in as more of the ground box is on it), after a second's settling.
      const whole = b.x - b.chassis.length / 2 > cut.c0 * TS && b.x + b.chassis.length / 2 < (cut.c1 + 1) * TS;
      if (b.inCutting) wasIn = true;
      if (whole) {
        fastestIn = Math.max(fastestIn, b.vx);
        label = b.wading.label;
      }
    }
    return { past: tailX(b) > (cut.c1 + 2) * TS, lost: start - treadSets(b).reduce((n, t) => n + t.integrity.hp, 0), jolts, slowest, fastestIn, wasIn, label };
  }

  it('every hull drives off the edge into it with one jolt, never stops, and climbs out the far side with no wear: the treads held to cruise along the floor, the legs and the skirts as on sand', LONG, () => {
    for (const chassis of Object.keys(CHASSIS) as ChassisId[]) {
      const { w, cut } = battle({ chassis });
      // Widened to the hull's length, so it is wholly on the floor a while.
      cut.c1 = Math.max(cut.c1, cut.c0 + Math.ceil(w.behemoth.chassis.length / TS) + 4);
      laidOut(w, cut, true);
      const got = drive(w, cut, 10.5 * TS);
      expect(got.past, chassis).toBe(true);
      expect(got.wasIn).toBe(true);
      expect(got.jolts, chassis).toBe(1);
      // The jolt is all it lost: no wading wear.
      expect(got.lost, chassis).toBeCloseTo(BEARING.collapseTreads, 6);
      expect(got.slowest, chassis).toBeGreaterThan(0);
      const lim = speedLimits(w.behemoth);
      const legsOrSkirts = chassis === 'strider' || chassis === 'skimmer';
      if (legsOrSkirts) expect(got.fastestIn, chassis).toBeGreaterThan(lim.cruise + 1);
      else {
        expect(got.fastestIn, chassis).toBeLessThanOrEqual(lim.cruise + 1e-6);
        expect(got.label).toBe('CUT');
      }
      expect(w.behemoth.inCutting).toBeUndefined();
    }
  });

  it('every hull crosses on the level crossing with no jolt and no hold', LONG, () => {
    for (const chassis of Object.keys(CHASSIS) as ChassisId[]) {
      const { w, cut } = battle({ chassis });
      laidOut(w, cut, false);
      const got = drive(w, cut, ((cut.crossing[0]! + cut.crossing.at(-1)! + 1) / 2) * TS);
      expect(got.past, chassis).toBe(true);
      expect(got.wasIn, chassis).toBe(false);
      expect(got.jolts, chassis).toBe(0);
      expect(got.lost, chassis).toBeCloseTo(0, 6);
    }
  });
});

describe('rail cuttings in a city: the enemy at one', () => {
  it('its floor is shut to wheels, tracks, and a hovercraft; troops on foot cross it slowly, ski troops slower, the spider walker clambering; a bridge and the crossing are open to all', () => {
    const { w, cut } = battle();
    const t = w.terrain;
    const floor = cut.girder[0]! - 2;
    const at = (c: number, r: number) => [(c + 0.5) * TS, (r + 0.5) * TS] as const;
    expect(t.tile(cut.c0, floor)!.mat).toBe('cutting');
    expect(t.speedAt(...at(cut.c0, floor), 'tracked')).toBe(0);
    expect(t.speedAt(...at(cut.c0, floor), 'hover')).toBe(0);
    expect(t.speedAt(...at(cut.c0, floor), 'foot')).toBe(MATERIALS.cutting.speed.foot.intact);
    expect(MATERIALS.cutting.speed.foot.intact).toBeGreaterThan(0);
    expect(MATERIALS.cutting.speed.foot.intact).toBeLessThan(0.5);
    expect(t.speedAt(...at(cut.c0, floor), 'ski')).toBeCloseTo(MATERIALS.cutting.speed.foot.intact * SKI.offSnow, 9);
    expect(t.speedAt(...at(cut.c0, floor), 'walker')).toBe(WALKER.climb);
    for (const r of [cut.girder[0]!, cut.crossing[1]!]) for (const m of ['tracked', 'hover', 'foot', 'walker'] as const) expect(t.speedAt(...at(cut.c0 + 1, r), m), `${m} row ${r}`).toBeGreaterThan(0);
    // No cover, nothing hidden, no shot stopped, not wet.
    expect(t.isCover(cut.c0, floor)).toBe(false);
    expect(t.concealsAt(...at(cut.c0, floor))).toBe(false);
    expect(t.blocksShot(cut.c0, floor)).toBe(false);
  });

  it('no vehicle is made on the floor, and no civilian car drives into it', LONG, () => {
    const { w, cut } = battle();
    for (const id of ['lightTank', 'heavyTank', 'gunTruck', 'hovercraft'] as EnemyId[]) {
      for (let i = 0; i < 40; i++) {
        const spot = openSpot(w, ENEMIES[id], (cut.c0 + 1.5) * TS);
        if (spot) expect(w.terrain.tileAt(spot.x, spot.y)!.mat, id).not.toBe('cutting');
      }
    }
    // Civilian cars round a cutting as the hull comes on: never on its floor.
    for (let seed = 1; seed <= 6; seed++) {
      const v = quiet(createWorld({ seed, frameWidth: 324, fieldRows: ROWS, recipe: city(), cutting: 'on' }));
      v.behemoth.invulnerable = true;
      for (let i = 0; i < 60 * 40; i++) {
        stepWorld(v, { ...IDLE_COMMAND, throttle: 1, aimX: v.behemoth.x + 200, aimY: v.behemoth.y });
        for (const car of v.civilians) expect(v.terrain.tileAt(car.x, car.y)?.mat, `seed ${seed}`).not.toBe('cutting');
      }
    }
  });

  it('tanks following the hull cross by its bridge, never the floor; with the bridge shot out behind the hull they are held or go round by the level crossing, never onto the floor', LONG, () => {
    const crossed = { standing: 0, down: 0 };
    for (let seed = 1; seed <= 4; seed++) {
      for (const down of [false, true]) {
        const { w, cut } = battle({ biome: BIOME_IDS[seed % BIOME_IDS.length] });
        const b = w.behemoth;
        b.invulnerable = true;
        b.x = (cut.c1 + 3) * TS + b.chassis.length / 2;
        b.y = w.terrain.laneY(b.x);
        w.terrain.ensure(0, b.x + 2000);
        if (down) w.terrain.damage(cut.c0, cut.girder[0]!, 1000, w.events);
        const tanks = [-6, -4].map((dc) => spawnEnemy(w, 'lightTank', (cut.c0 + dc + 0.5) * TS, w.terrain.laneY((cut.c0 + dc) * TS)));
        for (const e of tanks) e.def = { ...e.def, fireRange: 0 };
        for (let i = 0; i < 60 * 20; i++) {
          stepWorld(w, { ...IDLE_COMMAND, throttle: -1, aimX: b.x + 200, aimY: b.y });
          for (const e of tanks) {
            if (!e.alive) continue;
            const mat = w.terrain.tileAt(e.x, e.y)?.mat;
            expect(mat, `seed ${seed}`).not.toBe('cutting');
            // Over the cutting it is on a deck that stands (a light bridge's too), or on the crossing.
            if (Math.floor(e.x / TS) >= cut.c0 && Math.floor(e.x / TS) <= cut.c1) expect(['bridge', 'lightBridge', 'road', 'rail'], `seed ${seed}`).toContain(mat);
          }
        }
        crossed[down ? 'down' : 'standing'] += tanks.filter((e) => e.alive && e.x > (cut.c1 + 1) * TS).length;
      }
    }
    // With the bridge up they come across; with it down, held at the edge or round by another way.
    expect(crossed.standing).toBeGreaterThan(0);
  });
});

describe('rail cuttings in a city: the dev lever', () => {
  it("drops a span over a cutting and says it lies on the cutting's floor, saying nothing of boats", () => {
    const { w, cut } = battle();
    w.behemoth.x = cut.c0 * TS - 6 * TS;
    const line = devDropSpan(w, 'ahead');
    expect(line).toMatch(/^Dropped the (girder|light) bridge \d+ ahead: it lies on the cutting's floor$/);
    expect(line).not.toMatch(/boat/);
    expect(cut.girder.some((r) => w.terrain.tile(cut.c0, r)!.sunk) || cut.light.some((r) => w.terrain.tile(cut.c0, r)!.sunk)).toBe(true);
  });
});
