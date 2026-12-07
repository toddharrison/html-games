// The fleet (SPEC 6.9): every ton that moves between ports is in a hull that exists. The chronicle's freighters
// afloat work as themselves; tramps are fitted out where the trade pays and laid up where it doesn't. A master in
// port loads what pays best a day among the ports her class can reach on one tank (the player's own rule), the lots
// come out of one market's stock when she sails and go into another's when she arrives, and her purse says
// whether she goes on. Stepped a day at a time, hulls in ID order, rolls on the `fleet` stream.

import { stretchHours, wayPrice } from './way.ts';
import {
  BASE_PRICE, BURNS, DOCKING_DS, FUEL_UNITS_PER_TON, FULL_HOLD_SLOWER_PERCENT, STOCK_PER_TON, TRAFFIC, WARM_UP_DAYS,
} from '../content/economy.ts';
import { DISTRESS } from '../content/distress.ts';
import { FLEET, RAIDS } from '../content/fleet.ts';
import { GOODS, type Good } from '../content/goods.ts';
import { MAIL } from '../content/mail.ts';
import { CLASSES, TRADE_CLASSES } from '../content/ships/classes.ts';
import { AUTOPILOT_EXTRA_PERCENT, DAY, DAYS_PER_MONTH, HOUR } from '../content/tuning.ts';
import { routeBetween, type Route } from './course.ts';
import { loadMail, landMail, mailRate, reachDays } from './mail.ts';
import { carryNews } from './port.ts';
import { cut, fronts, GOOD_INDEX, lawAt, market, marketDay, openMarkets, priceFactor } from './market.ts';
import { nextInt } from './rng.ts';
import { familyName, givenName, shipName } from './sector/names.ts';
import { heldForHer } from './sector/present.ts';
import type { Sector } from './sector/types.ts';
import { nameOf, type World } from './sector/world.ts';
import type { GameState, Hull } from './state.ts';
import { liesOver, stormAt } from './weather.ts';

export type HullClass = Hull['cls'];

/**
 * What a class's hold takes (SPEC 6.9.1, 8.9.1): every good, or only her own (a Tun's fuel and ice), by the good's
 * place in `GOODS`. Kept by the class and what its table says today.
 */
const TAKES: Record<string, readonly boolean[]> = {};
function takes(cls: HullClass): readonly boolean[] {
  const own = CLASSES[cls].carries;
  return (TAKES[`${cls}/${own ? own.join() : '*'}`] ??= GOODS.map((g) => !own || own.includes(g)));
}
const FUEL = GOODS.indexOf('fuel');

// Routes: the shortest way between two ports, remembered for a sector as it stands (its charted lanes and the
// day's distances). A lookup only, never iterated.
interface Passage {
  ds: number;
  fuel: number;
  onTheWay: number;
  hours: number;
}
// One sector's routes and passages at a time: a lookup worked out from the sector alone, never iterated.
let routes: { sec: Sector; dist: Sector['distances']; key: string; at: Record<number, Route | null>; way: Record<number, Passage | null> } | null = null;

function routesOf(sec: Sector): NonNullable<typeof routes> {
  // The lanes' days are in the key: a front (SPEC 5.11.2) makes one longer for a while. The distances are a new
  // list whenever the sky's motion reckons them again (SPEC 5.11.1).
  const key = `${sec.lanes.reduce((n, l) => n + (l.charted >= 0 ? 1 + l.days * 7 : 0), 0)}/${sec.ports.length}/${sec.distances.length}`;
  if (!routes || routes.sec !== sec || routes.key !== key || routes.dist !== sec.distances) routes = { sec, dist: sec.distances, key, at: {}, way: {} };
  return routes;
}

function routeOf(sec: Sector, from: number, to: number): Route | null {
  const had = routesOf(sec);
  const lo = Math.min(from, to);
  const hi = Math.max(from, to);
  const k = lo * 100000 + hi;
  if (!(k in had.at)) had.at[k] = routeBetween(sec, lo, hi);
  return had.at[k]!;
}

/**
 * A passage for a class: ds under way with a watch kept and docking at both ends, the fuel in all, and how much of
 * it is bought on the way (SPEC 10.2, 6.9.2). She bunkers at a lane's way station, half way over, where the sector
 * keeps them (`FLEET.wayStations`), so the longest stretch between bunkers is what her tank must hold: cruise if
 * it does, economy if only that does, null if neither.
 */
export function passage(sec: Sector, cls: HullClass, from: number, to: number, full: boolean): Passage | null {
  const kept = routesOf(sec).way;
  const k = ((TRADE_CLASSES.indexOf(cls) * 2 + (full ? 1 : 0)) * 100000 + from) * 100000 + to;
  if (kept[k] === undefined) {
    const route = routeOf(sec, from, to);
    kept[k] = route ? reckon(route, cls, full ? CLASSES[cls].hold : 0) : null;
  }
  return kept[k]!;
}

function reckon(route: Route, cls: HullClass, tons: number): Passage | null {
  const c = CLASSES[cls];
  const slow = Math.floor((FULL_HOLD_SLOWER_PERCENT * Math.min(tons, c.hold) * 100) / c.hold);
  // Hours between bunkers: the lanes' halves split the way.
  const stretches = stretchHours(route);
  for (const burn of ['cruise', 'economy'] as const) {
    const rate = Math.floor((c.speed * BURNS[burn].speed * 10000) / (10000 + slow));
    const burnt = (hours: number) => {
      const helm = Math.ceil((hours * HOUR * 100 * 100) / rate);
      const auto = Math.ceil((helm * (100 + AUTOPILOT_EXTRA_PERCENT)) / 100);
      return Math.ceil((auto * c.fuelPerDay * BURNS[burn].fuel) / (DAY * 100));
    };
    const each = stretches.map(burnt);
    if (each.some((f) => f > c.tank)) continue;
    const fuel = each.reduce((a, b) => a + b, 0);
    const helm = Math.ceil((route.hours * HOUR * 100 * 100) / rate);
    return { ds: helm + 2 * DOCKING_DS + (stretches.length - 1) * FLEET.bunkerStop * HOUR, fuel, onTheWay: fuel - each[0]!, hours: route.hours };
  }
  return null;
}

