// Raiders and cutters (SPEC 6.9.7): a band's raiders strike hulls that are there, and the sector feels it.

import { afterEach, describe, expect, it } from 'vitest';
import { STOCK_PER_TON } from '../src/content/economy.ts';
import { RAIDS } from '../src/content/fleet.ts';
import { DAY } from '../src/content/tuning.ts';
import { bestLoad, fleetDay, fleetMonth, harbourBoard, hullWhere, raided, raidsOnWay, water } from '../src/sim/fleet.ts';
import { routeBetween } from '../src/sim/course.ts';
import { hashValue } from '../src/sim/hash.ts';
import { market, marketDay } from '../src/sim/market.ts';
import { newGame } from '../src/sim/newGame.ts';
import { bands, dangerMoney, raidDay } from '../src/sim/raids.ts';
import type { GameState, Raid } from '../src/sim/state.ts';
import { PINS } from '../src/tools/pins.ts';

/** A sector with bands in it and a government's port in their waters; made once, copied for each test. */
const SEED = PINS.bands;
let made: string | null = null;
const game = (): GameState => {
  made ??= JSON.stringify(newGame(SEED));
  return JSON.parse(made) as GameState;
};

const WAS = { ...RAIDS, outruns: { ...RAIDS.outruns } };
afterEach(() => {
  Object.assign(RAIDS, WAS, { outruns: { ...WAS.outruns } });
});

/** Raids every day, and they go one way. */
function sure(how: 'robbed' | 'taken' | 'cutter'): void {
  RAIDS.perHull = 100;
  RAIDS.outruns = { whippet: 0, dray: 0, bullock: 0, sumpter: 0, hackney: 0, tun: 0, mule: 0 };
  RAIDS.cutterPerStrict = how === 'cutter' ? 1000 : 0;
  RAIDS.takenOneIn = how === 'taken' ? 1 : 1_000_000;
}

function days(s: GameState, n: number, raids = true): void {
  for (let d = 1; d <= n; d++) {
    s.time += DAY;
    marketDay(s);
    fleetDay(s);
    if (raids) raidDay(s);
    if (Math.floor(s.time / DAY) % 30 === 0) fleetMonth(s);
  }
}

const tons = (s: GameState) => s.fleet.reduce((n, h) => n + h.lots.reduce((t, l) => t + l.tons, 0), 0);
const stock = (s: GameState, place: number) => (market(s, place)?.stock ?? []).reduce((n, x) => n + x, 0);

describe('raiders (SPEC 6.9.7)', () => {
  it('a band strikes laden hulls in its own waters, the same every time', { timeout: 30_000 }, () => {
    const a = game();
    const b = game();
    expect(bands(a).length).toBeGreaterThan(0);
    days(a, 90);
    days(b, 90);
    expect(a.raids.length).toBeGreaterThan(3);
    expect(hashValue(a.raids)).toBe(hashValue(b.raids));
    expect(hashValue(a.fleet)).toBe(hashValue(b.fleet));
    const havens = bands(a).map((o) => ({ id: o.id, system: a.sector.places[o.base]!.system }));
    for (const r of a.raids) {
      const haven = havens.find((h) => h.id === r.band)!.system;
      if (r.lane < 0) expect(r.system).toBe(haven);
      else expect([a.sector.lanes[r.lane]!.a, a.sector.lanes[r.lane]!.b]).toContain(haven);
    }
  });

  it('a hull robbed loses her dearest tons, and they land at the haven', { timeout: 30_000 }, () => {
    const s = game();
    sure('robbed');
    // Until a band finds prey: then look at that one day.
    for (let d = 0; d < 60 && !s.raids.length; d++) {
      s.time += DAY;
      marketDay(s);
      fleetDay(s);
      const before = { tons: tons(s), wealth: bands(s).map((o) => o.wealth), havens: bands(s).map((o) => stock(s, o.base)), fleet: s.fleet.length };
      raidDay(s);
      if (!s.raids.length) continue;
      const lost = s.raids.reduce((n, r) => n + r.tons, 0);
      expect(s.raids.every((r) => r.what === 'robbed' && r.tons > 0 && r.tons <= RAIDS.takes)).toBe(true);
      expect(tons(s)).toBe(before.tons - lost);
      expect(s.fleet.length).toBe(before.fleet);
      const landed = bands(s).reduce((n, o, i) => n + stock(s, o.base) - before.havens[i]!, 0);
      const withMarket = s.raids.filter((r) => market(s, s.sector.orgs[r.band]!.base)).reduce((n, r) => n + r.tons, 0);
      expect(landed).toBe(withMarket * STOCK_PER_TON);
      expect(bands(s).some((o, i) => o.wealth > before.wealth[i]!)).toBe(true);
    }
    expect(s.raids.length).toBeGreaterThan(0);
    // She says so when she is in.
    const r = s.raids[0]!;
    const h = s.fleet.find((x) => x.id === r.hull)!;
    RAIDS.perHull = 0;
    while (h.to >= 0) days(s, 1);
    const inn = [...s.shipping].reverse().find((m) => m.hull === h.id && m.kind === 'in')!;
    expect(inn.robbed).toBeGreaterThanOrEqual(r.tons);
  });

  it('a hull taken is gone, in the chronicle and the news, and overdue where she was bound', { timeout: 30_000 }, () => {
    const s = game();
    sure('taken');
    const entries = s.sector.chronicle.length;
    const news = s.news.length;
    for (let d = 0; d < 60 && !s.raids.length; d++) days(s, 1);
    const r = s.raids[0]!;
    expect(r.what).toBe('taken');
    expect(s.fleet.some((h) => h.id === r.hull)).toBe(false);
    const e = s.sector.chronicle.slice(entries).find((x) => x.kind === 'raid.hull' || x.kind === 'raid.ship')!;
    expect(e.refs).toContain(`#o${r.band}`);
    expect(s.news.length).toBeGreaterThan(news);
    RAIDS.perHull = 0;
    // The port doesn't know: she is expected until her day, then overdue, then posted missing.
    if (r.due > s.time) expect(harbourBoard(s, r.to).due.some((x) => x.name === r.name)).toBe(true);
    s.time = r.due + 2 * DAY;
    const late = harbourBoard(s, r.to).overdue.find((x) => x.name === r.name)!;
    expect(late.days).toBe(2);
    expect(late.missing).toBe(false);
    s.time = r.due + RAIDS.missingAfter * DAY;
    expect(harbourBoard(s, r.to).overdue.find((x) => x.name === r.name)!.missing).toBe(true);
  });

  it('a cutter on the beat drives them off where a government holds a port', { timeout: 30_000 }, () => {
    const s = game();
    sure('cutter');
    const before = bands(s).map((o) => o.wealth);
    days(s, 40);
    expect(s.raids.length).toBeGreaterThan(0);
    const driven = s.raids.filter((r) => r.what === 'drivenOff');
    expect(driven.length).toBeGreaterThan(0);
    for (const r of driven) expect(r.polity).toBeGreaterThanOrEqual(0);
    // Where nobody governs, nobody comes.
    for (const r of s.raids) expect(['drivenOff', 'robbed']).toContain(r.what);
    const o = bands(s).find((x) => x.id === driven[0]!.band)!;
    const robbed = s.raids.filter((r) => r.band === o.id && r.what === 'robbed').length;
    if (!robbed) expect(o.wealth).toBeLessThan(before[bands(s).indexOf(o)]!);
  });

  it('only hulls under way with cargo are prey', { timeout: 30_000 }, () => {
    const s = game();
    sure('robbed');
    for (let d = 0; d < 30; d++) {
      s.time += DAY;
      marketDay(s);
      fleetDay(s);
      const laden = s.fleet.filter((h) => h.lots.length && hullWhere(s, h)).map((h) => h.id);
      const n = s.raids.length;
      raidDay(s);
      for (const r of s.raids.slice(n)) expect(laden).toContain(r.hull);
    }
  });
});

