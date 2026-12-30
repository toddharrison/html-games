import { describe, expect, it } from 'vitest';
import { DOCTRINES } from '../../src/content/doctrines';
import { ENEMIES, type EnemyId } from '../../src/content/enemies';
import { MODES } from '../../src/content/modes';
import { MATERIALS, type MaterialId } from '../../src/content/terrain';
import { WEAPONS, type BeamSpec } from '../../src/content/weapons';
import { kindAdvice, RECOGNITION } from '../../src/content/recognition';
import { hullWidth, IDLE_COMMAND } from '../../src/sim/behemoth';
import { battleWorldOptions } from '../../src/sim/battleSetup';
import { devLaser } from '../../src/sim/dev';
import { battleForces, createEncounter, planDefenders, stepEncounter } from '../../src/sim/encounter';
import { destroyEnemy, spawnEnemy } from '../../src/sim/enemies';
import { stun } from '../../src/sim/emp';
import type { Enemy, LaserLane } from '../../src/sim/entities';
import type { SimEvent } from '../../src/sim/events';
import { burning } from '../../src/sim/fire';
import { frameRight, inFrame } from '../../src/sim/frame';
import { laneDistance } from '../../src/sim/laser';
import { newRun } from '../../src/sim/run';
import { drawUnit } from '../../src/sim/spawner';
import { Rng } from '../../src/sim/rng';
import { createWorld, stepWorld, type World } from '../../src/sim/world';
import { hush } from './hush';

const OPTS = { frameWidth: 324, fieldRows: 21 };
const DEF = ENEMIES.laserTower;
const LASER = DEF.laser!;
const BEAM = WEAPONS.towerLaser.projectile as BeamSpec;

