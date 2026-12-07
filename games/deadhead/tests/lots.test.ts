// The lots and the board (SPEC 8.10, 8.11): the hulls lying on lenders' lots here and within reach, priced as the
// form prices them; a hull's survey, read from her record; and what the captain's own hull is worth.

import { describe, expect, it } from 'vitest';
import { SHIP_TRADE } from '../src/content/shipTrade.ts';
import { CLASSES, OWN_CLASSES } from '../src/content/ships/classes.ts';
import { CONDITION_POINT, DAY } from '../src/content/tuning.ts';
import { routeBetween } from '../src/sim/course.ts';
import { daysOf } from '../src/sim/jobs.ts';
import { boardHere, lotsInReach, surveyOf, worthOf } from '../src/sim/lots.ts';
import { newGame, sectorFor } from '../src/sim/newGame.ts';
import { ownPlan } from '../src/sim/plans.ts';
import { drawRefit } from '../src/sim/refit.ts';
import { bookPrice, partsOf, startFor, surveyPrice, usualYears } from '../src/sim/sector/present.ts';
import type { ShipOfNote } from '../src/sim/sector/types.ts';
import { hops, type World } from '../src/sim/sector/world.ts';
import { presetSetup } from '../src/sim/setup.ts';
import type { GameState, RefitChange } from '../src/sim/state.ts';
import { PINS } from '../src/tools/pins.ts';

function inA(pin: string, cls: (typeof OWN_CLASSES)[number] = 'dray'): GameState {
  const setup = presetSetup(pin);
  setup.applicant.shipClass = cls;
  return newGame(setup);
}

function dockAt(s: GameState, place: number): GameState {
  s.ship.docked = place;
  s.ship.dockedAt = s.time;
  return s;
}

/** On a lender's lot, read independently: a living lender's hull of a class she may own, at its own port, not hers. */
function onLot(s: GameState, sh: ShipOfNote): boolean {
  const sec = s.sector;
  if (sh.id === s.ship.note || sh.lost >= 0 || !sh.owner.startsWith('#o') || !(OWN_CLASSES as readonly string[]).includes(sh.cls)) return false;
  const o = sec.orgs[Number(sh.owner.slice(2))]!;
  return o.kind === 'lender' && o.ended < 0 && sh.at === o.base && sec.places[sh.at]!.abandoned < 0;
}

describe('the board: hulls lying on lots here and within reach (SPEC 8.10)', () => {
  it('lists every lot hull here and within two lanes, none beyond, never her own, here first then by days', { timeout: 60_000 }, () => {
    const s = inA(PINS.everyClass);
    const sec = s.sector;
    const w: World = { s: sec, geo: s.rng.politics, h: s.rng.politics, n: s.rng.names, year: sec.year, used: {} };
    let here = 0;
    let away = 0;
    for (const port of sec.ports) {
      dockAt(s, port.place);
      const list = lotsInReach(s);
      const sys = sec.places[port.place]!.system;
      const want = sec.ships.filter((sh) => onLot(s, sh) && hops(w, sys, sec.places[sh.at]!.system) >= 0 && hops(w, sys, sec.places[sh.at]!.system) <= SHIP_TRADE.reach);
      expect(list.map((f) => f.ship).sort((a, b) => a - b), `port ${port.place}`).toEqual(want.map((sh) => sh.id));
      expect(list.some((f) => f.ship === s.ship.note)).toBe(false);
      for (const f of list) {
        const sh = sec.ships[f.ship]!;
        expect(f.here).toBe(sh.at === port.place);
        expect(f.days).toBe(f.here ? 0 : daysOf(routeBetween(sec, port.place, sh.at)!.hours));
        expect(f.lender).toBe(Number(sh.owner.slice(2)));
        expect(f).toMatchObject({ cls: sh.cls, built: sh.built, years: sec.year - sh.built, at: sh.at });
        if (f.here) here++;
        else away++;
      }
      // Here first, then by days, then by id.
      for (let i = 1; i < list.length; i++) {
        const [a, b] = [list[i - 1]!, list[i]!];
        expect(a.days < b.days || (a.days === b.days && a.ship < b.ship)).toBe(true);
      }
      // The board is read where a yard stands or a hull lies on a lot.
      expect(boardHere(s), `port ${port.place}`).toBe(port.yard || list.some((f) => f.here));
    }
    expect(here).toBeGreaterThan(0);
    expect(away).toBeGreaterThan(0);
  });

  it('every class can be on it, an unlocked one or not: each start\'s hull lies on her lot', { timeout: 60_000 }, () => {
    const seen: Record<string, 1> = {};
    for (const pin of [PINS.everyClass, PINS.surplus]) {
      const s = inA(pin);
      const offered = sectorFor(presetSetup(pin));
      for (const cls of OWN_CLASSES) {
        const st = startFor(offered, cls);
        if (!st || st.ship === s.ship.note) continue;
        const f = lotsInReach(dockAt(s, st.port)).find((x) => x.ship === st.ship);
        expect(f, `${pin} ${cls}`).toMatchObject({ cls, here: true, days: 0, lender: st.lender, price: st.price });
        seen[cls] = 1;
      }
    }
    // The Dray is hers on both pins; the other nine are on the lots.
    expect(Object.keys(seen).sort()).toEqual(OWN_CLASSES.filter((c) => c !== 'dray').sort());
  });

  it('follows the lots as they stand: a hull sold off goes, a year on she is a year older; empty in flight', () => {
    const s = inA(PINS.everyClass);
    const list = lotsInReach(s);
    const first = list[0]!;
    s.time += 365 * DAY;
    expect(lotsInReach(s).find((f) => f.ship === first.ship)!.years).toBe(first.years + 1);
    s.sector.ships[first.ship]!.owner = '#p0';
    expect(lotsInReach(s).some((f) => f.ship === first.ship)).toBe(false);
    s.ship.docked = null;
    expect(lotsInReach(s)).toEqual([]);
    expect(boardHere(s)).toBe(false);
  });
});

