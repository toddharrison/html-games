// In port (SPEC 4.3, 6.6, 5.8): docking and casting off, the dock fee per started day, passing time, fuel
// and rations from the market, and the news board. The calendar stands still while the captain walks the
// deck in port; it moves only for docking, undocking, passing time, and an incident.

import { BASE_PRICE, BUNKER_PRICE_PERCENT, DOCK_FEE, FUEL_UNIT, FUEL_UNITS_PER_TON, RATION_UNIT, RATIONS_PER_TON, SPREAD_PERCENT, STOCK_PER_TON } from '../content/economy.ts';
import { DAY, HOUR } from '../content/tuning.ts';
import { shipClass } from './course.ts';
import { collectPost } from './debt.ts';
import { rollArrival } from './events.ts';
import { deliver, makeBoard } from './jobs.ts';
import { impound } from './law.ts';
import { firstCargoChecked, firstJobDocked } from './firstJob.ts';
import { inspectAtBerth, lawWaiting } from './inspection.ts';
import { collectorsAtBerth } from './collectors.ts';
import { arriveTakenIn } from './boarding.ts';
import { addLog } from './log.ts';
import { buyPrice, GOOD_INDEX, market, remember } from './market.ts';
import { spend } from './money.ts';
import { routeDays } from './sector/world.ts';
import type { Flight, GameState } from './state.ts';
import { banter } from './banter.ts';
import { leaveAtPort, makeHall } from './crew.ts';
import { wakeForPort } from './body.ts';
import { standDown } from './orders.ts';
import { planOf } from './plans.ts';
import { settleTow } from './adrift.ts';
import { shortOfCash } from './money.ts';
import { creditArrival, refuseFavours } from './credit.ts';
import { checkRumours } from './rumours.ts';
import { ideaHere } from './work.ts';
import { towedIn } from './distress.ts';

export function portOf(s: GameState, place: number) {
  return s.sector.ports.find((p) => p.place === place) ?? null;
}

/**
 * She is in: customs, prices noted, cargo delivered, the post and the news picked up, the board read (SPEC 4.1).
 * `tow`: a hull she brought in tow on the flight that has just ended.
 */
export function arrive(s: GameState, place: number, tow?: Flight['tow']): void {
  // A hull in tow comes in with her (SPEC 6.9.10).
  towedIn(s, place, tow);
  s.ship.docked = place;
  s.ship.dockedAt = s.time;
  s.clock.pace = 'action';
  s.plan = null;
  addLog(s, 'log.arrive', { place: `#l${place}` });
  // Coming in wakes the ship (SPEC 10.6): the port's papers find the captain on her feet.
  wakeForPort(s, planOf(s));
  // The watch bill is done with: the hands go back to their posts (SPEC 10.3).
  standDown(s);
  firstJobDocked(s);
  // A tow is paid for (SPEC 8.7).
  settleTow(s);
  // Taken in by the law under way (M4b): the arrest here; else the inspection at the berth, before anything is
  // handed over (SPEC 13.4); delivery waits for it.
  if (s.law.escort) arriveTakenIn(s);
  else inspectAtBerth(s, firstCargoChecked(s, place));
  if (!lawWaiting(s)) berthBusiness(s);
  remember(s);
  makeBoard(s);
  // A creditor's pledge called, a job they demand, their favour pinned up (SPEC 7.3).
  creditArrival(s);
  // Anyone who decided to go goes now, saying why; the hall's board is read (SPEC 12.5).
  leaveAtPort(s);
  makeHall(s, true);
  banter(s, planOf(s), 'arrive', { place: `#l${place}` });
  collectPost(s);
  hearNews(s);
  // M5a: what she sees for herself settles what she heard (SPEC 14.2); a bad idea's step here (SPEC 7.1).
  checkRumours(s, { place, news: true });
  ideaHere(s);
  rollArrival(s);
  s.saveMarks++;
}

/**
 * What waits at a berth for the law to be done with her (SPEC 13.4, 7.3): the cargo handed over, a lien's
 * impound, a defaulted creditor's collectors.
 */
export function berthBusiness(s: GameState): void {
  if (s.ship.docked === null || (s.ending && !s.ending.flyOn)) return;
  deliver(s);
  impound(s);
  collectorsAtBerth(s);
}

/** The dock fee owed: per started day since she docked (SPEC 6.6). */
export function dockFee(s: GameState): number {
  const place = s.ship.docked;
  if (place === null) return 0;
  const days = Math.max(1, Math.ceil((s.time - s.ship.dockedAt) / DAY));
  return days * DOCK_FEE[portOf(s, place)?.size ?? 1]!;
}

/** Casting off: the harbour takes its fee (on account if the cash won't cover it) and the board is left behind. */
export function castOff(s: GameState): void {
  spend(s, 'dock', dockFee(s));
  refuseFavours(s);
  s.board = [];
  s.hall = [];
  s.ship.docked = null;
  s.wait = null;
}

