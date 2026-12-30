import { describe, expect, it, vi } from 'vitest';
import type { DoctrineId } from '../../src/content/doctrines';
import { ENEMIES, type EnemyId } from '../../src/content/enemies';
import { enemyAt, enemyGenOdds, enemyGenOf, enemyName, enemyWeaponAt } from '../../src/content/enemyGens';
import { ENEMY_GENS, GUARD, PURSUIT } from '../../src/content/tuning';
import type { Gen } from '../../src/content/upgrades';
import { scaleDamage } from '../../src/content/weaponGens';
import { WEAPONS } from '../../src/content/weapons';
import { paramValue } from '../../src/params';
import { apcPrice, fieldApc } from '../../src/sim/apc';
import { battleWorldOptions } from '../../src/sim/battleSetup';
import { IDLE_COMMAND } from '../../src/sim/behemoth';
import { devBreakWall, devChaser, devMobilePost, devMonolith, devSpawn, setInvulnerable } from '../../src/sim/dev';
import { battleForces, planDefenders, type DefenderPost, type Forces } from '../../src/sim/encounter';
import { endlessWorldOptions, stepSupplyLine } from '../../src/sim/endless';
import { destroyEnemy, spawnEnemy, toGen } from '../../src/sim/enemies';
import type { Enemy, Projectile } from '../../src/sim/entities';
import { stepObjective } from '../../src/sim/objective';
import { newRun, type RunState } from '../../src/sim/run';
import { enemyGens, liveThreat, rollGen } from '../../src/sim/spawner';
import { stepEnemyPointDefense } from '../../src/sim/weapons';
import { createWorld, stepWorld, type World, type WorldOptions } from '../../src/sim/world';
import { hush } from './hush';

/**
 * Enemy generations (SPEC §8.2a): a unit at a generation (`enemyAt`, `enemyWeaponAt`), the roll as a
 * unit is bought (`rollGen`) by the sector's odds, the price out of the budget, sector 1 drawing nothing,
 * one purchase one generation, the units that have none, the endless run's lines, and the levers.
 */

const OPTS = { seed: 1, frameWidth: 324, fieldRows: 21 };
const GENS: Gen[] = [1, 2, 3];

/** A world whose hull nothing breaks, and whose guns hold fire. */
function quiet(opts: WorldOptions): World {
  const w = createWorld(opts);
  setInvulnerable(w, true);
  hush(w);
  return w;
}

function step(w: World, n: number): void {
  for (let i = 0; i < n; i++) {
    stepWorld(w, { ...IDLE_COMMAND, aimX: w.behemoth.x + 200, aimY: w.behemoth.y });
    w.events.length = 0;
  }
}

/** A five-sector run at a battle node of sector `sector` (1 and up), past its opening. */
function atSector(seed: number, sector: number): RunState {
  const run = newRun(seed, 'class2', undefined, undefined, undefined, undefined, undefined, 'hard', 5);
  const s = run.map.sectors[sector - 1]!;
  const node = s.nodes.find((n) => n.kind === 'battle' && n.layer > 0)!;
  return { ...run, battle: 3, at: { sector: sector - 1, node: node.id } };
}

/** What a step of a world is, folded small: its streams, its units (kind, generation, hit points, place), and its posts. */
function print(w: World): string {
  const units = w.enemies.map((e) => `${e.id}:${e.def.id}:${e.def.gen ?? ''}:${e.hp.toFixed(3)}:${e.x.toFixed(3)}:${e.y.toFixed(3)}`).join(',');
  const posts = w.encounter.posts.map((p) => `${p.x.toFixed(3)}:${p.units.join('+')}:${'gens' in p}`).join(',');
  return [w.rng.state, w.rareRng.state, w.regimentRng.state, w.fireRng.state, 'gens' in w, w.encounter.alert.queue.toFixed(6), w.behemoth.x.toFixed(4), units, posts].join('|');
}

/** Every purchase of a post, as (unit, generation): its units, and what it bought beside them. */
function bought(p: DefenderPost): [EnemyId, Gen][] {
  const g = p.gens;
  return [
    ...p.units.map((id, i): [EnemyId, Gen] => [id, g?.units[i] ?? 1]),
    ...(p.laser ? [['laserTower', g?.laser ?? 1] as [EnemyId, Gen]] : []),
    ...(p.jeep ? [['commandJeep', g?.jeep ?? 1] as [EnemyId, Gen]] : []),
    ...Array.from({ length: p.guards ?? 0 }, (_, i): [EnemyId, Gen] => [GUARD.unit, g?.guards?.[i] ?? 1]),
    ...(p.radar ? [['mobileRadar', g?.radar ?? 1] as [EnemyId, Gen]] : []),
    ...(p.apc ? [['apc', p.apc.gen ?? 1] as [EnemyId, Gen]] : []),
  ];
}

