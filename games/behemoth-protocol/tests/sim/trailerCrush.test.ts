import { describe, expect, it } from 'vitest';
import { ADDONS, type TrailerAddon } from '../../src/content/addons';
import { ENEMIES, type EnemyId } from '../../src/content/enemies';
import { OBSTACLE_CLASSES } from '../../src/content/obstacles';
import { MATERIALS, type MaterialId } from '../../src/content/terrain';
import { MASS, RAM, TERRAIN_GEN } from '../../src/content/tuning';
import { damageComponent, footprint, groundFootprint, IDLE_COMMAND, loadMass, towedFootprint, trailerBox, type BehemothState, type PlayerCommand } from '../../src/sim/behemoth';
import { spawnEnemy } from '../../src/sim/enemies';
import type { Enemy } from '../../src/sim/entities';
import type { SimEvent } from '../../src/sim/events';
import { angleDiff, boxBounds, circleIntersectsRect, rectIntersectsBox } from '../../src/sim/math';
import { newRun } from '../../src/sim/run';
import { createWorld, stepWorld, type World } from '../../src/sim/world';

const T = ADDONS.trailer as TrailerAddon;
const TS = TERRAIN_GEN.tileSize;
const OPTS = { seed: 1, frameWidth: 480, fieldRows: 21 };

/** A Behemoth towing a trailer over open ground, with nothing else on the field. */
function world(addons: ('trailer' | 'ramPlow')[] = ['trailer']): World {
  const w = createWorld({ ...OPTS, behemoth: newRun(1, 'class2', addons).behemoth });
  w.encounter.off = true;
  w.behemoth.autoEnabled.fill(false);
  for (let c = 0; c < 80; c++) for (let r = 0; r < w.terrain.rows; r++) setTile(w, c, r, 'ground');
  return w;
}

function setTile(w: World, col: number, row: number, mat: MaterialId) {
  const t = w.terrain.tile(col, row);
  if (t) Object.assign(t, { mat, state: 'intact', hp: MATERIALS[mat].maxHp });
}

/** Steps the world, collecting every event. */
function steps(w: World, n: number, cmd: Partial<PlayerCommand> = {}, log: SimEvent[] = []): SimEvent[] {
  for (let i = 0; i < n; i++) {
    stepWorld(w, { ...IDLE_COMMAND, aimX: w.behemoth.x + 200, aimY: w.behemoth.y, ...cmd });
    log.push(...w.events);
    w.events.length = 0;
  }
  return log;
}

/** A unit that holds still and never fires. */
function parked(w: World, x: number, y: number, id: EnemyId = 'lightTank'): Enemy {
  const e = spawnEnemy(w, id, x, y);
  e.def = { ...e.def, maxSpeed: 0, accel: 0, fireRange: 0 };
  e.guns = [];
  e.vx = 0;
  return e;
}

const trailer = (b: BehemothState) => b.trailer!;
const worn = (b: BehemothState) => T.armor - trailer(b).armor.hp;
/** How hard the hull is moving, as a share of cruise (what a ram's damage scales with). */
const impact = (b: BehemothState) => b.vx / b.chassis.speed.cruise;
const crushed = (log: SimEvent[]) => log.filter((e) => e.type === 'enemyDestroyed' && e.cause === 'crushed');

