// History in play (SPEC 5.5, 5.8): the monthly step keeps the chronicle's rules, is deterministic, writes
// news that travels, and its strikes stop works.

import { describe, expect, it } from 'vitest';
import { DAY, DAYS_PER_MONTH } from '../src/content/tuning.ts';
import { hashValue } from '../src/sim/hash.ts';
import { newGame } from '../src/sim/newGame.ts';
import { newsHere } from '../src/sim/port.ts';
import { monthStep } from '../src/sim/sector/month.ts';
import { checkSector } from './sectorChecks.ts';

function months(seed: string, n: number) {
  const s = newGame(seed);
  for (let m = 1; m <= n; m++) {
    s.time = m * DAY * DAYS_PER_MONTH;
    monthStep(s);
  }
  return s;
}

describe('the monthly step', () => {
  it('keeps the chronicle\'s rules for two years of months, and is the same every time', () => {
    const s = months('month', 24);
    expect(checkSector(s.sector)).toEqual([]);
    expect(s.sector.chronicle.length).toBeGreaterThan(newGame('month').sector.chronicle.length);
    expect(hashValue(months('month', 24))).toBe(hashValue(s));
    expect(s.sector.year).toBe(s.year + 2);
  }, 20000);

  it('dates its entries in the run\'s month, and their news reaches far ports later', () => {
    const s = months('news', 12);
    expect(s.news.length).toBeGreaterThan(0);
    for (const n of s.news) expect(s.sector.chronicle[n.entry]!.year).toBeGreaterThanOrEqual(s.year);
    const n = s.news[s.news.length - 1]!;
    const here = s.markets.find((m) => s.sector.places[m.place]!.system === n.system);
    if (here) expect(newsHere(s, here.place)).toContain(n.entry);
    s.time = n.t;
    const far = s.markets.find((m) => s.sector.places[m.place]!.system !== n.system && n.system >= 0);
    if (far) expect(newsHere(s, far.place)).not.toContain(n.entry);
  }, 20000);
});