const forces = (doctrine: DoctrineId, threat = 12): Forces => battleForces(threat, doctrine, 'temperate', null);

describe('a unit at a generation (enemyAt, enemyWeaponAt)', () => {
  it('the figures: hit points and damage a tenth over those before Dec 28, 2026; threat and salvage follow the hit points', () => {
    // Before: hit points, threat, and salvage [1, 1.3, 1.6], damage [1, 1.15, 1.3].
    expect(ENEMY_GENS.hp).toEqual([1, 1.43, 1.76]);
    expect(ENEMY_GENS.damage).toEqual([1, 1.265, 1.43]);
    expect(ENEMY_GENS.threat).toEqual(ENEMY_GENS.hp);
    expect(ENEMY_GENS.salvage).toEqual(ENEMY_GENS.hp);
    // A light tank, a missile launcher, and a spider walker (39 / 48, 23 / 29, 72 / 88 before); salvage 5 / 7 / 8 and threat 1.5 / 2 / 2.5 before.
    expect([1, 2, 3].map((g) => enemyAt('lightTank', g as Gen).hp)).toEqual([30, 43, 53]);
    expect([1, 2, 3].map((g) => enemyAt('missileLauncher', g as Gen).hp)).toEqual([18, 26, 32]);
    expect([1, 2, 3].map((g) => enemyAt('spiderWalker', g as Gen).hp)).toEqual([55, 79, 97]);
    expect([1, 2, 3].map((g) => enemyAt('lightTank', g as Gen).salvage)).toEqual([5, 7, 9]);
    expect([1, 2, 3].map((g) => enemyAt('missileLauncher', g as Gen).threat)).toEqual([1.5, 2.25, 2.75]);
  });

  it('is the table’s own object at Gen 1; above it hit points, threat, and salvage stepped and nothing else, the same object each time', () => {
    for (const id of Object.keys(ENEMIES) as EnemyId[]) {
      const base = ENEMIES[id];
      expect(enemyAt(id)).toBe(base);
      expect(enemyAt(id, 1)).toBe(base);
      expect(enemyGenOf(base)).toBe(1);
      for (const gen of [2, 3] as const) {
        const d = enemyAt(id, gen);
        expect(d).not.toBe(base);
        expect(enemyAt(id, gen), id).toBe(d);
        expect(enemyGenOf(d)).toBe(gen);
        expect(d.hp, id).toBe(Math.max(1, Math.round(base.hp * ENEMY_GENS.hp[gen - 1]!)));
        expect(d.salvage, id).toBe(Math.round(base.salvage * ENEMY_GENS.salvage[gen - 1]!));
        // Up to the quarter: never under the product, and less than a quarter over it.
        const exact = base.threat * ENEMY_GENS.threat[gen - 1]!;
        expect(d.threat * 4, id).toBe(Math.round(d.threat * 4));
        expect(d.threat, id).toBeGreaterThanOrEqual(exact - 1e-9);
        expect(d.threat - exact, id).toBeLessThan(0.25);
        // Everything else is the row's own: speed, reach, facings, behaviour, and every kind's block, by reference.
        for (const k of Object.keys(base) as (keyof typeof base)[]) if (!['hp', 'threat', 'salvage'].includes(k)) expect(d[k], `${id}.${k}`).toBe(base[k]);
      }
    }
  });

  it('rounds threat up to the roster’s quarter, so a higher generation always costs more than the one below', () => {
    // Since Dec 28, 2026 (1.75; 2.75 and 3.25; 1.75 before).
    expect([1, 2, 3].map((g) => enemyAt('lightTank', g as Gen).threat)).toEqual([1, 1.5, 2]);
    expect([1, 2, 3].map((g) => enemyAt('heavyTank', g as Gen).threat)).toEqual([2, 3, 3.75]);
    // 1.25 × 1.43 is 1.79: up to 2 (1.25 × 1.3 went up to 1.75); 2.5 × 1.76 is 4.4: up to 4.5.
    expect(enemyAt('skiTroops', 2).threat).toBe(2);
    expect(enemyAt('spiderWalker', 3).threat).toBe(4.5);
    // A tenth stronger since Dec 28, 2026 (117 and 144 before).
    expect([1, 2, 3].map((g) => enemyAt('heavyTank', g as Gen).hp)).toEqual([90, 129, 158]);
    expect([1, 2, 3].map((g) => enemyAt('heavyTank', g as Gen).salvage)).toEqual([12, 17, 21]);
    for (const id of Object.keys(ENEMIES) as EnemyId[]) {
      if (ENEMIES[id].threat === 0) continue;
      expect(enemyAt(id, 2).threat, id).toBeGreaterThan(enemyAt(id, 1).threat);
      expect(enemyAt(id, 3).threat, id).toBeGreaterThan(enemyAt(id, 2).threat);
    }
  });

  it('steps a weapon’s damage by 1.265 and 1.43 through scaleDamage, cached; at Gen 1 the weapon itself', () => {
    for (const id of ['heavyTankGun', 'siegeCannon', 'scorcherFlamer', 'towerLaser', 'rifle'] as const) {
      const w = WEAPONS[id];
      expect(enemyWeaponAt(w, 1)).toBe(w);
      expect(enemyWeaponAt(w, 2)).toEqual(scaleDamage(w, 1.265));
      expect(enemyWeaponAt(w, 3)).toEqual(scaleDamage(w, 1.43));
      expect(enemyWeaponAt(w, 2)).toBe(enemyWeaponAt(w, 2));
    }
    const p = (gen: Gen) => enemyWeaponAt(WEAPONS.heavyTankGun, gen).projectile as { damage: number };
    expect(p(2).damage).toBeCloseTo((WEAPONS.heavyTankGun.projectile as { damage: number }).damage * 1.265, 1);
    // The heavy tank's gun, 12: 15.2 and 17.2 (13.8 and 15.6 before Dec 28, 2026).
    expect([p(2).damage, p(3).damage]).toEqual([15.2, 17.2]);
  });
});

