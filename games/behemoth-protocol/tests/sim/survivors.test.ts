import { describe, expect, it } from 'vitest';
import { ADDONS } from '../../src/content/addons';
import { ARMOR_ARCS, CHASSIS, type ChassisId } from '../../src/content/chassis';
import { moduleLoads, moduleMagazines } from '../../src/content/trailer';
import { demoCommand } from '../../src/input/demoBot';
import type { BehemothState } from '../../src/sim/behemoth';
import { endlessWorldOptions } from '../../src/sim/endless';
import { applyWear, practiceBehemoth, type PracticeLoadout } from '../../src/sim/practice';
import { newRun, restoreBehemoth, snapshotBehemoth, type BehemothSnapshot } from '../../src/sim/run';
import { refitted, sampleSurvivors, survivorOf, survivorRun, type Survivor } from '../../src/sim/survivors';
import { createWorld, stepWorld } from '../../src/sim/world';

/** Survivors (SPEC §3.2 "Survivors"): who is one, how one rolls out, and the dev switch's samples. */

const HULLS = Object.keys(CHASSIS) as ChassisId[];

/** Everything a hull can carry (what it can't is dropped): every add-on, a full trailer, full deck bays, grades, mods, shells and bindings off their defaults. */
const full = (chassis: ChassisId): PracticeLoadout => ({
  chassis,
  addons: Object.keys(ADDONS),
  bays: ['ammoBunker', 'droneBay', 'hunterBay', 'missilePod'],
  deck: ['droneBay', 'hunterBay', 'sentinelBay'],
  weapons: {},
  shells: { turret: 'ap', aftTurret: 'canister', twinTurret: 'incendiary' },
  bindings: { flankL: 'rmb', battL1: 'rmb', bowL: 'rmb', cupola: 'space' },
  grades: { reactor: '3', sensors: '2', fireControl: '2', magazine: '2', treads: '2' },
  mods: { 'turret.traverse': '2', 'reactor.capacitor': '1', 'armor.front.plate': '2' },
});

/** Hard worn: sensors, every weapon, add-on, and module at zero, every store empty, the rest in part. */
const WEAR = { treads: 30, armor: 25, sensors: 0, fireControl: 50, magazine: 40, reactor: 60, weapons: 0, ammo: 10, addons: 0, outerTreads: 20, trailer: 30, modules: 0, stores: 0 };

function worn(chassis: ChassisId): Survivor {
  const behemoth = practiceBehemoth(full(chassis));
  applyWear(behemoth, WEAR);
  return { callsign: 'Glasya-Labolas', seed: 99, date: '2026-12-22', outcome: 'won', behemoth };
}

/** Every part of the machine with integrity of its own. */
function parts(b: BehemothState): { hp: number; max: number }[] {
  const bays = [...(b.trailer?.bays ?? []), ...b.deck].flatMap((bay) => (bay ? [bay.integrity] : []));
  return [b.treads, ...b.drive, b.sensors, b.fireControl, b.magazine, b.reactor, ...ARMOR_ARCS.map((a) => b.armor[a]), ...b.hardpoints.map((h) => h.integrity), ...b.addons.flatMap((a) => (a.integrity ? [a.integrity] : [])), ...(b.trailer ? [b.trailer.armor] : []), ...bays];
}

describe('who is a survivor', () => {
  it('a run that ended alive, its Directive complete or failed: its callsign, seed, the day, how it ended, and its Behemoth as it ended', () => {
    const run = newRun(41, 'strider');
    for (const next of ['won', 'failed'] as const) {
      const s = survivorOf({ ...run, next }, '2026-12-22');
      expect(s).toEqual({ callsign: run.callsign, seed: 41, date: '2026-12-22', outcome: next, behemoth: run.behemoth });
    }
  });

  it('no run still under way', () => {
    for (const next of ['map', 'battle', 'depot', 'event'] as const) expect(survivorOf({ ...newRun(41), next }, '2026-12-22')).toBeNull();
  });
});

