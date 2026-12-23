import { describe, expect, it } from 'vitest';
import { TRAIN_CARS } from '../../src/content/trainCars';
import { CHASER, TERRAIN_GEN } from '../../src/content/tuning';
import { WEAPONS } from '../../src/content/weapons';
import { demoCommand } from '../../src/input/demoBot';
import { IDLE_COMMAND } from '../../src/sim/behemoth';
import { battleWorldOptions } from '../../src/sim/battleSetup';
import { inFrame } from '../../src/sim/frame';
import { newRun } from '../../src/sim/run';
import { legged } from '../../src/sim/strider';
import { Terrain, type TerrainRecipe } from '../../src/sim/terrain';
import { spawnProjectile } from '../../src/sim/weapons';
import { createWorld, START_X, stepWorld, type World, type WorldOptions } from '../../src/sim/world';
import { quietBattle } from './trainHelpers';

/**
 * The train's guns standing in a city (SPEC §4.6 "Rail"; the user, Dec 22, 2026: "the train guns in
 * cities being balistic", then "do a mix of howitzer cars and gun cars", §15 "City rail guns lob
 * (Dec 22)", §16 Q89; and "occasionally there should be one of the real long gun cars that shoots
 * the entire map in a city. it should be around 2/3 of the way through", §15 "A railway gun in the
 * city (Dec 22)", §16 Q91).
 */

const FIELD = 21;
const TS = TERRAIN_GEN.tileSize;
const CHUNK = TERRAIN_GEN.chunkCols;
const CITY = TERRAIN_GEN.city;
const STAND = CITY.standing;
const GUN = CITY.railwayGun;
const urban: TerrainRecipe = { biome: 'temperate', approach: 'urban' };
const OPTS = { frameWidth: 324, fieldRows: FIELD };
const KINDS = [STAND.gun, STAND.howitzer];

/** A city's terrain made out to chunk 16, and its standing cars by chunk. */
function cars(seed: number, biome: TerrainRecipe['biome'] = 'temperate') {
  const t = new Terrain(seed, FIELD, { biome, approach: 'urban' });
  t.ensure(0, 18 * CHUNK * TS);
  return { t, byChunk: Array.from({ length: 16 }, (_, ci) => t.parkedCars(ci)) };
}

/** Runs `body` with the table's entries changed, putting them back after. */
function withTable<T>(change: { standing?: Partial<typeof STAND>; railwayGun?: Partial<typeof GUN> }, body: () => T): T {
  const was = { standing: { ...STAND }, railwayGun: { ...GUN } };
  Object.assign(STAND, change.standing ?? {});
  Object.assign(GUN, change.railwayGun ?? {});
  try {
    return body();
  } finally {
    Object.assign(STAND, was.standing);
    Object.assign(GUN, was.railwayGun);
  }
}

/** The siege tank that catches a braking hull, off: these battles measure the city's guns. */
function noChaser<T>(body: () => T): T {
  const was = CHASER.on;
  CHASER.on = false;
  try {
    return body();
  } finally {
    CHASER.on = was;
  }
}

