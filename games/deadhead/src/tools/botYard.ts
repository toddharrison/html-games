// The keeper's habits at a yard (SPEC 17.7, 8.10, 8.12; ships item 15): trading up, trading down to be clear,
// selling up, and the refit, each asked for by its own flag (`BotOptions`), never the default. The port loop asks
// `inPort` once a pass, after the mortgage and the impound are paid and before the trip is chosen (src/tools/bot.ts).
// She does them as a player does, by the commands the papers issue (`buyShip`, `sellUp`, `refit`), knowing what the
// board, the survey sheet, the bill, and the yard's estimate show: never a hull's quirks or what was left aboard.
//
// - Trading up: a hull with a bigger hold (by her survey here, by her class's numbers on the board elsewhere), of a
//   class the keeper works (not a government's kind, not a Tun's casks), with no part the keeper would send straight
//   to the yard, whose bill has nothing in red and leaves her reserve: the biggest hold; one lying elsewhere in the
//   board's reach and a week off by the board she goes to (the trip there takes the paying jobs that way) and signs
//   if the bill stands when she arrives, holding to it 30 days, once a hull.
// - Trading down to be clear: a hull lying here, of the same kinds, whose bill clears the mortgage with nothing in red.
// - Selling up: with two payments missed, the bill unpaid, cash short of it, and the 1st within 10 days (a third miss
//   is repossession), she sells where she lies if the game lets her, else makes for the nearest yard she can reach
//   before the 1st. Never on Open Sky, which never repossesses.
// - The refit: once a run, at a yard, nothing urgent, the cash and her reserve, nothing in red. A Dray's is the refit
//   scene's (the quarters made a hold, 60 t to 73 t for 496 marks); else, or where that leaves one of the hands she
//   keeps (those aboard or `crew`, the more) without a bunk, whole quarters rooms stripped of bunks, beds, and
//   lockers and drawn as hold: the most hold that passes. A bunk can't stay in a room drawn as hold (the hold's bays
//   close round it: `useUnreached`).
// "Her reserve" is the keeper's own over a yard bill: what she keeps for the next three days, and 3,000.

import { SHIP_TRADE } from '../content/shipTrade.ts';
import { CLASSES, isGov, type OwnClass } from '../content/ships/classes.ts';
import { MORTGAGE } from '../content/terms.ts';
import { DAYS_PER_MONTH } from '../content/tuning.ts';
import { calendar, daysToPayday } from '../sim/clock.ts';
import { berthSpots, captainBed, crewOf } from '../sim/crew.ts';
import { payingHere, principalFor, wireFee } from '../sim/debt.ts';
import { fixtureCells } from '../sim/deck.ts';
import { boardHere, lotsInReach, surveyOf, worthOf, type ForSale, type Survey } from '../sim/lots.ts';
import { planOf, statsOf } from '../sim/plans.ts';
import { planRefit, type RefitPlan } from '../sim/refit.ts';
import { bookPrice } from '../sim/sector/present.ts';
import { lotKeeps } from '../sim/sector/ships.ts';
import { billFor, sellUpBill } from '../sim/shipTrade.ts';
import type { GameState, RefitChange } from '../sim/state.ts';
import { yardHere } from '../sim/yard.ts';
import type { BotCtx, BotOptions, BotRun, HabitStep } from './bot.ts';

/** The keeper's cash kept over a yard bill (bot.ts `YARD_SPARE`), and the parts she sends to a yard at once (bot.ts). */
const YARD_SPARE = 3000;
const OVERHAUL_UNDER = 65;
const BRING_UP_UNDER = 45;
/** A hull lying elsewhere she goes for: at most this many days off by the board, and held to this many days. */
const CHASE_DAYS = 7;
const HOLD_DAYS = 30;
/** Selling up: the 1st within this many days. */
const SELL_DAYS = 10;

