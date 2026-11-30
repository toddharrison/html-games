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
    spent: { fuel: 0, rations: 0, dock: 0, goods: 0, mortgage: 0, fees: 0, penalty: 0, event: 0, fines: 0, wages: 0, shares: 0 },
    trips: 0, deadheads: 0, jobs: 0, late: 0, failed: 0, events: 0, hired: 0, fired: 0, quit: 0,
  };
}
