// The delivery receipt (SPEC 7.1, 18.6): every job settled (handed over, late, never delivered) is a line on the
// consignee's receipt, one paper a berth, which waits on the counter to be signed. Work the law objects to (a
// smuggled load, a bad idea) is written on a scrap in pencil instead, with no name on it and nothing to sign: it is
// pocketed. The money has changed hands as each job was settled (sim/jobs.ts `settle`); the paper is her seeing it.
// Either kind goes into the shoebox, to be sorted into the ledger when the accounts are next done (SPEC 10.3).

import { ACCOUNTS } from '../content/upkeep.ts';
import { DAY } from '../content/tuning.ts';
import { addLog } from './log.ts';
import { stopForPaper } from './law.ts';
import type { GameState, Job } from './state.ts';

/** Papers kept in the shoebox. */
const KEPT = 60;

/** Work the law objects to: a scrap, not a receipt. */
export function darkJob(j: Job): boolean {
  return !!j.smuggle || !!j.idea;
}

/** A job settled: its line on the receipt (or the scrap) on the counter, put out (and the clock stopped) if it isn't yet. */
export function receiptLine(s: GameState, j: Job, r: { pay: number; penalty: number; late: boolean }, gone: boolean): void {
  const dark = darkJob(j);
  let d = s.deliveries.find((x) => x.dark === dark);
  if (!d) {
    d = { t: s.time, place: s.ship.docked ?? -1, dark, lines: [] };
    s.deliveries.push(d);
    if (s.deliveries.length === 1) stopForPaper(s);
  }
  d.lines.push({
    kind: j.kind, giver: j.giver, from: j.from, good: j.good, tons: j.tons, ...(j.sacks ? { sacks: j.sacks } : {}),
    pay: r.pay, penalty: r.penalty, late: r.late, gone, loan: j.loan !== undefined,
  });
}

/** Sign the receipt on top (or pocket the scrap): it goes into the shoebox. False if there is none. */
export function signDelivery(s: GameState): boolean {
  const d = s.deliveries.shift();
  if (!d) return false;
  s.shoebox.push(d);
  if (s.shoebox.length > KEPT) s.shoebox.splice(0, s.shoebox.length - KEPT);
  if (!s.deliveries.length) s.clock.paused = false;
  addLog(s, d.dark ? 'log.scrapPocketed' : 'log.deliverySigned');
  s.saveMarks++;
  return true;
}

/** Papers waiting in the shoebox for the accounts (SPEC 10.3): receipts for money and delivery receipts since the ledger. */
export function unsorted(s: GameState): number {
  return s.shoebox.filter((d) => d.t > s.ledgerAt).length + s.receipts.filter((r) => r.t > s.ledgerAt).length;
}

/** The accounts are due (SPEC 10.3, 18.6): enough papers wait, or the oldest waiting has waited long enough. */
export function accountsDue(s: GameState): boolean {
  if (unsorted(s) >= ACCOUNTS.due) return true;
  // The oldest paper waiting: once it is `staleDays` old they are due, however few.
  const oldest = Math.min(...s.shoebox.filter((d) => d.t > s.ledgerAt).map((d) => d.t), ...s.receipts.filter((r) => r.t > s.ledgerAt).map((r) => r.t));
  return oldest !== Infinity && s.time - oldest >= ACCOUNTS.staleDays * DAY;
}
