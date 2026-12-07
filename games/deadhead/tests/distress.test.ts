// Distress calls (SPEC 6.9.10): hulls of the fleet in trouble for a cause, who hears them, the tug that puts out,
// a passing hull standing by, the hull posted missing; the captain's slip, what she can give alongside, the tow in
// a Mule, passing by; a band's false call.

import { afterEach, describe, expect, it } from 'vitest';
import { DISTRESS } from '../src/content/distress.ts';
import { FUEL_UNIT, RATION_UNIT } from '../src/content/economy.ts';
import { FLEET } from '../src/content/fleet.ts';
import { DAY, HOUR } from '../src/content/tuning.ts';
import { callTow, passer } from '../src/sim/adrift.ts';
import { applyCommand } from '../src/sim/commands.ts';
import { aid, aidRefused, distressDay, distressHour, fuelNeed, lureCall, payFor, robbedOf, soulsOf, stopHull, towedIn } from '../src/sim/distress.ts';
import { eventById } from '../src/sim/events.ts';
import { fleetDay, harbourBoard, hullName, hullOf, hullsNear, hullWhere, wayHours } from '../src/sim/fleet.ts';
import { flightStep, progressRate } from '../src/sim/flight.ts';
import { hashValue } from '../src/sim/hash.ts';
import { berthsFree } from '../src/sim/jobs.ts';
import { marketDay } from '../src/sim/market.ts';
import { newGame } from '../src/sim/newGame.ts';
import { bands } from '../src/sim/raids.ts';
import type { Call, GameState, Hull } from '../src/sim/state.ts';
import { PINS } from '../src/tools/pins.ts';

/** Made once a seed, copied for each test. */
const made: Record<string, string> = {};
const game = (seed: string = PINS.scene): GameState => {
  made[seed] ??= JSON.stringify(newGame(seed));
  return JSON.parse(made[seed]!) as GameState;
};

const WAS = { ...DISTRESS };
afterEach(() => {
  Object.assign(DISTRESS, WAS);
});

/** No new trouble, and nobody stands by: only what the test sets going. */
function quiet(): void {
  DISTRESS.breakdown = 0;
  DISTRESS.flare = 0;
  DISTRESS.dry = 0;
  DISTRESS.standsBy = 0;
}

function days(s: GameState, n: number, until: () => boolean = () => false): void {
  for (let d = 0; d < n && !until(); d++) {
    s.time += DAY;
    marketDay(s);
    fleetDay(s);
    distressDay(s);
  }
}

/** A hull a few days out with days still to run, and nobody else on her water. */
function onHerWay(s: GameState): Hull {
  const h = s.fleet.find((x) => x.to >= 0 && x.cls !== FLEET.tender && x.note < 0 && x.due - s.time > 2 * DAY && s.time - x.left > 0)!;
  expect(h).toBeTruthy();
  return h;
}

const tugs = (s: GameState) => s.fleet.filter((h) => h.cls === FLEET.tender);

/** Under way on the first job's course on a later trip, nothing else rolled for; partway, so hours can be lost. */
function underWay(s: GameState): GameState {
  const from = s.ship.docked!;
  s.ship.docked = null;
  s.flights = 5;
  s.flight = { from, to: s.first!.job.to, done: 5e14, need: 1e15, faultAt: -1, burn: 'cruise', stage: 'way', stageLeft: 0, left: s.time, deadhead: false, hove: false, overburn: false };
  s.clock = { pace: 'action', speed: 0, paused: false };
  s.scope.next = 1e15;
  s.nextEvent = 1e15;
  for (const c of s.ship.components) {
    c.jury = s.time + 1e12;
    c.juryKind = 'event';
  }
  return s;
}

/** A hull of the fleet stopped on the captain's own water, where she is now: on her course, as far along as she is. */
function inHerWater(s: GameState, cause: Call['cause']): { h: Hull; c: Call } {
  const f = s.flight!;
  const h = s.fleet.find((x) => x.to >= 0 && x.cls !== FLEET.tender && x.note < 0)!;
  h.at = f.from;
  h.to = f.to;
  h.left = s.time - 10 * DAY;
  h.due = s.time + 10 * DAY;
  delete h.lost;
  const c = stopHull(s, s.time, h, cause);
  return { h, c };
}

