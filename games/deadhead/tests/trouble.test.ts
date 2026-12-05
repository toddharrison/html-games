// Trouble in transit (M4b): other ships on the scope (SPEC 10.7), the chase, who comes alongside, the inspection
// under way, being taken in, text fights (SPEC 15.1), gear (SPEC 11.6), crew getting out of a fire or thin air
// (SPEC 9.4, 8.8), and the soldier's edge (SPEC 11.4).

import { describe, expect, it } from 'vitest';
import { applyCommand, lapseRefused } from '../src/sim/commands.ts';
import { closing, ourSpeed, sightRange, trouble } from '../src/sim/contacts.ts';
import { CHASE, SEEN, SPEED } from '../src/content/trouble.ts';
import { CONDITION_POINT, HOUR, MINUTE } from '../src/content/tuning.ts';
import { CAPTAIN, newGame } from '../src/sim/newGame.ts';
import { getPlan } from '../src/sim/plans.ts';
import { step } from '../src/sim/step.ts';
import type { Contact, GameState, Person } from '../src/sim/state.ts';
import { part } from '../src/sim/ship.ts';
import { againstLaw, gearBonus, outfitter } from '../src/sim/gear.ts';
import { repairChance } from '../src/sim/tasks.ts';
import { fightOdds, startFight } from '../src/sim/fights.ts';
import { AIR_POINT } from '../src/sim/hazards.ts';
import { epitaph } from '../src/sim/epitaph.ts';
import { say } from '../src/content/text/text.ts';
import { hear } from '../src/sim/hearing.ts';
import { crewed, goAshore } from './helpers.ts';
import { standing } from '../src/sim/law.ts';
import { hashValue } from '../src/sim/hash.ts';

/** Under way on a long run (a second trip, so the scope is live), nothing rolled for until asked. */
function underWay(seed: string): GameState {
  const s = newGame(seed);
  const from = s.ship.docked!;
  s.ship.docked = null;
  s.flights = 5;
  s.flight = { from, to: s.first!.job.to, done: 1000, need: 1e15, faultAt: -1, burn: 'cruise', stage: 'way', stageLeft: 0, left: 0, deadhead: false, hove: false, overburn: false };
  s.clock = { pace: 'action', speed: 0, paused: false };
  s.scope.next = 1e15;
  s.nextEvent = 1e15;
  for (const c of s.ship.components) {
    c.jury = s.time + 1e12;
    c.juryKind = 'event';
  }
  return s;
}

function contact(s: GameState, more: Partial<Contact>): Contact {
  const c: Contact = {
    id: s.nextId++, kind: 'pirate', who: '#o0', head: -1, reason: -1, polity: -1, loan: -1, cls: 'whippet', range: 200_000, speed: 150, wants: 'cargo', seen: false, known: false,
    stage: 'closing', t: s.time, until: s.time + 6 * HOUR, hailed: -1, ran: false, crew: 3, quality: 2, ...more,
  };
  s.scope.contacts.push(c);
  return c;
}

function steps(s: GameState, n: number): void {
  for (let i = 0; i < n; i++) step(s);
}

/** Someone at a fixture of a kind, doing it. */
function atStation(s: GameState, p: Person, kind: string): void {
  const plan = getPlan(s.ship.plan);
  const f = plan.fixtures.find((x) => x.kind === kind && x.use.length)!;
  const u = f.use[0]!;
  p.at = { deck: f.deck, x: f.x + u.x, y: f.y + u.y };
  p.path = [];
  p.task = { kind: 'man', station: f.id, doing: true };
}

