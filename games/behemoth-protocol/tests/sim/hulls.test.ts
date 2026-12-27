import { afterEach, describe, expect, it } from 'vitest';
import { ARMOR_ARCS, CHASSIS, type ArmorArc, type ChassisDef, type ChassisId, type DriveSetDef } from '../../src/content/chassis';
import { DEGRADE } from '../../src/content/tuning';
import { WEAPONS } from '../../src/content/weapons';
import { addonsFor, slotRows, wearPartsFor } from '../../src/dev/scenario';
import { demoCommand } from '../../src/input/demoBot';
import { parseRun, serializeRun } from '../../src/save/runSave';
import {
  addonOf,
  applyHit,
  component,
  createBehemoth,
  damageComponent,
  massCapacity,
  speedLimits,
  treadDrive,
  treadIntegrity,
  treadSets,
} from '../../src/sim/behemoth';
import { applyObstacle } from '../../src/sim/collision';
import { applyAction, damageOf, openDepot, ownDrive, quote } from '../../src/sim/depot';
import type { SimEvent } from '../../src/sim/events';
import { applyWear } from '../../src/sim/practice';
import { Rng } from '../../src/sim/rng';
import { newRun, restoreBehemoth, snapshotBehemoth, type RunState } from '../../src/sim/run';
import { createWorld, stepWorld } from '../../src/sim/world';

const C2 = CHASSIS.class2;

/** Only `arc` (1); none from anywhere else. */
const only = (arc: ArmorArc): Record<ArmorArc, number> => Object.fromEntries(ARMOR_ARCS.map((a) => [a, a === arc ? 1 : 0])) as Record<ArmorArc, number>;

/** A set of the synthetic four-set drive. */
const leg = (id: string, arc: ArmorArc, x: number, y: number): DriveSetDef => ({ id, name: `Leg ${id}`, hp: 50, capacity: 70, exposure: only(arc), anchors: [{ x, y }] });

/** A Class II on four drive sets, each exposed to one arc of its own (280 t between them, as the Class II's one set). */
const FOUR: ChassisDef = {
  ...C2,
  id: 'strider',
  drive: { kind: 'legs', noun: 'Legs', sets: [leg('treads', 'frontLeft', 18, -14), leg('legFR', 'frontRight', 18, 14), leg('legL', 'left', -18, -14), leg('legR', 'right', -18, 14)] },
  treadHp: 50,
  massCapacity: 70,
  anchors: { ...C2.anchors, treads: [{ x: 18, y: -14 }] },
};

const NO_RING: ChassisDef = { ...C2, id: 'lance', turrets: [], hardpoints: C2.hardpoints.filter((h) => !h.ring), loadout: { prow: 'autocannon', flankL: 'apGuns', flankR: 'apGuns', pd: 'pdLaser' } };

const TWO_RINGS: ChassisDef = {
  ...C2,
  id: 'dreadnought',
  turrets: [...C2.turrets, { id: 'aft', pivot: { x: -14, y: 0 }, traverseDegPerSec: 90, slot: 'aftTurret' }],
  hardpoints: [...C2.hardpoints, { ...C2.hardpoints[0]!, id: 'aftTurret', name: 'Aft turret', mount: { x: -14, y: 0 }, ring: 'aft' }],
  loadout: { ...C2.loadout, aftTurret: 'heavyCannon' },
};

/** Put a synthetic hull in `CHASSIS` under its id for the test (the run, depot, and save look hulls up there). */
const saved = new Map<ChassisId, ChassisDef>();
function useHull(def: ChassisDef): ChassisDef {
  if (!saved.has(def.id)) saved.set(def.id, CHASSIS[def.id]);
  CHASSIS[def.id] = def;
  return def;
}
afterEach(() => {
  for (const [id, def] of saved) CHASSIS[id] = def;
  saved.clear();
});

const build = (c: ChassisDef) => createBehemoth(c, { turret: WEAPONS.heavyCannon }, 100, 128);

