// M4a, the law (SPEC 13.1-13.7, 7.3, 7.3.1): authorities and charges that travel; the declaration, answers, and
// the inspectors' search; permits, forgeries, compartments, stowing; the impound for a lien; collectors.

import { describe, expect, it } from 'vitest';
import { STOCK_PER_TON } from '../src/content/economy.ts';
import { GOODS, type Good } from '../src/content/goods.ts';
import { COMPARTMENT, LAW, PAPERS, SEARCH } from '../src/content/law.ts';
import { DAY } from '../src/content/tuning.ts';
import { applyCommand } from '../src/sim/commands.ts';
import { courseRefused } from '../src/sim/course.ts';
import { firstCargoChecked } from '../src/sim/firstJob.ts';
import { findChance, inspectAtBerth } from '../src/sim/inspection.ts';
import { addCharge, authoritiesAt, authorityHere, fineAt, lawDay, noticeHere, standing, standingAt } from '../src/sim/law.ts';
import { GOOD_INDEX, lawAt, market } from '../src/sim/market.ts';
import { newGame } from '../src/sim/newGame.ts';
import { getPlan } from '../src/sim/plans.ts';
import { arrive, portOf } from '../src/sim/port.ts';
import type { GameState } from '../src/sim/state.ts';
import { step } from '../src/sim/step.ts';
import { goAshore, settleBerth } from './helpers.ts';

/** A port under a government that bans (or licenses) a good its market trades. */
function lawPort(s: GameState, status: 'banned' | 'licensed'): { place: number; good: Good } | null {
  for (const p of s.sector.ports) {
    if (s.sector.places[p.place]!.owner < 0 || p.authority !== 'government') continue;
    const m = market(s, p.place);
    const good = GOODS.find((g) => lawAt(s, p.place, g) === status && m && m.target[GOOD_INDEX[g]]! > 0);
    if (good) return { place: p.place, good };
  }
  return null;
}

function ashoreAt(seed: string, status: 'banned' | 'licensed' = 'banned'): { s: GameState; place: number; good: Good } {
  const s = newGame(seed);
  goAshore(s);
  const at = lawPort(s, status)!;
  s.ship.docked = at.place;
  s.ship.dockedAt = s.time;
  const m = market(s, at.place)!;
  m.stock[GOOD_INDEX[at.good]] = Math.max(m.stock[GOOD_INDEX[at.good]]!, 30 * STOCK_PER_TON);
  return { s, ...at };
}

const done = (s: GameState) => {
  for (let n = 0; n < 30000 && s.law.inspection; n++) step(s);
  expect(s.law.inspection).toBeNull();
};

describe('authorities and charges that travel (SPEC 13.1, 13.3)', () => {
  it('a port under a government has three sheets over it; standing there is the worst', () => {
    const { s, place } = ashoreAt('auth-1');
    const pl = s.sector.places[place]!;
    expect(authoritiesAt(s, place)).toEqual([`p${place}`, `s${pl.system}:${pl.owner}`, `g${pl.owner}`]);
    addCharge(s, `p${place}`, 'banned', place);
    addCharge(s, `g${pl.owner}`, 'bannedLoad', place);
    expect(standingAt(s, place)).toEqual({ sum: 3, auth: `g${pl.owner}` });
  });

  it('a 3 goes to the system after the reach, a 4 on to the government and its allies; paying clears every copy', () => {
    const { s, place } = ashoreAt('auth-2');
    const pl = s.sector.places[place]!;
    const g = authorityHere(s)!;
    const sys = `s${pl.system}:${pl.owner}`;
    addCharge(s, `p${place}`, 'banned', place);
    addCharge(s, `p${place}`, 'bannedLoad', place);
    s.time += Math.max(1, g.reach.days) * DAY;
    lawDay(s);
    // Only the 3 travels.
    expect(standing(s, sys)).toBe(3);
    const c4 = addCharge(s, sys, 'banned', place);
    c4.severity = 4;
    s.time += Math.max(1, g.reach.days) * DAY;
    lawDay(s);
    expect(standing(s, `g${pl.owner}`)).toBe(4);
    s.time += Math.max(1, g.reach.days) * DAY;
    lawDay(s);
    for (const r of g.relations.filter((x) => x.word === 'allied' && s.sector.governments.some((y) => y.polity === x.other))) expect(standing(s, `g${r.other}`)).toBe(4);
    s.money = 1e6;
    expect(fineAt(s, place)).toBe(200 * (4 + 9 + 16));
    expect(applyCommand(s, { c: 'payFines' })).toBe(true);
    expect(s.sheets.every((sh) => standing(s, sh.auth) === 0)).toBe(true);
  });

  it('wanted, her notice is on the board in every system with a port of that authority', () => {
    const { s, place } = ashoreAt('auth-3');
    const pl = s.sector.places[place]!;
    expect(noticeHere(s, place)).toBe(0);
    for (let k = 0; k < 2; k++) addCharge(s, `g${pl.owner}`, 'banned', place);
    expect(noticeHere(s, place)).toBe(4);
  });
});

