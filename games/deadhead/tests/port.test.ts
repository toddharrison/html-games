// In port (SPEC 4.3, 6.6, 4.2): the calendar stands still while the captain walks; passing time moves it; the
// dock fee per started day; fuel and rations from the market; port business only ashore, at the airlock.

import { describe, expect, it } from 'vitest';
import { BASE_PRICE, BUNKER_PRICE_PERCENT, DOCK_FEE, FUEL_UNIT, FUEL_UNITS_PER_TON } from '../src/content/economy.ts';
import { DAY, HOUR } from '../src/content/tuning.ts';
import { applyCommand } from '../src/sim/commands.ts';
import { goAshore } from './helpers.ts';
import { CAPTAIN, newGame } from '../src/sim/newGame.ts';
import { GOOD_INDEX, market } from '../src/sim/market.ts';
import { arrive, dockFee, portOf, supplyOffer } from '../src/sim/port.ts';
import { bodyStep, FATIGUE_POINT } from '../src/sim/body.ts';
import { getPlan } from '../src/sim/plans.ts';
import { step } from '../src/sim/step.ts';

describe('the clock in port', () => {
  it('stands still while the captain walks the deck', () => {
    const s = newGame('still');
    const t0 = s.time;
    applyCommand(s, { c: 'walk', who: CAPTAIN, to: { deck: 1, x: 8, y: 16 } });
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

describe('coming in (SPEC 10.6; the user, 2026-12-05)', () => {
  it('wakes a captain who dropped asleep where she stood: no hours pass, and she is as tired as she was', () => {
    const s = newGame('wake-1');
    const me = s.people.find((p) => p.id === CAPTAIN)!;
    const place = s.ship.docked!;
    me.fatigue = 100 * FATIGUE_POINT;
    me.dozing = true;
    arrive(s, place);
    expect(me.dozing).toBe(false);
    expect(s.wait).toBeNull();
    expect(me.fatigue).toBe(100 * FATIGUE_POINT);
    expect(s.log.map((l) => l.key)).toContain('log.wokeInPort');
    // And nobody drops in port, however tired: the hours there are rest.
    bodyStep(s, getPlan(s.ship.plan), HOUR);
    expect(me.dozing).toBe(false);
    expect(me.fatigue).toBeLessThan(100 * FATIGUE_POINT);
  });

  it('gets her up out of her berth, and leaves someone down with a wound where they lie', () => {
    const s = newGame('wake-1');
    const plan = getPlan(s.ship.plan);
    const me = s.people.find((p) => p.id === CAPTAIN)!;
    const bed = plan.fixtures.find((f) => f.kind === 'bed' || f.kind === 'bunk')!;
    me.task = { kind: 'man', station: bed.id, spot: 0, doing: true };
    arrive(s, s.ship.docked!);
    expect(me.task).toBeNull();
    expect(s.log.filter((l) => l.key === 'log.wokeInPort')).toHaveLength(1);
    // Awake already: nothing said.
    arrive(s, s.ship.docked!);
    expect(s.log.filter((l) => l.key === 'log.wokeInPort')).toHaveLength(1);
    me.hurt = 90;
    me.dozing = true;
    arrive(s, s.ship.docked!);
    expect(me.dozing).toBe(true);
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

  it('sells fuel from its bunkering reserve when the stock is dry, at about 3x the usual price (Q22)', () => {
    const s = newGame('bunker');
    goAshore(s);
    const m = market(s, s.ship.docked!)!;
    m.stock[GOOD_INDEX.fuel] = 40;
    const o = supplyOffer(s, 'fuel')!;
    expect(o.reserve).toBe(true);
    expect(o.stock).toBe(o.room);
    const usual = BASE_PRICE.fuel / FUEL_UNITS_PER_TON;
    expect(o.price).toBeGreaterThanOrEqual((usual * BUNKER_PRICE_PERCENT) / 100);
    expect(o.price).toBeLessThanOrEqual((usual * BUNKER_PRICE_PERCENT * 1.1) / 100 + 1);
    s.money = 100000;
    expect(applyCommand(s, { c: 'supply', what: 'fuel', units: o.room })).toBe(true);
    expect(m.stock[GOOD_INDEX.fuel]).toBe(40);
    // Rations have no reserve.
    m.stock[GOOD_INDEX.rations] = 0;
    expect(supplyOffer(s, 'rations')).toBeNull();
  });
});
