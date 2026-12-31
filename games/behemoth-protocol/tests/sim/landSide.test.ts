import { describe, expect, it } from 'vitest';
import { BIOME_IDS, type BiomeId } from '../../src/content/biomes';
import { ENEMIES, type EnemyId, type WaveSide } from '../../src/content/enemies';
import { CHASER, FAR_BANK, TERRAIN_GEN } from '../../src/content/tuning';
import { ashore, bankAt, crossesChannel, landRows } from '../../src/sim/banks';
import { IDLE_COMMAND } from '../../src/sim/behemoth';
import { warn } from '../../src/sim/chaser';
import { devSpawn, type DevSide } from '../../src/sim/dev';
import { homeMix, type DefenderPost } from '../../src/sim/encounter';
import type { Enemy } from '../../src/sim/entities';
import { frameRight } from '../../src/sim/frame';
import { entryPoint, openSpot } from '../../src/sim/spawner';
import { WATER } from '../../src/sim/terrain';
import { createWorld, stepWorld, type World } from '../../src/sim/world';

/**
 * Land units keep to the land side (SPEC §W4, section 4 of §W7; sim/banks.ts): on a river battle a unit
 * that cannot cross the channel is made on the land on the side the lane runs on where it is made, never
 * across the river or on its water, by every way a unit comes in (a post's units, its guard, radar, jeep,
 * APC, and laser tower; a wave's from each side, ahead and astern, its APC, radar, and jeep; the last
 * stand's; the brake's tank; the dev spawn), and nothing bought is lost by it. What can cross still comes
 * from the water's side. Whole river battles over seeds and biomes, no layout pinned. The far bank's own
 * guns are tests/sim/farBank.test.ts.
 */

const TS = TERRAIN_GEN.tileSize;
const ROWS = 21;
const LONG = { timeout: 300_000 };

/** Every unit that comes in by a way of its own, with a weight in a battle's mix (the objective ones' a post's odds of buying one). */
const ALL: Partial<Record<EnemyId, number>> = {
  lightTank: 2,
  heavyTank: 1,
  missileLauncher: 1,
  siegeTank: 0.4,
  bombTruck: 0.5,
  spiderWalker: 1,
  artillery: 1.5,
  hedgeGun: 1,
  trapdoorTeam: 1,
  infantry: 1,
  skiTroops: 0.6,
  hovercraft: 1,
  apc: 0.5,
  commandJeep: 0.6,
  mobileRadar: 0.6,
  laserTower: 0.3,
};

/** The units that cannot cross the channel and can be bought or called in (no train car, no Breach wall's gun). */
const LANDERS = (Object.keys(ENEMIES) as EnemyId[]).filter((id) => !crossesChannel(ENEMIES[id]) && !id.startsWith('train') && !['gunEmplacement', 'rocketBunker', 'weaponTower', 'howitzerPit', 'commandPost', 'mobilePost', 'hauler', 'mineLayer'].includes(id));

function river(seed: number, biome: BiomeId, extra: Partial<Parameters<typeof createWorld>[0]> = {}): World {
  return createWorld({ seed, frameWidth: 324, fieldRows: ROWS, recipe: { biome, approach: null }, river: 'on', ...extra });
}

/** The hull kept on the lane: over the bridges, never into the river. */
function drive(w: World, throttle: -1 | 0 | 1 = 0): void {
  const b = w.behemoth;
  const lane = w.terrain.laneY(b.x + 3 * TS);
  stepWorld(w, { ...IDLE_COMMAND, throttle, steer: Math.abs(lane - b.y) < 3 ? 0 : lane > b.y ? 1 : -1, aimX: b.x + 200, aimY: b.y });
}

/** A unit as it was made: where, when, and the posts still to come then. */
interface Made {
  e: Enemy;
  id: EnemyId;
  x: number;
  y: number;
  bank: ReturnType<typeof bankAt>;
  /** The view's leading edge when it was made. */
  ahead: number;
}

/** Every unit the world makes from now on, where it was made (the array is watched again whenever the world replaces it). */
function watcher(w: World): { made: Made[]; rewatch: () => void } {
  const made: Made[] = [];
  let watched: Enemy[] | null = null;
  const rewatch = () => {
    if (w.enemies === watched) return;
    watched = w.enemies;
    const push = watched.push.bind(watched);
    watched.push = (...es: Enemy[]) => {
      for (const e of es) made.push({ e, id: e.def.id, x: e.x, y: e.y, bank: bankAt(w.terrain, e.x, e.y), ahead: frameRight(w.frame) });
      return push(...es);
    };
  };
  rewatch();
  return { made, rewatch };
}