describe('a unit made at a generation', () => {
  it('has the stepped definition, hit points, gun, and every turret’s gun; killed, it pays the stepped salvage; it counts its stepped threat', () => {
    const w = quiet({ ...OPTS, threat: 0 });
    w.encounter.off = true;
    const b = w.behemoth;
    const e = spawnEnemy(w, 'siegeTank', b.x + 200, b.y, 2);
    const def = enemyAt('siegeTank', 2);
    expect(e.def).toBe(def);
    expect(e.hp).toBe(Math.round(360 * 1.43));
    expect(e.weapon).toBe(enemyWeaponAt(WEAPONS.siegeCannon, 2));
    expect(e.guns.length).toBeGreaterThan(0);
    for (const g of e.guns) expect(g.weapon).toBe(enemyWeaponAt(WEAPONS[g.def.weapon], 2));
    expect(liveThreat(w)).toBe(def.threat);
    const salvage = w.stats.salvage;
    destroyEnemy(w, e, 'shot');
    expect(w.stats.salvage - salvage).toBe(Math.round(45 * 1.43));
  });

  it('one purchase, one generation: a regiment’s riflemen, a jump pair, and an APC’s riders and teams are all of the purchase’s', () => {
    const w = quiet({ ...OPTS, threat: 0 });
    w.encounter.off = true;
    const b = w.behemoth;
    const from = w.enemies.length;
    spawnEnemy(w, 'infantryRegiment', b.x + 150, b.y, 3);
    const men = w.enemies.slice(from);
    expect(men.length).toBe(ENEMIES.infantryRegiment.regiment!.size);
    for (const m of men) expect(m.def).toBe(enemyAt('infantryRegiment', 3));
    // His share of the regiment's price, at its generation.
    expect(liveThreat(w)).toBeCloseTo(enemyAt('infantryRegiment', 3).threat, 9);
    const pair = w.enemies.length;
    spawnEnemy(w, 'jumpTroops', b.x + 150, b.y + 40, 2);
    expect(w.enemies.slice(pair).map((e) => e.def.gen)).toEqual([2, 2]);

    const v = quiet({ ...OPTS, threat: 0 });
    v.encounter.off = true;
    const load = { inside: ['infantry', 'sappers'] as EnemyId[], riders: 'infantry' as EnemyId, gen: 2 as Gen };
    const at = v.enemies.length;
    const apc = fieldApc(v, load, v.behemoth.x + 150, v.behemoth.y - 60);
    expect(apc.def.gen).toBe(2);
    const riders = v.enemies.slice(at).filter((e) => e !== apc);
    expect(riders.length).toBeGreaterThan(0);
    for (const r of riders) expect(r.def.gen).toBe(2);
    // Its price and what it holds are at its generation.
    expect(apcPrice(load)).toBe(enemyAt('apc', 2).threat + 2 * enemyAt('infantry', 2).threat + enemyAt('sappers', 2).threat);
    expect(liveThreat(v)).toBe(apcPrice(load));
    // Wrecked, its teams come out at its generation.
    for (const r of riders) destroyEnemy(v, r, 'shot');
    const before = new Set(v.enemies.map((e) => e.id));
    destroyEnemy(v, apc, 'shot');
    step(v, 1);
    const teams = v.enemies.filter((e) => !before.has(e.id));
    expect(teams.map((e) => e.def.id).sort()).toEqual(['infantry', 'sappers']);
    for (const t of teams) expect(t.def.gen).toBe(2);
  });
});