/** A hull's name and her master's, whoever she is. */
export function hullName(s: GameState, h: Hull): string {
  return h.note >= 0 ? nameOf(s.sector.ships[h.note]!) : h.name;
}

export function hullMaster(s: GameState, h: Hull): string {
  if (h.note < 0) return h.master;
  const who = s.sector.people[s.sector.ships[h.note]!.captain];
  return who ? `${who.given} ${who.family}` : h.master;
}

/** Is she a runner (SPEC 6.9.2)? By her own number, so it never changes. */
function runner(h: Hull): boolean {
  return (Math.imul(h.id + 7, 0x9e3779b1) >>> 8) % FLEET.runnerOneIn === 0;
}

const midAt = (i: number, stock: number, target: number) => Math.max(1, Math.floor((BASE_PRICE[GOODS[i]!] * priceFactor(stock, target)) / 100));

/** A day's reckoning, shared by the hulls that look that day: the law on each good at each port. */
interface Day {
  /** Robberies of late by water (`raided`'s keys), reckoned once. */
  raided: Record<string, number> | null;
  law: Record<number, number[]>;
  /** The best voyage out of a port for a class, for a master thinking of going there empty. */
  out: Record<string, Prospect | null>;
  /** Each port's price factors as its stock stands, and what has sailed between a pair; dropped when a hull changes them. */
  factor: Record<number, number[]>;
  sailed: Record<number, number[]> | null;
  waiting: Record<number, number>;
  /** The systems at a front today (the mail's rate reads them), reckoned once. */
  fronts?: number[];
}
const newDay = (): Day => ({ law: {}, out: {}, factor: {}, sailed: null, waiting: {}, raided: null });

function factorsOf(day: Day, m: GameState['markets'][number]): number[] {
  return (day.factor[m.place] ??= m.target.map((t, i) => (t ? priceFactor(m.stock[i]!, t) : 0)));
}

/** Each good at a port: -1 where it is banned (no shipper sends it), else 0. */
function lawOf(s: GameState, day: Day, place: number): number[] {
  return (day.law[place] ??= GOODS.map((g) => {
    return lawAt(s, place, g) === 'banned' ? -1 : 0;
  }));
}

/** What a ton pays a day of the way, by how dear the good is where it is going (SPEC 6.9.2): a short port pays over the rate. */
const freightAt = (factor: number) => Math.floor((FLEET.freight * Math.max(100, Math.min(FLEET.dearest, factor))) / 100);

/** A stretch of water as the raids are counted on it: a lane, or (off the lanes) a system. */
export const water = (lane: number, system: number) => (lane >= 0 ? `l${lane}` : `y${system}`);

/** The robberies and takings of the last `RAIDS.shunDays` days, by water (SPEC 6.9.7). */
export function raided(s: GameState, now = s.time): Record<string, number> {
  const out: Record<string, number> = {};
  for (const r of s.raids) {
    if ((r.what !== 'robbed' && r.what !== 'taken') || now - r.t > RAIDS.shunDays * DAY || r.t > now) continue;
    const k = water(r.lane, r.system);
    out[k] = (out[k] ?? 0) + 1;
  }
  return out;
}

/** The most raided stretch of the way between two ports: its count of late (SPEC 6.9.7). */
export function raidsOnWay(s: GameState, from: number, to: number, counts: Record<string, number> = raided(s)): number {
  const route = routeOf(s.sector, from, to);
  let most = 0;
  if (route) for (const l of route.legs) most = Math.max(most, counts[water(l.kind === 'lane' ? l.lane : -1, l.system)] ?? 0);
  return most;
}

/** Would a master who isn't a runner go that way (SPEC 6.9.7)? Not over water raided `RAIDS.shunAt` times of late. */
function shunned(s: GameState, day: Day, from: number, to: number): boolean {
  if (!s.raids.length) return false;
  day.raided ??= raided(s);
  return raidsOnWay(s, from, to, day.raided) >= RAIDS.shunAt;
}

export interface Load {
  to: number;
  lots: Hull['lots'];
  /** What the voyage should clear: the freight less fuel and fees. */
  profit: number;
  ds: number;
  /** Fuel in all, and the part of it bought at way stations. */
  fuel: number;
  onTheWay: number;
  /** A packet's fares (SPEC 6.9.1): how many, and what they and the sacks pay, in `profit` already. */
  fares?: number;
  faresPay?: number;
}

export interface Prospect {
  /** Marks a day cleared over the days there and the turnaround. */
  perDay: number;
  load: Load;
}

/** Tons already on their way from here to there (a master knows who sailed before her), by good. */
function sailed(s: GameState, day: Day, from: number, to: number): readonly number[] {
  if (!day.sailed) {
    day.sailed = {};
    for (const h of s.fleet) if (h.to >= 0 && h.lots.length) count(day.sailed, h.at, h.to, h.lots);
  }
  return day.sailed[from * 100000 + to] ?? NONE;
}

const NONE: readonly number[] = GOODS.map(() => 0);

function count(sailed: Record<number, number[]>, from: number, to: number, lots: Hull['lots'], sign = 1): void {
  const row = (sailed[from * 100000 + to] ??= GOODS.map(() => 0));
  for (const l of lots) row[GOOD_INDEX[l.good]]! += sign * l.tons;
}

/**
 * The best hold for a class from one port to another as the two markets stand (SPEC 6.9.2): a few tons at a time
 * of whichever good is dearest there against here, the gap closing as she loads, until the hold is full or no gap
 * is worth a shipper's freight (6.4's own least gap). Null if nothing is, no tank reaches, or the way is shut to her.
 */
