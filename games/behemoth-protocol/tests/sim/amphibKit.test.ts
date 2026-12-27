import { describe, expect, it } from 'vitest';
import { ADDONS, type AddonId } from '../../src/content/addons';
import { CHASSIS, type ChassisId } from '../../src/content/chassis';
import { DEPOT_ADDONS } from '../../src/content/depot';
import { MATERIALS, type MaterialId } from '../../src/content/terrain';
import { DEPOT, TERRAIN_GEN, WADING } from '../../src/content/tuning';
import { parseRun, serializeRun } from '../../src/save/runSave';
import {
  addonOf,
  footprint,
  hullWidth,
  IDLE_COMMAND,
  loadMass,
  massCapacity,
  speedLimits,
  treadIntegrity,
  treadSets,
  wadingCap,
  type BehemothState,
  type PlayerCommand,
} from '../../src/sim/behemoth';
import { applyAction, loadOf, openDepot, quote } from '../../src/sim/depot';
import { practiceBehemoth } from '../../src/sim/practice';
import { newRun, restoreBehemoth, type RunState } from '../../src/sim/run';
import { createWorld, stepWorld, type World } from '../../src/sim/world';

/**
 * The amphibious kit (SPEC §5.5, §15 "The amphibious kit (Dec 26)"): floats and screws on the treads,
 * on every hull on treads, beside the outboard treads. Deep water wears no tread set, and water holds
 * the hull to half way up to the next speed. Nothing else about the hull changes but its 20 t.
 */

const TRACKED = ['class2', 'lance', 'dreadnought', 'carrier'] as const satisfies readonly ChassisId[];
const ROWS = 20;
const TS = TERRAIN_GEN.tileSize;
const K = WADING.amphib;
const UNDER_WATER = { cruise: 0, min: 0, wear: 0, shallows: 0, waterWear: 0, grip: 1, label: null };

function hull(chassis: ChassisId, addons: AddonId[] = []): BehemothState {
  return restoreBehemoth(newRun(1, chassis, addons).behemoth, 100, ROWS * TS * 0.5);
}

/**
 * The same hull with the kit's 20 t and nothing else: the kit's entry made a mount with no hardpoint,
 * which no rule reads, so what differs from the kit is only what the kit does.
 */
function ballast(b: BehemothState): BehemothState {
  const a = addonOf(b, 'amphibKit')!;
  a.def = { ...ADDONS.amphibKit, kind: 'mount' } as never;
  return b;
}

function world(chassis: ChassisId, addons: AddonId[], seed = 1): World {
  const w = createWorld({ seed, frameWidth: 480, fieldRows: ROWS, behemoth: newRun(seed, chassis, addons).behemoth });
  w.encounter.off = true;
  return w;
}

function setTile(w: World, col: number, row: number, mat: MaterialId) {
  const t = w.terrain.tile(col, row)!;
  t.mat = mat;
  t.state = 'intact';
  t.hp = MATERIALS[mat].maxHp;
}

/** A band of `mat` `width` columns wide across the whole field from `col`, on cleared ground from `col - 3` to `col + width + 30`. */
function crossing(w: World, col: number, width: number, mat: MaterialId) {
  w.terrain.ensure((col - 3) * TS, (col + width + 31) * TS);
  for (let c = col - 3; c <= col + width + 30; c++) for (let r = 0; r < ROWS; r++) setTile(w, c, r, c >= col && c < col + width ? mat : 'ground');
}

function steps(w: World, n: number, cmd: Partial<PlayerCommand> = {}) {
  for (let i = 0; i < n; i++) stepWorld(w, { ...IDLE_COMMAND, aimX: w.behemoth.x + 200, aimY: w.behemoth.y, ...cmd });
}

/** Tread integrity lost, over every set the hull has (its own and the outboard set). */
function treadsLost(b: BehemothState): number {
  return treadSets(b).reduce((sum, t) => sum + t.integrity.max - t.integrity.hp, 0);
}

