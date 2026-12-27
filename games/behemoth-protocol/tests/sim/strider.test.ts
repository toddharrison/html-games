import { describe, expect, it } from 'vitest';
import type { AddonId } from '../../src/content/addons';
import { CHASSIS, type ChassisId } from '../../src/content/chassis';
import type { EnemyId } from '../../src/content/enemies';
import { OBSTACLE_CLASSES } from '../../src/content/obstacles';
import { STRUCTURES, type StructureId } from '../../src/content/structures';
import { MATERIALS, type MaterialId, type TileState } from '../../src/content/terrain';
import { RAM, TERRAIN_BLAST, TERRAIN_GEN } from '../../src/content/tuning';
import { WEAPONS } from '../../src/content/weapons';
import { addonsFor } from '../../src/dev/scenario';
import {
  applyHit,
  createBehemoth,
  damageComponent,
  footprint,
  IDLE_COMMAND,
  lateralLimit,
  loadMass,
  massCapacity,
  speedLimits,
  treadSets,
  type BehemothState,
  type PlayerCommand,
} from '../../src/sim/behemoth';
import { openDepot } from '../../src/sim/depot';
import { spawnEnemy } from '../../src/sim/enemies';
import type { Enemy } from '../../src/sim/entities';
import type { SimEvent } from '../../src/sim/events';
import { Rng } from '../../src/sim/rng';
import { newRun } from '../../src/sim/run';
import { feet } from '../../src/sim/strider';
import { spawnProjectile } from '../../src/sim/weapons';
import { createWorld, stepWorld, type World } from '../../src/sim/world';

/** The Strider (SPEC §5.5): four legs on the tread rules; it steps over nearly everything, crushes only under a foot, and fires over low cover. */

const TS = TERRAIN_GEN.tileSize;
const ROWS = 40;
const STRIDER = CHASSIS.strider;

/** A battle on `chassis`, the hull set in the middle of a row (so its feet are in the rows either side) on open ground. */
function world(chassis: ChassisId = 'strider', addons: AddonId[] = []): World {
  const w = createWorld({ seed: 1, frameWidth: 480, fieldRows: ROWS, behemoth: newRun(1, chassis, addons).behemoth });
  w.encounter.off = true;
  const b = w.behemoth;
  b.y = Math.floor(b.y / TS) * TS + TS / 2;
  clear(w, Math.floor(footprint(b).x0 / TS) - 1, 120);
  return w;
}

function setTile(w: World, col: number, row: number, mat: MaterialId, state: TileState = 'intact') {
  const t = w.terrain.tile(col, row)!;
  Object.assign(t, { mat, state, hp: state === 'destroyed' ? 0 : MATERIALS[mat].maxHp });
  delete t.art;
}

function clear(w: World, from: number, cols: number) {
  w.terrain.ensure(from * TS, (from + cols + 1) * TS);
  for (let c = from; c < from + cols; c++) for (let r = 0; r < ROWS; r++) setTile(w, c, r, 'ground');
}

/** `width` columns of `mat` across the field from `col`. */
function band(w: World, col: number, width: number, mat: MaterialId, state: TileState = 'intact') {
  for (let c = col; c < col + width; c++) for (let r = 0; r < ROWS; r++) setTile(w, c, r, mat, state);
}

function steps(w: World, n: number, cmd: Partial<PlayerCommand> = {}, log: SimEvent[] = []): SimEvent[] {
  for (let i = 0; i < n; i++) {
    stepWorld(w, { ...IDLE_COMMAND, aimX: w.behemoth.x + 200, aimY: w.behemoth.y, ...cmd });
    log.push(...w.events);
    w.events.length = 0;
  }
  return log;
}

/** A unit that holds still; `armed` keeps its gun. */
function parked(w: World, id: EnemyId, x: number, y: number, armed = false): Enemy {
  const e = spawnEnemy(w, id, x, y);
  e.def = { ...e.def, maxSpeed: 0, accel: 0, ...(armed ? {} : { fireRange: 0 }) };
  if (!armed) e.guns = [];
  e.vx = 0;
  return e;
}

const aheadCol = (w: World, gap: number) => Math.floor(footprint(w.behemoth).x1 / TS) + gap;
const rowOf = (y: number) => Math.floor(y / TS);
const legHp = (b: BehemothState) => treadSets(b).map((t) => t.integrity.hp);
const armor = (b: BehemothState) => Object.values(b.armor).map((a) => a.hp);
const collisions = (log: SimEvent[]) => log.filter((e) => e.type === 'collision');

