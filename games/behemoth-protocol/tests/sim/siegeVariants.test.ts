import { describe, expect, it } from 'vitest';
import { DOCTRINES, DOCTRINE_IDS } from '../../src/content/doctrines';
import { ENEMIES, type EnemyId } from '../../src/content/enemies';
import { ENEMY, RAM } from '../../src/content/tuning';
import { WEAPONS, type InterceptSpec } from '../../src/content/weapons';
import { demoCommand } from '../../src/input/demoBot';
import { IDLE_COMMAND, ramRating } from '../../src/sim/behemoth';
import { battleForces } from '../../src/sim/encounter';
import { gunPivot, missileLock, spawnEnemy, telegraph } from '../../src/sim/enemies';
import type { Enemy } from '../../src/sim/entities';
import { angleDiff } from '../../src/sim/math';
import { newRun } from '../../src/sim/run';
import { createWorld, stepWorld, type World } from '../../src/sim/world';
import { hush } from './hush';

const OPTS = { seed: 1, frameWidth: 324, fieldRows: 21 };
const SIEGE = ENEMIES.siegeTank;
const TWIN = ENEMIES.twinSiegeTank;
const BARRAGE = ENEMIES.barrageTank;
const TWIN_GUN = WEAPONS.twinSiegeCannon;
const POD = WEAPONS.barragePod;

/** `trailer`: a trailer hitched, with a repair drone bay in it. */
function world(trailer = false): World {
  const w = createWorld({ ...OPTS, ...(trailer ? { behemoth: newRun(1, 'class2', ['trailer'], {}, ['droneBay']).behemoth } : {}) });
  w.encounter.off = true;
  hush(w);
  for (let c = 0; c < 120; c++) {
    for (let r = 0; r < w.terrain.rows; r++) {
      const t = w.terrain.tile(c, r);
      if (t) Object.assign(t, { mat: 'ground', state: 'intact', hp: 0 });
    }
  }
  return w;
}

function step(w: World) {
  stepWorld(w, { ...IDLE_COMMAND, aimX: w.behemoth.x + 200, aimY: w.behemoth.y });
}

function steps(w: World, n: number) {
  for (let i = 0; i < n; i++) step(w);
}

/** A tank parked at (dx, dy) from the hull, broadside, its guns laid on the hull and ready (`fire` false: unarmed). */
function parked(w: World, id: EnemyId, dx = 150, dy = 40, fire = true): Enemy {
  const b = w.behemoth;
  const e = spawnEnemy(w, id, b.x + dx, b.y + dy);
  e.def = { ...e.def, maxSpeed: 0, accel: 0, ...(fire ? {} : { fireRange: 0, turrets: [] }) };
  e.vx = 0;
  e.heading = Math.PI / 2;
  if (!fire) e.guns = [];
  for (const g of [e, ...e.guns]) {
    g.cooldown = 0;
    g.turret = Math.atan2(b.y - e.y, b.x - e.x);
  }
  return e;
}

/** Keeps a parked unit at (dx, dy) from the hull as it drives, so its range to the hull holds. */
function keep(w: World, e: Enemy, dx: number, dy: number) {
  e.x = w.behemoth.x + dx;
  e.y = w.behemoth.y + dy;
}

type Shot = { t: number; x: number; y: number; angle: number };
const shots = (w: World, weapon: string): Shot[] =>
  w.events.flatMap((ev) => (ev.type === 'fire' && ev.owner === 'enemy' && ev.weapon === weapon ? [{ t: w.tick, x: ev.x, y: ev.y, angle: ev.angle }] : []));

type Drone = World['drones'][number];

/** A repair drone out of the trailer's bay, held well off to the side of the line from the tank to the hull. */
function droneOut(w: World, d?: Drone): Drone {
  const b = w.behemoth;
  if (!d) {
    d = { id: 999, bay: 0, x: 0, y: 0, heading: 0, hp: 10, radius: 3, task: 'repair', target: null, spot: 0, working: false, alive: true };
    w.drones.push(d);
  }
  d.x = b.x + 100;
  d.y = b.y - 120;
  return d;
}

