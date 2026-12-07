// The sector (SPEC 5, 5.2): geography, names, the chronicle's rules, and property tests over many seeds
// with short histories (SPEC 5.2.9). One full-length sector is checked against SPEC 5.7 with a timeout.

import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { denied } from '../src/content/deny.ts';
import { hashValue } from '../src/sim/hash.ts';
import { isqrt, segmentsCross } from '../src/sim/math.ts';
import { DEFAULT_FORM, beginGeneration, generateSector, stepGeneration } from '../src/sim/sector/generate.ts';
import { SHIP_PRICE, START_HULL } from '../src/content/sector.ts';
import { OWN_CLASSES } from '../src/content/ships/classes.ts';
import { bookPrice, surveyPrice, validate } from '../src/sim/sector/present.ts';
import { describe as describePort, findByName, keyEntries, life, tell, why } from '../src/sim/sector/tell.ts';
import type { Sector, SectorForm } from '../src/sim/sector/types.ts';
import { record, type World } from '../src/sim/sector/world.ts';
import { checkSector } from './sectorChecks.ts';

const SHORT: SectorForm = { ...DEFAULT_FORM, years: 40 };
/** A short history, made once: the history may not reach a start, which property tests don't need. */
function short(seed: string, form: SectorForm = SHORT): Sector {
  const g = beginGeneration(seed, form, { relaxed: true, attempts: 1 });
  while (!stepGeneration(g, 50));
  return g.w.s;
}

describe('integer maths', () => {
  it('isqrt is the floor of the square root', () => {
    fc.assert(fc.property(fc.integer({ min: 0, max: 2_000_000_000 }), (n) => {
      const r = isqrt(n);
      return r * r <= n && (r + 1) * (r + 1) > n;
    }));
  });
  it('segments cross only when they do', () => {
    expect(segmentsCross(0, 0, 10, 10, 0, 10, 10, 0)).toBe(true);
    expect(segmentsCross(0, 0, 10, 0, 0, 5, 10, 5)).toBe(false);
    expect(segmentsCross(0, 0, 10, 10, 10, 10, 20, 0)).toBe(false);
  });
});

describe('geography (SPEC 5.1)', () => {
  const seeds = ['geo-1', 'geo-2', 'geo-3', 'geo-4', 'geo-5', 'geo-6'];
  for (const size of ['small', 'standard', 'large'] as const) {
    it(`${size}: systems, connected lanes of 1-3 a system, 8-20 days, 3-7 bodies`, () => {
      const range = { small: [4, 5], standard: [5, 8], large: [8, 10] }[size];
      for (const seed of seeds) {
        const s = short(seed, { ...SHORT, size, years: 5 });
        expect(s.systems.length).toBeGreaterThanOrEqual(range[0]!);
        expect(s.systems.length).toBeLessThanOrEqual(range[1]!);
        for (const y of s.systems) {
          const n = s.lanes.filter((l) => l.a === y.id || l.b === y.id).length;
          expect(n, `${seed} ${y.id} lanes`).toBeGreaterThanOrEqual(1);
          expect(n, `${seed} ${y.id} lanes`).toBeLessThanOrEqual(3);
          expect(y.bodies.length).toBeGreaterThanOrEqual(3);
          expect(y.bodies.length).toBeLessThanOrEqual(7);
        }
        // 8 to 20 days by length, then the sky's slow going and bend on top (SPEC 5.10.5).
        for (const l of s.lanes) {
          const base = l.days - (l.slow ?? 0) - (l.bend ?? 0);
          expect(base).toBeGreaterThanOrEqual(8);
          expect(base).toBeLessThanOrEqual(20);
        }
        expect(validate(s, true).filter((p) => p.startsWith('lanes'))).toEqual([]);
      }
    }, 10000);
  }
  it('has fair ground for the landing, and every body has a kind and its air', () => {
    for (const seed of seeds) {
      const s = short(seed, { ...SHORT, years: 5 });
      expect(s.bodies.some((b) => b.kind === 'world' && b.quality === 'fair')).toBe(true);
      for (const b of s.bodies) {
        if (b.kind === 'belt') expect(b.atmosphere).toBe(false);
        if (b.gas > 0) expect(b.atmosphere).toBe(true);
      }
    }
  }, 10000);
});

