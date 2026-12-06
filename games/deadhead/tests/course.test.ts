// Courses and burns (SPEC 5.1, 10.1, 10.2, 4.3): routes over charted lanes, time by burn and load, fuel,
// casting off and docking at 2 h each, and the burn changed from the helm.

import { describe, expect, it } from 'vitest';
import { DOCKING_DS, FUEL_UNIT } from '../src/content/economy.ts';
import { applyCommand } from '../src/sim/commands.ts';
import { courseRefused, estimate, routeBetween } from '../src/sim/course.ts';
import { CAPTAIN, newGame } from '../src/sim/newGame.ts';
import { step } from '../src/sim/step.ts';

const s0 = newGame('course-1');
const here = s0.ship.docked!;
const sysOf = (p: number) => s0.sector.places[p]!.system;
const near = s0.sector.distances.find((d) => d.a === here || d.b === here)!;
const nearTo = near.a === here ? near.b : near.a;
const far = s0.sector.ports.map((p) => p.place).find((p) => sysOf(p) !== sysOf(here) && routeBetween(s0.sector, here, p))!;

describe('routes', () => {
  it('in a system are the distance between the ports', () => {
    expect(routeBetween(s0.sector, here, nearTo)!.hours).toBe(near.hours);
  });

  it('between systems go beacon to beacon along lanes', () => {
    const r = routeBetween(s0.sector, here, far)!;
    expect(r.legs.some((l) => l.kind === 'lane')).toBe(true);
    expect(r.systems[0]).toBe(sysOf(here));
    expect(r.systems[r.systems.length - 1]).toBe(sysOf(far));
    const laneHours = r.legs.filter((l) => l.kind === 'lane').reduce((n, l) => n + l.hours, 0);
    expect(laneHours % 24).toBe(0);
    expect(r.hours).toBe(r.legs.reduce((n, l) => n + l.hours, 0));
  });
});

describe('burns and load', () => {
  it('economy is 4/3 the time on 0.55 the fuel a day; hard 1/1.35 on twice', () => {
    const c = estimate(s0, here, far, 'cruise')!;
    const e = estimate(s0, here, far, 'economy')!;
    const h = estimate(s0, here, far, 'hard')!;
    expect(e.helmDs / c.helmDs).toBeCloseTo(4 / 3, 2);
    expect(c.helmDs / h.helmDs).toBeCloseTo(1.35, 2);
    expect(e.fuel / c.fuel).toBeCloseTo((4 / 3) * 0.55, 1);
    expect(c.autoDs / c.helmDs).toBeCloseTo(1.1, 2);
    expect(c.totalDs).toBe(c.autoDs + 2 * DOCKING_DS);
  });

  it('a full hold makes the trip 15% longer', () => {
    const empty = estimate(s0, here, far, 'cruise', 0)!;
    const full = estimate(s0, here, far, 'cruise', 60)!;
    expect(full.helmDs / empty.helmDs).toBeCloseTo(1.15, 2);
  });

  it('a course the fuel won\'t cover is refused', () => {
    const s = newGame('course-1');
    s.ship.fuel = 0;
    expect(courseRefused(s, nearTo, 'cruise')).toBe('why.fuelShort');
    expect(applyCommand(s, { c: 'depart', who: CAPTAIN, to: nearTo })).toBe(false);
  });
});

describe('a trip', () => {
  it('casts off for 2 h, runs, comes in for 2 h, and burns fuel only under way', () => {
    const s = newGame('course-1');
    expect(applyCommand(s, { c: 'plot', to: nearTo, burn: 'economy' })).toBe(true);
    expect(applyCommand(s, { c: 'depart', who: CAPTAIN, to: nearTo })).toBe(true);
    while (!s.flight) step(s);
    expect(s.flight.burn).toBe('economy');
    expect(s.course).toBeNull();
    const fuel = s.ship.fuel;
    const t0 = s.time;
    // Two hours from a station's berth; longer up through air or off the ground (SPEC 10.2), by the port she is at.
    const cast = s.flight.stageLeft;
    expect(cast).toBeGreaterThanOrEqual(DOCKING_DS);
    applyCommand(s, { c: 'pace', pace: 'lapse' });
    while (s.flight.stage === 'undock') step(s);
    expect(s.time - t0).toBeGreaterThanOrEqual(cast);
    expect(s.time - t0).toBeLessThan(cast + 2 * 600);
    expect(s.ship.fuel).toBe(fuel);
    // Changing the burn wants someone at the helm.
    applyCommand(s, { c: 'pause', on: false });
    expect(applyCommand(s, { c: 'burn', burn: 'hard' })).toBe(true);
    expect(s.flight.burn).toBe('hard');
    applyCommand(s, { c: 'standDown', who: CAPTAIN });
    expect(applyCommand(s, { c: 'burn', burn: 'cruise' })).toBe(false);
    while (s.flight && s.flight.stage !== 'dock') {
      if (s.alerts.length) s.alerts = [];
      s.ship.components.forEach((c) => (c.fault = null));
      applyCommand(s, { c: 'pace', pace: 'lapse' });
      step(s);
    }
    expect(s.ship.fuel).toBeLessThan(fuel);
    const t1 = s.time;
    while (s.flight) step(s);
    expect(s.time - t1).toBeGreaterThanOrEqual(DOCKING_DS - 600);
    expect(s.ship.docked).toBe(nearTo);
    expect(Math.floor(s.ship.fuel / FUEL_UNIT)).toBeGreaterThan(0);
  });
});