export function bestLoad(s: GameState, cls: HullClass, from: number, to: number, runs: boolean, day: Day = newDay()): Load | null {
  const ma = market(s, from);
  const mb = market(s, to);
  if (!ma || !mb || from === to) return null;
  const c = CLASSES[cls];
  const own = takes(cls);
  const la = lawOf(s, day, from);
  const lb = lawOf(s, day, to);
  const worth = (fa: number, fb: number) => fb * 100 >= fa * (100 + TRAFFIC.minGapPercent);
  // Is there anything at all between these two worth a hold? Most pairs, most days: no.
  const fas = factorsOf(day, ma);
  const fbs = factorsOf(day, mb);
  let any = false;
  for (let i = 0; i < GOODS.length && !any; i++) {
    if (!own[i] || !fas[i] || !fbs[i] || !worth(fas[i]!, fbs[i]!) || la[i]! < 0 || lb[i]! < 0) continue;
    any = ma.stock[i]! * 100 > ma.target[i]! * FLEET.leave && mb.stock[i]! * 100 < mb.target[i]! * FLEET.fill;
  }
  if (!any) return null;
  const way = passage(s.sector, cls, from, to, true);
  // No shipper sends a hold further than this: there is a nearer seller, or a nearer buyer.
  if (!way || way.hours > FLEET.longest * 24) return null;
  if (!runs) {
    const route = routeOf(s.sector, from, to)!;
    if (cut(s, from, to, route.legs.find((l) => l.kind === 'lane')?.lane ?? -1)) return null;
    if (shunned(s, day, from, to)) return null;
  }
  const coming = sailed(s, day, from, to);
  // Freight is by the day of the way at a Dray's cruise, as the board's is (7.1).
  const days = Math.max(1, Math.ceil(way.hours / 24));
  const chunk = Math.max(1, Math.floor(c.hold / 12));
  const took = GOODS.map(() => 0);
  const owed = GOODS.map(() => 0);
  const gap = GOODS.map(() => 0);
  const rate = GOODS.map(() => 0);
  // How much dearer the next few tons of a good are there than here, or 0.
  const weigh = (i: number, n: number): void => {
    gap[i] = 0;
    const ta = ma.target[i]!;
    const tb = mb.target[i]!;
    if (!own[i] || !ta || !tb || la[i]! < 0 || lb[i]! < 0) return;
    const left = ma.stock[i]! - (took[i]! + n) * STOCK_PER_TON;
    if (left < Math.floor((ta * FLEET.leave) / 100)) return;
    const there = mb.stock[i]! + (coming[i]! + took[i]! + n) * STOCK_PER_TON;
    if (there > Math.floor((tb * FLEET.fill) / 100)) return;
    const fa = priceFactor(left, ta);
    const fb = priceFactor(there, tb);
    if (!worth(fa, fb)) return;
    gap[i] = fb - fa;
    rate[i] = freightAt(fb);
  };
  let room = c.hold;
  let freight = 0;
  let n = Math.min(chunk, room);
  for (let i = 0; i < GOODS.length; i++) weigh(i, n);
  while (room > 0) {
    let best = -1;
    for (let i = 0; i < GOODS.length; i++) if (gap[i]! > 0 && (best < 0 || gap[i]! > gap[best]!)) best = i;
    if (best < 0) break;
    took[best]! += n;
    owed[best]! += n * days * rate[best]!;
    freight += n * days * rate[best]!;
    room -= n;
    if (room < n) {
      n = room;
      for (let i = 0; i < GOODS.length; i++) weigh(i, n);
    } else weigh(best, n);
  }
  const fuelPrice = Math.ceil(midAt(FUEL, ma.stock[FUEL]!, ma.target[FUEL] || 1) / FUEL_UNITS_PER_TON);
  const lots: Load['lots'] = [];
  for (let i = 0; i < GOODS.length; i++) if (took[i]! > 0) lots.push({ good: GOODS[i]!, tons: took[i]!, freight: owed[i]! });
  const bunkers = (way.fuel - way.onTheWay) * fuelPrice + way.onTheWay * wayPrice();
  return { to, lots, profit: freight - bunkers - 2 * FLEET.portFee, ds: way.ds, fuel: way.fuel, onTheWay: way.onTheWay };
}

const daysOf = (cls: HullClass, ds: number) => Math.ceil(ds / DAY) + FLEET.turnaround[cls];

/**
 * A packet's load with her fares and the sacks' pay in it (SPEC 6.9.1): the people going where the letters go, a
 * week of the mail's rate between the two ports, less those already on their way in another packet, up to her
 * cabins. With no freight worth a hold she may still sail on her fares. `load` unchanged where nobody is going.
 */
function withFares(s: GameState, cls: HullClass, from: number, to: number, runs: boolean, day: Day, load: Load | null): Load | null {
  if (from === to || !market(s, to)) return load;
  const days = reachDays(s, from, to);
  if (!days) return load;
  day.fronts ??= fronts(s);
  let waiting = Math.floor((mailRate(s, from, to, days, day.fronts) * FLEET.fareDays) / 100);
  for (const h of s.fleet) if (h.fares && h.at === from && h.to === to) waiting -= h.fares;
  const fares = Math.max(0, Math.min(CLASSES[cls].berths - FLEET.packetCrew, waiting));
  const sacks = s.mail.find((p) => p.from === from && p.to === to)?.n ?? 0;
  const pay = fares * FLEET.fare * days + sacks * MAIL.perSackDay * days;
  if (pay <= 0) return load;
  if (load) return { ...load, profit: load.profit + pay, fares, faresPay: pay };
  // Nothing for the hold: the fares and the sacks against her fuel and fees, if the way is open to her.
  const way = passage(s.sector, cls, from, to, false);
  if (!way) return null;
  if (!runs) {
    const route = routeOf(s.sector, from, to)!;
    if (cut(s, from, to, route.legs.find((l) => l.kind === 'lane')?.lane ?? -1) || shunned(s, day, from, to)) return null;
  }
  const ma = market(s, from);
  const fuelPrice = ma ? Math.ceil(midAt(FUEL, ma.stock[FUEL]!, ma.target[FUEL] || 1) / FUEL_UNITS_PER_TON) : wayPrice();
  const bunkers = (way.fuel - way.onTheWay) * fuelPrice + way.onTheWay * wayPrice();
  return { to, lots: [], profit: pay - bunkers - 2 * FLEET.portFee, ds: way.ds, fuel: way.fuel, onTheWay: way.onTheWay, fares, faresPay: pay };
}