describe('the Strider (SPEC §5.5)', () => {
  it("has the Class II's speeds on open ground, 0.8× its capacity, 0.7× its armor, and the quickest sidestep (×1.5)", () => {
    const st = world().behemoth;
    const c2 = world('class2').behemoth;
    const s = speedLimits(st);
    const c = speedLimits(c2);
    for (const k of ['min', 'cruise', 'top'] as const) expect(s[k] / c[k], k).toBeCloseTo(1, 1);
    expect(massCapacity(st)).toBe(224);
    expect(massCapacity(st) / massCapacity(c2)).toBeCloseTo(0.8, 5);
    for (const arc of ['frontLeft', 'frontRight', 'rear', 'left', 'right'] as const) expect(st.armor[arc].max / c2.armor[arc].max, arc).toBeCloseTo(0.7, 5);
    // Sideways at cruise: as fast as steering allows, against the Class II's.
    const side = (b: BehemothState) => Math.min(lateralLimit(b), speedLimits(b).cruise * b.chassis.lateral.maxRatio);
    expect(side(st) / side(c2)).toBeGreaterThan(1.4);
    expect(side(st) / side(c2)).toBeLessThan(1.6);
    expect(STRIDER.lateral.accel / CHASSIS.class2.lateral.accel).toBeCloseTo(1.5, 1);
  });

  it('starts at 95% of its capacity, even on both flanks, with the heavy laser, AP guns in the cupola, and the deck bay on its back empty', () => {
    const b = world().behemoth;
    // Over the others' 85–90%, so it starts symmetric (as the Skimmer does).
    expect(loadMass(b)).toBe(212);
    expect(loadMass(b) / massCapacity(b)).toBeCloseTo(0.95);
    expect(b.deck).toEqual([null]);
    expect(STRIDER.deckBays).toHaveLength(1);
    expect(STRIDER.deckBays![0]!.hangar).toBeUndefined();
    const gun = (slot: string) => b.hardpoints.find((h) => h.slot.id === slot)?.weapon?.id ?? null;
    // Its own main gun, and one more small gun than it had (the user's calls from play, Dec 10, 2026).
    expect([gun('turret'), gun('cupola'), gun('chin'), gun('flankL'), gun('flankR'), gun('pd')]).toEqual(['heavyLaser', 'apGuns', 'autocannon', 'apGuns', 'apGuns', 'pdLaser']);
    // The cupola is on the turret's roof, not on its ring: it turns on its own, all round.
    const cupola = STRIDER.hardpoints.find((s) => s.id === 'cupola')!;
    expect(cupola).toMatchObject({ size: 'S', arc: { center: 0, half: 180 }, mount: STRIDER.turrets[0]!.pivot });
    expect(cupola.ring).toBeUndefined();
  });

  it('walks over rubble, a wreck, craters, tank traps, drifts, dunes, and rock at full speed and no cost, leaving them standing; rock turns it aside not at all', () => {
    const run = (chassis: ChassisId, mat: MaterialId, state: TileState = 'intact') => {
      const w = world(chassis);
      const col = aheadCol(w, 1);
      band(w, col, 30, mat, state);
      const y = w.behemoth.y;
      const log = steps(w, 60 * 4, { throttle: 1 });
      const b = w.behemoth;
      const standing = (w.terrain.tile(col + 2, rowOf(y))!.mat === mat && w.terrain.tile(col + 2, rowOf(y) - 1)!.mat === mat) || mat === 'ground';
      return { vx: b.vx, y: b.y, legs: legHp(b), armor: armor(b), label: b.wading.label, jolts: collisions(log).length, standing };
    };
    const ground = run('strider', 'ground');
    const cases: [MaterialId, TileState][] = [
      ['building', 'destroyed'],
      ['wreck', 'intact'],
      ['crater', 'intact'],
      ['tankTrap', 'intact'],
      ['snowdrift', 'intact'],
      ['dune', 'intact'],
      ['rock', 'intact'],
    ];
    for (const [mat, state] of cases) {
      expect(run('strider', mat, state), mat).toEqual(ground);
      // Something there for a tracked hull: rubble, a wreck, a trap belt, and rock cost it, drifts and dunes hold it to cruise.
      if (mat !== 'crater') expect(run('class2', mat, state), mat).not.toEqual(run('class2', 'ground'));
    }
  });

  it('wades deep water at cruise with no wear; a Class II drops to its minimum and wears its treads', () => {
    const run = (chassis: ChassisId) => {
      const w = world(chassis);
      band(w, aheadCol(w, 1), 50, 'water');
      steps(w, 60 * 4, { throttle: 1 });
      return { b: w.behemoth, legs: legHp(w.behemoth) };
    };
    const st = run('strider');
    expect(st.b.vx).toBeCloseTo(speedLimits(st.b).cruise, 0);
    expect(st.legs).toEqual([25, 25, 25, 25]);
    expect(st.b.wading.label).toBe('WADE');
    const c2 = run('class2');
    expect(c2.b.vx).toBeCloseTo(speedLimits(c2.b).min, 0);
    expect(c2.b.treads.hp).toBeLessThan(100);
  });

  it('lets a light tank and a heavy tank pass under its body untouched, both ways', () => {
    for (const id of ['lightTank', 'heavyTank'] as const) {
      const w = world();
      const b = w.behemoth;
      b.autoEnabled.fill(false);
      const e = parked(w, id, b.x + 60, b.y);
      const before = { legs: legHp(b), armor: armor(b) };
      const log = steps(w, 60 * 5);
      expect(footprint(b).x0, id).toBeGreaterThan(e.x + 10);
      expect(e.alive, id).toBe(true);
      expect(e.hp, id).toBe(e.def.hp);
      expect({ legs: legHp(b), armor: armor(b) }, id).toEqual(before);
      expect(collisions(log), id).toEqual([]);
    }
    // The Class II runs down the light tank and plows the heavy one.
    const c2 = world('class2');
    c2.behemoth.autoEnabled.fill(false);
    const tank = parked(c2, 'heavyTank', c2.behemoth.x + 60, c2.behemoth.y);
    const log = steps(c2, 60 * 5);
    expect(tank.alive).toBe(false);
    expect(collisions(log).map((e) => e.type === 'collision' && e.obstacle)).toContain('medium');
  });

  it('crushes troops and a light vehicle under a foot, for nothing; the same between its feet go untouched', () => {
    const w = world();
    const b = w.behemoth;
    b.autoEnabled.fill(false);
    const foot = STRIDER.drive.sets[0]!.anchors[0]!;
    const under = [parked(w, 'infantry', b.x + 60, b.y + foot.y), parked(w, 'lightTank', b.x + 110, b.y + foot.y)];
    const between = [parked(w, 'infantry', b.x + 60, b.y), parked(w, 'lightTank', b.x + 110, b.y)];
    const before = { legs: legHp(b), armor: armor(b) };
    const log = steps(w, 60 * 7);
    expect(footprint(b).x0).toBeGreaterThan(b.x - 100);
    for (const e of under) expect(e.alive, e.def.id).toBe(false);
    expect(log.filter((e) => e.type === 'enemyDestroyed' && e.cause === 'crushed')).toHaveLength(2);
    for (const e of between) expect(e.alive, e.def.id).toBe(true);
    expect({ legs: legHp(b), armor: armor(b) }).toEqual(before);
    expect(collisions(log)).toEqual([]);
  });

  it('sets off a mine under a foot, which takes that leg alone; one between its feet stays put', () => {
    const w = world();
    const b = w.behemoth;
    const col = aheadCol(w, 2);
    const left = rowOf(b.y + STRIDER.drive.sets[0]!.anchors[0]!.y);
    const middle = rowOf(b.y);
    setTile(w, col, left, 'mine');
    setTile(w, col, middle, 'mine');
    steps(w, 60 * 5);
    expect(footprint(b).x0).toBeGreaterThan((col + 1) * TS);
    expect(w.terrain.tile(col, left)!.mat).toBe('crater');
    expect(w.terrain.tile(col, middle)!.mat).toBe('mine');
    // The left fore leg came down on it; the left aft leg walks through the crater after it.
    const hit = 30 * TERRAIN_BLAST.under;
    expect(legHp(b)).toEqual([25 - hit, 25, 25, 25]);
  });

  it('shoulders through a bunker and a wall at full cost: the legs and the front armor pay, and it slows', () => {
    for (const mat of ['bunker', 'wall'] as const) {
      const w = world();
      const b = w.behemoth;
      const col = aheadCol(w, 2);
      band(w, col, 1, mat);
      const before = { legs: legHp(b), front: b.armor.frontLeft.hp + b.armor.frontRight.hp };
      let slowest = Infinity;
      let cruise = 0;
      const log: SimEvent[] = [];
      for (let i = 0; i < 60 * 4; i++) {
        steps(w, 1, {}, log);
        if (collisions(log).length === 0) cruise = b.vx;
        else slowest = Math.min(slowest, b.vx);
      }
      expect(collisions(log).every((e) => e.type === 'collision' && e.obstacle === 'heavy'), mat).toBe(true);
      expect(collisions(log).length, mat).toBeGreaterThan(0);
      expect(slowest, mat).toBeLessThan(cruise * (1 - OBSTACLE_CLASSES.heavy.speedDip) + 0.5);
      expect(legHp(b).every((hp, i) => hp < before.legs[i]!), mat).toBe(true);
      expect(b.armor.frontLeft.hp + b.armor.frontRight.hp, mat).toBeLessThan(before.front);
      expect(w.terrain.tile(col, rowOf(b.y))!.state, mat).toBe('flattened');
    }
  });

  it('shoulders through a large building as any hull does, but steps over a small one', () => {
    const run = (structure: StructureId | null) => {
      const w = world();
      const b = w.behemoth;
      const col = aheadCol(w, 2);
      band(w, col, 1, 'building');
      if (structure) {
        const d = STRUCTURES[structure];
        for (let r = 0; r < ROWS; r++) w.terrain.tile(col, r)!.art = { kind: 'structure', id: structure, style: 0, cols: d.cols, rows: d.rows, dc: 0, dr: 0, uid: 1 };
      }
      const log = steps(w, 60 * 3);
      return { jolts: collisions(log).map((e) => e.type === 'collision' && e.obstacle), state: w.terrain.tile(col, rowOf(b.y))!.state };
    };
    const tower = run('tower');
    expect(tower.jolts.length).toBeGreaterThan(0);
    expect(new Set(tower.jolts)).toEqual(new Set(['medium']));
    expect(tower.state).toBe('flattened');
    expect(run(null)).toEqual({ jolts: [], state: 'intact' });
    expect(run('house')).toEqual({ jolts: [], state: 'intact' });
  });

  it('rams a siege tank with no ram gear', () => {
    const w = world();
    const b = w.behemoth;
    // Its autos hold fire: the ram alone is what's measured.
    b.autoEnabled = [false, false, false, false];
    const e = parked(w, 'siegeTank', b.x + 70, b.y);
    let impact = 0;
    const log: SimEvent[] = [];
    for (let i = 0; i < 60 * 3 && collisions(log).length === 0; i++) {
      impact = b.vx / b.chassis.speed.cruise;
      steps(w, 1, {}, log);
    }
    expect(collisions(log)).toHaveLength(1);
    expect(collisions(log)[0]).toMatchObject({ obstacle: 'heavy' });
    // The unit takes its ram damage at the impact speed, with nothing added for gear.
    expect(e.def.hp - e.hp).toBeCloseTo(e.def.ramDamage! * impact * (1 + RAM.gearDamage * 0), 0);
  });

  it('has four legs, each hit on its own; a lost leg slows it; all four gone is Immobilized', () => {
    expect(STRIDER.drive).toMatchObject({ kind: 'legs', noun: 'Legs' });
    const b = world().behemoth;
    expect(treadSets(b).map((t) => t.id)).toEqual(['treads', 'legFR', 'legAL', 'legAR']);
    const events: SimEvent[] = [];
    applyHit(b, 'right', 10, new Rng(2), events, b.x, b.y + 20, 'blast', { target: 'treads', bypass: 1 });
    expect(treadSets(b).filter((t) => t.integrity.hp < t.integrity.max)).toHaveLength(1);
    const capacity = massCapacity(b);
    const cruise = speedLimits(b).cruise;
    damageComponent(b, 'legAR', 25, events, 'none');
    expect(massCapacity(b)).toBe(capacity - 56);
    // With three legs under 212 t it's overloaded: it limps.
    expect(speedLimits(b).cruise).toBeLessThan(cruise * 0.8);
    expect(feet(b).map((f) => f.id)).toEqual(['treads', 'legFR', 'legAL']);
    expect(b.immobilized).toBe(false);
    for (const id of ['treads', 'legFR', 'legAL']) damageComponent(b, id, 25, events, 'none');
    expect(b.immobilized).toBe(true);
    expect(events.filter((e) => e.type === 'immobilized')).toHaveLength(1);
  });
});

