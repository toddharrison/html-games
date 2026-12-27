import { describe, expect, it } from 'vitest';
import type { EnemyId } from '../../src/content/enemies';
import { TRAILER_MODULES, type HunterBayModule, type ModuleId, type SentinelBayModule } from '../../src/content/trailer';
import { WEAPONS, type WeaponId } from '../../src/content/weapons';
import { damageComponent, IDLE_COMMAND, type PlayerCommand } from '../../src/sim/behemoth';
import { devMissileSalvo, devSpawn } from '../../src/sim/dev';
import { stepDrones } from '../../src/sim/drones';
import type { Drone, Enemy, Projectile } from '../../src/sim/entities';
import { damageMultiplier } from '../../src/sim/projectiles';
import { newRun } from '../../src/sim/run';
import { spawnProjectile } from '../../src/sim/weapons';
import { createWorld, stepWorld, type World } from '../../src/sim/world';

const S = TRAILER_MODULES.sentinelBay as SentinelBayModule;
const H = TRAILER_MODULES.hunterBay as HunterBayModule;
const LASER = WEAPONS[S.gun];
const GUN = WEAPONS[H.gun];
const OPTS = { seed: 1, frameWidth: 480, fieldRows: 21 };
const DT = 1 / 60;

/**
 * A Behemoth towing these bays, no spawns, no enemies, enemies frozen (they hold fire), and only
 * the drones' own key on: the hull's point defense is taken off, so what's stopped is the sentinels'.
 */
function world(bays: (ModuleId | null)[], keys: number[] = [2, 3]): World {
  const w = createWorld({ ...OPTS, behemoth: newRun(1, 'class2', ['trailer'], {}, bays).behemoth });
  w.encounter.off = true;
  w.enemies.length = 0;
  w.dev.frozen = true;
  for (const h of w.behemoth.hardpoints) if (h.weapon?.projectile.kind === 'intercept') h.weapon = null;
  w.behemoth.autoEnabled.fill(false);
  for (const k of keys) w.behemoth.autoEnabled[k - 1] = true;
  return w;
}

function steps(w: World, n: number, cmd: Partial<PlayerCommand> = {}) {
  for (let i = 0; i < n; i++) stepWorld(w, { ...IDLE_COMMAND, aimX: w.behemoth.x + 200, aimY: w.behemoth.y, ...cmd });
}

const events = (w: World, type: string) => w.events.filter((e) => e.type === type);
const bay = (w: World) => w.behemoth.trailer!.bays[0]!;

/** An enemy round of `weapon` at (x, y), flying at the hull. */
function incoming(w: World, weapon: WeaponId, x: number, y: number): Projectile {
  const b = w.behemoth;
  const q = spawnProjectile(w, 'enemy', WEAPONS[weapon], x, y, Math.atan2(b.y - y, b.x - x), { rng: w.droneRng });
  w.events.length = 0;
  return q;
}

/** A unit of `id` this far ahead of the hull and `dy` across (clear of its path), holding still. */
function unit(w: World, id: EnemyId, ahead: number, dy = 60): Enemy {
  const e = devSpawn(w, id, 'near')!;
  e.x = w.behemoth.x + ahead;
  e.y = w.behemoth.y + dy;
  e.vx = e.vy = 0;
  return e;
}