const bearing = (from: { x: number; y: number }, to: { x: number; y: number }) => Math.atan2(to.y - from.y, to.x - from.x);

describe('twin siege tank', () => {
  it("is the siege tank's hull with one gun, two siege cannons on it, and no second turret", () => {
    for (const k of ['hp', 'targetClass', 'facing', 'reverseSpeed', 'radius', 'obstacle', 'maxSpeed', 'behavior', 'threat', 'salvage', 'ramDamage'] as const) expect(TWIN[k]).toEqual(SIEGE[k]);
    expect(TWIN.turrets).toBeUndefined();
    expect(TWIN.target).toBeUndefined();
    expect(TWIN_GUN.projectile).toEqual(WEAPONS.siegeCannon.projectile);
    expect(TWIN_GUN.salvo!.count).toBe(TWIN_GUN.barrels!.length);
    expect(TWIN_GUN.reload).toBeGreaterThan(WEAPONS.siegeCannon.reload);
    const w = world();
    expect(parked(w, 'twinSiegeTank').guns).toEqual([]);
  });

  it('fires a pair at the hull, one barrel after the other, each with its own glint, then reloads; never at a drone or the trailer', () => {
    const w = world(true);
    const drone = droneOut(w);
    const b = w.behemoth;
    const e = parked(w, 'twinSiegeTank');
    const all: Shot[] = [];
    // The telegraph the view reads in the step before each shot.
    let last: ReturnType<typeof telegraph> = null;
    const before: NonNullable<ReturnType<typeof telegraph>>[] = [];
    const span = Math.ceil((TWIN_GUN.reload * ENEMY.reloadJitter[1] + TWIN.aimTime) * 60) + 60;
    for (let i = 0; i < span; i++) {
      w.events.length = 0;
      keep(w, e, 150, 40);
      droneOut(w, drone);
      step(w);
      expect(drone.alive).toBe(true);
      const now = shots(w, 'twinSiegeCannon');
      for (const s of now) {
        // Where it left from on the tank, which the hull's drive has carried along since the last shot.
        s.x -= e.x;
        s.y -= e.y;
        // At the hull, not the drone (well off to the side) or the trailer behind it.
        const muzzle = { x: e.x + s.x, y: e.y + s.y };
        expect(Math.abs(angleDiff(s.angle, bearing(muzzle, b)))).toBeLessThan(0.2);
        expect(Math.abs(angleDiff(s.angle, bearing(muzzle, drone)))).toBeGreaterThan(0.5);
        before.push(last!);
      }
      all.push(...now);
      last = telegraph(e, TWIN.aimTime);
    }
    expect(all.length).toBeGreaterThanOrEqual(3);
    const [a, c, next] = all as [Shot, Shot, Shot];
    // The gap: the salvo's interval, to a step.
    expect(Math.abs((c.t - a.t) / 60 - TWIN_GUN.salvo!.interval)).toBeLessThanOrEqual(1 / 60 + 1e-9);
    // Side by side: two muzzles on the tank the barrels' spacing apart, across the turret's line.
    const spacing = Math.abs(TWIN_GUN.barrels![1]! - TWIN_GUN.barrels![0]!);
    const apart = Math.hypot(c.x - a.x, c.y - a.y);
    expect(apart).toBeGreaterThan(spacing * 0.8);
    expect(apart).toBeLessThan(spacing * 1.3);
    // Each was telegraphed at its own barrel, the glint grown nearly full by then.
    expect(before[0]).toMatchObject({ barrel: 0 });
    expect(before[1]).toMatchObject({ barrel: 1 });
    for (const t of before.slice(0, 2)) expect(t.progress).toBeGreaterThan(0.9);
    // Then nothing until the reload (and the next aim) is through.
    const cycle = (next.t - a.t) / 60;
    expect(cycle).toBeGreaterThanOrEqual(TWIN_GUN.reload * ENEMY.reloadJitter[0] + TWIN.aimTime - 1 / 60);
    expect(cycle).toBeLessThanOrEqual(TWIN_GUN.reload * ENEMY.reloadJitter[1] + TWIN.aimTime + 2 / 60);
  });

  it('the second barrel shows its glint through the gap, growing from nothing', () => {
    const w = world();
    const e = parked(w, 'twinSiegeTank');
    const seen: number[] = [];
    for (let i = 0; i < 4 * 60; i++) {
      w.events.length = 0;
      keep(w, e, 150, 40);
      step(w);
      const t = telegraph(e, TWIN.aimTime);
      if (t?.barrel === 1) seen.push(t.progress);
    }
    expect(seen.length).toBeGreaterThan(TWIN_GUN.salvo!.interval * 60 - 3);
    expect(seen[0]!).toBeLessThan(0.1);
    for (let i = 1; i < seen.length; i++) expect(seen[i]!).toBeGreaterThan(seen[i - 1]!);
  });
});