describe('the Strider fires over low cover, and is fired at over it (SPEC §5.5)', () => {
  /** A battle with `cover` in a column across the field ahead and a light tank behind it, the hull holding back. */
  function standoff(chassis: ChassisId, cover: 'hedgerow' | 'wall' | 'building' | 'tower') {
    const w = world(chassis);
    const b = w.behemoth;
    b.vx = 0;
    const col = Math.floor((b.x + 50) / TS);
    band(w, col, 1, cover === 'tower' ? 'building' : cover);
    if (cover === 'tower') for (let r = 0; r < ROWS; r++) w.terrain.tile(col, r)!.art = { kind: 'structure', id: 'tower', style: 0, cols: 4, rows: 4, dc: 0, dr: 0, uid: 1 };
    const e = parked(w, 'lightTank', (col + 3) * TS, b.y, true);
    return { w, b, e, col };
  }

  it("rounds cross a hedge, a wall, and a small building both ways; a large building stops them", () => {
    const exchange = (chassis: ChassisId, cover: 'hedgerow' | 'wall' | 'building' | 'tower') => {
      const { w, b, e, col } = standoff(chassis, cover);
      // No point defense: whether the round comes back is the cover's doing, not an intercept's roll.
      b.hardpoints.find((h) => h.slot.id === 'pd')!.weapon = null;
      // Fired at each other along the line between them.
      const out = spawnProjectile(w, 'player', WEAPONS.apGuns, b.x + 20, b.y, 0);
      const back = spawnProjectile(w, 'enemy', WEAPONS.lightTankGun, e.x - 10, e.y, Math.PI);
      const hp = e.hp;
      const front = b.armor.frontLeft.hp + b.armor.frontRight.hp;
      for (let i = 0; i < 30 && (out.alive || back.alive); i++) stepWorld(w, { ...IDLE_COMMAND, throttle: -1 });
      const tile = w.terrain.tile(col, rowOf(b.y))!;
      return { out: e.hp < hp, back: b.armor.frontLeft.hp + b.armor.frontRight.hp < front, cover: tile.hp === MATERIALS[tile.mat].maxHp };
    };
    for (const cover of ['hedgerow', 'wall', 'building'] as const) {
      expect(exchange('strider', cover), cover).toEqual({ out: true, back: true, cover: true });
    }
    expect(exchange('strider', 'tower')).toEqual({ out: false, back: false, cover: false });
    // The Class II's fire is what it was: a hedge stops nothing, a wall and a building stop both ways.
    expect(exchange('class2', 'hedgerow')).toEqual({ out: true, back: true, cover: true });
    for (const cover of ['wall', 'building', 'tower'] as const) expect(exchange('class2', cover), cover).toEqual({ out: false, back: false, cover: false });
  });

  it('its autos pick the unit behind low cover, and the unit opens fire on it; behind a large building neither does, nor at a Class II', () => {
    const duel = (chassis: ChassisId, cover: 'wall' | 'building' | 'tower') => {
      const { w, e } = standoff(chassis, cover);
      // It lives through the hull's fire to answer it, and is loaded at the start.
      e.hp = 1e9;
      e.cooldown = 0;
      const log = steps(w, 60, { throttle: -1 });
      const fired = log.filter((e) => e.type === 'fire');
      return {
        autos: fired.some((e) => e.type === 'fire' && e.owner === 'player' && (e.slot === 'flankL' || e.slot === 'flankR')),
        enemy: fired.some((e) => e.type === 'fire' && e.owner === 'enemy'),
      };
    };
    for (const cover of ['wall', 'building'] as const) {
      expect(duel('strider', cover), cover).toEqual({ autos: true, enemy: true });
      expect(duel('class2', cover), cover).toEqual({ autos: false, enemy: false });
    }
    expect(duel('strider', 'tower')).toEqual({ autos: false, enemy: false });
  });
});

describe("the Strider's fit (SPEC §5.5)", () => {
  it('takes no ram plow, outboard treads, or trailer: none fitted, offered at a depot, or in the builder; modules are, for its deck bay', () => {
    const barred: AddonId[] = ['ramPlow', 'outerTreads', 'trailer', 'heavyTrailer', 'superTrailer'];
    for (const id of barred) expect(STRIDER.addonMounts[id], id).toBeUndefined();
    expect(STRIDER.ram).toBe(0);
    expect(createBehemoth(STRIDER, {}, 0, 0, barred).addons).toEqual([]);
    const run = newRun(1, 'strider');
    let modules = 0;
    for (let battle = 1; battle <= 30; battle++) {
      const depot = openDepot({ seed: 7, battle }, run.behemoth, battle, battle % 3);
      for (const item of depot.addons) expect(barred, `battle ${battle}`).not.toContain(item.addon);
      modules += depot.modules.length;
    }
    expect(modules).toBeGreaterThan(0);
    const offered = addonsFor(new URLSearchParams({ chassis: 'strider' }));
    expect(offered.length).toBeGreaterThan(0);
    for (const id of barred) expect(offered).not.toContain(id);
  });
});
