// In port (SPEC 4.3, 6.6, 4.2): the calendar stands still while the captain walks; passing time moves it; the
// dock fee per started day; fuel and rations from the market; port business only ashore, at the airlock.

import { describe, expect, it } from 'vitest';
import { DOCK_FEE, FUEL_UNIT } from '../src/content/economy.ts';
import { DAY, HOUR } from '../src/content/tuning.ts';
import { applyCommand } from '../src/sim/commands.ts';
import { goAshore } from './helpers.ts';
import { CAPTAIN, newGame } from '../src/sim/newGame.ts';
import { dockFee, portOf, supplyOffer } from '../src/sim/port.ts';
import { step } from '../src/sim/step.ts';

describe('the clock in port', () => {
  it('stands still while the captain walks the deck', () => {
    const s = newGame('still');
    const t0 = s.time;
    applyCommand(s, { c: 'walk', who: CAPTAIN, to: { deck: 1, x: 12, y: 15 } });
    for (let i = 0; i < 300; i++) step(s);
    expect(s.time).toBe(t0);
    expect(s.people[0]!.at).not.toEqual(newGame('still').people[0]!.at);
  });

  it('moves when time is passed, in lapse, and stops when the hours are up', () => {
    const s = newGame('pass');
    const t0 = s.time;
    expect(applyCommand(s, { c: 'wait', hours: 6 })).toBe(true);
    expect(s.clock.pace).toBe('lapse');
    while (s.wait !== null) step(s);
    expect(s.time - t0).toBe(6 * HOUR);
    expect(s.clock.pace).toBe('action');
    expect(applyCommand(s, { c: 'wait', hours: 0 })).toBe(false);
  });
});

describe('the dock office', () => {
  it('charges per started day by the port\'s size', () => {
    const s = newGame('fee');
    const per = DOCK_FEE[portOf(s, s.ship.docked!)!.size]!;
    expect(dockFee(s)).toBe(per);
    s.time += DAY + 1;
    expect(dockFee(s)).toBe(2 * per);
  });

  it('sells fuel and rations ashore only, from the market\'s stock, up to the room aboard', () => {
    const s = newGame('fuel');
    const o = supplyOffer(s, 'fuel');
    if (!o) return;
    expect(applyCommand(s, { c: 'supply', what: 'fuel', units: 5 })).toBe(false);
    goAshore(s);
    const fuel = s.ship.fuel;
    const money = s.money;
    const n = Math.min(5, o.room, o.stock);
    expect(applyCommand(s, { c: 'supply', what: 'fuel', units: n })).toBe(true);
    expect(s.ship.fuel - fuel).toBe(n * FUEL_UNIT);
    expect(money - s.money).toBe(n * o.price);
    expect(applyCommand(s, { c: 'supply', what: 'fuel', units: 1000 })).toBe(false);
  });
});