/** The best voyage out of a port for a class today, or null if nothing clears its fuel and fees. */
export function prospect(s: GameState, cls: HullClass, from: number, runs = false, day: Day = newDay()): Prospect | null {
  let best: Prospect | null = null;
  const packet = FLEET.packets.includes(cls);
  for (const m of s.markets) {
    let load = bestLoad(s, cls, from, m.place, runs, day);
    if (packet) load = withFares(s, cls, from, m.place, runs, day, load);
    if (!load || !(load.lots.length || load.fares) || load.profit <= 0) continue;
    const perDay = Math.floor(load.profit / daysOf(cls, load.ds));
    if (!best || perDay > best.perDay) best = { perDay, load };
  }
  return best;
}

function note(s: GameState, now: number, h: Hull, kind: GameState['shipping'][number]['kind'], place: number, other: number, tons = 0, good: Good | null = null): void {
  s.shipping.push({ t: now, hull: h.id, name: hullName(s, h), cls: h.cls, kind, place, other, tons, good });
  if (s.shipping.length > FLEET.boardKeeps) s.shipping.splice(0, s.shipping.length - FLEET.boardKeeps);
}

function sail(s: GameState, now: number, h: Hull, load: Load, day: Day): void {
  const ma = market(s, h.at)!;
  if (load.lots.length) {
    delete day.factor[h.at];
    delete day.waiting[h.at];
    if (day.sailed) count(day.sailed, h.at, load.to, load.lots);
  }
  for (const l of load.lots) ma.stock[GOOD_INDEX[l.good]] = Math.max(0, ma.stock[GOOD_INDEX[l.good]]! - l.tons * STOCK_PER_TON);
  const fuelPrice = Math.ceil(midAt(FUEL, ma.stock[FUEL]!, ma.target[FUEL] || 1) / FUEL_UNITS_PER_TON);
  // She pays the port's price for her bunkers, but they don't come out of its stock: the works that make a
  // sector's fuel were sized before there was a fleet to burn it (SPEC 6.9.2, Q70).
  const here = load.fuel - load.onTheWay;
  h.month -= here * fuelPrice + load.onTheWay * wayPrice() + FLEET.portFee;
  h.lots = load.lots;
  h.to = load.to;
  // A packet's fares pay as they come aboard, and the post pays her for its sacks (SPEC 6.9.1).
  if (load.fares) h.fares = load.fares;
  h.month += load.faresPay ?? 0;
  // The mail going her way rides with her (SPEC 6.9.6).
  loadMail(s, h);
  h.left = now;
  h.due = now + load.ds;
  h.idle = 0;
  note(s, now, h, 'out', h.at, h.to, tonsOf(h), mainGood(h));
}

function arrive(s: GameState, now: number, h: Hull, day: Day): void {
  const mb = market(s, h.to);
  delete day.factor[h.to];
  delete day.waiting[h.to];
  if (day.sailed) count(day.sailed, h.at, h.to, h.lots, -1);
  let tons = 0;
  for (const l of h.lots) {
    tons += l.tons;
    h.month += l.freight;
    if (mb) mb.stock[GOOD_INDEX[l.good]] = mb.stock[GOOD_INDEX[l.good]]! + l.tons * STOCK_PER_TON;
  }
  note(s, now, h, 'in', h.to, h.at, tons, mainGood(h));
  // In behind a tug (SPEC 6.9.10): the board says whose.
  if (h.tow !== undefined) s.shipping[s.shipping.length - 1]!.towed = h.tow >= 0 ? hullName(s, hullOf(s, h.tow) ?? h) : '';
  // What she lost on the way she tells when she is in (SPEC 6.9.7).
  const robbed = s.raids.reduce((n, r) => (r.hull === h.id && r.what === 'robbed' && r.t >= h.left ? n + r.tons : n), 0);
  if (robbed) s.shipping[s.shipping.length - 1]!.robbed = robbed;
  // Or of the blockade she ran, or that turned her back (SPEC 6.9.8).
  const met = s.raids.find((r) => r.hull === h.id && r.band < 0 && r.t >= h.left && (r.what === 'ran' || r.what === 'turned'));
  if (met) s.shipping[s.shipping.length - 1]!.blockade = met.what as 'ran' | 'turned';
  // The mail and the news she brings (SPEC 6.9.6).
  landMail(s, h, h.to);
  carryNews(s, h.at, h.left, h.to, now);
  h.month -= FLEET.portFee;
  h.from = h.at;
  h.at = h.to;
  h.to = -1;
  h.lots = [];
  delete h.fares;
  h.left = now;
  // A hull towed in lies in the yard's hands before she works again.
  h.due = now + (FLEET.turnaround[h.cls] + (h.tow !== undefined ? DISTRESS.yardDays : 0)) * DAY;
  delete h.lost;
  delete h.tow;
}

/** A leg in ballast: nothing in the hold, the fuel and the fees. */
function inBallast(s: GameState, h: Hull, to: number): Load | null {
  const way = passage(s.sector, h.cls, h.at, to, false);
  return way ? { to, lots: [], profit: 0, ds: way.ds, fuel: way.fuel, onTheWay: way.onTheWay } : null;
}

