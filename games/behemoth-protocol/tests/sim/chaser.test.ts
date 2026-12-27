import { describe, expect, it } from 'vitest';
import { CHASSIS, type ChassisId } from '../../src/content/chassis';
import { ENEMIES, type EnemyId } from '../../src/content/enemies';
import { CHASER, CONDITION } from '../../src/content/tuning';
import { demoCommand } from '../../src/input/demoBot';
import { damageComponent, hullBox, IDLE_COMMAND, speedLimits, treadSets, type PlayerCommand } from '../../src/sim/behemoth';
import { fillTime, warn } from '../../src/sim/chaser';
import { devChaser, devChaserSetup, devSupplyLine, setInvulnerable } from '../../src/sim/dev';
import { endlessWorldOptions } from '../../src/sim/endless';
import { destroyEnemy, spawnEnemy } from '../../src/sim/enemies';
import type { Enemy } from '../../src/sim/entities';
import type { SimEvent } from '../../src/sim/events';
import { circleIntersectsBox } from '../../src/sim/math';
import { newRun } from '../../src/sim/run';
import { liveThreat } from '../../src/sim/spawner';
import { tailX } from '../../src/sim/ai/steer';
import { inFrame } from '../../src/sim/frame';
import { createWorld, stepWorld, type World } from '../../src/sim/world';

const OPTS = { seed: 1, frameWidth: 324, fieldRows: 21 };
const STEPS = 60;

/** Open ground from just behind the frame to well ahead of it, so nothing but the test slows the hull or the tank. */
function flatten(w: World): void {
  const ts = w.terrain.tileSize;
  const c0 = Math.max(0, Math.floor((w.frame.left - 260) / ts));
  const c1 = Math.floor((w.frame.left + w.frame.config.width + 400) / ts);
  for (let c = c0; c <= c1; c++) {
    for (let r = 0; r < w.terrain.rows; r++) {
      const t = w.terrain.tile(c, r);
      if (t && (t.mat !== 'ground' || t.state !== 'intact')) Object.assign(t, { mat: 'ground', state: 'intact', hp: 0 });
    }
  }
}

/** A quiet flat world: no defenders or waves, nothing firing by itself, the hull unhurt. */
function quiet(hull: ChassisId = 'class2', seed = 1): World {
  const w = createWorld({ ...OPTS, seed, behemoth: newRun(seed, hull).behemoth, battleLength: 1e6 });
  w.encounter.off = true;
  w.behemoth.autoEnabled.fill(false);
  setInvulnerable(w, true);
  flatten(w);
  return w;
}

const cmd = (w: World, throttle: PlayerCommand['throttle']): PlayerCommand => ({ ...IDLE_COMMAND, throttle, aimX: w.behemoth.x + 200, aimY: w.behemoth.y });

/** Steps `s` seconds at `throttle` (or as `drive` says), keeping the ground flat; returns the events. */
function run(w: World, s: number, throttle: PlayerCommand['throttle'] | ((w: World) => PlayerCommand) = 0): SimEvent[] {
  const log: SimEvent[] = [];
  for (let i = 0; i < Math.round(s * STEPS); i++) {
    if (i % 30 === 0) flatten(w);
    stepWorld(w, typeof throttle === 'function' ? throttle(w) : cmd(w, throttle));
    log.push(...w.events);
    w.events.length = 0;
  }
  return log;
}

const of = <T extends SimEvent['type']>(log: SimEvent[], type: T) => log.filter((e): e is Extract<SimEvent, { type: T }> => e.type === type);
const tank = (w: World): Enemy | undefined => w.enemies.find((e) => e.id === w.chaser.tank?.id);

/** Brake until the tank is on the field; returns it. */
function brought(w: World): Enemy {
  for (let i = 0; i < 40 * STEPS && !w.chaser.tank; i++) run(w, 1 / STEPS, -1);
  return tank(w)!;
}

