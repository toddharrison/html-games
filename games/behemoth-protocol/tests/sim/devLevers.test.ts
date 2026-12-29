import { describe, expect, it } from 'vitest';
import { hashValue } from '@html-games/core';
import { BIOME_IDS, type BiomeId } from '../../src/content/biomes';
import type { ChassisId } from '../../src/content/chassis';
import { ENEMIES, type EnemyId } from '../../src/content/enemies';
import type { ObjectiveSpec } from '../../src/sim/objective';
import { TERRAIN_GEN } from '../../src/content/tuning';
import { ashore, bankAt } from '../../src/sim/banks';
import { IDLE_COMMAND } from '../../src/sim/behemoth';
import { devApc, devJeep, devJumpTroops, devLaser, devMobilePost, devRadar, devRegiment, devSappers, devScrambler, devTrench, devWreck, postStatus } from '../../src/sim/dev';
import { destroyEnemy } from '../../src/sim/enemies';
import type { Enemy } from '../../src/sim/entities';
import { frameRight } from '../../src/sim/frame';
import { objectiveLost } from '../../src/sim/objective';
import { newRun } from '../../src/sim/run';
import { createWorld, stepWorld, type World } from '../../src/sim/world';

/**
 * The dev console's levers that put a unit (src/sim/dev.ts). On a battle with no river each puts what it
 * puts exactly where it did before the land side was kept (a record taken from the code before that change),
 * with the same battle after it. On a river battle each puts what it puts by the hull on dry ground on the
 * land side, never on the water or the far bank, or puts nothing and says so. And the status line's word
 * for a mobile command post.
 */

const OPTS = { frameWidth: 324, fieldRows: 21 };
const LONG = { timeout: 120_000 };

/** Every lever that puts a unit, by a name for the record. */
const LEVERS: Record<string, (w: World) => string> = {
  'sappers climb': (w) => devSappers(w, 'climb'),
  'sappers aboard': (w) => devSappers(w, 'aboard'),
  'sappers set': (w) => devSappers(w, 'set'),
  'sappers laid': (w) => devSappers(w, 'laid'),
  'jump troops': (w) => devJumpTroops(w, 'leap'),
  'radar alone': (w) => devRadar(w, 'none'),
  'radar battery': (w) => devRadar(w, 'battery'),
  'radar launcher': (w) => devRadar(w, 'launcher'),
  scrambler: (w) => devScrambler(w),
  'laser near': (w) => devLaser(w, 'near'),
  'laser far': (w) => devLaser(w, 'far'),
  'apc run': (w) => devApc(w, 'run'),
  'apc drop': (w) => devApc(w, 'drop'),
  'regiment near': (w) => devRegiment(w, 'near'),
  'regiment post': (w) => devRegiment(w, 'post'),
  trench: (w) => devTrench(w, 3),
  'jeep guns': (w) => devJeep(w, 'guns'),
  'jeep regiment': (w) => devJeep(w, 'regiment'),
  'jeep alone': (w) => devJeep(w, 'alone'),
  'mobile post': (w) => devMobilePost(w, 'here'),
  wreck: (w) => devWreck(w),
};

/** Battles with no river: a seed, a hull, a biome, and whether the enemy is frozen. */
const SETUPS: { seed: number; hull: ChassisId; biome: BiomeId; frozen: boolean }[] = [
  { seed: 1, hull: 'class2', biome: 'temperate', frozen: true },
  { seed: 2, hull: 'class2', biome: 'industrial', frozen: false },
  { seed: 3, hull: 'strider', biome: 'desert', frozen: false },
  { seed: 4, hull: 'dreadnought', biome: 'arctic', frozen: true },
  { seed: 5, hull: 'skimmer', biome: 'wasteland', frozen: false },
  { seed: 6, hull: 'carrier', biome: 'temperate', frozen: false },
];

/** Steps driven before the lever, and after it. */
const BEFORE = 90;
const AFTER = 300;