/** Tons lying at a port over what it keeps for itself: cargo waiting for a hold. */
function waiting(day: Day, m: GameState['markets'][number]): number {
  let had = day.waiting[m.place];
  if (had === undefined) {
    had = 0;
    for (let i = 0; i < m.target.length; i++) if (m.target[i]! > 0 && m.stock[i]! > m.target[i]!) had += Math.floor((m.stock[i]! - m.target[i]!) / STOCK_PER_TON);
    day.waiting[m.place] = had;
  }
  return had;
}

/**
 * What a master in port does today (SPEC 6.9.2): the load from here that clears most a day, if it covers her
 * running costs. If none does she looks at the few ports where most cargo lies waiting for the days it takes to
 * get there, and goes in ballast to one whose best load clears more a day over both legs (less for each hull
 * already there or bound there empty: she would be behind them). Else the thin load, or she waits.
 */
function choose(s: GameState, h: Hull, day: Day): Load | null {
  const runs = runner(h);
  const here = prospect(s, h.cls, h.at, runs, day);
  if (here && here.perDay >= FLEET.cost[h.cls]) return here.load;
  const hold = CLASSES[h.cls].hold;
  const near: { pull: number; leg: Load }[] = [];
  for (const m of s.markets) {
    if (m.place === h.at) continue;
    const lying = Math.min(hold, waiting(day, m));
    if (lying * 4 < hold) continue;
    const leg = !runs && shunned(s, day, h.at, m.place) ? null : inBallast(s, h, m.place);
    if (leg) near.push({ pull: Math.floor((lying * 1000) / daysOf(h.cls, leg.ds)), leg });
  }
  near.sort((a, b) => b.pull - a.pull || a.leg.to - b.leg.to);
  const ma = market(s, h.at);
  const fuelPrice = ma ? Math.ceil(midAt(FUEL, ma.stock[FUEL]!, ma.target[FUEL] || 1) / FUEL_UNITS_PER_TON) : wayPrice();
  let best: Load | null = here?.load ?? null;
  let rate = here?.perDay ?? 0;
  for (const { leg } of near.slice(0, FLEET.looksAt)) {
    const k = `${h.cls}/${leg.to}/${runs ? 1 : 0}`;
    if (!(k in day.out)) day.out[k] = prospect(s, h.cls, leg.to, runs, day);
    const there = day.out[k];
    if (!there) continue;
    let ahead = 0;
    for (const o of s.fleet) if (o !== h && !o.laid && o.cls === h.cls && ((o.to === leg.to && !o.lots.length) || (o.to < 0 && o.at === leg.to))) ahead++;
    const cost = (leg.fuel - leg.onTheWay) * fuelPrice + leg.onTheWay * wayPrice() + 2 * FLEET.portFee;
    const both = Math.floor((there.load.profit - cost) / ((daysOf(h.cls, leg.ds) + daysOf(h.cls, there.load.ds)) * (1 + ahead)));
    if (both > rate) {
      rate = both;
      best = leg;
    }
  }
  return best;
}

/**
 * A hull a navy has taken up doesn't work (SPEC 6.9.8), her running costs paid in scrip: released at her day,
 * or when that government's war is over.
 */
export function requisitioned(s: GameState, h: Hull, now = s.time): boolean {
  if (!h.req) return false;
  const g = h.req.polity;
  if (now < h.req.until && s.sector.wars.some((w) => w.ended < 0 && (w.a === g || w.b === g))) return true;
  delete h.req;
  return false;
}

/** A day of the fleet (SPEC 6.9.2). `now`: the day's time (the run's, or a day of the year before it opens). */
export function fleetDay(s: GameState, now = s.time): void {
  const day = newDay();
  for (const h of s.fleet) {
    // A yard's tug lies at her yard until she is called (SPEC 8.9.1): she carries nothing and keeps no books.
    if (h.cls === FLEET.tender) continue;
    if (h.laid > 0 || requisitioned(s, h, now)) continue;
    h.month -= FLEET.cost[h.cls];
    if (h.to >= 0) {
      // A storm over her port (SPEC 5.11.2): she stands off until it blows out. Stopped and calling (SPEC 6.9.10), she isn't coming.
      if (h.stop === undefined && now >= h.due && !stormAt(s, h.to, now)) arrive(s, now, h, day);
      continue;
    }
    // A storm over the port, or its star flaring: she lies over.
    if (now < h.due || liesOver(s, h.at, now)) continue;
    const load = choose(s, h, day);
    if (load) {
      sail(s, now, h, load, day);
      continue;
    }
    // Nothing pays from here or from anywhere she could go for it: after some days of that, home.
    h.idle++;
    if (h.idle < FLEET.ballastAfter || h.at === h.home) continue;
    const home = inBallast(s, h, h.home);
    if (home) sail(s, now, h, home, day);
  }
}

/** The sector's own tables for a name (SPEC 5.6), on the `fleet` stream. */
export function world(s: GameState): World {
  const w: World = { s: s.sector, geo: s.rng.fleet, h: s.rng.fleet, n: s.rng.fleet, year: s.sector.year, used: {} };
  for (const sh of s.sector.ships) for (const n of sh.names) w.used[n.name.toLowerCase()] = 1;
  for (const h of s.fleet) if (h.note < 0) w.used[h.name.toLowerCase()] = 1;
  return w;
}

/** A new master for a tramp, of the place she is sold at (SPEC 6.9.8: a prize condemned and sold). */
export function newMaster(s: GameState, place: number): string {
  const w = world(s);
  const culture = s.sector.places[place]!.culture;
  return `${givenName(w, culture)} ${familyName(w, culture)}`;
}

/** A tramp fitted out at a port: a hull the chronicle never wrote down, named from the sector's own tables. */
export function fitOut(s: GameState, now: number, cls: HullClass, home: number): Hull {
  const w = world(s);
  const place = s.sector.places[home]!;
  const master = `${givenName(w, place.culture)} ${familyName(w, place.culture)}`;
  const h: Hull = {
    // Named for someone of the master's own, not for the master.
    id: s.nextHull++, note: -1, name: shipName(w, cls, { person: `${givenName(w, place.culture)} ${master.split(' ')[1]}`, place: nameOf(place) }), master, cls, home, at: home, from: -1, to: -1,
    left: now, due: now, lots: [], sacks: [], month: 0, months: [], idle: 0, laid: 0,
  };
  s.fleet.push(h);
  note(s, now, h, 'fitted', home, -1);
  return h;
}