describe('the chronicle (SPEC 5.2.4)', () => {
  it('refuses an entry without a cause, and one that cites the future', () => {
    const s = short('rec', { ...SHORT, years: 2 });
    const w = { s, year: 3, h: { s: [1, 2, 3, 4], n: 0 }, n: { s: [1, 2, 3, 4], n: 0 }, geo: { s: [1, 2, 3, 4], n: 0 }, used: {} } as World;
    expect(() => record(w, 'boom', {}, [], 1)).toThrow(/no cause/);
    expect(() => record(w, 'boom', {}, [-1], 1)).toThrow(/no cause/);
    expect(() => record(w, 'boom', {}, [s.chronicle.length], 1)).toThrow(/not earlier/);
    expect(record(w, 'boom', {}, [0], 1)).toBe(s.chronicle.length - 1);
  });

  it('is the same from the same seed and form, and different from another', () => {
    expect(hashValue(short('same'))).toBe(hashValue(short('same')));
    expect(hashValue(short('same'))).not.toBe(hashValue(short('other')));
    expect(hashValue(short('same'))).not.toBe(hashValue(short('same', { ...SHORT, temper: 'warTorn' })));
  }, 10000);


  it('generated names stay clear of the deny list (SPEC 3.3)', () => {
    for (const seed of ['n1', 'n2', 'n3', 'n4', 'n5', 'n6', 'n7', 'n8']) {
      const s = short(seed, { ...SHORT, years: 60 });
      const names = [
        ...s.people.map((p) => `${p.given} ${p.family}`), ...s.places.flatMap((p) => p.names.map((n) => n.name)),
        ...s.polities.flatMap((p) => p.names.map((n) => n.name)), ...s.orgs.flatMap((o) => o.names.map((n) => n.name)),
        ...s.ships.flatMap((x) => x.names.map((n) => n.name)), ...s.systems.map((y) => y.name), ...s.cultures.map((c) => c.name),
      ];
      for (const n of names) expect(denied(n), n).toBe(false);
      for (const p of s.polities) expect(denied(p.names[0]!.name, true), p.names[0]!.name).toBe(false);
    }
  });
});

describe('a full-length sector (SPEC 5.2.7, 5.7)', () => {
  let s: Sector;
  it('generates from a seed with its full history and passes SPEC 5.7', () => {
    s = generateSector('full-length', DEFAULT_FORM);
    expect(validate(s, false)).toEqual([]);
    expect(checkSector(s)).toEqual([]);
    expect(s.year).toBeGreaterThanOrEqual(200);
    expect(s.start).not.toBeNull();
  }, 20000);

  it('tells why: chains of causes back to the landing, and lives', () => {
    const st = s.start!;
    const ship = s.ships[st.ship]!;
    const chain = why(s, st.howEntry);
    expect(chain[0]!.entry).toBe(st.howEntry);
    expect(chain.some((l) => l.entry === 0)).toBe(true);
    expect(life(s, `#s${ship.id}`).length).toBeGreaterThanOrEqual(2);
    expect(findByName(s, ship.names[ship.names.length - 1]!.name)).toContain(`#s${ship.id}`);
    expect(keyEntries(s, `#s${ship.id}`)).toContain(st.howEntry);
    for (const e of s.chronicle) expect(tell(s, e)).not.toMatch(/[{}]/);
  });

  it('describes every port, and every port has an approach from its body', () => {
    for (const port of s.ports) {
      const p = s.places[port.place]!;
      const text = describePort(s, port);
      expect(text.length).toBeGreaterThan(40);
      expect(text).not.toMatch(/[{}[\]]/);
      if (p.kind === 'station') expect(port.approach).toBe('dock');
      else expect(port.approach).toBe(s.bodies[p.body]!.atmosphere ? 'entry' : 'powered');
    }
  });

  it('starts at a lender\'s port of size 3 or more, in a Dray the lender holds, with another port in her system', () => {
    const st = s.start!;
    const port = s.ports.find((p) => p.place === st.port)!;
    expect(port.size).toBeGreaterThanOrEqual(3);
    const ship = s.ships[st.ship]!;
    expect(ship.cls).toBe('dray');
    expect(ship.owner).toBe(`#o${st.lender}`);
    expect(s.orgs[st.lender]!.kind).toBe('lender');
    expect(s.ports.some((p) => p.place !== st.port && s.places[p.place]!.system === s.places[st.port]!.system)).toBe(true);
    for (const part of st.parts) {
      expect(part.condition).toBeLessThanOrEqual(part.ceiling);
      expect(part.causes.length).toBeGreaterThan(0);
    }
  });
});

