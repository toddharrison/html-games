import { describe, expect, it } from 'vitest';
import { ARMOR_ARCS } from '../../src/content/chassis';
import { ENEMIES, type EnemyId } from '../../src/content/enemies';
import { MATERIALS, type MaterialId } from '../../src/content/terrain';
import { TRAIN_CARS } from '../../src/content/trainCars';
import { WEAPONS, type BeamSpec } from '../../src/content/weapons';
import { fixedTallyReport, newTally, tallyStep } from '../../src/dev/bench';
import { hullWidth, IDLE_COMMAND, type BehemothState } from '../../src/sim/behemoth';
import { stun } from '../../src/sim/emp';
import { destroyEnemy, spawnEnemy } from '../../src/sim/enemies';
import type { Enemy } from '../../src/sim/entities';
import type { SimEvent } from '../../src/sim/events';
import { frameRight, inFrame } from '../../src/sim/frame';
import { laneDistance } from '../../src/sim/laser';
import { newRun } from '../../src/sim/run';
import { createWorld, stepWorld, type World } from '../../src/sim/world';
import { quietBattle, stepBattle, train } from './trainHelpers';
import { hush } from './hush';

/**
 * The armored train's laser car (docs/SPEC §T6, Dec 29, 2026): the heavy laser tower's weapon at a
 * car's scale (tests/sim/laserTower.test.ts has the tower's own). Most tests stand one car on a quiet
 * field of open ground beside the hull (a unit of a train's, `Enemy.train`, with no train round it);
 * the last plays it in an Intercept's train.
 */

const OPTS = { frameWidth: 324, fieldRows: 21 };
const DEF = ENEMIES.trainLaserCar;
const LASER = DEF.laser!;
const BEAM = WEAPONS.carLaser.projectile as BeamSpec;

/** A quiet field laid out a long way ahead and levelled to open ground; `trailer`: a trailer hitched, with a drone bay; `ablative`: Gen 2 ablative armor. */
function world(seed = 1, { trailer = false, ablative = false } = {}): World {
  const run = newRun(seed, 'class2', trailer ? ['trailer'] : [], {}, trailer ? ['droneBay'] : [], ablative ? { grades: {}, mods: {}, armorFit: { gen: 2, kind: 'ablative' } } : undefined);
  const w = createWorld({ ...OPTS, seed, behemoth: run.behemoth });
  w.encounter.off = true;
  hush(w);
  w.terrain.ensure(0, 3200);
  for (let c = 0; c < 200; c++) for (let r = 0; r < w.terrain.rows; r++) lay(w, c, r, 'ground');
  return w;
}

function lay(w: World, col: number, row: number, mat: MaterialId): void {
  const t = w.terrain.tile(col, row);
  if (t) Object.assign(t, { mat, state: 'intact', hp: MATERIALS[mat].maxHp });
}

/** The cars riding abreast of the hull, as a train beside it does: each step they move on as far as the hull did. */
const riders = new WeakMap<World, Enemy[]>();

function step(w: World, throttle: -1 | 0 | 1 = 0, steer: -1 | 0 | 1 = 0): void {
  const x = w.behemoth.x;
  stepWorld(w, { ...IDLE_COMMAND, throttle, steer, aimX: w.behemoth.x + 200, aimY: w.behemoth.y });
  for (const e of riders.get(w) ?? []) e.x += w.behemoth.x - x;
}

/** Steps for up to `max` s (until `until` holds), keeping every step's events. */
function run(w: World, max: number, until: () => boolean = () => false, throttle: -1 | 0 | 1 = 0, steer: -1 | 0 | 1 = 0): SimEvent[] {
  const seen: SimEvent[] = [];
  for (let i = 0; i < max * 60 && !until(); i++) {
    step(w, throttle, steer);
    seen.push(...w.events);
    w.events.length = 0;
  }
  return seen;
}

