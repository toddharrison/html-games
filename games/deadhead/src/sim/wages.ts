// Pay (SPEC 12.4, 18.6): wages fall due on the 1st and are paid by hand, a packet each on the mess table,
// the captain standing there. Who is paid and who waits is seen by everyone. A wage still owing at the next
// 1st is a missed payday: mood and loyalty fall, more for the tight-fisted, less for the loyal. Shares are
// paid out of every job's payout and every trade's profit as it comes in.

import { MOOD } from '../content/crew.ts';
import { DAY, DAYS_PER_MONTH } from '../content/tuning.ts';
import { crewOf, personById, traitPoints } from './crew.ts';
import { fixture } from './deck.ts';
import { addLog } from './log.ts';
import { spend } from './money.ts';
import { CAPTAIN } from './newGame.ts';
import { getPlan } from './plans.ts';
import type { GameState, Person } from './state.ts';

/** The 1st (SPEC 12.4): last month's wage still owing is a missed payday; this month's falls due (part of a month for a new hand). */
export function crewPayday(s: GameState): void {
  for (const p of crewOf(s)) {
    const c = p.crew!;
    if (c.terms !== 'wage') continue;
    if (c.owed > 0) {
      if (c.missed < 0) c.missed = 0;
      else {
        c.missed++;
        const loyal = c.loyalty >= MOOD.loyal ? 2 : 1;
        const more = traitPoints(c.traits, 'unpaid');
        c.mood = Math.max(0, c.mood + MOOD.missedMood - more);
        c.loyalty = Math.max(0, c.loyalty + Math.floor((MOOD.missed - more) / loyal));
        addLog(s, 'log.wagesMissed', { person: `#p${p.note}`, owed: c.owed });
      }
    } else if (s.time - c.hired > 15 * DAY) c.loyalty = Math.min(100, c.loyalty + MOOD.paid);
    const days = Math.min(DAYS_PER_MONTH, Math.max(1, Math.floor((s.time - c.hired) / DAY)));
    c.owed += Math.floor((c.wage * days) / DAYS_PER_MONTH);
  }
  if (crewOf(s).some((p) => p.crew!.owed > 0)) addLog(s, 'log.wagesDue', { n: crewOf(s).reduce((n, p) => n + p.crew!.owed, 0) });
}

/** Is the captain at the mess table, where the packets are made up (SPEC 18.6)? */
export function atMessTable(s: GameState): boolean {
  const me = personById(s, CAPTAIN)!;
  const t = me.task;
  return t?.kind === 'man' && t.doing && fixture(getPlan(s.ship.plan), t.station)?.kind === 'table';
}

/** Why a packet (or every packet, `who` -1) can't be paid now, as a text key, or null. */
export function payCrewRefused(s: GameState, who: number): string | null {
  if (!atMessTable(s)) return 'why.atTable';
  const owed = who < 0 ? crewOf(s).filter((p) => p.crew!.owed > 0) : [personById(s, who)].filter((p): p is Person => !!p?.crew && p.crew.owed > 0);
  if (!owed.length) return 'why.nothingOwed';
  if (who >= 0 && owed[0]!.crew!.owed > s.money) return 'why.short';
  if (who < 0 && owed[0]!.crew!.owed > s.money) return 'why.short';
  return null;
}

function payOne(s: GameState, p: Person): void {
  const c = p.crew!;
  spend(s, 'wages', c.owed);
  c.saved += c.owed;
  addLog(s, 'log.paidHand', { person: `#p${p.note}`, amount: c.owed });
  c.owed = 0;
  if (c.missed > 0) c.missed = 0;
}

/**
 * Pay a packet, or everyone's while the cash lasts (in ID order). Anyone still waiting when another was paid
 * sees it (SPEC 12.4): a little mood each time.
 */
export function payCrew(s: GameState, who: number): boolean {
  if (payCrewRefused(s, who)) return false;
  const paid: number[] = [];
  for (const p of crewOf(s)) {
    if ((who >= 0 && p.id !== who) || p.crew!.owed <= 0 || p.crew!.owed > s.money) continue;
    payOne(s, p);
    paid.push(p.id);
    if (who >= 0) break;
  }
  for (const p of crewOf(s)) {
    if (p.crew!.owed > 0 && !paid.includes(p.id)) {
      p.crew!.mood = Math.max(0, p.crew!.mood + MOOD.passedOver);
      addLog(s, 'log.passedOver', { person: `#p${p.note}` });
    }
  }
  s.saveMarks++;
  return true;
}

/** A share of money coming in (SPEC 12.4): each hand on a share takes theirs as it comes. */
export function shareOut(s: GameState, amount: number): void {
  if (amount <= 0) return;
  let total = 0;
  for (const p of crewOf(s)) {
    const c = p.crew!;
    if (c.terms !== 'share') continue;
    const cut = Math.floor((amount * c.share) / 100);
    if (cut <= 0) continue;
    spend(s, 'shares', cut);
    c.saved += cut;
    total += cut;
  }
  if (total > 0) addLog(s, 'log.shares', { total });
}

/** Wages owed aboard, all told. */
export function wagesOwed(s: GameState): number {
  return crewOf(s).reduce((n, p) => n + p.crew!.owed, 0);
}
