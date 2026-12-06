// Money (SPEC 6, 18.6): marks in and out, each with a receipt for the shoebox, and the run's tally.

import { applyFor } from './credit.ts';
import type { GameState, LoanThen, Tally } from './state.ts';

/** Receipts kept in the shoebox. */
const RECEIPTS_KEPT = 300;

function receipt(s: GameState, kind: string, amount: number): void {
  s.receipts.push({ t: s.time, kind, amount });
  if (s.receipts.length > RECEIPTS_KEPT) s.receipts.splice(0, s.receipts.length - RECEIPTS_KEPT);
}

export function earn(s: GameState, kind: keyof Tally['earned'], amount: number): void {
  if (amount <= 0) return;
  s.money += amount;
  s.tally.earned[kind] += amount;
  receipt(s, kind, amount);
}

export function spend(s: GameState, kind: keyof Tally['spent'], amount: number): void {
  if (amount <= 0) return;
  s.money -= amount;
  s.tally.spent[kind] += amount;
  receipt(s, kind, -amount);
}

/** Gear sold back (SPEC 11.6): money in, on a gear receipt, counted with what trade brought. */
export function soldGear(s: GameState, amount: number): void {
  if (amount <= 0) return;
  s.money += amount;
  s.tally.earned.trade += amount;
  receipt(s, 'gear', amount);
}

/**
 * A sitting at cards (SPEC 7.7): the marks crossed the table hand by hand (sim/cards.ts, which keeps the tally);
 * nobody writes a receipt for a bet, so the shoebox gets one slip for the sitting, up or down.
 */
export function sittingReceipt(s: GameState, net: number): void {
  if (net) receipt(s, 'cards', net);
}

export function emptyTally(): Tally {
  return {
    earned: { haul: 0, courier: 0, fare: 0, mail: 0, trade: 0, event: 0, cards: 0 },
    spent: { fuel: 0, rations: 0, dock: 0, goods: 0, mortgage: 0, fees: 0, penalty: 0, event: 0, fines: 0, wages: 0, shares: 0, upkeep: 0, credit: 0, bribes: 0, papers: 0, medical: 0, gear: 0, pirates: 0, favours: 0, cards: 0 },
    loans: 0, borrowed: 0, trips: 0, deadheads: 0, jobs: 0, late: 0, failed: 0, events: 0, hired: 0, fired: 0, quit: 0, faults: 0, adrift: 0, tows: 0, fires: 0,
    inspections: 0, bribes: 0, bluffs: 0, arrests: 0, impounds: 0, collectors: 0, deaths: 0, best: 0,
    met: 0, contactJobs: 0, smuggled: 0, ideas: 0, salvaged: 0, heard: 0,
    contacts: 0, patrols: 0, pirates: 0, chases: 0, escapes: 0, boarded: 0, fights: 0, won: 0, lost: 0, escorted: 0,
  };
}

/** A loan's money in hand (SPEC 7.3): not earned, but a receipt in the shoebox all the same. */
export function borrowed(s: GameState, amount: number): void {
  s.money += amount;
  s.tally.loans++;
  s.tally.borrowed += amount;
  receipt(s, 'loan', amount);
}

/** What she couldn't pay for (SPEC 8.7, 8.10): a tow, fuel, rations, or yard work. */
export type ShortReason = 'tow' | 'fuel' | 'rations' | 'yard';

/**
 * The one door every "can't pay" on the upkeep paths goes through (SPEC 20, "new debt"): the reason, the marks
 * short, and what to do once the money is in hand. It brings the application for an advance (sim/credit.ts
 * `applyFor`) and says no for now: the caller does its own fallback (a refusal, or the tow taking what there is),
 * and signing the form buys what she was short of. A command refused only because the form came is taken
 * (commands.ts), so the record replays.
 */
export function shortOfCash(s: GameState, reason: ShortReason, amount: number, then: LoanThen = { k: 'none' }): boolean {
  return applyFor(s, reason, amount, then);
}
