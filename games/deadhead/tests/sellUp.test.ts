// Selling up (SPEC 8.10, 4.6): the bill with nothing taken, to the mark; every refusal changing nothing; the run
// ended `sold` with its record (the hands paid off, her hull on a lot as she was sold, the chronicle, the epitaph,
// the register, the unlocks); and a later run in the same sector finding her there, drawn as she was.

import { describe, expect, it } from 'vitest';
import { SHIP_TRADE } from '../src/content/shipTrade.ts';
import { STORY } from '../src/content/living.ts';
import { TEXT, say } from '../src/content/text/text.ts';
import { storyText } from '../src/sim/stories.ts';
import { HOUR } from '../src/content/tuning.ts';
import { applyCommand } from '../src/sim/commands.ts';
import { crewOf } from '../src/sim/crew.ts';
import { epitaph } from '../src/sim/epitaph.ts';
import { hashValue } from '../src/sim/hash.ts';
import { legacyOf, rollForward, unlocksOf } from '../src/sim/legacy.ts';
import { boardHere, surveyOf, worthOf } from '../src/sim/lots.ts';
import { newGame } from '../src/sim/newGame.ts';
import { ownPlan } from '../src/sim/plans.ts';
import { bookPrice } from '../src/sim/sector/present.ts';
import { tell } from '../src/sim/sector/tell.ts';
import { presetSetup } from '../src/sim/setup.ts';
import { sellUp, sellUpBill, sellUpRefused } from '../src/sim/shipTrade.ts';
import type { Alert, GameState, Loan, RefitChange } from '../src/sim/state.ts';
import { shipClass } from '../src/sim/course.ts';
import { yardHere } from '../src/sim/yard.ts';
import { PINS } from '../src/tools/pins.ts';
import { crewed, goAshore, quietShip } from './helpers.ts';

const copy = <T>(v: T): T => JSON.parse(JSON.stringify(v)) as T;

/** Her at her start on the pin with a hull of each class on lots, `hands` signed on, nothing aboard or signed for, money to clear her. */
function base(hands = 0): GameState {
  const s = hands > 0 ? crewed(PINS.everyClass, hands) : newGame(PINS.everyClass);
  if (hands === 0) goAshore(s);
  s.ship.cargo = [];
  s.ship.mail = [];
  s.contracts = [];
  s.money = 100000;
  return quietShip(s);
}

/** A loan of `owed` from the first lender that isn't the mortgage's. */
function loan(s: GameState, owed: number): Loan {
  const o = s.sector.orgs.find((x) => x.kind === 'lender' && x.id !== s.debt.lender)!;
  const l = { id: 1, creditor: `#o${o.id}`, kind: 'lender', base: o.base, sum: owed, rateBp: 300, months: 6, installment: 0, pledge: 'none', favour: 'none', worseBp: 0, character: '', t: 0, owed, due: 0, first: 1, billed: 0, bills: 0, missed: 0, paid: 0, favourDue: false, demandDue: false, refusedJobs: 0, closed: '', collect: false } as Loan;
  s.credit.loans.push(l);
  return l;
}

/** Every lender too poor to buy for its lot: nobody but a yard takes her. */
function lendersBroke(s: GameState): void {
  for (const o of s.sector.orgs) if (o.kind === 'lender') o.wealth = 0;
}

/** A port where a hull lies on a lot, its yard (if any) shut: the board up, and no yard to take her. */
function lotWithoutYard(s: GameState): number {
  const port = s.sector.ports.find((p) => s.sector.ships.some((sh) => sh.at === p.place && surveyOf(s, sh.id)))!;
  port.yard = false;
  return port.place;
}

/** The quarters stripped and made a hold (as tests/refit.test.ts draws it). */
const QUARTERS_TO_HOLD: RefitChange[] = [
  { k: 'remove', id: 'bunkPort' },
  { k: 'remove', id: 'bunkStar' },
  { k: 'remove', id: 'lockerPort' },
  { k: 'remove', id: 'lockerStar' },
  { k: 'room', id: 'quarters', kind: 'hold', deck: 0, x: 13, y: 6, w: 6, h: 3 },
];