/**
 * Drives across a band of water `width` columns wide just ahead of the nose, holding `throttle`. Gives
 * the slowest and fastest speed while the ground box was wholly in it, what it wore, and the distance.
 */
function cross(chassis: ChassisId, addons: AddonId[], mat: MaterialId, width: number, throttle: -1 | 0 | 1 = 0) {
  const w = world(chassis, addons);
  const b = w.behemoth;
  const col = Math.floor(footprint(b).x1 / TS) + 3;
  crossing(w, col, width, mat);
  let lo = Infinity;
  let hi = 0;
  let wet = 0;
  const full = (u: typeof b.wading) => (mat === 'water' ? u.min : u.cruise) > 0.99;
  for (let i = 0; i < 60 * 40 && footprint(b).x0 < (col + width + 1) * TS; i++) {
    steps(w, 1, { throttle });
    if (full(b.wading)) {
      lo = Math.min(lo, b.vx);
      hi = Math.max(hi, b.vx);
      wet += b.vx / 60;
    }
  }
  expect(footprint(b).x0, `${chassis} got across`).toBeGreaterThan((col + width) * TS);
  return { b, lo, hi, wet, lost: treadsLost(b) };
}

describe('the amphibious kit on a hull', () => {
  it('is 20 t, priced as the outboard treads, with no integrity, capacity, tread integrity, or width', () => {
    expect(ADDONS.amphibKit.mass).toBe(20);
    expect(DEPOT_ADDONS.amphibKit!.price).toBe(DEPOT_ADDONS.outerTreads!.price);
    for (const chassis of TRACKED) {
      const bare = hull(chassis);
      const b = hull(chassis, ['amphibKit']);
      expect(addonOf(b, 'amphibKit')!.integrity, chassis).toBeNull();
      expect(loadMass(b), chassis).toBe(loadMass(bare) + 20);
      expect(massCapacity(b), chassis).toBe(massCapacity(bare));
      expect(hullWidth(b), chassis).toBe(hullWidth(bare));
      expect(treadSets(b).map((t) => t.integrity), chassis).toEqual(treadSets(bare).map((t) => t.integrity));
      expect(treadIntegrity(b), chassis).toBe(treadIntegrity(bare));
    }
  });

  it('only hulls on treads take it: a Strider or a Skimmer asked for it is built without it', () => {
    const tracked = Object.values(CHASSIS).filter((c) => c.drive.kind === 'treads').map((c) => c.id);
    expect(tracked.sort()).toEqual([...TRACKED].sort());
    for (const c of Object.values(CHASSIS)) expect(c.addonMounts.amphibKit !== undefined, c.id).toBe(c.drive.kind === 'treads');
    for (const chassis of ['strider', 'skimmer'] as const) {
      const snap = practiceBehemoth({ chassis, addons: ['amphibKit', 'sponsonL'], bays: null, weapons: {}, shells: {}, grades: {}, mods: {} });
      expect(snap.addons.map((a) => a.id), chassis).toEqual(['sponsonL']);
    }
    const ok = practiceBehemoth({ chassis: 'carrier', addons: ['amphibKit'], bays: null, weapons: {}, shells: {}, grades: {}, mods: {} });
    expect(ok.addons.map((a) => a.id)).toEqual(['amphibKit']);
  });

  it('sits beside the outboard treads: both, either, or neither', () => {
    for (const chassis of TRACKED) {
      const both = hull(chassis, ['outerTreads', 'amphibKit']);
      // The Lance's prow is built in.
      expect(both.addons.map((a) => a.def.id).filter((id) => id !== 'ramPlow').sort(), chassis).toEqual(['amphibKit', 'outerTreads']);
      expect(hullWidth(both), chassis).toBe(hullWidth(hull(chassis, ['outerTreads'])));
      expect(massCapacity(both), chassis).toBe(massCapacity(hull(chassis, ['outerTreads'])));
    }
  });
});