describe('a post’s purchases', () => {
  it('are fielded at the generations it bought them at: its units, its laser tower, gun truck guard, radar, command jeep, and its APC with its load', () => {
    const w = quiet({ ...OPTS, threat: 0, mix: { artillery: 1, infantry: 1, mobileRadar: 1, commandJeep: 1, apc: 1 } });
    w.encounter.alert.cut = true;
    const b = w.behemoth;
    w.encounter.posts = [
      {
        x: b.x + 400,
        units: ['artillery', 'infantry'],
        guards: 1,
        radar: true,
        laser: true,
        jeep: true,
        apc: { inside: ['infantry'], riders: null, gen: 3 },
        gens: { units: [3, 2], guards: [2], radar: 3, laser: 2, jeep: 3 },
      },
    ];
    for (let i = 0; i < 20 * 60 && w.encounter.posts.length > 0; i++) step(w, 1);
    expect(w.encounter.posts).toHaveLength(0);
    const of = (id: EnemyId) => w.enemies.filter((e) => e.def.id === id).map((e) => e.def.gen ?? 1);
    expect(of('artillery')).toEqual([3]);
    expect(of('infantry')).toEqual([2]);
    expect(of(GUARD.unit)).toEqual([2]);
    expect(of('mobileRadar')).toEqual([3]);
    expect(of('laserTower')).toEqual([2]);
    expect(of('commandJeep')).toEqual([3]);
    expect(of('apc')).toEqual([3]);
  });
});

describe('the roll (rollGen) and the odds', () => {
  it('comes in the sector’s odds; never above Gen 1 in sector 1, never Gen 3 in sector 2', () => {
    expect(enemyGens(1, 1)).toBeUndefined();
    expect(enemyGens(1)).toBeUndefined();
    expect(rollGen(undefined, 'lightTank', Infinity)).toBe(1);
    const n = 6000;
    for (const sector of [2, 3, 4, 5, 9]) {
      const gens = enemyGens(sector, sector)!;
      const count = [0, 0, 0];
      for (let i = 0; i < n; i++) count[rollGen(gens, 'lightTank', Infinity) - 1]! += 1;
      const weights = GENS.map((g) => enemyGenOdds(sector, g));
      const total = weights.reduce((s, x) => s + x, 0);
      for (const g of GENS) expect(count[g - 1]! / n, `sector ${sector}, Gen ${g}`).toBeCloseTo(weights[g - 1]! / total, 1);
      if (sector === 2) expect(count[2]).toBe(0);
    }
    // Sector 5's row holds for every sector after it.
    for (const g of GENS) expect(enemyGenOdds(12, g)).toBe(enemyGenOdds(5, g));
    expect(GENS.map((g) => enemyGenOdds(1, g))).toEqual([1, 0, 0]);
  });

  it('steps down to the highest generation the room can pay, Gen 1 at worst', () => {
    const forced = (force: Gen) => ({ sector: 1, force });
    expect(rollGen(forced(3), 'lightTank', 2)).toBe(3);
    expect(rollGen(forced(3), 'lightTank', 1.75)).toBe(2);
    expect(rollGen(forced(3), 'lightTank', 1.6)).toBe(2);
    expect(rollGen(forced(3), 'lightTank', 1.4)).toBe(1);
    expect(rollGen(forced(3), 'lightTank', 0.5)).toBe(1);
    expect(rollGen(forced(2), 'lightTank', 99)).toBe(2);
    // A price of its own (an APC and its load) steps down the same way.
    const load = { inside: ['infantry'] as EnemyId[], riders: null };
    expect(rollGen(forced(3), (g) => apcPrice({ ...load, gen: g }), apcPrice({ ...load, gen: 2 }))).toBe(2);
  });

  it('a post’s units come in the sector’s generations, rolled after each is drawn by its Gen 1 price', () => {
    const count = (sector: number) => {
      const c = [0, 0, 0];
      for (let seed = 1; seed <= 40; seed++) {
        const f = { ...forces('combined'), ...(enemyGens(seed, sector) ? { gens: enemyGens(seed, sector) } : {}) };
        for (const p of planDefenders(seed, f, 0, 4000)) for (const [, g] of bought(p)) c[g - 1]! += 1;
      }
      return c;
    };
    expect(count(1)).toEqual([expect.any(Number), 0, 0]);
    expect(count(2)[2]).toBe(0);
    expect(count(2)[1]).toBeGreaterThan(0);
    const five = count(5);
    expect(five[1]).toBeGreaterThan(five[0]! * 0.5);
    expect(five[2]).toBeGreaterThan(0);
  });
});