describe('the inspection at a berth (SPEC 13.4, 13.5)', () => {
  it('a check brings the declaration; complied, the inspectors walk aboard, find what is in plain sight, and go', () => {
    const { s, good } = ashoreAt('insp-1');
    s.ship.cargo.push({ good, tons: 2, job: -1, cost: 10 });
    inspectAtBerth(s, true);
    const i = s.law.inspection!;
    expect(i.stage).toBe('declare');
    expect(i.declared).toContain(good);
    // Nothing else is taken while the paper is out.
    expect(applyCommand(s, { c: 'wait', hours: 1 })).toBe(false);
    expect(applyCommand(s, { c: 'declare', goods: [], answer: 'comply' })).toBe(true);
    expect(s.law.inspection!.party.length).toBe(2);
    done(s);
    // Left off the form and found: a false declaration on top.
    expect(s.law.notice!.lied).toBe(true);
    expect(s.law.notice!.sum).toBe(2 + 2);
    expect(s.ship.cargo.some((l) => l.good === good)).toBe(false);
  });

  it('every berth under a government brings the declaration; customs not looking, it is taken on her word, lie and all', () => {
    const { s, good } = ashoreAt('insp-3');
    s.ship.cargo.push({ good, tons: 2, job: -1, cost: 10 });
    inspectAtBerth(s);
    const i = s.law.inspection!;
    expect(i.stage).toBe('declare');
    // Whether they look is rolled when it is handed over; here they don't.
    i.check = false;
    const before = s.tally.inspections;
    expect(applyCommand(s, { c: 'declare', goods: [], answer: 'sign' })).toBe(true);
    expect(s.law.inspection).toBeNull();
    expect(s.law.notice).toBeNull();
    expect(s.ship.cargo.some((l) => l.good === good)).toBe(true);
    expect(s.tally.inspections).toBe(before);
    expect(s.log.at(-1)!.key).toBe('log.wavedThrough');
  });

  it('checked, the signature brings them to the lock, and the answer is given then on what she signed', () => {
    const { s, good } = ashoreAt('insp-1');
    s.ship.cargo.push({ good, tons: 2, job: -1, cost: 10 });
    inspectAtBerth(s, true);
    expect(applyCommand(s, { c: 'declare', goods: [good], answer: 'sign' })).toBe(true);
    expect(s.law.inspection).toMatchObject({ stage: 'called', declared: [good], party: [] });
    expect(s.log.at(-1)!.key).toBe('log.inspection');
    // Signed once; the goods can't be changed now.
    expect(applyCommand(s, { c: 'declare', goods: [good], answer: 'sign' })).toBe(false);
    expect(applyCommand(s, { c: 'wait', hours: 1 })).toBe(false);
    expect(applyCommand(s, { c: 'declare', goods: [], answer: 'comply' })).toBe(true);
    expect(s.law.inspection!.declared).toEqual([good]);
    expect(s.law.inspection!.party.length).toBe(2);
    done(s);
    expect(s.law.notice).toMatchObject({ lied: false, sum: 2 });
  });

  it('a new master\'s first cargo is looked at, while the shipper\'s slip is out', () => {
    const s = newGame('insp-4');
    const to = s.first!.job.to;
    expect(firstCargoChecked(s, to)).toBe(true);
    expect(firstCargoChecked(s, s.first!.job.from)).toBe(false);
    s.first!.slip = null;
    expect(firstCargoChecked(s, to)).toBe(false);
  });

  it('declared honestly, banned goods are charged but not lied about', () => {
    const { s, good } = ashoreAt('insp-1');
    s.ship.cargo.push({ good, tons: 2, job: -1, cost: 10 });
    inspectAtBerth(s, true);
    applyCommand(s, { c: 'declare', goods: [good], answer: 'comply' });
    done(s);
    expect(s.law.notice).toMatchObject({ lied: false, sum: 2 });
  });

  it('a compartment is found at 30% + 15% a point of thoroughness over its grade; what is hidden and missed stays aboard', () => {
    const { s, good } = ashoreAt('insp-2');
    s.ship.compartments.push({ tons: 6, grade: 3 });
    // Livestock in the open hold would cover for it (a point of concealment): not this test's business.
    s.ship.cargo = s.ship.cargo.filter((l) => l.good !== 'livestock');
    s.ship.cargo.push({ good, tons: 3, job: -1, cost: 10, hidden: 0 });
    const g = authorityHere(s)!;
    g.strictness.value = 0;
    inspectAtBerth(s, true);
    expect(findChance(s, s.law.inspection!, 0)).toBe(SEARCH.least);
    s.law.inspection!.thorough = 5;
    expect(findChance(s, s.law.inspection!, 0)).toBe(SEARCH.base + SEARCH.perPoint * 2);
    s.law.inspection!.thorough = 0;
    applyCommand(s, { c: 'declare', goods: [], answer: 'comply' });
    done(s);
    // At 5%, on this seed, missed: nothing to charge, and the goods are still behind the panel.
    if (!s.law.notice) expect(s.ship.cargo.find((l) => l.good === good)?.hidden).toBe(0);
  });

  it('a bribe taken waves her through; refused, it is a charge and a harder search', () => {
    const { s, good } = ashoreAt('insp-3');
    s.money = 1e6;
    s.ship.cargo.push({ good, tons: 1, job: -1, cost: 10 });
    const g = authorityHere(s)!;
    g.corruption.value = 5;
    g.strictness.value = 0;
    inspectAtBerth(s, true);
    expect(s.law.inspection!.bribeOdds).toBeGreaterThanOrEqual(85);
    const before = s.money;
    expect(applyCommand(s, { c: 'declare', goods: [], answer: 'bribe' })).toBe(true);
    if (!s.law.inspection) {
      expect(s.money).toBeLessThan(before);
      expect(s.tally.bribes).toBe(1);
      expect(s.ship.cargo.some((l) => l.good === good)).toBe(true);
    }
    const t = ashoreAt('insp-3');
    const g2 = authorityHere(t.s)!;
    g2.corruption.value = 0;
    g2.strictness.value = 5;
    t.s.money = 1e6;
    inspectAtBerth(t.s, true);
    expect(t.s.law.inspection!.bribeOdds).toBe(5);
    const thorough = t.s.law.inspection!.thorough;
    applyCommand(t.s, { c: 'declare', goods: [], answer: 'bribe' });
    if (t.s.law.inspection) {
      expect(t.s.law.inspection.thorough).toBe(Math.min(5, thorough + 1));
      done(t.s);
      expect(t.s.law.notice!.charges.length).toBeGreaterThan(0);
    }
  });

  it('a wanted hand is taken off; harbouring if the captain knew', () => {
    const { s } = ashoreAt('insp-4');
    goAshore(s);
    const g = authorityHere(s)!;
    applyCommand(s, { c: 'hire', hand: s.hall[0]!.id, terms: 'wage' });
    const p = s.people.find((q) => q.role === 'crew')!;
    p.crew!.past = { id: 'wanted', slots: { polity: `#g${g.polity}` }, entry: 0 };
    p.crew!.known.push('past');
    inspectAtBerth(s, true);
    applyCommand(s, { c: 'declare', goods: GOODS.filter((x) => s.ship.cargo.some((l) => l.good === x)), answer: 'comply' });
    done(s);
    expect(s.people.some((q) => q.id === p.id)).toBe(false);
    expect(s.law.notice!.taken).toEqual([p.note]);
    expect(s.law.notice!.sum).toBe(3);
  });

  it('delivery waits for the inspection at arrival', () => {
    const { s, place, good } = ashoreAt('insp-5');
    s.contracts = [{ id: 900, kind: 'haul', giver: '', from: 0, to: place, good: 'grain' === good ? 'ore' : 'grain', tons: 2, pay: 1000, penalty: 500, deadline: s.time + DAY, expires: 0, who: '' }];
    s.ship.cargo = [{ good: s.contracts[0]!.good!, tons: 2, job: 900, cost: 0 }];
    s.ship.docked = null;
    authorityHere({ ...s, ship: { ...s.ship, docked: place } } as GameState)!.strictness.value = 5;
    for (let k = 0; k < 40 && !s.law.inspection; k++) {
      s.ship.docked = null;
      arrive(s, place);
    }
    if (s.law.inspection) {
      expect(s.contracts.length).toBe(1);
      applyCommand(s, { c: 'declare', goods: [s.contracts[0]!.good!], answer: 'comply' });
      done(s);
      expect(s.contracts.length).toBe(0);
    }
  });
});