describe('the cars standing on a city line', () => {
  it('are both kinds, about half howitzer cars, and two standing together are one of each', { timeout: 60_000 }, () => {
    let lone = 0;
    let lobbing = 0;
    let pairs = 0;
    for (const biome of ['temperate', 'desert'] as const) {
      for (let seed = 1; seed <= 40; seed++) {
        for (const list of cars(seed, biome).byChunk) {
          for (const s of list) expect(KINDS).toContain(s.unit);
          // Two along the field in one district are its pair (a district has one group along the field).
          const along = list.filter((s) => s.heading === 0);
          if (along.length === 2) {
            pairs++;
            expect(new Set(along.map((s) => s.unit)).size).toBe(2);
          }
          for (const s of along.length === 2 ? list.filter((s) => s.heading !== 0) : list) {
            lone++;
            if (s.unit === STAND.howitzer) lobbing++;
          }
        }
      }
    }
    expect(pairs).toBeGreaterThan(10);
    expect(lone).toBeGreaterThan(150);
    // An even draw: with this many, within 0.1 of a half.
    expect(Math.abs(lobbing / lone - STAND.howitzers)).toBeLessThan(0.1);
  });

  it('stand where they stood, and the city is the same, whatever the share', { timeout: 60_000 }, () => {
    const places = (seed: number) => {
      const { t, byChunk } = cars(seed);
      const where = byChunk.map((list) => list.map((s) => [s.x, s.y, s.heading]));
      const tiles: string[] = [];
      for (let c = 0; c < 16 * CHUNK; c++) for (let r = 0; r < FIELD; r++) tiles.push(t.tile(c, r)!.mat);
      return JSON.stringify([where, tiles.join()]);
    };
    for (const seed of [1, 2, 3, 4, 5, 6]) {
      const half = places(seed);
      for (const howitzers of [0, 1]) expect(withTable({ standing: { howitzers } }, () => places(seed)), `seed ${seed} at ${howitzers}`).toBe(half);
    }
  });

  it('a howitzer car lays its zone on a hull it cannot see past a tall building, and its rounds land on it', { timeout: 120_000 }, () => {
    let blind = 0;
    let landed = 0;
    let battles = 0;
    noChaser(() => {
      for (let seed = 1; seed <= 30 && (blind < 2 || battles < 3); seed++) {
        const w = createWorld({ seed, ...OPTS, frameWidth: 480, recipe: urban, cityGun: 'off' });
        w.behemoth.invulnerable = true;
        let fired = false;
        // With no train in the battle, every howitzer round is a standing car's.
        const rounds = new Set<(typeof w.projectiles)[number]>();
        for (let i = 0; i < 60 * 90; i++) {
          const b = w.behemoth;
          stepWorld(w, { ...IDLE_COMMAND, aimX: b.x + 200, aimY: b.y });
          for (const e of w.enemies) {
            // Its zone laid this step, on a hull behind a tall building.
            if (e.def.id === STAND.howitzer && !e.train && e.zone?.from === w.time && w.terrain.lineBlocked(e.x, e.y, b.x, b.y, legged(b))) blind++;
          }
          if (w.events.some((ev) => ev.type === 'fire' && ev.owner === 'enemy' && ev.weapon === 'trainHowitzer')) fired = true;
          for (const p of w.projectiles) if (p.owner === 'enemy' && p.weapon.id === 'trainHowitzer') rounds.add(p);
          for (const p of rounds) {
            if (p.alive) continue;
            rounds.delete(p);
            if (w.events.some((ev) => ev.type === 'behemothHit' && Math.hypot(ev.x - p.x, ev.y - p.y) < 50)) landed++;
          }
          w.events.length = 0;
        }
        if (fired) battles++;
      }
    });
    expect(battles).toBeGreaterThanOrEqual(3);
    expect(blind).toBeGreaterThanOrEqual(2);
    expect(landed).toBeGreaterThan(0);
  });

  it("an armored train's own cars are its own, in a city too, with no railway gun standing", { timeout: 30_000 }, () => {
    const w = quietBattle('intercept', ['engine', 'gunCar', 'howitzerCar', 'boxcar'], { recipe: urban, cityGun: 'on' });
    stepWorld(w, IDLE_COMMAND);
    expect(w.cityGun).toBeNull();
    for (const id of ['trainGunCar', 'trainHowitzerCar']) {
      const unit = w.enemies.find((e) => e.def.id === id && e.train);
      expect(unit, id).toBeDefined();
    }
    expect(w.enemies.filter((e) => e.def.id === GUN.unit && !e.train)).toHaveLength(0);
  });
});

