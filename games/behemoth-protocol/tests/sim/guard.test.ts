import { afterEach, describe, expect, it } from 'vitest';
import { ENEMIES, type EnemyId } from '../../src/content/enemies';
import { GUARD } from '../../src/content/tuning';
import { WEAPONS } from '../../src/content/weapons';
import { IDLE_COMMAND } from '../../src/sim/behemoth';
import { battleForces, createEncounter, planDefenders, stepEncounter, type DefenderPost } from '../../src/sim/encounter';
import { destroyEnemy, spawnEnemy } from '../../src/sim/enemies';
import type { Enemy, Projectile } from '../../src/sim/entities';
import type { SimEvent } from '../../src/sim/events';
import { angleDiff } from '../../src/sim/math';
import { postGuard, type ObjectiveSpec } from '../../src/sim/objective';
import { cheapest } from '../../src/sim/spawner';
import { stepEnemyPointDefense } from '../../src/sim/weapons';
import { createWorld, stepWorld, type World } from '../../src/sim/world';
import { demoCommand } from '../../src/input/demoBot';
import { hush } from './hush';

const OPTS = { frameWidth: 324, fieldRows: 21 };
const TRUCK = ENEMIES[GUARD.unit];
const BUILT = { battery: GUARD.battery.chance, wall: GUARD.wall.chance, objective: GUARD.wall.objective };

afterEach(() => {
  GUARD.battery.chance = BUILT.battery;
  GUARD.wall.chance = BUILT.wall;
  GUARD.wall.objective = BUILT.objective;
});

/** A quiet field (no posts, no waves), levelled to open ground, with a Behemoth that can't break or shoot. */
function world(seed = 1): World {
  const w = createWorld({ ...OPTS, seed });
  w.encounter.off = true;
  const b = w.behemoth;
  b.reactor.hp = b.reactor.max = 1e9;
  b.treads.hp = b.treads.max = 1e9;
  for (const z of Object.values(b.armor)) z.hp = z.max = 1e9;
  hush(w);
  for (let c = 0; c < 200; c++) {
    for (let r = 0; r < w.terrain.rows; r++) {
      const t = w.terrain.tile(c, r);
      if (t) Object.assign(t, { mat: 'ground', state: 'intact', hp: 0 });
    }
  }
  return w;
}

function run(w: World, n: number, events: SimEvent[] = []): SimEvent[] {
  for (let i = 0; i < n; i++) {
    stepWorld(w, { ...IDLE_COMMAND, aimX: w.behemoth.x + 200, aimY: w.behemoth.y });
    events.push(...w.events);
    w.events.length = 0;
  }
  return events;
}

/** A battery ahead of the hull near a side of the field, with its guard posted. */
function guarded(w: World, ahead = 260): { battery: Enemy; truck: Enemy } {
  const b = w.behemoth;
  const battery = spawnEnemy(w, 'artillery', b.x + ahead, 40);
  battery.heading = battery.turret = Math.PI;
  return { battery, truck: postGuard(w, battery)! };
}

const cost = (units: readonly EnemyId[]) => units.reduce((sum, id) => sum + ENEMIES[id].threat, 0);
const guards = (posts: readonly DefenderPost[]) => posts.reduce((n, p) => n + (p.guards ?? 0), 0);
const batteries = (posts: readonly DefenderPost[]) => posts.reduce((n, p) => n + p.units.filter((id) => id === 'artillery').length, 0);
// The long guns without their mobile radars (SPEC §7.8), which a post also pays for: the guards alone here.
const LONG_GUNS = (({ mix, ...f }) => ({ ...f, mix: { ...mix, mobileRadar: 0 } }))(battleForces(12, 'longGuns', 'temperate', null));
const breach = (seed: number, spec: Partial<ObjectiveSpec> = {}) => createWorld({ ...OPTS, seed, objective: { mode: 'breach', strength: 'normal', ...spec } });
/** Steps a Breach battle until its wall's guns are placed; the truck on guard behind it, if any. */
function wallGuard(w: World): Enemy | undefined {
  w.encounter.posts = [];
  w.encounter.alert.next = 1e9;
  w.frame.left = w.objective.fortress!.x;
  run(w, 1);
  return w.enemies.find((e) => e.role?.kind === 'guard');
}

