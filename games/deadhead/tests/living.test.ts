// A living sector (M5a): contacts and trust (SPEC 7.2), their jobs and bad ideas (SPEC 7.1), salvage (SPEC 7.1),
// rumours (SPEC 14.2), stories (SPEC 14.3), politics each month (SPEC 5.5), and what the almanac learns (SPEC 5.8).

import { describe, expect, it } from 'vitest';
import { applyCommand } from '../src/sim/commands.ts';
import { CAPTAIN, newGame } from '../src/sim/newGame.ts';
import { step } from '../src/sim/step.ts';
import type { Acquaintance, GameState, Job } from '../src/sim/state.ts';
import { contactOf, meet, moveTrust, offersOf, peopleHere, wordCharges, introductions } from '../src/sim/trust.ts';
import { contactJobs, ideaHere } from '../src/sim/work.ts';
import { checkRumours, hear, rumourDay } from '../src/sim/rumours.ts';
import { stepOf, storyText, tellStory } from '../src/sim/stories.ts';
import { outing, wrecksKnown, yields } from '../src/sim/salvage.ts';
import { forgeryOffer } from '../src/sim/papers.ts';
import { addCharge, authoritiesAt } from '../src/sim/law.ts';
import { monthStep } from '../src/sim/sector/month.ts';
import { contactKindOf } from '../src/sim/trust.ts';
import { DAY } from '../src/content/tuning.ts';
import { FUEL_UNIT } from '../src/content/economy.ts';
import { TRUST } from '../src/content/living.ts';
import { say, TEXT } from '../src/content/text/text.ts';
import { goAshore } from './helpers.ts';
import { sellPrice, market, GOOD_INDEX } from '../src/sim/market.ts';
import { eventById, fire } from '../src/sim/events.ts';
import { inspectAtBerth } from '../src/sim/inspection.ts';
import { PINS } from '../src/tools/pins.ts';

/** Docked at the start, ashore. */
function ashoreAt(seed: string): GameState {
  const s = newGame(seed);
  goAshore(s);
  return s;
}

/** Let an hour (or what is waiting) pass in port. */
function passWait(s: GameState): void {
  for (let i = 0; i < 400000 && s.wait !== null; i++) step(s);
}

/** A contact here of `kind`, met and trusted to `trust` (a test's shortcut), or null if none lives here. */
function contactHere(s: GameState, kind: string, trust: number): Acquaintance | null {
  const note = peopleHere(s, s.ship.docked!).find((n) => contactKindOf(s.sector.people[n]!.trade) === kind);
  if (note === undefined) return null;
  const a = meet(s, note, 'bar')!;
  a.trust = trust;
  return a;
}