/** The refit scene's changes (src/tools/scenes.ts `QUARTERS_TO_HOLD`): the Dray's quarters made a second hold, the cabin's bulkhead cut. */
const DRAY_REFIT: RefitChange[] = [
  { k: 'remove', id: 'bunkPort' },
  { k: 'remove', id: 'bunkStar' },
  { k: 'remove', id: 'lockerPort' },
  { k: 'remove', id: 'lockerStar' },
  { k: 'room', id: 'quarters', kind: 'hold', deck: 0, x: 13, y: 6, w: 6, h: 3 },
  { k: 'tile', deck: 0, x: 10, y: 6, to: 'floor' },
];

interface Trade {
  day: number;
  habit: 'up' | 'down';
  from: string;
  to: string;
  price: number;
  /** What hers fetched, the cash down, paid to her, and the mortgage after. */
  fetched: number;
  down: number;
  back: number;
  owed: number;
  /** The trade took the mortgage to nothing. */
  cleared: boolean;
}

/** What the habits did in a run (plain JSON, it crosses to the worker threads). */
export interface YardLog {
  trades: Trade[];
  /** Hulls wanted and not signed (by the sector's ship id): the reason the last time she looked (a `why.*` key, `reserve`, `survey`). */
  wantedUp: Record<string, string>;
  wantedDown: Record<string, string>;
  /** Trips set for a hull lying elsewhere. */
  chased: number;
  refit: { day: number; cls: string; cost: number; hours: number; hold: [number, number]; berths: [number, number]; scene: boolean } | null;
  /** Calls at a yard without a refit, by why: `urgent`, `cash`, or her class (no refit passes for her). */
  refitNot: Record<string, number>;
  sold: { day: number; fetched: number; cash: number } | null;
  /** Months she would have sold up and could not: the bill's red lines the last time she looked. */
  sellNot: Record<string, string[]>;
}

export interface YardHabits {
  log: YardLog;
  /** In port: issue what the habits want; `acted` starts the port loop's pass again; `goal` a port to make for, or -1. */
  inPort(c: BotCtx): HabitStep;
}

const NOTHING: HabitStep = { goal: -1, acted: false };

/** A class the keeper works: general cargo, not a government's kind. */
const works = (cls: OwnClass) => !isGov(cls) && !CLASSES[cls].carries;
/** A part the keeper would send to the yard at once. */
const poor = (sv: Survey) => sv.parts.some((p) => p.condition < BRING_UP_UNDER || p.ceiling < OVERHAUL_UNDER);
/** What she keeps over a bill at a yard. */
const reserveOf = (c: BotCtx) => c.keep(3) + YARD_SPARE;

/**
 * Her cash after a trade for `h`, lying elsewhere, by the bill's own sums as she has seen them: what hers fetches
 * (four fifths of her survey or her book, half where that lender may not keep her, never more than she gave), the
 * mortgage moved, the cash down the lender requires, the papers.
 */
function cashAfterThere(s: GameState, h: ForSale): number {
  const owed = Math.max(0, s.debt.principal);
  const cls = s.ship.plan as OwnClass;
  const book = bookPrice(cls);
  const keeps = lotKeeps(s.sector, calendar(s.time, s.year).year, h.lender, cls, s.sector.ships[s.ship.note]!.built, h.ship);
  const percent = keeps ? SHIP_TRADE.dealerPercent : SHIP_TRADE.ownPercent;
  const price = h.price;
  const fetches = Math.min(Math.floor((Math.min(worthOf(s), book) * percent) / 100), s.sector.start?.price ?? book);
  const net = owed + price - fetches;
  const most = owed > 0 ? principalFor(s.setup, price) : 0;
  return s.money + Math.max(0, -net) - Math.max(0, net - most) - (owed > 0 ? SHIP_TRADE.papers : 0);
}

/**
 * The refit she would sign for, leaving a berth for `bunks` hands: a Dray's is the scene's; else (or where that
 * fails) whole quarters rooms stripped and drawn as hold, the most hold that passes, then the cheapest. Null if
 * none gives her more hold with nothing in red.
 */
