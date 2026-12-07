// The event engine (SPEC 14.1): every event's text keys exist and its slots are filled by its cast, every
// condition and effect is of a known kind, every chain target exists, each is reachable in some state, and
// choosing works: checks show their chance (SPEC 11.2), effects apply, chains wait for their place.

import { describe, expect, it } from 'vitest';
import { EVENTS } from '../src/content/events/index.ts';
import type { Cond, Effect } from '../src/content/events/types.ts';
import { FUEL_UNIT, RATION_UNIT } from '../src/content/economy.ts';
import { CONDITION_POINT } from '../src/content/tuning.ts';
import { TEXT } from '../src/content/text/text.ts';
import { applyCommand } from '../src/sim/commands.ts';
import { checkChance, eligible, eventById, fire } from '../src/sim/events.ts';
import { newGame } from '../src/sim/newGame.ts';
import { crewOf, hire, makeHand } from '../src/sim/crew.ts';
import { part } from '../src/sim/ship.ts';
import type { GameState } from '../src/sim/state.ts';
import { step } from '../src/sim/step.ts';
import { contactKindOf, meet as meetContact } from '../src/sim/trust.ts';
import { addCharge, authoritiesAt } from '../src/sim/law.ts';
import { DAY } from '../src/content/tuning.ts';

/** Charges at a port enough to be wanted there (a test's witness). */
function chargeAt(s: GameState, at: number): void {
  addCharge(s, authoritiesAt(s, at)[2] ?? authoritiesAt(s, at)[0]!, 'bannedLoad', at);
}


const CONDS: Cond['k'][] = ['money', 'cargoTons', 'carrying', 'fuelBelow', 'fuelAbove', 'rationsBelow', 'rationsAbove', 'conditionBelow', 'spares', 'flag', 'noFlag', 'missed', 'portSize', 'fares', 'deadhead', 'trips', 'crew', 'owed', 'terms', 'docked', 'comms', 'adrift',
  'contactHere', 'strangerHere', 'front', 'war', 'trouble', 'wanted', 'hidden', 'formerHere', 'wreckNear', 'founding', 'heard', 'mail', 'mailHidden', 'aid'];
const EFFECTS: Effect['k'][] = [
  'money', 'cargo', 'fuel', 'rations', 'spares', 'condition', 'hours', 'flag', 'unflag', 'log', 'chain', 'fault',
  'mood', 'loyalty', 'bond', 'crewMood', 'reveal', 'leave', 'learn', 'defer', 'switch', 'raise', 'employer',
  'tow', 'adriftWait', 'buyFuel', 'gear', 'fight', 'idea', 'charge', 'hurt', 'salvage', 'trust',
  'rumour', 'story', 'meet', 'trustHere', 'wreckWord', 'tip', 'sacks', 'postName', 'aid',
];
/** Slots a past or a want may bring when a role's hidden part is told (SPEC 12.2). */
const TOLD_SLOTS = ['war', 'side', 'other', 'polity', 'person', 'org', 'sum', 'where', 'ship', 'year', 'home', 'whom', 'skill'];

/** Crew for an event's roles: hands signed on, then made to fit each role's filter (SPEC 14.1). */
function castFor(s: GameState, e: (typeof EVENTS)[number]): void {
  const roles = e.cast.filter((c) => c.from === 'crew' || c.from === 'talk');
  if (!roles.length) return;
  const was = s.ship.docked;
  s.ship.docked = s.ship.docked ?? s.sector.start!.port;
  while (s.hall.length < roles.length) s.hall.push(makeHand(s, s.ship.docked));
  const me = s.people[0]!;
  me.task = { kind: 'man', station: 'lock', doing: true };
  for (const h of s.hall.slice(0, roles.length)) expect(hire(s, h.id, 'wage')).toBe(true);
  s.ship.docked = was;
  const crew = crewOf(s);
  roles.forEach((r, i) => {
    const c = crew[i]!.crew!;
    const f = r.filter ?? {};
    if (f.trait) c.traits = [f.trait];
    if (f.skill) crew[i]!.skills[f.skill] = 3;
    if (f.past) c.past = { ...c.past, id: f.past[0]! };
    if (f.line) c.lines = [{ id: f.line, polity: -1 }];
    if (f.moodBelow !== undefined) c.mood = f.moodBelow - 5;
    if (f.moodAbove !== undefined) c.mood = f.moodAbove + 5;
    if (f.loyaltyBelow !== undefined) c.loyalty = f.loyaltyBelow - 5;
    if (f.loyaltyAbove !== undefined) c.loyalty = f.loyaltyAbove + 5;
    if (f.owed) c.owed = 500;
    if (f.friction) s.bonds[0]!.n = -50;
    if (f.friend) s.bonds[0]!.n = 50;
  });
}