/** A hash of the battle's state: every unit's whole record (its definition and guns by id), the hull, the rounds, the charges, every stream, and the events so far. */
function stateHash(w: World): string {
  const unit = (e: Enemy) => ({ ...e, def: e.def.id, weapon: e.weapon?.id ?? null, guns: e.guns.map((g) => ({ ...g, def: g.def.weapon, weapon: g.weapon?.id ?? null })) });
  const b = w.behemoth;
  const streams = Object.entries(w).flatMap(([k, v]) => (v && typeof v === 'object' && 'state' in v && typeof (v as { state: unknown }).state === 'number' ? [[k, (v as { state: number }).state]] : []));
  return hashValue(
    JSON.parse(
      JSON.stringify({
        tick: w.tick,
        hull: { x: b.x, y: b.y, vx: b.vx, vy: b.vy, heading: b.heading, treads: b.treads.hp, reactor: b.reactor.hp, armor: b.armor },
        enemies: w.enemies.map(unit),
        projectiles: w.projectiles,
        charges: w.charges,
        hullCharges: w.hullCharges,
        streams,
        events: w.events,
        kills: w.stats.kills,
      }),
    ),
  );
}

/** One lever on one battle: its line, where everything it put stands (a hash of the units' ids and places), and the battle's state hash `AFTER` steps on. */
function play(setup: (typeof SETUPS)[number], lever: (w: World) => string): string {
  const w = createWorld({ ...OPTS, seed: setup.seed, behemoth: newRun(setup.seed, setup.hull).behemoth, recipe: { biome: setup.biome, approach: null } });
  expect(w.terrain.waterway()).toBeNull();
  w.behemoth.invulnerable = true;
  w.dev.frozen = setup.frozen;
  const drive = () => stepWorld(w, { ...IDLE_COMMAND, throttle: 1, aimX: w.behemoth.x + 200, aimY: w.behemoth.y });
  for (let i = 0; i < BEFORE; i++) drive();
  const from = w.enemies.length;
  const line = lever(w);
  const placed = hashValue(w.enemies.slice(from).map((e) => [e.def.id, e.x, e.y, e.alive]));
  for (let i = 0; i < AFTER; i++) drive();
  return `${line} | ${placed} | ${stateHash(w)}`;
}

/**
 * Each lever's line, where what it put stands, and the battle's state hash `AFTER` steps on, on each of `SETUPS`:
 * taken from the code before the levers kept the land side (Dec 29), and held to it since.
 */
