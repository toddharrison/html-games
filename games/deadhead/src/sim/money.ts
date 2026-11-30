// Money (SPEC 6, 18.6): marks in and out, each with a receipt for the shoebox, and the run's tally.

import type { GameState, Tally } from './state.ts';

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

export function emptyTally(): Tally {
  return {
    earned: { haul: 0, courier: 0, fare: 0, trade: 0, event: 0 },
    spent: { fuel: 0, rations: 0, dock: 0, goods: 0, mortgage: 0, fees: 0, penalty: 0, event: 0, fines: 0, wages: 0, shares: 0, upkeep: 0 },
    trips: 0, deadheads: 0, jobs: 0, late: 0, failed: 0, events: 0, hired: 0, fired: 0, quit: 0, faults: 0, adrift: 0, tows: 0, fires: 0,
  };
}

/** What she couldn't pay for (SPEC 8.7, 8.10): a tow, fuel, rations, or yard work. */
export type ShortReason = 'tow' | 'fuel' | 'rations' | 'yard';

/**
 * The one door every "can't pay" on the upkeep paths goes through (SPEC 20, "new debt"): the reason and the marks
 * short. In M3 it says no and changes nothing (a refused command changes nothing), and the caller does its own
 * fallback (a refusal, or the tow taking what there is). The new-debt step hooks in here to offer the
 * application for a loan, and returns true once the money is in hand.
 */
export function shortOfCash(_s: GameState, _reason: ShortReason, amount: number): boolean {
  return amount <= 0;
}