const choiceOf = (s: GameState, label: string) => eventById(s.event!.id)!.choices.findIndex((c) => c.label === label);

/** A day of the calls with nobody else on the water but the hulls named. */
function dayAlone(s: GameState, ...keep: Hull[]): void {
  s.time += DAY;
  for (const x of s.fleet) if (!keep.includes(x) && x.to >= 0 && x.stop === undefined) x.stop = -1;
  distressDay(s);
  for (const x of s.fleet) if (x.stop === -1) delete x.stop;
}

describe('a hull in trouble (SPEC 6.9.10)', () => {
  it('hulls come to trouble and it ends some way, the same every time', { timeout: 60_000 }, () => {
    const a = game();
    const b = game();
    let seen = 0;
    for (const s of [a, b]) {
      for (let d = 0; d < 60; d++) {
        days(s, 1);
        if (s === a) seen = Math.max(seen, s.calls.length);
      }
    }
    expect(seen).toBeGreaterThan(0);
    expect(hashValue(a.calls)).toBe(hashValue(b.calls));
    expect(hashValue(a.fleet)).toBe(hashValue(b.fleet));
    // Every call is of a hull that is stopped, and every stopped hull has her call.
    for (const c of a.calls) expect(hullOf(a, c.hull)?.stop).toBeDefined();
    for (const h of a.fleet) if (h.stop !== undefined) expect(a.calls.some((c) => c.hull === h.id)).toBe(true);
  });

  it('stopped, she holds her place, is off the water for other hulls, and is overdue after her day', { timeout: 20_000 }, () => {
    quiet();
    DISTRESS.tugReach = -1;
    const s = game();
    const h = onHerWay(s);
    const was = hullWhere(s, h)!;
    const to = h.to;
    const due = h.due;
    stopHull(s, s.time, h, 'breakdown');
    expect(s.calls).toHaveLength(1);
    expect(s.calls[0]!.need).toBe('spares');
    days(s, 2);
    const now = hullWhere(s, h)!;
    expect({ lane: now.lane, along: now.along, done: now.done }).toEqual({ lane: was.lane, along: was.along, done: was.done });
    expect(hullsNear(s, { system: was.a, lane: was.lane })).not.toContain(h);
    expect(harbourBoard(s, to).due.some((x) => x.name === hullName(s, h))).toBe(true);
    // Past her day she is still out there: the board has her overdue, and she hasn't arrived.
    s.time = due + DAY;
    fleetDay(s);
    expect(h.to).toBe(to);
    expect(harbourBoard(s, to).due.some((x) => x.name === hullName(s, h))).toBe(false);
    expect(harbourBoard(s, to).overdue.some((x) => x.name === hullName(s, h))).toBe(true);
  });

  it('heard, the nearest yard\'s Mule puts out, tows her in for a fee, and is back in her berth', { timeout: 30_000 }, () => {
    quiet();
    const s = game();
    const h = onHerWay(s);
    const tug = tugs(s)[0]!;
    expect(tug).toBeTruthy();
    // The tug lies at the port she sailed from, in her berth.
    for (const t of tugs(s)) t.out = 1e15;
    tug.at = h.at;
    tug.out = 0;
    const purse = h.month;
    const c = stopHull(s, s.time, h, 'breakdown');
    c.heard = true;
    days(s, 1);
    expect(c.tug).toBe(tug.id);
    expect(c.tugAt).toBeGreaterThanOrEqual(s.time - DAY + DISTRESS.tugLeast * HOUR);
    expect(tug.out).toBeGreaterThan(s.time);
    days(s, 40, () => !s.calls.length);
    expect(s.calls).toHaveLength(0);
    expect(h.stop).toBeUndefined();
    expect(h.tow).toBe(tug.id);
    expect(h.month).toBeLessThanOrEqual(purse - DISTRESS.towFee);
    const place = h.to;
    days(s, 60, () => h.to < 0);
    expect(h.to).toBe(-1);
    expect(h.at).toBe(place);
    expect(h.tow).toBeUndefined();
    const m = [...s.shipping].reverse().find((x) => x.hull === h.id && x.kind === 'in')!;
    expect(m.towed).toBe(hullName(s, tug));
    // In the yard's hands for some days before she sails again.
    expect(h.due).toBeGreaterThanOrEqual(m.t + (FLEET.turnaround[h.cls] + DISTRESS.yardDays) * DAY);
    days(s, 30, () => (tug.out ?? 0) <= s.time);
    expect(tug.out ?? 0).toBeLessThanOrEqual(s.time);
  });

  it('a hull passing on her water stands by: she is under way again, late by the time she lay', { timeout: 20_000 }, () => {
    quiet();
    DISTRESS.standsBy = 100;
    DISTRESS.tugReach = -1;
    const s = game();
    const h = onHerWay(s);
    // Another hull on the same voyage, at the same place.
    const by = s.fleet.find((x) => x !== h && x.to >= 0 && x.cls !== FLEET.tender)!;
    Object.assign(by, { at: h.at, to: h.to, left: h.left, due: h.due + 5 * DAY });
    const due = h.due;
    const earned = by.month;
    const c = stopHull(s, s.time, h, 'dry');
    expect(c.need).toBe('fuel');
    dayAlone(s, h, by);
    expect(s.calls).toHaveLength(0);
    expect(h.stop).toBeUndefined();
    expect(h.lost).toBe(DAY);
    expect(h.due).toBe(due + DAY);
    expect(by.month).toBe(earned + payFor(h, 'fuel'));
    expect(by.lost).toBe(DISTRESS.stoodHours * HOUR);
  });

  it('unheard and alone, she is posted missing: off the fleet, on her port\'s board, in the chronicle', { timeout: 20_000 }, () => {
    quiet();
    DISTRESS.tugReach = -1;
    const s = game();
    const h = onHerWay(s);
    const name = hullName(s, h);
    const to = h.to;
    const entries = s.sector.chronicle.length;
    stopHull(s, s.time, h, 'breakdown');
    // Nobody else on her water in all that time.
    for (let d = 0; d <= DISTRESS.lasts && s.calls.length; d++) {
      dayAlone(s, h);
    }
    expect(s.calls).toHaveLength(0);
    expect(hullOf(s, h.id)).toBeNull();
    const r = s.raids.find((x) => x.what === 'missing' && x.name === name)!;
    expect(r.to).toBe(to);
    expect(s.sector.chronicle.slice(entries).some((e) => e.kind === 'hull.adrift')).toBe(true);
    s.time = Math.max(s.time, r.due) + DAY;
    expect(harbourBoard(s, to).overdue.some((x) => x.name === name)).toBe(true);
  });

  it('a ship of note lost that way leaves a wreck where she lay', { timeout: 20_000 }, () => {
    quiet();
    DISTRESS.tugReach = -1;
    DISTRESS.lasts = 1;
    const s = game();
    const h = s.fleet.find((x) => x.to >= 0 && x.note >= 0 && x.due - s.time > DAY && s.time - x.left > 0);
    if (!h) return;
    const ship = s.sector.ships[h.note]!;
    stopHull(s, s.time, h, 'breakdown');
    for (let d = 0; d < 3 && s.calls.length; d++) {
      dayAlone(s, h);
    }
    expect(hullOf(s, h.id)).toBeNull();
    expect(ship.lost).toBeGreaterThan(0);
    expect(ship.wreck).toBeTruthy();
    expect(s.sector.chronicle[ship.lostEntry!]!.kind).toBe('lost.adrift');
  });

  it('a hull on fire is lost either way: her people taken off by the tug, or not', { timeout: 20_000 }, () => {
    quiet();
    const s = game();
    const h = onHerWay(s);
    const tug = tugs(s)[0]!;
    for (const t of tugs(s)) t.out = 1e15;
    tug.at = h.at;
    tug.out = 0;
    const entries = s.sector.chronicle.length;
    const c = stopHull(s, s.time, h, 'fire');
    expect(c.need).toBe('off');
    c.heard = true;
    c.until = s.time + 30 * DAY;
    days(s, 40, () => !s.calls.length);
    expect(hullOf(s, h.id)).toBeNull();
    expect(s.sector.chronicle.slice(entries).some((e) => e.kind === 'hull.burned')).toBe(true);

    DISTRESS.tugReach = -1;
    const t = game();
    const g = onHerWay(t);
    const from = t.sector.chronicle.length;
    stopHull(t, t.time, g, 'fire');
    for (let d = 0; d <= DISTRESS.fireLasts && t.calls.length; d++) {
      dayAlone(t, g);
    }
    expect(hullOf(t, g.id)).toBeNull();
    expect(t.sector.chronicle.slice(from).some((e) => e.kind === 'hull.fire')).toBe(true);
  });

  it('a band that robs her may leave her without a drive', () => {
    const s = game();
    const h = onHerWay(s);
    DISTRESS.robbedOneIn = 1;
    robbedOf(s, s.time, h);
    expect(s.calls).toHaveLength(1);
    expect(s.calls[0]).toMatchObject({ hull: h.id, cause: 'robbed', need: 'spares' });
    // Once stopped, nothing more comes to her.
    robbedOf(s, s.time, h);
    expect(s.calls).toHaveLength(1);
  });
});