function refitFor(s: GameState, bunks: number): { changes: RefitChange[]; r: RefitPlan; scene: boolean } | null {
  const hold = statsOf(s).hold;
  const look = (changes: RefitChange[]) => {
    const r = planRefit(s, changes);
    return r.problems.length === 0 && r.stats.hold > hold && berthSpots(r.plan).length >= bunks ? r : null;
  };
  if (s.ship.plan === 'dray') {
    const r = look(DRAY_REFIT);
    if (r) return { changes: DRAY_REFIT, r, scene: true };
  }
  const plan = planOf(s);
  const bed = captainBed(plan);
  const rooms = plan.rooms
    .filter((room) => room.kind === 'quarters')
    .map((room) => {
      const within = plan.fixtures.filter((f) => !f.external && f.id !== bed && ['bunk', 'bed', 'locker'].includes(f.kind) && f.deck === room.deck
        && fixtureCells(f).some((c) => c.x >= room.x && c.x < room.x + room.w && c.y >= room.y && c.y < room.y + room.h));
      return [...within.map((f): RefitChange => ({ k: 'remove', id: f.id })), { k: 'room', id: room.id, kind: 'hold', deck: room.deck, x: room.x, y: room.y, w: room.w, h: room.h } as RefitChange];
    });
  let best: { changes: RefitChange[]; r: RefitPlan; scene: boolean } | null = null;
  for (let m = 1; m < 1 << rooms.length; m++) {
    const changes = rooms.filter((_, i) => m & (1 << i)).flat();
    const r = look(changes);
    if (r && (!best || r.stats.hold > best.r.stats.hold || (r.stats.hold === best.r.stats.hold && r.estimate.price < best.r.estimate.price))) best = { changes, r, scene: false };
  }
  return best;
}

