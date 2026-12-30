import { describe, expect, it } from 'vitest';
import { BIOMES, type BiomeId } from '../../src/content/biomes';
import { CHASSIS, type ChassisId } from '../../src/content/chassis';
import { DOCTRINE_IDS } from '../../src/content/doctrines';
import { ENEMIES } from '../../src/content/enemies';
import { WEAPONS, type BulletSpec } from '../../src/content/weapons';
import { MIX_UNITS, ALL_UNITS } from '../../src/dev/scenario';
import { baySites, IDLE_COMMAND } from '../../src/sim/behemoth';
import { devSpawn } from '../../src/sim/dev';
import { encounterMix } from '../../src/sim/encounter';
import { gunPivot, spawnEnemy } from '../../src/sim/enemies';
import type { Drone, Enemy } from '../../src/sim/entities';
import type { SimEvent } from '../../src/sim/events';
import { angleDiff } from '../../src/sim/math';
import { damageEnemy, roundSpec } from '../../src/sim/projectiles';
import { newRun } from '../../src/sim/run';
import { spawnProjectile } from '../../src/sim/weapons';
import { createWorld, stepWorld, type World } from '../../src/sim/world';
import { hush } from './hush';

/** The Hedgehog (SPEC §7): slow, tough, the same on every face, eight small guns each covering its own part of the circle. */

const DEF = ENEMIES.hedgehog;
const HULLS = Object.keys(CHASSIS) as ChassisId[];