describe('repaired and rearmed', () => {
  it('the worn fit used here is worn: parts at zero, racks and stores spent, on every hull', () => {
    for (const hull of HULLS) {
      const b = worn(hull).behemoth;
      expect(b.sensors, hull).toBe(0);
      expect(b.hardpoints.every((h) => !h.weapon || h.hp === 0), hull).toBe(true);
      expect(b.armor.rear, hull).toBeLessThan(CHASSIS[hull].armor.rear);
    }
    // What the fit holds, on the hulls that take it.
    expect(worn('dreadnought').behemoth.hardpoints.filter((h) => h.ammo !== null).length).toBeGreaterThan(0);
    expect(worn('dreadnought').behemoth.trailer?.bays.map((bay) => [bay?.module, bay?.loads, bay?.magazines])).toEqual([['ammoBunker', 0, undefined], ['droneBay', 0, undefined], ['hunterBay', 0, 0], ['missilePod', null, undefined]]);
    expect(worn('carrier').behemoth.deck?.map((bay) => bay?.module)).toEqual(['droneBay', 'hunterBay', 'sentinelBay']);
    expect(worn('strider').behemoth.deck?.map((bay) => bay?.module)).toEqual(['droneBay']);
    expect(worn('strider').behemoth.drive?.length).toBe(3);
    expect(Object.keys(worn('class2').behemoth.grades)).toHaveLength(5);
  });

  for (const hull of HULLS) {
    it(`${hull}: is the same fit as new, every part whole and every rack and store full; what is fitted, bound, and loaded stays`, () => {
      const s = worn(hull);
      const before = structuredClone(s);
      const fit = refitted(s.behemoth);
      // Exactly the unworn fit, as a battle would restore it.
      const fresh = snapshotBehemoth(restoreBehemoth(practiceBehemoth(full(hull)), 0, 0));
      expect(fit).toEqual(fresh);
      // What is where, and how each weapon is bound and loaded, are the survivor's own.
      const kept = (b: BehemothSnapshot) => ({
        hardpoints: b.hardpoints.map((h) => [h.slot, h.weapon, h.binding, h.shell]),
        addons: b.addons.map((a) => a.id),
        trailer: b.trailer?.bays.map((bay) => bay?.module ?? null),
        deck: b.deck?.map((bay) => bay?.module ?? null),
        grades: b.grades,
        mods: b.mods,
      });
      expect(kept(fit)).toEqual(kept(s.behemoth));
      expect(fit.hardpoints.some((h) => h.binding !== null), 'a binding off its default').toBe(true);
      // Nothing left at Infinity or anything else that isn't a plain number: it is a run's Behemoth, fit to save.
      expect(JSON.parse(JSON.stringify(fit))).toEqual(fit);
      // The survivor itself is as it was.
      expect(s).toEqual(before);
    });

    it(`${hull}: rolls out into an endless world as that machine, whole and full, under its own callsign, and the world runs`, { timeout: 20000 }, () => {
      const s = worn(hull);
      const before = structuredClone(s);
      const run = survivorRun(s, 1234);
      expect([run.seed, run.callsign, run.behemoth.chassis]).toEqual([1234, 'Glasya-Labolas', hull]);
      expect(run.behemoth).toEqual(refitted(s.behemoth));
      // As the battle scene makes an endless world: from the run's Behemoth.
      const w = createWorld(endlessWorldOptions(run.seed, run.behemoth.chassis, 324, 21, { behemoth: run.behemoth }));
      const b = w.behemoth;
      for (const p of parts(b)) expect(p.hp).toBe(p.max);
      expect(parts(b).every((p) => p.max > 0)).toBe(true);
      // Racks, bunkers, drones, and a hunter bay's store: what a new machine of this fit has.
      const fresh = restoreBehemoth(practiceBehemoth(full(hull)), b.x, b.y);
      expect(b.hardpoints.map((h) => [h.slot.id, h.weapon?.id ?? null, h.ammo, h.binding, h.shell])).toEqual(fresh.hardpoints.map((h) => [h.slot.id, h.weapon?.id ?? null, h.ammo, h.binding, h.shell]));
      for (const bay of [...(b.trailer?.bays ?? []), ...b.deck]) {
        if (!bay) continue;
        if (moduleLoads(bay.def) !== null) expect(bay.loads, bay.def.id).toBe(moduleLoads(bay.def));
        if (moduleMagazines(bay.def) !== null) expect(bay.magazines, bay.def.id).toBe(moduleMagazines(bay.def));
      }
      expect(b.addons.map((a) => a.def.id)).toEqual(s.behemoth.addons.map((a) => a.id));
      expect(b.upgrades).toEqual({ grades: s.behemoth.grades, mods: s.behemoth.mods });
      // Ten seconds of the autopilot's battle, without a fault.
      for (let i = 0; i < 600; i++) stepWorld(w, demoCommand(w));
      expect(Number.isFinite(b.x) && b.x > 0).toBe(true);
      expect(s).toEqual(before);
    });
  }

  it('a stock hull refitted is the stock hull', () => {
    for (const hull of HULLS) expect(refitted(newRun(7, hull).behemoth)).toEqual(newRun(7, hull).behemoth);
  });
});