/** The units in `made` that cannot cross and were made anywhere but on the land side, but for the far bank's own guns. */
function astray(made: Made[]): string[] {
  return made.filter((m) => !crossesChannel(ENEMIES[m.id]) && m.bank !== 'land' && !(m.id === FAR_BANK.unit && m.bank === 'far')).map((m) => `${m.id} on the ${m.bank} at ${m.x.toFixed(0)},${m.y.toFixed(0)}`);
}

describe('who can cross the channel (`crossesChannel`)', () => {
  it("is what the terrain answers on the river's deep channel, for a unit that moves", () => {
    const w = river(1, 'temperate');
    const t = w.terrain;
    // A column of plain channel, not under a deck.
    let at: { x: number; y: number } | null = null;
    for (let c = 30; !at; c++) {
      const kinds = t.waterwayColumn(c)!;
      const r = kinds.indexOf(WATER.channel);
      t.ensure(c * TS, (c + 1) * TS);
      if (r >= 0 && t.tile(c, r)!.mat === 'water') at = { x: (c + 0.5) * TS, y: (r + 0.5) * TS };
    }
    for (const id of Object.keys(ENEMIES) as EnemyId[]) {
      const def = ENEMIES[id];
      expect(crossesChannel(def), id).toBe(def.maxSpeed > 0 && t.speedAt(at.x, at.y, def.mobility) > 0);
    }
  });

  it('names troops, skiers, jump troops, hovercraft, and boats; every ground vehicle, the walker, and every fixed unit cannot', () => {
    for (const id of ['infantry', 'weaponsTeam', 'sappers', 'infantryRegiment', 'skiTroops', 'jumpTroops', 'hovercraft', 'patrolBoat', 'gunboat'] as EnemyId[]) expect(crossesChannel(ENEMIES[id]), id).toBe(true);
    for (const id of ['lightTank', 'heavyTank', 'siegeTank', 'missileLauncher', 'bombTruck', 'apc', 'gunTruck', 'commandJeep', 'mobileRadar', 'spiderWalker', 'artillery', 'hedgeGun', 'laserTower', 'trapdoorTeam'] as EnemyId[]) expect(crossesChannel(ENEMIES[id]), id).toBe(false);
  });
});

describe('the land side at a column (`landRows`, `bankAt`)', () => {
  it("is every row beyond the river away from it, the lane's side, and changes at each crossover's middle", () => {
    for (const biome of BIOME_IDS) {
      for (const seed of [1, 2, 3, 4]) {
        const w = river(seed, biome);
        const t = w.terrain;
        const plan = t.waterway()!;
        for (let c = 5; c < 330; c += 3) {
          const x = (c + 0.5) * TS;
          const [lo, hi] = landRows(t, x);
          const kinds = t.waterwayColumn(c)!;
          for (let r = lo; r <= hi; r++) expect(kinds[r], `${biome} ${seed} col ${c} row ${r}`).toBe(0);
          expect(lo === 0 || hi === ROWS - 1, `${biome} ${seed} col ${c}`).toBe(true);
          // The lane is on it, away from a crossover's run.
          if (plan.crossovers.every((k) => Math.abs(c + 0.5 - k.col) > 8)) expect(bankAt(t, x, t.laneY(x)), `${biome} ${seed} col ${c}`).toBe('land');
        }
        for (const k of plan.crossovers) {
          const before = landRows(t, (k.col - 10) * TS);
          const after = landRows(t, (k.col + 10) * TS);
          expect(before[0] === 0, `${biome} ${seed} crossover ${k.col}`).not.toBe(after[0] === 0);
        }
      }
    }
  });

  it('a unit made ahead of a crossover stands on the side the lane runs on there, the other side from one made short of it', () => {
    for (const biome of BIOME_IDS) {
      for (const seed of [1, 2, 3]) {
        const w = river(seed, biome);
        const t = w.terrain;
        const centre = (x: number) => {
          const kinds = t.waterwayColumn(Math.floor(x / TS))!;
          const wet = [...kinds.keys()].filter((r) => kinds[r] !== 0);
          return ((wet[0]! + wet[wet.length - 1]! + 1) / 2) * TS;
        };
        for (const k of t.waterway()!.crossovers) {
          for (const [dx, sign] of [[-12, 1], [12, -1]] as const) {
            const x = (k.col + dx) * TS;
            t.ensure(x - TS, x + TS);
            const lane = Math.sign(t.laneY(x) - centre(x));
            for (let i = 0; i < 40; i++) {
              const at = openSpot(w, ENEMIES.lightTank, x)!;
              expect(Math.sign(at.y - centre(x)), `${biome} ${seed} at ${dx} of ${k.col}`).toBe(lane);
            }
            // The two sides of a crossover are the two sides of the field.
            expect(lane * sign * (t.waterwaySideAt(x) < 0 ? 1 : -1), `${biome} ${seed}`).toBe(sign);
          }
        }
      }
    }
  });
});