describe('the scope (SPEC 10.7, 9.3, 8.3)', () => {
  it('sees a class at its range, double with a watch on the sensors, later as they weaken, by eye when dead', () => {
    const s = underWay('scope-1');
    const base = sightRange(s, 'cutter');
    expect(base).toBeLessThanOrEqual(SEEN.at.cutter * 1000);
    expect(sightRange(s, 'bullock')).toBeGreaterThan(sightRange(s, 'whippet'));
    atStation(s, s.people[0]!, 'console');
    expect(sightRange(s, 'cutter')).toBeGreaterThanOrEqual(base * 2);
    s.people[0]!.task = null;
    const sensors = part(s, 'sensors');
    sensors.condition = 30 * CONDITION_POINT;
    expect(sightRange(s, 'cutter')).toBeLessThan(base);
    sensors.condition = 0;
    expect(sightRange(s, 'cutter')).toBe(SEEN.visual * 1000);
  });

  it('a contact seen hours out stops the lapse with a report that waits for an answer; lapse is refused till then', () => {
    const s = underWay('scope-2');
    s.clock.pace = 'lapse';
    const c = contact(s, { range: sightRange(s, 'whippet') + 100, speed: 140 });
    steps(s, 2);
    expect(c.seen).toBe(true);
    expect(s.scope.slip).toBe(c.id);
    expect(s.clock.pace).toBe('action');
    expect(s.clock.paused).toBe(true);
    expect(lapseRefused(s)).toBe('why.contactSlip');
    expect(applyCommand(s, { c: 'contact', answer: 'carryOn' })).toBe(true);
    expect(s.scope.slip).toBe(-1);
    expect(lapseRefused(s)).toBeNull();
    expect(s.tally.contacts).toBe(1);
  });

  it('one seen late (under an hour out) is an incident: an alert, not a report', () => {
    const s = underWay('scope-3');
    part(s, 'sensors').condition = 0;
    const c = contact(s, { range: SEEN.visual * 1000 - 10, speed: 150 });
    steps(s, 2);
    expect(c.seen).toBe(true);
    expect(s.scope.slip).toBe(-1);
    expect(s.alerts.some((a) => a.kind === 'contact')).toBe(true);
  });

  it('closes at their speed less hers; a hard burn and an overburn are faster; burning hard needs the helm', () => {
    const s = underWay('scope-4');
    const c = contact(s, { speed: 150 });
    const slow = ourSpeed(s);
    expect(closing(s, c)).toBe(150 - slow);
    expect(applyCommand(s, { c: 'contact', answer: 'run' })).toBe(false);
    atStation(s, s.people[0]!, 'helm');
    expect(applyCommand(s, { c: 'contact', answer: 'run' })).toBe(true);
    expect(s.flight!.burn).toBe('hard');
    const hard = ourSpeed(s);
    expect(hard).toBeGreaterThan(slow);
    expect(applyCommand(s, { c: 'overburn', on: true })).toBe(false);
    // The overburn is set at the engine board by someone standing there.
    atStation(s, s.people[0]!, 'board');
    expect(applyCommand(s, { c: 'overburn', on: true })).toBe(true);
    expect(ourSpeed(s)).toBeGreaterThan(hard);
    const was = part(s, 'drive').condition;
    steps(s, 10 * MINUTE);
    expect(part(s, 'drive').condition).toBeLessThan(was);
  }, 20000);
});