describe('the budget', () => {
  it('a post pays each purchase’s stepped price, and of the same share fields fewer units at sector 5 than at sector 1', () => {
    let one = 0;
    let five = 0;
    for (let seed = 1; seed <= 30; seed++) {
      const f = forces('combined');
      one += planDefenders(seed, f, 0, 4000).reduce((s, p) => s + p.units.length, 0);
      const fived = planDefenders(seed, { ...f, gens: enemyGens(seed, 5) }, 0, 4000);
      five += fived.reduce((s, p) => s + p.units.length, 0);
    }
    expect(five).toBeLessThan(one * 0.92);
  });

  it('an alert wave’s unit costs its queue its stepped threat, and steps down where the queue can’t pay', () => {
    const wave = (queue: number, enemyGen?: Gen) => {
      const w = quiet({ ...OPTS, threat: 20, mix: { lightTank: 1 }, ...(enemyGen ? { enemyGen } : {}) });
      w.encounter.posts = [];
      const a = w.encounter.alert;
      a.next = 999;
      a.queue = queue;
      a.trickle = 0;
      const from = w.enemies.length;
      for (let i = 0; i < 60 && w.enemies.length === from; i++) step(w, 1);
      return { unit: w.enemies[from]!, left: a.queue };
    };
    const three = wave(5, 3);
    expect(three.unit.def.gen).toBe(3);
    expect(three.left).toBe(5 - 2);
    const down = wave(1.6, 3);
    expect(down.unit.def.gen).toBe(2);
    expect(down.left).toBeCloseTo(0.1, 9);
    const plain = wave(5);
    expect(plain.unit.def).toBe(ENEMIES.lightTank);
    expect(plain.left).toBe(4);
  });
});

describe('sector 1 draws nothing', () => {
  /** The same battle made three ways that must agree: with no sector, at sector 1, and forced to Gen 1. */
  const same = (make: (over: { sector?: number; enemyGen?: Gen }) => WorldOptions, seconds: number) => {
    const worlds = [make({}), make({ sector: 1 }), make({ enemyGen: 1 })].map(quiet);
    for (const w of worlds) {
      expect('gens' in w).toBe(false);
      for (const p of w.encounter.posts) expect('gens' in p).toBe(false);
    }
    for (let s = 0; s < seconds * 60; s++) {
      for (const w of worlds) step(w, 1);
      const [a, ...rest] = worlds.map(print);
      for (const r of rest) expect(r, `step ${s}`).toBe(a);
    }
    for (const w of worlds) for (const e of w.enemies) expect(e.def, e.def.id).toBe(ENEMIES[e.def.id]);
    return worlds[0]!;
  };

  it('a run’s battle at sector 1, the waves, and the last stand: no field, no stream, the same units with the same figures', { timeout: 60_000 }, () => {
    const w = same((over) => battleWorldOptions({ ...newRun(5), battle: 3 }, 324, 21, { threat: 14, alertPace: 4, ...over }), 40);
    expect(w.enemies.length).toBeGreaterThan(10);
    // The last stand's waves too.
    const ls = [{}, { sector: 1 }].map((over) => {
      const v = quiet(battleWorldOptions({ ...newRun(6), battle: 3 }, 324, 21, { threat: 10, ...over }));
      v.behemoth.treads.hp = 0;
      v.behemoth.immobilized = true;
      return v;
    });
    for (let s = 0; s < 30 * 60; s++) {
      for (const v of ls) step(v, 1);
      expect(print(ls[1]!), `step ${s}`).toBe(print(ls[0]!));
    }
    expect(ls[0]!.lastStand?.wave).toBeGreaterThan(0);
  });

  it('the endless run before its first supply line', { timeout: 60_000 }, () => {
    const w = same((over) => endlessWorldOptions(3, 'class2', 324, 21, { startLine: 0, ...(over.enemyGen ? { enemyGen: over.enemyGen } : {}) }), 30);
    expect(w.endless!.line).toBe(0);
  });
});

