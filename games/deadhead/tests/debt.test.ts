// The mortgage (SPEC 7.3, 4.4, 4.6): no bill on day 1; the 1st of each month after; interest and the
// minimum; a missed payment, a lien, repossession; catching up; paying off is the win; wires cost a fee.

import { describe, expect, it } from 'vitest';
import { MORTGAGE } from '../src/content/terms.ts';
import { DAY, DAYS_PER_MONTH } from '../src/content/tuning.ts';
import { applyCommand } from '../src/sim/commands.ts';
import { aheadRefused, aheadSum, payDebt, payday, payingHere, payRefused, wireFee } from '../src/sim/debt.ts';
import { newGame } from '../src/sim/newGame.ts';
import type { GameState } from '../src/sim/state.ts';
import { step } from '../src/sim/step.ts';
import { goAshore } from './helpers.ts';

const MONTH = DAY * DAYS_PER_MONTH;

function toMonth(s: GameState, m: number): void {
  s.time = m * MONTH;
  payday(s);
}

describe('the mortgage', () => {
  it('starts at the bill of sale, with nothing due in the first month', () => {
    const s = newGame('debt');
    // Her price is the lender's usual, or up or down by her survey if she is not a hull of the usual years (SPEC 8.11).
    expect(s.debt).toMatchObject({ principal: s.sector.start!.price, due: 0, missed: 0, lien: false });
    toMonth(s, 0);
    expect(s.debt.due).toBe(0);
  });

  it('on the 1st adds 1% interest and asks for the minimum, by letter', () => {
    const s = newGame('debt');
    const price = s.sector.start!.price;
    toMonth(s, 1);
    expect(s.debt.principal).toBe(price + price / 100);
    expect(s.debt.due).toBe(3000);
    expect(s.post.at(-1)!.key).toBe('letter.bill');
    toMonth(s, 1);
    expect(s.debt.due).toBe(3000);
  });

  it('a missed payment costs the late fee; the second brings a lien; the third, repossession', () => {
    const s = newGame('debt');
    toMonth(s, 1);
    toMonth(s, 2);
    expect(s.debt.missed).toBe(1);
    expect(s.debt.due).toBe(6000 + MORTGAGE.lateFee);
    expect(s.post.at(-1)!.key).toBe('letter.late');
    toMonth(s, 3);
    expect(s.debt.lien).toBe(true);
    expect(s.post.at(-1)!.key).toBe('letter.lien');
    toMonth(s, 4);
    expect(s.ending).toMatchObject({ kind: 'repossessed' });
    const t = s.tick;
    step(s);
    expect(s.tick).toBe(t + 1);
    expect(applyCommand(s, { c: 'wait', hours: 2 })).toBe(false);
  });

  it('catching up clears the count and the lien; paying it all is free and clear', () => {
    const s = newGame('debt');
    toMonth(s, 1);
    toMonth(s, 2);
    toMonth(s, 3);
    s.ship.docked = s.sector.start!.port;
    expect(payingHere(s)).toBe('desk');
    s.money = 1000000;
    expect(payDebt(s, s.debt.due)).toBe(true);
    expect(s.debt).toMatchObject({ missed: 0, lien: false, due: 0 });
    expect(payDebt(s, s.debt.principal)).toBe(true);
    expect(s.debt.principal).toBe(0);
    expect(s.ending).toMatchObject({ kind: 'free', flyOn: false });
    expect(applyCommand(s, { c: 'flyOn' })).toBe(true);
    expect(s.ending!.flyOn).toBe(true);
  });

  it('is paid at the desk ashore; a wire from any other port costs a fee (Q21); in flight it can\'t be paid', () => {
    const s = newGame('wire');
    toMonth(s, 1);
    expect(applyCommand(s, { c: 'pay', amount: 1000 })).toBe(false);
    goAshore(s);
    expect(applyCommand(s, { c: 'pay', amount: 1000 })).toBe(true);
    // The smallest port with no desk wires it too.
    const wire = s.sector.ports.filter((p) => p.lender < 0).sort((a, b) => a.size - b.size || a.place - b.place)[0]!;
    s.ship.docked = wire.place;
    expect(payingHere(s)).toBe('wire');
    const money = s.money;
    expect(payDebt(s, 1000)).toBe(true);
    expect(money - s.money).toBe(1000 + wireFee(1000));
    s.ship.docked = null;
    expect(payRefused(s, 100)).toBe('why.noLender');
  });

  it('next month\'s can be paid now: it comes off the ship today and the bill of the 1st asks for nothing (the user, 2026-12-05)', () => {
    const s = newGame('ahead');
    goAshore(s);
    s.money = 20000;
    expect(aheadSum(s)).toBe(MORTGAGE.minimum);
    expect(applyCommand(s, { c: 'payAhead' })).toBe(true);
    expect(s.debt).toMatchObject({ principal: s.sector.start!.price - MORTGAGE.minimum, ahead: MORTGAGE.minimum, due: 0 });
    expect(s.money).toBe(20000 - MORTGAGE.minimum);
    // One month at most.
    expect(aheadRefused(s)).toBe('why.aheadPaid');
    expect(applyCommand(s, { c: 'payAhead' })).toBe(false);
    toMonth(s, 1);
    expect(s.debt).toMatchObject({ due: 0, ahead: 0, missed: 0 });
    expect(s.post.at(-1)!.key).toBe('letter.billAhead');
    // The month after is billed as ever, and nothing was missed.
    toMonth(s, 2);
    expect(s.debt.due).toBe(MORTGAGE.minimum);
    expect(s.debt.missed).toBe(0);
    // Not while something is owing: that is paid first.
    expect(aheadRefused(s)).toBe('why.dueFirst');
    s.money = 100;
    s.debt.due = 0;
    expect(aheadRefused(s)).toBe('why.short');
  });
});
