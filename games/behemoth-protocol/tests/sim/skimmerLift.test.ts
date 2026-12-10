import { describe, expect, it } from 'vitest';
import { CHASSIS, type ChassisId } from '../../src/content/chassis';
import { WEAPONS, type WeaponId } from '../../src/content/weapons';
import { DEGRADE } from '../../src/content/tuning';
import {
  damageComponent,
  feltLoad,
  IDLE_COMMAND,
  lateralLimit,
  liftOf,
  loadMass,
  massCapacity,
  massScale,
  mobilityScale,
  powerOutput,
  speedLimits,
  stepPower,
  treadDrive,
  type BehemothState,
} from '../../src/sim/behemoth';
import { loadOf } from '../../src/sim/depot';
import type { SimEvent } from '../../src/sim/events';
import { newRun, restoreBehemoth } from '../../src/sim/run';
import { fitChassis } from '../../src/sim/upgrades';
import { createWorld, stepWorld } from '../../src/sim/world';
import { DEMO, demoLoadout, demoRun, demoClip } from '../../src/scenes/demo';

/** The Skimmer's lift (SPEC §5.5 "Lift on reactor power"): load over the skirts' rating carried on reactor output. */

const SKIMMER = CHASSIS.skimmer;
const LIFT = SKIMMER.lift!;

function hull(extra: Record<string, WeaponId> = {}, chassis: ChassisId = 'skimmer'): BehemothState {
  return restoreBehemoth(newRun(1, chassis, [], extra).behemoth, 0, 0);
}

/** The stock Skimmer and an autocannon on the spine: 190 t on 156, 34 over. */
const spined = () => hull({ spine: 'autocannon' });
/** A titan cannon in the turret and a bunker buster on the spine: 260 t, 104 over, past the 93.6 t ceiling. */
const heavy = () => hull({ turret: 'titanCannon', spine: 'bunkerBuster' });

const events: SimEvent[] = [];