const RECORD: Record<keyof typeof LEVERS, string[]> = {
  'sappers climb': [
    "Sappers climbing the hull | e444ee13 | cfb36e55",
    "Sappers climbing the hull | e444ee13 | 0db5f66a",
    "Sappers climbing the hull | d0d5f5b4 | 7ea1dc96",
    "Sappers climbing the hull | a6583a1b | ba4da9ab",
    "Sappers climbing the hull | 3bf6f3f5 | f05ea00c",
    "Sappers climbing the hull | 612d414c | 24d3a310",
  ],
  'sappers aboard': [
    "Sappers aboard, going for turret | e444ee13 | eb6d350f",
    "Sappers aboard, going for sensors | e444ee13 | 809c26b8",
    "Sappers aboard, going for turret | d0d5f5b4 | 35c953d4",
    "Sappers aboard, going for turret | a6583a1b | dc303fc5",
    "Sappers aboard, going for turret | 3bf6f3f5 | f30aed93",
    "Sappers aboard, going for flankR | 612d414c | dc8b9b70",
  ],
  'sappers set': [
    "Charge set on turret, 4 s | 7227871c | 2973581b",
    "Charge set on turret, 4 s | 7227871c | ffe8a293",
    "Charge set on turret, 4 s | f87bba61 | 252c9bdf",
    "Charge set on turret, 4 s | a6cedc72 | f0f58414",
    "Charge set on turret, 4 s | b197b43c | 0faf78d6",
    "Charge set on island, 4 s | e3eebaec | b756a2d4",
  ],
  'sappers laid': [
    "Charge laid 134 ahead | 7de69e42 | 673c6150",
    "Charge laid 134 ahead | 7de69e42 | 902cb550",
    "Charge laid 132 ahead | acb2ae39 | 24c0a04f",
    "Charge laid 94 ahead | 8867a410 | 6502fd42",
    "Charge laid 175 ahead | f349e11e | 7657f558",
    "Charge laid 124 ahead | 2bd616af | bb44468a",
  ],
  'jump troops': [
    "Pair added; 2 leaping | 91b692ff | b3b733f2",
    "Pair added; 2 leaping | 91b692ff | 907eef63",
    "Pair added; 2 leaping | ca51145d | 797a6314",
    "Pair added; 2 leaping | ce6d29d6 | 05135dbf",
    "Pair added; 2 leaping | 42d61c44 | 193de33b",
    "Pair added; 2 leaping | ee3b3c8d | dc14537d",
  ],
  'radar alone': [
    "Radar alone, tracking | a8beeb2d | 179ed7ab",
    "Radar alone, tracking | a8beeb2d | fe408e79",
    "Radar alone, tracking | 5bec48f2 | 2ab05187",
    "Radar alone, tracking | ad43691b | f9ddb28f",
    "Radar alone, tracking | beb32e5e | deda60d0",
    "Radar alone, tracking | 83944d75 | 435a856e",
  ],
  'radar battery': [
    "Radar beside a field battery, tracking | 4547f16a | abb2565d",
    "Radar beside a field battery, tracking | 4547f16a | 924bc38f",
    "Radar beside a field battery, tracking | a9be2994 | 2813386b",
    "Radar beside a field battery, tracking | f1800834 | af518a97",
    "Radar beside a field battery, tracking | ff390350 | 2ac59bc8",
    "Radar beside a field battery, tracking | 8d55cec4 | 860ae52a",
  ],
  'radar launcher': [
    "Radar beside a missile launcher, tracking | e852d5e8 | d3620914",
    "Radar beside a missile launcher, tracking | e852d5e8 | d7294175",
    "Radar beside a missile launcher, tracking | c144ba5a | 2b2fa2d8",
    "Radar beside a missile launcher, tracking | a8e803aa | 109f88d0",
    "Radar beside a missile launcher, tracking | d86dde6e | 5f2c6c1c",
    "Radar beside a missile launcher, tracking | ae15e802 | d58886b8",
  ],
  scrambler: [
    "Scrambler, taking its lock | b70dcee8 | 803a2e53",
    "Scrambler, taking its lock | b70dcee8 | a774a5f1",
    "Scrambler, taking its lock | 549065fb | 10d39f3d",
    "Scrambler, taking its lock | 2eeb7f84 | 0a54441a",
    "Scrambler, taking its lock | b648b88d | b77874b8",
    "Scrambler, taking its lock | 59851a82 | 8ff6bb88",
  ],
  'laser near': [
    "Heavy laser tower ahead, in view | 50287a1d | 270d11d4",
    "Heavy laser tower ahead, in view | a9325e71 | 86887dc6",
    "Heavy laser tower ahead, in view | 6f537ed6 | a862d038",
    "Heavy laser tower ahead, in view | 9517e5ad | d6e11ee1",
    "Heavy laser tower ahead, in view | 0b98bf1e | 5f0d3510",
    "Heavy laser tower ahead, in view | 9eaf7216 | 83837ffc",
  ],
  'laser far': [
    "Heavy laser tower 555 past the frame | 1fe56c86 | 3d4bcc05",
    "Heavy laser tower 555 past the frame | 1fe56c86 | dfd776b1",
    "Heavy laser tower 555 past the frame | f2dbc230 | 7273ac0b",
    "Heavy laser tower 556 past the frame | fa774a94 | 9f086db1",
    "Heavy laser tower 553 past the frame | 639e31da | bdce704e",
    "Heavy laser tower 557 past the frame | c7b1b2f4 | 35242dc5",
  ],
  'apc run': [
    "APC on its run: Sappers + Infantry squad inside, Infantry squad riding | c80610b0 | cfb65213",
    "APC on its run: Infantry squad inside, Infantry squad riding | c80610b0 | 582c02cb",
    "APC on its run: Sappers + Infantry squad inside, Infantry squad riding | eca77154 | 3912d944",
    "APC on its run: Infantry squad inside, Infantry squad riding | 257b9dac | bc6fa38c",
    "APC on its run: Heavy weapons team + Infantry squad inside, no one riding | 3f0930e4 | 5f9c69ca",
    "APC on its run: Sappers + Infantry squad inside, Jump troops riding | f9cbb538 | 63b96fcb",
  ],
  'apc drop': [
    "APC unloading: Sappers + Infantry squad inside, Infantry squad riding | fbbb45b5 | 4164004f",
    "APC unloading: Infantry squad inside, Infantry squad riding | fbbb45b5 | e30c3560",
    "APC unloading: Sappers + Infantry squad inside, Infantry squad riding | 99abb48e | eedece06",
    "APC unloading: Infantry squad inside, Infantry squad riding | 8fe62910 | 13bd1bfe",
    "APC unloading: Heavy weapons team + Infantry squad inside, no one riding | dcaa5d08 | 2504dec7",
    "APC unloading: Sappers + Infantry squad inside, Jump troops riding | ea9965c2 | 66dc1ff1",
  ],
  'regiment near': [
    "Infantry regiment ahead, in view: 16 riflemen | 00fd59cd | 7ac4f2c9",
    "Infantry regiment ahead, in view: 16 riflemen | 00fd59cd | 9a46a57e",
    "Infantry regiment ahead, in view: 16 riflemen | 00fd59cd | 70e0fbf3",
    "Infantry regiment ahead, in view: 16 riflemen | 672da90d | 4b422c31",
    "Infantry regiment ahead, in view: 16 riflemen | 46ee9bd5 | 62d42b9b",
    "Infantry regiment ahead, in view: 16 riflemen | 00fd59cd | 5ad2fb66",
  ],
  'regiment post': [
    "Infantry regiment at the post line: 16 riflemen | 421c6d85 | 76e97032",
    "Infantry regiment at the post line: 16 riflemen | 421c6d85 | b51e9518",
    "Infantry regiment at the post line: 16 riflemen | 421c6d85 | 8e172a88",
    "Infantry regiment at the post line: 16 riflemen | 6dec81b5 | f34401db",
    "Infantry regiment at the post line: 14 riflemen | 92ee3cdd | 416d0c72",
    "Infantry regiment at the post line: 16 riflemen | 421c6d85 | a3ca7898",
  ],
  trench: [
    "Trench ahead: 20 tiles, 3 squads in it | da45b459 | 26d203d9",
    "Trench ahead: 20 tiles, 3 squads in it | bb52bf86 | a5a7f7c3",
    "Trench ahead: 20 tiles, 3 squads in it | 8cb92df3 | 588527c8",
    "Trench ahead: 21 tiles, 3 squads in it | be92b892 | 7a0de73d",
    "Trench ahead: 16 tiles, 3 squads in it | afeab838 | e23ff978",
    "Trench ahead: 23 tiles, 3 squads in it | 1fc580a0 | faa43675",
  ],
  'jeep guns': [
    "Command jeep behind 3 units, commanding 3 | 31444e02 | b8d74fb8",
    "Command jeep behind 3 units, commanding 3 | 31444e02 | c57ac161",
    "Command jeep behind 3 units, commanding 3 | cd7ed66a | 73f6ac56",
    "Command jeep behind 3 units, commanding 3 | 2ab5f7e5 | dcc188c7",
    "Command jeep behind 3 units, commanding 3 | e34eaad9 | 58d5bf50",
    "Command jeep behind 3 units, commanding 3 | ec103cf6 | 7590f09d",
  ],
  'jeep regiment': [
    "Command jeep behind 16 units, commanding 16 | 615351d4 | dcee8bac",
    "Command jeep behind 16 units, commanding 16 | 2f1f48d6 | 7bfb9666",
    "Command jeep behind 16 units, commanding 16 | 2f1f48d6 | 9d5262a3",
    "Command jeep behind 16 units, commanding 16 | 004211a0 | c90faf22",
    "Command jeep behind 16 units, commanding 16 | 4e3aa3a5 | 7dfc3580",
    "Command jeep behind 16 units, commanding 16 | 2f1f48d6 | 1b656a9e",
  ],
  'jeep alone': [
    "Command jeep alone | 32c1b29d | bddde254",
    "Command jeep alone | 32c1b29d | ef41d59f",
    "Command jeep alone | b84fd9e1 | b2d387e7",
    "Command jeep alone | 9f6604d3 | 5e15bae1",
    "Command jeep alone | d8a94862 | a73c9093",
    "Command jeep alone | f5db121f | 03af4529",
  ],
  'mobile post': [
    "Mobile command post, parked ahead (not an objective) | 78164807 | ecfcd1c6",
    "Mobile command post, parked ahead (not an objective) | c813033b | 094de24f",
    "Mobile command post, parked ahead (not an objective) | 4dedb1f8 | 3834bfb1",
    "Mobile command post, parked ahead (not an objective) | 264afb8e | 5834ba20",
    "Mobile command post, parked ahead (not an objective) | 6834ef6a | 62d17f0b",
    "Mobile command post, parked ahead (not an objective) | 6278ee37 | 7a825663",
  ],
  wreck: [
    "Burning wreck ahead (7 s) | fe6dc829 | b46381f9",
    "Burning wreck ahead (7 s) | fe6dc829 | 38297435",
    "Burning wreck ahead (7 s) | 760ae474 | b938a96b",
    "Burning wreck ahead (7 s) | 9aee54da | 8918b931",
    "Burning wreck ahead (7 s) | 6b8af045 | 1da5c807",
    "Burning wreck ahead (7 s) | c1dbbee8 | 3af0d3e9",
  ],
};