describe('a hull\'s survey (SPEC 8.10, 8.11)', () => {
  it('is null for a hull not on a lot: hers, or one in a master\'s hands', () => {
    const s = inA(PINS.everyClass);
    expect(surveyOf(s, s.ship.note)).toBeNull();
    const mastered = s.sector.ships.find((sh) => sh.lost < 0 && sh.owner.startsWith('#p') && sh.id !== s.ship.note)!;
    expect(surveyOf(s, mastered.id)).toBeNull();
    expect(surveyOf(s, -1)).toBeNull();
  });

  it('prices a hull of the usual years at her book, a younger or older one by her survey', () => {
    const s = inA(PINS.everyClass);
    const sec = s.sector;
    const lot = sec.ships.filter((sh) => onLot(s, sh));
    const sh = lot[0]!;
    const cls = sh.cls as (typeof OWN_CLASSES)[number];
    const at = (years: number) => {
      sh.built = sec.year - years;
      return surveyOf(s, sh.id)!;
    };
    const usual = at(30);
    expect(usual).toMatchObject({ ship: sh.id, cls, years: 30, book: bookPrice(cls), price: bookPrice(cls), priced: 'book', hidden: 0, kept: false });
    expect(usual.parts).toEqual(partsOf(sec, sh, sec.year));
    expect(usual.stats).toEqual(CLASSES[cls]);
    const young = at(4);
    expect(young.price).toBe(surveyPrice(young.parts, cls));
    expect(young.price).toBeGreaterThan(young.book);
    expect(young.priced).toBe('up');
    const old = at(60);
    expect(old.price).toBe(surveyPrice(old.parts, cls));
    expect(old.price).toBeLessThan(old.book);
    expect(old.priced).toBe('down');
    // As the board has her.
    dockAt(s, sh.at);
    expect(lotsInReach(s).find((f) => f.ship === sh.id)!.price).toBe(old.price);
    expect(usualYears(30) && !usualYears(4) && !usualYears(60)).toBe(true);
  });

  it('reads a hull sold by a captain from her record: her parts, her own plan, her hidden tons', () => {
    // In a Whippet, so the Dray the lender held for her lies on its lot.
    const s = inA(PINS.everyClass, 'whippet');
    const dray = sectorFor(presetSetup(PINS.everyClass)).start!.ship;
    const sh = s.sector.ships[dray]!;
    expect(sh.cls).toBe('dray');
    const quartersToHold: RefitChange[] = [
      { k: 'remove', id: 'bunkPort' },
      { k: 'remove', id: 'bunkStar' },
      { k: 'remove', id: 'lockerPort' },
      { k: 'remove', id: 'lockerStar' },
      { k: 'room', id: 'quarters', kind: 'hold', deck: 0, x: 13, y: 6, w: 6, h: 3 },
    ];
    const drawn = drawRefit('dray', ownPlan('dray').decks, quartersToHold);
    expect(drawn.problems).toEqual([]);
    const components = s.ship.components.map((c, i) => ({ ...c, condition: (50 + i) * CONDITION_POINT + 7, ceiling: 90 * CONDITION_POINT }));
    sh.kept = { decks: drawn.decks, components, compartments: [{ tons: 3, grade: 1 }, { tons: 2, grade: 2 }] };
    const sv = surveyOf(s, dray)!;
    expect(sv.kept).toBe(true);
    expect(sv.parts.map((p) => [p.id, p.condition, p.ceiling])).toEqual(components.map((c, i) => [c.id, 50 + i, 90]));
    expect(sv.hidden).toBe(5);
    expect(sv.stats.berths).toBeLessThan(CLASSES.dray.berths);
    expect(sv.stats.hold).toBeGreaterThan(CLASSES.dray.hold);
    if (!usualYears(sv.years)) expect(sv.price).toBe(surveyPrice(sv.parts, 'dray'));
    else expect(sv.price).toBe(bookPrice('dray'));
  });
});

describe('her own hull\'s worth (SPEC 8.10)', () => {
  it('is her survey on her class\'s book, whatever her years: a fresh Dray\'s is her start\'s survey price', () => {
    const s = inA(PINS.everyClass);
    expect(worthOf(s)).toBe(surveyPrice(s.sector.start!.parts, 'dray'));
    for (const c of s.ship.components) c.condition -= 10 * CONDITION_POINT;
    expect(worthOf(s)).toBe(surveyPrice(s.sector.start!.parts.map((p) => ({ condition: p.condition - 10 })), 'dray'));
    const w = inA(PINS.everyClass, 'whippet');
    expect(worthOf(w)).toBe(surveyPrice(w.sector.start!.parts, 'whippet'));
  });
});
