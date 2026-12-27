import { describe, expect, it } from 'vitest';
import type { AddonId } from '../../src/content/addons';
import { CHASSIS, type ChassisId } from '../../src/content/chassis';
import type { ObstacleClass } from '../../src/content/obstacles';
import { MATERIALS, type MaterialId } from '../../src/content/terrain';
import { TERRAIN_GEN } from '../../src/content/tuning';
import { GRADES, gradeBlurb, type Upgrades } from '../../src/content/upgrades';
import { shellsOf, WEAPONS, type WeaponId } from '../../src/content/weapons';
import { addonsFor } from '../../src/dev/scenario';
import {
  applyHit,
  createBehemoth,
  damageComponent,
  footprint,
  IDLE_COMMAND,
  liftOf,
  loadMass,
  massCapacity,
  speedLimits,
  treadDrive,
  treadSets,
  type BehemothState,
  type PlayerCommand,
} from '../../src/sim/behemoth';
import { applyObstacle } from '../../src/sim/collision';
import { openDepot } from '../../src/sim/depot';
import type { SimEvent } from '../../src/sim/events';
import { Rng } from '../../src/sim/rng';
import { fitChassis } from '../../src/sim/upgrades';
import { newRun } from '../../src/sim/run';
import { createWorld, stepWorld, type World } from '../../src/sim/world';

/** The Skimmer (SPEC §5.5): skirts on the tread rules, fast and drifting, skimming water, ice, soft ground, and mines, and unable to crush. */

const TS = TERRAIN_GEN.tileSize;
const ROWS = 40;
const SKIMMER = CHASSIS.skimmer;

function world(chassis: ChassisId, addons: AddonId[] = [], extra: Record<string, WeaponId> = {}): World {
  const w = createWorld({ seed: 1, frameWidth: 480, fieldRows: ROWS, behemoth: newRun(1, chassis, addons, extra).behemoth });
  w.encounter.off = true;
  return w;
}

function setTile(w: World, col: number, row: number, mat: MaterialId) {
  Object.assign(w.terrain.tile(col, row)!, { mat, state: 'intact', hp: MATERIALS[mat].maxHp });
}

/** `width` columns of `mat` across the field from `col`, with open ground from the hull to there and a long way past. */
function band(w: World, col: number, width: number, mat: MaterialId) {
  const from = Math.floor(footprint(w.behemoth).x0 / TS) - 1;
  const to = col + width + 40;
  w.terrain.ensure(from * TS, (to + 1) * TS);
  for (let c = from; c < to; c++) for (let r = 0; r < ROWS; r++) setTile(w, c, r, c >= col && c < col + width ? mat : 'ground');
}

function steps(w: World, n: number, cmd: Partial<PlayerCommand> = {}) {
  for (let i = 0; i < n; i++) {
    stepWorld(w, { ...IDLE_COMMAND, aimX: w.behemoth.x + 200, aimY: w.behemoth.y, ...cmd });
    w.events.length = 0;
  }
}

const aheadCol = (w: World, gap: number) => Math.floor(footprint(w.behemoth).x1 / TS) + gap;
const treadHp = (b: BehemothState) => treadSets(b).reduce((sum, t) => sum + t.integrity.hp, 0);