describe('the brake count', () => {
  it('rises on the brake, falls twice as fast at present cruise or faster, and holds in between', () => {
    const w = quiet();
    run(w, 3, -1);
    expect(w.chaser.count).toBeCloseTo(3, 1);
    // Off the brake, still picking up speed: it holds.
    let held = 0;
    for (; w.behemoth.vx < speedLimits(w.behemoth).cruise * CHASER.atCruise; held++) run(w, 1 / STEPS, 0);
    expect(held).toBeGreaterThan(10);
    expect(w.chaser.count).toBeCloseTo(3, 1);
    run(w, 1, 0);
    expect(w.chaser.count).toBeCloseTo(1, 1);
    run(w, 2, 1);
    expect(w.chaser.count).toBe(0);
  });

  it('a short brake then cruise brings nothing (the grace)', () => {
    const w = quiet();
    const log = [...run(w, 5, -1), ...run(w, 30, 0), ...run(w, 5, -1), ...run(w, 30, 0)];
    expect(of(log, 'chaserWarning')).toHaveLength(0);
    expect(w.chaser.count).toBe(0);
  });

  it('a hull slow for anything but the brake adds nothing: worn treads, deep water, rams at minimum speed', () => {
    const worn = quiet();
    for (const t of treadSets(worn.behemoth)) t.integrity.hp = t.integrity.max * 0.05;
    expect(of(run(worn, 30, 0), 'chaserWarning')).toHaveLength(0);
    expect(worn.chaser.count).toBe(0);

    // A river's deep channel all the way: held to minimum speed, off the brake.
    const wet = quiet();
    const water = (w: World) => {
      const ts = w.terrain.tileSize;
      for (let c = Math.floor(w.behemoth.x / ts) - 6; c < Math.floor(w.behemoth.x / ts) + 30; c++) {
        for (let r = 0; r < w.terrain.rows; r++) Object.assign(w.terrain.tile(c, r)!, { mat: 'water', state: 'intact', hp: 0 });
      }
      return cmd(w, 0);
    };
    const log: SimEvent[] = [];
    for (let i = 0; i < 30 * STEPS; i++) {
      stepWorld(wet, water(wet));
      log.push(...wet.events);
      wet.events.length = 0;
    }
    expect(wet.behemoth.vx).toBeLessThan(speedLimits(wet.behemoth).cruise * 0.7);
    expect(of(log, 'chaserWarning')).toHaveLength(0);
    expect(wet.chaser.count).toBe(0);

    // Knocked back to minimum speed every step, as by one ram after another.
    const rammed = quiet();
    const knocked = (w: World) => {
      w.behemoth.vx = Math.min(w.behemoth.vx, speedLimits(w.behemoth).min);
      return cmd(w, 0);
    };
    expect(of(run(rammed, 30, knocked), 'chaserWarning')).toHaveLength(0);
    expect(rammed.chaser.count).toBe(0);
  });
});