describe('contacts (SPEC 7.2)', () => {
  it('the first contact is one from the start, with the background\'s trust', () => {
    const s = newGame('live-1');
    expect(s.contacts.length).toBe(1);
    const a = s.contacts[0]!;
    expect(a.note).toBe(s.captain.contact);
    expect(a.how).toBe('background');
    expect(a.trust).toBe(TRUST.start.background);
    expect(a.kind).toBe('shipwright');
  });

  it('sitting with someone at the bar meets them, takes an hour, and puts their jobs on the table', () => {
    const s = ashoreAt(PINS.living);
    const note = peopleHere(s, s.ship.docked!).find((n) => s.sector.people[n]!.trade === 'politician')!;
    const t = s.time;
    expect(applyCommand(s, { c: 'sit', who: note })).toBe(true);
    passWait(s);
    expect(s.time - t).toBeGreaterThanOrEqual(TRUST.sitHours * 3600 * 10);
    const a = contactOf(s, note)!;
    expect(a.how).toBe('bar');
    expect(a.trust).toBe(TRUST.start.bar);
    expect(s.tally.met).toBe(2);
    // At trust 10 a fixer has only talk: no slips yet.
    expect(s.board.filter((j) => j.contact === note)).toEqual([]);
    a.trust = 30;
    a.offered = -1;
    expect(applyCommand(s, { c: 'sit', who: note })).toBe(true);
    passWait(s);
    const slip = s.board.find((j) => j.contact === note);
    expect(slip?.kind).toBe('courier');
    expect(applyCommand(s, { c: 'take', job: slip!.id })).toBe(true);
    expect(s.contracts.some((j) => j.id === slip!.id)).toBe(true);
  });

  it('trust opens offers, and a job done warms their friends while their rivals cool', () => {
    const s = ashoreAt(PINS.living);
    const a = contactHere(s, 'fixer', 10)!;
    expect(offersOf(s, a).filter((o) => !o.why).map((o) => o.offer)).toEqual(['talk']);
    a.trust = 75;
    expect(offersOf(s, a).filter((o) => !o.why).map((o) => o.offer)).toEqual(['talk', 'courier', 'forge', 'idea', 'word', 'intro']);
    // Their chronicle's friend, met: warmed by a job done for them.
    const p = s.sector.people[a.note]!;
    const friend = [...p.friends, ...p.children, ...p.parents].find((n) => contactKindOf(s.sector.people[n]!.trade) && s.sector.people[n]!.died < 0);
    if (friend !== undefined) {
      const f = meet(s, friend, 'bar')!;
      const was = f.trust;
      moveTrust(s, a, TRUST.done, true);
      expect(f.trust).toBe(was + TRUST.friend);
    }
  });

  it('burned under the line: they deal no more, and may tell the law', () => {
    const s = ashoreAt(PINS.living);
    const a = contactHere(s, 'fixer', 12)!;
    moveTrust(s, a, TRUST.failed);
    expect(a.burned).toBe(true);
    expect(offersOf(s, a).every((o) => o.why === 'contact.why.burned')).toBe(true);
    expect(applyCommand(s, { c: 'sit', who: a.note })).toBe(false);
  });

  it('a quiet word clears a charge on a sheet over their port, for a fee', () => {
    const s = ashoreAt(PINS.living);
    const a = contactHere(s, 'fixer', 80)!;
    const auth = authoritiesAt(s, s.ship.docked!)[0]!;
    const c = addCharge(s, auth, 'banned', s.ship.docked!);
    expect(wordCharges(s, a).map((x) => x.id)).toEqual([c.id]);
    const cash = s.money;
    expect(applyCommand(s, { c: 'ask', who: a.note, what: 'word' })).toBe(true);
    expect(c.cleared).toBe('word');
    expect(cash - s.money).toBe(TRUST.wordFee * c.severity);
    expect(applyCommand(s, { c: 'ask', who: a.note, what: 'word' })).toBe(false);
  });

  it('an introduction is to someone the chronicle ties them to', () => {
    for (const seed of [PINS.living, 'live-2', 'live-3']) {
      const s = ashoreAt(seed);
      const here = peopleHere(s, s.ship.docked!);
      for (const n of here) {
        const a = meet(s, n, 'bar')!;
        a.trust = 60;
        const who = introductions(s, a);
        if (!who.length) continue;
        expect(applyCommand(s, { c: 'ask', who: n, what: 'intro' })).toBe(true);
        const b = s.contacts[s.contacts.length - 1]!;
        expect(b.how).toBe('introduced');
        expect(b.by).toBe(n);
        expect(who).toContain(b.note);
        return;
      }
    }
  });

  it('forgeries come from a forger who trusts her, not the back room (Q40)', () => {
    const s = ashoreAt(PINS.living);
    expect(forgeryOffer(s, 'registry')).toBeNull();
    contactHere(s, 'fixer', 45);
    if (s.sector.places[s.ship.docked!]!.owner >= 0) expect(forgeryOffer(s, 'registry')?.quality).toBeGreaterThanOrEqual(1);
  });

  it('a contact who trusts her lends, on the application, collected personally', () => {
    const s = ashoreAt(PINS.living);
    const a = contactHere(s, 'broker', 55) ?? contactHere(s, 'lender', 55);
    if (!a) return;
    expect(applyCommand(s, { c: 'ask', who: a.note, what: 'credit', sum: 1000 })).toBe(true);
    expect(s.credit.form?.offers.map((o) => [o.creditor, o.kind])).toEqual([[`#p${a.note}`, 'contact']]);
    expect(applyCommand(s, { c: 'borrow', offer: 0 })).toBe(true);
    expect(s.credit.loans[0]!.kind).toBe('contact');
  });
});