/** Make a state meet a condition, as a witness that the event can come. */
function meet(s: GameState, c: Cond): void {
  switch (c.k) {
    case 'money': s.money = c.min ?? 0; return;
    case 'cargoTons': s.ship.cargo = c.min ? [{ good: 'ore', tons: c.min, job: -1, cost: 0 }] : []; return;
    case 'carrying': s.ship.cargo.push({ good: c.good, tons: 1, job: -1, cost: 0 }); return;
    case 'fuelBelow': s.ship.fuel = 0; return;
    case 'fuelAbove': s.ship.fuel = c.units * FUEL_UNIT; return;
    case 'rationsBelow': s.ship.rations = 0; return;
    case 'conditionBelow': part(s, c.part).condition = 0; return;
    case 'spares': s.ship.spares = { new: 0, used: c.min, salvaged: 0 }; return;
    case 'flag': s.flags.push(c.flag); return;
    case 'noFlag': s.flags = s.flags.filter((f) => f !== c.flag); return;
    case 'missed': s.debt.missed = c.min; return;
    case 'portSize': s.ship.docked = s.sector.ports.find((p) => p.size >= c.min)!.place; return;
    case 'fares': for (let i = 0; i < c.min; i++) s.contracts.push({ ...s.board[0]!, kind: 'fare', id: 900 + i, who: 'fare.clerk' }); return;
    case 'deadhead': if (s.flight) s.flight.deadhead = true; return;
    case 'trips': s.tally.trips = c.min; return;
    case 'rationsAbove': s.ship.rations = c.days * RATION_UNIT; return;
    case 'crew': return;
    case 'owed': return;
    case 'terms': return;
    case 'docked': return;
    case 'comms': return;
    // M5b: made so by hand, as a witness.
    case 'contactHere': {
      const at = s.ship.docked ?? s.sector.start!.port;
      s.ship.docked = at;
      const n = s.sector.people.find((p) => p.died < 0 && p.home === at && contactKindOf(p.trade) && s.people.every((q) => q.note !== p.id))!;
      meetContact(s, n.id, 'bar')!.trust = c.min;
      return;
    }
    case 'strangerHere':
      s.ship.docked = s.ship.docked ?? s.sector.start!.port;
      return;
    case 'front': {
      const sys = s.sector.places[s.ship.docked ?? s.sector.start!.port]!.system;
      const goal = s.sector.places.find((p) => p.system === sys && p.owner >= 0)!;
      s.sector.wars.push({ id: s.sector.wars.length, a: 0, b: 1, started: s.sector.year, entry: 0, goal: goal.id, ended: -1, endEntry: -1, score: 0, battles: [], navyA: 10, navyB: 10, blockade: -1 });
      return;
    }
    case 'war':
      if (!s.sector.wars.some((w) => w.ended < 0)) s.sector.wars.push({ id: s.sector.wars.length, a: 0, b: 1, started: s.sector.year, entry: 0, goal: s.sector.start!.port, ended: -1, endEntry: -1, score: 0, battles: [], navyA: 10, navyB: 10, blockade: -1 });
      return;
    case 'trouble': {
      const at = s.ship.docked ?? s.sector.start!.port;
      s.ship.docked = at;
      if (c.what === 'strike') s.strikes.push({ place: at, kind: 'farm', until: s.time + 10 * DAY, entry: 0 });
      else if (c.what === 'plague') s.sector.places[at]!.plague = s.sector.chronicle.length - 1;
      else s.sector.places[at]!.hunger = 2;
      return;
    }
    case 'wanted': {
      const at = s.ship.docked ?? s.sector.start!.port;
      s.ship.docked = at;
      for (let i = 0; i < 3; i++) chargeAt(s, at);
      return;
    }
    case 'hidden':
      s.ship.cargo.push({ good: 'liquor', tons: 2, job: -1, cost: 0, hidden: 0 });
      return;
    case 'formerHere': {
      const at = s.ship.docked ?? s.sector.start!.port;
      s.ship.docked = at;
      const h = makeHand(s, at);
      h.note = s.sector.people.findIndex((p) => p.died < 0);
      s.former.push({ hand: h, place: at, t: s.time, grudge: false, how: 'quit' });
      return;
    }
    case 'wreckNear': {
      const sh = s.sector.ships.find((x) => x.wreck && x.lostEntry >= 0)!;
      const at = s.sector.ports.find((p) => s.sector.places[p.place]!.system === sh.wreck!.system)?.place ?? s.sector.start!.port;
      sh.wreck = { ...sh.wreck!, system: s.sector.places[at]!.system };
      s.ship.docked = at;
      return;
    }
    case 'founding': {
      const at = s.ship.docked ?? s.sector.start!.port;
      s.ship.docked = at;
      s.sector.chronicle[s.sector.places[at]!.entry]!.month = 1;
      return;
    }
    case 'heard':
      s.tally.heard = c.min;
      return;
    case 'mail':
      s.ship.mail.push({ job: 9999, from: s.sector.start!.port, to: s.sector.start!.port, n: Math.max(1, c.min), t: s.time, heard: [], loaded: s.time });
      return;
    case 'aid': {
      // A hull of the fleet stopped and calling (SPEC 6.9.10), and what that help takes aboard: the choice's own
      // tests are in distress.test.ts, under way.
      const h = s.fleet.find((x) => x.to >= 0) ?? s.fleet[0]!;
      h.stop = s.time;
      if (!s.calls.length) s.calls.push({ id: 9997, hull: h.id, t: s.time, cause: 'breakdown', need: 'spares', heard: false, tug: -1, tugAt: 0, until: s.time + 1 });
      s.ship.spares.used = Math.max(1, s.ship.spares.used);
      if (c.what === 'tow') s.ship.plan = 'mule';
      return;
    }
    case 'mailHidden':
      if (!s.ship.mail.length) s.ship.mail.push({ job: 9998, from: s.sector.start!.port, to: s.sector.start!.port, n: 1, t: s.time, heard: [], loaded: s.time });
      s.ship.mail[0]!.hidden = { good: 'ore', tons: 1, cost: 0 };
      return;
    case 'adrift': {
      // Under way between the start and the first job's port, the tank dry (SPEC 8.7).
      const from = s.ship.docked ?? s.sector.start!.port;
      s.ship.docked = null;
      s.flight = { from, to: s.first?.job.to ?? from, done: 1000, need: 100000, faultAt: -1, burn: 'cruise', stage: 'way', stageLeft: 0, left: 0, deadhead: false, hove: false, overburn: false };
      s.adrift = { since: s.time, tow: -1, fee: 1000, to: from, asked: false, offered: false };
      return;
    }
  }
}