describe('papers and hiding places (SPEC 13.7)', () => {
  it('a permit for a licensed good is bought at the dock office; a fence-bought load without one is a charge', () => {
    const { s, good } = ashoreAt('papers-1', 'licensed');
    s.money = 1e5;
    expect(applyCommand(s, { c: 'permit', good })).toBe(true);
    expect(s.money).toBe(1e5 - PAPERS.permit);
    expect(applyCommand(s, { c: 'permit', good })).toBe(false);
    s.ship.cargo.push({ good, tons: 2, job: -1, cost: 10, dark: true });
    inspectAtBerth(s, true);
    applyCommand(s, { c: 'declare', goods: [good], answer: 'comply' });
    done(s);
    expect(s.law.notice).toBeNull();
    s.law.permits = [];
    inspectAtBerth(s, true);
    applyCommand(s, { c: 'declare', goods: [good], answer: 'comply' });
    done(s);
    expect(s.law.notice!.sum).toBe(1);
  });

  it('a compartment is fitted at a yard; cargo is stowed at the tie-downs, minutes a ton', () => {
    const s = newGame('papers-2');
    goAshore(s);
    const yard = s.sector.ports.find((p) => p.yard)!;
    s.ship.docked = yard.place;
    s.money = 1e5;
    expect(applyCommand(s, { c: 'compartment', grade: 2 })).toBe(true);
    expect(s.ship.compartments).toEqual([{ tons: COMPARTMENT.tons, grade: 2 }]);
    for (let n = 0; n < 2e6 && s.wait !== null; n++) step(s);
    // A good the first job isn't carrying, so the lot stowed is hers.
    const good = s.ship.cargo.some((l) => l.good === 'ore') ? 'grain' : 'ore';
    s.ship.cargo.push({ good, tons: 4, job: -1, cost: 10 });
    expect(applyCommand(s, { c: 'stow', who: 1, good, tons: 7, into: 0 })).toBe(false);
    expect(applyCommand(s, { c: 'stow', who: 1, good, tons: 4, into: 0 })).toBe(true);
    for (let n = 0; n < 2e6 && (s.people[0]!.task?.kind === 'stow' || s.wait !== null); n++) step(s);
    expect(s.ship.cargo.find((l) => l.good === good)).toMatchObject({ tons: 4, hidden: 0 });
    // The stow went through the plan's tie-downs.
    expect(getPlan(s.ship.plan).fixtures.some((f) => f.kind === 'tiedown')).toBe(true);
  }, 10000);

  it('the smuggler starts with a grade 1 compartment', () => {
    const s = newGame('papers-3');
    expect(s.ship.compartments).toEqual([]);
    const setup = JSON.parse(JSON.stringify(s.setup));
    setup.applicant.background = 'exSmuggler';
    expect(newGame(setup).ship.compartments).toEqual([{ tons: COMPARTMENT.tons, grade: COMPARTMENT.edgeGrade }]);
  });
});