/** The habits asked for, for one run. */
export function yardHabits(o: BotOptions): YardHabits {
  const log: YardLog = { trades: [], wantedUp: {}, wantedDown: {}, chased: 0, refit: null, refitNot: {}, sold: null, sellNot: {} };
  if (!o.tradeUp && !o.tradeDown && !o.sellUp && !o.refit) return { log, inPort: () => NOTHING };
  /** The hull lying elsewhere she is going for, and the day she gives it up. */
  let target: { ship: number; at: number; hold: number; until: number } | null = null;
  const chased = new Set<number>();
  /** The call she last looked at the yard on for a refit. */
  let looked = -1;

  /** A trade signed by the command, logged, and the handover waited out. */
  const sign = (c: BotCtx, habit: Trade['habit'], ship: number, price: number): boolean => {
    const s = c.s;
    const b = billFor(s, ship, 0);
    const from = s.ship.plan;
    if (!c.issue({ c: 'buyShip', ship, more: 0 })) return false;
    log.trades.push({ day: c.day(), habit, from, to: s.ship.plan, price, fetched: b.gives.fetches, down: b.required, back: b.back, owed: s.debt.principal, cleared: b.owed > 0 && b.principal === 0 });
    // What she wanted was against the hull she had.
    log.wantedUp = {};
    log.wantedDown = {};
    target = null;
    c.until(() => s.wait === null);
    c.goAshore();
    return true;
  };

  /** Selling up: true if she sold; else the port with a yard she makes for to sell, or -1. */
  const sellUp = (c: BotCtx): true | number => {
    const s = c.s;
    const d = s.debt;
    if (!o.sellUp || s.setup.mode === 'openSky' || d.principal <= 0 || d.due <= 0 || d.missed < MORTGAGE.repossessAt - 1) return -1;
    const toFirst = daysToPayday(s.time) || DAYS_PER_MONTH;
    if (toFirst > SELL_DAYS || s.money >= d.due + (payingHere(s) === 'wire' ? wireFee(d.due) : 0)) return -1;
    const bill = sellUpBill(s);
    if (bill.red.length) {
      // Every red line: the first alone hides an impound behind no board.
      log.sellNot[String(d.billed)] = bill.red.map((x) => x.key);
      // No board here: the nearest yard she can reach before the 1st.
      if (boardHere(s)) return -1;
      const yards = s.sector.ports.filter((p) => p.yard && c.tripDays(p.place) < toFirst).sort((a, b) => c.tripDays(a.place) - c.tripDays(b.place) || a.place - b.place);
      return yards[0]?.place ?? -1;
    }
    if (!c.issue({ c: 'sellUp' })) return -1;
    log.sold = { day: c.day(), fetched: bill.gives.fetches, cash: s.money };
    delete log.sellNot[String(d.billed)];
    return true;
  };

  const tradeDown = (c: BotCtx): boolean => {
    const s = c.s;
    if (!o.tradeDown || s.debt.principal <= 0 || !boardHere(s)) return false;
    let best: { ship: number; price: number; hold: number; cash: number } | null = null;
    for (const h of lotsInReach(s)) {
      if (!h.here || !works(h.cls)) continue;
      const b = billFor(s, h.ship, 0);
      if (b.owed <= 0 || b.principal > 0) continue;
      const sv = surveyOf(s, h.ship)!;
      const why = b.red[0]?.key ?? (poor(sv) ? 'survey' : null);
      if (why) log.wantedDown[h.ship] = why;
      else if (!best || sv.stats.hold > best.hold || (sv.stats.hold === best.hold && b.cashAfter > best.cash)) best = { ship: h.ship, price: h.price, hold: sv.stats.hold, cash: b.cashAfter };
    }
    return best !== null && sign(c, 'down', best.ship, best.price);
  };

  /** Trading up: true if she signed; else the port she is going to for a hull, or -1. */
  const tradeUp = (c: BotCtx): true | number => {
    const s = c.s;
    if (!o.tradeUp) return -1;
    if (target && s.ship.docked === target.at) {
      if (surveyOf(s, target.ship)?.at !== target.at) log.wantedUp[target.ship] = 'why.trade.notHere';
      target = null;
    }
    if (boardHere(s)) {
      const hold = statsOf(s).hold;
      const keep = reserveOf(c);
      let best: { ship: number; at: number; here: boolean; hold: number; price: number } | null = null;
      for (const h of lotsInReach(s)) {
        if (!works(h.cls)) continue;
        let why: string | null;
        let more: number;
        if (h.here) {
          const sv = surveyOf(s, h.ship)!;
          more = sv.stats.hold;
          if (more <= hold) continue;
          const b = billFor(s, h.ship, 0);
          why = b.red[0]?.key ?? (poor(sv) ? 'survey' : b.cashAfter < keep ? 'reserve' : null);
        } else {
          more = CLASSES[h.cls].hold;
          if (more <= hold || h.days > CHASE_DAYS || chased.has(h.ship)) continue;
          const cash = cashAfterThere(s, h);
          why = c.tripDays(h.at) === Infinity ? 'noWay' : cash < 0 ? 'why.trade.short' : cash < keep ? 'reserve' : null;
        }
        if (why) log.wantedUp[h.ship] = why;
        else if (!best || more > best.hold || (more === best.hold && h.here && !best.here)) best = { ship: h.ship, at: h.at, here: h.here, hold: more, price: h.price };
      }
      // One lying here is signed unless she is on her way to a bigger.
      if (best?.here && (!target || best.hold >= target.hold) && sign(c, 'up', best.ship, best.price)) return true;
      if (best && !best.here && !target) {
        target = { ship: best.ship, at: best.at, hold: best.hold, until: c.day() + HOLD_DAYS };
        chased.add(best.ship);
        log.chased++;
      }
    }
    if (target && c.day() > target.until) {
      log.wantedUp[target.ship] = 'held';
      target = null;
    }
    return target ? target.at : -1;
  };

  const refit = (c: BotCtx): boolean => {
    const s = c.s;
    if (!o.refit || log.refit || !yardHere(s) || looked === s.ship.dockedAt) return false;
    looked = s.ship.dockedAt;
    const cls = s.ship.plan;
    const not = (why: string) => {
      log.refitNot[why] = (log.refitNot[why] ?? 0) + 1;
      return false;
    };
    if (s.contracts.length > 0 || s.ship.mail.length > 0 || (s.first && !s.first.handed) || s.debt.missed > 0) return not('urgent');
    const plan = refitFor(s, Math.max(crewOf(s).length, c.want));
    if (!plan) return not(cls);
    if (s.money - plan.r.estimate.price < reserveOf(c)) return not('cash');
    const was = statsOf(s);
    if (!c.issue({ c: 'refit', changes: plan.changes })) return not('refused');
    const now = statsOf(s);
    log.refit = { day: c.day(), cls, cost: plan.r.estimate.price, hours: plan.r.estimate.hours, hold: [was.hold, now.hold], berths: [was.berths, now.berths], scene: plan.scene };
    // The yard holds her for the hours: she waits them out ashore.
    c.until(() => s.wait === null);
    c.goAshore();
    return true;
  };

  return {
    log,
    inPort(c) {
      const sell = sellUp(c);
      if (sell === true || tradeDown(c)) return { goal: -1, acted: true };
      const up = tradeUp(c);
      if (up === true || refit(c)) return { goal: -1, acted: true };
      return { goal: sell >= 0 ? sell : up, acted: false };
    },
  };
}