describe('the captain and a call (SPEC 6.9.10)', () => {
  it('a call in her water comes off the printer once; standing to costs hours and brings her alongside', { timeout: 20_000 }, () => {
    const s = underWay(game());
    const { h, c } = inHerWater(s, 'breakdown');
    distressHour(s);
    expect(s.event?.id).toBe('distress.call');
    expect(s.event!.call).toBe(c.id);
    expect(s.event!.slots.ship).toBe(hullName(s, h));
    expect(Number(s.event!.slots.hours)).toBeGreaterThanOrEqual(DISTRESS.alongside);
    expect(c.told).toBe(true);
    const done = s.flight!.done;
    expect(applyCommand(s, { c: 'choose', choice: 0 })).toBe(true);
    expect(s.flight!.done).toBeLessThan(done);
    expect(s.event?.id).toBe('distress.spares');
    expect(s.event!.call).toBe(c.id);
    // The Dray is no tug; she has the spares and the rations.
    expect(aidRefused(s, s.event, 'tow')).toBe('why.notATug');
    s.ship.spares = { new: 0, used: 1, salvaged: 0 };
    expect(aidRefused(s, s.event, 'fix')).toBeNull();
    s.ship.spares.used = 0;
    expect(aidRefused(s, s.event, 'fix')).toBe('why.noSpares');
    expect(applyCommand(s, { c: 'choose', choice: choiceOf(s, 'ev.distress.leave') })).toBe(true);
    expect(s.event).toBeNull();
    expect(h.stop).toBeDefined();
    // Told once: the same call doesn't come again.
    distressHour(s);
    expect(s.event).toBeNull();
  });

  it('a spare and a hand\'s hours put her under way: paid, thanked, in the chronicle', { timeout: 20_000 }, () => {
    const s = underWay(game());
    const { h, c } = inHerWater(s, 'breakdown');
    distressHour(s);
    applyCommand(s, { c: 'choose', choice: 0 });
    s.ship.spares = { new: 1, used: 0, salvaged: 1 };
    const money = s.money;
    const entries = s.sector.chronicle.length;
    aid(s, s.event!, 'fixed');
    expect(s.ship.spares).toEqual({ new: 1, used: 0, salvaged: 0 });
    expect(s.money).toBe(money + payFor(h, 'fix'));
    expect(h.stop).toBeUndefined();
    expect(s.calls).not.toContain(c);
    expect(s.tally.stoodBy).toBe(1);
    expect(s.sector.chronicle.slice(entries).some((e) => e.kind === 'stoodBy.hull')).toBe(true);
    expect(s.log.some((l) => l.key === 'log.distress.fixed')).toBe(true);
  });

  it('a repair that doesn\'t take costs the spare and leaves her calling', { timeout: 20_000 }, () => {
    const s = underWay(game());
    const { h } = inHerWater(s, 'breakdown');
    distressHour(s);
    applyCommand(s, { c: 'choose', choice: 0 });
    s.ship.spares = { new: 0, used: 2, salvaged: 0 };
    const money = s.money;
    aid(s, s.event!, 'notFixed');
    expect(s.ship.spares.used).toBe(1);
    expect(s.money).toBe(money);
    expect(h.stop).toBeDefined();
    expect(s.calls).toHaveLength(1);
  });

  it('fuel from her own tanks for a hull run dry, at the master\'s price', { timeout: 20_000 }, () => {
    const s = underWay(game());
    const { h } = inHerWater(s, 'dry');
    distressHour(s);
    applyCommand(s, { c: 'choose', choice: 0 });
    expect(s.event?.id).toBe('distress.fuel');
    s.ship.fuel = 0;
    expect(aidRefused(s, s.event, 'fuel')).toBe('why.noFuelToGive');
    s.ship.fuel = fuelNeed(h) * FUEL_UNIT + 5;
    const money = s.money;
    expect(applyCommand(s, { c: 'choose', choice: choiceOf(s, 'ev.distress.fuel.give') })).toBe(true);
    expect(s.ship.fuel).toBe(5);
    expect(s.money).toBe(money + payFor(h, 'fuel'));
    expect(h.stop).toBeUndefined();
    expect(s.calls).toHaveLength(0);
  });

  it('rations left keep her people longer, and she still calls', { timeout: 20_000 }, () => {
    const s = underWay(game());
    const { h, c } = inHerWater(s, 'breakdown');
    distressHour(s);
    applyCommand(s, { c: 'choose', choice: 0 });
    const need = DISTRESS.rationDays * soulsOf(h) * RATION_UNIT;
    s.ship.rations = need + 3;
    const until = c.until;
    expect(applyCommand(s, { c: 'choose', choice: choiceOf(s, 'ev.distress.rations') })).toBe(true);
    expect(s.ship.rations).toBe(3);
    expect(c.until).toBe(until + DISTRESS.rationDays * DAY);
    expect(h.stop).toBeDefined();
  });

  it('people taken off a burning hull are fares to her own port, as many as she has berths', { timeout: 20_000 }, () => {
    const s = underWay(game());
    const { h } = inHerWater(s, 'fire');
    distressHour(s);
    applyCommand(s, { c: 'choose', choice: 0 });
    expect(s.event?.id).toBe('distress.off');
    const n = Math.min(berthsFree(s), soulsOf(h));
    expect(n).toBeGreaterThan(0);
    const entries = s.sector.chronicle.length;
    expect(applyCommand(s, { c: 'choose', choice: choiceOf(s, 'ev.distress.off.take') })).toBe(true);
    const fares = s.contracts.filter((x) => x.who === 'fare.takenOff');
    expect(fares).toHaveLength(n);
    expect(fares.every((x) => x.kind === 'fare' && x.to === s.flight!.to && x.pay === DISTRESS.head)).toBe(true);
    expect(hullOf(s, h.id)).toBeNull();
    expect(s.sector.chronicle.slice(entries).map((e) => e.kind)).toEqual(expect.arrayContaining(['stoodBy.hull', 'hull.burned']));
  });

  it('passed by, the call stands; when she lives her master has a word about it', { timeout: 20_000 }, () => {
    quiet();
    DISTRESS.standsBy = 100;
    DISTRESS.tugReach = -1;
    const s = underWay(game());
    const { h, c } = inHerWater(s, 'breakdown');
    distressHour(s);
    expect(applyCommand(s, { c: 'choose', choice: 1 })).toBe(true);
    expect(s.event).toBeNull();
    expect(c.passed).toBe(true);
    expect(s.tally.passedBy).toBe(1);
    expect(h.stop).toBeDefined();
    const by = s.fleet.find((x) => x !== h && x.to >= 0 && x.cls !== FLEET.tender)!;
    Object.assign(by, { at: h.at, to: h.to, left: h.left, due: h.due + 5 * DAY });
    dayAlone(s, h, by);
    expect(h.stop).toBeUndefined();
    expect(s.log.some((l) => l.key === 'log.distress.word')).toBe(true);
  });

  it('no call reaches her on her first trip, with something on her hands, or far off', { timeout: 20_000 }, () => {
    const s = underWay(game());
    inHerWater(s, 'breakdown');
    s.flights = 1;
    distressHour(s);
    expect(s.event).toBeNull();
    s.flights = 5;
    s.adrift = { since: s.time } as GameState['adrift'];
    distressHour(s);
    expect(s.event).toBeNull();
    s.adrift = null;
    // A hull on other water.
    const t = underWay(game());
    const far = onHerWay(t);
    if (far.at !== t.flight!.from && far.to !== t.flight!.to && far.at !== t.flight!.to && far.to !== t.flight!.from) {
      stopHull(t, t.time, far, 'breakdown');
      distressHour(t);
      expect(t.event).toBeNull();
    }
  });
});