describe('the hulls (SPEC §5.5)', () => {
  it('lists six, the Class II first; each one is its own id', () => {
    expect(Object.keys(CHASSIS)).toEqual(['class2', 'lance', 'strider', 'skimmer', 'dreadnought', 'carrier']);
    for (const [id, c] of Object.entries(CHASSIS)) {
      expect(c.id).toBe(id);
      expect(c.blurb.length).toBeGreaterThan(0);
    }
  });

  it('each starts with its own fit, and only the Skimmer starts with the siege howitzer (since Dec 26, 2026)', () => {
    expect(Object.fromEntries(Object.entries(CHASSIS).map(([id, c]) => [id, c.loadout]))).toEqual({
      class2: { turret: 'heavyCannon', prow: 'autocannon', spine: 'missileRack', flankL: 'apGuns', flankR: 'apGuns', pd: 'pdLaser' },
      lance: { casemate: 'arcProjector', faceL: 'autocannon', faceR: 'missileRack', bowL: 'apGuns', bowR: 'apGuns', shoulderL: 'autocannon', shoulderR: 'autocannon', pd: 'pdLaser' },
      strider: { turret: 'heavyLaser', cupola: 'apGuns', chin: 'autocannon', pd: 'pdLaser', flankL: 'apGuns', flankR: 'apGuns' },
      skimmer: { turret: 'siegeHowitzer', cupola: 'apGuns', pd: 'pdLaser', flankL: 'apGuns', flankR: 'apGuns' },
      dreadnought: {
        turret: 'titanCannon',
        aftTurret: 'heavyCannon',
        battLM: 'autocannon',
        battRM: 'autocannon',
        battL1: 'apGuns',
        battL2: 'apGuns',
        battL3: 'apGuns',
        battR1: 'apGuns',
        battR2: 'apGuns',
        battR3: 'apGuns',
        pd: 'pdLaser',
        pdAft: 'pdLaser',
      },
      carrier: { island: 'autocannon', flankL: 'apGuns', flankR: 'apGuns', pd: 'pdLaser', pdAft: 'pdLaser' },
    });
    expect(Object.values(CHASSIS).filter((c) => Object.values(c.loadout).includes('siegeHowitzer')).map((c) => c.id)).toEqual(['skimmer']);
  });

  it('each drive set has its own integrity, the Skimmer’s skirts 37.5 a section since Dec 26, 2026 (25 before)', () => {
    expect(Object.fromEntries(Object.entries(CHASSIS).map(([id, c]) => [id, c.drive.sets.map((d) => d.hp)]))).toEqual({
      class2: [100],
      lance: [100],
      strider: [25, 25, 25, 25],
      skimmer: [37.5, 37.5, 37.5, 37.5],
      dreadnought: [60, 60, 60, 60],
      carrier: [100],
    });
  });

  it("each keeps its first drive set and the one-set fields in step, and its drive and built-in ids clear of its slots", () => {
    for (const c of Object.values(CHASSIS)) {
      const first = c.drive.sets[0]!;
      expect(first.id).toBe('treads');
      expect(c.treadHp).toBe(first.hp);
      expect(c.massCapacity).toBe(first.capacity);
      expect(c.anchors.treads).toEqual(first.anchors);
      const slots = [...c.hardpoints.map((h) => h.id), ...Object.values(c.addonMounts).flatMap((m) => (m?.hardpoint ? [m.hardpoint.id] : []))];
      const sets = c.drive.sets.map((s) => s.id);
      expect(new Set(sets).size).toBe(sets.length);
      for (const id of sets) expect(slots).not.toContain(id);
      for (const id of c.builtIn ?? []) expect(c.addonMounts[id]).toBeDefined();
    }
  });
});