describe('what has no generation, at sector 5', () => {
  it('the convoy and its escorts, a train and its cars, the Monolith’s release, the brake’s tank, and a placed command post stay Gen 1', { timeout: 60_000 }, () => {
    const all: Enemy[] = [];
    const chase = quiet({ ...OPTS, sector: 5, objective: { mode: 'chase', strength: 'normal' } });
    step(chase, 20 * 60);
    const escorts = chase.enemies.filter((e) => e.role || e.objective);
    expect(escorts.length).toBeGreaterThan(0);
    all.push(...escorts);
    const train = quiet({ ...OPTS, sector: 5, objective: { mode: 'intercept', strength: 'normal' } });
    step(train, 20 * 60);
    const cars = train.enemies.filter((e) => e.train);
    expect(cars.length).toBeGreaterThan(0);
    all.push(...cars);
    const pursuit = quiet({ ...OPTS, sector: 5, objective: { mode: 'pursuit', strength: 'normal', monolith: { battery: 0, rocket: 0, bays: 1000, lead: 60 } } });
    expect(devMonolith(pursuit, 'bays')).toBe(true);
    step(pursuit, Math.ceil((PURSUIT.bays.warn + 0.3) * 60));
    const released = pursuit.enemies.filter((e) => e.bay !== undefined);
    expect(released.length).toBeGreaterThan(0);
    all.push(...released);
    const brake = quiet({ ...OPTS, sector: 5 });
    brake.encounter.off = true;
    devChaser(brake, 'siegeTank');
    step(brake, 8 * 60);
    const chaser = brake.enemies.filter((e) => e.chaser);
    expect(chaser.length).toBe(1);
    all.push(...chaser);
    const post = quiet({ ...OPTS, sector: 5 });
    post.encounter.off = true;
    devMobilePost(post, 'here');
    const posts = post.enemies.filter((e) => e.def.id === 'mobilePost' || e.def.id === 'commandPost');
    expect(posts.length).toBe(1);
    all.push(...posts);
    for (const e of all) expect(e.def.gen, e.def.id).toBeUndefined();
    // And the battle around them did roll: sector 5's waves and posts are bought at its odds.
    expect('gens' in chase).toBe(true);
  });
});

describe('the endless run counts its supply lines as sectors', () => {
  it('past supply line n, units are rolled by sector n + 1’s odds; the stretch laid then too', { timeout: 30_000 }, () => {
    const w = quiet(endlessWorldOptions(4, 'class2', 324, 21, { startLine: 0 }));
    expect('gens' in w).toBe(false);
    const cross = () => {
      w.behemoth.x = w.endless!.nextX + 1;
      stepSupplyLine(w);
    };
    cross();
    expect(w.endless!.line).toBe(1);
    expect(w.gens?.sector).toBe(2);
    cross();
    expect(w.gens?.sector).toBe(3);
    expect(quiet(endlessWorldOptions(4, 'class2', 324, 21, { startLine: 3 })).gens?.sector).toBe(4);
    // A stretch's posts are bought at the odds of the lines crossed as it is laid: from line 1, never Gen 3; from line 4, some.
    const gens = (startLine: number) => {
      const c = [0, 0, 0];
      for (let seed = 1; seed <= 20; seed++) for (const p of quiet(endlessWorldOptions(seed, 'class2', 324, 21, { startLine })).encounter.posts) for (const [, g] of bought(p)) c[g - 1]! += 1;
      return c;
    };
    expect(gens(0)).toEqual([expect.any(Number), 0, 0]);
    const two = gens(1);
    expect(two[1]).toBeGreaterThan(0);
    expect(two[2]).toBe(0);
    expect(gens(4)[2]).toBeGreaterThan(0);
  });
});