const slotNames = (key: string) => [...(TEXT[key] ?? '').matchAll(/\{(\w+)\}/g)].map((m) => m[1]!);

describe('the set (SPEC 14.1, M5b)', () => {
  it('is at least 30 in transit, 30 in port, with at least 5 chains', () => {
    expect(EVENTS.filter((e) => e.where === 'transit').length).toBeGreaterThanOrEqual(30);
    expect(EVENTS.filter((e) => e.where === 'port' || e.where === 'arrival').length).toBeGreaterThanOrEqual(30);
    const chains = EVENTS.flatMap((e) => e.choices.flatMap((ch) => [...ch.pass, ...(ch.fail ?? [])]).filter((f) => f.k === 'chain'));
    expect(new Set(chains.map((f) => (f.k === 'chain' ? f.id : ''))).size).toBeGreaterThanOrEqual(5);
  });
});

describe('every event', () => {
  it('has a unique id, known kinds, text that exists, slots its cast fills, and chains that exist', () => {
    const ids = EVENTS.map((e) => e.id);
    expect(new Set(ids).size).toBe(ids.length);
    for (const e of EVENTS) {
      const crewRoles = e.cast.filter((c) => c.from === 'crew' || c.from === 'talk').map((c) => c.role);
      const adrift = e.when.some((c) => c.k === 'adrift') ? ['fee', 'passingFee', 'towTo', 'fuelUnits', 'fuelCost', 'passer', 'passerCls'] : [];
      const slots = ['place', 'good', ...(e.given ?? []), ...adrift, ...e.cast.map((c) => c.role), ...crewRoles.flatMap((r) => [`${r}Told`, `${r}Owed`, `${r}Wage`, `${r}Share`]), ...(crewRoles.length ? TOLD_SLOTS : [])];
      for (const key of [e.text, ...e.choices.map((c) => c.label)]) {
        expect(TEXT[key], key).toBeDefined();
        for (const n of slotNames(key)) expect(slots, `${key} {${n}}`).toContain(n);
      }
      for (const c of [...e.when, ...e.choices.flatMap((ch) => ch.needs ?? [])]) expect(CONDS, e.id).toContain(c.k);
      expect(e.choices.length, e.id).toBeGreaterThanOrEqual(2);
      for (const ch of e.choices) {
        for (const fx of [...ch.pass, ...(ch.fail ?? [])]) {
          expect(EFFECTS, e.id).toContain(fx.k);
          if (fx.k === 'log') expect(TEXT[fx.key], fx.key).toBeDefined();
          if (fx.k === 'chain') expect(eventById(fx.id), fx.id).toBeDefined();
        }
        if (ch.check) expect(ch.check.difficulty).toBeLessThanOrEqual(5);
      }
    }
  });

  it('can come in some state', () => {
    // A fresh copy of one new game for each event: the state is plain JSON, and making a game makes its fleet (SPEC 6.9.3).
    const made = JSON.stringify(newGame('reach'));
    for (const e of EVENTS) {
      // The talk comes only from sitting down with someone (sim/talk.ts, tested in crew.test.ts).
      if (e.id === 'talk') continue;
      const s = JSON.parse(made) as GameState;
      castFor(s, e);
      for (const c of e.when) meet(s, c);
      expect(eligible(s, e), e.id).toBe(true);
    }
  }, 20000);

  it('every choice works: its check rolled, its effects applied, the game going on', () => {
    const made = JSON.stringify(newGame('choose'));
    for (const e of EVENTS) {
      e.choices.forEach((_, i) => {
        const s = JSON.parse(made) as GameState;
        castFor(s, e);
        for (const c of e.when) meet(s, c);
        s.money = 10000;
        s.ship.fuel = 100 * FUEL_UNIT;
        s.ship.rations = 50 * RATION_UNIT;
        for (const c of e.choices[i]!.needs ?? []) meet(s, c);
        const talk = e.cast.find((c) => c.from === 'talk');
        fire(s, e, talk ? { [talk.role]: crewOf(s)[0]!.id } : {});
        if (s.calls.length) s.event!.call = s.calls[0]!.id;
        // Choices that need something (pay owed, terms) are given it.
        if (e.id === 'talk') crewOf(s)[0]!.crew!.owed = 300;
        if (e.id === 'talk' && i === 3) crewOf(s)[0]!.crew!.terms = 'share';
        expect(s.clock.paused).toBe(true);
        expect(applyCommand(s, { c: 'walk', who: 1, to: { deck: 0, x: 6, y: 7 } })).toBe(false);
        expect(applyCommand(s, { c: 'choose', choice: i }), `${e.id} ${i}`).toBe(true);
        expect(s.event === null || s.event.id !== e.id).toBe(true);
      });
    }
  }, 20000);
});

