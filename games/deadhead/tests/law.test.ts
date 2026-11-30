// The law and the back room (SPEC 13, 20: 2026-11-30 "after M1b"): the back room only where a good is
// banned, found from the margin; a smuggler's price of 2-4x; licensed goods without the duty; informers lay
// charges; customs on arrival by strictness and standing; wanted is arrested on contact; SPEC 13.6's fine and
// seizure, held until paid, days in a cell with payday running, the long sentence; charges lapse.

import { describe, expect, it } from 'vitest';
import { BASE_PRICE, SPREAD_PERCENT, STOCK_PER_TON } from '../src/content/economy.ts';
import { GOODS, type Good } from '../src/content/goods.ts';
import { LAW } from '../src/content/law.ts';
import { DAY, DAYS_PER_MONTH } from '../src/content/tuning.ts';
import { applyCommand } from '../src/sim/commands.ts';
import { courseRefused } from '../src/sim/course.ts';
import {
  addCharge, authorityHere, backRoomHere, customs, customsChance, fencePrice, fineFor, informerChance, lawDay, smugglerPercent, standing, standingWord,
} from '../src/sim/law.ts';
import { GOOD_INDEX, lawAt, market, priceFactor, sellPrice } from '../src/sim/market.ts';
import { newGame, SCHEMA } from '../src/sim/newGame.ts';
import { arrive, portOf } from '../src/sim/port.ts';
import type { GameState } from '../src/sim/state.ts';
import { goAshore } from './helpers.ts';

/** A port under a government whose law bans (or licenses) a good its market trades. */
function lawPort(s: GameState, status: 'banned' | 'licensed'): { place: number; good: Good } | null {
  for (const p of s.sector.ports) {
    const owner = s.sector.places[p.place]!.owner;
    if (owner < 0 || p.authority !== 'government') continue;
    const m = market(s, p.place);
    const good = GOODS.find((g) => lawAt(s, p.place, g) === status && m && m.target[GOOD_INDEX[g]]! > 0);
    if (good) return { place: p.place, good };
  }
  return null;
}

/** A run ashore at a law port: the captain at the lock, the ship moved to the port (a test's shortcut). */
function ashoreAt(seed: string, status: 'banned' | 'licensed' = 'banned'): { s: GameState; place: number; good: Good } {
  const s = newGame(seed);
  goAshore(s);
  const at = lawPort(s, status);
  if (!at) throw new Error(`no ${status} port in ${seed}`);
  s.ship.docked = at.place;
  s.ship.dockedAt = s.time;
  const m = market(s, at.place)!;
  m.stock[GOOD_INDEX[at.good]] = Math.max(m.stock[GOOD_INDEX[at.good]]!, 30 * STOCK_PER_TON);
  return { s, ...at };
}

function gov(s: GameState) {
  return authorityHere(s)!;
}