/** A quiet field (no posts, no waves) laid out a long way ahead and levelled to open ground; `trailer`: a trailer hitched, with a drone bay. */
function world(seed = 1, trailer = false): World {
  const w = createWorld({ ...OPTS, seed, ...(trailer ? { behemoth: newRun(seed, 'class2', ['trailer'], {}, ['droneBay']).behemoth } : {}) });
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

const step = (w: World, steer: -1 | 0 | 1 = 0) => stepWorld(w, { ...IDLE_COMMAND, steer, aimX: w.behemoth.x + 200, aimY: w.behemoth.y });

/** Steps for up to `max` s (until `until` holds), keeping every step's events. */
function run(w: World, max: number, until: () => boolean = () => false, steer: -1 | 0 | 1 = 0, seen: SimEvent[] = []): SimEvent[] {
  for (let i = 0; i < max * 60 && !until(); i++) {
    step(w, steer);
    seen.push(...w.events);
    w.events.length = 0;
  }
  return seen;
}

/** A tower at (dx, dy) from the hull, reloaded and its emitter on where the hull will be. */
function tower(w: World, dx: number, dy = 0): Enemy {
  const b = w.behemoth;
  const e = spawnEnemy(w, 'laserTower', b.x + dx, b.y + dy);
  e.cooldown = 0;
  e.turret = Math.atan2(b.y + b.vy * DEF.aimTime - e.y, b.x + b.vx * DEF.aimTime - e.x);
  return e;
}

/** A unit standing still at (x, y), unarmed. */
function standing(w: World, id: EnemyId, x: number, y: number): Enemy {
  const e = spawnEnemy(w, id, x, y);
  e.def = { ...e.def, maxSpeed: 0, accel: 0, weapon: null, fireRange: 0 };
  e.weapon = null;
  return e;
}

/** A lane laid by hand for tower `e` (one kept from laying its own): striking at `s`, raking on to `end`; its beam due in `t` s. */
function laid(w: World, e: Enemy, s: { x: number; y: number }, end: { x: number; y: number }, t = 0.01): LaserLane {
  const lane: LaserLane = { id: e.id, x0: e.x, y0: e.y, sx: s.x, sy: s.y, x1: end.x, y1: end.y, half: LASER.half, phase: 'aim', t, span: DEF.aimTime, beam: LASER.beam, d: 0, struck: [], tile: -1 };
  w.lanes.push(lane);
  e.def = { ...e.def, laser: LASER };
  e.weapon = WEAPONS.towerLaser;
  e.cooldown = 99;
  return lane;
}

const hullHits = (events: readonly SimEvent[]) => events.filter((ev) => ev.type === 'behemothHit');

/** The hull holding its course, or steering hard one way, from a tower at (dx, dy) laying on it: its hits from the beam. */
function dodge(dx: number, dy: number, steer: -1 | 0 | 1, seed = 1): number {
  const w = world(seed);
  tower(w, dx, dy);
  run(w, 3, () => w.lanes.length > 0);
  expect(w.lanes).toHaveLength(1);
  return hullHits(run(w, DEF.aimTime + LASER.beam + 0.1, () => false, steer)).length;
}

describe('the heavy laser tower', () => {
  it('a fixed emplacement, armored on the front only, a fortress gun’s price; its lane narrower than a Class II; first sight is a discovery', () => {
    expect(DEF.name).toBe('Heavy laser tower');
    expect(DEF.maxSpeed).toBe(0);
    expect(DEF.facing).toEqual(ENEMIES.weaponTower.facing);
    expect(DEF.threat).toBe(ENEMIES.weaponTower.threat);
    expect(DEF.notFirst).toBe(true);
    expect(DEF.spawn).toBe('objective');
    expect(2 * LASER.half).toBeLessThan(hullWidth(world().behemoth));
    expect(DEF.callout).toMatchObject({ per: 'first' });
    expect(DEF.callout!.text.split('\n')[0]).toBe('Heavy laser towers');
    expect(kindAdvice('laserTower')).toMatch(/targeting laser/);
    expect(RECOGNITION.find((g) => g.id === 'fixed')!.kinds).toContain('laserTower');
  });

  it('centres its run on where the hull will be as the rake passes the middle, touching down half the rake short of it, toward the tower; the lane stays put however the hull steers', () => {
    const w = world();
    const e = tower(w, 420, 80);
    const b = w.behemoth;
    const lead = DEF.aimTime + LASER.beam / 2;
    let at = { x: 0, y: 0 };
    run(w, 3, () => {
      at = { x: b.x + b.vx * lead, y: b.y + b.vy * lead };
      return w.lanes.length > 0;
    });
    const lane = w.lanes[0]!;
    expect(lane.id).toBe(e.id);
    expect(laneDistance(lane, at.x, at.y)).toBeLessThan(0.5);
    expect(laneDistance({ x0: lane.sx, y0: lane.sy, x1: lane.x1, y1: lane.y1 }, at.x, at.y)).toBeLessThan(0.5);
    expect(Math.hypot(lane.sx - at.x, lane.sy - at.y)).toBeCloseTo(LASER.rake / 2);
    expect(Math.hypot(lane.x1 - at.x, lane.y1 - at.y)).toBeCloseTo(LASER.rake / 2);
    // It runs outward, away from the tower; the beam comes due in the warning, over the rake's time.
    expect(Math.hypot(lane.x1 - e.x, lane.y1 - e.y)).toBeGreaterThan(Math.hypot(lane.sx - e.x, lane.sy - e.y) + LASER.rake - 1);
    expect(lane.t).toBeCloseTo(DEF.aimTime);
    expect(lane.beam).toBeCloseTo(LASER.beam);
    const fixed = { ...lane };
    run(w, DEF.aimTime * 0.9, () => false, 1);
    for (const k of ['x0', 'y0', 'sx', 'sy', 'x1', 'y1'] as const) expect(lane[k]).toBe(fixed[k]);
  });

  it('a hull holding its course at its least, cruise, and top speed is crossed by the rake at the middle of its run, from a tower ahead, abeam, behind, or past the frame', () => {
    for (const throttle of [-1, 0, 1] as const) {
      for (const [dx, dy] of [[320, 0], [300, 90], [0, 140], [-150, 60], [800, 40]] as const) {
        const w = world();
        const b = w.behemoth;
        for (let i = 0; i < 400; i++) stepWorld(w, { ...IDLE_COMMAND, throttle, aimX: b.x + 200, aimY: b.y });
        const e = tower(w, dx, dy);
        let laid = -1;
        let nearest = Infinity;
        let when = 0;
        for (let i = 0; i < 400; i++) {
          stepWorld(w, { ...IDLE_COMMAND, throttle, aimX: b.x + 200, aimY: b.y });
          const l = w.lanes.find((l) => l.id === e.id);
          if (laid < 0 && l) laid = w.tick;
          if (laid >= 0 && !l) break;
          if (l?.phase !== 'beam') continue;
          // Where the rake's head is now.
          const len = Math.hypot(l.x1 - l.sx, l.y1 - l.sy);
          const m = Math.hypot(l.sx + ((l.x1 - l.sx) * l.d) / len - b.x, l.sy + ((l.y1 - l.sy) * l.d) / len - b.y);
          if (m < nearest) [nearest, when] = [m, (w.tick - laid) / 60];
        }
        const what = `throttle ${throttle}, tower at ${dx}, ${dy}`;
        // Within a step of the rake's (5) and the hull's travel, at the middle of the run's time.
        expect(nearest, what).toBeLessThan(4);
        expect(Math.abs(when - (DEF.aimTime + LASER.beam / 2)), what).toBeLessThan(0.05);
      }
    }
  }, 20_000);

  it('the hull holding its course is hit once; steering hard out of the lane clears it (8 seeds)', () => {
    for (let seed = 1; seed <= 8; seed++) {
      expect(dodge(320, 0, 0, seed), `seed ${seed}`).toBe(1);
      expect(dodge(320, 0, -1, seed), `seed ${seed}`).toBe(0);
      expect(dodge(320, 0, 1, seed), `seed ${seed}`).toBe(0);
    }
  }, 20_000);

  it('the targeting laser does no harm; the rake hits the hull, the trailer, a drone, and a unit it crosses, once each, and nothing beside it', () => {
    const w = world(1, true);
    const b = w.behemoth;
    // The tower ahead on the hull's line; it strikes just ahead of the hull and rakes back over it and the trailer.
    const e = standing(w, 'laserTower', b.x + 300, b.y);
    const lane = laid(w, e, { x: b.x + 40, y: b.y }, { x: b.x - 260, y: b.y }, 0.4);
    const inLane = standing(w, 'heavyTank', b.x - 150, b.y + 3);
    const beside = standing(w, 'heavyTank', b.x - 150, b.y + 40);
    const d = { id: 9001, bay: 0, x: 0, y: b.y - 2, heading: 0, hp: 100, radius: 3, task: 'repair' as const, target: null, spot: 0, working: false, alive: true };
    const off = { ...d, id: 9002, y: b.y + 40 };
    w.drones.push(d, off);
    // Everything held where it stands against the hull as it rolls on.
    const x = b.x;
    const hold = () => {
      const dx = b.x - x;
      d.x = off.x = x - 200 + dx;
      inLane.x = beside.x = x - 150 + dx;
      e.x = x + 300 + dx;
      Object.assign(lane, { x0: x + 300 + dx, sx: x + 40 + dx, x1: x - 260 + dx });
    };
    const steps = (s: number) => {
      const seen: SimEvent[] = [];
      for (let i = 0; i < s * 60; i++) {
        hold();
        step(w);
        seen.push(...w.events);
        w.events.length = 0;
      }
      return seen;
    };
    const aim = steps(0.3);
    expect(lane.phase).toBe('aim');
    expect(aim.filter((ev) => ev.type === 'behemothHit' || ev.type === 'trailerHit')).toHaveLength(0);
    const beam = steps(1.4);
    expect(beam.filter((ev) => ev.type === 'laserBeam')).toHaveLength(1);
    expect(hullHits(beam)).toHaveLength(1);
    expect(hullHits(beam)[0]!.damage).toBe(BEAM.damage);
    expect(beam.filter((ev) => ev.type === 'trailerHit')).toHaveLength(1);
    expect(d.hp).toBe(100 - BEAM.damage);
    expect(off.hp).toBe(100);
    expect(inLane.hp).toBeLessThan(inLane.def.hp);
    expect(beside.hp).toBe(beside.def.hp);
    // Raked out: the lane is gone and the tower reloads.
    expect(w.lanes).toHaveLength(0);
    expect(e.cooldown).toBeGreaterThan(WEAPONS.towerLaser.reload * 0.8);
  });

  it('a tower cleared off the field behind the frame with its lane laid still fires it, from where it stood, and the hull in it is hit; one destroyed or stunned before its beam fires nothing (8 seeds)', () => {
    const fired = (seed: number, end: 'culled' | 'destroyed' | 'stunned') => {
      const w = world(seed);
      const e = tower(w, 320);
      run(w, 3, () => w.lanes.length > 0);
      const lane = w.lanes[0]!;
      expect(lane.phase).toBe('aim');
      const from = { x: lane.x0, y: lane.y0 };
      if (end === 'culled') e.x = w.frame.left - 500;
      else if (end === 'destroyed') destroyEnemy(w, e, 'shot');
      else stun(e, 30);
      const seen = run(w, DEF.aimTime + LASER.beam + 0.1);
      if (end === 'culled') {
        expect(w.enemies.includes(e)).toBe(false);
        expect({ x: lane.x0, y: lane.y0 }).toEqual(from);
      }
      return { hits: hullHits(seen).length, beams: seen.filter((ev) => ev.type === 'laserBeam').length, lanes: w.lanes.length };
    };
    for (let seed = 1; seed <= 8; seed++) {
      expect(fired(seed, 'culled'), `seed ${seed}`).toEqual({ hits: 1, beams: 1, lanes: 0 });
      expect(fired(seed, 'destroyed'), `seed ${seed}`).toEqual({ hits: 0, beams: 0, lanes: 0 });
      expect(fired(seed, 'stunned'), `seed ${seed}`).toEqual({ hits: 0, beams: 0, lanes: 0 });
    }
  }, 20_000);

  it('a lane its tower left behind kills no kill of the player’s either', () => {
    const w = world();
    const b = w.behemoth;
    const e = standing(w, 'laserTower', b.x + 300, b.y + 100);
    laid(w, e, { x: b.x + 200, y: b.y + 100 }, { x: b.x - 100, y: b.y + 100 }, 0.5);
    const tank = standing(w, 'lightTank', b.x + 150, b.y + 100);
    tank.hp = 1;
    step(w);
    e.x = w.frame.left - 500;
    const seen = run(w, 2);
    expect(w.enemies.includes(e)).toBe(false);
    expect(tank.alive).toBe(false);
    expect(seen.some((ev) => ev.type === 'enemyBurned' && ev.id === tank.id)).toBe(true);
    expect(w.stats).toMatchObject({ kills: 0, salvage: 0 });
  });

  it('a unit it kills is no kill of the player’s: nothing counted, nothing paid; the mode’s targets take nothing', () => {
    const w = world();
    const b = w.behemoth;
    const e = standing(w, 'laserTower', b.x + 300, b.y + 100);
    laid(w, e, { x: b.x + 200, y: b.y + 100 }, { x: b.x - 100, y: b.y + 100 });
    const tank = standing(w, 'lightTank', b.x + 150, b.y + 100);
    tank.hp = 1;
    const gun = standing(w, 'gunEmplacement', b.x + 100, b.y + 100);
    gun.objective = true;
    const post = standing(w, 'commandPost', b.x + 50, b.y + 102);
    post.objective = true;
    const seen = run(w, 1.5);
    expect(tank.alive).toBe(false);
    expect(seen.some((ev) => ev.type === 'enemyBurned' && ev.id === tank.id)).toBe(true);
    expect(seen.some((ev) => ev.type === 'enemyDestroyed')).toBe(false);
    expect(w.stats).toMatchObject({ kills: 0, salvage: 0 });
    expect(gun.hp).toBe(gun.def.hp);
    expect(post.hp).toBe(post.def.hp);
  });

  it('cuts a furrow: a wood catches, a house comes down, open ground is left (only scorched, as drawn); a Breach fortress’s wall takes nothing', () => {
    const w = world();
    const b = w.behemoth;
    const ts = w.terrain.tileSize;
    const row = Math.floor((b.y + 100) / ts);
    const y = (row + 0.5) * ts;
    const col = (x: number) => Math.floor(x / ts);
    const [wood, house, open] = [col(b.x + 150), col(b.x + 100), col(b.x + 50)];
    lay(w, wood, row, 'forest');
    lay(w, house, row, 'building');
    const e = standing(w, 'laserTower', b.x + 300, y);
    laid(w, e, { x: b.x + 200, y }, { x: b.x - 60, y });
    run(w, 1.2);
    expect(burning(w, wood, row)).toBe(true);
    expect(w.terrain.tile(house, row)!.state).toBe('destroyed');
    // Burning fuel on open ground would set alight the units in the lane, and fire is a kill of the player's.
    expect(burning(w, open, row)).toBe(false);
    expect(w.terrain.tile(open, row)!.mat).toBe('ground');

    const v = createWorld({ ...OPTS, seed: 3, objective: { mode: 'breach', strength: 'normal' } });
    v.encounter.off = true;
    const fc = v.terrain.recipe.fortress!.col;
    v.terrain.ensure(0, (fc + 8) * ts);
    const r = Math.floor(v.behemoth.y / ts);
    lay(v, fc, r, 'wall');
    const t = standing(v, 'laserTower', (fc + 6) * ts, (r + 0.5) * ts);
    laid(v, t, { x: (fc + 4) * ts, y: (r + 0.5) * ts }, { x: (fc - 4) * ts, y: (r + 0.5) * ts });
    run(v, 1.2);
    expect(v.terrain.tile(fc, r)!.hp).toBe(MATERIALS.wall.maxHp);
  });

  it('nothing on the ground stops it: over rock, a building, or a wall it lays its lane and the beam reaches the hull', () => {
    for (const mat of ['rock', 'building', 'wall'] as const) {
      const w = world();
      const b = w.behemoth;
      const ts = w.terrain.tileSize;
      const row = Math.floor(b.y / ts);
      for (const c of [Math.floor((b.x + 200) / ts), Math.floor((b.x + 200) / ts) + 1]) for (let r = row - 3; r <= row + 3; r++) lay(w, c, r, mat);
      tower(w, 320, 0);
      run(w, 3, () => w.lanes.length > 0);
      expect(w.lanes, mat).toHaveLength(1);
      expect(hullHits(run(w, DEF.aimTime + LASER.beam + 0.1)).length, mat).toBe(1);
    }
  });

  it('lays and fires from beyond the frame, several screens off', () => {
    const w = world();
    const e = tower(w, 820, 30);
    expect(inFrame(w.frame, e)).toBe(false);
    expect(e.x - frameRight(w.frame)).toBeGreaterThan(w.frame.config.width);
    const seen = run(w, 3, () => w.lanes.length > 0);
    expect(w.lanes).toHaveLength(1);
    run(w, DEF.aimTime + LASER.beam + 0.1, () => false, 0, seen);
    expect(seen.filter((ev) => ev.type === 'laserBeam')).toHaveLength(1);
    expect(hullHits(seen)).toHaveLength(1);
  });

  it('every other armed unit still holds its fire off screen (the railway gun aside)', () => {
    for (const id of Object.keys(ENEMIES) as EnemyId[]) {
      const def = ENEMIES[id];
      if (!def.weapon || def.laser || def.offscreen) continue;
      const w = world();
      const b = w.behemoth;
      const e = spawnEnemy(w, id, frameRight(w.frame) + 60, b.y + 30);
      e.def = { ...def, maxSpeed: 0, accel: 0, fireRange: 2000 };
      for (const g of [e, ...e.guns]) {
        g.cooldown = 0;
        g.turret = Math.atan2(b.y - e.y, b.x - e.x);
      }
      const seen: SimEvent[] = [];
      for (let i = 0; i < 120; i++) {
        e.x = frameRight(w.frame) + 60;
        e.vx = 0;
        step(w);
        seen.push(...w.events);
        w.events.length = 0;
      }
      expect(seen.filter((ev) => (ev.type === 'fire' && ev.owner === 'enemy') || ev.type === 'barrage' || ev.type === 'laserLane'), id).toHaveLength(0);
    }
  }, 20_000);

  it('never drawn from a mix; mostly the entrenched and the long guns, rarely combined arms, never the armored fist or the raiders', () => {
    const rng = new Rng(5);
    for (let i = 0; i < 300; i++) expect(drawUnit(rng, { laserTower: 10, infantry: 1 }, 99)).toBe('infantry');
    expect(DOCTRINES.entrenched.mix.laserTower).toBeGreaterThan(DOCTRINES.combined.mix.laserTower ?? 0);
    expect(DOCTRINES.longGuns.mix.laserTower).toBeGreaterThan(DOCTRINES.combined.mix.laserTower ?? 0);
    expect(DOCTRINES.armoredFist.mix.laserTower).toBeUndefined();
    expect(DOCTRINES.raiders.mix.laserTower).toBeUndefined();
  });

  it("never in a run's opening battle; in a later one, by the doctrine's odds", () => {
    const r = newRun(1, 'class2');
    expect(battleWorldOptions(r, 324, 21, { doctrine: 'longGuns' }).mix!.laserTower).toBeUndefined();
    r.battle = 1;
    expect(battleWorldOptions(r, 324, 21, { doctrine: 'longGuns' }).mix!.laserTower).toBeGreaterThan(0);
  });

  it('a post that buys none is as it would be without the tower in the mix; one that does keeps the field batteries it drew (200 seeds)', () => {
    // A big battle's posts, every one with room for a tower: it is bought at its odds.
    const forces = battleForces(20, 'longGuns', 'temperate', null);
    const { laserTower: odds, ...without } = forces.mix;
    expect(odds).toBeGreaterThan(0);
    let bought = 0;
    let posts = 0;
    for (let seed = 1; seed <= 200; seed++) {
      const plain = planDefenders(seed, { ...forces, mix: without }, 0, 5000);
      expect(planDefenders(seed, { ...forces, mix: { ...without, laserTower: 0 } }, 0, 5000)).toEqual(plain);
      const some = planDefenders(seed, forces, 0, 5000);
      expect(some.map((p) => p.x)).toEqual(plain.map((p) => p.x));
      some.forEach((p, i) => {
        posts++;
        if (!p.laser) return expect(p).toEqual(plain[i]);
        bought++;
        // Paid for without its field batteries: those it drew stay.
        const batteries = (q: typeof p) => q.units.filter((id) => id === 'artillery');
        expect(batteries(p).slice(0, batteries(plain[i]!).length)).toEqual(batteries(plain[i]!));
      });
    }
    expect(bought / posts).toBeGreaterThan(odds! - 0.06);
    expect(bought / posts).toBeLessThan(odds! + 0.06);
  }, 20_000);

  it("a post's tower is put down once the hull is within its reach, far ahead of the rest of its post (8 seeds)", () => {
    for (let seed = 1; seed <= 8; seed++) {
      const w = world(seed);
      w.encounter = createEncounter(seed, { threat: 40, mix: { infantry: 1, heavyTank: 1, laserTower: 1 }, postScale: 1, waveScale: 0 }, w.behemoth.x, w.exitX);
      const post = w.encounter.posts.find((p) => p.laser)!;
      w.encounter.posts = [post];
      w.behemoth.x = post.x - DEF.fireRange - 1;
      w.frame.left = w.behemoth.x - 81;
      stepEncounter(w, 1 / 60);
      expect(w.enemies).toHaveLength(0);
      w.behemoth.x += 2;
      w.frame.left += 2;
      stepEncounter(w, 1 / 60);
      const towers = w.enemies.filter((e) => e.def.laser);
      expect(towers).toHaveLength(1);
      expect(w.enemies).toHaveLength(1);
      expect(inFrame(w.frame, towers[0]!)).toBe(false);
      const at = { x: towers[0]!.x, y: towers[0]!.y };
      // The rest come when the frame reaches the post, as ever; the tower stays where it stood.
      w.frame.left = post.x - w.frame.config.width;
      stepEncounter(w, 1 / 60);
      expect(w.enemies.length).toBeGreaterThan(1);
      expect(w.enemies.filter((e) => e.def.laser)).toHaveLength(1);
      expect({ x: towers[0]!.x, y: towers[0]!.y }).toEqual(at);
    }
  });

  it("a Breach wall's tower: rolled on its own stream, in place of one of its straight-firing guns, put down once the hull is in its reach; the rest of the wall as it was (12 seeds)", () => {
    const fortress = (seed: number, laser?: 'on') => {
      const w = createWorld({ ...OPTS, seed, objective: { mode: 'breach', strength: 'normal', ...(laser ? { laser } : {}) } });
      w.encounter.off = true;
      return w;
    };
    const reach = (w: World) => {
      w.behemoth.x = w.objective.fortress!.x - DEF.fireRange + 1;
      w.frame.left = w.behemoth.x - 81;
      stepWorld(w, IDLE_COMMAND);
    };
    let rolled = 0;
    for (let seed = 1; seed <= 12; seed++) {
      const w = fortress(seed, 'on');
      const plain = fortress(seed);
      const was = plain.objective.fortress!.guns.map((g) => ({ ...g }));
      reach(w);
      const towers = w.enemies.filter((e) => e.def.laser);
      expect(towers).toHaveLength(1);
      expect(towers[0]!.objective).toBe(true);
      expect(w.enemies.filter((e) => e.objective)).toHaveLength(1);
      const now = w.objective.fortress!.guns;
      expect(now.map((g) => [g.x, g.y])).toEqual(was.map((g) => [g.x, g.y]));
      const changed = now.filter((g, i) => g.id !== was[i]!.id);
      expect(changed).toHaveLength(1);
      expect(changed[0]!.id).toBe('laserTower');
      expect(was.find((g) => g.y === changed[0]!.y)!.id).not.toBe(MODES.breach.fortress!.howitzer.unit);
      expect(w.objective.total).toBe(plain.objective.total);
      // At the wall: every gun stands, the tower once.
      w.frame.left = w.objective.fortress!.x - w.frame.config.width;
      stepWorld(w, IDLE_COMMAND);
      expect(w.enemies.filter((e) => e.objective && e.def.laser)).toHaveLength(1);
      expect(w.enemies.filter((e) => e.objective).length).toBe(now.length);
      // By the odds: rolled on a stream of its own, the same for a seed every time.
      const odds = fortress(seed);
      reach(odds);
      const again = fortress(seed);
      reach(again);
      const has = odds.enemies.some((e) => e.def.laser);
      expect(again.enemies.some((e) => e.def.laser)).toBe(has);
      if (has) rolled++;
    }
    expect(MODES.breach.fortress!.laser.chance.normal).toBeGreaterThan(0);
    expect(rolled).toBeLessThan(12);
  }, 20_000);

  it('devLaser puts one in view ahead, or several screens off; it lays at once', () => {
    for (const where of ['near', 'far'] as const) {
      const w = world();
      expect(devLaser(w, where)).toMatch(/tower/);
      const e = w.enemies.find((u) => u.def.laser)!;
      expect(inFrame(w.frame, e)).toBe(where === 'near');
      run(w, 2, () => w.lanes.length > 0);
      expect(w.lanes).toHaveLength(1);
    }
  });
});