describe("the Skimmer's lift (SPEC §5.5)", () => {
  it('is the Skimmer’s data: 1 power a second per 10 t, to 60% over the rating; no other hull has it, and upgrades keep it', () => {
    expect(LIFT).toEqual({ tonsPerPower: 10, ceiling: 0.6 });
    for (const [id, c] of Object.entries(CHASSIS)) if (id !== 'skimmer') expect(c.lift, id).toBeUndefined();
    const graded = fitChassis(SKIMMER, { grades: { treads: 2, reactor: 2 }, mods: {} });
    expect(graded).not.toBe(SKIMMER);
    expect(graded.lift).toEqual(LIFT);
  });

  it('draws nothing at or under the rating: the stock Skimmer among them', () => {
    const stock = hull();
    expect(loadMass(stock)).toBe(150);
    expect(massCapacity(stock)).toBe(156);
    expect(liftOf(stock)).toMatchObject({ carried: 0, draw: 0 });
    expect(feltLoad(stock)).toBe(loadMass(stock));
    const bare = hull();
    bare.hardpoints.find((h) => h.slot.id === 'turret')!.weapon = null;
    expect(loadMass(bare)).toBe(40);
    expect(liftOf(bare).draw).toBe(0);
  });

  it('carries what is over the rating at 1 power a second per 10 t, and the carried load costs no speed', () => {
    const b = spined();
    expect(loadMass(b)).toBe(190);
    const lift = liftOf(b);
    expect(lift.carried).toBe(34);
    expect(lift.draw).toBeCloseTo(3.4, 10);
    expect(feltLoad(b)).toBe(156);
    // Exactly the speeds at its rating: the chassis' own.
    expect(speedLimits(b)).toEqual(SKIMMER.speed);
    expect(lateralLimit(b)).toBe(SKIMMER.lateral.maxSpeed);
  });

  it('carries nothing past 60% over the rating: the rest is overload on the existing curve', () => {
    const b = heavy();
    expect(loadMass(b)).toBe(260);
    const lift = liftOf(b);
    expect(lift.most).toBeCloseTo(0.6 * 156, 10);
    expect(lift.carried).toBeCloseTo(93.6, 10);
    expect(lift.draw).toBeCloseTo(9.36, 10);
    expect(feltLoad(b)).toBeCloseTo(166.4, 10);
    expect(mobilityScale(b)).toBeCloseTo(massScale(166.4, 156), 12);
    expect(speedLimits(b).cruise).toBeLessThan(SKIMMER.speed.cruise);
    // Heavier still, it carries the same and is slower.
    const heavier = hull({ turret: 'titanCannon', spine: 'bunkerBuster', flankL: 'teslaCoil', flankR: 'teslaCoil' });
    expect(liftOf(heavier).carried).toBeCloseTo(93.6, 10);
    expect(speedLimits(heavier).cruise).toBeLessThan(speedLimits(b).cruise);
  });

  it('carries less on a damaged reactor, and the share it can’t carry slows it on the existing curve', () => {
    const b = heavy();
    damageComponent(b, 'reactor', b.reactor.max * 0.6, events);
    const out = powerOutput(b);
    expect(out).toBeCloseTo(SKIMMER.reactor.output * (DEGRADE.powerFloor + (1 - DEGRADE.powerFloor) * 0.4), 10);
    const lift = liftOf(b);
    expect(lift.carried).toBeCloseTo(out * 10, 10);
    expect(lift.carried).toBeLessThan(93.6);
    expect(lift.draw).toBeCloseTo(out, 10);
    expect(feltLoad(b)).toBeCloseTo(260 - out * 10, 10);
    expect(mobilityScale(b)).toBeCloseTo(massScale(260 - out * 10, 156), 12);
    expect(speedLimits(b).cruise).toBeLessThan(speedLimits(heavy()).cruise);
    // A light overload is still carried in full on the same reactor.
    const s = spined();
    damageComponent(s, 'reactor', s.reactor.max * 0.6, events);
    expect(liftOf(s).carried).toBe(34);
    expect(speedLimits(s)).toEqual(SKIMMER.speed);
  });

  it('carries and draws more when a skirt section is lost, up to 60% over the rating that’s left', () => {
    const b = spined();
    damageComponent(b, 'skirtAR', 25, events);
    expect(massCapacity(b)).toBe(117);
    const lift = liftOf(b);
    // 73 over 117: past its ceiling of 70.2 t.
    expect(lift.most).toBeCloseTo(0.6 * 117, 10);
    expect(lift.carried).toBeCloseTo(70.2, 10);
    expect(lift.draw).toBeCloseTo(7.02, 10);
    expect(lift.draw).toBeGreaterThan(liftOf(spined()).draw);
    expect(feltLoad(b)).toBeCloseTo(119.8, 10);
    expect(mobilityScale(b)).toBeCloseTo(treadDrive(b) * massScale(119.8, 117), 12);
  });

  it('fills the capacitor slower by its draw, never taking from what is stored', () => {
    const b = spined();
    b.power.stored = 0;
    stepPower(b, 1);
    expect(b.power.stored).toBeCloseTo(10 - 3.4, 10);
    // A reactor making less than the lift asks puts nothing in, and takes nothing out.
    const h = heavy();
    damageComponent(h, 'reactor', h.reactor.max * 0.6, events);
    h.power.stored = 30;
    stepPower(h, 1);
    expect(h.power.stored).toBe(30);
  });

  it('keeps its speed while an energy weapon empties the capacitor', () => {
    const w = createWorld({ seed: 1, frameWidth: 480, fieldRows: 40, behemoth: newRun(1, 'skimmer', [], { turret: 'heavyLaser', spine: 'autocannon' }).behemoth });
    expect(liftOf(w.behemoth).carried).toBe(loadMass(w.behemoth) - 156);
    w.encounter.off = true;
    // Enough for one shot of the heavy laser (16.5) and no more: it empties the capacitor at once.
    w.behemoth.power.stored = 20;
    const before = speedLimits(w.behemoth);
    let fired = 0;
    for (let i = 0; i < 60 && w.behemoth.power.stored >= 16.5; i++) {
      const was = w.behemoth.power.stored;
      stepWorld(w, { ...IDLE_COMMAND, aimX: w.behemoth.x + 200, aimY: w.behemoth.y, fireMain: true });
      w.events.length = 0;
      if (w.behemoth.power.stored < was) fired++;
      expect(speedLimits(w.behemoth)).toEqual(before);
    }
    expect(fired).toBeGreaterThan(0);
    expect(w.behemoth.power.stored).toBeLessThan(16.5);
    expect(speedLimits(w.behemoth)).toEqual(SKIMMER.speed);
  });

  it("leaves the stock Skimmer's speeds and power exactly as they were", () => {
    const b = hull();
    expect(speedLimits(b)).toEqual({
      min: SKIMMER.speed.min * massScale(150, 156),
      cruise: SKIMMER.speed.cruise * massScale(150, 156),
      top: SKIMMER.speed.top * massScale(150, 156),
    });
    b.power.stored = 0;
    stepPower(b, 1);
    expect(b.power.stored).toBe(SKIMMER.reactor.output);
  });

  it('gives no other hull a lift, however overloaded', () => {
    for (const id of Object.keys(CHASSIS) as ChassisId[]) {
      if (id === 'skimmer') continue;
      // A titan cannon on every mount: far over any hull's rating.
      const b = hull({}, id);
      for (const h of b.hardpoints) h.weapon = WEAPONS.titanCannon;
      expect(loadMass(b), id).toBeGreaterThan(massCapacity(b) * 2);
      expect(liftOf(b), id).toEqual({ most: 0, carried: 0, draw: 0 });
      expect(feltLoad(b), id).toBe(loadMass(b));
      expect(mobilityScale(b), id).toBe(treadDrive(b) * massScale(loadMass(b), massCapacity(b)));
      b.power.stored = 0;
      stepPower(b, 1);
      expect(b.power.stored, id).toBe(powerOutput(b));
    }
  });

  it('shows the depot its draw and the cruise it gives', () => {
    const load = loadOf(newRun(1, 'skimmer', [], { spine: 'autocannon' }).behemoth);
    expect(load).toMatchObject({ mass: 190, capacity: 156, felt: 156, cruise: SKIMMER.speed.cruise });
    expect(load.lift.draw).toBeCloseTo(3.4, 10);
    expect(loadOf(newRun(1, 'class2').behemoth).lift.draw).toBe(0);
  });

  it('counts half the lift in the random fits (`DEMO.liftShare`): the load less what it carries, up to half what it could, within the load rule; most clips arm every mount', { timeout: 60_000 }, () => {
    expect(DEMO.liftShare).toBe(0.5);
    let empty = 0;
    const mains = new Set<string>();
    for (let i = 0; i < 40; i++) {
      const l = demoLoadout(500 + i, 'skimmer');
      const load = loadOf(demoRun({ ...demoClip(0, 500 + i), loadout: { chassis: 'skimmer', ...l } }).behemoth);
      const leaned = Math.min(load.lift.carried, DEMO.liftShare * load.lift.most);
      expect(load.mass - leaned).toBeLessThanOrEqual(load.capacity * DEMO.maxLoad);
      // So it draws at most half the lift's ceiling and the tenth over the rating the rule allows any hull.
      expect(load.lift.draw).toBeLessThanOrEqual((DEMO.liftShare * load.lift.most + load.capacity * (DEMO.maxLoad - 1)) / LIFT.tonsPerPower + 1e-9);
      expect(load.felt).toBeLessThanOrEqual(load.capacity * DEMO.maxLoad);
      if (l.empty) empty++;
      mains.add(l.weapons.turret!);
    }
    expect(empty).toBeLessThan(10);
    expect(mains.size).toBeGreaterThanOrEqual(5);
  });

  it("fits a hull without lift as before: the same draws, the same loadouts", { timeout: 60_000 }, () => {
    // Digests of 40 seeds' loadouts each, taken before the lift came in.
    const before: Partial<Record<ChassisId, string>> = { class2: '79a3bca0', lance: 'f3e8f915', strider: '4725414', dreadnought: '54ba3f63', carrier: '3ffd1566' };
    for (const [hull, d] of Object.entries(before)) {
      expect(digest(JSON.stringify(Array.from({ length: 40 }, (_, i) => demoLoadout(700 + i, hull as ChassisId)))), hull).toBe(d);
    }
  });
});

/** The FNV-1a hash of a string, to hold a long list of values to what they were. */
function digest(s: string): string {
  let h = 0x811c9dc5;
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 0x01000193) >>> 0;
  return h.toString(16);
}