function money(n: number): string {
  return Math.round(n).toLocaleString('en-GB');
}

/** Median and range, as the report gives them. */
function spread(xs: number[], f = (n: number) => String(n)): string {
  const a = [...xs].sort((x, y) => x - y);
  return `median ${f(a[Math.floor(a.length / 2)]!)} (${f(a[0]!)}-${f(a[a.length - 1]!)})`;
}

/** Counts, commonest first: "a 3, b 1". */
function tally(keys: string[], sep = ' '): string {
  const n: Record<string, number> = {};
  for (const k of keys) n[k] = (n[k] ?? 0) + 1;
  return Object.keys(n).sort((a, b) => n[b]! - n[a]! || (a < b ? -1 : 1)).map((k) => `${k}${sep}${n[k]}`).join(', ');
}

/** The report's lines for the habits, over the runs the rest of the report is over. */
export function yardReport(runs: BotRun[], o: BotOptions): string[] {
  if (!o.tradeUp && !o.tradeDown && !o.sellUp && !o.refit) return [];
  const out: string[] = [];
  const n = runs.length;
  const wantLine = (of: (r: BotRun) => Record<string, string>, none: string) => {
    const ws = runs.flatMap((r) => Object.values(of(r)));
    return ws.length ? `  wanted and never signed: ${ws.length} hulls in ${runs.filter((r) => Object.keys(of(r)).length).length} runs; why (the bill's first red line, or): ${tally(ws)}.` : `  wanted and never signed: none (${none}).`;
  };
  const tradeLines = (habit: Trade['habit'], title: string) => {
    const ts = runs.flatMap((r) => r.yard.trades.filter((t) => t.habit === habit));
    const traded = runs.filter((r) => r.yard.trades.some((t) => t.habit === habit));
    if (!ts.length) return out.push(`${title}: no run traded.`);
    const first = traded.map((r) => r.yard.trades.find((t) => t.habit === habit)!.day);
    out.push(`${title}: traded in ${traded.length} of ${n} runs, ${ts.length} trades; first trade on day ${spread(first)}; ${tally(ts.map((t) => `${t.from} to ${t.to}`))}.`);
    out.push(`  hers fetched ${spread(ts.map((t) => t.fetched), money)}; cash down ${spread(ts.map((t) => t.down), money)}; paid to her ${spread(ts.map((t) => t.back), money)}; mortgage after ${spread(ts.map((t) => t.owed), money)}.`);
  };
  if (o.tradeUp) {
    tradeLines('up', 'Trading up (a bigger hold for general cargo)');
    out.push(wantLine((r) => r.yard.wantedUp, 'no hull with a bigger hold she works on a board she read'));
    out.push(`  trips for a hull lying elsewhere: ${runs.reduce((k, r) => k + r.yard.chased, 0)}.`);
  }
  if (o.tradeDown) {
    tradeLines('down', 'Trading down to be clear');
    out.push(wantLine((r) => r.yard.wantedDown, 'no hull lying where she was would have cleared her mortgage'));
  }
  if (o.tradeUp || o.tradeDown) {
    // Cleared by a trade (the trade's bill took the mortgage to nothing) against paid off by payments.
    const byTrade = runs.filter((r) => r.yard.trades.some((t) => t.cleared));
    const free = runs.filter((r) => r.ended === 'free' && !byTrade.includes(r));
    const days = (rs: BotRun[]) => (rs.length ? `, day ${spread(rs.map((r) => r.yard.trades.find((t) => t.cleared)!.day))}` : '');
    out.push(`Mortgage cleared by a trade: ${byTrade.length} of ${n} runs${days(byTrade)}; paid off by payments (free and clear): ${free.length}${free.length ? `, day ${spread(free.map((r) => r.days))}` : ''}.`);
  }
  if (o.sellUp) {
    const sold = runs.filter((r) => r.yard.sold);
    const repo = runs.filter((r) => r.ended === 'repossessed').length;
    out.push(sold.length
      ? `Selling up: sold up in ${sold.length} of ${n} runs, on day ${spread(sold.map((r) => r.yard.sold!.day))}; she fetched ${spread(sold.map((r) => r.yard.sold!.fetched), money)} and walked away with ${spread(sold.map((r) => r.yard.sold!.cash), money)} marks; repossessed ${repo}.`
      : `Selling up: no run sold up; repossessed ${repo}.${o.openSky ? ' Open Sky never repossesses, so the moment never comes.' : ''}`);
    const ws = runs.flatMap((r) => Object.values(r.yard.sellNot));
    out.push(ws.length ? `  months she would have sold up and could not: ${ws.length} in ${runs.filter((r) => Object.keys(r.yard.sellNot).length).length} runs; the bill's red lines, months each stood: ${tally(ws.flat())}.` : '  months she would have sold up and could not: none.');
  }
  if (o.refit) {
    const done = runs.filter((r) => r.yard.refit);
    const rf = done.map((r) => r.yard.refit!);
    out.push(rf.length
      ? `Refits: ${done.length} of ${n} runs refitted, on day ${spread(rf.map((x) => x.day))}; cost ${spread(rf.map((x) => x.cost), money)} marks, ${spread(rf.map((x) => x.hours))} hours; ${tally(rf.map((x) => `${x.cls} ${x.hold[0]} to ${x.hold[1]} t, berths ${x.berths[0]} to ${x.berths[1]}${x.scene ? ' (the scene\'s)' : ''}`), ': ')}.`
      : 'Refits: no run refitted.');
    const not = (why: string) => runs.reduce((k, r) => k + (r.yard.refitNot[why] ?? 0), 0);
    const drawn = runs.flatMap((r) => Object.keys(r.yard.refitNot).filter((k) => !['urgent', 'cash', 'refused'].includes(k)));
    out.push(`  calls at a yard without one: something urgent ${not('urgent')}, short of the cost and her reserve ${not('cash')}, refused ${not('refused')}; left as drawn (no refit with more hold and nothing in red), runs by class: ${drawn.length ? tally(drawn) : 'none'}.`);
  }
  // Each run the habits touched: her hulls by day, the refit, the sale.
  const touched = runs.filter((r) => r.yard.trades.length || r.yard.refit || r.yard.sold);
  if (touched.length) {
    out.push('Each run\'s yard:');
    for (const r of touched) {
      const y = r.yard;
      const hulls = [r.flew, ...y.trades.map((t) => `${t.to} (day ${t.day}${t.cleared ? ', cleared' : ''})`)].join(' to ');
      const rf = y.refit ? `; refit day ${y.refit.day}, ${y.refit.cls} ${y.refit.hold[0]} to ${y.refit.hold[1]} t for ${money(y.refit.cost)}` : '';
      const sold = y.sold ? `; sold up day ${y.sold.day}, ${money(y.sold.cash)} in hand` : '';
      out.push(`  ${r.seed.padEnd(10)} ${hulls}${rf}${sold}`);
    }
  }
  return out;
}