describe('the chase and who comes alongside (SPEC 10.7, 13.5)', () => {
  it('in the chase\'s range a patrol hails; making way from the helm two minutes after is running: a 3 on the system\'s sheet', () => {
    const s = underWay('chase-1');
    const pol = s.sector.governments[0]!.polity;
    atStation(s, s.people[0]!, 'helm');
    const c = contact(s, { kind: 'patrol', who: `#g${pol}`, polity: pol, cls: 'cutter', range: CHASE.km * 1000 - 10, speed: 101, wants: 'inspect', seen: true, known: true });
    steps(s, 2);
    expect(c.stage).toBe('chase');
    expect(s.alerts.some((a) => a.kind === 'contact')).toBe(true);
    steps(s, CHASE.hailMinutes * MINUTE + 5);
    expect(c.ran).toBe(true);
    expect(c.wants).toBe('arrest');
    expect(s.sheets.some((sh) => sh.charges.some((x) => x.offence === 'ran' && x.severity === 3))).toBe(true);
  });

  it('hove to, pirates come alongside with a demand; paid, they go and she makes way', () => {
    const s = underWay('board-1');
    s.money = 5000;
    atStation(s, s.people[0]!, 'helm');
    const c = contact(s, { range: 2000, seen: true, known: true, stage: 'chase', hailed: s.time });
    s.alerts.push({ id: s.nextId++, kind: 'contact', component: null, room: -1, who: c.id });
    expect(applyCommand(s, { c: 'contact', answer: 'heaveTo' })).toBe(true);
    steps(s, 600);
    expect(s.boarding?.kind).toBe('pirate');
    expect(s.flight!.hove).toBe(true);
    // Nothing but the answer while they are at the lock.
    expect(applyCommand(s, { c: 'pace', pace: 'lapse' })).toBe(false);
    const sum = s.boarding!.sum;
    expect(applyCommand(s, { c: 'board', answer: 'pay' })).toBe(true);
    expect(s.money).toBe(5000 - sum);
    expect(s.tally.spent.pirates).toBe(sum);
    expect(s.boarding).toBeNull();
    expect(trouble(s)).toBeNull();
    expect(s.flight!.hove).toBe(false);
  });

  it('cargo put out of the hatch is lighter, and pirates may stop for it', () => {
    const s = underWay('dump-1');
    s.money = 400;
    s.ship.cargo = [{ good: 'machinery', tons: 10, job: -1, cost: 300 }];
    contact(s, { range: 100_000, seen: true, known: true });
    expect(applyCommand(s, { c: 'dump', who: CAPTAIN, good: 'machinery', tons: 10 })).toBe(true);
    for (let i = 0; i < 40 * MINUTE && s.ship.cargo.length; i++) step(s);
    expect(s.ship.cargo.length).toBe(0);
    expect(trouble(s)).toBeNull();
    expect(s.log.some((l) => l.key === 'log.contact.gone.cargo')).toBe(true);
  }, 20000);

  it('a patrol alongside brings the declaration; clean, they cast off; charges, she is taken in and arrested at their port', () => {
    const s = underWay('patrol-1');
    const pl = s.sector.places[s.flight!.from]!;
    const pol = pl.owner;
    const c = contact(s, { kind: 'patrol', who: `#g${pol}`, polity: pol, cls: 'cutter', range: 10, seen: true, known: true, stage: 'chase', wants: 'inspect', hailed: s.time });
    void c;
    steps(s, 30);
    expect(s.law.inspection?.auth).toMatch(/^s\d+:\d+$/);
    expect(applyCommand(s, { c: 'declare', goods: [], answer: 'comply' })).toBe(true);
    for (let i = 0; i < 20000 && s.law.inspection; i++) step(s);
    expect(s.law.inspection).toBeNull();
    expect(s.flight!.hove).toBe(false);
    expect(s.log.some((l) => l.key === 'log.patrolClean')).toBe(true);
    // Arms against the carry law under way: charged and taken in.
    const t = underWay('patrol-2');
    const p2 = t.sector.places[t.flight!.from]!.owner;
    const carry = t.sector.polities[p2]!.laws.find((l) => l.subject === 'carry');
    if (carry) carry.status = 'none';
    t.people[0]!.gear = [{ kind: 'sidearm', quality: 1 }];
    contact(t, { kind: 'patrol', who: `#g${p2}`, polity: p2, cls: 'cutter', range: 10, seen: true, known: true, stage: 'chase', wants: 'inspect', hailed: t.time });
    steps(t, 30);
    expect(applyCommand(t, { c: 'declare', goods: [], answer: 'comply' })).toBe(true);
    for (let i = 0; i < 20000 && t.law.inspection; i++) step(t);
    expect(t.people[0]!.gear).toEqual([]);
    expect(t.law.escort).not.toBeNull();
    expect(t.flight!.stage).toBe('dock');
    for (let i = 0; i < 200000 && t.flight; i++) step(t);
    expect(t.law.notice?.kind).toBe('arrest');
  }, 20000);
});