describe('sentinels', () => {
  it('stay docked with nothing to stop; launch for an incoming missile and circle the hull and trailer', () => {
    const w = world(['sentinelBay']);
    steps(w, 120);
    expect(w.drones).toHaveLength(0);
    devMissileSalvo(w, 1);
    steps(w, 1);
    expect(w.drones).toHaveLength(S.drones);
    expect(w.drones.every((d) => d.task === 'guard')).toBe(true);
    // Out on the circle: about `orbit` out from the spine between hull and trailer, opposite each other.
    w.projectiles.length = 0;
    steps(w, 90);
    const b = w.behemoth;
    const t = b.trailer!;
    const spine = (d: Drone) => {
      // Distance from the segment between the trailer's middle and the hull's.
      const ax = t.x, ay = t.y, bx = b.x, by = b.y;
      const k = Math.max(0, Math.min(1, ((d.x - ax) * (bx - ax) + (d.y - ay) * (by - ay)) / ((bx - ax) ** 2 + (by - ay) ** 2)));
      return Math.hypot(d.x - (ax + k * (bx - ax)), d.y - (ay + k * (by - ay)));
    };
    for (const d of w.drones) {
      expect(spine(d)).toBeGreaterThan(S.orbit * 0.7);
      expect(spine(d)).toBeLessThan(S.orbit * 1.3);
    }
    const [d0, d1] = w.drones;
    expect(Math.hypot(d0!.x - d1!.x, d0!.y - d1!.y)).toBeGreaterThan(S.orbit * 1.5);
    // Going round.
    const before = { x: d0!.x - b.x, y: d0!.y - b.y };
    steps(w, 60);
    expect(Math.hypot(d0!.x - b.x - before.x, d0!.y - b.y - before.y)).toBeGreaterThan(10);
  });

  it('stop missiles and shells at their odds, missiles first; the railway gun shell is left alone', () => {
    const spec = LASER.projectile;
    if (spec.kind !== 'intercept') throw new Error('the sentinel laser intercepts');
    expect(spec).toMatchObject({ range: 60, chance: { missile: 0.6, shell: 0.35 } });
    expect(LASER.reload).toBe(0.8);
    const w = world(['sentinelBay']);
    // Something in view keeps them out.
    unit(w, 'infantry', 200);
    devMissileSalvo(w, 1);
    steps(w, 60);
    w.projectiles.length = 0;
    const [d, other] = w.drones;
    other!.cooldown = 1e9;
    const b = w.behemoth;
    // A round 25 out from the drone, on the far side from the hull, flying at the hull.
    const near = (weapon: WeaponId, off = 25) => {
      const a = Math.atan2(d!.y - b.y, d!.x - b.x);
      return incoming(w, weapon, d!.x + Math.cos(a) * off, d!.y + Math.sin(a) * off);
    };
    const shots = (weapon: WeaponId) => {
      let tried = 0;
      let downed = 0;
      for (let i = 0; i < 400; i++) {
        w.projectiles.length = 0;
        const q = near(weapon);
        d!.cooldown = 0;
        b.power.stored = b.power.max;
        stepDrones(w, DT);
        if (events(w, 'intercept').length) tried++;
        if (!q.alive) downed++;
      }
      return { tried, downed };
    };
    const missile = shots('launcherMissiles');
    expect(missile.tried).toBe(400);
    expect(missile.downed / 400).toBeGreaterThan(0.6 - 0.08);
    expect(missile.downed / 400).toBeLessThan(0.6 + 0.08);
    const shell = shots('heavyTankGun');
    expect(shell.tried).toBe(400);
    expect(shell.downed / 400).toBeGreaterThan(0.35 - 0.08);
    expect(shell.downed / 400).toBeLessThan(0.35 + 0.08);
    expect(shots('railwayGunShell').tried).toBe(0);
    expect(shots('walkerGuns').tried).toBe(400); // a shell, like the tank's
    // Bullets are too small to shoot down (none of the enemy's direct guns fire them, so build one).
    w.projectiles.length = 0;
    const bullet = near('heavyTankGun');
    bullet.kind = 'bullet';
    d!.cooldown = 0;
    stepDrones(w, DT);
    expect(events(w, 'intercept')).toHaveLength(0);
    // Out of its reach: left alone.
    w.projectiles.length = 0;
    near('launcherMissiles', spec.range + 15);
    d!.cooldown = 0;
    stepDrones(w, DT);
    expect(events(w, 'intercept')).toHaveLength(0);

    // A shell nearer than a missile: the missile goes first.
    w.projectiles.length = 0;
    near('heavyTankGun', 10);
    const m = near('launcherMissiles', 40);
    d!.cooldown = 0;
    w.events.length = 0;
    stepDrones(w, DT);
    const ev = events(w, 'intercept')[0];
    expect(ev).toMatchObject({ weapon: 'sentinelLaser', x: m.x, y: m.y });
    // One shot, then the reload.
    w.events.length = 0;
    stepDrones(w, DT);
    expect(events(w, 'intercept')).toHaveLength(0);
  });

  it('draw power while out and a little more for each intercept', () => {
    const run = (key: boolean) => {
      const w = world(['sentinelBay'], key ? [2] : []);
      const b = w.behemoth;
      b.chassis = { ...b.chassis, reactor: { ...b.chassis.reactor, output: 0 } };
      unit(w, 'infantry', 120);
      steps(w, 30);
      b.power.stored = 50;
      steps(w, 60);
      return { stored: b.power.stored, out: w.drones.length };
    };
    const on = run(true);
    const off = run(false);
    expect(on.out).toBe(S.drones);
    expect(off.out).toBe(0);
    expect(off.stored - on.stored).toBeCloseTo(S.drones * S.power, 1);

    const w = world(['sentinelBay']);
    devMissileSalvo(w, 1);
    steps(w, 60);
    w.projectiles.length = 0;
    const [d, other] = w.drones;
    other!.cooldown = 1e9;
    const b = w.behemoth;
    b.power.stored = 20;
    incoming(w, 'launcherMissiles', d!.x + 10, d!.y);
    d!.cooldown = 0;
    stepDrones(w, DT);
    expect(events(w, 'intercept')).toHaveLength(1);
    expect(20 - b.power.stored).toBeCloseTo((LASER.power ?? 0) + S.drones * S.power * DT, 6);
  });

  it('with the capacitor dry they circle and hold fire', () => {
    const w = world(['sentinelBay']);
    const b = w.behemoth;
    b.chassis = { ...b.chassis, reactor: { ...b.chassis.reactor, output: 0 } };
    b.power.stored = 0;
    devMissileSalvo(w, 4);
    let shots = 0;
    for (let i = 0; i < 120; i++) {
      steps(w, 1);
      shots += events(w, 'intercept').length;
      w.events.length = 0;
    }
    expect(w.drones).toHaveLength(S.drones);
    expect(w.drones.every((d) => d.task === 'guard')).toBe(true);
    expect(shots).toBe(0);
  });

  it('key 2 sends them home and keeps them there; on again, they launch', () => {
    const w = world(['sentinelBay']);
    unit(w, 'infantry', 120);
    steps(w, 30);
    expect(w.drones).toHaveLength(S.drones);
    steps(w, 1, { toggleAuto: 2 });
    expect(w.drones.every((d) => d.task === 'return')).toBe(true);
    steps(w, 60 * 3);
    expect(w.drones).toHaveLength(0);
    devMissileSalvo(w, 2);
    steps(w, 60);
    expect(w.drones).toHaveLength(0);
    steps(w, 1, { toggleAuto: 2 });
    expect(w.drones).toHaveLength(S.drones);
  });

  it('go home after a while with nothing to do', () => {
    const w = world(['sentinelBay']);
    devMissileSalvo(w, 1);
    steps(w, 2);
    w.projectiles.length = 0;
    steps(w, 60 * (S.idle - 1));
    expect(w.drones).toHaveLength(S.drones);
    steps(w, 60 * 4);
    expect(w.drones).toHaveLength(0);
    expect(bay(w).loads).toBe(S.drones);
  });
});

