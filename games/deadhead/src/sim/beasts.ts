// Livestock in the hold (SPEC 8.2, 7.1): beasts aboard want feed and water once a day, given at the hold's
// tie-downs (else from the cargo hatch), the minutes by their tons. A day without and every lot of them is a day
// thinner; past `BEASTS.dieAfter` such days some die each day. A thin lot is worth less: the consignee docks a haul's
// pay, and a market pays less. In port the stockyard's hands see to them. The fair rota feeds them each morning.

import { BEASTS } from '../content/upkeep.ts';
import { DAY, HOUR, MINUTE } from '../content/tuning.ts';
import { stationSpot } from './tasks.ts';
import { tieDowns } from './papers.ts';
import { addLog } from './log.ts';
import type { Plan } from './deck.ts';
import type { GameState, Lot, Person } from './state.ts';

const beasts = (s: GameState): Lot[] => s.ship.cargo.filter((l) => l.good === 'livestock' && l.tons > 0);

/** Tons of beasts aboard, the open hold and any compartment. */
export function beastTons(s: GameState): number {
  return beasts(s).reduce((n, l) => n + l.tons, 0);
}

/** Where they are fed: the tie-downs, else the cargo hatch inside; null if she has neither. */
export function tendStation(plan: Plan): string | null {
  return tieDowns(plan) ?? plan.fixtures.find((f) => f.kind === 'cargoHatch' && stationSpot(plan, f.id))?.id ?? null;
}

/** The work of feeding them, ds. */
export function tendWork(s: GameState): number {
  return (BEASTS.minutes + beastTons(s) * BEASTS.minutesPerTon) * MINUTE;
}

/** How long since they were last fed, ds (0 with none aboard). */
export function sinceFed(s: GameState): number {
  return s.ship.fed === undefined || !beastTons(s) ? 0 : s.time - s.ship.fed;
}

/** Why she can't feed them now, a text key, or null. */
export function tendRefused(s: GameState, plan: Plan): string | null {
  if (!beastTons(s)) return 'why.noBeasts';
  if (s.ship.docked !== null) return 'why.yardFeeds';
  if (!tendStation(plan)) return 'why.noPlace';
  return null;
}

/** Fed: the day's clock starts again. */
export function finishTend(s: GameState, p: Person): void {
  if (!beastTons(s)) return;
  s.ship.fed = s.time;
  addLog(s, 'log.tended', { person: `#p${p.note}` });
}

/** The share of a lot's worth lost to its thin days, percent. */
export function thinPercent(lots: readonly Lot[]): number {
  const days = lots.reduce((n, l) => Math.max(n, l.good === 'livestock' ? l.thin ?? 0 : 0), 0);
  return Math.min(BEASTS.payMost, days * BEASTS.payPercent);
}

/** Each step: the clock on their feed, in port the yard's; bawling when it is due, and a day without counted. */
export function beastStep(s: GameState, dt: number): void {
  const lots = beasts(s);
  if (!lots.length) {
    delete s.ship.fed;
    return;
  }
  if (s.ship.fed === undefined || s.ship.docked !== null) {
    s.ship.fed = s.time;
    return;
  }
  const since = s.time - s.ship.fed;
  const due = BEASTS.dueHours * HOUR;
  if (since >= due && since - dt < due) addLog(s, 'log.beastsDue');
  if (since < BEASTS.everyHours * HOUR) return;
  // A day without: every lot thinner, and past the last of it some die.
  s.ship.fed += DAY;
  let dead = 0;
  for (const l of lots) {
    l.thin = (l.thin ?? 0) + 1;
    if (l.thin > BEASTS.dieAfter) {
      const n = Math.max(1, Math.floor((l.tons * BEASTS.diePercent) / 100));
      l.tons -= n;
      dead += n;
    }
  }
  s.ship.cargo = s.ship.cargo.filter((l) => l.tons > 0);
  addLog(s, dead ? 'log.beastsDied' : 'log.beastsHungry', { n: dead });
}
