import { describe, expect, it } from 'vitest';
import { BIOMES, type BiomeId } from '../../src/content/biomes';
import { CHASSIS, type ChassisId } from '../../src/content/chassis';
import { DOCTRINE_IDS } from '../../src/content/doctrines';
import { ENEMIES } from '../../src/content/enemies';
import { WEAPONS, type FlameSpec } from '../../src/content/weapons';
import { ALL_UNITS, MIX_UNITS } from '../../src/dev/scenario';
import { IDLE_COMMAND, type ArmorArc } from '../../src/sim/behemoth';
import { devSpawn } from '../../src/sim/dev';
import { encounterMix } from '../../src/sim/encounter';
import { destroyEnemy, spawnEnemy } from '../../src/sim/enemies';
import type { Enemy } from '../../src/sim/entities';
import type { SimEvent } from '../../src/sim/events';
import { igniteEnemy } from '../../src/sim/fire';
import { damageEnemy, roundSpec } from '../../src/sim/projectiles';
import { newRun } from '../../src/sim/run';
import { createWorld, stepWorld, type World } from '../../src/sim/world';
import { hush } from './hush';

/** The Scorcher (SPEC §7): a small fast car with a short blue flame, which runs in alongside, burns, sheers off, and goes up when it dies. */

const DEF = ENEMIES.scorcher;
const FLAME = WEAPONS.scorcherFlamer.projectile as FlameSpec;
const HULLS = Object.keys(CHASSIS) as ChassisId[];

function world(chassis: ChassisId = 'class2'): World {
  const w = createWorld({ seed: 1, frameWidth: 324, fieldRows: 21, behemoth: newRun(1, chassis).behemoth });
  w.encounter.off = true;
  hush(w);
  for (let c = 0; c < 200; c++) {
    for (let r = 0; r < w.terrain.rows; r++) {
      const t = w.terrain.tile(c, r);
      if (t) Object.assign(t, { mat: 'ground', state: 'intact', hp: 0 });
    }
  }
  return w;
}

function steps(w: World, n: number, log: SimEvent[] = [], each?: () => void): SimEvent[] {
  for (let i = 0; i < n; i++) {
    each?.();
    stepWorld(w, { ...IDLE_COMMAND, aimX: w.behemoth.x + 200, aimY: w.behemoth.y });
    log.push(...w.events);
    w.events.length = 0;
  }
  return log;
}

/** A Scorcher that holds still `dx` ahead of the hull's middle and `dy` across, its projector ready. */
function parked(w: World, dx: number, dy: number): Enemy {
  const b = w.behemoth;
  const e = spawnEnemy(w, 'scorcher', b.x + dx, b.y + dy);
  e.def = { ...e.def, maxSpeed: 0, accel: 0 };
  e.vx = 0;
  e.cooldown = 0;
  e.turret = Math.atan2(b.y - e.y, b.x - e.x);
  return e;
}

/** Held `dx`, `dy` off the hull's middle as it drives. */
const hold = (w: World, e: Enemy, dx: number, dy: number) => () => {
  e.x = w.behemoth.x + dx;
  e.y = w.behemoth.y + dy;
};

const armor = (w: World) => Object.fromEntries((Object.keys(w.behemoth.armor) as ArmorArc[]).map((a) => [a, w.behemoth.armor[a].hp])) as Record<ArmorArc, number>;
const lost = (before: Record<ArmorArc, number>, w: World) => (Object.keys(before) as ArmorArc[]).reduce((s, a) => s + before[a] - w.behemoth.armor[a].hp, 0);
const licks = (log: SimEvent[]) => log.filter((ev) => ev.type === 'fire' && ev.owner === 'enemy' && ev.weapon === 'scorcherFlamer');
const blasts = (log: SimEvent[]) => log.filter((ev) => ev.type === 'explosion' && ev.radius === DEF.explodes!.radius);

