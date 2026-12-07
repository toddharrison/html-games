// Crew (SPEC 12, 9.4, 10.3-10.6, 11.2-11.3): hands drawn from the sector with books and pasts from the
// chronicle, hiring and signing off, wages and shares, mood and quitting, fatigue and experience, the repair
// check, initiative and refusal, the rota, talks, banter, and saves.

import { describe, expect, it } from 'vitest';
import { BANTER_LINES } from '../src/content/banter.ts';
import { LINE_IDS, PAST_IDS, PAY, TALK, TRAITS, TRAIT_IDS, WANT_IDS, LOOK } from '../src/content/crew.ts';
import { denied } from '../src/content/deny.ts';
import { TEXT } from '../src/content/text/text.ts';
import { DAY, DAYS_PER_MONTH, HOUR } from '../src/content/tuning.ts';
import { applyCommand } from '../src/sim/commands.ts';
import { bodyStep, fatigueOf, FATIGUE_POINT, levelHours, skillOf } from '../src/sim/body.ts';
import { askFor, berthSpots, bestTwo, crewOf, makeHall, wantMet } from '../src/sim/crew.ts';
import { hashValue } from '../src/sim/hash.ts';
import { crewDay } from '../src/sim/mood.ts';
import { CAPTAIN, SCHEMA, newGame } from '../src/sim/newGame.ts';
import { bridgeEmpty, fillWatchBill, planHours, seatFor, shortOfSleep } from '../src/sim/planner.ts';
import { getPlan } from '../src/sim/plans.ts';
import { decodeSave, encodeSave } from '../src/sim/save.ts';
import { part } from '../src/sim/ship.ts';
import type { GameState, Person } from '../src/sim/state.ts';
import { step } from '../src/sim/step.ts';
import { nextHidden, readyToTell, reveal, talkRefused, telling, toldOf } from '../src/sim/talk.ts';
import { destinations, repairChance, taskProgress } from '../src/sim/tasks.ts';
import { crewPayday } from '../src/sim/wages.ts';
import { crewed, goAshore, quietShip, settleBerth } from './helpers.ts';

const hand = (s: GameState, i = 0): Person => crewOf(s)[i]!;
const runUntil = (s: GameState, done: () => boolean, max = 200000) => {
  for (let i = 0; i < max && !done(); i++) step(s);
};
const sitAtTable = (s: GameState) => {
  applyCommand(s, { c: 'man', who: CAPTAIN, station: 'table' });
  runUntil(s, () => s.people[0]!.task?.kind === 'man' && s.people[0]!.task.doing === true);
};

describe('crew as data (SPEC 12.2)', () => {
  it('has the starter sets, each trait read by two systems or more, and words for every part', () => {
    expect(TRAIT_IDS.length).toBe(24);
    expect(LINE_IDS.length).toBe(8);
    expect(PAST_IDS.length).toBe(12);
    expect(WANT_IDS.length).toBe(10);
    for (const t of TRAIT_IDS) {
      expect(Object.keys(TRAITS[t]).length, t).toBeGreaterThanOrEqual(2);
      for (const k of ['', '.seems', '.told']) expect(TEXT[`trait.${t}${k}`], `trait.${t}${k}`).toBeDefined();
    }
    for (const l of LINE_IDS) for (const k of ['told', 'said']) expect(TEXT[`line.${l}.${k}`]).toBeDefined();
    for (const p of PAST_IDS) for (const k of [`past.${p}.told`, `pastSelf.${p}`]) expect(TEXT[k], k).toBeDefined();
    for (const w of WANT_IDS) expect(TEXT[`want.${w}.told`]).toBeDefined();
    for (const [part, n] of Object.entries(LOOK)) for (let i = 0; i < n; i++) expect(TEXT[`look.${part}.${i}`], `look.${part}.${i}`).toBeDefined();
  });

  it('has about 150 lines of banter, each with words', () => {
    expect(BANTER_LINES.length).toBe(150);
    for (const l of BANTER_LINES) expect(TEXT[`banter.${l.id}`], l.id).toBeDefined();
  });
});

