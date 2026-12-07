// The fleet (SPEC 6.9): every ton that moves between ports is in a hull that exists.

import { describe, expect, it } from 'vitest';
import { STOCK_PER_TON } from '../src/content/economy.ts';
import { FLEET } from '../src/content/fleet.ts';
import { GOODS } from '../src/content/goods.ts';
import { CLASSES } from '../src/content/ships/classes.ts';
import { DAY } from '../src/content/tuning.ts';
import { bestLoad, fleetDay, fleetMonth, hullMaster, hullName, hullWhere, passage, prospect } from '../src/sim/fleet.ts';
import { hashValue } from '../src/sim/hash.ts';
import { GOOD_INDEX, market, marketDay, priceFactor } from '../src/sim/market.ts';
import { forgetGames, newGame } from '../src/sim/newGame.ts';
import { STREAMS } from '../src/sim/rng.ts';
import { decodeSave, encodeSave } from '../src/sim/save.ts';
import { heldForHer } from '../src/sim/sector/present.ts';
import type { GameState } from '../src/sim/state.ts';

/** Days of the markets and the fleet alone, as the calendar runs them. */
function days(s: GameState, n: number): void {
  for (let d = 1; d <= n; d++) {
    s.time += DAY;
    marketDay(s);
    fleetDay(s);
    if (Math.floor(s.time / DAY) % 30 === 0) fleetMonth(s);
  }
}

const total = (s: GameState, i: number) => s.markets.reduce((n, m) => n + m.stock[i]!, 0) + s.fleet.reduce((n, h) => n + h.lots.reduce((t, l) => t + (GOOD_INDEX[l.good] === i ? l.tons * STOCK_PER_TON : 0), 0), 0);

describe('the fleet: hulls (SPEC 6.9.1)', () => {
  it('has its own stream, and a new run opens with a working fleet', () => {
    expect(STREAMS).toContain('fleet');
    const s = newGame('fleet-1');
    expect(s.fleet.length).toBeGreaterThan(s.markets.length);
    expect(s.fleet.map((h) => h.id)).toEqual([...s.fleet.map((h) => h.id)].sort((a, b) => a - b));
    expect(s.fleet.some((h) => h.to >= 0 && h.lots.length > 0)).toBe(true);
    expect(s.shipping.length).toBeGreaterThan(0);
  });

  it('the chronicle\'s freighters afloat work as themselves; not hers, and not the hulls a lender holds', () => {
    const s = newGame('fleet-1');
    const sec = s.sector;
    const noted = s.fleet.filter((h) => h.note >= 0);
    expect(noted.length).toBeGreaterThan(0);
    for (const h of noted) {
      const sh = sec.ships[h.note]!;
      expect(sh.lost).toBe(-1);
      expect(sh.cls).toBe(h.cls);
      expect(hullName(s, h)).toBe(sh.names[sh.names.length - 1]!.name);
      expect(hullMaster(s, h).length).toBeGreaterThan(2);
    }
    expect(noted.some((h) => h.note === s.ship.note)).toBe(false);
    for (const id of heldForHer(sec)) expect(noted.some((h) => h.note === id)).toBe(false);
  });

  it('a tramp has a name of her own from the sector\'s tables, and a master', () => {
    const s = newGame('fleet-1');
    const tramps = s.fleet.filter((h) => h.note < 0);
    expect(tramps.length).toBeGreaterThan(0);
    const names = tramps.map((h) => hullName(s, h));
    expect(new Set(names).size).toBe(names.length);
    for (const h of tramps) expect(hullMaster(s, h)).toMatch(/\S+ \S+/);
  });

  it('is the same fleet every time, and round-trips through a save', () => {
    const a = newGame('fleet-2');
    const b = newGame('fleet-2');
    expect(hashValue(a.fleet)).toBe(hashValue(b.fleet));
    days(a, 40);
    days(b, 40);
    expect(hashValue(a)).toBe(hashValue(b));
    const back = decodeSave(encodeSave(a, [], 'test'));
    expect(back.ok).toBe(true);
    if (back.ok) {
      days(back.state, 20);
      days(a, 20);
      expect(hashValue(back.state)).toBe(hashValue(a));
    }
  }, 20000);
});

