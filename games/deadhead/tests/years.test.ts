// Boom and bust (SPEC 6.9.9): the history's yearly rules go on in play, and the present keeps up with them.

import { describe, expect, it } from 'vitest';
import { RUSH, YEARLY } from '../src/content/living.ts';
import { GOODS } from '../src/content/goods.ts';
import { DAY, DAYS_PER_MONTH } from '../src/content/tuning.ts';
import { fleetOfNote } from '../src/sim/fleet.ts';
import { hashValue } from '../src/sim/hash.ts';
import { market, marketDay } from '../src/sim/market.ts';
import { newGame } from '../src/sim/newGame.ts';
import { routeBetween } from '../src/sim/course.ts';
import { turnCalendar } from '../src/sim/step.ts';
import { yearStep } from '../src/sim/years.ts';
import type { GameState } from '../src/sim/state.ts';
import { PINS } from '../src/tools/pins.ts';

const made: Record<string, string> = {};
const game = (seed: string): GameState => {
  made[seed] ??= JSON.stringify(newGame(seed));
  return JSON.parse(made[seed]!) as GameState;
};

/** The calendar alone, the captain lying where she is. */
function years(s: GameState, n: number): void {
  for (let d = 1; d <= n * 360; d++) {
    const was = s.time;
    s.time += DAY;
    turnCalendar(s, was);
  }
}

const month = (s: GameState, m: number) => {
  s.time = (m - 1) * DAYS_PER_MONTH * DAY;
};

describe('the yearly rules in play (SPEC 6.9.9)', () => {
  it('each set has its own month, and the others have none', () => {
    expect(Object.keys(YEARLY).map(Number)).toEqual([2, 4, 6, 8, 10, 12]);
    const s = game('bot-1');
    month(s, 3);
    const before = hashValue(s.sector);
    yearStep(s);
    expect(hashValue(s.sector)).toBe(before);
    month(s, 2);
    yearStep(s);
    expect(hashValue(s.sector)).not.toBe(before);
  });

  it('is the same every time', { timeout: 120_000 }, () => {
    const a = game(PINS.scene);
    const b = game(PINS.scene);
    years(a, 3);
    years(b, 3);
    expect(hashValue(a.sector.chronicle)).toBe(hashValue(b.sector.chronicle));
    expect(hashValue(a.markets)).toBe(hashValue(b.markets));
    expect(hashValue(a.fleet)).toBe(hashValue(b.fleet));
  });

  it('a place emptied in play is a ghost: on the chart, with nothing to offer', () => {
    const s = game('bot-1');
    const sec = s.sector;
    const here = s.ship.docked!;
    const p = sec.places.find((x) => x.abandoned < 0 && x.id !== here && x.role !== 'haven' && x.role !== 'hub' && market(s, x.id) && sec.places.some((y) => y.id !== x.id && y.system === x.system && y.abandoned < 0))!;
    p.pop = 40;
    month(s, 2);
    yearStep(s);
    expect(p.abandoned).toBeGreaterThanOrEqual(0);
    const port = sec.ports.find((x) => x.place === p.id)!;
    expect([port.authority, port.yard, port.lender, port.size]).toEqual(['none', false, -1, 1]);
    expect(market(s, p.id)!.target.every((t) => t === 0)).toBe(true);
    // The hours to it stand: she can still sail there, and away.
    expect(routeBetween(sec, here, p.id)).not.toBeNull();
    expect(s.news.some((n) => sec.chronicle[n.entry]!.kind === 'abandoned')).toBe(true);
  });
});

describe('a rush (SPEC 6.9.9)', () => {
  it('uses up a place\'s provisions faster while it lasts', () => {
    const quiet = game('bot-1');
    const rush = game('bot-1');
    const place = quiet.markets.find((m) => m.target[GOODS.indexOf('rations')]! > 0)!.place;
    rush.rushes.push({ place, until: rush.time + RUSH.days * DAY, entry: 0 });
    for (const s of [quiet, rush]) {
      s.time += DAY;
      marketDay(s);
    }
    const i = GOODS.indexOf('rations');
    expect(market(rush, place)!.stock[i]).toBeLessThan(market(quiet, place)!.stock[i]!);
    // And no longer when it is over.
    const after = game('bot-1');
    after.rushes.push({ place, until: after.time, entry: 0 });
    after.time += DAY;
    marketDay(after);
    expect(market(after, place)!.stock[i]).toBe(market(quiet, place)!.stock[i]);
  });

  it('a freighter the chronicle builds joins the fleet where she lies', () => {
    const s = game('bot-1');
    const sec = s.sector;
    const like = sec.ships.find((sh) => sh.lost < 0 && sh.cls === 'dray' && s.fleet.some((h) => h.note === sh.id))!;
    const id = sec.ships.length;
    sec.ships.push({ ...JSON.parse(JSON.stringify(like)), id });
    const n = s.fleet.length;
    fleetOfNote(s);
    expect(s.fleet.length).toBe(n + 1);
    expect(s.fleet[s.fleet.length - 1]!.note).toBe(id);
    fleetOfNote(s);
    expect(s.fleet.length).toBe(n + 1);
  });
});