/** A laser car at (dx, dy) from the hull, riding abreast of it (no train round it), reloaded and its emitter on where the hull will be. */
function car(w: World, dx: number, dy: number): Enemy {
  const b = w.behemoth;
  const e = spawnEnemy(w, 'trainLaserCar', b.x + dx, b.y + dy);
  e.train = true;
  riders.set(w, [...(riders.get(w) ?? []), e]);
  e.cooldown = 0;
  const lead = DEF.aimTime + LASER.beam / 2;
  e.turret = Math.atan2(b.y + b.vy * lead - e.y, b.x + b.vx * lead - e.x);
  return e;
}

/** A unit standing still at (x, y), unarmed. */
function standing(w: World, id: EnemyId, x: number, y: number): Enemy {
  const e = spawnEnemy(w, id, x, y);
  e.def = { ...e.def, maxSpeed: 0, accel: 0, weapon: null, fireRange: 0 };
  e.weapon = null;
  return e;
}

const hullHits = (events: readonly SimEvent[]) => events.filter((ev): ev is Extract<SimEvent, { type: 'behemothHit' }> => ev.type === 'behemothHit');
const beams = (events: readonly SimEvent[]) => events.filter((ev) => ev.type === 'laserBeam').length;
const armorLost = (b: BehemothState) => ARMOR_ARCS.reduce((s, a) => s + b.armor[a].max - b.armor[a].hp, 0);