describe('gun trucks on guard: how often, and from the seed', () => {
  it('a battery in three, a wall in two, a sector objective\'s wall always (the tuning table)', () => {
    expect(GUARD.unit).toBe('gunTruck');
    expect(GUARD.battery.chance).toBeCloseTo(1 / 3);
    expect(GUARD.wall.chance).toBe(0.5);
    expect(GUARD.wall.objective).toBe(1);
  });

  it('the same seed guards the same batteries; about one battery in three has a truck', () => {
    expect(planDefenders(7, LONG_GUNS, 0, 5000)).toEqual(planDefenders(7, LONG_GUNS, 0, 5000));
    let posted = 0;
    let fielded = 0;
    for (let seed = 1; seed <= 300; seed++) {
      const posts = planDefenders(seed, LONG_GUNS, 0, 5000);
      posted += guards(posts);
      fielded += batteries(posts);
    }
    expect(fielded).toBeGreaterThan(500);
    // A truck the post can't pay for isn't posted, so a little under a third.
    expect(posted / fielded).toBeGreaterThan(0.25);
    expect(posted / fielded).toBeLessThan(0.36);
  });

  it('about one Breach wall in two has a truck behind it, the same one for the same seed; an objective\'s wall always', { timeout: 30_000 }, () => {
    let walls = 0;
    for (let seed = 1; seed <= 200; seed++) if (wallGuard(breach(seed))) walls++;
    expect(walls).toBeGreaterThan(80);
    expect(walls).toBeLessThan(120);
    // Seeds 1–3 have none (the baseline battles), 6 has one.
    for (const seed of [1, 2, 3]) expect(wallGuard(breach(seed))).toBeUndefined();
    expect(wallGuard(breach(6))).toBeDefined();
    for (let s = 1; s <= 6; s++) expect(wallGuard(breach(s, { strength: 'objective' }))).toBeDefined();
  });
});

describe('a gun truck on guard', () => {
  it('stands beyond the battery from the hull, holds there, and keeps its gun (laid astern) on the hull', () => {
    const w = world();
    const { battery, truck } = guarded(w);
    expect(truck.def).toBe(TRUCK);
    expect(truck.role?.kind).toBe('guard');
    run(w, 180);
    const b = w.behemoth;
    // On the line from the hull through the battery, just beyond it.
    const toBattery = Math.atan2(battery.y - b.y, battery.x - b.x);
    const toTruck = Math.atan2(truck.y - battery.y, truck.x - battery.x);
    expect(Math.abs(angleDiff(toBattery, toTruck))).toBeLessThan(0.35);
    expect(Math.hypot(truck.x - battery.x, truck.y - battery.y)).toBeLessThan(GUARD.role.behind + 8);
    // Its tail toward the hull, inside its gun's arc.
    const astern = truck.heading + Math.PI;
    expect(Math.abs(angleDiff(astern, Math.atan2(b.y - truck.y, b.x - truck.x)))).toBeLessThan((TRUCK.tailGun!.arc * Math.PI) / 180);
  });

  it('fires its twin gun at the hull in reach', () => {
    const w = world();
    const { truck } = guarded(w, 150);
    const fired = run(w, 300).filter((ev) => ev.type === 'fire' && ev.owner === 'enemy' && ev.weapon === TRUCK.weapon && Math.hypot(ev.x - truck.x, ev.y - truck.y) < 12);
    expect(fired.length).toBeGreaterThan(0);
  });

  it('its point defense takes on shells fired at the battery it guards', () => {
    const w = world();
    const { battery, truck } = guarded(w);
    run(w, 60);
    // Only the guard's gun answers.
    const b = w.behemoth;
    const d = Math.hypot(battery.x - b.x, battery.y - b.y);
    const ux = (battery.x - b.x) / d;
    const uy = (battery.y - b.y) / d;
    let tried = 0;
    for (let i = 0; i < 100; i++) {
      w.projectiles.length = 0;
      w.events.length = 0;
      truck.ai.pdReload = 0;
      // A shell 40 short of the battery, flying straight at it.
      w.projectiles.push({ ...({} as Projectile), id: 9000 + i, owner: 'player', weapon: WEAPONS.heavyCannon, kind: 'shell', alive: true, x: battery.x - ux * 40, y: battery.y - uy * 40, vx: ux * 300, vy: uy * 300, traveled: 0, fuse: 400 });
      stepEnemyPointDefense(w, 1 / 60);
      if (w.events.some((e) => e.type === 'intercept' && Math.hypot(e.x0 - truck.x, e.y0 - truck.y) < 1)) tried++;
    }
    expect(tried).toBe(100);
  });

  it('comes for the hull as a skirmisher once the battery is destroyed', () => {
    const w = world();
    const { battery, truck } = guarded(w);
    run(w, 30);
    destroyEnemy(w, battery, 'shot');
    run(w, 1);
    expect(truck.role?.kind).toBe('skirmisher');
    // For good, and closing on the hull.
    const before = Math.hypot(truck.x - w.behemoth.x, truck.y - w.behemoth.y);
    run(w, 240);
    expect(truck.role?.kind).toBe('skirmisher');
    expect(Math.hypot(truck.x - w.behemoth.x, truck.y - w.behemoth.y)).toBeLessThan(before);
  });

  it('and once the battery is left behind the hull', () => {
    const w = world();
    const { battery, truck } = guarded(w, 120);
    run(w, 1);
    expect(truck.role?.kind).toBe('guard');
    battery.x = w.behemoth.x - GUARD.role.leftBehind - 5;
    run(w, 1);
    expect(truck.role?.kind).toBe('skirmisher');
  });

  it('a Breach wall\'s stands behind the gun nearest the wall\'s middle, beyond it from the hull', () => {
    const w = breach(1, { guard: 'on' });
    const guns = w.objective.fortress!.guns;
    const ys = guns.map((g) => g.y);
    const mid = (Math.min(...ys) + Math.max(...ys)) / 2;
    const middle = [...guns].sort((a, c) => Math.abs(a.y - mid) - Math.abs(c.y - mid))[0]!;
    const truck = wallGuard(w)!;
    expect(truck).toBeDefined();
    expect(truck.x).toBeGreaterThan(middle.x);
    expect(truck.ai.anchor).toEqual({ x: middle.x, y: middle.y });
  });
});