/** Her refitted at the start port's yard, the work done. */
function refitted(s: GameState): void {
  expect(yardHere(s)).toBe(true);
  s.money += 300000;
  expect(applyCommand(s, { c: 'refit', changes: QUARTERS_TO_HOLD })).toBe(true);
  s.yardUntil = -1;
  s.wait = null;
  s.money = 100000;
}

describe('the selling-up bill (SPEC 8.10)', () => {
  it('a lender short of its lot takes her at its rate; every debt and wage paid out of it; the cash after to the mark', { timeout: 30_000 }, () => {
    const s = base(2);
    for (const p of crewOf(s)) p.crew!.owed = 700;
    loan(s, 4000);
    const b = sellUpBill(s);
    expect(b.red).toEqual([]);
    expect(b.takes).toBeNull();
    const book = bookPrice('dray');
    const worth = worthOf(s);
    expect(b.gives).toMatchObject({ ship: s.ship.note, worth, own: false });
    expect(b.gives.by).toMatch(/^#o\d+$/);
    expect(b.gives.fetches).toBe(Math.min(Math.floor((Math.min(worth, book) * SHIP_TRADE.dealerPercent) / 100), s.sector.start!.price));
    expect(b.owed).toBe(s.debt.principal);
    expect(b.debts).toEqual([{ creditor: s.credit.loans[0]!.creditor, owed: 4000 }]);
    expect(b.wages).toBe(1400);
    expect(b.fee).toBe(SHIP_TRADE.papers);
    expect(b.cashAfter).toBe(s.money + b.gives.fetches - b.owed - 4000 - 1400 - b.fee);
    expect(sellUpRefused(s)).toBeNull();
  });

  it('with no lender in reach, the yard here on its own account; with neither, nobody; where the board isn\'t up, not at all', () => {
    const s = base();
    lendersBroke(s);
    const b = sellUpBill(s);
    expect(b.gives).toMatchObject({ by: `#l${s.ship.docked}`, own: true });
    expect(b.gives.fetches).toBe(Math.floor((Math.min(worthOf(s), bookPrice('dray')) * SHIP_TRADE.ownPercent) / 100));
    s.ship.docked = lotWithoutYard(s);
    expect(sellUpBill(s).gives.by).toBe('');
    expect(sellUpRefused(s)).toBe('why.up.noBuyer');
    const bare = s.sector.ports.find((p) => !p.yard && !s.sector.ships.some((sh) => sh.at === p.place && surveyOf(s, sh.id)))!.place;
    s.ship.docked = bare;
    expect(boardHere(s)).toBe(false);
    expect(sellUpRefused(s)).toBe('why.up.noBoard');
  });
});

describe('selling up refused: nothing changes (SPEC 8.10)', () => {
  it('each reason a red line, the command refused, the state as it was', { timeout: 30_000 }, () => {
    const s0 = base();
    const refused = (s: GameState, key: string) => {
      const before = hashValue(s);
      expect(sellUpRefused(s)).toBe(key);
      expect(sellUpBill(s).red.map((r) => r.key)).toContain(key);
      expect(applyCommand(s, { c: 'sellUp' })).toBe(false);
      expect(sellUp(s)).toBe(false);
      expect(hashValue(s)).toBe(before);
    };
    const t = () => copy(s0);
    let s = t();
    s.money = 0;
    refused(s, 'why.up.short');
    const short = sellUpBill(s).red[0]!;
    expect(say(short.key, short.slots)).toContain('will not release her');
    s = t();
    loan(s, 150000);
    refused(s, 'why.up.short');
    s = t();
    s.alerts.push({ id: 1, kind: 'fault', component: 'drive', room: -1 } as Alert);
    refused(s, 'why.lapseAlert');
    s = t();
    s.yardUntil = s.time + HOUR;
    refused(s, 'why.inYard');
    s = t();
    s.law.impounded = s.ship.docked!;
    refused(s, 'why.trade.impounded');
    s = t();
    s.law.held = s.ship.docked!;
    refused(s, 'why.up.held');
    s = t();
    s.ship.cargo = [{ good: 'ore', tons: 4, job: -1, cost: 0 }];
    refused(s, 'why.up.cargo');
    s = t();
    s.ship.mail = [{ ...copy(newGame(PINS.everyClass).ship.mail[0] ?? ({} as GameState['ship']['mail'][number])), n: 2 }];
    refused(s, 'why.up.sacks');
    s = t();
    s.contracts = copy(newGame(PINS.everyClass).contracts);
    expect(s.contracts.length).toBeGreaterThan(0);
    refused(s, 'why.up.contracts');
    s = t();
    lendersBroke(s);
    s.ship.docked = lotWithoutYard(s);
    refused(s, 'why.up.noBuyer');
    s = t();
    s.ship.docked = s.sector.ports.find((p) => !p.yard && !s.sector.ships.some((sh) => sh.at === p.place && surveyOf(s, sh.id)))!.place;
    refused(s, 'why.up.noBoard');
    s = t();
    s.ship.docked = null;
    expect(sellUpRefused(s)).toBe('why.notDocked');
    expect(sellUp(s)).toBe(false);
    for (const k of ['why.up.noBoard', 'why.up.short', 'why.up.held', 'why.up.noBuyer', 'why.up.cargo', 'why.up.sacks', 'why.up.contracts']) expect(TEXT[k], k).toBeDefined();
    expect(say('why.up.contracts', { n: 1 })).toBe('1 contract stands on her papers. Each is delivered before she is sold.');
  });
});

describe('sold up: the run ends with its record (SPEC 8.10, 4.6, 16.1)', () => {
  it('the money, the hands paid off, her hull on the lot as she was sold, the chronicle, the epitaph, the register', { timeout: 30_000 }, () => {
    const s = base(2);
    for (const p of crewOf(s)) p.crew!.owed = 700;
    const l = loan(s, 4000);
    s.ship.compartments = [{ tons: 2, grade: 2 }];
    s.ship.finds = [{ kind: 'stash', fixture: 'breakers', slots: { person: '#p0', year: 1, ship: `#s${s.ship.note}`, marks: 250 }, found: -1 }];
    const b = sellUpBill(s);
    const lender = Number(b.gives.by.slice(2));
    const id = s.ship.note;
    const here = s.ship.docked!;
    const hands = crewOf(s).map((p) => p.note);
    const was = copy({ components: s.ship.components, compartments: s.ship.compartments, finds: s.ship.finds, paid: s.debt.paid });
    const entries = s.sector.chronicle.length;
    expect(applyCommand(s, { c: 'sellUp' })).toBe(true);
    // The money.
    expect(s.money).toBe(b.cashAfter);
    expect(s.debt).toMatchObject({ principal: 0, due: 0, missed: 0, lien: false, paid: was.paid + b.owed });
    expect(l).toMatchObject({ owed: 0, closed: 'paid' });
    expect(s.post.some((x) => x.key === 'letter.sellUp')).toBe(true);
    expect(s.post.some((x) => x.key === 'letter.paidInFull')).toBe(false);
    // The run is over: no more commands.
    expect(s.ending).toEqual({ kind: 'sold', t: s.time, flyOn: false, by: `#o${lender}` });
    expect(applyCommand(s, { c: 'sellUp' })).toBe(false);
    // The hands: paid, signed off here, no grudge.
    expect(crewOf(s)).toEqual([]);
    for (const n of hands) expect(s.former.find((f) => f.hand.note === n)).toMatchObject({ place: here, how: 'fired', grudge: false });
    // Her hull: the lender's, at its lot, as she was sold.
    const sh = s.sector.ships[id]!;
    const o = s.sector.orgs[lender]!;
    expect(sh).toMatchObject({ owner: `#o${lender}`, at: o.base, captain: -1, loan: null });
    expect(sh.kept).toEqual({ components: was.components, compartments: was.compartments, finds: was.finds });
    // The chronicle: her command ended by the sale; the lender's buying for its lot citing it.
    const [ended, bought] = [s.sector.chronicle[entries]!, s.sector.chronicle[entries + 1]!];
    expect(ended).toMatchObject({ kind: 'captain.sold', slots: { ship: `#s${id}`, org: `#o${lender}`, place: `#l${here}` } });
    expect(bought).toMatchObject({ kind: 'bought', causes: [entries], slots: { ship: `#s${id}`, org: `#o${lender}` } });
    expect(tell(s.sector, ended)).toContain(' and went ashore.');
    // Told at the bar as the other ways a command ends are.
    expect(STORY.kinds['captain.sold']).toBe('captain');
    expect(STORY.kinds['captain.sold.yard']).toBe('captain');
    expect(storyText(s, { t: s.time, place: here, entry: entries, teller: '', step: 3, wreck: null }).slots.how).toBe('@story.how.sold');
    // The lender signs its letter as a name at the head of a line.
    const letter = s.post.find((x) => x.key === 'letter.sellUp')!;
    expect(say(letter.key, letter.slots, () => 'the Bank')).toMatch(/ The Bank\.$/);
    expect(say('letter.trade', { lender: '#o1' }, () => 'the Bank')).toMatch(/ The Bank\.$/);
    // The file names the class of the hull she has at the end.
    expect(say('end.ship', { ship: 'x', cls: '@class.tun', lender: 'y', price: 1 })).toContain(', a Tun, ');
    // Got by trade, the file dates her by that bill of sale.
    expect(say('end.ship.trade', { ship: 'x', cls: '@class.tun', lender: 'y', price: 1, date: 'Day 40' })).toContain(' on day 40 for 1 marks.');
    // The epitaph: its own obituary and ship lines, owing nothing.
    const ep = epitaph(s);
    expect(ep[0]!.key).toBe('epitaph.obit.sold');
    expect(ep.some((x) => x.key === 'epitaph.owedNothing')).toBe(true);
    expect(ep.at(-1)).toMatchObject({ key: 'epitaph.ship.sold', slots: { by: `#o${lender}` } });
    // The register: fate sold, and to whom; the sale isn't paying her off.
    const { run, carry } = legacyOf(s);
    expect(run).toMatchObject({ ending: 'sold', fate: 'sold', to: { name: o.names.at(-1)!.name, yard: false } });
    expect(carry.fate).toBe('sold');
    expect(carry.decks).toBeUndefined();
    expect(run.unlocked).not.toContain('class.bullock');
    expect(run.unlocked).not.toContain('terms.crushing');
    for (const k of ['end.sold', 'end.sold.text', 'epitaph.obit.sold', 'epitaph.ship.sold', 'register.fate.sold', 'register.fate.sold.yard', 'chron.captain.sold', 'chron.captain.sold.yard', 'log.sellUp', 'letter.sellUp', 'story.how.sold']) expect(TEXT[k], k).toBeDefined();
  });

  it('to the yard: sold on the way the history sends a hull nobody\'s lot takes, keeping only her drawing', { timeout: 30_000 }, () => {
    const s = base();
    refitted(s);
    lendersBroke(s);
    const id = s.ship.note;
    const here = s.ship.docked!;
    const decks = copy(s.ship.decks);
    const entries = s.sector.chronicle.length;
    expect(applyCommand(s, { c: 'sellUp' })).toBe(true);
    expect(s.ending).toMatchObject({ kind: 'sold', by: `#l${here}` });
    const sh = s.sector.ships[id]!;
    expect(sh.owner.startsWith('#p')).toBe(true);
    expect(sh.kept).toEqual({ decks, seams: s.ship.seams });
    const after = s.sector.chronicle.slice(entries);
    expect(after[0]).toMatchObject({ kind: 'captain.sold.yard', slots: { place: `#l${here}` } });
    expect(after.some((e) => e.kind === 'sold' || e.kind === 'sold.loan')).toBe(true);
    expect(legacyOf(s).run.to).toMatchObject({ yard: true });
  });

  it('a mortgage paid off before she was sold earns its unlocks; the sale alone doesn\'t', () => {
    const s = base();
    s.debt.principal = 20000;
    expect(applyCommand(s, { c: 'pay', amount: 20000 })).toBe(true);
    expect(s.ending).toMatchObject({ kind: 'free' });
    expect(applyCommand(s, { c: 'flyOn' })).toBe(true);
    const b = sellUpBill(s);
    expect(b).toMatchObject({ owed: 0, fee: 0 });
    expect(applyCommand(s, { c: 'sellUp' })).toBe(true);
    expect(s.money).toBe(b.cashAfter);
    expect(unlocksOf(s)).toContain('class.bullock');
  });
});

describe('a later run in the same sector (SPEC 16.3, Q89)', () => {
  it('her hull still on the lot years on, buyable, with her drawing and nothing else of that run', { timeout: 60_000 }, () => {
    const s = base();
    refitted(s);
    const id = s.ship.note;
    // Young enough that a lot still keeps her when the sector rolls on.
    s.sector.ships[id]!.built = s.sector.year - 2;
    const decks = copy(s.ship.decks);
    const hold = shipClass(s).hold;
    expect(applyCommand(s, { c: 'sellUp' })).toBe(true);
    const lender = s.ending!.by!;
    const { carry } = legacyOf(s);
    const a = rollForward(s.sector, carry, 'again-sold');
    expect(a.chronicle.filter((e) => e.kind === 'captain.sold')).toHaveLength(1);
    const sh = a.ships[id]!;
    expect(sh.owner).toBe(lender);
    expect(sh.kept).toEqual({ decks, seams: s.ship.seams });
    const next = newGame({ ...presetSetup('again-sold'), again: 'same' }, a);
    if (next.ship.note === id) {
      expect(next.ship.decks).toEqual(decks);
      return;
    }
    const sv = surveyOf(next, id)!;
    expect(sv).not.toBeNull();
    expect(sv.kept).toBe(true);
    expect(sv.stats.hold).toBe(hold);
    // Bought, she is as she was drawn.
    goAshore(next);
    quietShip(next);
    next.ship.docked = sv.at;
    next.ship.cargo = [];
    next.ship.mail = [];
    next.money = 1_000_000;
    expect(applyCommand(next, { c: 'buyShip', ship: id, more: 0 })).toBe(true);
    expect(next.ship.decks).toEqual(decks);
    expect(shipClass(next).hold).toBe(hold);
  });

  it('a refitted hull she still had at the end keeps her drawing; a run started in her has it', { timeout: 60_000 }, () => {
    const s = base();
    refitted(s);
    const id = s.ship.note;
    const decks = copy(s.ship.decks);
    s.ending = { kind: 'repossessed', t: s.time, flyOn: false };
    const { carry } = legacyOf(s);
    expect(carry.decks).toEqual(decks);
    // As drawn, nothing is carried.
    const plain = newGame(PINS.everyClass);
    plain.ending = { kind: 'repossessed', t: plain.time, flyOn: false };
    expect(legacyOf(plain).carry.decks).toBeUndefined();
    expect(plain.ship.decksKey).toBe(ownPlan('dray').decksKey);
    const a = rollForward(s.sector, carry, 'again-1');
    expect(a.ships[id]!.kept).toEqual({ decks, seams: s.ship.seams });
    // A run that starts in her (the start pointed at her: a test's shortcut) has her plan, through its checks.
    a.start = { ...a.start!, ship: id, port: a.ships[id]!.at };
    const next = newGame({ ...presetSetup('again-1'), again: 'same' }, a);
    expect(next.ship.note).toBe(id);
    expect(next.ship.decks).toEqual(decks);
    expect(next.ship.seams).toEqual(s.ship.seams);
    expect(shipClass(next).hold).toBe(shipClass(s).hold);
    expect(next.sector.ships[id]!.kept).toBeUndefined();
  });
});