// The hull a lender offers (SPEC 8.11; the user, 2026-12-05): one of the usual years where it has one, at the
// price on its books; any other priced up or down by her survey.
describe('the hull the lender offers', () => {
  const parts = (condition: number) => Array.from({ length: 17 }, () => ({ condition }));
  const bookFloor = (book: number) => Math.ceil((book * START_HULL.least) / 100 / START_HULL.round) * START_HULL.round;
  const bookCeiling = (book: number) => Math.floor((book * START_HULL.most) / 100 / START_HULL.round) * START_HULL.round;

  it('prices a hull outside the usual years by her survey, in whole steps, within its bounds', () => {
    const { usual, pointPercent, round, least, most } = START_HULL;
    const perPoint = (SHIP_PRICE * pointPercent) / 100;
    expect(surveyPrice(parts(usual), 'dray')).toBe(SHIP_PRICE);
    expect(surveyPrice(parts(usual + 10), 'dray')).toBe(SHIP_PRICE + 10 * perPoint);
    expect(surveyPrice(parts(usual - 15), 'dray')).toBe(SHIP_PRICE - 15 * perPoint);
    expect(surveyPrice(parts(usual + 3), 'dray') % round).toBe(0);
    expect(surveyPrice(parts(0), 'dray')).toBe((SHIP_PRICE * least) / 100);
    expect(surveyPrice([...parts(100), ...parts(100)], 'dray')).toBeLessThanOrEqual((SHIP_PRICE * most) / 100);
  });

  // Q77: the survey moves a hull's own class's book, a percent of it a point.
  it('moves each class\'s book by a percent of it a point, to the nearest step, within the book\'s bounds', () => {
    const { usual, round } = START_HULL;
    for (const cls of OWN_CLASSES) {
      const book = bookPrice(cls);
      expect(surveyPrice(parts(usual), cls), cls).toBe(book);
      for (let d = -30; d <= 30; d++) {
        const p = surveyPrice(parts(usual + d), cls);
        expect(p % round, `${cls} ${d}`).toBe(0);
        // Within half a step of the book moved a percent a point, unless at a bound.
        const exact = (book * (100 + d)) / 100;
        if (p > bookFloor(book) && p < bookCeiling(book)) expect(Math.abs(p - exact), `${cls} ${d}`).toBeLessThanOrEqual(round / 2);
        expect(p, `${cls} ${d}`).toBeGreaterThanOrEqual(bookFloor(book));
        expect(p, `${cls} ${d}`).toBeLessThanOrEqual(bookCeiling(book));
      }
      // The floor and the ceiling: the steps nearest 60% and 130% of the book that lie within them.
      expect(surveyPrice(parts(0), cls), cls).toBe(bookFloor(book));
      expect(surveyPrice(parts(usual + 100), cls), cls).toBe(bookCeiling(book));
    }
    // A Whippet's book is 58,500: a point is 585 marks, so ten points up is 64,350, stepped to 64,500.
    expect(surveyPrice(parts(usual + 10), 'whippet')).toBe(64500);
    expect(surveyPrice(parts(usual - 1), 'whippet')).toBe(58000);
    // Her floor is 60% of 58,500 (35,100), stepped up to 35,500; her ceiling 130% (76,050), stepped down to 76,000.
    expect(surveyPrice(parts(0), 'whippet')).toBe(35500);
    expect(surveyPrice(parts(usual + 100), 'whippet')).toBe(76000);
    // A hull of perfect parts, 28 points up, is 74,880, stepped to 75,000.
    expect(surveyPrice(parts(100), 'whippet')).toBe(75000);
    // A Bullock's is 175,000: 1,750 a point; three up is 180,250, which is halfway and steps up.
    expect(surveyPrice(parts(usual + 3), 'bullock')).toBe(180500);
  });

  it('is of the usual years at the usual price, or priced by her survey', () => {
    let usualYears = 0;
    for (let i = 1; i <= 12; i++) {
      const s = generateSector(`hull-${i}`, { size: 'standard', settled: 'standard', years: 200, temper: 'mixed', start: 'asLeft' });
      const st = s.start!;
      const age = s.year - s.ships[st.ship]!.built;
      const inYears = age >= START_HULL.youngest && age <= START_HULL.oldest;
      if (inYears) {
        usualYears++;
        expect(st.price).toBe(SHIP_PRICE);
      } else {
        expect(st.price).toBe(surveyPrice(st.parts, 'dray'));
        // Younger than the usual she surveys better and costs more; older, worse and less.
        if (age < START_HULL.youngest) expect(st.price).toBeGreaterThan(SHIP_PRICE);
        else expect(st.price).toBeLessThan(SHIP_PRICE);
        // And the lender had no hull of the usual years to offer instead.
        const others = s.ships.filter((x) => x.lost < 0 && x.cls === 'dray' && x.owner === s.ships[st.ship]!.owner && x.at === s.ships[st.ship]!.at);
        expect(others.every((x) => s.year - x.built < START_HULL.youngest || s.year - x.built > START_HULL.oldest)).toBe(true);
      }
    }
    expect(usualYears).toBeGreaterThan(0);
  }, 60000);
});