describe('checks', () => {
  it('are 50% + 20% x (skill - difficulty), kept within 5-95%', () => {
    const s = newGame('check');
    s.people[0]!.skills.talking = 2;
    expect(checkChance(s, { skill: 'talking', difficulty: 2, who: 'captain' })).toBe(50);
    expect(checkChance(s, { skill: 'talking', difficulty: 0, who: 'captain' })).toBe(90);
    expect(checkChance(s, { skill: 'talking', difficulty: 5, who: 'captain' })).toBe(5);
    s.people[0]!.skills.talking = 5;
    expect(checkChance(s, { skill: 'talking', difficulty: 0, who: 'best' })).toBe(95);
  });

  it('a chain waits for its place: the salvaged can\'s owner turns up on arrival', () => {
    const s = newGame('chain');
    s.queued.push({ id: 'canOwner', where: 'arrival' });
    s.flags.push('salvagedCan');
    s.flights = 3;
    s.tally.trips = 3;
    s.ship.cargo.push({ good: 'machinery', tons: 4, job: -1, cost: 0 });
    // Docking rolls arrival events: the waiting chain comes first.
    s.flight = { from: s.ship.docked!, to: s.ship.docked!, done: 1, need: 1, faultAt: -1, burn: 'cruise', stage: 'dock', stageLeft: 1, left: 0, deadhead: false, hove: false, overburn: false };
    s.ship.docked = null;
    s.clock.pace = 'action';
    step(s);
    expect(s.event?.id).toBe('canOwner');
    expect(applyCommand(s, { c: 'choose', choice: 0 })).toBe(true);
    expect(s.flags).not.toContain('salvagedCan');
    expect(s.ship.cargo.filter((l) => l.good === 'machinery' && l.job < 0)).toEqual([]);
  });

  it('effects keep condition within the ceiling', () => {
    const s = newGame('ceiling');
    const c = part(s, 'drive');
    c.condition = c.ceiling - CONDITION_POINT;
    fire(s, eventById('hotReading')!);
    s.people[0]!.skills.mechanics = 5;
    applyCommand(s, { c: 'choose', choice: 0 });
    expect(c.condition).toBeLessThanOrEqual(c.ceiling);
  });
});