describe('the warning and the tank', () => {
  it('fills at 10 s on the brake: the warning names a siege tank, and 5 s later one drives on at the foot of the frame behind the hull, front toward it, on ground it drives', () => {
    const w = quiet();
    const log = run(w, CHASER.fill - 0.1, -1);
    expect(of(log, 'chaserWarning')).toHaveLength(0);
    const warned = run(w, 0.2, -1);
    expect(of(warned, 'chaserWarning')).toEqual([{ type: 'chaserWarning', enemy: 'siegeTank' }]);
    expect(w.chaser.warning?.kind).toBe('siegeTank');
    expect(of(run(w, CHASER.warning - 0.2, -1), 'chaserArrived')).toHaveLength(0);
    const left = w.frame.left;
    const on = of(run(w, 0.3, -1), 'chaserArrived');
    expect(on).toHaveLength(1);
    expect(w.chaser.warning).toBeNull();
    const e = tank(w)!;
    expect(e.def.id).toBe('siegeTank');
    expect(e.chaser).toBe(true);
    expect(on[0]!.x).toBeGreaterThan(left - CHASER.enterBelow - 5);
    expect(on[0]!.x).toBeLessThan(w.frame.left);
    expect(Math.abs(on[0]!.y - w.behemoth.y)).toBeLessThan(w.terrain.tileSize * 3);
    expect(Math.abs(e.heading)).toBeLessThan(0.3);
    expect(w.terrain.speedAt(on[0]!.x, on[0]!.y, e.def.mobility)).toBeGreaterThan(0);
  });

  it('it comes though the brake was released during the warning', () => {
    const w = quiet();
    run(w, CHASER.fill + 0.1, -1);
    expect(w.chaser.warning).not.toBeNull();
    expect(of(run(w, CHASER.warning + 0.1, 0), 'chaserArrived')).toHaveLength(1);
  });

  it('holds behind the hull where rear attackers hold, never touching it, and gains only on a braked hull, on every hull, healthy and worn', { timeout: 120_000 }, () => {
    for (const hull of Object.keys(CHASSIS) as ChassisId[]) {
      for (const wear of [1, 0.3]) {
        const w = quiet(hull);
        for (const t of treadSets(w.behemoth)) t.integrity.hp = t.integrity.max * wear;
        const e = brought(w);
        // As the treads are now (a hull's repair drones may have patched them on the way).
        const lim = speedLimits(w.behemoth);
        const label = `${hull} at ${wear * 100}% treads`;
        expect(e.def.maxSpeed, label).toBeCloseTo(Math.min(ENEMIES.siegeTank.maxSpeed, CHASER.pace * lim.cruise), 6);
        expect(e.def.maxSpeed, label).toBeGreaterThan(lim.min);
        expect(e.def.maxSpeed, label).toBeLessThan(lim.cruise);
        // On the brake it closes, to a hold behind the tail inside the frame, and never touches.
        const gap = () => w.behemoth.x - e.x;
        const start = gap();
        let touched = false;
        for (let i = 0; i < 60; i++) {
          run(w, 1, -1);
          if (circleIntersectsBox(hullBox(w.behemoth), e.x, e.y, e.def.radius)) touched = true;
        }
        expect(touched, label).toBe(false);
        // It drove on out of the frame; it ends inside it, far enough in to fire, and behind the tail.
        expect(gap(), label).toBeLessThan(start - 10);
        expect(inFrame(w.frame, e), label).toBe(true);
        expect(e.x, label).toBeLessThan(tailX(w.behemoth) - e.def.radius - 4);
        expect(e.alive, label).toBe(true);
        // At cruise it falls behind, and once well behind it's gone.
        const held = gap();
        const log = run(w, 5, 0);
        expect(gap(), label).toBeGreaterThan(held + 5);
        const gone = [...log, ...run(w, 90, 0)];
        expect(of(gone, 'chaserGone').map((g) => g.how), label).toEqual(['left']);
      }
    }
  });

  it('left behind: removed with no salvage and no kill, and the count half full', () => {
    const w = quiet();
    const e = brought(w);
    const salvage = w.stats.salvage;
    const log: SimEvent[] = [];
    for (let i = 0; i < 90 * STEPS && w.chaser.tank; i++) log.push(...run(w, 1 / STEPS, 0));
    expect(of(log, 'chaserGone')).toEqual([{ type: 'chaserGone', id: e.id, enemy: 'siegeTank', how: 'left' }]);
    expect(of(log, 'enemyDestroyed')).toHaveLength(0);
    expect(w.enemies.some((u) => u.id === e.id)).toBe(false);
    expect(w.stats.kills).toBe(0);
    expect(w.stats.salvage).toBe(salvage);
    expect(w.chaser.kills).toBe(0);
    expect(w.chaser.count).toBeCloseTo(CHASER.restart * CHASER.fill, 1);
    // Back on the brake, it fills in half the time.
    expect(of(run(w, CHASER.fill / 2 + 0.1, -1), 'chaserWarning')).toHaveLength(1);
  });

  it('the kill: the count empties, it pays as any of its kind, and the next fill is 7.5 s, then 5.625 s, then never under 5 s', () => {
    const w = quiet();
    const fills: number[] = [];
    for (let k = 0; k < 4; k++) {
      // Timed from empty: on the brake until the warning.
      let t = 0;
      while (!w.chaser.warning) {
        run(w, 1 / STEPS, -1);
        t += 1 / STEPS;
      }
      fills.push(t);
      const e = brought(w);
      const before = w.stats.salvage;
      destroyEnemy(w, e, 'shot');
      expect(w.stats.salvage - before).toBe(ENEMIES[e.def.id].salvage);
      const log = run(w, 1 / STEPS, 0);
      expect(of(log, 'chaserGone')).toEqual([{ type: 'chaserGone', id: e.id, enemy: e.def.id, how: 'killed' }]);
      expect(w.chaser.count).toBe(0);
      expect(w.chaser.kills).toBe(k + 1);
      expect(w.stats.kills).toBe(k + 1);
    }
    expect(fills.map((f) => Math.round(f * 10) / 10)).toEqual([10, 7.5, 5.6, 5]);
    expect(fillTime({ ...w.chaser, kills: 10 })).toBe(CHASER.floor);
  });

  it('the first is a siege tank; from the first kill on the kind is an even draw, and over many seeds all three come', () => {
    const kinds = new Set<EnemyId>();
    for (let seed = 1; seed <= 40; seed++) {
      const w = createWorld({ ...OPTS, seed });
      warn(w);
      expect(w.chaser.warning!.kind).toBe('siegeTank');
      w.chaser.kills = 1;
      warn(w);
      kinds.add(w.chaser.warning!.kind);
    }
    expect([...kinds].sort()).toEqual(['barrageTank', 'siegeTank', 'twinSiegeTank']);
  });

  it('one at a time: the count stands still while one is warned of or on the field', () => {
    const w = quiet();
    run(w, CHASER.fill + 0.1, -1);
    const full = w.chaser.count;
    run(w, 2, -1);
    expect(w.chaser.count).toBe(full);
    brought(w);
    run(w, 10, -1);
    expect(w.chaser.count).toBe(full);
    expect(w.chaser.warning).toBeNull();
    expect(w.enemies.filter((e) => e.chaser)).toHaveLength(1);
    expect(devChaser(w, 'barrageTank')).toBe('One is on the field already');
  });
});