describe('the speed water holds it to', () => {
  const deep = { ...UNDER_WATER, min: 1, wear: 8, waterWear: 8, label: 'FORD' };
  const shallow = { ...UNDER_WATER, cruise: 1, shallows: 1, label: 'WADE' };
  const drift = { ...UNDER_WATER, cruise: 1, label: 'DRIFT' };

  it('without it: minimum in deep water, cruise in shallows', () => {
    for (const chassis of TRACKED) {
      const b = hull(chassis);
      const lim = speedLimits(b);
      b.wading = deep;
      expect(wadingCap(b), chassis).toBe(lim.min);
      b.wading = shallow;
      expect(wadingCap(b), chassis).toBe(lim.cruise);
      b.wading = UNDER_WATER;
      expect(wadingCap(b), chassis).toBe(Infinity);
    }
  });

  it('with it: half way from minimum to cruise in deep water, from cruise to top in shallows; a drift still holds it to cruise', () => {
    expect(K).toBe(0.5);
    for (const chassis of TRACKED) {
      for (const addons of [['amphibKit'], ['amphibKit', 'outerTreads']] as AddonId[][]) {
        const b = hull(chassis, addons);
        const lim = speedLimits(b);
        b.wading = deep;
        expect(wadingCap(b), `${chassis} ${addons}`).toBeCloseTo(lim.min + (lim.cruise - lim.min) / 2, 9);
        b.wading = shallow;
        expect(wadingCap(b), `${chassis} ${addons}`).toBeCloseTo(lim.cruise + (lim.top - lim.cruise) / 2, 9);
        b.wading = drift;
        expect(wadingCap(b), `${chassis} ${addons}`).toBe(lim.cruise);
      }
    }
  });

  it('with damaged treads and overloaded, the cap scales as the hull’s speeds do', () => {
    for (const chassis of TRACKED) {
      const b = hull(chassis, ['amphibKit']);
      b.wading = deep;
      const whole = wadingCap(b);
      const lim0 = speedLimits(b);
      b.treads.hp = b.treads.max * 0.3;
      for (const d of b.drive) d.hp = d.max * 0.3;
      // Overloaded: the treads' rating halved, so the load is well over it.
      b.chassis = { ...b.chassis, drive: { ...b.chassis.drive, sets: b.chassis.drive.sets.map((s) => ({ ...s, capacity: s.capacity / 2 })) } };
      expect(loadMass(b), chassis).toBeGreaterThan(massCapacity(b));
      const lim = speedLimits(b);
      expect(lim.cruise, chassis).toBeLessThan(lim0.cruise * 0.8);
      const share = lim.cruise / lim0.cruise;
      expect(wadingCap(b), chassis).toBeCloseTo(whole * share, 9);
      expect(wadingCap(b), chassis).toBeCloseTo(lim.min + (lim.cruise - lim.min) / 2, 9);
      b.wading = shallow;
      expect(wadingCap(b), chassis).toBeCloseTo(lim.cruise + (lim.top - lim.cruise) / 2, 9);
    }
  });
});