describe('hunters', () => {
  it('go for the nearest unit in reach of the hull that they have a clear line to', () => {
    const w = world(['hunterBay']);
    const far = unit(w, 'infantry', 150, -60);
    const near = unit(w, 'infantry', 90, 60);
    // (A unit put down is hidden until the next step looks for it.)
    steps(w, 2);
    expect(w.drones).toHaveLength(H.drones);
    expect(w.drones.every((d) => d.targetId === near.id)).toBe(true);
    // The nearer one behind cover (from the hull): the other.
    const w2 = world(['hunterBay']);
    const far2 = unit(w2, 'infantry', 150, -60);
    const near2 = unit(w2, 'infantry', 90, 60);
    const blocked = w2.terrain.lineBlocked.bind(w2.terrain);
    w2.terrain.lineBlocked = (x0, y0, x1, y1) => (x1 === near2.x && y1 === near2.y) || blocked(x0, y0, x1, y1);
    steps(w2, 2);
    expect(w2.drones.every((d) => d.targetId === far2.id)).toBe(true);
    // Nothing in reach: they stay in.
    const w3 = world(['hunterBay']);
    unit(w3, 'infantry', H.reach + 40);
    steps(w3, 60);
    expect(w3.drones).toHaveLength(0);
    expect(far.alive).toBe(true);
  });

  it('circle their prey and shoot it with bursts that hit like any round: 4 a burst, ×1.3 vs troops, ×0.5 vs heavy armor', () => {
    const spec = GUN.projectile;
    if (spec.kind !== 'bullet') throw new Error('the hunter gun fires bullets');
    expect(spec.damage * damageMultiplier(spec, 'infantry')).toBeCloseTo(5.2);
    expect(spec.damage * damageMultiplier(spec, 'light')).toBeCloseTo(4);
    expect(spec.damage * damageMultiplier(spec, 'heavy')).toBeCloseTo(2);
    expect(GUN.reload).toBe(0.5);
    const w = world(['hunterBay']);
    const e = unit(w, 'infantry', 120);
    e.hp = 1e6;
    const hits: number[] = [];
    w.probe = (_, s, dealt) => {
      if (s === spec) hits.push(dealt);
    };
    let fired = 0;
    let close = 0;
    for (let i = 0; i < 60 * 6; i++) {
      steps(w, 1);
      fired += w.events.filter((ev) => ev.type === 'fire' && ev.weapon === 'hunterGun').length;
      w.events.length = 0;
      if (i > 60 * 2) close += w.drones.filter((d) => Math.abs(Math.hypot(d.x - e.x, d.y - e.y) - H.orbit) < 8).length;
    }
    // Both on their circle round it most of the time, a burst every half second each.
    expect(close / (H.drones * (60 * 4 - 1))).toBeGreaterThan(0.8);
    expect(fired).toBeGreaterThan(H.drones * 9);
    expect(hits.length).toBeGreaterThan(fired * 0.7);
    for (const h of hits) expect(h).toBeCloseTo(5.2);
  });

  it('from a hull on legs, go out for and fire at a unit behind low cover, as their rounds pass over it (SPEC §5.5)', () => {
    /** Hunters after an infantry squad walled in on every side, for 4 s: what they fired and hit. */
    const walledIn = (legs: boolean) => {
      const w = world(['hunterBay']);
      if (legs) w.behemoth.chassis = { ...w.behemoth.chassis, drive: { ...w.behemoth.chassis.drive, kind: 'legs' } };
      const e = unit(w, 'infantry', 120);
      e.hp = 1e6;
      const ts = w.terrain.tileSize;
      const [c, r] = [Math.floor(e.x / ts), Math.floor(e.y / ts)];
      for (let dc = -1; dc <= 1; dc++)
        for (let dr = -1; dr <= 1; dr++) {
          const t = w.terrain.tile(c + dc, r + dr)!;
          t.mat = dc === 0 && dr === 0 ? 'ground' : 'wall';
          t.state = 'intact';
          t.art = undefined;
        }
      let hits = 0;
      w.probe = (_, s) => {
        if (s === GUN.projectile) hits++;
      };
      let fired = 0;
      for (let i = 0; i < 60 * 4; i++) {
        steps(w, 1);
        fired += events(w, 'fire').filter((ev) => ev.type === 'fire' && ev.weapon === 'hunterGun').length;
        w.events.length = 0;
      }
      return { fired, hits };
    };
    expect(walledIn(false)).toEqual({ fired: 0, hits: 0 });
    const legged = walledIn(true);
    expect(legged.fired).toBeGreaterThan(H.drones * 4);
    expect(legged.hits).toBeGreaterThan(legged.fired * 0.7);
  });

  it('move on when it dies', () => {
    const w = world(['hunterBay']);
    const a = unit(w, 'infantry', 80, 60);
    const c = unit(w, 'infantry', 140, -60);
    steps(w, 30);
    expect(w.drones.every((d) => d.targetId === a.id)).toBe(true);
    a.alive = false;
    steps(w, 1);
    expect(w.drones.every((d) => d.targetId === c.id && d.task === 'hunt')).toBe(true);
  });

  it('come home after 12 bursts, take 3 s to rearm from the store, and go out again; an empty store keeps them home', () => {
    const w = world(['hunterBay']);
    bay(w).loads = 1;
    const e = unit(w, 'heavyTank', 120);
    e.hp = 1e6;
    let bursts = 0;
    let docked: number | null = null;
    let relaunched: number | null = null;
    for (let i = 0; i < 60 * 20 && relaunched === null; i++) {
      // It keeps pace beside the hull, so it stays in reach.
      e.x = w.behemoth.x + 80;
      e.vx = w.behemoth.vx;
      steps(w, 1);
      bursts += w.events.filter((ev) => ev.type === 'fire' && ev.weapon === 'hunterGun').length;
      w.events.length = 0;
      if (docked === null && bursts > 0 && w.drones.length === 0) docked = w.time;
      if (docked !== null && w.drones.length > 0) relaunched = w.time;
    }
    expect(docked).not.toBeNull();
    expect(bay(w).magazines).toBe(H.magazines - 1);
    expect(relaunched! - docked!).toBeCloseTo(H.rearm, 1);
    // Out again with a fresh magazine; the first spent before it docked.
    expect(w.drones[0]!.bursts).toBe(H.bursts);
    expect(bursts).toBe(H.bursts);

    // The last magazine: spent, home, and in to stay.
    const last = world(['hunterBay']);
    bay(last).loads = 1;
    bay(last).magazines = 1;
    const e2 = unit(last, 'heavyTank', 120);
    e2.hp = 1e6;
    steps(last, 60 * 15);
    expect(last.drones).toHaveLength(0);
    expect(bay(last).magazines).toBe(0);
    expect(bay(last).loads).toBe(1);
    const none = world(['hunterBay']);
    bay(none).magazines = 0;
    unit(none, 'infantry', 100);
    steps(none, 60);
    expect(none.drones).toHaveLength(0);
  });

  it('key 3 sends them home and keeps them there', () => {
    const w = world(['hunterBay']);
    const e = unit(w, 'heavyTank', 100);
    e.hp = 1e6;
    steps(w, 30);
    expect(w.drones).toHaveLength(H.drones);
    steps(w, 1, { toggleAuto: 3 });
    steps(w, 60 * 4);
    expect(w.drones).toHaveLength(0);
    expect(bay(w).loads).toBe(H.drones);
    steps(w, 1, { toggleAuto: 3 });
    expect(w.drones).toHaveLength(H.drones);
  });
});