describe('by hand', () => {
  it('the force row reads 1, 2, or 3; absent or anything else is the sector’s odds', () => {
    const q = (s: string) => new URLSearchParams(s);
    for (const [s, v] of [['', undefined], ['enemygen', undefined], ['enemygen=1', 1], ['enemygen=2', 2], ['enemygen=3', 3], ['enemygen=4', undefined], ['enemygen=x', undefined], ['enemygen=2.5', undefined]] as const) expect(paramValue('enemygen', q(s)), s).toBe(v);
  });

  it('forced, every purchase is at that generation where it can pay it; forced to 1, nothing is drawn', () => {
    const c = [0, 0, 0];
    for (let seed = 1; seed <= 10; seed++) {
      const w = createWorld(battleWorldOptions({ ...newRun(seed), battle: 3 }, 324, 21, { threat: 14, enemyGen: 2 }));
      expect(w.gens).toEqual({ sector: 1, force: 2 });
      for (const p of w.encounter.posts) for (const [, g] of bought(p)) c[g - 1]! += 1;
    }
    // Gen 1 only where the share left couldn't pay Gen 2 (a post's last purchase, mostly); never Gen 3.
    expect(c[2]).toBe(0);
    expect(c[1]).toBeGreaterThan(c[0]! * 2);
    const off = createWorld(battleWorldOptions(atSector(3, 5), 324, 21, { enemyGen: 1 }));
    expect('gens' in off).toBe(false);
    for (const p of off.encounter.posts) expect('gens' in p).toBe(false);
  });

  it('the sector row sets a practice battle’s odds; without it a practice battle is sector 1 and a run’s battle its node’s sector', () => {
    expect(battleWorldOptions(newRun(1), 324, 21, { sector: 5 }).sector).toBe(5);
    expect(createWorld(battleWorldOptions(newRun(1), 324, 21, { sector: 5 })).gens?.sector).toBe(5);
    expect('sector' in battleWorldOptions(newRun(1), 324, 21)).toBe(false);
    expect(battleWorldOptions(atSector(2, 3), 324, 21).sector).toBe(3);
    expect('sector' in battleWorldOptions(atSector(2, 1), 324, 21)).toBe(false);
  });

  it('the spawn lever spawns at the generation asked, a regiment whole at it', () => {
    const w = quiet({ ...OPTS, threat: 0 });
    w.encounter.off = true;
    const tank = devSpawn(w, 'heavyTank', 'near', 3)!;
    expect(tank.def).toBe(enemyAt('heavyTank', 3));
    expect(tank.hp).toBe(158);
    expect(devSpawn(w, 'lightTank', 'near')!.def).toBe(ENEMIES.lightTank);
    const from = w.enemies.length;
    devSpawn(w, 'infantryRegiment', 'near', 2);
    const men = w.enemies.slice(from);
    expect(men.length).toBe(ENEMIES.infantryRegiment.regiment!.size);
    for (const m of men) expect(m.def.gen).toBe(2);
  });
});

describe('a unit named at its generation (enemyName)', () => {
  it('is its kind’s name at Gen 1, "Gen 2 heavy tank" and "Gen 3 heavy tank" above it, a word in capitals kept', () => {
    for (const id of Object.keys(ENEMIES) as EnemyId[]) {
      expect(enemyName(id)).toBe(ENEMIES[id].name);
      expect(enemyName(id, 1)).toBe(ENEMIES[id].name);
    }
    expect(enemyName('heavyTank', 2)).toBe('Gen 2 heavy tank');
    expect(enemyName('heavyTank', 3)).toBe('Gen 3 heavy tank');
    expect(enemyName('apc', 3)).toBe('Gen 3 APC');
    expect(enemyName('weaponsTeam', 2)).toBe('Gen 2 heavy weapons team');
  });

  it('the dev console names a stepped unit it destroys with its generation, a Gen 1 one as before', () => {
    const w = createWorld(battleWorldOptions(newRun(4, 'class2'), 324, 21, { recipe: { biome: 'temperate', approach: null }, mode: 'breach' }));
    w.encounter.off = true;
    const f = w.objective.fortress!;
    w.frame.left = f.x - w.frame.config.width;
    stepObjective(w, 1 / 60);
    const b = w.behemoth;
    const near = () => w.enemies.filter((e) => e.alive && e.def.spawn === 'objective' && Math.abs(e.x - f.x) < 40).sort((p, q) => Math.hypot(p.x - b.x, p.y - b.y) - Math.hypot(q.x - b.x, q.y - b.y))[0]!;
    const first = near();
    toGen(first, 2);
    expect(devBreakWall(w)).toMatch(new RegExp(`^Destroyed the Gen 2 ${ENEMIES[first.def.id].name.toLowerCase()} at `));
    const next = near();
    expect(devBreakWall(w)).toMatch(new RegExp(`^Destroyed the ${ENEMIES[next.def.id].name.toLowerCase()} at `));
  });
});

