// Jobs (SPEC 7.1, 4.5): the first board's short haul, jobs from shortages and surpluses, taking one loads
// the shipper's cargo, delivery pays in full, half up to 3 days late, else the penalty; fares take berths.

import { describe, expect, it } from 'vitest';
import { STOCK_PER_TON } from '../src/content/economy.ts';
import { FREIGHT_PER_TON_DAY, JOBS } from '../src/content/terms.ts';
import { DAY } from '../src/content/tuning.ts';
import { applyCommand } from '../src/sim/commands.ts';
import { berthsFree, deliver, makeBoard, payNow } from '../src/sim/jobs.ts';
import { GOOD_INDEX, market } from '../src/sim/market.ts';
import { newGame } from '../src/sim/newGame.ts';
import { goAshore } from './helpers.ts';
import { routeBetween } from '../src/sim/course.ts';

describe('the job board', () => {
  it('starts with a short haul to the nearest port in her system (SPEC 4.5)', () => {
    for (const seed of ['j1', 'j2', 'j3']) {
      const s = newGame(seed);
      const here = s.ship.docked!;
      const near = s.sector.distances.filter((d) => d.a === here || d.b === here).sort((a, b) => a.hours - b.hours)[0]!;
      expect(s.board[0]).toMatchObject({ kind: 'haul', to: near.a === here ? near.b : near.a });
    }
  });

  it('hauls are a surplus here going where the good is short', () => {
    const s = newGame('surplus');
    s.tally.trips = 1;
    for (let d = 0; d < 10; d++) {
      s.board = [];
      makeBoard(s);
      for (const j of s.board.filter((x) => x.kind === 'haul')) {
        const here = market(s, j.from)!;
        const there = market(s, j.to)!;
        const i = GOOD_INDEX[j.good!];
        expect(here.stock[i]! * 100).toBeGreaterThanOrEqual(here.target[i]! * JOBS.surplusAbove);
        expect(there.stock[i]! * 100).toBeLessThanOrEqual(there.target[i]! * JOBS.shortBelow);
        expect(j.pay).toBe(FREIGHT_PER_TON_DAY * j.tons * Math.max(1, Math.ceil(routeBetween(s.sector, j.from, j.to)!.hours / 24)));
      }
      s.time += DAY;
    }
  });

  it('taking a haul loads its cargo from the port; delivering pays', () => {
    const s = newGame('take');
    const j = s.board[0]!;
    expect(applyCommand(s, { c: 'take', job: j.id })).toBe(false);
    goAshore(s);
    const m = market(s, j.from)!;
    const before = m.stock[GOOD_INDEX[j.good!]]!;
    expect(applyCommand(s, { c: 'take', job: j.id })).toBe(true);
    expect(before - m.stock[GOOD_INDEX[j.good!]]!).toBe(j.tons * STOCK_PER_TON);
    expect(s.ship.cargo).toEqual([{ good: j.good, tons: j.tons, job: j.id, cost: 0 }]);
    expect(s.board.find((x) => x.id === j.id)).toBeUndefined();
    s.ship.docked = j.to;
    const money = s.money;
    deliver(s);
    expect(s.money - money).toBe(j.pay);
    expect(s.ship.cargo).toEqual([]);
    expect(s.tally.earned.haul).toBe(j.pay);
  });

  it('pays half up to three days late, then costs the penalty', () => {
    const s = newGame('late');
    const j = s.board[0]!;
    s.time = j.deadline + DAY;
    expect(payNow(s, j)).toEqual({ pay: Math.floor(j.pay / 2), penalty: 0, late: true });
    s.time = j.deadline + 3 * DAY + 1;
    expect(payNow(s, j)).toEqual({ pay: 0, penalty: j.penalty, late: true });
  });

  it('a fare takes a berth: five for passengers on a Dray', () => {
    const s = newGame('berths');
    expect(berthsFree(s)).toBe(5);
  });
});