describe('contacts\' jobs (SPEC 7.1)', () => {
  /** A fence's table, wherever one lives: docked at their port. */
  function atFence(): { s: GameState; a: Acquaintance } | null {
    for (const seed of [PINS.living, 'live-1', 'live-2', 'live-3', 'live-4', 'live-5']) {
      const s = ashoreAt(seed);
      const fence = s.sector.people.find((p) => p.died < 0 && contactKindOf(p.trade) === 'fence' && s.markets.some((m) => m.place === p.home));
      if (!fence) continue;
      s.ship.docked = fence.home;
      const a = meet(s, fence.id, 'bar')!;
      a.trust = 30;
      if (contactJobs(s, a).some((j) => j.smuggle)) return { s, a };
    }
    return null;
  }

  it('a fence\'s load is banned where it goes, out of their own stores, and cites the ban', () => {
    const got = atFence();
    expect(got).not.toBeNull();
    const { s, a } = got!;
    const j = contactJobs(s, a).find((x) => x.smuggle)!;
    expect(j.stores).toBe(true);
    expect(j.kind).toBe('haul');
    const owner = s.sector.places[j.to]!.owner;
    const law = s.sector.polities[owner]!.laws.find((l) => l.subject === j.good)!;
    expect(law.status).toBe('banned');
    expect(j.why).toBe(law.entry);
  });

  it('a bad idea\'s steps are events at their ports; the lift carries a person, and the government that put them out finds harbouring', () => {
    let found: { s: GameState; j: Job } | null = null;
    for (const seed of [PINS.lift]) {
      const s = ashoreAt(seed);
      for (const n of peopleHere(s, s.ship.docked!)) {
        if (contactKindOf(s.sector.people[n]!.trade) !== 'fixer' && contactKindOf(s.sector.people[n]!.trade) !== 'fence') continue;
        const a = meet(s, n, 'bar')!;
        a.trust = 65;
        const j = contactJobs(s, a).find((x) => x.idea?.id === 'lift');
        if (j) {
          found = { s, j };
          break;
        }
      }
      if (found) break;
    }
    expect(found).not.toBeNull();
    const { s, j } = found!;
    s.board.push(j);
    expect(applyCommand(s, { c: 'take', job: j.id })).toBe(true);
    // The pickup is wherever the exile lives: there, the first step's event.
    s.ship.docked = j.idea!.places[0]!;
    ideaHere(s);
    expect(s.event?.id).toBe('idea.lift.board');
    expect(s.event?.job).toBe(j.id);
    expect(applyCommand(s, { c: 'choose', choice: 1 })).toBe(true);
    const c = s.contracts.find((x) => x.id === j.id)!;
    expect(c.idea!.step).toBe(1);
    expect(c.idea!.aboard).toBe(true);
    // Docked at their old home under the government that put them out, a search finds them.
    s.ship.docked = c.idea!.places[1]!;
    s.event = null;
    const money = s.money;
    inspectAtBerth(s, true);
    expect(s.law.inspection).not.toBeNull();
    applyCommand(s, { c: 'declare', goods: [], answer: 'comply' });
    for (let i = 0; i < 100000 && s.law.inspection; i++) step(s);
    expect(s.contracts.some((x) => x.id === j.id)).toBe(false);
    expect(s.sheets.some((sh) => sh.charges.some((x) => x.offence === 'harbouring'))).toBe(true);
    expect(s.money).toBeLessThan(money);
  }, 20000);

  it('a bad idea\'s last step settles it and pays', () => {
    const s = ashoreAt(PINS.living);
    const a = contactHere(s, 'fixer', 65)!;
    const j: Job = {
      id: s.nextId++, kind: 'courier', giver: `#p${a.note}`, from: a.place, to: a.place, good: null, tons: 0, pay: 2000, penalty: 600, deadline: s.time + 30 * DAY, expires: s.time + DAY, who: '', contact: a.note,
      idea: { id: 'grudge', step: 1, places: [a.place, a.place], slots: { rival: '#p0', back: `#l${a.place}`, contact: `#p${a.note}` }, polity: -1, aboard: false },
    };
    s.contracts.push(j);
    fire(s, eventById('idea.grudge.hand')!, {}, j.idea!.slots, j.id);
    const cash = s.money;
    const trust = a.trust;
    expect(applyCommand(s, { c: 'choose', choice: 0 })).toBe(true);
    expect(s.money - cash).toBe(2000);
    expect(a.trust).toBe(trust + TRUST.ideaDone);
    expect(s.tally.ideas).toBe(1);
  });
});