describe('a unit’s point defence at its generation', () => {
  it('reloads in 1/1.15 of its weapon’s reload at Gen 2 and 1/1.3 at Gen 3, at Gen 1 in its weapon’s; its odds the same', () => {
    // Its own figures, not the damage's: the damage went up a tenth on Dec 28, 2026 and the rate stayed.
    expect(ENEMY_GENS.pdRate).toEqual([1, 1.15, 1.3]);
    for (const id of ['hauler', 'spiderWalker', 'apc'] as EnemyId[]) {
      const weapon = WEAPONS[ENEMIES[id].pointDefense!];
      for (const gen of GENS) {
        const w = quiet({ ...OPTS, threat: 0 });
        w.encounter.off = true;
        w.enemies = [];
        const e = spawnEnemy(w, id, w.behemoth.x + 200, w.behemoth.y, gen);
        e.ai.pdReload = 0;
        w.projectiles.push({ ...({} as Projectile), id: 9000, owner: 'player', weapon: WEAPONS.heavyCannon, kind: 'shell', alive: true, x: e.x - 40, y: e.y, vx: 300, vy: 0, traveled: 0, fuse: 400 });
        stepEnemyPointDefense(w, 1 / 60);
        expect(w.events.some((ev) => ev.type === 'intercept'), `${id} Gen ${gen} fired`).toBe(true);
        expect(e.ai.pdReload, `${id} Gen ${gen}`).toBeCloseTo(weapon.reload / [1, 1.15, 1.3][gen - 1]!, 3);
      }
      expect(enemyWeaponAt(weapon, 1)).toBe(weapon);
      const three = enemyWeaponAt(weapon, 3);
      expect(three.projectile).toBe(weapon.projectile);
    }
  });
});

describe('a post buying beside its own (buyBeside)', () => {
  // The post's planning loaded afresh for this test alone, with a stand-in for the roll that breaks its promise (a
  // generation the room can pay) and a count of the reads of the units' table, which the give-up walk makes on every
  // pass: a walk that never ends fails the test instead of hanging it.
  it('gives up its units no further than its first, so it ends whatever the price and the room (the roll made to ignore the room)', { timeout: 30_000 }, async () => {
    let reads = 0;
    vi.resetModules();
    vi.doMock('../../src/sim/spawner', async (original) => ({ ...(await original<typeof import('../../src/sim/spawner')>()), rollGen: () => 3 }));
    vi.doMock('../../src/content/enemies', async (original) => {
      const m = await original<typeof import('../../src/content/enemies')>();
      const ENEMIES = new Proxy(m.ENEMIES, {
        get(t, k, r) {
          if (++reads > 1e7) throw new Error('a post’s purchase beside its own never stopped giving up units');
          return Reflect.get(t, k, r);
        },
      });
      return { ...m, ENEMIES };
    });
    try {
      const fresh = await import('../../src/sim/encounter');
      // A laser tower at Gen 3 costs 5.5, more than any share of this threat (6 × 0.45 to 0.7), and the roll gives Gen 3 anyway.
      const f = { ...fresh.battleForces(6, 'combined', 'temperate', null), mix: { lightTank: 1, laserTower: 1 } as Partial<Record<EnemyId, number>>, gens: { sector: 5, force: 3 as Gen } };
      const posts = fresh.planDefenders(1, f, 0, 4000);
      // The tower bought at Gen 3 all the same, every unit of its post given up for it, and the walk stopped there.
      expect(posts.find((p) => p.laser)).toMatchObject({ units: [], gens: { laser: 3 } });
    } finally {
      vi.doUnmock('../../src/sim/spawner');
      vi.doUnmock('../../src/content/enemies');
      vi.resetModules();
    }
  });
});