describe('text fights (SPEC 15.1)', () => {
  it('sides, rounds, odds shown, wounds on people, and an end that costs or gains; it replays the same', () => {
    const run = () => {
      const s = underWay('fight-1');
      s.money = 3000;
      s.people[0]!.skills.fighting = 3;
      startFight(s, { foe: 'pirate', who: '#o0', where: 'ship', n: 2, quality: 1, contact: -1, loan: -1, polity: -1, sum: 900 });
      expect(s.fight?.stage).toBe('sides');
      expect(applyCommand(s, { c: 'pace', pace: 'lapse' })).toBe(false);
      expect(applyCommand(s, { c: 'fight', side: [] })).toBe(false);
      expect(applyCommand(s, { c: 'fight', side: [CAPTAIN] })).toBe(true);
      const o = fightOdds(s, s.fight!);
      expect(o.press[0]).toBeGreaterThan(o.hit);
      expect(o.fallBack[1]).toBeLessThan(o.hurt);
      for (let k = 0; k < 30 && s.fight?.stage === 'rounds'; k++) applyCommand(s, { c: 'round', choice: 'press' });
      expect(s.fight?.stage).toBe('over');
      expect(['won', 'lost', 'terms']).toContain(s.fight!.result);
      expect(applyCommand(s, { c: 'fightOver' })).toBe(true);
      expect(s.fight).toBeNull();
      return s;
    };
    const a = run();
    expect(hashValue(a)).toBe(hashValue(run()));
    expect(a.tally.fights).toBe(1);
  });

  it('a hand who won\'t fire on the law won\'t stand against it, and takes the captain doing it badly', () => {
    const s = crewed('fight-2', 1);
    const h = s.people.find((p) => p.role === 'crew')!;
    h.crew!.lines = [{ id: 'noFiringOnLaw', polity: -1 }];
    const mood = h.crew!.mood;
    startFight(s, { foe: 'law', who: '#g0', where: 'ship', n: 3, quality: 2, contact: -1, loan: -1, polity: s.sector.governments[0]!.polity, sum: 0 });
    expect(s.fight!.refused.some((r) => r.who === h.id && r.why === 'refuse.law')).toBe(true);
    expect(s.fight!.side).toEqual([CAPTAIN]);
    expect(applyCommand(s, { c: 'fight', side: [CAPTAIN] })).toBe(true);
    expect(h.crew!.mood).toBeLessThan(mood);
  });

  it('the soldier\'s crew hold their nerve longer (content/start.ts EDGES)', () => {
    // Each seed's game is made once and copied for the other background (plain JSON; making one makes its fleet).
    const made: Record<number, string> = {};
    const flee = (bg: 'exSoldier' | 'purser') => {
      let n = 0;
      for (let k = 0; k < 30; k++) {
        const s = JSON.parse((made[k] ??= JSON.stringify(crewed(`nerve-${k}`, 3)))) as GameState;
        s.setup.applicant.background = bg;
        for (const p of s.people) if (p.crew) p.crew.loyalty = 0;
        startFight(s, { foe: 'pirate', who: '#o0', where: 'ship', n: 6, quality: 4, contact: -1, loan: -1, polity: -1, sum: 500 });
        applyCommand(s, { c: 'fight', side: s.fight!.side });
        for (let r = 0; r < 6 && s.fight?.stage === 'rounds'; r++) applyCommand(s, { c: 'round', choice: 'hold' });
        n += s.fight!.fled.length;
      }
      return n;
    };
    expect(flee('exSoldier')).toBeLessThan(flee('purser'));
  }, 120000);
});