describe('barrage tank', () => {
  it("is the siege tank's hull with a pod of the launcher's missiles, laid as a launcher's, and the siege tank's rear gun", () => {
    for (const k of ['hp', 'targetClass', 'facing', 'reverseSpeed', 'radius', 'obstacle', 'maxSpeed', 'threat', 'salvage', 'ramDamage'] as const) expect(BARRAGE[k]).toEqual(SIEGE[k]);
    expect(BARRAGE.turrets).toEqual(SIEGE.turrets);
    expect(BARRAGE.turrets![0]).not.toBe(SIEGE.turrets![0]);
    expect(BARRAGE.behavior).not.toBe(SIEGE.behavior);
    expect(POD.projectile).toEqual(WEAPONS.launcherMissiles.projectile);
    expect(BARRAGE.fireRange).toBe(ENEMIES.missileLauncher.fireRange);
    expect(BARRAGE.aimTime).toBe(ENEMIES.missileLauncher.aimTime);
    expect(BARRAGE.minRange).toBeGreaterThan(0);
    // It stands off where its pod can reach.
    expect(BARRAGE.behavior.kind === 'holdAhead' && BARRAGE.behavior.orbit.minRange).toBeGreaterThan(BARRAGE.minRange!);
  });

  it('ripples a salvo of homing missiles, the lock marked as a launcher\'s', () => {
    const w = world();
    const e = parked(w, 'barrageTank', 170, 40);
    e.guns = [];
    const fired: Shot[] = [];
    const locks: number[] = [];
    for (let i = 0; i < 4 * 60; i++) {
      w.events.length = 0;
      keep(w, e, 170, 40);
      step(w);
      fired.push(...shots(w, 'barragePod'));
      const lock = missileLock(e);
      if (lock !== null) locks.push(lock);
    }
    expect(fired).toHaveLength(POD.salvo!.count);
    expect(POD.salvo!.count).toBe(6);
    const missiles = w.projectiles.filter((p) => p.weapon.id === 'barragePod');
    for (const p of missiles) {
      expect(p.kind).toBe('missile');
      expect(p.weapon.projectile).toBe(WEAPONS.launcherMissiles.projectile);
    }
    // The lock rises through the aim, as a launcher's does.
    expect(locks[0]!).toBeLessThan(0.1);
    expect(locks.at(-1)!).toBeGreaterThan(0.9);
    // The rounds go at the salvo's interval.
    expect((fired.at(-1)!.t - fired[0]!.t) / 60).toBeCloseTo((POD.salvo!.count - 1) * POD.salvo!.interval, 1);
  });

  it("the hull's point defense shoots its missiles down", () => {
    const w = world();
    const b = w.behemoth;
    const pd = b.hardpoints.find((h) => h.slot.id === 'pd')!;
    // Put in after `quiet`, so it fires.
    pd.weapon = { ...WEAPONS.pdLaser, projectile: { ...(WEAPONS.pdLaser.projectile as InterceptSpec), chance: { shell: 1, missile: 1 } } };
    b.power.stored = 1000;
    const e = parked(w, 'barrageTank', 170, 40);
    e.guns = [];
    let launched = 0;
    let downed = 0;
    let hits = 0;
    for (let i = 0; i < 8 * 60; i++) {
      w.events.length = 0;
      keep(w, e, 170, 40);
      step(w);
      launched += shots(w, 'barragePod').length;
      downed += w.events.filter((ev) => ev.type === 'intercept' && ev.hit && ev.unit === undefined).length;
      hits += w.events.filter((ev) => ev.type === 'behemothHit').length;
      if (launched >= POD.salvo!.count && !w.projectiles.some((p) => p.alive && p.weapon.id === 'barragePod')) break;
    }
    expect(launched).toBe(POD.salvo!.count);
    expect(downed).toBe(POD.salvo!.count);
    expect(hits).toBe(0);
  });

  it('inside its minimum range the pod lays nothing and drops a lock under way; the rear gun fires on; outside, the pod fires again', () => {
    const w = world(true);
    const b = w.behemoth;
    const e = parked(w, 'barrageTank', 170, 40);
    // A lock under way, dropped as the hull closes inside the minimum range.
    for (let i = 0; i < 30 && e.windup <= 0; i++) {
      keep(w, e, 170, 40);
      step(w);
    }
    expect(e.windup).toBeGreaterThan(0);
    const inside = { dx: 0, dy: BARRAGE.minRange! - 25 };
    let pod = 0;
    let locked = 0;
    const rear: Shot[] = [];
    // Longer than a whole reload and aim: inside, it never fires.
    const span = Math.ceil((POD.reload * ENEMY.reloadJitter[1] + BARRAGE.aimTime) * 60) + 60;
    for (let i = 0; i < span; i++) {
      w.events.length = 0;
      keep(w, e, inside.dx, inside.dy);
      step(w);
      pod += shots(w, 'barragePod').length;
      if (missileLock(e) !== null || e.windup > 0) locked++;
      rear.push(...shots(w, 'siegeAutocannon'));
    }
    expect(pod).toBe(0);
    expect(locked).toBe(0);
    // The rear gun works its own target: the trailer, not the hull.
    expect(e.guns[0]!.def.target).toBe('support');
    expect(rear.length).toBeGreaterThan(0);
    const t = b.trailer!;
    for (const s of rear) {
      const p = gunPivot(e, e.guns[0]!.def.pivot);
      expect(Math.abs(angleDiff(s.angle, bearing(p, t)))).toBeLessThan(Math.abs(angleDiff(s.angle, bearing(p, b))));
    }
    // Back outside: it locks and ripples again.
    for (let i = 0; i < 4 * 60; i++) {
      w.events.length = 0;
      keep(w, e, 170, 40);
      step(w);
      pod += shots(w, 'barragePod').length;
    }
    expect(pod).toBe(POD.salvo!.count);
  });
});