describe('the Skimmer (SPEC §5.5)', () => {
  it("is faster than the Class II at every speed: about 1.3× its minimum and 1.35× its cruise and top", () => {
    const sk = speedLimits(world('skimmer').behemoth);
    const c2 = speedLimits(world('class2').behemoth);
    expect(sk.min / c2.min).toBeGreaterThan(1.25);
    expect(sk.min / c2.min).toBeLessThan(1.35);
    for (const k of ['cruise', 'top'] as const) {
      expect(sk[k] / c2[k], k).toBeGreaterThan(1.3);
      expect(sk[k] / c2[k], k).toBeLessThan(1.4);
    }
  });

  it('starts at exactly its rating (192 of 192 t, the lightest hull), drawing no lift, and even on both flanks, with the siege howitzer and AP guns in the cupola, at about 0.69× the Class II’s capacity, behind about 0.6× its armor', () => {
    const b = world('skimmer').behemoth;
    const gun = (slot: string) => b.hardpoints.find((h) => h.slot.id === slot)!.weapon?.id ?? null;
    expect([gun('flankL'), gun('flankR'), gun('spine'), gun('pd')]).toEqual(['apGuns', 'apGuns', null, 'pdLaser']);
    // Its own main gun since Dec 26, 2026 (the ballistic missile launcher from Dec 10), and one more
    // small gun than it had (the user's calls from play, Dec 10, 2026).
    expect([gun('turret'), gun('cupola')]).toEqual(['siegeHowitzer', 'apGuns']);
    const turret = b.hardpoints.find((h) => h.slot.id === 'turret')!;
    // On the main trigger, with its default shell (high-explosive) and a full load.
    expect(turret.binding).toBe('lmb');
    expect(turret.shell).toBeNull();
    expect(shellsOf(WEAPONS.siegeHowitzer)[0]).toBe('he');
    expect(turret.ammo).toBe(WEAPONS.siegeHowitzer.ammo);
    expect(turret.ammo).toBe(22);
    expect(loadMass(b)).toBe(192);
    const c2 = world('class2').behemoth;
    expect(massCapacity(b)).toBe(192);
    expect(liftOf(b)).toMatchObject({ carried: 0, draw: 0 });
    expect(speedLimits(b)).toEqual(SKIMMER.speed);
    expect(massCapacity(b) / massCapacity(c2)).toBeCloseTo(0.686, 3);
    for (const arc of ['frontLeft', 'rear', 'left'] as const) expect(b.armor[arc].max / c2.armor[arc].max, arc).toBeCloseTo(0.6, 5);
  });

  it('drifts: slower into a slide and slower out of it than the Class II, and faster sideways once going', () => {
    const slide = (id: ChassisId) => {
      const w = world(id);
      band(w, aheadCol(w, 1), 40, 'ground');
      const b = w.behemoth;
      let reach = 0;
      while (b.vy < 15 && reach < 600) (steps(w, 1, { steer: 1 }), reach++);
      let top = 0;
      for (let i = 0; i < 180; i++) (steps(w, 1, { steer: 1 }), (top = Math.max(top, b.vy)));
      let stop = 0;
      while (Math.abs(b.vy) > 1 && stop < 600) (steps(w, 1), stop++);
      return { reach, top, stop };
    };
    const sk = slide('skimmer');
    const c2 = slide('class2');
    expect(sk.reach).toBeGreaterThan(c2.reach * 1.4);
    expect(sk.stop).toBeGreaterThan(c2.stop * 1.4);
    expect(sk.top).toBeGreaterThan(c2.top * 1.2);
  });

  it('skims deep water, shallows, ice, thin ice, drifts, and dunes at no cost in speed or wear', () => {
    const run = (id: ChassisId, mat: MaterialId) => {
      const w = world(id);
      band(w, aheadCol(w, 1), 50, mat);
      steps(w, 60 * 4, { throttle: 1 });
      return { vx: w.behemoth.vx, treads: treadHp(w.behemoth), label: w.behemoth.wading.label };
    };
    const ground = run('skimmer', 'ground');
    for (const mat of ['water', 'shallows', 'ice', 'thinIce', 'snowdrift', 'dune'] as const) {
      expect(run('skimmer', mat), mat).toEqual(ground);
      // The same ground holds the Class II back, or wears it, or both.
      expect(run('class2', mat), mat).not.toEqual(run('class2', 'ground'));
    }
  });

  it('never cracks thin ice, however heavy it is; a Class II breaks through', () => {
    const cross = (w: World) => {
      const col = aheadCol(w, 1);
      band(w, col, 20, 'thinIce');
      steps(w, 60 * 4);
      let broken = 0;
      for (let c = col; c < col + 20; c++) for (let r = 0; r < ROWS; r++) if (w.terrain.tile(c, r)!.mat !== 'thinIce') broken++;
      return broken;
    };
    // Over 300 t: half again what the ice holds, more than the stock Class II that breaks it.
    const heavy = world('skimmer', ['sponsonL', 'sponsonR'], { spine: 'missileRack', sponsonL: 'missileRack', sponsonR: 'missileRack' });
    expect(loadMass(heavy.behemoth)).toBeGreaterThan(MATERIALS.thinIce.bearing!.limit * 1.5);
    expect(cross(heavy)).toBe(0);
    expect(cross(world('class2'))).toBeGreaterThan(0);
  });

  it('sets off no pressure mine it passes over; a mine hit by a round still goes off', () => {
    const w = world('skimmer');
    const b = w.behemoth;
    const col = aheadCol(w, 1);
    band(w, col, 6, 'mine');
    steps(w, 60 * 5);
    expect(footprint(b).x0).toBeGreaterThan((col + 6) * TS);
    for (let c = col; c < col + 6; c++) for (let r = 0; r < ROWS; r++) expect(w.terrain.tile(c, r)!.mat).toBe('mine');
    // Every section whole: 37.5 each since Dec 26, 2026 (100 in all before).
    expect(treadHp(b)).toBe(150);
    // A round into one: it blows and leaves a crater.
    w.terrain.damage(col, 3, 5, w.events);
    steps(w, 1);
    expect(w.terrain.tile(col, 3)!.mat).toBe('crater');
    // The Class II sets them off as it goes.
    const c2 = world('class2');
    const at = aheadCol(c2, 1);
    band(c2, at, 6, 'mine');
    steps(c2, 60 * 5);
    expect(c2.behemoth.treads.hp).toBeLessThan(c2.behemoth.treads.max);
  });

  it("pays a class more for anything bigger than the trivial class: light as medium, medium as heavy; troops cost what they cost a Class II, hedges nothing", () => {
    /** What meeting `cls` head-on at cruise costs a hull: the share of speed lost, the armor, the drive. */
    const pay = (id: ChassisId, cls: ObstacleClass) => {
      const b = world(id).behemoth;
      b.vx = b.chassis.speed.cruise;
      const armor = b.armor.frontRight.hp + b.armor.frontLeft.hp;
      const treads = treadHp(b);
      const events: SimEvent[] = [];
      applyObstacle(b, cls, events, b.x + 30, b.y + 4);
      return { dip: 1 - b.vx / b.chassis.speed.cruise, armor: armor - b.armor.frontRight.hp - b.armor.frontLeft.hp, treads: treads - treadHp(b), jolts: events.filter((e) => e.type === 'collision').length };
    };
    const close = (a: ReturnType<typeof pay>, b: ReturnType<typeof pay>, what: string) => {
      for (const k of ['dip', 'armor', 'treads', 'jolts'] as const) expect(a[k], `${what} ${k}`).toBeCloseTo(b[k], 9);
    };
    close(pay('skimmer', 'light'), pay('class2', 'medium'), 'light');
    close(pay('skimmer', 'medium'), pay('class2', 'heavy'), 'medium');
    close(pay('skimmer', 'heavy'), pay('class2', 'heavy'), 'heavy');
    close(pay('skimmer', 'rubble'), pay('class2', 'light'), 'rubble');
    close(pay('skimmer', 'trap'), pay('class2', 'heavy'), 'trap');
    close(pay('skimmer', 'trivial'), pay('class2', 'trivial'), 'troops');
    expect(pay('skimmer', 'trivial')).toMatchObject({ dip: 0, armor: 0, jolts: 0 });
    expect(pay('skimmer', 'soft')).toEqual({ dip: 0, armor: 0, treads: 0, jolts: 0 });
  });

  it('has four skirt sections, each hit on its own; losing one costs capacity, and the lift carries what that puts over; all gone is Immobilized', () => {
    expect(SKIMMER.drive).toMatchObject({ kind: 'skirts', noun: 'Skirts' });
    const b = world('skimmer').behemoth;
    const ids = treadSets(b).map((t) => t.id);
    expect(ids).toEqual(['treads', 'skirtFR', 'skirtAL', 'skirtAR']);
    const events: SimEvent[] = [];
    applyHit(b, 'right', 10, new Rng(2), events, b.x, b.y + 20, 'blast', { target: 'treads', bypass: 1 });
    expect(treadSets(b).filter((t) => t.integrity.hp < t.integrity.max)).toHaveLength(1);
    const capacity = massCapacity(b);
    expect(liftOf(b).carried).toBe(0);
    damageComponent(b, 'skirtAR', 37.5, events, 'none');
    expect(massCapacity(b)).toBe(capacity - 48);
    // 192 t on 144: the lift carries the 48 over (SPEC §5.5), so it runs at its rated speeds as its skirts allow.
    expect(liftOf(b).carried).toBe(48);
    expect(liftOf(b).draw).toBeCloseTo(4.8, 10);
    expect(speedLimits(b).cruise).toBe(SKIMMER.speed.cruise * treadDrive(b));
    expect(b.immobilized).toBe(false);
    for (const id of ['treads', 'skirtFR', 'skirtAL']) damageComponent(b, id, 37.5, events, 'none');
    expect(b.immobilized).toBe(true);
    expect(events.filter((e) => e.type === 'immobilized')).toHaveLength(1);
  });

  it('has skirts half again as tough as they were (Dec 26, 2026): 37.5 a section, 150 in all; a section outlasts the 25 that lost it before and goes at 37.5', () => {
    expect(SKIMMER.drive.sets.map((d) => d.hp)).toEqual([37.5, 37.5, 37.5, 37.5]);
    expect(SKIMMER.treadHp).toBe(37.5);
    // What each carries is as it was.
    expect(SKIMMER.drive.sets.map((d) => d.capacity)).toEqual([48, 48, 48, 48]);
    const b = world('skimmer').behemoth;
    expect(treadSets(b).reduce((sum, t) => sum + t.integrity.max, 0)).toBe(150);
    const events: SimEvent[] = [];
    const section = () => treadSets(b).find((t) => t.id === 'skirtAR')!.integrity;
    damageComponent(b, 'skirtAR', 25, events, 'none');
    expect(section().hp).toBe(12.5);
    expect(massCapacity(b)).toBe(192);
    damageComponent(b, 'skirtAR', 12.5, events, 'none');
    expect(section().hp).toBe(0);
    expect(massCapacity(b)).toBe(144);
  });

  it('slows by its skirts’ integrity as a share of the whole, as it did at 25 a section', () => {
    // The same hull on the old figure, for comparison.
    const old = { ...SKIMMER, drive: { ...SKIMMER.drive, sets: SKIMMER.drive.sets.map((d) => ({ ...d, hp: 25 })) }, treadHp: 25 };
    const shares = [0.5, 0.2, 1, 0.75];
    const worn = (c: typeof SKIMMER) => {
      const b = createBehemoth(c, {}, 0, 0);
      treadSets(b).forEach((t, i) => (t.integrity.hp = t.integrity.max * shares[i]!));
      return b;
    };
    expect(treadDrive(worn(SKIMMER))).toBeCloseTo(treadDrive(worn(old)), 12);
    expect(speedLimits(worn(SKIMMER))).toEqual(speedLimits(worn(old)));
  });

  it('takes the treads’ grade and Harden as shares of 37.5, by the rule every upgraded integrity goes by (rounded to whole points)', () => {
    const section = (u: Upgrades) => fitChassis(SKIMMER, u).drive.sets.map((d) => d.hp);
    const harden = (level: number): Upgrades => ({ grades: {}, mods: { treads: { harden: level } } });
    expect(section(harden(1))).toEqual([45, 45, 45, 45]);
    // 52.5, rounded up: every upgraded integrity in the game is whole points (`fitChassis`).
    expect(section(harden(2))).toEqual([53, 53, 53, 53]);
    expect(section(harden(3))).toEqual([60, 60, 60, 60]);
    expect(section({ grades: { treads: 2 }, mods: {} })).toEqual([45, 45, 45, 45]);
    expect(section({ grades: { treads: 3 }, mods: {} })).toEqual([53, 53, 53, 53]);
    // Load moves what each carries, not its integrity.
    expect(fitChassis(SKIMMER, { grades: {}, mods: { treads: { load: 1 } } }).drive.sets.map((d) => d.hp)).toEqual([37.5, 37.5, 37.5, 37.5]);
  });

  it('takes no ram plow, outboard treads, trailer, dorsal ring, or twin turret: not fitted, offered, or in the builder', () => {
    const barred: AddonId[] = ['ramPlow', 'outerTreads', 'trailer', 'heavyTrailer', 'superTrailer', 'dorsalRing', 'twinTurret'];
    for (const id of barred) expect(SKIMMER.addonMounts[id], id).toBeUndefined();
    expect(createBehemoth(SKIMMER, {}, 0, 0, barred).addons).toEqual([]);
    const run = newRun(1, 'skimmer');
    for (let battle = 1; battle <= 30; battle++) {
      const depot = openDepot({ seed: 7, battle }, run.behemoth, battle, battle % 3);
      for (const item of depot.addons) expect(barred, `battle ${battle}`).not.toContain(item.addon);
      expect(depot.modules).toEqual([]);
    }
    const offered = addonsFor(new URLSearchParams({ chassis: 'skimmer' }));
    expect(offered.length).toBeGreaterThan(0);
    for (const id of barred) expect(offered).not.toContain(id);
  });

  it("names the drive's grades in its own words, and the Class II's as they were", () => {
    expect(gradeBlurb(GRADES.treads[2], 'treads')).toBe('Wider links on every tread set: tougher, carry more.');
    expect(gradeBlurb(GRADES.treads[3], 'treads')).toBe('Heavy running gear for a heavy machine, every set.');
    for (const gen of [2, 3] as const) {
      expect(gradeBlurb(GRADES.treads[gen], 'skirts')).toMatch(/skirt/);
      expect(gradeBlurb(GRADES.treads[gen], 'legs')).toMatch(/leg/);
      expect(gradeBlurb(GRADES.treads[gen], 'skirts')).not.toMatch(/tread/i);
    }
    expect(gradeBlurb(GRADES.reactor[2], 'skirts')).toBe(GRADES.reactor[2].blurb);
  });
});