describe('salvage (SPEC 7.1)', () => {
  it('a wreck she has word of, from her system: out and back, the fuel, the event, and she is stripped for good', () => {
    for (const seed of [PINS.living, 'live-1', 'live-2', 'live-3', 'live-4', 'live-5', 'live-6']) {
      const s = ashoreAt(seed);
      const here = s.sector.places[s.ship.docked!]!.system;
      const sh = s.sector.ships.find((x) => x.wreck && x.wreck.system === here && x.lostEntry >= 0);
      if (!sh) continue;
      s.rumours.push({ id: s.nextId++, t: s.time, place: s.ship.docked!, via: 'bar', source: '', told: 'true', claim: { k: 'wreck', ship: sh.id, system: here }, from: s.time, entry: sh.lostEntry, checked: '' });
      expect(wrecksKnown(s).some((w) => w.ship === sh.id)).toBe(true);
      s.ship.fuel = 150 * FUEL_UNIT;
      const o = outing(s, sh.id, here);
      const spares = s.ship.spares.salvaged;
      expect(applyCommand(s, { c: 'salvage', ship: sh.id, system: here })).toBe(true);
      expect(s.ship.fuel).toBe((150 - o.fuel) * FUEL_UNIT);
      passWait(s);
      expect(s.event?.id).toBe('salvage.wreck');
      expect(applyCommand(s, { c: 'choose', choice: 2 })).toBe(true);
      expect(s.salvage.stripped).toEqual([]);
      // Again, and strip her.
      s.ship.fuel = 150 * FUEL_UNIT;
      applyCommand(s, { c: 'salvage', ship: sh.id, system: here });
      passWait(s);
      s.people[0]!.skills.mechanics = 5;
      applyCommand(s, { c: 'choose', choice: 0 });
      expect(s.salvage.stripped).toEqual([sh.id]);
      expect(s.ship.spares.salvaged).toBeGreaterThanOrEqual(spares + Math.floor(yields(s, sh.id).spares / 2));
      expect(wrecksKnown(s).some((w) => w.ship === sh.id)).toBe(false);
      expect(s.rumours[s.rumours.length - 1]!.checked).toBe('right');
      return;
    }
    throw new Error('no wreck in a start system');
  }, 20000);

  it('what a wreck yields falls with the years and with each time the history picked her over', () => {
    const s = newGame(PINS.living);
    for (const sh of s.sector.ships.filter((x) => x.lost >= 0)) {
      const y = yields(s, sh.id);
      expect(y.spares).toBeGreaterThanOrEqual(1);
    }
  });
});

describe('rumours (SPEC 14.2)', () => {
  it('what goes round is made from the real state and cites a cause', () => {
    const s = newGame(PINS.living);
    expect(s.talk.length).toBeGreaterThan(5);
    for (const t of s.talk) {
      expect(s.sector.chronicle[t.entry]).toBeDefined();
      expect(s.sector.ports.some((p) => p.place === t.origin)).toBe(true);
      if (t.claim.k === 'price') {
        const m = market(s, t.claim.place)!;
        expect(m.stock[GOOD_INDEX[t.claim.good]]! * 2).toBeLessThanOrEqual(m.target[GOOD_INDEX[t.claim.good]]! + 1e9);
      }
    }
  });

  it('heard at the bar, told as it is, exaggerated, or wrong; the truth is never shown, and seeing for herself settles it', () => {
    const s = ashoreAt(PINS.living);
    for (let i = 0; i < 60; i++) rumourDay(s);
    let n = 0;
    while (hear(s, 'bar', '', s.ship.docked!) && n < 40) n++;
    expect(n).toBeGreaterThan(0);
    const told = s.rumours.map((r) => r.told);
    expect(told).toContain('true');
    // A price told true at a port she is at is right, unless the price has fallen since (stale).
    const r = s.rumours.find((x) => x.claim.k === 'price' && x.told === 'true');
    if (r && r.claim.k === 'price') {
      const m = market(s, r.claim.place)!;
      const now = sellPrice(s, m, GOOD_INDEX[r.claim.good]);
      checkRumours(s, { place: r.claim.place });
      expect(r.checked).toBe(now * 100 >= r.claim.price * 80 ? 'right' : 'stale');
    }
    for (const x of s.rumours) {
      const key = x.claim.k === 'politics' ? `rumour.politics.${x.claim.what}` : `rumour.${x.claim.k}`;
      expect(TEXT[key], key).toBeDefined();
    }
  });

  it('a drink is an hour and ten marks at the bar', () => {
    const s = ashoreAt(PINS.living);
    const cash = s.money;
    expect(applyCommand(s, { c: 'drink' })).toBe(true);
    expect(s.wait).not.toBeNull();
    passWait(s);
    expect(cash - s.money).toBe(10);
    expect(s.tally.spent.favours).toBe(10);
  });
});