describe('paid from the battle\'s threat', () => {
  it('a guarded post buys less: never more than it would have, with its leftover', () => {
    let dropped = 0;
    for (let seed = 1; seed <= 200; seed++) {
      GUARD.battery.chance = 0;
      const plain = planDefenders(seed, LONG_GUNS, 0, 5000);
      GUARD.battery.chance = 1;
      const posted = planDefenders(seed, LONG_GUNS, 0, 5000);
      expect(posted.map((p) => p.x)).toEqual(plain.map((p) => p.x));
      const floor = cheapest(LONG_GUNS.mix);
      posted.forEach((p, i) => {
        const q = plain[i]!;
        // The same draws, the batteries all kept, the last of the rest given up for the trucks.
        const others = (units: readonly EnemyId[]) => units.filter((id) => id !== 'artillery');
        expect(p.units.filter((id) => id === 'artillery')).toEqual(q.units.filter((id) => id === 'artillery'));
        expect(others(q.units).slice(0, others(p.units).length)).toEqual(others(p.units));
        // The post's share of the threat was under what it bought plus its cheapest unit.
        expect(cost(p.units) + (p.guards ?? 0) * TRUCK.threat).toBeLessThan(cost(q.units) + floor);
        if (p.units.length < q.units.length) dropped++;
      });
    }
    expect(dropped).toBeGreaterThan(0);
  });

  it("a wall's truck comes off the alert clock's waves", () => {
    const off = breach(1, { guard: 'off' });
    wallGuard(off);
    const on = breach(1, { guard: 'on' });
    wallGuard(on);
    expect(on.encounter.alert.queue).toBeCloseTo(off.encounter.alert.queue - TRUCK.threat);
  });
});

describe('practice: ?guard=on|off', () => {
  /** A post of one battery, reached at once. */
  function post(guard?: 'on' | 'off'): World {
    const w = world();
    if (guard) w.objective.guard = guard;
    w.encounter = createEncounter(1, { threat: 4, mix: { artillery: 1 }, postScale: 1, waveScale: 0 }, w.behemoth.x, w.exitX);
    w.frame.left = w.encounter.posts[0]!.x;
    stepEncounter(w, 1 / 60);
    return w;
  }
  const trucks = (w: World) => w.enemies.filter((e) => e.def.id === GUARD.unit);

  it('on: every battery and wall has one; off: none does', () => {
    GUARD.battery.chance = 0;
    expect(trucks(post())).toHaveLength(0);
    const on = post('on');
    expect(trucks(on)).toHaveLength(on.enemies.filter((e) => e.def.id === 'artillery').length);
    GUARD.battery.chance = 1;
    expect(trucks(post('off'))).toHaveLength(0);
    expect(wallGuard(breach(1, { guard: 'off', strength: 'objective' }))).toBeUndefined();
    GUARD.wall.chance = 0;
    expect(wallGuard(breach(1, { guard: 'on' }))).toBeDefined();
  });
});

describe('the rest stays as it was', () => {
  it("a Chase convoy's gun trucks ride with their haulers, never on guard, ?guard=on or not", () => {
    const w = createWorld({ ...OPTS, seed: 1, objective: { mode: 'chase', strength: 'strong', guard: 'on' } });
    const convoyTrucks = w.enemies.filter((e) => e.def.id === GUARD.unit);
    expect(convoyTrucks.length).toBeGreaterThan(0);
    for (const e of convoyTrucks) {
      expect(e.role).toBeUndefined();
      expect(e.ai.wardId).toBeDefined();
    }
  });

  it('with the chances at 0, a battle plays exactly as one with no guard bought', () => {
    // Seed 1's Breach has no guard on its wall and no battery in its posts.
    const fingerprint = () => {
      const w = createWorld({ ...OPTS, seed: 1, threat: 9, objective: { mode: 'breach', strength: 'normal' } });
      for (let i = 0; i < 90 * 60 && !w.behemoth.destroyed; i++) {
        stepWorld(w, demoCommand(w));
        w.events.length = 0;
      }
      expect(w.enemies.some((e) => e.role?.kind === 'guard')).toBe(false);
      return JSON.stringify([w.tick, w.stats.kills, w.behemoth.x, w.behemoth.y, w.enemies.map((e) => [e.def.id, e.alive, e.x, e.y, e.hp])]);
    };
    const asBuilt = fingerprint();
    GUARD.battery.chance = GUARD.wall.chance = GUARD.wall.objective = 0;
    expect(fingerprint()).toBe(asBuilt);
  }, 60_000);
});