describe('the Scorcher', () => {
  it('is small, fast, and fragile: a light vehicle that overhauls any hull at cruise', () => {
    expect(DEF.radius).toBeLessThanOrEqual(Math.min(...Object.values(ENEMIES).filter((d) => d.mobility === 'tracked' && d.maxSpeed > 0).map((d) => d.radius)));
    for (const id of HULLS) expect(DEF.maxSpeed, id).toBeGreaterThan(CHASSIS[id].speed.cruise);
    expect(DEF.hp).toBeLessThan(ENEMIES.gunTruck.hp);
    expect(DEF.obstacle).toBe('light');
    expect(DEF.turrets).toBeUndefined();
    expect(DEF.weapon).toBe('scorcherFlamer');
  });

  it('its flame is the enemy’s, so blue, and burns the hull where it lands, as the engines’ does', () => {
    const w = world();
    const b = w.behemoth;
    const e = parked(w, 0, b.chassis.width / 2 + 9);
    const before = armor(w);
    const log = steps(w, 90, [], hold(w, e, 0, b.chassis.width / 2 + 9));
    const fired = licks(log);
    expect(fired).toHaveLength(WEAPONS.scorcherFlamer.salvo!.count);
    for (const ev of log) if (ev.type === 'flame' && ev.owner !== 'player') expect(ev.owner).toBe('enemy');
    expect(log.filter((ev) => ev.type === 'hullBurn')).toHaveLength(fired.length);
    // Every lick soaked the side it faced: about half an engine's burst.
    expect(before.right - b.armor.right.hp).toBeCloseTo(FLAME.damage * fired.length, 5);
    expect(lost(before, w)).toBeCloseTo(FLAME.damage * fired.length, 5);
    const engine = WEAPONS.trainFlamer;
    const burst = (wp: typeof engine) => (wp.projectile as FlameSpec).damage * wp.salvo!.count;
    expect(burst(WEAPONS.scorcherFlamer)).toBeCloseTo(burst(engine) / 2);
    expect(FLAME.range).toBeLessThan((engine.projectile as FlameSpec).range * 0.6);
    expect(WEAPONS.scorcherFlamer.reload).toBe(engine.reload);
  });

  it('never fires with the hull outside its reach', () => {
    const w = world();
    const b = w.behemoth;
    const e = parked(w, 0, b.chassis.width / 2 + 40);
    const log = steps(w, 60 * 5, [], hold(w, e, 0, b.chassis.width / 2 + 40));
    expect(licks(log)).toHaveLength(0);
    expect(Math.hypot(e.x - b.x, e.y - b.y)).toBeGreaterThan(DEF.fireRange);
  });

  it('overhauls a hull at cruise from astern, comes in alongside, burns, sheers off, and comes in again', { timeout: 10_000 }, () => {
    for (const seed of [1, 2, 3, 4, 5, 6]) {
      const w = world();
      const b = w.behemoth;
      const e = spawnEnemy(w, 'scorcher', b.x - 140, b.y + (seed % 2 ? 50 : -50));
      // Bursts, and between them how far it went out from the hull's side.
      const bursts: number[] = [];
      let out = 0;
      let firing = false;
      for (let i = 0; i < 60 * 14 && e.alive; i++) {
        const log = steps(w, 1);
        const lit = licks(log).length > 0;
        if (lit && !firing) {
          bursts.push(out);
          out = 0;
        }
        firing = lit || e.salvoLeft > 0;
        if (!firing) out = Math.max(out, Math.abs(e.y - b.y) - b.chassis.width / 2);
      }
      expect(e.alive, `${seed}`).toBe(true);
      expect(bursts.length, `${seed}`).toBeGreaterThanOrEqual(3);
      // Between bursts it sheered off well beyond its flame's burst position (9 off the side).
      for (const o of bursts.slice(1)) expect(o, `${seed}`).toBeGreaterThan(30);
      // Alongside it was abeam the hull, not astern of it.
      expect(Math.abs(e.x - b.x), `${seed}`).toBeLessThan(b.chassis.length);
    }
  });

  it('every hull that reaches it crushes it by its own rule for a light vehicle, and takes its blast', () => {
    for (const id of HULLS) {
      const w = world(id);
      const b = w.behemoth;
      const e = parked(w, b.chassis.length / 2 + 10, 0);
      e.def = { ...e.def, weapon: null };
      e.weapon = null;
      const treads = b.treads.hp;
      const log = steps(w, 90);
      const paid = b.chassis.classAs?.light ?? 'light';
      if (id === 'strider') {
        // On legs: it passes under unless a foot comes down on it, which costs nothing.
        expect(log.filter((ev) => ev.type === 'collision'), id).toHaveLength(0);
        if (!e.alive) expect(log.some((ev) => ev.type === 'enemyDestroyed' && ev.enemy === 'scorcher' && ev.cause === 'crushed'), id).toBe(true);
        continue;
      }
      expect(e.alive, id).toBe(false);
      expect(log.some((ev) => ev.type === 'enemyDestroyed' && ev.enemy === 'scorcher' && ev.cause === 'crushed'), id).toBe(true);
      expect(log.filter((ev) => ev.type === 'collision' && ev.obstacle === paid), id).toHaveLength(1);
      expect(blasts(log), id).toHaveLength(1);
      expect(b.treads.hp, id).toBeLessThan(treads);
    }
  });

  it('goes up however it dies: shot, crushed, caught in a blast, burned, or lost to the ground', () => {
    const ways: ((w: World, e: Enemy) => void)[] = [
      (w, e) => damageEnemy(w, e, roundSpec(WEAPONS.autocannon), 1000, { dx: -1, dy: 0, x: e.x, y: e.y }),
      (w, e) => destroyEnemy(w, e, 'crushed'),
      (w, e) => w.blasts.push({ x: e.x + 4, y: e.y, radius: 30, damage: 100, fuse: 0 }),
      (_w, e) => {
        e.hp = 1;
        const flame = WEAPONS.flamethrower.projectile as FlameSpec;
        igniteEnemy(e, flame, flame.burn);
      },
      (w, e) => destroyEnemy(w, e, 'hazard'),
    ];
    for (const [i, kill] of ways.entries()) {
      const w = world();
      const e = parked(w, 160, 70);
      e.def = { ...e.def, weapon: null };
      e.weapon = null;
      kill(w, e);
      const log = steps(w, 60 * 3);
      expect(e.alive, `${i}`).toBe(false);
      const mine = blasts(log).filter((ev) => ev.type === 'explosion' && Math.hypot(ev.x - e.x, ev.y - e.y) < 1);
      expect(mine, `${i}`).toHaveLength(1);
      // A blast of fuel, drawn blue: every other explosion's event stays as it was.
      expect(mine[0], `${i}`).toMatchObject({ fire: true, hot: true });
      for (const ev of log) if (ev.type === 'explosion' && ev !== mine[0]) expect('hot' in ev, `${i}`).toBe(false);
    }
  });

  it('its blast hurts the hull only inside its reach', () => {
    const near = world();
    const far = world();
    for (const [w, off] of [
      [near, 9],
      [far, 30],
    ] as const) {
      const b = w.behemoth;
      const e = parked(w, 0, b.chassis.width / 2 + off);
      e.def = { ...e.def, weapon: null };
      e.weapon = null;
      const before = armor(w);
      damageEnemy(w, e, roundSpec(WEAPONS.autocannon), 1000, 'splash');
      steps(w, 3);
      expect(lost(before, w) > 0, `${off}`).toBe(off < DEF.explodes!.radius);
    }
  });

  it('sets off an unhurt Scorcher beside it, and burns what is in its fire', () => {
    const w = world();
    const a = parked(w, 160, 60);
    const c = parked(w, 160, 68);
    const tank = parked(w, 160, 50);
    tank.def = { ...ENEMIES.lightTank, maxSpeed: 0 };
    for (const e of [a, c]) {
      e.def = { ...e.def, weapon: null };
      e.weapon = null;
    }
    expect(c.hp).toBe(DEF.hp);
    damageEnemy(w, a, roundSpec(WEAPONS.autocannon), 1000, 'splash');
    const log = steps(w, 10);
    expect(c.alive).toBe(false);
    expect(log.some((ev) => ev.type === 'enemyDestroyed' && ev.id === c.id && ev.cause === 'hazard')).toBe(true);
    expect(blasts(log)).toHaveLength(2);
  });

  it('the engines’ flamethrower and the engines are as they were', () => {
    const engine = WEAPONS.trainFlamer;
    expect(engine.reload).toBe(3);
    expect(engine.salvo).toEqual({ count: 20, interval: 0.1 });
    expect(engine.projectile).toEqual({ kind: 'flame', damage: 0.8, tileDamage: 1, range: 112.5, cone: 0.2, spread: 0, burn: { dps: 4, duration: 2 } });
    expect(ENEMIES.trainEngine.turrets).toEqual([
      { weapon: 'trainFlamer', pivot: { x: 15, y: 0 }, turretDegPerSec: 120, fireRange: 105, aimTime: 0.6, target: 'behemoth' },
      { weapon: 'trainFlamer', pivot: { x: -19, y: 0 }, turretDegPerSec: 120, fireRange: 105, aimTime: 0.6, target: 'behemoth' },
    ]);
  });

  it('raiders and combined arms field it, in every biome; the entrenched and long guns never; never in a run’s opening battle', () => {
    const fields = ['raiders', 'combined'];
    for (const doctrine of DOCTRINE_IDS) {
      for (const biome of Object.keys(BIOMES) as BiomeId[]) {
        const weight = encounterMix(doctrine, biome, null).scorcher ?? 0;
        expect(weight > 0, `${doctrine} ${biome}`).toBe(fields.includes(doctrine));
      }
    }
    expect(DEF.notFirst).toBe(true);
  });

  it('is in the dev pickers and the dev spawn', () => {
    expect(MIX_UNITS).toContain('scorcher');
    expect(ALL_UNITS).toContain('scorcher');
    const w = world();
    for (const side of ['ahead', 'behind', 'left', 'right', 'near', 'auto'] as const) expect(devSpawn(w, 'scorcher', side), side).not.toBeNull();
  });

  it('its popup is made once, the first time one is ever met', () => {
    const w = world();
    w.discovered = [];
    parked(w, 160, 70);
    parked(w, 180, -70);
    const log = steps(w, 30);
    expect(log.filter((ev) => ev.type === 'sighted' && ev.enemy === 'scorcher')).toHaveLength(1);
    expect(DEF.callout!.text).toBe("Scorchers\nBlue flame burns armor. Don't let them alongside.");
    expect(DEF.name).toBe('Scorcher');
  });
});