describe('where it comes', () => {
  it('never in a Pursuit', () => {
    const w = createWorld({ ...OPTS, objective: { mode: 'pursuit', strength: 'normal' } });
    w.encounter.off = true;
    setInvulnerable(w, true);
    const log = run(w, 25, -1);
    expect(of(log, 'chaserWarning')).toHaveLength(0);
    expect(devChaser(w, 'siegeTank')).toBe('None in a Pursuit');
  });

  it('never once Immobilized; a warning then is called off, and one already on the field stays', () => {
    const w = quiet();
    run(w, CHASER.fill + 0.1, -1);
    setInvulnerable(w, false);
    damageComponent(w.behemoth, 'treads', 1e6, w.events, 'none');
    setInvulnerable(w, true);
    const log = run(w, 20, -1);
    expect(w.lastStand).not.toBeNull();
    expect(of(log, 'chaserArrived')).toHaveLength(0);
    expect(w.chaser.warning).toBeNull();

    const v = quiet();
    const e = brought(v);
    setInvulnerable(v, false);
    damageComponent(v.behemoth, 'treads', 1e6, v.events, 'none');
    setInvulnerable(v, true);
    const after = run(v, 30, -1);
    expect(v.lastStand).not.toBeNull();
    expect(e.alive).toBe(true);
    expect(of(after, 'chaserGone')).toHaveLength(0);
    // It closes in at its own speed, with its kind's last-stand ring.
    expect(e.def.maxSpeed).toBe(ENEMIES.siegeTank.maxSpeed);
    expect(Math.hypot(e.x - v.behemoth.x, e.y - v.behemoth.y)).toBeLessThan(ENEMIES.siegeTank.behavior.siege!.maxRange + 30);
    expect(of(after, 'chaserWarning')).toHaveLength(0);
  });

  it('nothing after extraction', () => {
    const w = createWorld({ ...OPTS, battleLength: 120 });
    w.encounter.off = true;
    setInvulnerable(w, true);
    for (let i = 0; i < 60 * STEPS && w.extractedAt === null; i++) run(w, 1 / STEPS, 0);
    expect(w.extractedAt).not.toBeNull();
    w.chaser.count = CHASER.fill - 0.01;
    expect(of(run(w, 2, -1), 'chaserWarning')).toHaveLength(0);
    // A warning up as the hull extracts is called off: no tank comes.
    w.chaser.warning = { kind: 'siegeTank', left: 1 };
    expect(of(run(w, 3, -1), 'chaserArrived')).toHaveLength(0);
    expect(w.chaser.warning).toBeNull();
  });

  it('outside the budget: with one on the field the alert clock sends what it sends without one', () => {
    for (const seed of [1, 2, 3]) {
      const battle = (chaser: boolean) => {
        const w = createWorld({ ...OPTS, seed, threat: 7, mix: { heavyTank: 1 } });
        setInvulnerable(w, true);
        w.dev.frozen = true;
        w.encounter.posts.length = 0;
        if (chaser) {
          const e = spawnEnemy(w, 'siegeTank', w.frame.left + 40, w.behemoth.y);
          e.chaser = true;
        }
        const waves = of(run(w, 90, 0), 'alert').length;
        return { waves, units: w.enemies.filter((e) => !e.chaser).length, queue: w.encounter.alert.queue, threat: liveThreat(w) };
      };
      const without = battle(false);
      expect(without.units).toBeGreaterThan(0);
      expect(battle(true)).toEqual(without);
    }
  });

  it('the endless run: a supply line empties the count and undoes the escalation; a tank on the field stays', () => {
    const w = createWorld(endlessWorldOptions(1, 'class2', 324, 21, { condition: null }));
    w.encounter.off = true;
    w.behemoth.autoEnabled.fill(false);
    setInvulnerable(w, true);
    const e = brought(w);
    w.chaser.kills = 2;
    w.chaser.count = 3;
    devSupplyLine(w);
    const log = run(w, 1 / STEPS, -1);
    expect(of(log, 'supplyLine')).toHaveLength(1);
    expect(w.chaser.kills).toBe(0);
    expect(w.chaser.count).toBe(0);
    expect(fillTime(w.chaser)).toBe(CHASER.fill);
    expect(e.alive).toBe(true);
    expect(w.chaser.tank?.id).toBe(e.id);
  });
});