describe('the trailer crushes what it meets', () => {
  it('a vehicle against its flank is crushed, and the trailer pays for it: no ram gear back there', () => {
    const w = world(['trailer', 'ramPlow']);
    const b = w.behemoth;
    const t = trailer(b);
    const hull = { ...b.armor.frontLeft, treads: b.treads.hp, plow: b.addons.find((a) => a.def.kind === 'plow')!.integrity!.hp };
    // Just off its side, well behind the hull: only the trailer reaches it.
    const e = parked(w, t.x, t.y - T.width / 2 - 2);
    const hit = impact(b);
    const log = steps(w, 1);
    expect(e.alive).toBe(false);
    expect(crushed(log)).toHaveLength(1);
    const light = OBSTACLE_CLASSES.light;
    // The whole of the class's wear, on the trailer's armor.
    expect(worn(b)).toBeCloseTo((light.armorDamage + light.treadDamage) * hit, 1);
    expect(trailer(b).frame.hp).toBe(T.hp);
    expect(b.armor.frontLeft.hp).toBe(hull.hp);
    expect(b.treads.hp).toBe(hull.treads);
    expect(b.addons.find((a) => a.def.kind === 'plow')!.integrity!.hp).toBe(hull.plow);
    expect(log).toContainEqual({ type: 'collision', obstacle: 'light', x: e.x, y: e.y, trailer: true });
  });

  it('troops under it go without a jolt', () => {
    const w = world();
    const t = trailer(w.behemoth);
    const e = parked(w, t.x, t.y, 'infantry');
    const log = steps(w, 1);
    expect(e.alive).toBe(false);
    expect(log.filter((ev) => ev.type === 'collision')).toHaveLength(0);
    expect(worn(w.behemoth)).toBeLessThan(0.1);
  });

  it('a building it is dragged into is flattened: the trailer takes the wear and the tow slows the hull', () => {
    const w = world();
    const b = w.behemoth;
    const t = trailer(b);
    const col = Math.floor(t.x / TS);
    const row = Math.floor(t.y / TS);
    setTile(w, col, row, 'building');
    const hit = impact(b);
    const log = steps(w, 1);
    expect(w.terrain.tile(col, row)!.state).toBe('flattened');
    const medium = OBSTACLE_CLASSES.medium;
    expect(worn(b)).toBeCloseTo((medium.armorDamage + medium.treadDamage) * hit, 1);
    expect(impact(b)).toBeLessThan(hit * (1 - medium.speedDip) + 0.02);
    expect(log.some((ev) => ev.type === 'collision' && ev.trailer)).toBe(true);
    expect(b.armor.frontLeft.hp).toBe(b.armor.frontLeft.max);
  });

  /** Whether the trailer's box lies on a standing rock tile. */
  const onRock = (w: World) => {
    const box = trailerBox(trailer(w.behemoth));
    const r = boxBounds(box);
    for (let c = Math.floor(r.x0 / TS); c * TS < r.x1; c++) {
      for (let row = Math.floor(r.y0 / TS); row * TS < r.y1; row++) {
        if (w.terrain.obstacleAt(c, row) === 'immovable' && rectIntersectsBox(box, { x0: c * TS, y0: row * TS, x1: (c + 1) * TS, y1: (row + 1) * TS })) return true;
      }
    }
    return false;
  };

  it('rock beside its track is not crushed or ridden over: the trailer swings clear of it on its tow bar, then trails in again', () => {
    const w = world();
    const b = w.behemoth;
    const t = trailer(b);
    // A rock its edge just reaches: the row its left side overlaps, two columns of it (short of the hull's tail).
    const col = Math.floor(t.x / TS);
    const row = Math.floor((t.y - T.width / 2 + 1) / TS);
    for (let c = col; c < col + 2; c++) setTile(w, c, row, 'rock');
    expect(onRock(w)).toBe(true);
    let swung = 0;
    const log: SimEvent[] = [];
    for (let i = 0; i < 240; i++) {
      steps(w, 1, {}, log);
      expect(onRock(w)).toBe(false);
      swung = Math.max(swung, Math.abs(angleDiff(b.heading, t.heading)));
    }
    expect(swung).toBeGreaterThan(0.02);
    expect(swung).toBeLessThanOrEqual((T.maxSwing * Math.PI) / 180 + 1e-9);
    for (let c = col; c < col + 2; c++) expect(w.terrain.tile(c, row)!.state).toBe('intact');
    expect(worn(b)).toBe(0);
    expect(log.filter((ev) => ev.type === 'collision' || ev.type === 'scrape')).toHaveLength(0);
    // Past it, it follows the hull again.
    expect(Math.abs(angleDiff(b.heading, t.heading))).toBeLessThan(0.02);
  });

  it('rock no swing clears: it is dragged across, scraping its armor, and the rock stands', () => {
    const w = world();
    const b = w.behemoth;
    const t = trailer(b);
    // Rock across the field under the whole trailer, short of the hull's tail: swung to its limit it still lies on it.
    const col = Math.floor(t.x / TS);
    expect((col + 2) * TS).toBeLessThan(groundFootprint(b).x0);
    for (const c of [col, col + 1]) for (let r = 0; r < w.terrain.rows; r++) setTile(w, c, r, 'rock');
    const log = steps(w, 30);
    expect(onRock(w)).toBe(true);
    expect(worn(b)).toBeGreaterThan(0);
    expect(log.some((ev) => ev.type === 'scrape')).toBe(true);
    expect(log.filter((ev) => ev.type === 'collision')).toHaveLength(0);
    for (const c of [col, col + 1]) for (let r = 0; r < w.terrain.rows; r++) expect(w.terrain.tile(c, r)!.state).toBe('intact');
    expect(t.status).toBe('hitched');
  });

  it('weighs on a bridge: a span that holds the hull comes down once the trailer is on it too', () => {
    const bridge = MATERIALS.lightBridge.bearing!.limit;
    const run = newRun(1, 'class2', ['trailer'], {}, ['missilePod', 'ammoBunker']);
    const w = createWorld({ ...OPTS, behemoth: run.behemoth });
    w.encounter.off = true;
    w.behemoth.autoEnabled.fill(false);
    for (let c = 0; c < 80; c++) for (let r = 0; r < w.terrain.rows; r++) setTile(w, c, r, 'ground');
    const b = w.behemoth;
    const t = trailer(b);
    const own = (1 - MASS.towed) * t.bays.reduce((sum, bay) => sum + (bay?.def.mass ?? 0), t.def.mass);
    // The hull alone is under the limit; with the trailer's own share it is over.
    expect(loadMass(b)).toBeLessThanOrEqual(bridge);
    expect(loadMass(b) + own).toBeGreaterThan(bridge);
    // A span ahead of the trailer, long enough to hold both, the hull already on it.
    const c0 = Math.floor(boxBounds(trailerBox(t)).x1 / TS) + 1;
    const c1 = Math.floor(groundFootprint(b).x1 / TS) + 12;
    for (let c = c0; c <= c1; c++) for (let r = 0; r < w.terrain.rows; r++) setTile(w, c, r, 'lightBridge');
    steps(w, 1);
    expect(w.terrain.tile(c0 + 2, 5)!.state).toBe('intact');
    const before = worn(b);
    for (let i = 0; i < 120 && w.terrain.tile(c0 + 2, 5)!.state === 'intact'; i++) steps(w, 1);
    expect(w.terrain.tile(c0 + 2, 5)!.state).not.toBe('intact');
    // It came down as the trailer rolled on, and jolted it.
    expect(boxBounds(trailerBox(t)).x1).toBeLessThan((c0 + 2) * TS);
    expect(worn(b)).toBeGreaterThan(before);
  });

  it('a unit too big to crush is rammed aside and survives, once', () => {
    const w = world();
    const b = w.behemoth;
    const t = trailer(b);
    const e = parked(w, t.x, t.y + 4, 'siegeTank');
    const hit = impact(b);
    steps(w, 1);
    expect(e.alive).toBe(true);
    // The unit's ram damage at this speed, with no gear behind it.
    expect(ENEMIES.siegeTank.hp - e.hp).toBeCloseTo(ENEMIES.siegeTank.ramDamage! * hit, 0);
    expect(e.y).toBeGreaterThan(t.y + 4);
    const after = worn(b);
    expect(after).toBeGreaterThan(0);
    // Still sliding off it: no second ram.
    steps(w, Math.floor((RAM.again * 60) / 2));
    expect(worn(b)).toBe(after);
  });

  it('wears through to the frame, and a trailer worn out this way cooks off', () => {
    const w = world();
    const b = w.behemoth;
    trailer(b).armor.hp = 0;
    trailer(b).frame.hp = 1;
    const t = trailer(b);
    setTile(w, Math.floor(t.x / TS), Math.floor(t.y / TS), 'bunker');
    const log = steps(w, 2);
    expect(trailer(b).status).toBe('wrecked');
    expect(log.some((ev) => ev.type === 'trailerBlast')).toBe(true);
  });

  it('crushes nothing once it is no longer in tow', () => {
    const w = world();
    const t = trailer(w.behemoth);
    t.status = 'wrecked';
    const e = parked(w, t.x, t.y);
    steps(w, 1);
    expect(e.alive).toBe(true);
  });
});