describe('the back room', () => {
  it('is there only where a government bans a good, and is found from the market board\'s margin', () => {
    const { s, good } = ashoreAt('law-1');
    expect(backRoomHere(s)).toBe(true);
    expect(applyCommand(s, { c: 'fence', side: 'buy', good, tons: 1 })).toBe(false);
    expect(applyCommand(s, { c: 'backRoom' })).toBe(true);
    expect(s.law.rooms).toContain(s.ship.docked);
    expect(applyCommand(s, { c: 'backRoom' })).toBe(false);
    // A free port has no government to ban anything, so no back room.
    const free = s.sector.ports.find((p) => s.sector.places[p.place]!.owner < 0);
    if (free) {
      s.ship.docked = free.place;
      expect(backRoomHere(s)).toBe(false);
    }
  });

  it('deals banned goods at a smuggler\'s price, 2-4x their legal value, and moves the stock', () => {
    const { s, good } = ashoreAt('law-1');
    applyCommand(s, { c: 'backRoom' });
    const m = market(s, s.ship.docked!)!;
    const i = GOOD_INDEX[good];
    const legal = Math.floor((BASE_PRICE[good] * priceFactor(m.stock[i]!, m.target[i]!)) / 100);
    const pct = smugglerPercent(gov(s));
    expect(pct).toBeGreaterThanOrEqual(200);
    expect(pct).toBeLessThanOrEqual(400);
    const sell = fencePrice(s, m, i, 'sell');
    expect(sell).toBe(Math.floor((Math.floor((legal * pct) / 100) * (100 - SPREAD_PERCENT)) / 100));
    expect(sell).toBeGreaterThanOrEqual(legal * 1.8);
    expect(fencePrice(s, m, i, 'buy')).toBeGreaterThan(sell);
    // The market board won't touch it; legal goods aren't the fence's business.
    expect(sellPrice(s, m, i)).toBe(0);
    const legalGood = GOODS.findIndex((g) => lawAt(s, m.place, g) === 'legal' && m.target[GOOD_INDEX[g]]! > 0);
    expect(fencePrice(s, m, legalGood, 'buy')).toBe(0);
    s.money = 100000;
    const stock = m.stock[i]!;
    expect(applyCommand(s, { c: 'fence', side: 'buy', good, tons: 2 })).toBe(true);
    expect(m.stock[i]).toBe(stock - 2 * STOCK_PER_TON);
    expect(s.ship.cargo.find((l) => l.good === good)?.tons).toBe(2);
    expect(applyCommand(s, { c: 'fence', side: 'sell', good, tons: 2 })).toBe(true);
    expect(s.ship.cargo.find((l) => l.good === good)).toBeUndefined();
  });

  it('takes licensed goods without the duty: better than the market board pays', () => {
    const at = (() => {
      for (const seed of ['law-1', 'law-2', 'law-3', 'law-4', 'law-5']) {
        try {
          const r = ashoreAt(seed, 'licensed');
          if (backRoomHere(r.s)) return r;
        } catch {
          // no such port in this seed
        }
      }
      return null;
    })();
    if (!at) return;
    const { s, good } = at;
    applyCommand(s, { c: 'backRoom' });
    const m = market(s, s.ship.docked!)!;
    const i = GOOD_INDEX[good];
    expect(fencePrice(s, m, i, 'sell')).toBeGreaterThan(sellPrice(s, m, i));
  });

  it('may be an informer\'s: the chance is strictness less corruption, and a deal lays a charge by what it was', () => {
    const { s, good } = ashoreAt('law-2');
    applyCommand(s, { c: 'backRoom' });
    const g = gov(s);
    g.strictness.value = 5;
    g.corruption.value = 0;
    portOf(s, s.ship.docked!)!.farFromCapital = 0;
    expect(informerChance(s, g)).toBe(Math.min(LAW.informer.most, LAW.informer.base + 5 * LAW.informer.perPoint));
    g.strictness.value = 0;
    g.corruption.value = 5;
    expect(informerChance(s, g)).toBe(LAW.informer.least);
    g.strictness.value = 5;
    g.corruption.value = 0;
    s.money = 10000000;
    for (let n = 0; n < 300 && standing(s, g.polity) === 0; n++) {
      applyCommand(s, { c: 'fence', side: 'buy', good, tons: 1 });
      applyCommand(s, { c: 'fence', side: 'sell', good, tons: 1 });
    }
    const c = s.sheets[0]!.charges[0]!;
    expect(c).toMatchObject({ offence: 'banned', severity: 2, cleared: '' });
    expect(s.log.some((l) => l.key === 'log.informer')).toBe(true);
    expect(standingWord(standing(s, g.polity))).toBe('flagged');
  }, 20000);
});

describe('customs on arrival', () => {
  it('comes by strictness and standing, and for certain once she is wanted', () => {
    const { s } = ashoreAt('law-3');
    const g = gov(s);
    g.strictness.value = 2;
    expect(customsChance(s, g)).toBe(LAW.customs.base + 2 * LAW.customs.perStrict);
    addCharge(s, g.polity, 'banned', s.ship.docked!);
    expect(customsChance(s, g)).toBe(LAW.customs.base + 2 * LAW.customs.perStrict + 2 * LAW.customs.perPoint);
    addCharge(s, g.polity, 'banned', s.ship.docked!);
    expect(customsChance(s, g)).toBe(100);
  });

  it('finds banned goods in the hold: a charge, seizure, the fine, and she is held until it is paid', () => {
    const { s, good } = ashoreAt('law-3');
    const g = gov(s);
    s.ship.cargo.push({ good, tons: 3, job: -1, cost: 100 });
    customs(s, true);
    expect(s.ship.cargo.some((l) => l.good === good)).toBe(false);
    const n = s.law.notice!;
    expect(n.found).toEqual([{ good, tons: 3 }]);
    expect(n.sum).toBe(2);
    expect(n.fine).toBe(200 * 2 * 2);
    expect(n.days).toBe(0);
    expect(s.law.held).toBe(g.polity);
    // The paper is read before anything else.
    expect(applyCommand(s, { c: 'payFines' })).toBe(false);
    expect(applyCommand(s, { c: 'noted' })).toBe(true);
    const there = s.sector.ports.find((p) => p.place !== s.ship.docked)!.place;
    expect(courseRefused(s, there, 'cruise')).toBe('why.held');
    s.money = 100;
    expect(applyCommand(s, { c: 'payFines' })).toBe(false);
    s.money = 5000;
    expect(applyCommand(s, { c: 'payFines' })).toBe(true);
    expect(s.money).toBe(5000 - 800);
    expect(s.law.held).toBe(-1);
    expect(standing(s, g.polity)).toBe(0);
    expect(s.sheets[0]!.charges[0]!.cleared).toBe('paid');
    expect(courseRefused(s, there, 'cruise')).not.toBe('why.held');
  });

  it('a load is severity 3; a clean hold with a clean sheet is waved through', () => {
    const { s, good } = ashoreAt('law-3');
    customs(s, true);
    expect(s.law.notice).toBeNull();
    expect(s.log.at(-1)!.key).toBe('log.customsClean');
    s.ship.cargo.push({ good, tons: LAW.loadTons, job: -1, cost: 100 });
    customs(s, true);
    expect(s.law.notice!.sum).toBe(3);
    expect(s.law.notice!.fine).toBe(1800);
  });

  it('a shipper\'s banned cargo is seized too, and the haul fails on delivery', () => {
    const { s, good } = ashoreAt('law-3');
    const place = s.ship.docked!;
    // Only this haul aboard (the first contract set aside).
    s.contracts = [];
    s.ship.cargo = [];
    s.contracts.push({ id: 900, kind: 'haul', giver: '', from: 0, to: place, good, tons: 6, pay: 1000, penalty: 500, deadline: s.time + DAY, expires: 0, who: '' });
    s.ship.cargo.push({ good, tons: 6, job: 900, cost: 0 });
    s.ship.docked = null;
    // Arrival runs customs first; force it by making her wanted there.
    addCharge(s, s.sector.places[place]!.owner, 'bannedLoad', place);
    addCharge(s, s.sector.places[place]!.owner, 'banned', place);
    const money = s.money;
    arrive(s, place);
    expect(s.law.notice).not.toBeNull();
    expect(s.ship.cargo.length).toBe(0);
    expect(s.tally.failed).toBe(1);
    expect(money - s.money).toBe(500);
  });

  it('wanted, she is arrested on contact with nothing in the hold', () => {
    const { s } = ashoreAt('law-3');
    const g = gov(s);
    addCharge(s, g.polity, 'bannedLoad', s.ship.docked!);
    addCharge(s, g.polity, 'duty', s.ship.docked!);
    customs(s);
    expect(s.law.notice).toMatchObject({ found: [], sum: 4, fine: 200 * 9 + 200 });
  });
});