describe('a railway gun in the city', () => {
  const battle = (seed: number, opts: Partial<WorldOptions> = {}): World => createWorld({ seed, ...OPTS, recipe: urban, ...opts });
  const span = (w: World) => (w.exitX - START_X) * GUN.span;
  const want = (w: World) => START_X + (w.exitX - START_X) * GUN.at;

  it('for certain: stands still about two thirds along, on whole rail, clear of the standing cars', { timeout: 60_000 }, () => {
    let stood = 0;
    for (let seed = 1; seed <= 12; seed++) {
      const w = battle(seed, { cityGun: 'on' });
      const gun = w.cityGun;
      if (!gun) continue;
      stood++;
      expect(Math.abs(gun.x - want(w))).toBeLessThanOrEqual(span(w));
      // Every tile under the car is whole rail, and none is a standing car's.
      const n = Math.ceil(TRAIN_CARS.railwayGun.length / TS);
      const tiles = Array.from({ length: n }, (_, k) => (gun.heading === 0 ? [Math.floor(gun.x / TS - n / 2) + k, Math.floor(gun.y / TS)] : [Math.floor(gun.x / TS), Math.floor(gun.y / TS - n / 2) + k]));
      for (const [c, r] of tiles) {
        const t = w.terrain.tile(c!, r!)!;
        expect([t.mat, t.state]).toEqual(['rail', 'intact']);
      }
      const under = new Set(tiles.map(([c, r]) => `${c},${r}`));
      const ci = Math.floor(gun.x / TS / CHUNK);
      for (let k = ci - 1; k <= ci + 1; k++) {
        for (const s of w.terrain.parkedCars(k)) {
          const [c, r] = [Math.floor(s.x / TS), Math.floor(s.y / TS)];
          for (const d of [-1, 0, 1]) expect(under.has(s.heading === 0 ? `${c + d},${r}` : `${c},${r + d}`)).toBe(false);
        }
      }
      stepWorld(w, IDLE_COMMAND);
      const e = gun.unit!;
      expect(e.def.id).toBe(GUN.unit);
      expect(e.train).toBeUndefined();
      for (let i = 0; i < 60 * 5; i++) stepWorld(w, IDLE_COMMAND);
      expect([e.x, e.y, e.vx]).toEqual([gun.x, gun.y, 0]);
    }
    expect(stood).toBeGreaterThanOrEqual(6);
  });

  it('stands in about one city battle in four; never beside a train, in an open battle, or a run\'s opening battle', { timeout: 120_000 }, () => {
    let placeable = 0;
    let drawn = 0;
    const N = 160;
    for (let seed = 1; seed <= N; seed++) {
      if (!battle(seed, { cityGun: 'on' }).cityGun) continue;
      placeable++;
      if (battle(seed).cityGun) drawn++;
    }
    // Most city battles have rail near two thirds; of those, about a quarter draw the gun.
    expect(placeable / N).toBeGreaterThan(0.5);
    expect(Math.abs(drawn / placeable - GUN.share)).toBeLessThan(0.1);
    for (let seed = 1; seed <= 6; seed++) {
      for (const mode of ['intercept', 'gauntlet'] as const) expect(battle(seed, { cityGun: 'on', objective: { mode, strength: 'normal' } }).cityGun, mode).toBeNull();
      expect(battle(seed, { cityGun: 'on', recipe: { biome: 'temperate', approach: 'river' } }).cityGun).toBeNull();
      expect(battle(seed, { cityGun: 'on', recipe: { biome: 'temperate', approach: null } }).cityGun).toBeNull();
      expect(battle(seed, { cityGun: 'off' }).cityGun).toBeNull();
      // A fresh run's opening battle has no approach, so it is never a city.
      expect(battleWorldOptions(newRun(seed), 324, FIELD).recipe?.approach ?? null).toBeNull();
    }
  });

  it('shells from off screen from 4 s in, silent with the hull inside its minimum range and once it is past, to the end', { timeout: 300_000 }, () => {
    const min = WEAPONS.railwayGunShell.projectile.kind === 'shell' ? WEAPONS.railwayGunShell.projectile.minRange : 0;
    let battles = 0;
    noChaser(() => {
      for (const drive of ['held', 'autopilot'] as const) {
        for (const seed of [1, 2, 3, 4]) {
          const w = battle(seed, { cityGun: 'on', ...(drive === 'autopilot' ? { behemoth: newRun(seed, 'class2').behemoth } : {}) });
          const gun = w.cityGun;
          if (!gun) continue;
          battles++;
          w.behemoth.invulnerable = true;
          let first = -1;
          let offscreen = 0;
          let passedAt = -1;
          for (let i = 0; i < 60 * 240 && w.extractedAt === null; i++) {
            const b = w.behemoth;
            stepWorld(w, drive === 'held' ? { ...IDLE_COMMAND, aimX: b.x + 200, aimY: b.y } : demoCommand(w));
            if (passedAt < 0 && b.x > gun.x) passedAt = w.time;
            for (const ev of w.events) {
              if (ev.type !== 'fire' || ev.weapon !== 'railwayGunShell') continue;
              if (first < 0) first = w.time;
              if (!inFrame(w.frame, gun.unit!)) offscreen++;
              expect(Math.hypot(b.x - gun.x, b.y - gun.y), `seed ${seed} ${drive} at ${w.time.toFixed(1)} s`).toBeGreaterThanOrEqual(min);
              expect(b.x, `seed ${seed} ${drive}: fired with the hull past it`).toBeLessThanOrEqual(gun.x);
            }
            w.events.length = 0;
          }
          expect(first, `seed ${seed} ${drive}`).toBeGreaterThan(3.9);
          expect(first, `seed ${seed} ${drive}`).toBeLessThan(4.2);
          expect(offscreen).toBeGreaterThanOrEqual(3);
          expect(passedAt, `seed ${seed} ${drive}: the hull got past it`).toBeGreaterThan(0);
        }
      }
    });
    expect(battles).toBeGreaterThanOrEqual(5);
  });

  it("its shells leave a bridge standing; the train's railway gun's still bring one down", { timeout: 60_000 }, () => {
    let tried = 0;
    for (let seed = 1; seed <= 40 && tried < 2; seed++) {
      const w = battle(seed, { cityGun: 'on' });
      const gun = w.cityGun;
      if (!gun) continue;
      stepWorld(w, IDLE_COMMAND);
      // A road bridge on the field ahead of the hull, out of its way.
      w.terrain.ensure(0, 3000);
      let at: [number, number] | null = null;
      for (let c = Math.floor(w.behemoth.x / TS) + 20; c < 3000 / TS && !at; c++) for (let r = 0; r < FIELD && !at; r++) if (w.terrain.tile(c, r)?.mat === 'bridge') at = [c, r];
      if (!at) continue;
      tried++;
      const [c, r] = at;
      const x = (c + 0.5) * TS;
      const y = (r + 0.5) * TS;
      const burst = (weapon: typeof WEAPONS.railwayGunShell) => {
        const was = w.events.length;
        spawnProjectile(w, 'enemy', weapon, x - 1, y, 0, { fuse: 1, speed: 60, tx: x, ty: y });
        for (let i = 0; i < 3; i++) stepWorld(w, IDLE_COMMAND);
        return w.events.slice(was).filter((ev) => ev.type === 'bridgeCollapse').length;
      };
      expect(burst(gun.weapon!)).toBe(0);
      expect(w.terrain.tile(c, r)!.mat).toBe('bridge');
      expect(w.terrain.tile(c, r)!.state).toBe('intact');
      expect(burst(WEAPONS.railwayGunShell)).toBeGreaterThan(0);
    }
    expect(tried).toBeGreaterThan(0);
  });
});