describe('on a battle with no river', () => {
  it('every lever puts what it puts where it did, and the battle goes on as it did', LONG, () => {
    for (const [name, lever] of Object.entries(LEVERS)) expect(SETUPS.map((s) => play(s, lever)), name).toEqual(RECORD[name]);
  });
});

const TS = TERRAIN_GEN.tileSize;

/**
 * What each lever puts that is its own to place, by unit (the rest is placed by the sim's own rules: a team
 * on the hull, an APC's riders on its deck, a regiment's line, fanning out across the field as a post's does).
 * The regiment's riflemen are checked where they stand as they come, packed where the lever put them.
 */
const OWN: Record<keyof typeof LEVERS, readonly EnemyId[]> = {
  'sappers climb': [],
  'sappers aboard': [],
  'sappers set': [],
  'sappers laid': ['sappers'],
  'jump troops': ['jumpTroops'],
  'radar alone': ['mobileRadar'],
  'radar battery': ['mobileRadar', 'artillery'],
  'radar launcher': ['mobileRadar', 'missileLauncher'],
  scrambler: ['scrambler'],
  'laser near': ['laserTower'],
  'laser far': ['laserTower'],
  'apc run': ['apc'],
  'apc drop': ['apc'],
  'regiment near': ['infantryRegiment'],
  'regiment post': ['infantryRegiment'],
  trench: ['infantry'],
  'jeep guns': ['gunEmplacement', 'lightTank', 'infantry', 'commandJeep'],
  'jeep regiment': ['infantryRegiment', 'commandJeep'],
  'jeep alone': ['commandJeep'],
  'mobile post': ['mobilePost'],
  wreck: ['lightTank'],
};