describe('the laser car', () => {
  it('a heavy-class car of the train: its numbers, its lane narrower than a Class II and no wider than the tower’s, the practice name `laser`', () => {
    const c = TRAIN_CARS.laserCar;
    expect(c).toMatchObject({ enemy: 'trainLaserCar', short: 'laser', cost: 2.5, glyph: 'L' });
    expect(DEF).toMatchObject({ hp: 130, salvage: 20, fireRange: 300, aimTime: 2, targetClass: 'heavy', threat: 0 });
    expect(LASER).toMatchObject({ rake: 150, beam: 0.5 });
    expect(BEAM.damage).toBe(22);
    expect(WEAPONS.carLaser).toMatchObject({ damageKind: 'heat', reload: 7 });
    expect(2 * LASER.half).toBeLessThan(hullWidth(world().behemoth));
    expect(LASER.half).toBeLessThanOrEqual(ENEMIES.laserTower.laser!.half);
    expect(DEF.hp).toBe(ENEMIES.trainHowitzerCar.hp);
  });

  it('lays its lane through where a hull holding its course will be as the rake passes the middle, the lane fixed, and only once reloaded, in range, and in sight', () => {
    const w = world();
    const b = w.behemoth;
    const e = car(w, 160, 110);
    const lead = DEF.aimTime + LASER.beam / 2;
    // Not reloaded: nothing.
    e.cooldown = 1;
    run(w, 0.9);
    expect(w.lanes).toHaveLength(0);
    let at = { x: 0, y: 0 };
    run(w, 3, () => {
      at = { x: b.x + b.vx * lead, y: b.y + b.vy * lead };
      return w.lanes.length > 0;
    });
    const lane = w.lanes[0]!;
    expect(lane).toMatchObject({ id: e.id, car: true, half: LASER.half });
    expect(laneDistance({ x0: lane.sx, y0: lane.sy, x1: lane.x1, y1: lane.y1 }, at.x, at.y)).toBeLessThan(0.5);
    expect(Math.hypot(lane.sx - at.x, lane.sy - at.y)).toBeCloseTo(LASER.rake / 2);
    expect(Math.hypot(lane.x1 - at.x, lane.y1 - at.y)).toBeCloseTo(LASER.rake / 2);
    // Ahead of the hull: it leads it by its speed.
    expect(at.x).toBeGreaterThan(b.x + 30);
    expect(lane.t).toBeCloseTo(DEF.aimTime);
    expect(lane.beam).toBeCloseTo(LASER.beam);
    const fixed = { ...lane };
    run(w, DEF.aimTime * 0.9, () => false);
    for (const k of ['sx', 'sy', 'x1', 'y1'] as const) expect(lane[k]).toBe(fixed[k]);

    // Out of range (the hull by one edge of the field, the car by the other): nothing.
    const far = world();
    far.behemoth.y = 20;
    const e2 = car(far, 140, 0);
    e2.y = far.terrain.height - 16;
    expect(Math.hypot(140, e2.y - 20)).toBeGreaterThan(DEF.fireRange);
    run(far, 2);
    expect(far.lanes).toHaveLength(0);
  });

  it('a hull holding its course at its least, cruise, and top speed is crossed by the rake at the middle of its run, from a car ahead, abeam, or behind in the frame', () => {
    for (const throttle of [-1, 0, 1] as const) {
      for (const [dx, dy] of [[170, 100], [90, 130], [0, 120], [-40, 110], [170, -90]] as const) {
        const w = world();
        const b = w.behemoth;
        for (let i = 0; i < 400; i++) step(w, throttle);
        const e = car(w, dx, dy);
        const what = `throttle ${throttle}, car at ${dx}, ${dy}`;
        expect(inFrame(w.frame, e), what).toBe(true);
        let laid = -1;
        let nearest = Infinity;
        let when = 0;
        for (let i = 0; i < 400; i++) {
          step(w, throttle);
          const l = w.lanes.find((l) => l.id === e.id);
          if (laid < 0 && l) laid = w.tick;
          if (laid >= 0 && !l) break;
          if (l?.phase !== 'beam') continue;
          const len = Math.hypot(l.x1 - l.sx, l.y1 - l.sy);
          const m = Math.hypot(l.sx + ((l.x1 - l.sx) * l.d) / len - b.x, l.sy + ((l.y1 - l.sy) * l.d) / len - b.y);
          if (m < nearest) [nearest, when] = [m, (w.tick - laid) / 60];
        }
        // Within a step of the rake's (5) and the hull's travel, at the middle of the run's time.
        expect(nearest, what).toBeLessThan(4);
        expect(Math.abs(when - (DEF.aimTime + LASER.beam / 2)), what).toBeLessThan(0.05);
      }
    }
  }, 20_000);

  it('the hull holding its course takes one hit of 22 heat, from a car ahead or abeam; ablative armor takes half of it; at the 2 s warning, steering hard either way clears a lane from a car ahead, or ahead and to the side, and surging clears one from dead ahead; a lane from a car abeam still hits (6 seeds)', () => {
    const cycle = (seed: number, at: readonly [number, number], { steer = 0, throttle = 0, ablative = false }: { steer?: -1 | 0 | 1; throttle?: -1 | 0 | 1; ablative?: boolean } = {}) => {
      const w = world(seed, { ablative });
      car(w, ...at);
      run(w, 3, () => w.lanes.length > 0);
      expect(w.lanes).toHaveLength(1);
      const before = armorLost(w.behemoth);
      const seen = run(w, DEF.aimTime + LASER.beam + 0.1, () => false, throttle, steer);
      return { hits: hullHits(seen), armor: armorLost(w.behemoth) - before };
    };
    const ahead = [220, 0] as const;
    const aside = [170, 100] as const;
    const abeam = [60, 130] as const;
    for (let seed = 1; seed <= 6; seed++) {
      for (const at of [aside, abeam]) {
        const plain = cycle(seed, at);
        expect(plain.hits.map((h) => h.damage), `seed ${seed}, ${at}`).toEqual([BEAM.damage]);
        expect(plain.armor, `seed ${seed}, ${at}`).toBeCloseTo(BEAM.damage);
        expect(cycle(seed, at, { ablative: true }).armor, `seed ${seed}, ${at}`).toBeCloseTo(BEAM.damage / 2);
      }
      for (const steer of [-1, 1] as const) {
        expect(cycle(seed, ahead, { steer }).hits, `seed ${seed}, ahead, steer ${steer}`).toHaveLength(0);
        expect(cycle(seed, aside, { steer }).hits, `seed ${seed}, aside, steer ${steer}`).toHaveLength(0);
        expect(cycle(seed, abeam, { steer }).hits, `seed ${seed}, abeam, steer ${steer}`).toHaveLength(1);
      }
      expect(cycle(seed, ahead, { throttle: 1 }).hits, `seed ${seed}, ahead, surge`).toHaveLength(0);
    }
  }, 20_000);

  it('destroyed, abandoned, in a tunnel, stunned, or out of the frame before its beam: no beam, and its lane gone at once (6 seeds)', () => {
    const ended = (seed: number, end: 'destroyed' | 'abandoned' | 'tunnel' | 'stunned' | 'left') => {
      const w = world(seed);
      const e = car(w, 200, 100);
      run(w, 3, () => w.lanes.length > 0);
      expect(w.lanes[0]!.phase).toBe('aim');
      if (end === 'destroyed') destroyEnemy(w, e, 'shot');
      else if (end === 'abandoned') e.ai.charging = true;
      else if (end === 'tunnel') e.ai.under = true;
      else if (end === 'stunned') stun(e, 30);
      else e.x = frameRight(w.frame) + 40;
      const keep = () => {
        if (end === 'left') e.x = frameRight(w.frame) + 40;
      };
      step(w);
      keep();
      const gone = w.lanes.length;
      const seen: SimEvent[] = [];
      for (let i = 0; i < (DEF.aimTime + LASER.beam + 0.1) * 60; i++) {
        step(w);
        keep();
        seen.push(...w.events);
        w.events.length = 0;
      }
      return { gone, hits: hullHits(seen).length, beams: beams(seen), lanes: w.lanes.length };
    };
    for (let seed = 1; seed <= 6; seed++) {
      for (const end of ['destroyed', 'abandoned', 'tunnel', 'stunned', 'left'] as const) {
        expect(ended(seed, end), `seed ${seed}, ${end}`).toEqual({ gone: 0, hits: 0, beams: 0, lanes: 0 });
      }
    }
  }, 20_000);

  it('lays nothing from outside the frame, ahead or behind, in range or not', () => {
    for (const where of ['ahead', 'behind'] as const) {
      const w = world();
      const b = w.behemoth;
      const e = car(w, 0, 100);
      const seen: SimEvent[] = [];
      for (let i = 0; i < 240; i++) {
        e.x = where === 'ahead' ? frameRight(w.frame) + 20 : w.frame.left - 20;
        e.cooldown = 0;
        e.turret = Math.atan2(b.y - e.y, b.x - e.x);
        step(w);
        seen.push(...w.events);
        w.events.length = 0;
      }
      expect(Math.hypot(e.x - b.x, e.y - b.y), where).toBeLessThan(DEF.fireRange);
      expect(seen.filter((ev) => ev.type === 'laserLane' || ev.type === 'laserBeam'), where).toHaveLength(0);
      expect(w.lanes, where).toHaveLength(0);
    }
  });

  it('its rake hits the hull, the trailer, and a drone it crosses, once each; spares its own train; a unit it kills pays nothing', () => {
    const w = world(1, { trailer: true });
    const b = w.behemoth;
    // The car ahead on the hull's line, laying a lane it rakes back down over the hull and the trailer.
    const e = car(w, 190, 0);
    run(w, 3, () => w.lanes.length > 0);
    const lane = w.lanes[0]!;
    // Hand-laid from here on: struck just ahead of the hull, raking back past the trailer; everything held where it stands against the hull.
    const x = b.x;
    const box = standing(w, 'trainBoxcar', 0, b.y + 2);
    box.train = true;
    const tank = standing(w, 'lightTank', 0, b.y - 2);
    tank.hp = 1;
    const d = { id: 9001, bay: 0, x: 0, y: b.y - 2, heading: 0, hp: 100, radius: 3, task: 'repair' as const, target: null, spot: 0, working: false, alive: true };
    w.drones.push(d);
    Object.assign(lane, { t: 0.3, span: 0.3 });
    const y = b.y;
    const hold = () => {
      const dx = b.x - x;
      e.x = x + 190 + dx;
      e.y = y;
      box.x = x - 145 + dx;
      tank.x = x - 95 + dx;
      d.x = x - 125 + dx;
      d.y = y - 2;
      b.y = y;
      Object.assign(lane, { sx: x + 30 + dx, sy: y, x1: x - 150 + dx, y1: y });
    };
    const seen: SimEvent[] = [];
    for (let i = 0; i < 1.2 * 60; i++) {
      hold();
      step(w);
      seen.push(...w.events);
      w.events.length = 0;
    }
    expect(beams(seen)).toBe(1);
    expect(hullHits(seen).map((h) => h.damage)).toEqual([BEAM.damage]);
    expect(seen.filter((ev) => ev.type === 'trailerHit')).toHaveLength(1);
    expect(d.hp).toBe(100 - BEAM.damage);
    expect(box.hp).toBe(box.def.hp);
    expect(tank.alive).toBe(false);
    expect(seen.some((ev) => ev.type === 'enemyBurned' && ev.id === tank.id)).toBe(true);
    expect(w.stats).toMatchObject({ kills: 0, salvage: 0 });
    expect(w.lanes).toHaveLength(0);
    expect(e.cooldown).toBeGreaterThan(WEAPONS.carLaser.reload * 0.8);
  });

  it('on a train in an Intercept: it lays only from inside the frame, and its beam comes from the car where it is as it fires, the lane where it was laid (4 seeds)', () => {
    for (let seed = 1; seed <= 4; seed++) {
      const w = quietBattle('intercept', ['engine', 'laserCar', 'boxcar', 'boxcar'], { seed });
      const v = () => train(w).vehicles[1]!;
      const hold = (x: World) => {
        const b = x.behemoth;
        b.x = v().x - 40;
        b.y = v().y - x.terrain.lineSide * 140;
      };
      let checked = 0;
      let laidAt: { x: number; y: number } | null = null;
      stepBattle(w, 12, {
        hold,
        each: (x) => {
          const e = x.enemies.find((u) => u.id === v().enemyId)!;
          for (const ev of x.events) {
            if (ev.type === 'laserLane') {
              expect(inFrame(x.frame, e), `seed ${seed}`).toBe(true);
              laidAt = { x: e.x, y: e.y };
            }
            if (ev.type !== 'laserBeam') continue;
            const lane = x.lanes.find((l) => l.id === e.id)!;
            // The car has moved on since it laid the lane; the beam leaves its emitter where it is now.
            expect(Math.hypot(e.x - laidAt!.x, e.y - laidAt!.y), `seed ${seed}`).toBeGreaterThan(20);
            expect(Math.hypot(lane.x0 - e.x, lane.y0 - e.y), `seed ${seed}`).toBeCloseTo(WEAPONS.carLaser.muzzle, 0);
            expect(Math.hypot(ev.x0 - e.x, ev.y0 - e.y), `seed ${seed}`).toBeCloseTo(WEAPONS.carLaser.muzzle, 0);
            checked++;
          }
        },
      });
      expect(checked, `seed ${seed}`).toBeGreaterThan(0);
    }
  }, 20_000);

  it('the bench tells its lanes, beams, and hits from a heavy laser tower’s', () => {
    const w = world();
    car(w, 170, 100);
    const t = newTally();
    for (let i = 0; i < 60 * 4; i++) {
      step(w);
      tallyStep(w, t);
      w.events.length = 0;
    }
    expect([t.carLanes, t.carBeams, t.carBeamHits, t.carDamage]).toEqual([1, 1, 1, BEAM.damage]);
    expect([t.lanes, t.beams, t.beamHits, t.fixed.laserTower.hits, t.fixed.laserTower.damage]).toEqual([0, 0, 0, 0, 0]);
    expect(fixedTallyReport([{ name: 'Class II', tallies: [t] }])).toContain(`laser cars: lanes 1, beams 1, on the hull 1, damage ${BEAM.damage}`);
  });
});