describe('every way in keeps a land unit to the land side', () => {
  it('posts (their guards, radars, jeeps, APCs, towers), waves from every side, and the last stand, at the opening threat and three times it', LONG, () => {
    const count: Record<string, number> = {};
    let crossers = 0;
    let crossersAcross = 0;
    for (const biome of BIOME_IDS) {
      for (const threat of [7, 21]) {
        for (const seed of [1, 2]) {
          const name = `${biome} seed ${seed} threat ${threat}`;
          const w = river(seed, biome, { threat, mix: homeMix(ALL, biome) });
          w.behemoth.invulnerable = true;
          w.objective.guard = 'on';
          const { made, rewatch } = watcher(w);
          const second = w.terrain.waterway()!.crossovers[1]!.col * TS;
          for (let i = 0; i < 60 * 200 && w.extractedAt === null && w.behemoth.x < second + 40 * TS; i++) {
            drive(w);
            rewatch();
          }
          // And the last stand's waves round a hull stopped there.
          w.behemoth.immobilized = true;
          for (let i = 0; i < 60 * 40; i++) {
            stepWorld(w, { ...IDLE_COMMAND, aimX: w.behemoth.x + 200, aimY: w.behemoth.y });
            rewatch();
          }
          expect(astray(made), name).toEqual([]);
          for (const m of made) {
            count[m.id] = (count[m.id] ?? 0) + 1;
            if (crossesChannel(ENEMIES[m.id])) {
              crossers++;
              if (m.bank !== 'land') crossersAcross++;
            }
          }
        }
      }
    }
    // Every way in was used.
    for (const id of ['lightTank', 'artillery', 'gunTruck', 'mobileRadar', 'commandJeep', 'apc', 'laserTower', 'spiderWalker', 'hedgeGun', 'trapdoorTeam'] as EnemyId[]) expect(count[id] ?? 0, id).toBeGreaterThan(0);
    // What can cross still comes from the water's side too.
    expect(crossersAcross, `${crossersAcross} of ${crossers}`).toBeGreaterThan(0);
  });

  it("a post of boats alone, and its command jeep: the jeep stands on the land, never on the water", LONG, () => {
    for (const biome of BIOME_IDS) {
      for (const seed of [1, 2, 3]) {
        const w = river(seed, biome, { mix: { patrolBoat: 1, commandJeep: 1 } });
        w.behemoth.invulnerable = true;
        w.encounter.alert.next = 1e9;
        const { made, rewatch } = watcher(w);
        for (let i = 0; i < 60 * 60; i++) {
          drive(w, 1);
          rewatch();
        }
        const jeeps = made.filter((m) => m.id === 'commandJeep');
        expect(jeeps.length, `${biome} ${seed}`).toBeGreaterThan(0);
        expect(astray(made), `${biome} ${seed}`).toEqual([]);
      }
    }
  });

  it('the dev spawn from every side, and near', () => {
    const sides: DevSide[] = ['auto', 'ahead', 'behind', 'left', 'right', 'near'];
    for (const biome of BIOME_IDS) {
      for (const seed of [1, 2]) {
        const w = river(seed, biome);
        w.encounter.off = true;
        w.behemoth.invulnerable = true;
        const { made, rewatch } = watcher(w);
        const plan = w.terrain.waterway()!;
        // Short of the first crossover, astride each, and past the last.
        for (const to of [60, plan.crossovers[0]!.col - 4, plan.crossovers[0]!.col + 14, plan.crossovers[1]!.col, 260]) {
          while (w.behemoth.x < to * TS) {
            drive(w, 1);
            rewatch();
          }
          for (const id of LANDERS) for (const side of sides) devSpawn(w, id, side);
          w.enemies.forEach((e) => (e.alive = false));
          rewatch();
        }
        expect(made.length, `${biome} ${seed}`).toBeGreaterThan(LANDERS.length * 4);
        expect(astray(made), `${biome} ${seed}`).toEqual([]);
      }
    }
  });

  it("the brake's tank drives on at the frame's foot on the land side, the hull on the lane or wading in the river", () => {
    for (const biome of BIOME_IDS) {
      for (const seed of [1, 2, 3]) {
        for (const wade of [false, true]) {
          const w = river(seed, biome);
          w.encounter.off = true;
          w.behemoth.invulnerable = true;
          for (let i = 0; i < 60 * 25; i++) drive(w);
          if (wade) {
            // Out into the river's channel.
            const t = w.terrain;
            const side = t.waterwaySideAt(w.behemoth.x);
            for (let i = 0; i < 60 * 8 && bankAt(t, w.behemoth.x, w.behemoth.y) !== 'water'; i++) stepWorld(w, { ...IDLE_COMMAND, steer: side, aimX: w.behemoth.x + 200, aimY: w.behemoth.y });
          }
          const { made, rewatch } = watcher(w);
          warn(w, CHASER.first);
          for (let i = 0; i < 60 * (CHASER.warning + 3) && !w.chaser.tank; i++) {
            stepWorld(w, { ...IDLE_COMMAND, aimX: w.behemoth.x + 200, aimY: w.behemoth.y });
            rewatch();
          }
          expect(w.chaser.tank, `${biome} ${seed} ${wade}`).not.toBeNull();
          expect(astray(made), `${biome} ${seed} ${wade}`).toEqual([]);
        }
      }
    }
  }, 30_000);

  it("from a side, a land unit comes across the land side's edge; what can cross still comes across either", () => {
    for (const biome of BIOME_IDS) {
      for (const seed of [1, 2, 3]) {
        const w = river(seed, biome);
        const t = w.terrain;
        const water: WaveSide = t.waterwaySideAt(w.behemoth.x) < 0 ? 'left' : 'right';
        const offWater = (y: number) => (water === 'left' ? y < 0 : y > t.height);
        for (let i = 0; i < 20; i++) {
          for (const side of ['left', 'right'] as WaveSide[]) {
            const tank = entryPoint(w, ENEMIES.lightTank, side);
            if (tank) expect(offWater(tank.y), `${biome} ${seed}`).toBe(false);
          }
          const hover = entryPoint(w, ENEMIES.hovercraft, water);
          if (hover) expect(offWater(hover.y), `${biome} ${seed}`).toBe(true);
        }
      }
    }
  });
});