describe('both', () => {
  for (const id of ['twinSiegeTank', 'barrageTank'] as const) {
    const def = ENEMIES[id];

    it(`${def.name}: survives a ram at cruise, hurt and shoved aside`, () => {
      const w = world();
      const b = w.behemoth;
      const e = parked(w, id, b.chassis.length / 2 + 6, 6, false);
      const speed = b.vx;
      let rams = 0;
      for (let i = 0; i < 90 && e.alive; i++) {
        step(w);
        rams += w.events.filter((ev) => ev.type === 'collision' && ev.obstacle === 'heavy').length;
        w.events.length = 0;
      }
      expect(e.alive).toBe(true);
      expect(rams).toBe(1);
      const expected = def.ramDamage! * (speed / b.chassis.speed.cruise) * (1 + RAM.gearDamage * ramRating(b));
      expect(def.hp - e.hp).toBeCloseTo(expected, 0);
      expect(e.y).toBeGreaterThan(b.y + b.chassis.width / 2);
    });

    it(`${def.name}: a ram that finishes it crushes it`, () => {
      const w = world();
      const b = w.behemoth;
      const e = parked(w, id, b.chassis.length / 2 + 6, 6, false);
      e.hp = 5;
      const causes: string[] = [];
      for (let i = 0; i < 30; i++) {
        step(w);
        for (const ev of w.events) if (ev.type === 'enemyDestroyed') causes.push(ev.cause);
        w.events.length = 0;
      }
      expect(e.alive).toBe(false);
      expect(causes).toEqual(['crushed']);
    });

    it(`${def.name}: called out once, the first time it comes into view`, () => {
      const w = world();
      parked(w, id, 150, 40, false);
      step(w);
      expect(w.events.filter((ev) => ev.type === 'sighted' && ev.enemy === id)).toHaveLength(1);
      expect(def.callout?.per).toBe('unit');
      w.events.length = 0;
      steps(w, 30);
      expect(w.events.filter((ev) => ev.type === 'sighted')).toHaveLength(0);
    });
  }

  it("is in every doctrine that fields the siege tank at half its weight, the barrage tank in the long guns too; the siege tank's own weights stand", () => {
    expect(DOCTRINES.armoredFist.mix.siegeTank).toBe(0.8);
    expect(DOCTRINES.combined.mix.siegeTank).toBe(0.2);
    for (const id of DOCTRINE_IDS) {
      const mix = DOCTRINES[id].mix;
      if (!mix.siegeTank) continue;
      expect(mix.twinSiegeTank).toBe(mix.siegeTank / 2);
      expect(mix.barrageTank).toBe(mix.siegeTank / 2);
    }
    expect(DOCTRINES.longGuns.mix.siegeTank).toBeUndefined();
    expect(DOCTRINES.longGuns.mix.twinSiegeTank).toBeUndefined();
    expect(DOCTRINES.longGuns.mix.barrageTank).toBe(DOCTRINES.combined.mix.siegeTank);
    expect(TWIN.rare && BARRAGE.rare).toBe(true);
    expect(SIEGE.rare).toBeUndefined();
  });
});