describe('a drive of several sets (legs and skirts run on the tread rules)', () => {
  it('hits each set on its own, by its exposure', () => {
    const b = build(FOUR);
    const events: SimEvent[] = [];
    applyHit(b, 'left', 20, new Rng(1), events, b.x, b.y - 20, 'blast', { target: 'treads', bypass: 1 });
    expect(treadSets(b).map((t) => t.integrity.hp)).toEqual([50, 50, 30, 50]);
    expect(component(b, 'legL')!.hp).toBe(30);
    applyHit(b, 'frontRight', 20, new Rng(1), events, b.x + 30, b.y + 5, 'blast', { target: 'treads', bypass: 1 });
    expect(treadSets(b).map((t) => t.integrity.hp)).toEqual([50, 30, 30, 50]);
  });

  it('sums capacity over the working sets, so losing one slows the hull', () => {
    const b = build(FOUR);
    expect(massCapacity(b)).toBe(280);
    const cruise = speedLimits(b).cruise;
    damageComponent(b, 'legR', 50, [], 'none');
    expect(massCapacity(b)).toBe(210);
    expect(speedLimits(b).cruise).toBeLessThan(cruise);
    expect(b.immobilized).toBe(false);
  });

  it('holds speed to the floor while any set works, and is Immobilized with all four gone', () => {
    const b = build(FOUR);
    const events: SimEvent[] = [];
    for (const id of ['treads', 'legFR', 'legL']) damageComponent(b, id, 50, events, 'none');
    damageComponent(b, 'legR', 49.9, events, 'none');
    expect(b.immobilized).toBe(false);
    expect(speedLimits(b).cruise).toBeGreaterThan(0);
    // The last set at a sliver: the drive is at the floor, not under it.
    expect(treadDrive(b)).toBeGreaterThanOrEqual(DEGRADE.treadSpeedFloor);
    expect(treadDrive(b)).toBeLessThan(DEGRADE.treadSpeedFloor + 0.02);
    damageComponent(b, 'legR', 1, events, 'none');
    expect(b.immobilized).toBe(true);
    expect(events.filter((e) => e.type === 'immobilized')).toHaveLength(1);
    expect(treadIntegrity(b)).toBe(0);
  });

  it('round-trips the sets through a run save, and wear and repairs reach every set', () => {
    useHull(FOUR);
    const run = { ...newRun(3, 'strider'), battle: 1, salvage: 5000 };
    expect(run.behemoth.drive).toEqual([50, 50, 50]);
    applyWear(run.behemoth, { treads: 40 });
    expect([run.behemoth.treads, ...run.behemoth.drive!]).toEqual([20, 20, 20, 20]);
    const loaded = parseRun(serializeRun(run))!;
    expect(loaded).toEqual(run);
    expect(restoreBehemoth(loaded.behemoth, 0, 0).drive.map((i) => i.hp)).toEqual([20, 20, 20]);
    const depot: RunState = { ...loaded, next: 'depot', depot: openDepot({ seed: 3, battle: 1 }, loaded.behemoth) };
    expect(damageOf(depot.behemoth, 'legL')).toEqual({ missing: 30, max: 50 });
    // The hull names no areas: one repair puts every set right.
    const fixed = applyAction(depot, { kind: 'repair', component: 'legL' });
    expect(ownDrive(fixed.behemoth).map((d) => d.hp)).toEqual([50, 50, 50, 50]);
  });

  it("takes the treads' grade and Harden on every set", () => {
    const b = createBehemoth(FOUR, {}, 0, 0, [], [], { grades: { treads: 2 }, mods: { treads: { harden: 1, load: 1 } } });
    // ×1.2 grade, ×1.2 Harden; capacity ×1.15 grade, ×1.08 Load.
    expect(treadSets(b).map((t) => t.integrity.max)).toEqual([72, 72, 72, 72]);
    expect(treadSets(b).map((t) => t.capacity)).toEqual([87, 87, 87, 87]);
  });
});

describe('built-in add-ons', () => {
  const PLOWED: ChassisDef = { ...C2, id: 'lance', builtIn: ['ramPlow'] };

  it('come fitted, are repaired at the depot, and are never offered, taken off, or sold', () => {
    useHull(PLOWED);
    const run0 = newRun(5, 'lance');
    expect(run0.behemoth.addons.map((a) => a.id)).toEqual(['ramPlow']);
    run0.behemoth.addons[0]!.hp = 10;
    const depot = openDepot({ seed: 5, battle: 1 }, run0.behemoth);
    expect(depot.addons.map((a) => a.addon)).not.toContain('ramPlow');
    const run: RunState = { ...run0, battle: 1, next: 'depot', salvage: 5000, depot };
    const repaired = applyAction(run, { kind: 'repair', component: 'ramPlow' });
    expect(repaired.behemoth.addons[0]!.hp).toBe(80);
    expect(quote(run, { kind: 'removeAddon', addon: 'ramPlow' })).toEqual({ ok: false, reason: 'Built in' });
    expect(applyAction(run, { kind: 'removeAddon', addon: 'ramPlow' })).toBe(run);
    // Asked for again, it's still one plow; and the builder doesn't offer it.
    expect(createBehemoth(PLOWED, {}, 0, 0, ['ramPlow', 'trailer']).addons.map((a) => a.def.id)).toEqual(['ramPlow', 'trailer']);
    expect(addonsFor(new URLSearchParams({ chassis: 'lance' }))).not.toContain('ramPlow');
  });
});

describe('the hull shifts the obstacle table (classAs)', () => {
  it('pays the mapped class for what it meets, and the rest as the Class II does', () => {
    const pay = (c: ChassisDef, cls: 'medium' | 'light' | 'heavy') => {
      const b = build(c);
      applyObstacle(b, cls, [], b.x + 32, b.y + 4);
      return { vx: b.vx, armor: b.armor.frontRight.hp, treads: b.treads.hp };
    };
    const flattens: ChassisDef = { ...C2, id: 'dreadnought', classAs: { medium: 'light' } };
    expect(pay(flattens, 'medium')).toEqual(pay(C2, 'light'));
    expect(pay(flattens, 'heavy')).toEqual(pay(C2, 'heavy'));
    expect(pay(C2, 'medium')).not.toEqual(pay(C2, 'light'));
  });
});