/** The 1st of a month (SPEC 6.9.3): losing hulls laid up, tramps long laid up sold away, hulls fitted out where the trade pays. */
export function fleetMonth(s: GameState, now = s.time): void {
  for (const h of s.fleet) {
    if (h.cls === FLEET.tender) continue;
    if (h.laid > 0) {
      h.laid++;
      continue;
    }
    // A navy has her: her books stand still (SPEC 6.9.8).
    if (h.req) continue;
    h.months.push(h.month);
    h.month = 0;
    if (h.months.length > FLEET.laidUpAfter) h.months.shift();
    // Laid up where she lies, once she is in.
    if (h.months.length >= FLEET.laidUpAfter && h.months.reduce((a, b) => a + b, 0) < 0 && h.to < 0) {
      h.laid = 1;
      h.home = h.at;
      note(s, now, h, 'laid', h.at, -1);
    }
  }
  // Tramps long laid up are sold out of the sector; a ship of note the chronicle has lost is gone.
  s.fleet = s.fleet.filter((h) => (h.note < 0 ? h.laid <= FLEET.soldAfter : s.sector.ships[h.note]!.lost < 0 && h.note !== s.ship.note));
  fitOuts(s, now);
}

/**
 * A hull for each port where a load would pay one well and there is a berth: a laid-up hull lying there first, else
 * a tramp. And a tug for each port with a yard and none (SPEC 8.9.1): its tender.
 */
function fitOuts(s: GameState, now: number): void {
  const day = newDay();
  for (const m of s.markets) {
    const port = s.sector.ports.find((p) => p.place === m.place);
    if (!port) continue;
    if (port.yard && !s.fleet.some((h) => h.cls === FLEET.tender && h.home === m.place)) fitOut(s, now, FLEET.tender, m.place);
    let based = 0;
    for (const h of s.fleet) if (h.home === m.place && !h.laid && h.cls !== FLEET.tender) based++;
    if (based >= port.size * FLEET.berthsPerSize) continue;
    // The class that would clear the most over her costs out of here today.
    let cls: HullClass | null = null;
    let over = 0;
    for (const c of FLEET.tramps) {
      const p = prospect(s, c, m.place, false, day);
      if (!p || p.perDay < FLEET.cost[c] * FLEET.fitOutTimes || p.perDay - FLEET.cost[c] <= over) continue;
      over = p.perDay - FLEET.cost[c];
      cls = c;
    }
    if (!cls) continue;
    const idle = s.fleet.find((h) => h.laid > 0 && h.at === m.place && h.cls === cls);
    if (idle) {
      idle.laid = 0;
      idle.home = m.place;
      idle.months = [];
      idle.month = 0;
      idle.due = now;
      note(s, now, idle, 'fitted', m.place, -1);
    } else fitOut(s, now, cls, m.place);
  }
}

const isTrade = (cls: string): cls is HullClass => (TRADE_CLASSES as readonly string[]).includes(cls);

/** Is this owner a lender: a hull of its is on its lot, carrying nothing (SPEC 8.11, 6.9.1). */
function onLot(sec: GameState['sector'], owner: string): boolean {
  return owner.startsWith('#o') && sec.orgs[Number(owner.slice(2))]?.kind === 'lender';
}

/** The fleet as the run opens (SPEC 6.9.1): the chronicle's freighters afloat, each at the port she works from. */
export function openFleet(s: GameState, now: number): void {
  s.fleet = [];
  s.shipping = [];
  s.nextHull = 1;
  const sec = s.sector;
  // Hulls in a lender's hands (hers, the ones she might have had, and the rest of each lender's lot) lie where they are.
  const forSale = heldForHer(sec);
  const biggest = [...sec.ports].sort((a, b) => b.size - a.size || a.place - b.place)[0]?.place ?? -1;
  for (const sh of sec.ships) {
    if (sh.lost >= 0 || sh.id === s.ship.note || forSale.includes(sh.id) || onLot(sec, sh.owner) || !isTrade(sh.cls)) continue;
    const home = market(s, sh.at) ? sh.at : biggest;
    if (home < 0) continue;
    s.fleet.push({
      id: s.nextHull++, note: sh.id, name: '', master: '', cls: sh.cls, home, at: home, from: -1, to: -1,
      // Not all on the same day.
      left: now, due: now + nextInt(s.rng.fleet, 4) * DAY, lots: [], sacks: [], month: 0, months: [], idle: 0, laid: 0,
    });
  }
}

/**
 * The fleet after a year's rule of the history in play (SPEC 6.9.9): a freighter the chronicle has built joins
 * it where she lies; one a band has taken, or that has gone to a lender's hands, leaves it (the lost go at the
 * month's turn).
 */
export function fleetOfNote(s: GameState, now = s.time): void {
  const sec = s.sector;
  const forSale = heldForHer(sec);
  const band = (owner: string) => owner.startsWith('#o') && sec.orgs[Number(owner.slice(2))]?.kind === 'band';
  s.fleet = s.fleet.filter((h) => h.note < 0 || !(band(sec.ships[h.note]!.owner) || onLot(sec, sec.ships[h.note]!.owner)));
  for (const sh of sec.ships) {
    if (sh.lost >= 0 || sh.id === s.ship.note || forSale.includes(sh.id) || band(sh.owner) || onLot(sec, sh.owner) || !isTrade(sh.cls)) continue;
    if (s.fleet.some((h) => h.note === sh.id) || !market(s, sh.at)) continue;
    s.fleet.push({ id: s.nextHull++, note: sh.id, name: '', master: '', cls: sh.cls, home: sh.at, at: sh.at, from: -1, to: -1, left: now, due: now + DAY, lots: [], sacks: [], month: 0, months: [], idle: 0, laid: 0 });
    note(s, now, s.fleet[s.fleet.length - 1]!, 'fitted', sh.at, -1);
  }
}