describe('gear (SPEC 11.6)', () => {
  it('an outfitter in a port of size 2 and up; arms by the carry rule; a bonus to its skill\'s checks', () => {
    const s = newGame('gear-1');
    goAshore(s);
    const offers = outfitter(s);
    expect(offers.length).toBeGreaterThan(0);
    expect(againstLaw('longGun', 'concealed')).toBe(true);
    expect(againstLaw('sidearm', 'concealed')).toBe(false);
    expect(againstLaw('sidearm', 'none')).toBe(true);
    expect(againstLaw('blade', 'none')).toBe(false);
    const me = s.people[0]!;
    const before = repairChance(s, me, 'drive');
    const money = s.money;
    expect(applyCommand(s, { c: 'gear', who: CAPTAIN, kind: 'toolRoll', quality: 1 })).toBe(true);
    expect(s.money).toBe(money - 250);
    expect(gearBonus(me, 'mechanics')).toBe(10);
    expect(repairChance(s, me, 'drive')).toBe(Math.min(95, before + 10));
    expect(applyCommand(s, { c: 'gear', who: CAPTAIN, kind: 'toolRoll', quality: 1 })).toBe(false);
  });
});

describe('crew in hazards (SPEC 9.4, 8.8)', () => {
  it('a hand in thin air gets out to a room with air, and shuts the door behind if nobody is left inside', () => {
    const s = crewed('flee-1', 1);
    const from = s.ship.docked!;
    s.ship.docked = null;
    s.flights = 5;
    s.flight = { from, to: s.first!.job.to, done: 1000, need: 1e15, faultAt: -1, burn: 'cruise', stage: 'way', stageLeft: 0, left: 0, deadhead: false, hove: false, overburn: false };
    s.scope.next = 1e15;
    s.nextEvent = 1e15;
    const plan = getPlan(s.ship.plan);
    const room = plan.rooms.findIndex((r) => r.kind === 'engine');
    const h = s.people.find((p) => p.role === 'crew')!;
    const r = plan.rooms[room]!;
    let spot = null;
    for (let y = r.y; y < r.y + r.h && !spot; y++) for (let x = r.x; x < r.x + r.w && !spot; x++) if (plan.walkable[(r.deck * plan.h + y) * plan.w + x] && plan.fixtureOn[(r.deck * plan.h + y) * plan.w + x]! < 0) spot = { deck: r.deck, x, y };
    h.at = spot!;
    h.path = [];
    h.task = null;
    s.air[room] = 10 * AIR_POINT;
    s.vents = [room];
    for (let i = 0; i < 3000 && !s.log.some((l) => l.key === 'log.shutBehind'); i++) step(s);
    expect(s.log.some((l) => l.key === 'log.fleeAir')).toBe(true);
    expect(plan.roomOf[(h.at.deck * plan.h + h.at.y) * plan.w + h.at.x]).not.toBe(room);
    for (let i = 0; i < 600; i++) step(s);
    expect(s.doors.length).toBeGreaterThan(0);
  }, 20000);
});

describe('the file closed (M4b\'s fixes)', () => {
  it('the epitaph\'s first line tells the life, not the death again; the date mid-sentence is lower case', () => {
    const s = newGame('end-1');
    s.ending = { kind: 'dead', t: s.time, flyOn: false, by: 'vacuum' };
    const first = epitaph(s)[0]!;
    expect(first.key).toBe('epitaph.obit.dead');
    expect(say(first.key, first.slots)).not.toMatch(/died aboard/);
    expect(say('end.dead.text', { date: 'Day 2, month 1, year 200', cause: 'x', lender: 'L' })).toMatch(/^On day 2/);
  });

  it('the scope pings what it sees (SPEC 18.5)', () => {
    const s = underWay('ping-1');
    const plan = getPlan(s.ship.plan);
    expect(hear(s, plan).ping).toBe(0);
    contact(s, { seen: true, range: SPEED.eye * 500 });
    expect(hear(s, plan).ping).toBeGreaterThan(0);
  });

  it('nobody on the scope on the first trip, and none in port', () => {
    const s = newGame('first-scope');
    expect(s.scope).toEqual({ contacts: [], slip: -1, next: 0 });
    expect(standing(s, 'g0')).toBe(0);
  });
});