describe('turret rings', () => {
  it('only a ring’s main slot may say it goes on Auto, and a hull’s starting bindings are ones its weapons allow', () => {
    for (const c of Object.values(CHASSIS)) {
      const mains = new Set(c.turrets.map((t) => t.slot));
      for (const s of c.hardpoints) if (s.autoChannels !== undefined) expect(mains.has(s.id), `${c.id} ${s.id}`).toBe(true);
      const b = createBehemoth(c, Object.fromEntries(Object.entries(c.loadout).map(([slot, id]) => [slot, WEAPONS[id]])), 0, 0);
      for (const [slot, binding] of Object.entries(c.startBindings ?? {})) {
        expect(b.hardpoints.find((h) => h.slot.id === slot)?.binding, `${c.id} ${slot}`).toBe(binding);
      }
    }
  });

  for (const def of [NO_RING, TWO_RINGS]) {
    it(`a hull with ${def.turrets.length} rings fights a battle`, () => {
      useHull(def);
      const w = createWorld({ seed: 4, frameWidth: 480, fieldRows: 21, behemoth: newRun(4, def.id).behemoth });
      expect(w.behemoth.turrets).toHaveLength(def.turrets.length);
      const x0 = w.behemoth.x;
      for (let i = 0; i < 60 * 8; i++) {
        stepWorld(w, { ...demoCommand(w), fireMain: true, fireSecondary: true });
        w.events.length = 0;
      }
      expect(w.behemoth.x - x0).toBeGreaterThan(100);
    }, 10_000);
  }
});

describe('saves on every hull', () => {
  for (const id of Object.keys(CHASSIS) as ChassisId[]) {
    it(`${id}: a fresh and a damaged run round-trip`, () => {
      const fresh = newRun(8, id);
      expect(fresh.behemoth.chassis).toBe(id);
      expect(parseRun(serializeRun(fresh))).toEqual(fresh);
      const b = restoreBehemoth(fresh.behemoth, 0, 0);
      for (const t of treadSets(b)) t.integrity.hp = t.integrity.max / 3;
      b.armor.rear.hp = 5;
      b.hardpoints[0]!.integrity.hp = 1;
      const worn = { ...fresh, battle: 2, behemoth: snapshotBehemoth(b) };
      const loaded = parseRun(serializeRun(worn))!;
      expect(loaded).toEqual(worn);
      expect(snapshotBehemoth(restoreBehemoth(loaded.behemoth, 0, 0))).toEqual(worn.behemoth);
    });
  }

  it('a version 16 save loads as the Class II it was, with nothing added', () => {
    const run = { ...newRun(16, 'class2', ['outerTreads', 'ramPlow']), battle: 3, salvage: 90, next: 'map' as const };
    run.behemoth.treads = 41;
    run.behemoth.addons[0]!.hp = 12;
    const text = JSON.stringify({ version: 16, run });
    expect(text).not.toContain('"drive"');
    const loaded = parseRun(text)!;
    expect(loaded).toEqual(run);
    expect(loaded.behemoth.chassis).toBe('class2');
    const b = restoreBehemoth(loaded.behemoth, 0, 0);
    expect(b.drive).toEqual([]);
    expect(treadSets(b).map((t) => [t.id, t.integrity.hp])).toEqual([['treads', 41], ['outerTreads', 12]]);
    // A malformed drive list is refused.
    const bad = JSON.parse(serializeRun(run));
    bad.run.behemoth.drive = ['x'];
    expect(parseRun(JSON.stringify(bad))).toBeNull();
  });
});

describe('the mission builder follows the hull', () => {
  it('lists the chosen hull’s slots, add-ons, and wear', () => {
    const narrow: ChassisDef = {
      ...NO_RING,
      builtIn: ['ramPlow'],
      addonMounts: { ramPlow: C2.addonMounts.ramPlow, sponsonL: C2.addonMounts.sponsonL, trailer: C2.addonMounts.trailer },
    };
    useHull(narrow);
    const p = new URLSearchParams({ chassis: 'lance' });
    expect(slotRows(p).map((r) => r.id)).toEqual(['prow', 'flankL', 'flankR', 'spine', 'pd']);
    expect(addonsFor(p)).toEqual(['sponsonL', 'trailer']);
    expect(wearPartsFor(p)).not.toContain('outerTreads');
    const c2 = new URLSearchParams({ chassis: 'class2' });
    expect(slotRows(c2).map((r) => r.id)).toContain('turret');
    expect(wearPartsFor(c2)).toContain('outerTreads');
    expect(addonsFor(c2)).toContain('outerTreads');
    expect(addonOf(createBehemoth(narrow, {}, 0, 0), 'ramPlow')).toBeDefined();
  });
});