function river(seed: number, biome: BiomeId): World {
  const w = createWorld({ ...OPTS, seed, recipe: { biome, approach: null }, river: 'on' });
  w.encounter.off = true;
  w.behemoth.invulnerable = true;
  w.dev.frozen = true;
  return w;
}

/** The hull kept on the lane: over the bridges, never into the river. */
function drive(w: World): void {
  const b = w.behemoth;
  const lane = w.terrain.laneY(b.x + 3 * TS);
  stepWorld(w, { ...IDLE_COMMAND, throttle: 1, steer: Math.abs(lane - b.y) < 3 ? 0 : lane > b.y ? 1 : -1, aimX: b.x + 200, aimY: b.y });
  w.events.length = 0;
}

/** The hull steered off its lane into the river's water, for up to 8 s. */
function wade(w: World): void {
  const t = w.terrain;
  const side = t.waterwaySideAt(w.behemoth.x);
  for (let i = 0; i < 60 * 8 && bankAt(t, w.behemoth.x, w.behemoth.y) !== 'water'; i++) {
    stepWorld(w, { ...IDLE_COMMAND, steer: side, aimX: w.behemoth.x + 200, aimY: w.behemoth.y });
    w.events.length = 0;
  }
}

/** Each lever pulled once at the hull, with every unit cleared after it: what it said, and each unit of its own it put down, where. */
function pullAll(w: World): { name: string; line: string; put: Enemy[] }[] {
  return Object.entries(LEVERS).map(([name, lever]) => {
    const from = w.enemies.length;
    const line = lever(w);
    // (The wreck's tank is destroyed where it is put; a jeep with nowhere to go is taken off again.)
    const put = w.enemies.slice(from).filter((e) => (e.alive || name === 'wreck') && OWN[name]!.includes(e.def.id));
    const snapshot = put.map((e) => ({ ...e }));
    w.enemies.forEach((e) => (e.alive = false));
    return { name, line, put: snapshot };
  });
}