describe('driving through a river', () => {
  it('deep water: without the kit the treads wear and the hull drops to minimum; with it no wear and half way to cruise', { timeout: 30_000 }, () => {
    for (const chassis of TRACKED) {
      const without = cross(chassis, [], 'water', 8);
      const lim0 = speedLimits(without.b);
      expect(without.lost, chassis).toBeGreaterThan(1);
      expect(without.lo, chassis).toBeCloseTo(lim0.min, 0);

      const kit = cross(chassis, ['amphibKit'], 'water', 8);
      const lim = speedLimits(kit.b);
      expect(kit.lost, chassis).toBe(0);
      expect(kit.lo, chassis).toBeGreaterThan(lim.min + (lim.cruise - lim.min) * 0.45);
      expect(kit.hi, chassis).toBeLessThanOrEqual(lim.min + (lim.cruise - lim.min) * 0.5 + 0.01);
    }
  });

  it('deep water with the outboard treads too: no set wears, the outboard set included', { timeout: 30_000 }, () => {
    for (const chassis of TRACKED) {
      const without = cross(chassis, ['outerTreads'], 'water', 8);
      const outer = addonOf(without.b, 'outerTreads')!.integrity!;
      expect(outer.hp, chassis).toBeLessThan(outer.max);
      const kit = cross(chassis, ['outerTreads', 'amphibKit'], 'water', 8);
      for (const t of treadSets(kit.b)) expect(t.integrity.hp, `${chassis} ${t.id}`).toBe(t.integrity.max);
    }
  });

  it('shallows at full throttle: cruise without it, half way to top with it, and no wear either way', { timeout: 30_000 }, () => {
    for (const chassis of TRACKED) {
      const without = cross(chassis, [], 'shallows', 30, 1);
      const lim0 = speedLimits(without.b);
      expect(without.hi, chassis).toBeLessThanOrEqual(lim0.cruise + 0.01);
      expect(without.lost, chassis).toBe(0);
      const kit = cross(chassis, ['amphibKit'], 'shallows', 30, 1);
      const lim = speedLimits(kit.b);
      expect(kit.hi, chassis).toBeGreaterThan(lim.cruise + (lim.top - lim.cruise) * 0.45);
      expect(kit.hi, chassis).toBeLessThanOrEqual(lim.cruise + (lim.top - lim.cruise) * 0.5 + 0.01);
      expect(kit.lost, chassis).toBe(0);
    }
  });
});

describe('out of the water nothing differs but the 20 t', () => {
  it('speeds, width, capacity, integrity: the kit is its ballast on dry ground', () => {
    for (const chassis of TRACKED) {
      for (const extra of [[], ['outerTreads']] as AddonId[][]) {
        const kit = hull(chassis, [...extra, 'amphibKit']);
        const dead = ballast(hull(chassis, [...extra, 'amphibKit']));
        expect(speedLimits(kit), chassis).toEqual(speedLimits(dead));
        expect(wadingCap(kit), chassis).toBe(Infinity);
        expect(hullWidth(kit), chassis).toBe(hullWidth(dead));
        expect(massCapacity(kit), chassis).toBe(massCapacity(dead));
        expect(treadSets(kit), chassis).toEqual(treadSets(dead));
      }
    }
  });

  it('the same battle from the same seed, step for step, until the hull first meets water', { timeout: 30_000 }, () => {
    for (const [chassis, seed] of [['class2', 3], ['dreadnought', 8]] as const) {
      const a = createWorld({ seed, frameWidth: 480, fieldRows: ROWS, behemoth: newRun(seed, chassis, ['amphibKit']).behemoth });
      const z = createWorld({ seed, frameWidth: 480, fieldRows: ROWS, behemoth: newRun(seed, chassis, ['amphibKit']).behemoth });
      ballast(z.behemoth);
      const state = (w: World) => {
        const b = w.behemoth;
        return JSON.stringify({ x: b.x, y: b.y, vx: b.vx, vy: b.vy, t: treadSets(b).map((s) => s.integrity.hp), a: b.armor, k: w.stats, e: w.enemies.map((e) => [e.x, e.y, e.hp]), r: w.rng.state });
      };
      let dry = 0;
      for (let i = 0; i < 60 * 40; i++) {
        const cmd = { ...IDLE_COMMAND, aimX: a.behemoth.x + 150, aimY: a.behemoth.y, fireMain: i % 90 < 5, fireSecondary: i % 200 < 30, steer: (Math.floor(i / 120) % 3) - 1 } as PlayerCommand;
        stepWorld(a, cmd);
        stepWorld(z, { ...cmd, aimX: z.behemoth.x + 150, aimY: z.behemoth.y });
        if (a.behemoth.wading.cruise + a.behemoth.wading.min > 0) break;
        expect(state(a), `${chassis} step ${i}`).toBe(state(z));
        dry++;
      }
      expect(dry, chassis).toBeGreaterThan(600);
    }
  });
});