describe('nothing bought is lost', () => {
  it("every land unit a post buys is fielded on the land side, with its guards, jeep, and APC", LONG, () => {
    let bought = 0;
    let fielded = 0;
    for (const biome of BIOME_IDS) {
      for (const threat of [7, 21]) {
        for (const seed of [1, 2, 3]) {
          const name = `${biome} seed ${seed} threat ${threat}`;
          const w = river(seed, biome, { threat, mix: homeMix(ALL, biome) });
          w.behemoth.invulnerable = true;
          // The posts only: no waves.
          w.encounter.alert.next = 1e9;
          const { made, rewatch } = watcher(w);
          for (let i = 0; i < 60 * 200 && w.extractedAt === null; i++) {
            const due: DefenderPost[] = [...w.encounter.posts];
            const from = made.length;
            drive(w, 1);
            rewatch();
            const met = due.slice(0, due.length - w.encounter.posts.length);
            if (met.length === 0) continue;
            const here = made.slice(from);
            const want = new Map<EnemyId, number>();
            const add = (id: EnemyId, n = 1) => want.set(id, (want.get(id) ?? 0) + n);
            for (const post of met) {
              // A hedge gun with no hedge or wood, and a trapdoor team with no sand, are not fielded on any ground.
              for (const id of post.units) if (!crossesChannel(ENEMIES[id]) && ENEMIES[id].spawn !== 'hedge' && ENEMIES[id].spawn !== 'burrow') add(id);
              if (post.guards) add('gunTruck', post.guards);
              if (post.jeep) add('commandJeep');
              if (post.apc) add('apc');
            }
            for (const [id, n] of want) {
              const got = here.filter((m) => m.id === id && m.bank === 'land' && ashore(w.terrain, ENEMIES[id], m.x, m.y)).length;
              bought += n;
              fielded += Math.min(n, got);
              expect(got, `${name}: ${id} at the post at ${met[0]!.x.toFixed(0)}`).toBeGreaterThanOrEqual(n);
            }
          }
        }
      }
    }
    expect(fielded).toBe(bought);
    expect(bought).toBeGreaterThan(200);
  });
});