describe('the tow in a Mule (SPEC 6.9.10, 8.9.1)', () => {
  it('she takes the hull on to her own port at the tow\'s pace, for the fee when they are in', { timeout: 20_000 }, () => {
    quiet();
    const s = underWay(game());
    s.ship.plan = 'mule';
    const { h, c } = inHerWater(s, 'breakdown');
    distressHour(s);
    applyCommand(s, { c: 'choose', choice: 0 });
    const fee = Number(s.event!.slots.towPay);
    expect(fee).toBeGreaterThanOrEqual(DISTRESS.towFee);
    const rate = progressRate(s);
    expect(applyCommand(s, { c: 'choose', choice: choiceOf(s, 'ev.distress.tow') })).toBe(true);
    expect(s.flight!.tow).toEqual({ call: c.id, fee });
    expect(c.mine).toBe(true);
    expect(progressRate(s)).toBe(Math.floor((rate * DISTRESS.towSpeed) / 100));
    // Hers to bring in: the fleet's own day leaves the call alone, past its time.
    s.time = c.until + DAY;
    distressDay(s);
    expect(s.calls).toContain(c);
    expect(h.stop).toBeDefined();
    const money = s.money;
    const place = s.flight!.to;
    towedIn(s, place);
    expect(s.money).toBe(money + fee);
    expect(s.calls).toHaveLength(0);
    expect(h.to).toBe(-1);
    expect(h.at).toBe(place);
    expect(h.stop).toBeUndefined();
    const m = [...s.shipping].reverse().find((x) => x.hull === h.id && x.kind === 'in')!;
    expect(m.place).toBe(place);
    // Towed in by the captain: no tug's name on the board, hers.
    expect(m.towed).toBe('');
    expect(s.tally.stoodBy).toBe(1);
  });

  // Found by the keeper bot in a Mule (ships item 15): her flight was over before her arrival looked for the tow,
  // so the hull was never brought in, nothing was paid, and the fleet's tug took the call after.
  it('she brings the hull in at her own landing, and is paid', { timeout: 20_000 }, () => {
    quiet();
    const s = underWay(game());
    s.ship.plan = 'mule';
    const { h, c } = inHerWater(s, 'breakdown');
    distressHour(s);
    applyCommand(s, { c: 'choose', choice: 0 });
    const fee = Number(s.event!.slots.towPay);
    expect(applyCommand(s, { c: 'choose', choice: choiceOf(s, 'ev.distress.tow') })).toBe(true);
    const money = s.money;
    const place = s.flight!.to;
    s.flight!.stage = 'dock';
    s.flight!.stageLeft = 0;
    flightStep(s, 1);
    expect(s.ship.docked).toBe(place);
    expect(s.money).toBe(money + fee);
    expect(s.calls).not.toContain(c);
    expect(h.at).toBe(place);
    expect(h.stop).toBeUndefined();
  });
});