describe('what raids do (SPEC 6.9.7)', () => {
  const raid = (s: GameState, lane: number, system: number, what: Raid['what'] = 'robbed'): Raid => ({
    t: s.time, band: bands(s)[0]!.id, hull: -1, name: 'Test', master: 'Nobody', cls: 'dray', lane, system, what, polity: -1, tons: 5, good: 'ore', from: 0, to: 1, due: s.time,
  });

  it('counts robberies of late by water, and forgets old ones', () => {
    const s = game();
    const lane = s.sector.lanes.find((l) => l.charted >= 0)!;
    s.raids.push(raid(s, lane.id, lane.a), raid(s, lane.id, lane.a), raid(s, lane.id, lane.a, 'outran'), raid(s, -1, lane.a, 'taken'));
    expect(raided(s)[water(lane.id, lane.a)]).toBe(2);
    expect(raided(s)[water(-1, lane.a)]).toBe(1);
    s.time += (RAIDS.shunDays + 1) * DAY;
    expect(raided(s)).toEqual({});
  });

  it('masters who are not runners shun a raided lane; runners go', { timeout: 30_000 }, () => {
    const s = game();
    // A pair of ports with a load between them over a lane.
    let found: { from: number; to: number; lane: number } | null = null;
    for (const a of s.markets) {
      for (const b of s.markets) {
        if (found || a.place === b.place) continue;
        const lane = routeBetween(s.sector, a.place, b.place)?.legs.find((l) => l.kind === 'lane');
        if (lane && bestLoad(s, 'dray', a.place, b.place, false)) found = { from: a.place, to: b.place, lane: lane.lane };
      }
    }
    expect(found).not.toBeNull();
    const { from, to, lane } = found!;
    const sys = s.sector.lanes[lane]!.a;
    for (let i = 1; i < RAIDS.shunAt; i++) s.raids.push(raid(s, lane, sys));
    expect(bestLoad(s, 'dray', from, to, false)).not.toBeNull();
    s.raids.push(raid(s, lane, sys));
    expect(raidsOnWay(s, from, to)).toBe(RAIDS.shunAt);
    expect(bestLoad(s, 'dray', from, to, false)).toBeNull();
    expect(bestLoad(s, 'dray', from, to, true)).not.toBeNull();
    // And when the raids are old news they go again.
    s.time += (RAIDS.shunDays + 1) * DAY;
    expect(bestLoad(s, 'dray', from, to, false)).not.toBeNull();
  });

  it('danger money is by the raids on the way, up to a most', () => {
    expect(dangerMoney(0)).toBe(0);
    expect(dangerMoney(2)).toBe(2 * RAIDS.danger);
    expect(dangerMoney(99)).toBe(RAIDS.dangerMost);
  });
});