describe('the amphibious kit at the depot', () => {
  /** A Class II (or another hull) at a depot with plenty of salvage and the given add-ons for sale. */
  function atDepot(addons: AddonId[], chassis: ChassisId = 'class2'): RunState {
    const run = newRun(11, chassis);
    const depot = openDepot({ seed: run.seed, battle: 1 }, run.behemoth);
    depot.addons = addons.map((addon) => ({ addon, sold: false }));
    return { ...run, battle: 1, next: 'depot', salvage: 2000, depot };
  }

  it('is offered to every tracked hull, as often as the outboard treads, and never to a Strider or a Skimmer', () => {
    expect(DEPOT_ADDONS.amphibKit!.weight).toBe(DEPOT_ADDONS.outerTreads!.weight);
    expect(DEPOT_ADDONS.amphibKit!.gen).toBe(DEPOT_ADDONS.outerTreads!.gen);
    for (const chassis of ['class2', 'lance', 'dreadnought', 'carrier', 'strider', 'skimmer'] as const) {
      const s = newRun(9, chassis).behemoth;
      let kit = 0;
      for (let battle = 1; battle < 60; battle++) if (openDepot({ seed: 9, battle }, s).addons.some((a) => a.addon === 'amphibKit')) kit++;
      if (chassis === 'strider' || chassis === 'skimmer') expect(kit, chassis).toBe(0);
      else expect(kit, chassis).toBeGreaterThan(0);
    }
    // Never offered once fitted.
    const fitted = newRun(9, 'class2', ['amphibKit']).behemoth;
    for (let battle = 1; battle < 60; battle++) expect(openDepot({ seed: 9, battle }, fitted).addons.some((a) => a.addon === 'amphibKit')).toBe(false);
  });

  it('fits for its price and an action; the load line counts its 20 t; it is removed and sold back', () => {
    let run = atDepot(['amphibKit']);
    const before = loadOf(run.behemoth);
    expect(quote(run, { kind: 'installAddon', stock: 0 })).toEqual({ ok: true, salvage: DEPOT_ADDONS.amphibKit!.price, actions: 1 });
    run = applyAction(run, { kind: 'installAddon', stock: 0 });
    expect(run.behemoth.addons).toContainEqual({ id: 'amphibKit', hp: null });
    expect(run.behemoth.hardpoints.length).toBe(newRun(11).behemoth.hardpoints.length);
    const after = loadOf(run.behemoth);
    expect(after.mass).toBe(before.mass + 20);
    expect(after.capacity).toBe(before.capacity);
    // Nothing to repair.
    expect(quote(run, { kind: 'repair', component: 'amphibKit' }).ok).toBe(false);
    const back = Math.floor(DEPOT_ADDONS.amphibKit!.price * DEPOT.resale);
    expect(quote(run, { kind: 'removeAddon', addon: 'amphibKit' })).toEqual({ ok: true, salvage: -back, actions: 0 });
    const off = applyAction(run, { kind: 'removeAddon', addon: 'amphibKit' });
    expect(off.salvage).toBe(run.salvage + back);
    expect(off.behemoth.addons.some((a) => a.id === 'amphibKit')).toBe(false);
    expect(loadOf(off.behemoth).mass).toBe(before.mass);
  });

  it('a Strider or a Skimmer cannot fit it, even put on sale by hand', () => {
    for (const chassis of ['strider', 'skimmer'] as const) {
      const run = atDepot(['amphibKit'], chassis);
      expect(quote(run, { kind: 'installAddon', stock: 0 }).ok, chassis).toBe(false);
    }
  });

  it('a run with the kit saves and loads; a run without it (as saved before today) still loads', () => {
    let run = atDepot(['amphibKit', 'outerTreads'], 'dreadnought');
    run = applyAction(run, { kind: 'installAddon', stock: 0 });
    const back = parseRun(serializeRun(run))!;
    expect(back).toEqual(run);
    expect(restoreBehemoth(back.behemoth, 0, 0).addons.some((a) => a.def.kind === 'amphib')).toBe(true);
    const plain = { ...newRun(4, 'carrier', ['outerTreads']), depot: openDepot({ seed: 4, battle: 1 }), next: 'depot' as const };
    expect(parseRun(serializeRun(plain))).toEqual(plain);
  });
});