describe('determinism', () => {
  /** A city or open battle, the autopilot driving, for 60 s: whether it fielded a standing car or the gun, and a print of how it went. */
  function fight(seed: number, approach: 'urban' | null, opts: Partial<WorldOptions> = {}): { print: string; cars: boolean; gun: boolean } {
    return noChaser(() => {
      const w = createWorld({ seed, ...OPTS, behemoth: newRun(seed, 'class2').behemoth, recipe: { biome: 'temperate', approach }, ...opts });
      let cars = false;
      for (let i = 0; i < 60 * 60 && !w.behemoth.destroyed && w.extractedAt === null; i++) {
        stepWorld(w, demoCommand(w));
        if (w.enemies.some((e) => KINDS.includes(e.def.id) && !e.train)) cars = true;
        w.events.length = 0;
      }
      const print = JSON.stringify([w.tick, w.stats.kills, w.rng.state, w.behemoth.x, w.behemoth.y, w.enemies.map((e) => [e.def.id, e.alive, e.x, e.y, e.hp])]);
      return { print, cars, gun: w.cityGun !== null };
    });
  }

  it('a battle with no standing car and no railway gun plays step for step the same whatever the table says; one with either plays differently', { timeout: 300_000 }, () => {
    let neither = 0;
    let withCar = 0;
    let withGun = 0;
    const plain = { standing: { gun: STAND.gun, howitzer: STAND.gun } };
    const cases: [number, 'urban' | null][] = [[1, null], [2, null], ...Array.from({ length: 10 }, (_, i): [number, 'urban'] => [i + 1, 'urban'])];
    for (const [seed, approach] of cases) {
      const a = fight(seed, approach);
      if (!a.cars && !a.gun) {
        neither++;
        for (const change of [{ standing: { howitzers: 1 } }, plain, { railwayGun: { share: 0 } }]) {
          expect(withTable(change, () => fight(seed, approach)).print, `seed ${seed} ${approach} ${JSON.stringify(change)}`).toBe(a.print);
        }
        continue;
      }
      if (a.cars && !a.gun) {
        withCar++;
        expect(withTable(plain, () => fight(seed, approach)).print, `seed ${seed}`).not.toBe(a.print);
      }
      if (a.gun) {
        withGun++;
        expect(fight(seed, approach, { cityGun: 'off' }).print, `seed ${seed}`).not.toBe(a.print);
      }
    }
    expect(neither).toBeGreaterThanOrEqual(3);
    expect(withCar).toBeGreaterThan(0);
    expect(withGun).toBeGreaterThan(0);
  });
});
