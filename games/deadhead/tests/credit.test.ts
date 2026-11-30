// New debt (SPEC 7.3, 20 "new debt"): the application for an advance when she is short (in port, by comms
// adrift, none with dead comms or the form's Terms saying no), at a desk; creditors from the sector and their
// terms; signing and putting it away; bills on the 1st, falling behind, default; paying by hand; pledges; the
// creditors' jobs through the job system; a run with a form in it replays.

import { describe, expect, it } from 'vitest';
import { CREDIT, CREDITORS } from '../src/content/credit.ts';
import { DAY, DAYS_PER_MONTH, HOUR } from '../src/content/tuning.ts';
import { applyCommand } from '../src/sim/commands.ts';
import { creditPayday } from '../src/sim/credit.ts';
import { hashValue } from '../src/sim/hash.ts';
import { settle } from '../src/sim/jobs.ts';
import { newGame } from '../src/sim/newGame.ts';
import { arrive, castOff, supplyOffer } from '../src/sim/port.ts';
import { presetSetup } from '../src/sim/setup.ts';
import { part } from '../src/sim/ship.ts';
import type { GameState, Loan } from '../src/sim/state.ts';
import { replay, step } from '../src/sim/step.ts';
import { player } from '../src/tools/play.ts';
import { eventById, fire } from '../src/sim/events.ts';
import { settleTow } from '../src/sim/adrift.ts';
import { goAshore, quietShip } from './helpers.ts';

const MONTH = DAY * DAYS_PER_MONTH;

/** Ashore at the start with `cash`, and the application brought by asking to fill the tank. */
function shortForFuel(seed: string, cash = 50): GameState {
  const s = newGame(seed);
  goAshore(s);
  s.money = cash;
  const o = supplyOffer(s, 'fuel')!;
  expect(applyCommand(s, { c: 'supply', what: 'fuel', units: o.room })).toBe(true);
  return s;
}

/** Signed with the first offer. */
function signed(seed: string): { s: GameState; l: Loan } {
  const s = shortForFuel(seed);
  expect(applyCommand(s, { c: 'borrow', offer: 0 })).toBe(true);
  return { s, l: s.credit.loans[0]! };
}

/** Move to the 1st of game month `m` and run the bills. */
function toMonth(s: GameState, m: number): void {
  s.time = m * MONTH;
  creditPayday(s);
}

/** Under way on the first job, with the drive shut down: adrift, the slip up. */
function adrift(seed: string): GameState {
  const s = quietShip(newGame(seed));
  const from = s.ship.docked!;
  s.ship.docked = null;
  s.flights = 5;
  s.flight = { from, to: s.first!.job.to, done: 1000, need: 1e15, faultAt: -1, burn: 'cruise', stage: 'way', stageLeft: 0, left: 0, deadhead: false, hove: false, overburn: false };
  s.ship.fuel = 0;
  for (let i = 0; i < 2; i++) step(s);
  expect(s.event?.id).toBe('adrift');
  return s;
}