describe('on a river battle', () => {
  it("every lever puts what it puts by the hull on dry ground on the land side, short of, astride, and past each crossover, the hull on its lane and out in the river", { timeout: 300_000 }, () => {
    const placed = new Map<string, number>();
    for (const biome of BIOME_IDS) {
      for (const seed of [1, 2]) {
        const plan = river(seed, biome).terrain.waterway()!;
        for (const [to, wading] of [60, plan.crossovers[0]!.col - 4, plan.crossovers[0]!.col, plan.crossovers[0]!.col + 14, plan.crossovers[1]!.col, 260].flatMap((c) => [[c, false], [c, true]] as const)) {
          const w = river(seed, biome);
          while (w.behemoth.x < to * TS) drive(w);
          if (wading) wade(w);
          for (const { name, line, put } of pullAll(w)) {
            const where = `${name} ${biome} ${seed} at col ${to}${wading ? ', wading' : ''}: ${line}`;
            for (const e of put) expect(ashore(w.terrain, e.def, e.x, e.y), `${where}: ${e.def.id} at ${e.x.toFixed(0)},${e.y.toFixed(0)}`).toBe(true);
            if (put.length > 0) placed.set(name, (placed.get(name) ?? 0) + 1);
          }
        }
      }
    }
    // Each lever put its units down most of the time.
    for (const name of Object.keys(LEVERS)) if (OWN[name]!.length > 0) expect(placed.get(name) ?? 0, name).toBeGreaterThan(BIOME_IDS.length * 2 * 6);
  });

  it('with no dry ground on the land side in reach, every lever puts nothing and says so', LONG, () => {
    for (const biome of BIOME_IDS) {
      const w = river(3, biome);
      while (w.behemoth.x < 60 * TS) drive(w);
      // The land side flooded, from behind the view to well past where the farthest lever looks.
      const t = w.terrain;
      const [c0, c1] = [Math.floor(w.frame.left / TS) - 4, Math.floor((frameRight(w.frame) + 1200) / TS)];
      t.ensure(c0 * TS, c1 * TS);
      for (let c = c0; c <= c1; c++) {
        for (let r = 0; r < t.rows; r++) {
          const tile = t.tile(c, r)!;
          if (ashore(t, ENEMIES.infantry, (c + 0.5) * TS, (r + 0.5) * TS) || ashore(t, ENEMIES.lightTank, (c + 0.5) * TS, (r + 0.5) * TS)) Object.assign(tile, { mat: 'water', state: 'intact', hp: 0 });
        }
      }
      for (const { name, line, put } of pullAll(w)) {
        if (OWN[name]!.length === 0) continue;
        expect(put, `${name} ${biome}: ${line}`).toEqual([]);
        expect(line, `${name} ${biome}`).toMatch(/^No |empty$/);
      }
    }
  });
});

describe('the status line', () => {
  it("names a mobile command post running as running, and one got away as escaped; a fixed post's state as it is", () => {
    const MOBILE: ObjectiveSpec = { mode: 'breach', strength: 'objective', command: true, mobile: true };
    const w = createWorld({ ...OPTS, seed: 1, objective: MOBILE });
    w.encounter.off = true;
    expect(postStatus(w)).toBe('waiting');
    expect(devMobilePost(w, 'here')).toBe("Mobile command post: the battle's own, parked ahead");
    expect(postStatus(w)).toBe('standing');
    devMobilePost(w, 'run');
    // What the line read before: the post's own state stays standing while it runs.
    expect(w.objective.command).toMatchObject({ state: 'standing', mobile: { state: 'running' } });
    expect(postStatus(w)).toBe('running');
    const post = w.enemies.find((e) => e.def.id === 'mobilePost')!;
    post.x = w.exitX + 10;
    objectiveLost(w, post);
    expect(postStatus(w)).toBe('escaped');

    const shot = createWorld({ ...OPTS, seed: 1, objective: MOBILE });
    devMobilePost(shot, 'here');
    devMobilePost(shot, 'run');
    destroyEnemy(shot, shot.enemies.find((e) => e.def.id === 'mobilePost')!, 'shot');
    expect(postStatus(shot)).toBe('destroyed');
    expect(postStatus(createWorld({ ...OPTS, seed: 1 }))).toBe('none');
  });
});