/** Can time be passed here (SPEC 4.3)? A text key if not. */
export function waitRefused(s: GameState, hours: number): string | null {
  if (s.ship.docked === null) return 'why.notDocked';
  if (s.alerts.length > 0 || s.event) return 'why.lapseAlert';
  if (hours < 1 || hours > 24 * 7) return 'why.badHours';
  return null;
}

export function startWait(s: GameState, hours: number): void {
  s.wait = s.time + hours * HOUR;
  s.clock.pace = 'lapse';
  s.clock.paused = false;
  addLog(s, 'log.wait', { hours });
}

/**
 * A supply bought here: its price a unit, the units the market can spare, and the room aboard. Fuel from a
 * dry market comes out of the bunkering reserve (Q22): `reserve`, at the scarcity price, as much as she holds.
 */
export function supplyOffer(s: GameState, what: 'fuel' | 'rations'): { price: number; stock: number; room: number; reserve: boolean } | null {
  const place = s.ship.docked;
  const m = place === null ? null : market(s, place);
  if (!m) return null;
  const i = GOOD_INDEX[what];
  const perTon = what === 'fuel' ? FUEL_UNITS_PER_TON : RATIONS_PER_TON;
  const c = shipClass(s);
  const room = Math.max(0, what === 'fuel' ? c.tank - Math.ceil(s.ship.fuel / FUEL_UNIT) : c.stores - Math.ceil(s.ship.rations / RATION_UNIT));
  const ton = buyPrice(s, m, i);
  if (!ton) {
    if (what !== 'fuel') return null;
    const dry = Math.ceil((BASE_PRICE.fuel * BUNKER_PRICE_PERCENT * (100 + SPREAD_PERCENT)) / 10000);
    return { price: Math.ceil(dry / perTon), stock: room, room, reserve: true };
  }
  return { price: Math.ceil(ton / perTon), stock: Math.floor((m.stock[i]! * perTon) / STOCK_PER_TON), room, reserve: false };
}

/** Buy fuel or rations: false if the market can't spare them, she can't hold them, or the cash won't run to it. */
export function buySupply(s: GameState, what: 'fuel' | 'rations', units: number): boolean {
  const o = supplyOffer(s, what);
  if (!o || units <= 0 || units > o.room || units > o.stock) return false;
  if (units * o.price > s.money && !shortOfCash(s, what, units * o.price - s.money, { k: 'supply', what, units })) return false;
  const m = market(s, s.ship.docked!)!;
  const perTon = what === 'fuel' ? FUEL_UNITS_PER_TON : RATIONS_PER_TON;
  if (!o.reserve) m.stock[GOOD_INDEX[what]]! = Math.max(0, m.stock[GOOD_INDEX[what]]! - Math.ceil((units * STOCK_PER_TON) / perTon));
  spend(s, what, units * o.price);
  if (what === 'fuel') s.ship.fuel += units * FUEL_UNIT;
  else s.ship.rations += units * RATION_UNIT;
  remember(s);
  return true;
}

/** News of the run's months that has reached this port: as many days as the lanes from where it happened. */
export function newsHere(s: GameState, place: number): number[] {
  return s.news.filter((n) => heardAt(s, n, place)).map((n) => n.entry);
}

/** Has news reached a port (SPEC 5.8, 7.6): by traffic after the route's days, or in her mail before that. */
export function heardAt(s: GameState, n: GameState['news'][number], place: number): boolean {
  return byTraffic(s, n, place) || !!n.brought?.includes(place);
}

/** News reached a port by traffic (SPEC 6.9.6): it happened in this system, or a hull has come in from a system that had it. */
export function byTraffic(s: GameState, n: GameState['news'][number], place: number): boolean {
  const sys = s.sector.places[place]!.system;
  return sys === n.system || !!n.heard?.some((x) => x.system === sys);
}

/** A hull in from another system brings the news that system had when she left it (SPEC 6.9.6). */
export function carryNews(s: GameState, from: number, left: number, to: number, now: number): void {
  const a = s.sector.places[from]!.system;
  const b = s.sector.places[to]!.system;
  if (a === b) return;
  for (const n of s.news) {
    if (n.system === b || n.heard?.some((x) => x.system === b)) continue;
    const had = n.system === a ? n.t <= left : !!n.heard?.some((x) => x.system === a && x.t <= left);
    if (had) n.heard = [...(n.heard ?? []), { system: b, t: now }].sort((x, y) => x.system - y.system);
  }
}

/** Traffic's days between two systems (SPEC 5.8): 0 within one, -1 if no route goes. */
export function systemDays(s: GameState, a: number, b: number): number {
  if (a === b) return 0;
  const sec = s.sector;
  const w = { s: sec, geo: s.rng.politics, h: s.rng.politics, n: s.rng.names, year: sec.year, used: {} };
  return routeDays(w, a, b);
}

function hearNews(s: GameState): void {
  const fresh = newsHere(s, s.ship.docked!).filter((e) => s.sector.chronicle[e]!.fame >= 2);
  const last = fresh[fresh.length - 1];
  if (last !== undefined && !s.flags.includes(`news:${last}`)) {
    s.flags.push(`news:${last}`);
    addLog(s, 'log.news', { entry: last });
  }
}
