// The mortgage (SPEC 7.3, 4.4, 4.6): Free and Clear's terms. On the 1st of each month (from the second, so
// the run doesn't start on payday) interest is added and the minimum falls due; what is still owing at the
// next 1st is a missed payment: a late fee and a notice, a lien at the second, repossession at the third.
// Catching up clears the count. Payments go in at any lender's desk, or by wire from any port's dock office
// for a fee (Q21).
// Paying off the principal is the win. The lender writes, in a tone that follows the record (SPEC 18.6).

import { letterHere } from './mail.ts';
import { MORTGAGE } from '../content/terms.ts';
import { CREDIT } from '../content/credit.ts';
import { creditName } from './credit.ts';
import { liftImpound } from './law.ts';
import { DAY, DAYS_PER_MONTH } from '../content/tuning.ts';
import { addLog } from './log.ts';
import { spend } from './money.ts';
import { portOf } from './port.ts';
import type { Debt, GameState } from './state.ts';

export function openDebt(lender: number, principal: number): Debt {
  return { lender, principal, due: 0, missed: 0, lien: false, paid: 0, billed: 0, ahead: 0 };
}

/** The mortgage's terms (SPEC 4.4, 7.3): Free and Clear's, or Open Sky's; a crushing mortgage's minimum (M5b). */
export function mortgageTerms(s: GameState): { interestBp: number; minimum: number } {
  if (s.setup.mode === 'openSky') return { interestBp: MORTGAGE.openSky.interestBp, minimum: MORTGAGE.openSky.minimum };
  const crushing = s.setup.terms.mortgage === 'crushing';
  return { interestBp: MORTGAGE.interestBp, minimum: crushing ? Math.floor((MORTGAGE.minimum * MORTGAGE.crushingPercent) / 100) : MORTGAGE.minimum };
}

/** What the lender lends against her (SPEC 4.4): her price; Open Sky half of it; a crushing mortgage half as much again. */
export function principalFor(setup: { mode: string; terms: { mortgage: string } }, price: number): number {
  if (setup.mode === 'openSky') return Math.floor((price * MORTGAGE.openSky.pricePercent) / 100);
  return setup.terms.mortgage === 'crushing' ? Math.floor((price * MORTGAGE.crushingPercent) / 100) : price;
}

/**
 * A letter (SPEC 18.6, 7.6): posted where its writer is (`from`, a place; -1 handed to her in person), it travels as
 * mail and waits at a post office once it has got there (sim/mail.ts `letterHere`); posted where she is docked, or
 * handed to her, it is brought to her at the berth.
 */
export function postLetter(s: GameState, key: string, slots: Record<string, string | number>, from = -1): void {
  const here = s.ship.docked !== null && (from < 0 || from === s.ship.docked);
  s.post.push({ t: s.time, key, slots, read: here, from });
  if (here) addLog(s, 'log.postHere', { from: slots.creditor ?? slots.lender ?? '' });
}

function post(s: GameState, key: string, slots: Record<string, string | number> = {}): void {
  postLetter(s, key, { lender: `#o${s.debt.lender}`, ...slots }, s.sector.orgs[s.debt.lender]?.base ?? -1);
}

/** The month count since the run began (0 for the first). */
function monthOf(time: number): number {
  return Math.floor(time / (DAY * DAYS_PER_MONTH));
}

/** The 1st of the month (SPEC 4.3): the bill. Called once a month by the step. */
export function payday(s: GameState): void {
  const d = s.debt;
  const m = monthOf(s.time);
  if (m < 1 || m <= d.billed || d.principal <= 0) return;
  d.billed = m;
  if (d.due > 0) {
    d.missed++;
    creditName(s, CREDIT.name.mortgageMissed);
    d.due += MORTGAGE.lateFee;
    d.principal += MORTGAGE.lateFee;
  }
  const terms = mortgageTerms(s);
  d.principal += Math.floor((d.principal * terms.interestBp) / 10000);
  d.due += Math.min(terms.minimum, d.principal);
  // Paid in advance (SPEC 7.3): what she put down against this bill meets it.
  const met = Math.min(d.ahead, d.due);
  d.ahead -= met;
  d.due -= met;
  if (met > 0 && d.due === 0) {
    post(s, 'letter.billAhead', { sum: met, principal: d.principal });
    addLog(s, 'log.billAhead', { sum: met });
    return;
  }
  // Open Sky (SPEC 4.4, 7.3): never repossessed; from the third, the lender's collectors at its berths (sim/collectors.ts).
  if (d.missed >= MORTGAGE.repossessAt && s.setup.mode === 'openSky') {
    d.lien = true;
    post(s, 'letter.collectors', { due: d.due, principal: d.principal, missed: d.missed });
    addLog(s, 'log.billLate', { due: d.due });
    return;
  }
  if (d.missed >= MORTGAGE.repossessAt) {
    post(s, 'letter.repossessed', { due: d.due });
    s.ending = { kind: 'repossessed', t: s.time, flyOn: false };
    addLog(s, 'log.repossessed', { lender: `#o${d.lender}` });
    return;
  }
  if (d.missed >= MORTGAGE.lienAt) d.lien = true;
  const tone = d.missed === 0 ? 'letter.bill' : d.missed < MORTGAGE.lienAt ? 'letter.late' : 'letter.lien';
  post(s, tone, { due: d.due, principal: d.principal, missed: d.missed, fee: MORTGAGE.lateFee });
  addLog(s, d.missed ? 'log.billLate' : 'log.bill', { due: d.due });
}