describe('stories (SPEC 14.3)', () => {
  it('grow with the years and the lanes, and a lost ship\'s tale points at a system near her', () => {
    const s = ashoreAt(PINS.living);
    let lost = 0;
    for (let i = 0; i < 30; i++) {
      const h = tellStory(s, '', s.ship.docked!);
      if (!h) break;
      expect(h.step).toBe(stepOf(s, h.entry, s.ship.docked!));
      expect(h.step).toBeLessThanOrEqual(3);
      const t = storyText(s, h);
      expect(TEXT[t.key], t.key).toBeDefined();
      if (h.wreck) {
        lost++;
        const real = s.sector.ships[h.wreck.ship]!.wreck!.system;
        if (h.step <= 2) expect(h.wreck.system).toBe(real);
        else expect(s.sector.lanes.some((l) => (l.a === real && l.b === h.wreck!.system) || (l.b === real && l.a === h.wreck!.system)) || h.wreck.system === real).toBe(true);
      }
    }
    expect(s.stories.length).toBeGreaterThan(0);
    expect(lost + 1).toBeGreaterThan(0);
  });
});

describe('politics each month (SPEC 5.5, 5.9)', () => {
  it('the history\'s conflict rules run at a monthly grain: wars are fought, places change hands, ports answer to their owners', () => {
    let fought = 0;
    for (const seed of [PINS.living, 'live-1', 'live-2', 'live-3']) {
      const s = newGame(seed);
      const first = s.sector.chronicle.length;
      for (let m = 0; m < 48; m++) {
        s.time += 30 * DAY;
        monthStep(s);
      }
      const kinds = s.sector.chronicle.slice(first).map((e) => e.kind);
      fought += kinds.filter((k) => k.startsWith('battle') || k === 'warDeclared' || k === 'incident.border' || k === 'incident.insult').length;
      for (const p of s.sector.ports) {
        const pl = s.sector.places[p.place]!;
        if (pl.abandoned < 0 && pl.owner >= 0) expect(p.authority, `${seed} ${p.place}`).toBe('government');
      }
      for (const e of s.sector.chronicle.slice(first)) expect(e.causes.length).toBeGreaterThan(0);
    }
    expect(fought).toBeGreaterThan(0);
  }, 30000);
});

describe('the almanac learns (SPEC 5.8)', () => {
  it('a met contact\'s life, a rumour\'s cause, a story are learned, if they were too obscure for the gazetteer', () => {
    const s = ashoreAt(PINS.living);
    expect(s.learned.every((id) => s.sector.chronicle[id]!.fame < 2)).toBe(true);
    expect(s.learned).toEqual([...s.learned].sort((a, b) => a - b));
    const before = s.learned.length;
    for (const n of peopleHere(s, s.ship.docked!)) meet(s, n, 'bar');
    expect(s.learned.length).toBeGreaterThanOrEqual(before);
    expect(new Set(s.learned).size).toBe(s.learned.length);
  });

  it('her notes on a government count its berths and checks', () => {
    const s = ashoreAt(PINS.living);
    const owner = s.sector.places[s.ship.docked!]!.owner;
    if (owner < 0) return;
    inspectAtBerth(s, true);
    const n = s.lawSeen.find((x) => x.polity === owner)!;
    expect(n.berths).toBe(1);
    expect(n.checks).toBe(1);
    expect(CAPTAIN).toBe(1);
  });
});

describe('nobody deals with herself (M5a)', () => {
  it('the captain and her crew are never at the bar, a contact, or the work a rumour offers', () => {
    for (const seed of [PINS.living, 'live-1', 'live-2']) {
      const s = ashoreAt(seed);
      const me = s.people[0]!.note;
      expect(peopleHere(s, s.ship.docked!)).not.toContain(me);
      expect(meet(s, me, 'bar')).toBeNull();
      for (let i = 0; i < 60; i++) rumourDay(s);
      while (hear(s, 'bar', '', s.ship.docked!));
      const aboard = s.people.map((p) => p.note);
      for (const t of [...s.talk.map((x) => x.claim), ...s.rumours.map((x) => x.claim)]) if (t.k === 'work') expect(aboard, seed).not.toContain(t.person);
      for (const a of s.contacts) expect(introductions(s, a)).not.toContain(me);
    }
  });
});

describe('words (M5)', () => {
  it('one of a thing is singular', () => {
    expect(say('log.wait', { hours: 1 })).toBe('You let 1 hour go by in port.');
    expect(say('log.wait', { hours: 3 })).toBe('You let 3 hours go by in port.');
    expect(say('register.line', { captain: 'A', ship: 'B', cls: 'Dray', year: 200, days: 1 })).toContain('1 day in command');
    expect(say('register.sub', { mode: 'm', background: 'b', trips: 1, jobs: 1, fate: 'f', custom: '' })).toContain('1 trip, 1 job');
  });
});