describe('the fleet: a voyage (SPEC 6.9.2)', () => {
  it('reach is the captain\'s own tank rule, with a bunker half way over a lane', () => {
    const s = newGame('fleet-1');
    const sec = s.sector;
    const pairs = s.markets.flatMap((a) => s.markets.filter((b) => b.place > a.place).map((b) => [a.place, b.place] as const));
    let seen = 0;
    for (const [a, b] of pairs) {
      for (const cls of FLEET.tramps) {
        const way = passage(sec, cls, a, b, true);
        if (!way) continue;
        seen++;
        expect(way.fuel).toBeGreaterThan(0);
        expect(way.fuel - way.onTheWay).toBeLessThanOrEqual(CLASSES[cls].tank);
        // Empty she is no slower (she may burn more: at cruise where a full hold must go on economy).
        expect(passage(sec, cls, a, b, false)!.ds).toBeLessThanOrEqual(way.ds);
      }
    }
    expect(seen).toBeGreaterThan(0);
    const was = FLEET.wayStations;
    try {
      // Without way stations fewer passages can be made (a new sector: the passages are remembered for one).
      const count = (seed: string) => {
        const t = newGame(seed);
        return t.markets.flatMap((a) => t.markets.map((b) => (a.place < b.place && passage(t.sector, 'bullock', a.place, b.place, true) ? 1 : 0))).reduce((x: number, y) => x + y, 0);
      };
      const withThem = count('fleet-1');
      FLEET.wayStations = false;
      forgetGames();
      expect(count('fleet-1')).toBeLessThanOrEqual(withThem);
    } finally {
      FLEET.wayStations = was;
      forgetGames();
    }
  });

  it('a load goes from where a good is cheap to where it is dear, leaves the seller its share, and doesn\'t glut the buyer', () => {
    const s = newGame('fleet-1');
    let loads = 0;
    for (const a of s.markets) {
      for (const b of s.markets) {
        const load = bestLoad(s, 'dray', a.place, b.place, true);
        if (!load || !load.lots.length) continue;
        loads++;
        expect(load.lots.reduce((n, l) => n + l.tons, 0)).toBeLessThanOrEqual(CLASSES.dray.hold);
        for (const l of load.lots) {
          const i = GOOD_INDEX[l.good];
          expect(priceFactor(b.stock[i]!, b.target[i]!)).toBeGreaterThan(priceFactor(a.stock[i]!, a.target[i]!));
          expect(a.stock[i]! - l.tons * STOCK_PER_TON).toBeGreaterThanOrEqual(Math.floor((a.target[i]! * FLEET.leave) / 100));
          expect(l.freight).toBeGreaterThan(0);
        }
      }
    }
    expect(loads).toBeGreaterThan(0);
  });

  it('a banned good is never loaded for a port that bans it', () => {
    const s = newGame('fleet-1');
    const sec = s.sector;
    for (const a of s.markets) {
      for (const b of s.markets) {
        const load = bestLoad(s, 'bullock', a.place, b.place, true);
        for (const l of load?.lots ?? []) {
          for (const end of [a.place, b.place]) {
            const owner = sec.places[end]!.owner;
            const law = owner < 0 ? undefined : sec.polities[owner]!.laws.find((x) => x.subject === l.good);
            expect(law?.status).not.toBe('banned');
          }
        }
      }
    }
  });

  it('what sails comes out of one market and what lands goes into another: nothing is made or lost on the way', () => {
    const s = newGame('fleet-3');
    // Works and people stopped: only hulls move anything.
    for (const p of s.sector.places) {
      p.industries = [];
      p.pop = 0;
    }
    const before = GOODS.map((_, i) => total(s, i));
    for (let d = 1; d <= 30; d++) {
      s.time += DAY;
      fleetDay(s);
    }
    expect(GOODS.map((_, i) => total(s, i))).toEqual(before);
    expect(s.shipping.some((m) => m.kind === 'in' && m.tons > 0)).toBe(true);
  });

  it('a hull under way is somewhere: a system or a lane, and a share of the trip done', () => {
    const s = newGame('fleet-1');
    const under = s.fleet.filter((h) => h.to >= 0);
    expect(under.length).toBeGreaterThan(0);
    let onLane = 0;
    for (const h of under) {
      const w = hullWhere(s, h)!;
      expect(w.done).toBeGreaterThanOrEqual(0);
      expect(w.done).toBeLessThanOrEqual(1000);
      expect(w.along).toBeGreaterThanOrEqual(0);
      expect(w.along).toBeLessThanOrEqual(1000);
      if (w.lane >= 0) onLane++;
      else expect(w.a).toBe(w.b);
    }
    days(s, 60);
    expect(onLane + s.fleet.filter((h) => h.to >= 0 && hullWhere(s, h)!.lane >= 0).length).toBeGreaterThan(0);
    for (const h of s.fleet.filter((x) => x.to < 0)) expect(hullWhere(s, h)).toBeNull();
  });

  it('an embargo or a war shuts a port to her unless she is a runner', () => {
    const s = newGame('fleet-1');
    const sec = s.sector;
    // Find two ports of different owners with a load between them, and set an embargo.
    for (const a of s.markets) {
      for (const b of s.markets) {
        const pa = sec.places[a.place]!;
        const pb = sec.places[b.place]!;
        if (pa.owner < 0 || pb.owner < 0 || pa.owner === pb.owner) continue;
        const open = bestLoad(s, 'dray', a.place, b.place, true);
        if (!open?.lots.length) continue;
        const lo = Math.min(pa.owner, pb.owner);
        const hi = Math.max(pa.owner, pb.owner);
        let r = sec.relations.find((x) => x.a === lo && x.b === hi);
        if (!r) continue;
        const was = r.embargo;
        r.embargo = 1;
        expect(bestLoad(s, 'dray', a.place, b.place, false)).toBeNull();
        expect(bestLoad(s, 'dray', a.place, b.place, true)?.lots.length).toBeGreaterThan(0);
        r.embargo = was;
        return;
      }
    }
    throw new Error('no pair of ports of two owners with a load between them');
  });
});