describe('firing from below the frame', () => {
  /** How far below the frame's foot the tank is held: wholly out of the frame, its guns' reach on the hull. */
  const BELOW = 60;

  /** The brake's tank of `kind` (warned of, then on the field), or with `ordinary` one of its kind as a wave sends it (`spawnEnemy`, no chaser). */
  function tankOf(w: World, kind: EnemyId, ordinary = false): Enemy {
    if (ordinary) return spawnEnemy(w, kind, w.frame.left - BELOW, w.behemoth.y);
    warn(w, kind);
    run(w, CHASER.warning + 0.1, -1);
    const e = tank(w)!;
    expect(e.def.id).toBe(kind);
    return e;
  }

  /**
   * Steps `s` seconds with `e` held `below` the frame's foot on the hull's line, every gun ready and
   * laid on the hull (the left-behind clock held too, so a long volley can finish); returns the events,
   * checking at each of its shots that it is wholly below the frame.
   */
  function held(w: World, e: Enemy, s: number, below = BELOW): SimEvent[] {
    const b = w.behemoth;
    for (const g of [e, ...e.guns]) {
      g.cooldown = 0;
      g.turret = 0;
    }
    const log: SimEvent[] = [];
    for (let i = 0; i < Math.round(s * STEPS); i++) {
      Object.assign(e, { x: w.frame.left - below, y: b.y, vx: 0, vy: 0, heading: 0 });
      if (w.chaser.tank) w.chaser.tank.unseen = 0;
      stepWorld(w, cmd(w, 0));
      for (const ev of w.events) if (ev.type === 'fire' && ev.owner === 'enemy') expect(e.x + e.def.radius).toBeLessThan(w.frame.left);
      log.push(...w.events);
      w.events.length = 0;
    }
    return log;
  }

  const fired = (log: SimEvent[]) => new Set(of(log, 'fire').filter((ev) => ev.owner === 'enemy').map((ev) => ev.weapon));

  it('the siege tank, wholly below the foot, fires both turrets on the hull, and the cannon hits it', () => {
    const w = quiet();
    const e = tankOf(w, 'siegeTank');
    const log = held(w, e, 2.5);
    expect(inFrame(w.frame, e)).toBe(false);
    expect(Math.hypot(w.behemoth.x - e.x, w.behemoth.y - e.y)).toBeLessThan(ENEMIES.siegeTank.fireRange);
    expect(fired(log)).toEqual(new Set(['siegeCannon', 'siegeAutocannon']));
    expect(of(log, 'behemothHit').length).toBeGreaterThan(0);
  });

  it('the twin siege tank fires both barrels from below the foot, and they hit', () => {
    const w = quiet();
    const e = tankOf(w, 'twinSiegeTank');
    const log = held(w, e, 2.5);
    expect(of(log, 'fire').filter((ev) => ev.owner === 'enemy' && ev.weapon === 'twinSiegeCannon')).toHaveLength(2);
    expect(of(log, 'behemothHit').length).toBeGreaterThan(1);
  });

  it('the barrage tank ripples its pod and fires its autocannon from below the foot, and the missiles hit', () => {
    const w = quiet();
    const e = tankOf(w, 'barrageTank');
    const log = held(w, e, 4);
    expect(Math.hypot(w.behemoth.x - e.x, w.behemoth.y - e.y)).toBeGreaterThan(ENEMIES.barrageTank.minRange!);
    expect(fired(log)).toEqual(new Set(['barragePod', 'siegeAutocannon']));
    expect(of(log, 'fire').filter((ev) => ev.owner === 'enemy' && ev.weapon === 'barragePod')).toHaveLength(6);
    expect(of(log, 'behemothHit').length).toBeGreaterThan(1);
  });

  it('a siege tank, twin, or barrage tank met the ordinary way, in the same place, holds its fire', () => {
    for (const kind of CHASER.kinds) {
      const w = quiet();
      const e = tankOf(w, kind, true);
      expect(e.chaser).toBeUndefined();
      const log = held(w, e, 4);
      expect(fired(log), kind).toEqual(new Set());
      expect(of(log, 'behemothHit'), kind).toHaveLength(0);
    }
  });

  it('below the frame it still keeps its guns\' rules: at night, in range but past its sight, it holds its fire', () => {
    const w = createWorld({ ...OPTS, behemoth: newRun(1, 'class2').behemoth, battleLength: 1e6, condition: 'night' });
    w.encounter.off = true;
    w.behemoth.autoEnabled.fill(false);
    setInvulnerable(w, true);
    flatten(w);
    const e = tankOf(w, 'siegeTank');
    const below = 140;
    expect(below).toBeLessThan(CHASER.dropAt);
    const log = held(w, e, 2.5, below);
    const b = w.behemoth;
    expect(Math.hypot(b.x - e.x, b.y - e.y)).toBeLessThan(ENEMIES.siegeTank.fireRange);
    expect(Math.hypot(b.x - e.x, b.y - e.y) - b.chassis.length / 2).toBeGreaterThan(CONDITION.night.enemySight);
    expect(fired(log)).toEqual(new Set());
    // Brought within its sight, still below the frame, it fires.
    expect(fired(held(w, e, 2.5))).toContain('siegeCannon');
  });
});