describe('units and the trailer', () => {
  it('the ground enemies route round runs back over the trailer in tow', () => {
    const w = world();
    const b = w.behemoth;
    const box = boxBounds(trailerBox(trailer(b)));
    expect(towedFootprint(b).x0).toBeCloseTo(box.x0);
    expect(towedFootprint(b).x1).toBe(footprint(b).x1);
    trailer(b).status = 'jettisoned';
    expect(towedFootprint(b)).toEqual(footprint(b));
  });

  it('besiegers steer round a stranded trailer rather than sliding along it', { timeout: 30_000 }, () => {
    // Unit-steps spent against the trailer's bounds over a minute's last stand: 2 to 3% when the
    // steering knew only the hull's circle (Dec 2026), under a quarter of one percent since.
    let touching = 0;
    let all = 0;
    for (const seed of [2, 4, 9]) {
      const w = createWorld({ ...OPTS, seed, behemoth: newRun(seed, 'class2', ['trailer']).behemoth });
      steps(w, 60);
      damageComponent(w.behemoth, 'treads', 1e6, w.events, 'none');
      w.behemoth.invulnerable = true;
      for (let i = 0; i < 60 * 60 && trailer(w.behemoth).status === 'hitched'; i++) {
        steps(w, 1);
        const r = boxBounds(trailerBox(trailer(w.behemoth)));
        for (const e of w.enemies) {
          if (!e.alive || e.def.maxSpeed === 0) continue;
          all++;
          if (circleIntersectsRect(e.x, e.y, e.def.radius + 1.5, r)) touching++;
        }
      }
    }
    expect(all).toBeGreaterThan(50_000);
    expect(touching / all).toBeLessThan(0.006);
  });

  it('nobody drives into the trailer of a stranded hull and gets crushed', () => {
    for (const seed of [2, 4, 9]) {
      const w = createWorld({ ...OPTS, seed, behemoth: newRun(seed, 'class2', ['trailer']).behemoth });
      w.encounter.off = true;
      steps(w, 60);
      damageComponent(w.behemoth, 'treads', 1e6, w.events, 'none');
      const log = steps(w, 60 * 60);
      expect(w.lastStand).not.toBeNull();
      expect(crushed(log)).toHaveLength(0);
    }
  });

  // Sixty seeds, so it holds on any machine (three passed here and failed on the deploy's runner):
  // sapper teams boarding the stranded hull walked through its ends to reach its side and were
  // crushed there (Dec 15, 2026). About 8 s here; the runner is up to five times slower.
  it('nobody is crushed against a stranded hull or its trailer, sapper teams boarding it included, over sixty seeds', { timeout: 300_000 }, () => {
    const lost: string[] = [];
    for (let seed = 1; seed <= 60; seed++) {
      const w = createWorld({ ...OPTS, seed, behemoth: newRun(seed, 'class2', ['trailer']).behemoth });
      w.encounter.off = true;
      steps(w, 60);
      damageComponent(w.behemoth, 'treads', 1e6, w.events, 'none');
      const log = steps(w, 60 * 60);
      expect(w.lastStand).not.toBeNull();
      for (const e of crushed(log)) if (e.type === 'enemyDestroyed') lost.push(`seed ${seed}: ${e.enemy}`);
    }
    expect(lost).toEqual([]);
  });
});