describe('hands from the sector (SPEC 12.1, 12.5)', () => {
  const s = newGame('hall-1');
  it('the hall has 1-6 books at the start port, named in a tongue of the sector, with real pasts and books', () => {
    expect(s.hall.length).toBeGreaterThanOrEqual(1);
    expect(s.hall.length).toBeLessThanOrEqual(6);
    const year = s.sector.year;
    const all = [...s.hall];
    for (let i = 0; i < 30; i++) {
      makeHall(s, true);
      all.push(...s.hall);
    }
    for (const h of all) {
      expect(h.given.length).toBeGreaterThan(0);
      expect(denied(`${h.given} ${h.family}`)).toBe(false);
      expect(h.past.entry).toBeGreaterThanOrEqual(0);
      expect(h.past.entry).toBeLessThan(s.sector.chronicle.length);
      for (const v of Object.values(h.past.slots)) if (typeof v === 'string' && v.startsWith('#')) expect(v).toMatch(/^#[plgosybcw]\d+$/);
      expect(h.book.lines.length).toBeGreaterThan(0);
      for (const l of h.book.lines) {
        expect(l.from, JSON.stringify(l)).toBeLessThanOrEqual(l.to);
        expect(l.to).toBeLessThanOrEqual(year);
        expect(l.from).toBeGreaterThanOrEqual(year - h.age + 16);
      }
      // SPEC 12.4 (tuning): 300 + 150 x the two best skills, moved by temperament.
      const plain = 300 + 150 * bestTwo(h.skills);
      expect(h.wage).toBeGreaterThan(plain * 0.6);
      expect(h.wage).toBeLessThan(plain * 1.4);
      expect(h.share).toBeGreaterThanOrEqual(PAY.shareLeast);
      expect(h.share).toBeLessThanOrEqual(PAY.shareMost);
    }
  });

  it('asks more of a captain with a bad name as an employer (SPEC 7.5)', () => {
    const h = s.hall[0]!;
    const was = askFor(s, h.skills, h.traits).wage;
    s.employer = -50;
    expect(askFor(s, h.skills, h.traits).wage).toBeGreaterThan(was);
    s.employer = 0;
  });
});

describe('signing on and off (SPEC 12.5)', () => {
  it('needs the captain ashore and a berth; the book gains a line and the hand a place in the sector', () => {
    const s = newGame('hire-1');
    expect(applyCommand(s, { c: 'hire', hand: s.hall[0]!.id, terms: 'wage' })).toBe(false);
    goAshore(s);
    while (s.hall.length < 7) s.hall.push(...s.hall.slice(0, 1).map(() => ({ ...s.hall[0]!, id: s.nextId++ })));
    const spots = berthSpots(getPlan('dray')).length;
    expect(spots).toBe(5);
    for (let i = 0; i < 5; i++) expect(applyCommand(s, { c: 'hire', hand: s.hall[0]!.id, terms: 'wage' })).toBe(true);
    expect(applyCommand(s, { c: 'hire', hand: s.hall[0]!.id, terms: 'wage' })).toBe(false);
    const p = hand(s);
    expect(s.sector.people[p.note]!.given).toBeTruthy();
    expect(s.sector.chronicle.some((e) => e.kind === 'signedOn' && e.refs.includes(`#p${p.note}`))).toBe(true);
    expect(p.crew!.book.lines[p.crew!.book.lines.length - 1]).toMatchObject({ ship: s.ship.note, to: -1 });
    expect(new Set(crewOf(s).map((q) => `${q.crew!.berth.station}/${q.crew!.berth.spot}`)).size).toBe(5);
    expect(s.tally.hired).toBe(5);
  });

  it('a share or a wage: the terms they don\'t prefer cost more', () => {
    const a = crewed('terms-1', 0);
    const h = a.hall[0]!;
    const other = h.prefers === 'wage' ? 'share' : 'wage';
    expect(applyCommand(a, { c: 'hire', hand: h.id, terms: other })).toBe(true);
    const c = hand(a).crew!;
    if (other === 'wage') expect(c.wage).toBeGreaterThan(h.wage);
    else expect(c.share).toBeGreaterThanOrEqual(h.share);
  });

  it('haggling is a Talking check, once a hand', () => {
    const s = crewed('haggle-1', 0);
    const h = s.hall[0]!;
    const was = h.wage;
    expect(applyCommand(s, { c: 'haggle', hand: h.id })).toBe(true);
    expect(applyCommand(s, { c: 'haggle', hand: h.id })).toBe(false);
    expect(h.wage === was || h.wage < was).toBe(true);
  });

  it('signing off: paid up, the captain\'s letter in the book, kept in the sector, offered again at that port', () => {
    const s = crewed('fire-1', 2);
    const p = hand(s);
    p.crew!.owed = 300;
    const money = s.money;
    expect(applyCommand(s, { c: 'discharge', who: p.id, letter: 'generous' })).toBe(true);
    expect(s.money).toBe(money - 300);
    expect(crewOf(s).length).toBe(1);
    const f = s.former.find((x) => x.hand.note === p.note)!;
    expect(f.place).toBe(s.ship.docked);
    expect(f.hand.book.refs[f.hand.book.refs.length - 1]).toMatchObject({ kind: 'generous', ship: s.ship.note });
    expect(f.hand.book.lines[f.hand.book.lines.length - 1]!.to).toBeGreaterThan(0);
    s.hall = [];
    makeHall(s, true);
    if (!f.grudge) expect(s.hall.some((h) => h.note === p.note)).toBe(true);
    expect(s.tally.fired).toBe(1);
  });

  it('a hand at the end of their tether leaves at the next port, saying why; a friend goes too', () => {
    const s = crewed('quit-1', 2);
    const [a, b] = crewOf(s) as [Person, Person];
    a.crew!.mood = 5;
    a.crew!.loyalty = 10;
    b.crew!.loyalty = 20;
    s.bonds[0]!.n = 80;
    crewDay(s);
    expect(a.crew!.leaving).toBe('quit.mood');
    s.flights = 5;
    // Nothing on the scope (M4b): this is about the crew.
    s.scope.next = 1e15;
    applyCommand(s, { c: 'depart', who: CAPTAIN, to: destinations(s)[0]! });
    runUntil(s, () => s.flight !== null);
    applyCommand(s, { c: 'pace', pace: 'lapse' });
    runUntil(s, () => s.ship.docked !== null && s.flight === null && s.tally.trips === 1, 400000);
    expect(crewOf(s).length).toBe(0);
    expect(s.log.some((l) => l.key === 'log.quit')).toBe(true);
    expect(s.tally.quit).toBe(2);
  }, 20000);

  it('a want come true is leaving content', () => {
    const s = crewed('want-1', 1);
    const c = hand(s).crew!;
    c.want = { id: 'bar', sum: 1000, place: -1, person: -1, skill: '' };
    c.saved = 1200;
    expect(wantMet(s, hand(s))).toBe(true);
    crewDay(s);
    expect(c.leaving).toBe('quit.content');
  });
});

describe('pay (SPEC 12.4)', () => {
  it('wages fall due on the 1st; packets are paid at the mess table; a payday missed costs mood and loyalty', () => {
    const s = crewed('pay-1', 2);
    const [a, b] = crewOf(s) as [Person, Person];
    s.time += 40 * DAY;
    crewPayday(s);
    expect(a.crew!.owed).toBe(a.crew!.wage);
    expect(applyCommand(s, { c: 'payCrew', who: a.id })).toBe(false);
    sitAtTable(s);
    const money = s.money;
    const moodB = b.crew!.mood;
    expect(applyCommand(s, { c: 'payCrew', who: a.id })).toBe(true);
    expect(s.money).toBe(money - a.crew!.wage);
    expect(a.crew!.owed).toBe(0);
    expect(b.crew!.mood).toBeLessThan(moodB);
    expect(s.tally.spent.wages).toBe(a.crew!.wage);
    const was = { mood: b.crew!.mood, loyalty: b.crew!.loyalty };
    s.time += DAYS_PER_MONTH * DAY;
    crewPayday(s);
    expect(b.crew!.missed).toBe(1);
    expect(b.crew!.mood).toBeLessThan(was.mood);
    expect(b.crew!.loyalty).toBeLessThan(was.loyalty);
    expect(b.crew!.owed).toBe(2 * b.crew!.wage);
  });

  it('shares come out of every job\'s pay as it comes in', () => {
    const s = quietShip(crewed('share-3', 1, 'share'));
    const c = hand(s).crew!;
    expect(c.terms).toBe('share');
    // The first contract, and whatever on the board goes the same way, signed for ashore at the far end.
    const to = s.first!.job.to;
    s.flights = 5;
    for (const j of s.board.filter((x) => x.to === to)) applyCommand(s, { c: 'take', job: j.id });
    expect(applyCommand(s, { c: 'depart', who: CAPTAIN, to })).toBe(true);
    runUntil(s, () => s.flight !== null);
    // No event on the way to stop the clock; whatever waits at the berth is answered.
    s.nextEvent = 1e15;
    applyCommand(s, { c: 'pace', pace: 'lapse' });
    runUntil(s, () => s.ship.docked === to && s.flight === null, 600000);
    settleBerth(s);
    goAshore(s);
    step(s);
    expect(s.first!.handed).toBe(true);
    // Each job's share is rounded down as it is paid, so the sum is within a mark a job of the share of the whole.
    const whole = Math.floor(((s.tally.earned.haul + s.tally.earned.courier + s.tally.earned.fare) * c.share) / 100);
    expect(s.tally.spent.shares).toBeLessThanOrEqual(whole);
    expect(s.tally.spent.shares).toBeGreaterThan(whole - 6);
    expect(c.saved).toBeGreaterThan(0);
  }, 20000);
});

describe('the body (SPEC 10.6, 11.3)', () => {
  it('fatigue rises 4 an hour awake and falls 8 asleep; tired costs a level; at 100 they drop', () => {
    const s = crewed('tired-1', 1);
    const plan = getPlan('dray');
    s.ship.docked = null;
    s.flight = { from: 0, to: 0, done: 0, need: 1e12, faultAt: -1, burn: 'cruise', stage: 'way', stageLeft: 0, left: 0, deadhead: true, hove: false, overburn: false };
    const p = hand(s);
    p.task = null;
    bodyStep(s, plan, HOUR);
    expect(fatigueOf(p)).toBe(4);
    p.fatigue = 70 * FATIGUE_POINT;
    const best = Object.entries(p.skills).sort((x, y) => y[1] - x[1])[0]!;
    expect(skillOf(p, best[0] as 'piloting')).toBe(Math.max(0, best[1] - 1));
    p.fatigue = 99 * FATIGUE_POINT;
    bodyStep(s, plan, HOUR);
    expect(p.dozing).toBe(true);
    p.dozing = false;
    p.fatigue = 50 * FATIGUE_POINT;
    p.task = { kind: 'man', station: p.crew!.berth.station, spot: p.crew!.berth.spot, doing: true };
    bodyStep(s, plan, HOUR);
    expect(fatigueOf(p)).toBe(42);
  });

  it('experience by the hour at a station; a level costs more than the last', () => {
    const s = newGame('learn-1');
    const plan = getPlan('dray');
    s.ship.docked = null;
    s.flight = { from: 0, to: 0, done: 0, need: 1e12, faultAt: -1, burn: 'cruise', stage: 'way', stageLeft: 0, left: 0, deadhead: true, hove: false, overburn: false };
    const me = s.people[0]!;
    me.task = { kind: 'man', station: 'helm', doing: true };
    const lvl = me.skills.piloting;
    bodyStep(s, plan, HOUR);
    expect(me.xp.piloting).toBe(HOUR);
    expect(levelHours(2)).toBeGreaterThan(levelHours(1));
    // A working hand reaches 3 in about six months of 8 h days (SPEC 11.3).
    expect(levelHours(2) / 8).toBeGreaterThan(150);
    expect(levelHours(2) / 8).toBeLessThan(210);
    me.xp.piloting = levelHours(lvl) * HOUR - 10;
    bodyStep(s, plan, 10);
    expect(me.skills.piloting).toBe(lvl + 1);
  });
});

describe('the repair check (SPEC 11.2)', () => {
  it('Mechanics against the fault, tiredness, and a second pair of hands', () => {
    const s = crewed('check-1', 1);
    part(s, 'drive').fault = { kind: 'coolantLine', fixture: 'drive', at: -1, age: 0, done: 0, need: 6000, shut: false, back: false };
    const me = s.people[0]!;
    me.skills.mechanics = 3;
    expect(repairChance(s, me, 'drive')).toBe(90);
    me.fatigue = 75 * FATIGUE_POINT;
    expect(repairChance(s, me, 'drive')).toBe(70);
    const p = hand(s);
    p.task = { kind: 'repair', component: 'drive', at: { ...p.at }, out: false, doing: true };
    expect(repairChance(s, me, 'drive')).toBe(80);
  });
});

describe('orders, posts, initiative, refusal (SPEC 9.4)', () => {
  it('a hand in their trade goes to a fault unasked, a dutiful one sooner than a lazy one', () => {
    const times: Record<string, number> = {};
    for (const trait of ['dutiful', 'steady'] as const) {
      const s = crewed('init-1', 1);
      const p = hand(s);
      p.skills.mechanics = 3;
      p.crew!.traits = [trait];
      applyCommand(s, { c: 'depart', who: CAPTAIN, to: destinations(s)[0]! });
      runUntil(s, () => s.flight !== null);
      applyCommand(s, { c: 'pace', pace: 'lapse' });
      runUntil(s, () => s.alerts.length > 0, 400000);
      applyCommand(s, { c: 'pause', on: false });
      const t0 = s.time;
      runUntil(s, () => p.task?.kind === 'repair', 5000);
      expect(p.task?.kind).toBe('repair');
      times[trait] = s.time - t0;
    }
    expect(times.dutiful!).toBeLessThan(times.steady!);
  }, 20000);

  it('an order holds; standing down sends them back to their post', () => {
    const s = crewed('order-1', 1);
    const p = hand(s);
    runUntil(s, () => p.task?.kind === 'man' && p.task.doing === true, 5000);
    expect(p.task).toMatchObject({ kind: 'man', station: p.crew!.post });
    expect(applyCommand(s, { c: 'man', who: p.id, station: 'desk' })).toBe(true);
    runUntil(s, () => p.task?.kind === 'man' && p.task.doing === true, 5000);
    expect(p.task).toMatchObject({ station: 'desk', ordered: true });
    applyCommand(s, { c: 'standDown', who: p.id });
    runUntil(s, () => p.task?.kind === 'man' && p.task.doing === true, 5000);
    expect(p.task).toMatchObject({ station: p.crew!.post });
  });

  it('refuses an order when mood and loyalty are low, and says why', () => {
    const s = crewed('refuse-1', 1);
    const p = hand(s);
    p.crew!.mood = 5;
    p.crew!.loyalty = 5;
    const was = JSON.stringify(p.task);
    expect(applyCommand(s, { c: 'man', who: p.id, station: 'desk' })).toBe(true);
    expect(JSON.stringify(p.task)).toBe(was);
    expect(s.log.slice(-2).map((l) => l.key)).toContain('log.refused');
  });
});

describe('the watch bill with crew (SPEC 10.3, 10.5)', () => {
  it('a fair rota: the helm every hour, 8 h sleep a day each, meals at the table', () => {
    for (const n of [1, 2, 3, 5]) {
      const s = crewed(`rota-${n}`, n);
      for (const h of [24, 72, 200]) {
        const rows = fillWatchBill(s, h);
        expect(rows.length).toBe(n + 1);
        expect(rows[0]!.who).toBe(CAPTAIN);
        for (const r of rows) {
          expect(planHours(r.blocks)).toBe(h);
          expect(shortOfSleep(r.blocks)).toEqual([]);
        }
        expect(bridgeEmpty(rows, h)).toBe(0);
      }
    }
  });

  it('plays: crew go to their blocks in lapse; the plan can be overridden per hand', () => {
    const s = crewed('bill-1', 2);
    applyCommand(s, { c: 'depart', who: CAPTAIN, to: destinations(s)[0]! });
    runUntil(s, () => s.flight !== null);
    const rows = fillWatchBill(s, 12);
    const p = hand(s);
    expect(applyCommand(s, { c: 'plan', blocks: rows[0]!.blocks, rows: [{ who: p.id, blocks: [{ act: 'accounts', hours: 12 }] }] })).toBe(false);
    expect(applyCommand(s, { c: 'plan', blocks: rows[0]!.blocks, rows: [{ who: p.id, blocks: [{ act: 'engine', hours: 12 }] }] })).toBe(true);
    applyCommand(s, { c: 'pace', pace: 'lapse' });
    runUntil(s, () => p.task?.kind === 'man' && p.task.station === 'engine' && p.task.doing === true, 2000);
    expect(p.task).toMatchObject({ station: 'engine', doing: true });
  });
});

describe('talks (SPEC 12.3)', () => {
  it('both sit at the table with a bar filling over them; the slip says what was said, and it is known by then', () => {
    const s = crewed('talk-1', 1);
    const p = hand(s);
    p.crew!.hired = s.time - 3 * DAY;
    expect(applyCommand(s, { c: 'talk', who: p.id })).toBe(true);
    expect(taskProgress(s, p)).toBeNull();
    const known = p.crew!.known.length;
    runUntil(s, () => (s.talking?.since ?? -1) > 0, 20000);
    // Seated: the same bar over each of them, part filled.
    const me = s.people.find((q) => q.id === CAPTAIN)!;
    expect(taskProgress(s, p)).toBeGreaterThan(0);
    expect(taskProgress(s, me)).toBe(taskProgress(s, p));
    expect(p.crew!.known.length).toBe(known);
    runUntil(s, () => s.event !== null, 20000);
    expect(s.event?.id).toBe('talk');
    // The listening was the sit: what the slip says is already in her head.
    expect(p.crew!.known.length).toBe(known + 1);
    expect(p.crew!.opened).toBe(s.time);
    expect(String(s.event!.slots.mateTold)).not.toBe('@talk.notYet');
    const loyal = p.crew!.loyalty;
    expect(TEXT['ev.talk.listen']).toBe('Leave it there');
    expect(applyCommand(s, { c: 'choose', choice: 0 })).toBe(true);
    expect(p.crew!.known.length).toBe(known + 1);
    expect(p.crew!.loyalty).toBe(loyal + 5);
  });

  it('opening up takes time: nothing in the first days aboard, and days between one thing told and the next (the user, 2026-12-05)', () => {
    const s = crewed('talk-2', 1);
    const p = hand(s);
    const c = p.crew!;
    s.time = 40 * DAY;
    c.hired = s.time;
    expect(nextHidden(p)).not.toBeNull();
    expect(readyToTell(s, p)).toBe(false);
    expect(telling(s, p)).toBe('notYet');
    expect(toldOf(s, p, telling(s, p)).key).toBe('talk.notYet');
    const known = c.known.length;
    reveal(s, p);
    expect(c.known.length).toBe(known);
    s.time += TALK.aboardDays * DAY;
    expect(readyToTell(s, p)).toBe(true);
    reveal(s, p);
    expect(c.known.length).toBe(known + 1);
    // Told once: the first rest before the next, and a longer one after that.
    expect(telling(s, p)).toBe('notYet');
    s.time += TALK.restDays[0]! * DAY - 1;
    expect(readyToTell(s, p)).toBe(false);
    s.time += 1;
    expect(readyToTell(s, p)).toBe(true);
    reveal(s, p);
    expect(c.known.length).toBe(known + 2);
    s.time += TALK.restDays[0]! * DAY;
    expect(readyToTell(s, p)).toBe(false);
    // Loyal, they come round a third sooner.
    s.time = c.opened + Math.ceil((TALK.restDays[1]! * 2) / 3) * DAY;
    expect(readyToTell(s, p)).toBe(false);
    c.loyalty = TALK.warm;
    expect(readyToTell(s, p)).toBe(true);
    expect(TEXT['talk.notYet']).toBeTruthy();
  });

  it('one talk a day with each, in port as under way', () => {
    const s = crewed('talk-3', 1);
    const p = hand(s);
    expect(s.ship.docked).not.toBeNull();
    expect(talkRefused(s, p.id)).toBeNull();
    p.crew!.talked = s.time;
    expect(talkRefused(s, p.id)).toBe('why.talkedToday');
    expect(applyCommand(s, { c: 'talk', who: p.id })).toBe(false);
    s.time += TALK.everyDays * DAY;
    expect(talkRefused(s, p.id)).toBeNull();
  });
});

describe('meals and planned talks (SPEC 12.3, 10.3)', () => {
  it('seats at the mess table follow bonds: beside a friend, across the table from friction', () => {
    const s = crewed('seat-1', 2);
    const plan = getPlan('dray');
    const [a, b] = crewOf(s) as [Person, Person];
    a.task = { kind: 'man', station: 'table', spot: 0, doing: true };
    s.bonds[0]!.n = -60;
    const away = seatFor(s, plan, b)!;
    expect(away.station === 'counter' || (away.station === 'table' && away.spot !== 1)).toBe(true);
    s.bonds[0]!.n = 60;
    const seat = seatFor(s, plan, b)!;
    expect(seat.station).toBe('table');
    expect(seat.spot).toBe(1);
  });

  it('a talk in the watch bill is had quietly in lapse: something told, loyalty up', () => {
    const s = crewed('quiet-1', 1);
    const p = hand(s);
    p.crew!.hired = s.time - 3 * DAY;
    applyCommand(s, { c: 'depart', who: CAPTAIN, to: destinations(s)[0]! });
    runUntil(s, () => s.flight !== null);
    const known = p.crew!.known.length;
    const loyal = p.crew!.loyalty;
    expect(applyCommand(s, { c: 'plan', blocks: [{ act: 'talk', hours: 1, with: p.id }, { act: 'helm', hours: 4 }] })).toBe(true);
    applyCommand(s, { c: 'pace', pace: 'lapse' });
    runUntil(s, () => s.log.some((l) => l.key === 'log.talkedQuietly'), 400);
    expect(p.crew!.known.length).toBe(known + 1);
    expect(p.crew!.loyalty).toBe(loyal + 5);
  });
});

describe('banter (SPEC 12.6)', () => {
  it('rolls only the banter stream and changes nothing the sim reads', () => {
    const a = crewed('banter-1', 2);
    const b = crewed('banter-1', 2);
    applyCommand(a, { c: 'depart', who: CAPTAIN, to: destinations(a)[0]! });
    applyCommand(b, { c: 'depart', who: CAPTAIN, to: destinations(b)[0]! });
    for (let i = 0; i < 3000; i++) {
      step(a);
      step(b);
    }
    expect(hashValue(a)).toBe(hashValue(b));
    expect(a.said.length).toBeGreaterThan(0);
  });
});

describe('saves with crew', () => {
  it('schema 23; a crewed run round-trips', () => {
    expect(SCHEMA).toBe(28);
    const s = crewed('save-crew', 2);
    const back = decodeSave(encodeSave(s, [], '0.1.0'));
    expect(back.ok && hashValue(back.state)).toBe(hashValue(s));
  });
});