describe('switched off, and the same seed', () => {
  /** A battle at threat 10 with the autopilot, for 45 s; `brake`: held throughout, else never. */
  function battle(seed: number, brake: boolean, off: boolean): string {
    const w = createWorld({ ...OPTS, seed, behemoth: newRun(seed, 'class2').behemoth, threat: 10, recipe: { biome: 'temperate', approach: null } });
    if (off) devChaserSetup(w, 'off');
    let warned = 0;
    for (let i = 0; i < 45 * STEPS && !w.behemoth.destroyed && w.extractedAt === null; i++) {
      const c = demoCommand(w);
      stepWorld(w, { ...c, throttle: brake ? -1 : c.throttle < 0 ? 0 : c.throttle });
      warned += w.events.filter((e) => e.type === 'chaserWarning').length;
      w.events.length = 0;
    }
    return JSON.stringify([warned, w.tick, w.stats.kills, w.stats.salvage, w.behemoth.x, w.behemoth.y, w.enemies.map((e) => [e.def.id, e.alive, e.x, e.y, e.hp])]);
  }

  it('a battle where the count never fills plays the same as with it switched off; one where it fills plays the same twice', { timeout: 120_000 }, () => {
    for (const seed of [1, 2, 3, 4]) {
      const on = battle(seed, false, false);
      expect(on.startsWith('[0,')).toBe(true);
      expect(battle(seed, false, true)).toBe(on);
      const filled = battle(seed, true, false);
      expect(JSON.parse(filled)[0]).toBeGreaterThan(0);
      expect(battle(seed, true, false)).toBe(filled);
      expect(battle(seed, true, true)).not.toBe(filled);
    }
  });

  it('the bench patch CHASER.on false switches it off everywhere', () => {
    const w = quiet();
    CHASER.on = false;
    try {
      expect(of(run(w, CHASER.fill + 1, -1), 'chaserWarning')).toHaveLength(0);
      expect(devChaser(w, 'siegeTank')).toBe('Switched off (?chaser=off)');
    } finally {
      CHASER.on = true;
    }
  });
});