/** How a payment can be made where she is: at a lender's desk, by wire from any dock office (Q21), or not at all (in flight). */
export function payingHere(s: GameState): 'desk' | 'wire' | null {
  const place = s.ship.docked;
  if (place === null) return null;
  const port = portOf(s, place);
  if (!port) return null;
  return port.lender >= 0 ? 'desk' : 'wire';
}

export function wireFee(amount: number): number {
  return Math.max(MORTGAGE.wireLeast, Math.floor((amount * MORTGAGE.wirePerThousand) / 1000));
}

/** Why a payment can't be made, as a text key, or null. */
export function payRefused(s: GameState, amount: number): string | null {
  const how = payingHere(s);
  if (!how) return 'why.noLender';
  if (amount <= 0 || amount > s.debt.principal) return 'why.badSum';
  const fee = how === 'wire' ? wireFee(amount) : 0;
  if (amount + fee > s.money) return 'why.short';
  return null;
}

/** Pay `amount` off the mortgage: the arrears first, the rest off the principal. */
export function payDebt(s: GameState, amount: number): boolean {
  if (payRefused(s, amount)) return false;
  if (payingHere(s) === 'wire') spend(s, 'fees', wireFee(amount));
  spend(s, 'mortgage', amount);
  creditMortgage(s, amount);
  return true;
}

/** What next month's payment costs now (SPEC 7.3): the minimum, less what is already down against it; 0 when it is met. */
export function aheadSum(s: GameState): number {
  return Math.max(0, Math.min(mortgageTerms(s).minimum, s.debt.principal) - s.debt.ahead);
}

/** Why next month's can't be paid now (a text key), or null: nothing owing first, and one month ahead at most. */
export function aheadRefused(s: GameState): string | null {
  if (!payingHere(s)) return 'why.noLender';
  if (s.debt.due > 0) return 'why.dueFirst';
  const sum = aheadSum(s);
  if (sum <= 0) return 'why.aheadPaid';
  return payRefused(s, sum);
}

/**
 * Next month's payment made now (SPEC 7.3; the user, 2026-12-05): it comes off what she owes today, and the
 * lender holds it against the bill of the 1st, which then asks for nothing.
 */
export function payAhead(s: GameState): boolean {
  if (aheadRefused(s)) return false;
  const sum = aheadSum(s);
  if (!payDebt(s, sum)) return false;
  if (s.debt.principal > 0) {
    s.debt.ahead += sum;
    addLog(s, 'log.paidAhead', { sum });
  }
  return true;
}

/** `amount` against the mortgage (a payment, or Open Sky's collectors' take): arrears first, the rest off the principal. */
export function creditMortgage(s: GameState, amount: number): void {
  const d = s.debt;
  d.principal -= amount;
  d.paid += amount;
  d.due = Math.max(0, d.due - amount);
  if (d.due === 0 && (d.missed > 0 || d.lien)) {
    d.missed = 0;
    d.lien = false;
    post(s, 'letter.caughtUp');
  }
  addLog(s, 'log.paid', { amount, principal: d.principal });
  liftImpound(s);
  if (d.principal <= 0) {
    d.principal = 0;
    d.due = 0;
    // Open Sky has no win (SPEC 4.4): she is clear of the lender, and flies on.
    if (s.setup.mode !== 'openSky') s.ending = { kind: 'free', t: s.time, flyOn: false };
    post(s, 'letter.paidInFull');
    addLog(s, 'log.free', { lender: `#o${d.lender}` });
  }
  s.saveMarks++;
}

/** Letters waiting are picked up at whatever port she docks at (M1b: the post travels ahead of her). */
export function collectPost(s: GameState): void {
  const here = s.ship.docked;
  if (here === null) return;
  // Only what has reached this post office (SPEC 7.6); the rest is still on its way.
  const waiting = s.post.filter((l) => !l.read && letterHere(s, l, here));
  if (!waiting.length) return;
  for (const l of waiting) l.read = true;
  addLog(s, 'log.post', { n: waiting.length });
}