/** A cleared field; `drones`: a trailer with a sentinel bay (launching none of its own), so a drone put out stays out. */
function world(chassis: ChassisId = 'class2', drones = false): World {
  const w = createWorld({ seed: 1, frameWidth: 480, fieldRows: 21, behemoth: (drones ? newRun(1, chassis, ['trailer'], {}, ['sentinelBay']) : newRun(1, chassis)).behemoth });
  w.encounter.off = true;
  hush(w);
  for (const site of baySites(w.behemoth)) if (site.bay) site.bay.loads = 0;
  for (let c = 0; c < 160; c++) {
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

/**
 * A Hedgehog that holds still, its bow along `heading`, every mount loaded and resting on its own bearing.
 * `spin`: its hull's rate of turn while it fights (default none, so each mount's part of the circle stays where it is put).
 */
function parked(w: World, x: number, y: number, heading = 0, spin = 0): Enemy {
  const e = spawnEnemy(w, 'hedgehog', x, y);
  e.def = { ...e.def, maxSpeed: 0, accel: 0, spin };
  e.vx = 0;
  e.heading = heading;
  for (const g of e.guns) {
    g.cooldown = 0;
    g.turret = heading + (g.def.arc!.at * Math.PI) / 180;
  }
  return e;
}

/** A drone held at (x, y), too tough to kill. */
function drone(w: World, x: number, y: number): Drone {
  const d: Drone = { id: 900 + w.drones.length, bay: 0, x, y, heading: 0, hp: 1e9, radius: 3, task: 'guard', target: null, spot: 0, working: false, alive: true };
  w.drones.push(d);
  return d;
}

/** Every round a mount of `e` let go: which mount (the one whose muzzle it left from), and the way it went. */
function rounds(log: SimEvent[], e: Enemy): { gun: number; angle: number }[] {
  return log.flatMap((ev) => {
    if (ev.type !== 'fire' || ev.owner !== 'enemy') return [];
    const off = e.guns.map((g) => {
      const p = gunPivot(e, g.def.pivot);
      return Math.hypot(ev.x - Math.cos(g.turret) * g.weapon!.muzzle - p.x, ev.y - Math.sin(g.turret) * g.weapon!.muzzle - p.y);
    });
    const gun = off.indexOf(Math.min(...off));
    return off[gun]! < 3 ? [{ gun, angle: ev.angle }] : [];
  });
}

const deg = (r: number) => (r * 180) / Math.PI;

describe('the Hedgehog', () => {
  it('is slower than every hull at its undamaged minimum', () => {
    for (const id of HULLS) expect(DEF.maxSpeed, id).toBeLessThan(CHASSIS[id].speed.min);
    expect(DEF.maxSpeed).toBeLessThan(ENEMIES.siegeTank.maxSpeed);
  });

  it('is tougher than a heavy tank and easier than the siege tank; a heavy obstacle with no main gun and no mini-boss rules', () => {
    expect(DEF.hp).toBeGreaterThan(ENEMIES.heavyTank.hp);
    expect(DEF.hp).toBeLessThan(ENEMIES.siegeTank.hp);
    expect(DEF.obstacle).toBe('heavy');
    expect(DEF.weapon).toBeNull();
    expect(DEF.ramDamage).toBeUndefined();
    expect(DEF.callout?.per).toBe('first');
  });

  it('takes the same from a direct hit on any face, from splash, and from a lobbed shell: a vehicle front’s share', () => {
    const w = world();
    const e = parked(w, w.behemoth.x + 200, w.behemoth.y + 60);
    const spec = roundSpec(WEAPONS.autocannon);
    const took = (from: Parameters<typeof damageEnemy>[4]) => {
      e.hp = 1000;
      damageEnemy(w, e, spec, 10, from);
      return 1000 - e.hp;
    };
    const front = took({ dx: -1, dy: 0, x: e.x, y: e.y });
    expect(took({ dx: 0, dy: 1, x: e.x, y: e.y })).toBeCloseTo(front);
    expect(took({ dx: 1, dy: 0, x: e.x, y: e.y })).toBeCloseTo(front);
    expect(took('splash')).toBeCloseTo(front);
    expect(took('top')).toBeCloseTo(front);
    // A heavy tank's front takes the same share, and its rear more.
    const tank = spawnEnemy(w, 'heavyTank', e.x, e.y + 60);
    tank.heading = 0;
    tank.hp = 1000;
    damageEnemy(w, tank, spec, 10, { dx: -1, dy: 0, x: tank.x, y: tank.y });
    expect(1000 - tank.hp).toBeCloseTo(front);
    tank.hp = 1000;
    damageEnemy(w, tank, spec, 10, { dx: 1, dy: 0, x: tank.x, y: tank.y });
    expect(1000 - tank.hp).toBeGreaterThan(front);
    expect(w.events.filter((ev) => ev.type === 'facingHit')).toHaveLength(1);
  });

  it('a round on its flank or rear throws no flank spark, and its impact reads as the front', () => {
    const w = world();
    const e = parked(w, w.behemoth.x + 200, w.behemoth.y + 60);
    e.def = { ...e.def, turrets: [] };
    e.guns = [];
    const spec = { ...(WEAPONS.autocannon.projectile as BulletSpec), spread: 0, range: 400 };
    const gun = { ...WEAPONS.autocannon, projectile: spec };
    const log: SimEvent[] = [];
    for (const angle of [0, Math.PI / 2, Math.PI, -Math.PI / 2]) {
      spawnProjectile(w, 'player', gun, e.x - Math.cos(angle) * 20, e.y - Math.sin(angle) * 20, angle);
      steps(w, 20, log);
    }
    const impacts = log.filter((ev) => ev.type === 'impact');
    expect(impacts.length).toBe(4);
    for (const ev of impacts) expect(ev.type === 'impact' && ev.armor).toBe('front');
    expect(log.filter((ev) => ev.type === 'facingHit')).toHaveLength(0);
  });

  it('a train car, whose faces are equal too, still flashes on a flank hit', () => {
    const w = world();
    const car = spawnEnemy(w, 'trainGunCar', w.behemoth.x + 200, w.behemoth.y + 60);
    car.heading = 0;
    car.hp = 1000;
    damageEnemy(w, car, roundSpec(WEAPONS.autocannon), 10, { dx: 0, dy: 1, x: car.x, y: car.y });
    expect(w.events.some((ev) => ev.type === 'facingHit' && ev.facing === 'flank')).toBe(true);
  });

  it('every hull runs it down by its own rule for a heavy obstacle: it pays that, and the Hedgehog is crushed', () => {
    for (const id of HULLS) {
      const w = world(id);
      const b = w.behemoth;
      const e = parked(w, b.x + b.chassis.length / 2 + 14, b.y);
      e.def = { ...e.def, turrets: [] };
      e.guns = [];
      const treads = b.treads.hp;
      const log = steps(w, 120);
      const paid = b.chassis.classAs?.heavy ?? 'heavy';
      expect(e.alive, id).toBe(false);
      expect(log.some((ev) => ev.type === 'enemyDestroyed' && ev.enemy === 'hedgehog' && ev.cause === 'crushed'), id).toBe(true);
      expect(log.filter((ev) => ev.type === 'collision' && ev.obstacle === paid), id).toHaveLength(1);
      expect(b.treads.hp, id).toBeLessThan(treads);
    }
  });

  it('every 15° of bearing is covered by two mounts or more, and none by all eight', () => {
    expect(DEF.turrets).toHaveLength(8);
    for (let bearing = -180; bearing < 180; bearing += 15) {
      const bear = DEF.turrets!.filter((t) => Math.abs(deg(angleDiff((t.arc!.at * Math.PI) / 180, (bearing * Math.PI) / 180))) <= t.arc!.half + 1e-9).length;
      expect(bear, `${bearing}°`).toBeGreaterThanOrEqual(2);
      expect(bear, `${bearing}°`).toBeLessThan(8);
    }
    // Each mount stands on its own bearing from the middle.
    for (const t of DEF.turrets!) expect(deg(Math.atan2(t.pivot.y, t.pivot.x))).toBeCloseTo(t.arc!.at);
  });

  it('two mounts fire at two targets on opposite sides in the same moment: the hull off its bow, a drone astern', () => {
    const w = world('class2', true);
    const b = w.behemoth;
    // Bow toward the hull, 150 off its middle (about 110 off its nose); a drone 60 astern of it.
    const e = parked(w, b.x + 150, b.y, Math.PI);
    const dr = drone(w, e.x + 60, e.y);
    const opened = new Map<string, number>();
    for (let i = 0; i < 90; i++) {
      for (const r of rounds(
        steps(w, 1, [], () => {
          dr.x = e.x + 60;
          dr.y = e.y;
        }),
        e,
      )) {
        const at = Math.abs(angleDiff(r.angle, Math.PI)) < 0.6 ? 'hull' : Math.abs(angleDiff(r.angle, 0)) < 0.6 ? 'drone' : 'other';
        if (!opened.has(`${r.gun} ${at}`)) opened.set(`${r.gun} ${at}`, i);
      }
    }
    // The bow's gun went for the hull and the stern's for the drone, and they opened in the same step.
    expect(opened.get('0 hull')).toBeDefined();
    expect(opened.get('4 drone')).toBe(opened.get('0 hull'));
    expect([...opened.keys()].some((k) => k.endsWith('other'))).toBe(false);
  });

  it('fires on a drone in its arc at 120 and never on one at 150, though both its weapons reach 200 and more', () => {
    expect((WEAPONS.truckGun.projectile as { maxRange: number }).maxRange).toBe(200);
    expect((WEAPONS.apcAutocannon.projectile as { maxRange: number }).maxRange).toBe(220);
    for (const [at, fires] of [
      [120, true],
      [150, false],
    ] as const) {
      const w = world('class2', true);
      const b = w.behemoth;
      // Far ahead of the hull (out of reach of it), on screen.
      const e = parked(w, b.x + 300, b.y + 40);
      const dr = drone(w, e.x - at, e.y);
      const log = steps(w, 120, [], () => {
        dr.x = e.x - at;
        dr.y = e.y;
      });
      expect(rounds(log, e).length > 0, `${at}`).toBe(fires);
    }
  });

  it('never fires on the hull beyond its reach, and opens on it once it is in', () => {
    const w = world();
    const b = w.behemoth;
    // Off the lane: the hull drives past it without running it down.
    const e = parked(w, b.x + 300, b.y + 80);
    let first: number | null = null;
    for (let i = 0; i < 60 * 8 && first === null; i++) {
      const log = steps(w, 1);
      if (rounds(log, e).length > 0) first = i;
    }
    expect(first).not.toBeNull();
    // It opened with the hull's nearest point inside 130 of the mount that fired (pivots stand 9 out).
    const near = Math.hypot(Math.max(0, Math.abs(e.x - b.x) - b.chassis.length / 2), Math.max(0, Math.abs(e.y - b.y) - b.chassis.width / 2));
    expect(near).toBeLessThan(130 + 9 + 1);
    expect(near).toBeGreaterThan(100);
  });

  it('a mount never fires on what is outside its own part of the circle', () => {
    const w = world('class2', true);
    const b = w.behemoth;
    const e = parked(w, b.x + 300, b.y + 40);
    // A drone 60 straight off its bow: the bow's mount and the two at its shoulders bear; the rest never do.
    const dr = drone(w, e.x + 60, e.y);
    const log = steps(w, 180, [], () => {
      dr.x = e.x + 60;
      dr.y = e.y;
    });
    const guns = new Set(rounds(log, e).map((r) => r.gun));
    expect(guns.has(0)).toBe(true);
    for (const g of guns) expect([0, 1, 7]).toContain(g);
    // And with nothing in its arc a mount rests on its own bearing.
    expect(deg(angleDiff(e.heading, e.guns[4]!.turret))).toBeCloseTo(180, 0);
  });

  it('turns its hull steadily while the hull is in reach, so more of its mounts fire on it than without the turn, none faster than its reload', { timeout: 10_000 }, () => {
    expect(DEF.spin).toBeGreaterThan(0);
    const fight = (spin: number) => {
      const w = world();
      const b = w.behemoth;
      // Kept 70 off the hull's side, level with its middle, as the hull drives on.
      const e = parked(w, b.x, b.y + 70, 0, spin);
      e.hp = 1e6;
      const headings: number[] = [];
      const fired: { gun: number; t: number; angle: number; heading: number }[] = [];
      for (let i = 0; i < 60 * 8; i++) {
        const step = steps(w, 1, [], () => {
          e.x = b.x;
          e.y = b.y + 70;
        });
        for (const r of rounds(step, e)) fired.push({ ...r, t: i / 60, heading: e.heading });
        headings.push(e.heading);
      }
      return { headings, fired };
    };
    const still = fight(0);
    const turning = fight(DEF.spin!);
    // Without the turn its bow never moves; with it, it goes round at its rate.
    expect(new Set(still.headings).size).toBe(1);
    let turned = 0;
    for (let i = 1; i < turning.headings.length; i++) turned += angleDiff(turning.headings[i - 1]!, turning.headings[i]!);
    expect(deg(turned)).toBeCloseTo(DEF.spin! * 8, -1);
    // More of its mounts open on the hull, and more volleys reach it.
    const mounts = (f: typeof still.fired) => new Set(f.map((r) => r.gun)).size;
    const volleys = (f: typeof still.fired) => f.filter((r, i) => !f.slice(0, i).some((o) => o.gun === r.gun && r.t - o.t < 0.5)).length;
    expect(mounts(turning.fired)).toBeGreaterThan(mounts(still.fired));
    expect(mounts(turning.fired)).toBe(8);
    expect(volleys(turning.fired)).toBeGreaterThan(volleys(still.fired));
    // Each mount still waits out its own reload between volleys, and fires only inside its own part of the circle.
    for (const [gun, t] of DEF.turrets!.entries()) {
      const starts = turning.fired.filter((r) => r.gun === gun).filter((r, i, all) => i === 0 || r.t - all[i - 1]!.t > 0.5);
      for (let i = 1; i < starts.length; i++) expect(starts[i]!.t - starts[i - 1]!.t, `mount ${gun}`).toBeGreaterThanOrEqual(WEAPONS[t.weapon].reload * 0.85 - 1e-6);
    }
    for (const r of turning.fired) {
      const t = DEF.turrets![r.gun]!;
      expect(Math.abs(deg(angleDiff(r.heading + (t.arc!.at * Math.PI) / 180, r.angle))), `mount ${r.gun}`).toBeLessThanOrEqual(t.arc!.half + 10);
    }
  });

  it('turning, its mounts still each go for their own: the hull off one side and a drone off the other, together', { timeout: 10_000 }, () => {
    const w = world('class2', true);
    const b = w.behemoth;
    const e = parked(w, b.x + 150, b.y, Math.PI, DEF.spin!);
    e.hp = 1e6;
    const dr = drone(w, e.x + 60, e.y);
    const at = { hull: 0, drone: 0, other: 0 };
    for (let i = 0; i < 60 * 4; i++) {
      for (const r of rounds(
        steps(w, 1, [], () => {
          e.x = b.x + 150;
          dr.x = e.x + 60;
          dr.y = e.y;
        }),
        e,
      )) {
        at[Math.abs(angleDiff(r.angle, Math.PI)) < 0.6 ? 'hull' : Math.abs(angleDiff(r.angle, 0)) < 0.6 ? 'drone' : 'other']++;
      }
    }
    expect(at.hull).toBeGreaterThan(0);
    expect(at.drone).toBeGreaterThan(0);
    expect(at.other).toBe(0);
  });

  it('with nothing in reach it goes and sits exactly as with the rate at 0: it turns to its course, and holds still once there', { timeout: 10_000 }, () => {
    const go = (spin: number) => {
      const w = world();
      const b = w.behemoth;
      // Far ahead of the hull, out of its reach: it makes for the hull's line and sits.
      const e = spawnEnemy(w, 'hedgehog', b.x + 420, b.y + 24);
      e.def = { ...e.def, spin };
      const track: number[] = [];
      for (let i = 0; i < 60 * 5; i++) {
        steps(w, 1);
        track.push(e.x, e.y, e.heading);
      }
      return { track, speed: Math.hypot(e.vx, e.vy) };
    };
    const turning = go(DEF.spin!);
    expect(turning.track).toEqual(go(0).track);
    expect(turning.speed).toBeLessThan(4);
    expect(new Set(turning.track.filter((_, i) => i % 3 === 2).slice(-30)).size).toBe(1);
  });

  it('turns as it plods after the hull with the hull in reach; with the rate at 0 it goes nose first, as before', { timeout: 10_000 }, () => {
    const chase = (spin: number) => {
      const w = world();
      const b = w.behemoth;
      const e = spawnEnemy(w, 'hedgehog', b.x - b.chassis.length / 2 - 40, b.y);
      e.def = { ...e.def, spin };
      e.hp = 1e6;
      e.heading = 0;
      let turned = 0;
      for (let i = 0; i < 60; i++) {
        const h = e.heading;
        steps(w, 1, [], () => {
          // Kept just behind the hull's tail, in reach of it, as it plods after it.
          e.x = Math.max(e.x, b.x - b.chassis.length / 2 - 40);
        });
        turned += angleDiff(h, e.heading);
      }
      return deg(turned);
    };
    expect(chase(DEF.spin!)).toBeGreaterThan(DEF.spin! * 0.9);
    expect(Math.abs(chase(0))).toBeLessThan(5);
  });

  it('makes for the hull’s line ahead and sits there', { timeout: 10_000 }, () => {
    const w = world();
    const b = w.behemoth;
    const e = spawnEnemy(w, 'hedgehog', b.x + 330, b.y + 30);
    e.def = { ...e.def, turrets: [] };
    e.guns = [];
    steps(w, 60 * 5);
    expect(Math.abs(e.y - b.y)).toBeLessThan(12);
    expect(Math.hypot(e.vx, e.vy)).toBeLessThan(2);
  });

  it('passed, it turns and plods after the hull, and is left behind', { timeout: 20_000 }, () => {
    const w = world();
    const b = w.behemoth;
    const e = spawnEnemy(w, 'hedgehog', b.x + 50, b.y + 70);
    e.def = { ...e.def, turrets: [] };
    e.guns = [];
    steps(w, 60 * 4);
    expect(e.x).toBeLessThan(b.x - b.chassis.length / 2);
    expect(e.vx).toBeGreaterThan(0);
    let gone = false;
    for (let i = 0; i < 60 * 40 && !gone; i++) {
      steps(w, 1);
      gone = !w.enemies.includes(e);
    }
    expect(gone).toBe(true);
    expect(e.alive).toBe(true);
  });

  it('no turret built before it has an arc or goes for the nearest: theirs lay as they did', () => {
    for (const def of Object.values(ENEMIES)) {
      if (def.id === 'hedgehog') continue;
      for (const t of def.turrets ?? []) {
        expect(t.arc, def.id).toBeUndefined();
        expect(t.target, def.id).not.toBe('nearest');
      }
    }
  });

  it('armored fist, the entrenched, and combined arms field it, in every biome; raiders and long guns never', () => {
    const fields = ['armoredFist', 'entrenched', 'combined'];
    for (const doctrine of DOCTRINE_IDS) {
      for (const biome of Object.keys(BIOMES) as BiomeId[]) {
        const weight = encounterMix(doctrine, biome, null).hedgehog ?? 0;
        expect(weight > 0, `${doctrine} ${biome}`).toBe(fields.includes(doctrine));
      }
    }
    expect(DEF.notFirst).toBeUndefined();
    expect(DEF.threat).toBe(3);
  });

  it('is in the dev pickers and the dev spawn', () => {
    expect(MIX_UNITS).toContain('hedgehog');
    expect(ALL_UNITS).toContain('hedgehog');
    const w = world();
    for (const side of ['ahead', 'behind', 'left', 'right', 'near', 'auto'] as const) expect(devSpawn(w, 'hedgehog', side), side).not.toBeNull();
  });

  it('its popup is made once, the first time one is ever met', () => {
    const w = world();
    w.discovered = [];
    const b = w.behemoth;
    parked(w, b.x + 200, b.y + 60);
    parked(w, b.x + 220, b.y - 60);
    const log = steps(w, 60);
    const calls = log.filter((ev) => ev.type === 'sighted' && ev.enemy === 'hedgehog');
    expect(calls).toHaveLength(1);
    expect(DEF.callout!.text).toBe('Hedgehogs\nGuns on every side. Stay out of their reach.');
    expect(DEF.name).toBe('Hedgehog');
  });
});