describe('determinism', () => {
  /** An armored fist battle at threat 10, the autopilot driving, for 60 s. */
  function battle(seed: number, mix: Partial<Record<EnemyId, number>>): { print: string; fielded: number } {
    const w = createWorld({ ...OPTS, seed, behemoth: newRun(seed, 'class2').behemoth, threat: 10, mix, postScale: 1, waveScale: 1, recipe: { biome: 'temperate', approach: null } });
    const fielded = new Set<number>();
    for (let i = 0; i < 60 * 60 && !w.behemoth.destroyed && w.extractedAt === null; i++) {
      stepWorld(w, demoCommand(w));
      for (const e of w.enemies) if (e.def.theme) fielded.add(e.id);
      w.events.length = 0;
    }
    const print = JSON.stringify([w.tick, w.stats.kills, w.behemoth.x, w.behemoth.y, w.enemies.map((e) => [e.def.id, e.alive, e.x, e.y, e.hp])]);
    return { print, fielded: fielded.size };
  }

  it('the same seed plays the same with the two in the mix; at weight 0 a battle plays as one with neither in it', () => {
    const mix = battleForces(10, 'armoredFist', 'temperate', null).mix;
    const { twinSiegeTank: _t, barrageTank: _b, ...without } = mix;
    let fielded = 0;
    for (let seed = 1; seed <= 10; seed++) {
      const a = battle(seed, mix);
      fielded += a.fielded;
      expect(battle(seed, mix).print).toBe(a.print);
      const none = battle(seed, without);
      expect(none.fielded).toBe(0);
      expect(battle(seed, { ...mix, twinSiegeTank: 0, barrageTank: 0 }).print).toBe(none.print);
      // A battle that bought neither plays as it did without them.
      if (a.fielded === 0) expect(a.print).toBe(none.print);
    }
    expect(fielded).toBeGreaterThan(0);
  }, 240_000);
});