/**
 * The markets and the fleet as the run opens (SPEC 6.9.3): a year of trade before she comes, so the stocks are the
 * ones the hulls left and the fleet is the one the trade supports.
 */
export function openTrade(s: GameState): void {
  openMarkets(s);
  openFleet(s, s.time - WARM_UP_DAYS * DAY);
  for (let d = 0; d < WARM_UP_DAYS; d++) {
    const now = s.time - (WARM_UP_DAYS - d) * DAY;
    marketDay(s);
    fleetDay(s, now);
    // The fleet finds its size faster than a month at a time here, or the year before would have to be played out.
    if (d > 0 && d % DAYS_PER_MONTH === 0) fleetMonth(s, now);
    else if (d % FLEET.openingFitOut === 0) fitOuts(s, now);
  }
}

/** An end of the stretch a hull is on: a port, or a lane's beacon in that system. */
export interface WayPoint {
  place: number;
  lane: number;
}

/**
 * Where a hull under way is (SPEC 6.9.2): on a lane (`lane`, from system `a` to system `b`) or in a system
 * (`a` = `b`, between a port or beacon and another), `along` thousandths of that stretch done; `done` of the whole trip.
 */
export interface Whereabouts {
  lane: number;
  a: number;
  b: number;
  along: number;
  done: number;
  from: WayPoint;
  to: WayPoint;
}

export function hullWhere(s: GameState, h: Hull, now = s.time): Whereabouts | null {
  if (h.to < 0) return null;
  const sec = s.sector;
  const route = routeOf(sec, h.at, h.to);
  if (!route) return null;
  // Stopped (SPEC 6.9.10) she holds her place, and the time she has lain so is no way made.
  const lost = h.lost ?? 0;
  const t = h.stop === undefined ? now : Math.min(now, h.stop);
  const done = Math.max(0, Math.min(1000, Math.floor(((t - h.left - lost) * 1000) / Math.max(1, h.due - h.left - lost))));
  // The route is kept from the lower port to the higher: walk it her way.
  const back = route.from !== h.at;
  const legs = back ? [...route.legs].reverse() : route.legs;
  let gone = Math.floor((route.hours * done) / 1000);
  let from: WayPoint = { place: h.at, lane: -1 };
  for (let i = 0; i < legs.length; i++) {
    const leg = legs[i]!;
    const last = i === legs.length - 1;
    if (leg.kind === 'lane') {
      const lane = sec.lanes[leg.lane]!;
      const a = back ? (lane.a === leg.system ? lane.b : lane.a) : leg.system;
      const b = lane.a === a ? lane.b : lane.a;
      if (gone <= leg.hours || last) return { lane: leg.lane, a, b, along: share(gone, leg.hours), done, from: { place: -1, lane: leg.lane }, to: { place: -1, lane: leg.lane } };
      from = { place: -1, lane: leg.lane };
    } else {
      const next = legs[i + 1];
      const to: WayPoint = next ? { place: -1, lane: next.lane } : { place: h.to, lane: -1 };
      if (gone <= leg.hours || last) return { lane: -1, a: leg.system, b: leg.system, along: share(gone, leg.hours), done, from, to };
    }
    gone -= leg.hours;
  }
  const sys = sec.places[h.to]!.system;
  return { lane: -1, a: sys, b: sys, along: 1000, done, from, to: { place: h.to, lane: -1 } };
}

const share = (gone: number, of: number) => Math.max(0, Math.min(1000, Math.floor((gone * 1000) / Math.max(1, of))));

/** A hull as the chart, the board, and the scope show her. */
export interface HullMark {
  hull: number;
  name: string;
  master: string;
  cls: HullClass;
  from: number;
  to: number;
  tons: number;
  good: Good | null;
  where: Whereabouts;
}

export const tonsOf = (h: Hull) => h.lots.reduce((n, l) => n + l.tons, 0);
export const mainGood = (h: Hull) => [...h.lots].sort((a, b) => b.tons - a.tons || GOOD_INDEX[a.good] - GOOD_INDEX[b.good])[0]?.good ?? null;

/** Every hull under way, where she is today (SPEC 6.9.5). */
export function fleetMarks(s: GameState): HullMark[] {
  const out: HullMark[] = [];
  for (const h of s.fleet) {
    const where = hullWhere(s, h);
    if (where) out.push({ hull: h.id, name: hullName(s, h), master: hullMaster(s, h), cls: h.cls, from: h.at, to: h.to, tons: tonsOf(h), good: mainGood(h), where });
  }
  return out;
}

/** The hulls under way where a ship is: on that lane, or (off the lanes) in that system. */
export function hullsNear(s: GameState, at: { system: number; lane: number }): Hull[] {
  return s.fleet.filter((h) => {
    const w = h.stop === undefined ? hullWhere(s, h) : null;
    return !!w && (at.lane >= 0 ? w.lane === at.lane : w.lane < 0 && w.a === at.system);
  });
}

/** The hulls at a lane's way station now, or near it (SPEC 10.10): within a twentieth of the lane of its middle. */
export function hullsAtWay(s: GameState, lane: number): Hull[] {
  return s.fleet.filter((h) => {
    const w = hullWhere(s, h);
    return !!w && w.lane === lane && w.along >= 450 && w.along <= 550;
  });
}

/** Is she in convoy (SPEC 6.9.8)? Laden for a belligerent's port in a system its war is fought over: a cutter sails with her. */
export function convoyed(s: GameState, h: Hull): boolean {
  if (h.to < 0 || !h.lots.length) return false;
  const to = s.sector.places[h.to]!;
  if (to.owner < 0) return false;
  const w = s.sector.wars.find((x) => x.ended < 0 && (x.a === to.owner || x.b === to.owner));
  return !!w && (s.sector.places[w.goal]!.system === to.system || w.blockade === to.system);
}