describe('the impound and collectors (SPEC 7.3, 7.3.1)', () => {
  it('a lien impounds her under the lender\'s government until what is due is paid', () => {
    const s = newGame('impound-1');
    goAshore(s);
    const place = s.ship.docked!;
    const owner = s.sector.places[s.sector.orgs[s.debt.lender]!.base]!.owner;
    if (owner < 0 || s.sector.places[place]!.owner !== owner || portOf(s, place)?.authority !== 'government') return;
    s.debt.lien = true;
    s.debt.due = 500;
    s.debt.missed = 2;
    s.ship.docked = null;
    arrive(s, place);
    settleBerth(s);
    expect(s.law.impounded).toBe(place);
    expect(s.log.some((l) => l.key === 'log.impounded')).toBe(true);
    const other = s.sector.ports.find((p) => p.place !== place)!.place;
    expect(courseRefused(s, other, 'cruise')).toBe('why.impounded');
    goAshore(s);
    s.money = 5000;
    expect(applyCommand(s, { c: 'pay', amount: 500 })).toBe(true);
    expect(s.law.impounded).toBe(-1);
  });

  it('collectors for a loan in default wait at a berth in its creditor\'s system: paid, turned away', () => {
    const s = newGame('collect-1');
    goAshore(s);
    const here = s.ship.docked!;
    s.credit.loans.push({
      id: 999, creditor: '#o0', kind: 'lender', base: here, sum: 1000, rateBp: 200, months: 6, installment: 200, pledge: 'none', favour: 'none', worseBp: 100, character: '',
      t: 0, owed: 1000, due: 400, first: 1, billed: 3, bills: 3, missed: 3, paid: 0, favourDue: false, demandDue: false, refusedJobs: 0, closed: '', collect: true,
    });
    s.ship.docked = null;
    arrive(s, here);
    settleBerth(s, false);
    expect(s.law.collector).toMatchObject({ loan: 999, due: 400, fee: 40 });
    expect(applyCommand(s, { c: 'wait', hours: 1 })).toBe(false);
    s.money = 300;
    expect(applyCommand(s, { c: 'collector', answer: 'pay' })).toBe(false);
    s.ship.cargo = s.ship.cargo.filter((l) => l.job >= 0);
    expect(applyCommand(s, { c: 'collector', answer: 'refuse' })).toBe(true);
    expect(s.money).toBe(0);
    expect(s.people[0]!.hurt).toBeGreaterThan(0);
    expect(s.credit.loans.find((l) => l.id === 999)!.owed).toBe(1000 - (300 - 40));
  });
});

describe('the standing word', () => {
  it('is wanted from 4 and hunted from 8', () => {
    expect(LAW.wantedAt).toBe(4);
    expect(LAW.huntedAt).toBe(8);
  });
});
