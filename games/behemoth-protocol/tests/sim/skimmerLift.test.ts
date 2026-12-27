import { describe, expect, it } from 'vitest';
import type { AddonId } from '../../src/content/addons';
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
import type { Upgrades } from '../../src/content/upgrades';
import { fitChassis } from '../../src/sim/upgrades';
import { createWorld, stepWorld } from '../../src/sim/world';
import { DEMO, demoLoadout, demoRun, demoClip } from '../../src/scenes/demo';

/** The Skimmer's lift (SPEC §5.5 "Lift on reactor power"): load over the skirts' rating carried on reactor output. */

const SKIMMER = CHASSIS.skimmer;
const LIFT = SKIMMER.lift!;

function hull(extra: Record<string, WeaponId> = {}, chassis: ChassisId = 'skimmer', addons: AddonId[] = [], upgrades?: Upgrades): BehemothState {
  return restoreBehemoth(newRun(1, chassis, addons, extra, [], upgrades).behemoth, 0, 0);
}

/**
 * The skirts' rating (156 t until Dec 10, 2026; 188 t until Dec 26, 2026), and the stock loadout's
 * weight on it (182 t until Dec 26, 2026): exactly the rating.
 */
const RATING = 192;
const STOCK = 192;
/**
 * The stock fit with the ballistic missile launcher in the turret, as the Skimmer started from Dec 10
 * to Dec 26, 2026: 182 t, 10 under the rating. The fits below are built on it.
 */
const LAUNCHER: Record<string, WeaponId> = { turret: 'ballisticMissile' };
const UNDER = 182;
/** That fit and an autocannon on the spine: 222 t on 192, 30 over. */
const spined = () => hull({ ...LAUNCHER, spine: 'autocannon' });
/**
 * A titan cannon in the turret and a bunker buster on the spine and on a sponson each side: 442 t,
 * 250 over, past both the 115.2 t ceiling and the 100 t a Gen 1 reactor's whole output carries.
 */
const HEAVY = 442;
const heavy = (upgrades?: Upgrades) =>
  hull({ turret: 'titanCannon', spine: 'bunkerBuster', sponsonL: 'bunkerBuster', sponsonR: 'bunkerBuster' }, 'skimmer', ['sponsonL', 'sponsonR'], upgrades);
/** A Gen 2 reactor: 13 power a second (130 t of lift, past the ceiling), and 15 t of its own. */
const GEN2: Upgrades = { grades: { reactor: 2 }, mods: {} };

const events: SimEvent[] = [];