describe('the penalties (SPEC 13.6)', () => {
  it('6-11: the fine and 10 days in a cell a point, the calendar and payday running', () => {
    const { s, good } = ashoreAt('law-4');
    const g = gov(s);
    addCharge(s, g.polity, 'bannedLoad', s.ship.docked!);
    s.ship.cargo.push({ good, tons: 8, job: -1, cost: 100 });
    customs(s, true);
    const n = s.law.notice!;
    expect(n.sum).toBe(6);
    expect(n.days).toBe(60);
    expect(n.fine).toBe(2 * 1800);
    const t0 = s.time;
    const billed = s.debt.billed;
    expect(applyCommand(s, { c: 'noted' })).toBe(true);
    expect(s.time - t0).toBe(60 * DAY);
    expect(s.debt.billed).toBeGreaterThan(billed);
    expect(s.log.some((l) => l.key === 'log.released')).toBe(true);
    // Still held until the fine is paid.
    expect(s.law.held).toBe(g.polity);
    expect(Math.floor(s.time / (DAY * DAYS_PER_MONTH))).toBeGreaterThanOrEqual(2);
  });

  it('12 or more: a long sentence, and the run ends', () => {
    const { s, good } = ashoreAt('law-4');
    const g = gov(s);
    for (let k = 0; k < 3; k++) addCharge(s, g.polity, 'bannedLoad', s.ship.docked!);
    s.ship.cargo.push({ good, tons: 8, job: -1, cost: 100 });
    customs(s, true);
    expect(s.ending).toMatchObject({ kind: 'sentenced', flyOn: false });
    expect(applyCommand(s, { c: 'wait', hours: 2 })).toBe(false);
    expect(applyCommand(s, { c: 'flyOn' })).toBe(false);
  });

  it('charges of severity 1-2 lapse after 180 days below wanted; a load doesn\'t', () => {
    const { s } = ashoreAt('law-5');
    const g = gov(s);
    addCharge(s, g.polity, 'banned', s.ship.docked!);
    addCharge(s, g.polity, 'duty', s.ship.docked!);
    s.time += 179 * DAY;
    lawDay(s);
    expect(standing(s, g.polity)).toBe(3);
    s.time += DAY;
    lawDay(s);
    expect(standing(s, g.polity)).toBe(0);
    expect(s.sheets[0]!.charges.map((c) => c.cleared)).toEqual(['lapsed', 'lapsed']);
    // Wanted: nothing lapses.
    addCharge(s, g.polity, 'bannedLoad', s.ship.docked!);
    addCharge(s, g.polity, 'banned', s.ship.docked!);
    s.time += 200 * DAY;
    lawDay(s);
    expect(standing(s, g.polity)).toBe(5);
    expect(fineFor(s, g.polity)).toBe(1800 + 800);
  });

  it('the save schema is 9', () => {
    expect(SCHEMA).toBe(9);
    expect(newGame('law-1').law).toEqual({ held: -1, notice: null, rooms: [] });
  });
});
