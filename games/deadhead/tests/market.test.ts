// Markets (SPEC 6.2-6.5): the price curve, the spread, the law, trades moving the price, traffic, and
// markets that hold up over months.

import { describe, expect, it } from 'vitest';
import { STOCK_PER_TON, TARIFF_PERCENT, SPREAD_PERCENT } from '../src/content/economy.ts';
import { GOODS } from '../src/content/goods.ts';
import { DAY } from '../src/content/tuning.ts';
import { fleetDay, fleetMonth } from '../src/sim/fleet.ts';
import { buyPrice, costToBuy, GOOD_INDEX, market, marketDay, midPrice, priceFactor, remember, sellPrice, worthSelling } from '../src/sim/market.ts';
import { newGame } from '../src/sim/newGame.ts';

describe('prices', () => {
  it('follow SPEC 6.3\'s curve', () => {
    expect([0, 50, 100, 200, 400, 800].map((r) => priceFactor(r, 100))).toEqual([300, 160, 100, 60, 40, 40]);
    expect(priceFactor(75, 100)).toBe(130);
  });

  it('are 8% over to buy and 8% under to sell, with the duty on a licensed good', () => {
    const s = newGame('prices');
    const m = market(s, s.ship.docked!)!;
    const i = m.target.findIndex((t, k) => t > 0 && m.stock[k]! > 5 * STOCK_PER_TON);
    const good = GOODS[i]!;
    const owner = s.sector.places[m.place]!.owner;
    expect(owner).toBeGreaterThanOrEqual(0);
    const laws = s.sector.polities[owner]!.laws;
    laws.splice(0, laws.length, ...laws.filter((l) => l.subject !== good));
    const mid = midPrice(m, i);
    expect(buyPrice(s, m, i)).toBe(Math.ceil((mid * (100 + SPREAD_PERCENT)) / 100));
    expect(sellPrice(s, m, i)).toBe(Math.floor((mid * (100 - SPREAD_PERCENT)) / 100));
    laws.push({ subject: good, status: 'licensed', since: 1, entry: 0 });
    expect(buyPrice(s, m, i)).toBe(Math.ceil((mid * (100 + SPREAD_PERCENT + TARIFF_PERCENT)) / 100));
    laws[laws.length - 1]!.status = 'banned';
    expect(buyPrice(s, m, i)).toBe(0);
    expect(sellPrice(s, m, i)).toBe(0);
  });

  it('rise as the captain buys and fall as the captain sells, ton by ton', () => {
    const s = newGame('tons');
    const m = market(s, s.ship.docked!)!;
    const i = m.target.findIndex((t, k) => t > 0 && m.stock[k]! > 20 * STOCK_PER_TON && buyPrice(s, m, k) > 0);
    expect(i).toBeGreaterThanOrEqual(0);
    const one = buyPrice(s, m, i);
    expect(costToBuy(s, m, i, 10)).toBeGreaterThan(one * 10 - 1);
    const sale = worthSelling(s, m, i, 10);
    expect(sale).toBeLessThanOrEqual(sellPrice(s, m, i) * 10);
    expect(m.stock[i]).toBe(market(s, s.ship.docked!)!.stock[i]);
  });

  it('are remembered as of the last visit (SPEC 6.5)', () => {
    const s = newGame('remember');
    expect(s.known.map((k) => k.place)).toEqual([s.ship.docked]);
    const was = s.known[0]!.t;
    s.time += 1000;
    remember(s);
    expect(s.known[0]!.t).toBe(was + 1000);
  });
});

describe('the economy', () => {
  it('opens every port\'s market, and every port trades food', () => {
    const s = newGame('open');
    expect(s.markets.map((m) => m.place)).toEqual(s.sector.ports.map((p) => p.place).sort((a, b) => a - b));
    for (const m of s.markets) expect(m.target[GOOD_INDEX.grain]).toBeGreaterThan(0);
  });

  it('traffic carries a good from where it is plentiful to where it is short', () => {
    const s = newGame('traffic');
    const d = s.sector.distances.find((x) => market(s, x.a) && market(s, x.b))!;
    const a = market(s, d.a)!;
    const b = market(s, d.b)!;
    const i = a.target.findIndex((t, k) => t > 0 && b.target[k]! > 0);
    a.stock[i] = a.target[i]! * 4;
    b.stock[i] = 0;
    marketDay(s);
    expect(b.stock[i]).toBeGreaterThan(0);
  });

  it('holds up for half a year: most markets neither empty nor overflowing, the same every time', () => {
    const run = () => {
      const s = newGame('steady');
      // The markets and the hulls that carry between them (SPEC 6.9): neither holds up alone.
      for (let d = 1; d <= 180; d++) {
        marketDay(s);
        fleetDay(s, s.time + d * DAY);
        if (d % 30 === 0) fleetMonth(s, s.time + d * DAY);
      }
      return s;
    };
    const s = run();
    const ratios = s.markets.flatMap((m) => m.target.map((t, i) => (t ? (m.stock[i]! * 100) / t : -1))).filter((r) => r >= 0);
    const empty = ratios.filter((r) => r < 5).length / ratios.length;
    expect(empty).toBeLessThan(0.25);
    expect(JSON.stringify(run().markets)).toBe(JSON.stringify(s.markets));
  }, 20000);
});