describe('combat drones under fire', () => {
  /** Sentinels out on their circle. */
  function guarding(): World {
    const w = world(['sentinelBay']);
    unit(w, 'infantry', 200);
    steps(w, 90);
    return w;
  }

  it("an enemy round or an enemy shell's burst that reaches one kills it", () => {
    const w = guarding();
    const d = w.drones[0]!;
    // Head-on, from just outside it, keeping pace with it.
    const spec = WEAPONS.heavyTankGun.projectile;
    if (spec.kind !== 'shell') throw new Error('a shell');
    const q = spawnProjectile(w, 'enemy', WEAPONS.heavyTankGun, d.x + 12, d.y, Math.PI);
    q.vx += w.behemoth.vx;
    w.events.length = 0;
    steps(w, 6);
    expect(events(w, 'droneLost')).toHaveLength(1);
    expect(bay(w).loads).toBe(S.drones - 1);

    // An artillery shell coming down beside the other.
    const o = w.drones[0]!;
    const shell = spawnProjectile(w, 'enemy', WEAPONS.batteryShells, o.x + 6, o.y, 0, { fuse: 0 });
    shell.vx = shell.vy = 0;
    w.events.length = 0;
    steps(w, 2);
    expect(events(w, 'droneLost')).toHaveLength(1);
    expect(bay(w).loads).toBe(S.drones - 2);
  });

  it("the Behemoth's own rounds and blasts pass them by", () => {
    const w = guarding();
    const d = w.drones[0]!;
    // A high-explosive shell bursting on it, and a bullet through it.
    spawnProjectile(w, 'player', WEAPONS.heavyCannon, d.x, d.y, 0, { fuse: 0.1 });
    spawnProjectile(w, 'player', WEAPONS.apGuns, d.x - 10, d.y, 0);
    w.events.length = 0;
    steps(w, 10);
    expect(events(w, 'explosion').length).toBeGreaterThan(0);
    expect(events(w, 'droneLost')).toHaveLength(0);
    expect(w.drones.every((x) => x.hp === S.droneHp)).toBe(true);
  });

  it('a wrecked bay takes its drones, out or docked; a hunter lost takes its magazine', () => {
    const w = guarding();
    damageComponent(w.behemoth, 'bay0', 999, w.events, 'none');
    steps(w, 1);
    expect(w.drones).toHaveLength(0);
    expect(bay(w).loads).toBe(0);

    const h = world(['hunterBay']);
    const e = unit(h, 'heavyTank', 100);
    e.hp = 1e6;
    steps(h, 30);
    const d = h.drones[0]!;
    const mags = bay(h).magazines;
    spawnProjectile(h, 'enemy', WEAPONS.heavyTankGun, d.x, d.y, 0).vx = 0;
    steps(h, 1);
    expect(bay(h).loads).toBe(H.drones - 1);
    expect(bay(h).magazines).toBe(mags - 1);
  });
});