describe("the Skimmer's lift (SPEC §5.5)", () => {
  it('is the Skimmer’s data: 1 power a second per 10 t, to 60% over the rating; no other hull has it, and upgrades keep it', () => {
    expect(LIFT).toEqual({ tonsPerPower: 10, ceiling: 0.6 });
    for (const [id, c] of Object.entries(CHASSIS)) if (id !== 'skimmer') expect(c.lift, id).toBeUndefined();
    const graded = fitChassis(SKIMMER, { grades: { treads: 2, reactor: 2 }, mods: {} });
    expect(graded).not.toBe(SKIMMER);
    expect(graded.lift).toEqual(LIFT);
  });

  it('draws nothing at or under the rating: the stock Skimmer at it, the launcher fit under it', () => {
    const stock = hull();
    expect(loadMass(stock)).toBe(RATING);
    expect(liftOf(stock)).toMatchObject({ carried: 0, draw: 0 });
    expect(feltLoad(stock)).toBe(RATING);
    const under = hull(LAUNCHER);
    expect(loadMass(under)).toBe(UNDER);
    expect(massCapacity(under)).toBe(RATING);
    expect(liftOf(under)).toMatchObject({ carried: 0, draw: 0 });
    expect(feltLoad(under)).toBe(loadMass(under));
    const bare = hull();
    bare.hardpoints.find((h) => h.slot.id === 'turret')!.weapon = null;
    expect(loadMass(bare)).toBe(52);
    expect(liftOf(bare).draw).toBe(0);
  });

  it('carries what is over the rating at 1 power a second per 10 t, and the carried load costs no speed', () => {
    const b = spined();
    expect(loadMass(b)).toBe(222);
    const lift = liftOf(b);
    expect(lift.carried).toBe(30);
    expect(lift.draw).toBeCloseTo(3, 10);
    expect(feltLoad(b)).toBe(RATING);
    // Exactly the speeds at its rating: the chassis' own.
    expect(speedLimits(b)).toEqual(SKIMMER.speed);
    expect(lateralLimit(b)).toBe(SKIMMER.lateral.maxSpeed);
  });

  it('carries nothing past 60% over the rating, nor past what the reactor makes: the rest is overload on the existing curve', () => {
    // On the reactor it comes with, its whole output (10 a second, 100 t) is short of the ceiling (115.2 t).
    const b = heavy();
    expect(loadMass(b)).toBe(HEAVY);
    const lift = liftOf(b);
    expect(lift.most).toBeCloseTo(100, 10);
    expect(lift.carried).toBeCloseTo(100, 10);
    expect(lift.draw).toBeCloseTo(10, 10);
    expect(feltLoad(b)).toBeCloseTo(HEAVY - 100, 10);
    expect(mobilityScale(b)).toBeCloseTo(massScale(HEAVY - 100, RATING), 12);
    expect(speedLimits(b).cruise).toBeLessThan(SKIMMER.speed.cruise);
    // A Gen 2 reactor makes more than the ceiling takes: it carries 60% over the rating and no more.
    const hot = heavy(GEN2);
    expect(loadMass(hot)).toBe(HEAVY + 15);
    expect(powerOutput(hot)).toBeCloseTo(13, 10);
    expect(liftOf(hot).most).toBeCloseTo(0.6 * RATING, 10);
    expect(liftOf(hot).carried).toBeCloseTo(115.2, 10);
    expect(liftOf(hot).draw).toBeCloseTo(11.52, 10);
    expect(feltLoad(hot)).toBeCloseTo(HEAVY + 15 - 115.2, 10);
    // Heavier still, it carries the same and is slower.
    const heavier = heavy(GEN2);
    heavier.hardpoints.find((h) => h.slot.id === 'flankL')!.weapon = WEAPONS.teslaCoil;
    expect(loadMass(heavier)).toBeGreaterThan(loadMass(hot));
    expect(liftOf(heavier).carried).toBeCloseTo(115.2, 10);
    expect(speedLimits(heavier).cruise).toBeLessThan(speedLimits(hot).cruise);
  });

  it('carries less on a damaged reactor, and the share it can’t carry slows it on the existing curve', () => {
    const b = heavy();
    damageComponent(b, 'reactor', b.reactor.max * 0.6, events, 'none');
    const out = powerOutput(b);
    expect(out).toBeCloseTo(SKIMMER.reactor.output * (DEGRADE.powerFloor + (1 - DEGRADE.powerFloor) * 0.4), 10);
    const lift = liftOf(b);
    expect(lift.carried).toBeCloseTo(out * 10, 10);
    expect(lift.carried).toBeLessThan(liftOf(heavy()).carried);
    expect(lift.draw).toBeCloseTo(out, 10);
    expect(feltLoad(b)).toBeCloseTo(HEAVY - out * 10, 10);
    expect(mobilityScale(b)).toBeCloseTo(massScale(HEAVY - out * 10, RATING), 12);
    expect(speedLimits(b).cruise).toBeLessThan(speedLimits(heavy()).cruise);
    // A light overload is still carried in full on the same reactor.
    const s = spined();
    damageComponent(s, 'reactor', s.reactor.max * 0.6, events, 'none');
    expect(liftOf(s).carried).toBe(30);
    expect(speedLimits(s)).toEqual(SKIMMER.speed);
  });

  it('carries and draws more when a skirt section is lost, up to 60% over the rating that’s left', () => {
    // A bunker buster on the spine: 252 t, 60 over the whole rating.
    const busted = () => hull({ ...LAUNCHER, spine: 'bunkerBuster' });
    const b = busted();
    expect(loadMass(b)).toBe(252);
    damageComponent(b, 'skirtAR', 37.5, events, 'none');
    expect(massCapacity(b)).toBe(144);
    const lift = liftOf(b);
    // 108 over 144: past its ceiling of 86.4 t.
    expect(lift.most).toBeCloseTo(0.6 * 144, 10);
    expect(lift.carried).toBeCloseTo(86.4, 10);
    expect(lift.draw).toBeCloseTo(8.64, 10);
    expect(lift.draw).toBeGreaterThan(liftOf(busted()).draw);
    expect(feltLoad(b)).toBeCloseTo(165.6, 10);
    expect(mobilityScale(b)).toBeCloseTo(treadDrive(b) * massScale(165.6, 144), 12);
  });

  it('fills the capacitor slower by its draw, never taking from what is stored', () => {
    const b = spined();
    b.power.stored = 0;
    stepPower(b, 1);
    expect(b.power.stored).toBeCloseTo(10 - 3, 10);
    // A reactor making less than the lift asks puts nothing in, and takes nothing out.
    const h = heavy();
    damageComponent(h, 'reactor', h.reactor.max * 0.6, events, 'none');
    h.power.stored = 30;
    stepPower(h, 1);
    expect(h.power.stored).toBe(30);
  });

  it('keeps its speed while an energy weapon empties the capacitor', () => {
    const w = createWorld({ seed: 1, frameWidth: 480, fieldRows: 40, behemoth: newRun(1, 'skimmer', [], { turret: 'heavyLaser', spine: 'autocannon' }).behemoth });
    expect(liftOf(w.behemoth).carried).toBe(loadMass(w.behemoth) - RATING);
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

  it("leaves a Skimmer under its rating to the load rule alone: its speeds, and all its power to the capacitor", () => {
    const b = hull(LAUNCHER);
    expect(speedLimits(b)).toEqual({
      min: SKIMMER.speed.min * massScale(UNDER, RATING),
      cruise: SKIMMER.speed.cruise * massScale(UNDER, RATING),
      top: SKIMMER.speed.top * massScale(UNDER, RATING),
    });
    b.power.stored = 0;
    stepPower(b, 1);
    expect(b.power.stored).toBe(SKIMMER.reactor.output);
  });

  it('carries the stock Skimmer on its skirts alone (192 of 192 t since Dec 26, 2026; 4 t over 188 on 0.4 power a second before): nothing drawn, its rated speeds, the whole output to the capacitor', () => {
    const b = hull();
    expect(loadMass(b)).toBe(STOCK);
    expect(massCapacity(b)).toBe(RATING);
    expect(liftOf(b)).toMatchObject({ carried: 0, draw: 0 });
    expect(feltLoad(b)).toBe(RATING);
    expect(speedLimits(b)).toEqual(SKIMMER.speed);
    expect(lateralLimit(b)).toBe(SKIMMER.lateral.maxSpeed);
    b.power.stored = 0;
    stepPower(b, 1);
    expect(b.power.stored).toBe(SKIMMER.reactor.output);
    // The depot's load line reads it with no lift: 192 of 192, cruise as rated.
    const load = loadOf(newRun(1, 'skimmer').behemoth);
    expect(load).toMatchObject({ mass: STOCK, capacity: RATING, felt: RATING, cruise: SKIMMER.speed.cruise });
    expect(load.lift.draw).toBe(0);
    // A section lost takes 48 t away: the stock load is 48 over the 144 left, carried for 4.8 a second.
    damageComponent(b, 'skirtAR', 37.5, events, 'none');
    expect(massCapacity(b)).toBe(144);
    expect(liftOf(b).carried).toBe(48);
    expect(liftOf(b).draw).toBeCloseTo(4.8, 10);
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
    const load = loadOf(newRun(1, 'skimmer', [], { ...LAUNCHER, spine: 'autocannon' }).behemoth);
    expect(load).toMatchObject({ mass: 222, capacity: RATING, felt: RATING, cruise: SKIMMER.speed.cruise });
    expect(load.lift.draw).toBeCloseTo(3, 10);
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
    // Digests of 40 seeds' loadouts each, taken before the lift came in. The Lance's and the Strider's
    // were taken again on Dec 10, 2026, when their mounts changed (the shoulders to M; the cupola).
    const before: Partial<Record<ChassisId, string>> = { class2: '79a3bca0', lance: 'b06a36e8', strider: '81f9947e', dreadnought: '54ba3f63', carrier: '3ffd1566' };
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