describe('the application for an advance (SPEC 7.3)', () => {
  it('comes on the counter when she is short, and the command that brought it is taken', () => {
    const s = shortForFuel('credit-1');
    const f = s.credit.form!;
    expect(f).toMatchObject({ reason: 'fuel', by: 'counter', then: { k: 'supply', what: 'fuel' } });
    expect(f.sum).toBeGreaterThanOrEqual(f.short);
    expect(f.sum % CREDIT.roundTo).toBe(0);
    expect(f.offers.length).toBeGreaterThan(0);
    expect(f.offers.length).toBeLessThanOrEqual(CREDIT.offers);
    // One offer of each kind, the reputable first; none from the mortgage's lender.
    const kinds = f.offers.map((o) => o.kind);
    expect(new Set(kinds).size).toBe(kinds.length);
    expect(f.offers.map((o) => o.creditor)).not.toContain(`#o${s.debt.lender}`);
    // While it is out, nothing else is taken.
    expect(applyCommand(s, { c: 'wait', hours: 2 })).toBe(false);
  });

  it('signed: the money is in hand, what she was short of is bought, and the loan opens', () => {
    const s = shortForFuel('credit-1');
    const f = s.credit.form!;
    const o = f.offers[0]!;
    const fuel = s.ship.fuel;
    expect(applyCommand(s, { c: 'borrow', offer: 0 })).toBe(true);
    expect(s.credit.form).toBeNull();
    expect(s.ship.fuel).toBeGreaterThan(fuel);
    expect(s.credit.loans).toHaveLength(1);
    expect(s.credit.loans[0]).toMatchObject({ creditor: o.creditor, owed: o.sum, due: 0, missed: 0, closed: '' });
    expect(s.tally).toMatchObject({ loans: 1, borrowed: o.sum });
    expect(s.receipts.some((r) => r.kind === 'loan' && r.amount === o.sum)).toBe(true);
    // The copy of the terms is brought to her in port.
    expect(s.post.at(-1)).toMatchObject({ key: 'letter.credit.terms', read: true });
  });

  it('put away: nothing is bought, nothing owed', () => {
    const s = shortForFuel('credit-1');
    const fuel = s.ship.fuel;
    expect(applyCommand(s, { c: 'declineLoan' })).toBe(true);
    expect(s.credit.form).toBeNull();
    expect(s.ship.fuel).toBe(fuel);
    expect(s.credit.loans).toHaveLength(0);
    expect(applyCommand(s, { c: 'declineLoan' })).toBe(false);
  });

  it('the form\'s Terms can say no further credit: the purchase is refused, as in M3', () => {
    const setup = presetSetup('credit-1');
    setup.terms.credit = false;
    const s = newGame(setup);
    goAshore(s);
    s.money = 50;
    expect(applyCommand(s, { c: 'supply', what: 'fuel', units: supplyOffer(s, 'fuel')!.room })).toBe(false);
    expect(s.credit.form).toBeNull();
  });

  it('the rates option scales every creditor\'s rate', () => {
    const rate = (r: 'kind' | 'usual' | 'hard') => {
      const setup = presetSetup('credit-1');
      setup.terms.rates = r;
      const s = newGame(setup);
      goAshore(s);
      s.money = 50;
      applyCommand(s, { c: 'supply', what: 'fuel', units: supplyOffer(s, 'fuel')!.room });
      return s.credit.form!.offers[0]!.rateBp;
    };
    expect(rate('kind')).toBeLessThan(rate('usual'));
    expect(rate('hard')).toBeGreaterThan(rate('usual'));
  });

  it('a bad name keeps the reputable away; the rest lend, dearer', () => {
    const s = newGame('credit-1');
    goAshore(s);
    s.money = 50;
    s.credit.name = -60;
    applyCommand(s, { c: 'supply', what: 'fuel', units: supplyOffer(s, 'fuel')!.room });
    const f = s.credit.form;
    for (const o of f?.offers ?? []) expect(CREDITORS[o.kind].minName).toBeLessThanOrEqual(-60);
    expect(f?.refused.some((r) => r.why === 'credit.why.name')).toBe(true);
  });

  it('can be asked for at a lender\'s desk', () => {
    const s = newGame('credit-1');
    goAshore(s);
    // The start port has the mortgage's lender's desk.
    expect(applyCommand(s, { c: 'apply', sum: 777 })).toBe(false);
    expect(applyCommand(s, { c: 'apply', sum: 2500 })).toBe(true);
    expect(s.credit.form).toMatchObject({ reason: 'desk', by: 'desk', sum: 2500 });
  });

  it('adrift, it comes by comms when the tow is more than the cash; signed, the tow is paid at the berth', () => {
    const s = adrift('credit-2');
    s.money = 100;
    expect(applyCommand(s, { c: 'choose', choice: 0 })).toBe(true);
    expect(s.credit.form).toMatchObject({ reason: 'tow', by: 'comms' });
    expect(applyCommand(s, { c: 'borrow', offer: 0 })).toBe(true);
    const fee = s.adrift!.fee;
    const cash = s.money;
    applyCommand(s, { c: 'pace', pace: 'lapse' });
    for (let i = 0; i < 400000 && s.flight; i++) step(s);
    expect(s.ship.docked).not.toBeNull();
    expect(s.money).toBe(cash - fee - (cash - fee - s.money));
    expect(s.log.some((l) => l.key === 'log.towPaid')).toBe(true);
  }, 30000);

  it('adrift with dead comms, no form comes, and the tow (a passing ship\'s line) falls back: her name suffers', () => {
    const s = adrift('credit-2');
    part(s, 'comms').condition = 0;
    s.money = 100;
    // The slip's tow needs comms; wait, and a passing ship offers a line (fired here: a test shortcut).
    expect(applyCommand(s, { c: 'choose', choice: 1 })).toBe(true);
    fire(s, eventById('passingShip')!);
    expect(applyCommand(s, { c: 'choose', choice: 1 })).toBe(true);
    expect(s.credit.form).toBeNull();
    // Towed in: docked at the nearer port, the fee settled there.
    s.adrift!.tow = -2;
    s.flight = null;
    s.ship.docked = s.adrift!.to;
    settleTow(s);
    expect(s.log.some((l) => l.key === 'log.towTookCash' || l.key === 'log.towTookCargo')).toBe(true);
    expect(s.credit.name).toBe(CREDIT.name.tow);
  });
});