describe('battles without the combat drones', () => {
  // The battle's main stream after 90 s, pinned: none of the combat drones' randomness may come from
  // it. Re-pin only for a deliberate change to the sim. Driven by a fixed command (straight on at
  // cruise, the main guns firing straight ahead), not the autopilot, so a change to the bot can't
  // move it (Dec 9: it was the autopilot's, re-pinned each time the bot changed). Fought without
  // sappers, Hedgehogs, or Scorchers (the mix as it was before them), so it also pins that a battle with none plays as it did.
  function battle(bays: ModuleId[] | null) {
    const run = bays ? newRun(7, 'class2', ['trailer'], {}, bays) : newRun(7);
    const opts = { seed: 7, frameWidth: 324, fieldRows: 21, behemoth: run.behemoth, threat: 9 };
    const { sappers: _, hedgehog: _h, scorcher: _s, ...mix } = createWorld(opts).mix;
    const w = createWorld({ ...opts, mix });
    let flew = 0;
    for (let i = 0; i < 60 * 90 && !w.behemoth.destroyed; i++) {
      stepWorld(w, { ...IDLE_COMMAND, aimX: w.behemoth.x + 200, aimY: w.behemoth.y, fireMain: true });
      flew += w.drones.length;
    }
    return { rng: w.rng.state, tick: w.tick, kills: w.stats.kills, x: Math.round(w.behemoth.x * 1000), flew };
  }

  it('play out as they did, a repair drone bay included', () => {
    expect(battle(null)).toEqual({ rng: 1782687218, tick: 5400, kills: 13, x: 2855684, flew: 0 });
    expect(battle(['droneBay', 'ammoBunker'])).toEqual({ rng: 1639652224, tick: 5400, kills: 13, x: 2953448, flew: 2158 });
  }, 15000);
});