describe('a lure (SPEC 6.9.10)', () => {
  it('a band\'s false call reads like a true one; standing to it brings the raiders in close', { timeout: 30_000 }, () => {
    const s = underWay(game(PINS.bands));
    const o = bands(s)[0]!;
    const hulls = s.fleet.length;
    expect(lureCall(s, o)).toBe(true);
    expect(s.event?.id).toBe('distress.call');
    expect(s.event!.lure).toBe(o.id);
    expect(s.event!.call).toBeUndefined();
    expect(String(s.event!.slots.board)).toMatch(/^@distress\.board\./);
    expect(applyCommand(s, { c: 'choose', choice: 0 })).toBe(true);
    expect(s.event).toBeNull();
    const c = s.scope.contacts.find((x) => x.kind === 'pirate')!;
    expect(c).toBeTruthy();
    expect(c.who).toBe(`#o${o.id}`);
    expect(c.range).toBeLessThanOrEqual(DISTRESS.lureRange * 1000);
    expect(s.tally.lured).toBe(1);
    expect(s.fleet).toHaveLength(hulls);
    expect(s.calls).toHaveLength(0);
  });

  it('passed by, nothing comes of it; and none goes out with something already on her hands', { timeout: 30_000 }, () => {
    const s = underWay(game(PINS.bands));
    const o = bands(s)[0]!;
    expect(lureCall(s, o)).toBe(true);
    expect(lureCall(s, o)).toBe(false);
    expect(applyCommand(s, { c: 'choose', choice: 1 })).toBe(true);
    expect(s.scope.contacts.filter((x) => x.kind === 'pirate')).toHaveLength(0);
    expect(s.tally.lured).toBeUndefined();
  });
});