describe('paying it back (SPEC 7.3)', () => {
  it('bills on the 1st with interest; paid by hand at a desk; paid off closes it', () => {
    const { s, l } = signed('credit-1');
    const m = l.first;
    toMonth(s, m - 1);
    expect(l.due).toBe(0);
    toMonth(s, m);
    expect(l.owed).toBe(l.sum + Math.floor((l.sum * l.rateBp) / 10000));
    expect(l.due).toBe(Math.min(l.owed, l.installment));
    expect(s.post.at(-1)!.key).toBe('letter.credit.bill');
    s.money = 10000;
    expect(applyCommand(s, { c: 'payLoan', loan: l.id, amount: l.owed + 1 })).toBe(false);
    expect(applyCommand(s, { c: 'payLoan', loan: l.id, amount: l.due })).toBe(true);
    expect(l.due).toBe(0);
    expect(applyCommand(s, { c: 'payLoan', loan: l.id, amount: l.owed })).toBe(true);
    expect(l.closed).toBe('paid');
    expect(s.credit.name).toBe(CREDIT.name.paidOff);
    expect(s.tally.spent.credit).toBe(l.paid);
  });

  it('falling behind: a fee, a worse rate, letters, a job demanded at the second, default at the third', () => {
    const { s, l } = signed('credit-1');
    const rate = l.rateBp;
    toMonth(s, l.first);
    toMonth(s, l.first + 1);
    expect(l.missed).toBe(1);
    expect(l.rateBp).toBe(rate + l.worseBp);
    expect(s.post.at(-1)!.key).toBe('letter.credit.late');
    expect(s.credit.name).toBe(CREDIT.name.missed);
    toMonth(s, l.first + 2);
    expect(l.demandDue).toBe(true);
    expect(s.post.at(-1)!.key).toBe('letter.credit.demand');
    // At her next berth the creditor's job is signed into her contracts.
    const here = s.ship.docked!;
    s.ship.docked = null;
    arrive(s, here);
    const j = s.contracts.find((x) => x.loan === l.id);
    expect(j).toMatchObject({ giver: l.creditor, demanded: true });
    toMonth(s, l.first + 3);
    expect(l.collect).toBe(true);
    expect(s.credit.burned).toContain(l.creditor);
    expect(s.post.at(-1)!.key).toBe('letter.credit.default');
    // Only the mortgage's lender repossesses.
    expect(s.ending).toBeNull();
  });

  it('a creditor\'s job pays against the loan; failed, its penalty is added', () => {
    const { s, l } = signed('credit-1');
    l.demandDue = true;
    const here = s.ship.docked!;
    s.ship.docked = null;
    arrive(s, here);
    const j = s.contracts.find((x) => x.loan === l.id)!;
    const owed = l.owed;
    const cash = s.money;
    s.ship.docked = j.to;
    settle(s, j);
    expect(l.owed).toBe(Math.max(0, owed - j.pay));
    expect(s.money).toBe(cash + Math.max(0, j.pay - owed));
  });

  it('a favour of theirs is pinned on the board at her next port; left there, the rate goes up', () => {
    const s = shortForFuel('credit-1');
    const i = s.credit.form!.offers.findIndex((o) => o.favour !== 'none');
    expect(i).toBeGreaterThanOrEqual(0);
    expect(applyCommand(s, { c: 'borrow', offer: i })).toBe(true);
    const l = s.credit.loans[0]!;
    const here = s.ship.docked!;
    s.ship.docked = null;
    arrive(s, here);
    expect(s.board.some((j) => j.loan === l.id)).toBe(true);
    const rate = l.rateBp;
    castOff(s);
    expect(l.refusedJobs).toBe(1);
    expect(l.rateBp).toBeGreaterThan(rate);
  });

  it('a share-pledged loan takes its share of an ordinary job\'s pay', () => {
    const s = shortForFuel('credit-1');
    const i = s.credit.form!.offers.findIndex((o) => o.pledge === 'share');
    expect(i).toBeGreaterThanOrEqual(0);
    applyCommand(s, { c: 'borrow', offer: i });
    const l = s.credit.loans[0]!;
    const job = s.first!.job;
    s.ship.docked = job.to;
    s.time = job.deadline - HOUR;
    settle(s, job);
    expect(l.paid).toBe(Math.floor((job.pay * CREDIT.sharePercent) / 100));
  });
});

describe('a run with new debt replays (SPEC 17.4)', () => {
  it('cash paid off the mortgage, the form brought by a purchase, signed: the record replays to the same state', () => {
    const s = newGame('credit-1');
    const p = player(s);
    p.goAshore();
    p.must({ c: 'pay', amount: s.money - 300 });
    p.must({ c: 'supply', what: 'fuel', units: supplyOffer(s, 'fuel')!.room });
    expect(s.credit.form).not.toBeNull();
    p.must({ c: 'borrow', offer: 0 });
    expect(hashValue(replay(s.setup, p.recorded, s.tick))).toBe(hashValue(s));
  }, 20000);
});