describe('the fleet: hulls come and go (SPEC 6.9.3)', () => {
  it('a hull that loses money three months running is laid up; a tramp long laid up is sold away', () => {
    const s = newGame('fleet-1');
    const tramp = s.fleet.find((h) => h.note < 0 && h.cls !== FLEET.tender && h.to < 0) ?? s.fleet.find((h) => h.note < 0 && h.cls !== FLEET.tender)!;
    tramp.to = -1;
    tramp.lots = [];
    tramp.months = [-500, -500];
    tramp.month = -500;
    const n = s.fleet.length;
    fleetMonth(s);
    expect(tramp.laid).toBe(1);
    expect(s.shipping.some((m) => m.kind === 'laid' && m.hull === tramp.id)).toBe(true);
    // Nothing fits her out again if nothing pays: empty every market's gap.
    for (const m of s.markets) m.stock = m.target.slice();
    for (let k = 0; k < FLEET.soldAfter + 1; k++) fleetMonth(s);
    expect(s.fleet.includes(tramp)).toBe(false);
    expect(s.fleet.length).toBeLessThan(n + 1);
  });

  it('a hull is fitted out where a load would pay one well', () => {
    const s = newGame('fleet-1');
    s.fleet = [];
    const before = s.markets.filter((m) => FLEET.tramps.some((c) => (prospect(s, c, m.place)?.perDay ?? 0) >= FLEET.cost[c] * FLEET.fitOutTimes)).length;
    expect(before).toBeGreaterThan(0);
    // And a tug for each port with a yard (SPEC 8.9.1): its tender.
    const yards = s.markets.filter((m) => s.sector.ports.find((p) => p.place === m.place)?.yard).length;
    fleetMonth(s);
    expect(s.fleet.filter((h) => h.cls !== 'mule').length).toBe(before);
    expect(s.fleet.filter((h) => h.cls === 'mule').length).toBe(yards);
    expect(s.shipping.filter((m) => m.kind === 'fitted' && m.t === s.time).length).toBe(before + yards);
  });

  it('with no hulls a port over a lane goes without: the lanes carry nothing by themselves', () => {
    const run = (hulls: boolean) => {
      const s = newGame('fleet-4');
      if (!hulls) s.fleet = [];
      for (let d = 1; d <= 120; d++) {
        s.time += DAY;
        marketDay(s);
        if (hulls) {
          fleetDay(s);
          if (d % 30 === 0) fleetMonth(s);
        }
      }
      return s.markets.reduce((n, m) => n + m.target.filter((t, i) => t > 0 && priceFactor(m.stock[i]!, t) >= 200).length, 0);
    };
    expect(run(false)).toBeGreaterThan(run(true));
  }, 20000);

  it('a ship of note the chronicle loses leaves the fleet', () => {
    const s = newGame('fleet-1');
    const h = s.fleet.find((x) => x.note >= 0)!;
    s.sector.ships[h.note]!.lost = s.sector.year;
    fleetMonth(s);
    expect(s.fleet.includes(h)).toBe(false);
    expect(market(s, h.at)).not.toBeNull();
  });
});