describe('her own call (SPEC 6.9.10, 8.8)', () => {
  /** Adrift half way, the one tug in her berth lying at `at(s)`; the hours until the tow is alongside. */
  function towFrom(at: (s: GameState) => number): { s: GameState; hours: number; tug: Hull } {
    const s = underWay(game());
    const f = s.flight!;
    s.adrift = { since: s.time, tow: -1, fee: 0, to: f.to, asked: false, offered: false };
    for (const t of tugs(s)) t.out = 1e15;
    const tug = tugs(s)[0]!;
    tug.at = at(s);
    tug.out = 0;
    callTow(s, 100);
    expect(s.adrift.tug).toBe(tug.id);
    return { s, hours: (s.adrift.tow - s.time) / HOUR, tug };
  }

  it('the tow is a yard\'s Mule by name, out of her berth until she is home; its hours are 8.8\'s wherever her yard is (Q78)', { timeout: 20_000 }, () => {
    const near = towFrom((s) => s.flight!.to);
    expect(near.hours).toBeGreaterThanOrEqual(6);
    const far = towFrom((s) => s.flight!.from);
    expect(wayHours(far.s, far.s.flight!.from, far.s.flight!.to)).toBeGreaterThan(0);
    expect(far.hours).toBe(near.hours);
    expect(far.tug.out).toBeGreaterThan(far.s.adrift!.tow);
    expect(far.s.log.some((l) => l.key === 'log.towCalledTug' && l.slots?.hours === far.hours)).toBe(true);
  });

  it('a ship comes by only when a hull of the fleet is making way on her water', { timeout: 20_000 }, () => {
    const s = underWay(game());
    for (const h of s.fleet) if (h.to >= 0) h.stop = s.time;
    expect(passer(s)).toBeNull();
    const h = s.fleet.find((x) => x.to >= 0 && x.cls !== FLEET.tender)!;
    Object.assign(h, { at: s.flight!.from, to: s.flight!.to, left: s.time - 10 * DAY, due: s.time + 10 * DAY });
    delete h.stop;
    delete h.lost;
    expect(passer(s)).toBe(h);
  });
});