/** A port's harbour board (SPEC 6.9.5): who lies here, who is expected, and who came and went lately. */
export interface HarbourBoard {
  inPort: { hull: Hull; from: number; days: number }[];
  laidUp: Hull[];
  /** Expected: a hull taken on the way is still expected until her day (the port doesn't know). */
  due: { name: string; cls: HullClass; master: string; from: number; days: number; convoy: boolean }[];
  /** Past her day and not in (SPEC 6.9.7): days overdue; posted missing after `RAIDS.missingAfter`. */
  overdue: { name: string; cls: HullClass; master: string; from: number; days: number; missing: boolean }[];
  landed: GameState['shipping'];
  sailed: GameState['shipping'];
}

export function harbourBoard(s: GameState, place: number): HarbourBoard {
  const days = (t: number) => Math.max(0, Math.ceil(t / DAY));
  const taken = s.raids.filter((r) => (r.what === 'taken' || r.what === 'prize' || r.what === 'missing') && r.to === place);
  // A hull stopped on her way (SPEC 6.9.10) is expected until her day, and overdue after it, like one taken.
  const late = (h: Hull) => h.stop !== undefined && h.due <= s.time;
  return {
    inPort: s.fleet.filter((h) => h.to < 0 && h.at === place && !h.laid && (h.out ?? 0) <= s.time).map((h) => ({ hull: h, from: h.from, days: days(s.time - h.left) })),
    laidUp: s.fleet.filter((h) => h.laid > 0 && h.at === place),
    due: [
      ...s.fleet.filter((h) => h.to === place && !late(h)).map((h) => ({ id: h.id, name: hullName(s, h), cls: h.cls, master: hullMaster(s, h), from: h.at, days: days(h.due - s.time), convoy: convoyed(s, h) })),
      ...taken.filter((r) => r.due > s.time).map((r) => ({ id: r.hull, name: r.name, cls: r.cls, master: r.master, from: r.from, days: days(r.due - s.time), convoy: false })),
    ].sort((a, b) => a.days - b.days || a.id - b.id),
    overdue: [
      ...taken.filter((r) => r.due <= s.time && s.time - r.due <= (RAIDS.missingAfter + FLEET.chalkedFor) * DAY).map((r) => {
        const days = Math.floor((s.time - r.due) / DAY);
        return { name: r.name, cls: r.cls, master: r.master, from: r.from, days, missing: days >= RAIDS.missingAfter };
      }),
      ...s.fleet.filter((h) => h.to === place && late(h)).map((h) => ({ name: hullName(s, h), cls: h.cls, master: hullMaster(s, h), from: h.at, days: Math.floor((s.time - h.due) / DAY), missing: false })),
    ],
    landed: s.shipping.filter((m) => m.kind === 'in' && m.place === place && s.time - m.t <= FLEET.chalkedFor * DAY).reverse(),
    sailed: s.shipping.filter((m) => m.kind === 'out' && m.place === place && s.time - m.t <= FLEET.chalkedFor * DAY).reverse(),
  };
}

/**
 * The tug that answers a call for a tow to a port (SPEC 8.8, 8.9.1): the Mule in her berth nearest it by the way,
 * the lowest number among equals. Null where the sector keeps none in reach.
 */
export function tugFor(s: GameState, place: number): Hull | null {
  let best: Hull | null = null;
  let least = 0;
  for (const h of s.fleet) {
    if (h.cls !== FLEET.tender || (h.out ?? 0) > s.time) continue;
    const hours = h.at === place ? 0 : (routeOf(s.sector, h.at, place)?.hours ?? -1);
    if (hours < 0 || (best && hours >= least)) continue;
    best = h;
    least = hours;
  }
  return best;
}

/** The hours of the way between two ports at a Dray's cruise; -1 with no way. */
export function wayHours(s: GameState, from: number, to: number): number {
  return from === to ? 0 : (routeOf(s.sector, from, to)?.hours ?? -1);
}

/** A hull brought in to a port by a tow that isn't the fleet's (SPEC 6.9.10: the captain's own Mule): she lands what she has there. */
export function bringIn(s: GameState, now: number, h: Hull, place: number): void {
  h.to = place;
  arrive(s, now, h, newDay());
}

/** The hours of the way from a port to a hull where she lies, at a Dray's cruise, by whichever end of her voyage is the shorter; -1 with no way. */
function hoursToHull(s: GameState, place: number, h: Hull): number {
  if (h.to < 0) return wayHours(s, place, h.at);
  const whole = routeOf(s.sector, h.at, h.to)?.hours ?? -1;
  if (whole < 0) return -1;
  const made = Math.floor((whole * (hullWhere(s, h)?.done ?? 0)) / 1000);
  const open = [wayHours(s, place, h.at), wayHours(s, place, h.to)].map((way, i) => (way < 0 ? -1 : way + (i === 0 ? made : whole - made))).filter((x) => x >= 0);
  return open.length ? Math.min(...open) : -1;
}

/** The tug that puts out for a hull stopped on her way (SPEC 6.9.10): the Mule in her berth with the fewest hours to her, the lowest number among equals. */
export function tugForHull(s: GameState, h: Hull): { tug: Hull; hours: number } | null {
  let best: { tug: Hull; hours: number } | null = null;
  for (const tug of s.fleet) {
    if (tug.cls !== FLEET.tender || (tug.out ?? 0) > s.time) continue;
    const hours = hoursToHull(s, tug.at, h);
    if (hours >= 0 && (!best || hours < best.hours)) best = { tug, hours };
  }
  return best;
}

/** A hull by her number, or null once she is gone. */
export function hullOf(s: GameState, id: number): Hull | null {
  return s.fleet.find((h) => h.id === id) ?? null;
}