describe('the sample survivors (?survivors=N)', () => {
  it('are the same every time, the first N of eight, each a run ended alive', () => {
    expect(sampleSurvivors(8)).toEqual(sampleSurvivors(8));
    expect(sampleSurvivors(8)).toHaveLength(8);
    expect(sampleSurvivors(99)).toHaveLength(8);
    expect(sampleSurvivors(0)).toEqual([]);
    expect(sampleSurvivors(3)).toEqual(sampleSurvivors(8).slice(0, 3));
    const all = sampleSurvivors(8);
    expect(new Set(all.map((s) => s.seed)).size).toBe(8);
    for (const s of all) {
      expect(s.behemoth.reactor).toBeGreaterThan(0);
      expect(s.date).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    }
    expect(new Set(all.map((s) => s.outcome))).toEqual(new Set(['won', 'failed']));
  });

  it('cover every hull, and three hulls in the first three', () => {
    expect(new Set(sampleSurvivors(8).map((s) => s.behemoth.chassis))).toEqual(new Set(HULLS));
    expect(new Set(sampleSurvivors(3).map((s) => s.behemoth.chassis)).size).toBe(3);
  });

  it('carry between them a trailer with modules, deck bays with drones, grades, mods, a shell and a binding off the default, and damage', () => {
    const all = sampleSurvivors(8).map((s) => s.behemoth);
    expect(all.some((b) => b.trailer?.bays.some((bay) => bay))).toBe(true);
    expect(all.some((b) => b.deck?.some((bay) => bay?.module === 'droneBay'))).toBe(true);
    expect(all.some((b) => Object.keys(b.grades).length > 0)).toBe(true);
    expect(all.some((b) => Object.keys(b.mods).length > 0)).toBe(true);
    expect(all.some((b) => b.hardpoints.some((h) => h.binding !== null))).toBe(true);
    expect(all.some((b) => b.hardpoints.some((h) => h.shell !== null && h.shell !== 'he'))).toBe(true);
    // Each one worn somewhere; between them a part at zero, a spent rack, and an empty store.
    for (const b of all) expect(b).not.toEqual(refitted(b));
    expect(all.some((b) => b.sensors === 0)).toBe(true);
    expect(all.some((b) => b.drive?.some((hp) => hp === 0))).toBe(true);
    expect(all.some((b) => b.hardpoints.some((h) => h.ammo === 0))).toBe(true);
    expect(all.some((b) => b.trailer?.bays.some((bay) => bay?.loads === 0))).toBe(true);
    expect(all.some((b) => b.addons.some((a) => a.hp === 0))).toBe(true);
  });

  it('two share a callsign and a hull, to be told apart', () => {
    const all = sampleSurvivors(8);
    const twins = all.filter((s) => s.callsign === all[0]!.callsign && s.behemoth.chassis === all[0]!.behemoth.chassis);
    expect(twins).toHaveLength(2);
    expect(twins[0]!.date).not.toBe(twins[1]!.date);
  });
});
