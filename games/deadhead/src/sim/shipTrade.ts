// The ship trade (SPEC 8.10): her hull given in part exchange for one off a lot, on the mortgage made over; or
// her hull sold up and the run ended.

import { BASE_PRICE, FUEL_UNIT, FUEL_UNITS_PER_TON, RATION_UNIT, RATIONS_PER_TON, STOCK_PER_TON } from '../content/economy.ts';
import { SHIP_TRADE } from '../content/shipTrade.ts';
import type { ClassData, OwnClass } from '../content/ships/classes.ts';
import { HOUR } from '../content/tuning.ts';
import { GRADES, MEDICAL, RACKS, SPARE_PRICE } from '../content/upkeep.ts';
import { giveQuirks, leaveFinds } from './character.ts';
import { calendar } from './clock.ts';
import { holdDoors } from './commands.ts';
import { cargoTons } from './course.ts';
import { credit } from './credit.ts';
import { berthSpots, captainBed, crewOf, discharge, postFor } from './crew.ts';
import { fixture, type Plan } from './deck.ts';
import { creditMortgage, postLetter, principalFor } from './debt.ts';
import { fleetOfNote } from './fleet.ts';
import { AIR_POINT } from './hazards.ts';
import { boardHere, hullPlan, surveyOf, worthOf, type Survey } from './lots.ts';
import { addLog } from './log.ts';
import { GOOD_INDEX, market, sellPrice } from './market.ts';
import { earn, spend } from './money.ts';
import { componentsOf } from './newGame.ts';
import { ownPlan, planOf, setPlan } from './plans.ts';
import { startWait } from './port.ts';
import { leaveOffice, takeOffice } from './sector/people.ts';
import { bookPrice } from './sector/present.ts';
import { changeHands, lotBuyer, lotKeeps, sellOn } from './sector/ships.ts';
import type { KeptHull } from './sector/types.ts';
import { nameOf, record, ref, type World } from './sector/world.ts';
import type { GameState } from './state.ts';
import { stationSpot } from './tasks.ts';
import { wagesOwed } from './wages.ts';
import { yardHere } from './yard.ts';

export interface Bill {
  /** The hull she takes, or null when selling up. */
  takes: { ship: number; price: number } | null;
  gives: {
    ship: number;
    worth: number;
    fetches: number;
    /** Who takes her: a reference (`#o<id>` a lender, `#l<place>` a yard). */
    by: string;
    /** Taken on its own account (`SHIP_TRADE.ownPercent`). */
    own: boolean;
    /** What set what she fetches: her survey, her class's book, or what was last paid for her. */
    set: 'survey' | 'book' | 'paid';
  };
  /** The mortgage now. */
  owed: number;
  /** The most the lender carries on the new hull. */
  most: number;
  /** The mortgage as it will stand; 0 paid off. */
  principal: number;
  /** Cash down required. */
  required: number;
  /** Cash down beyond what is required. */
  more: number;
  fee: number;
  /** Paid to her when the reckoning comes out below nothing. */
  back: number;
  /** Supplies beyond what the new hull holds, sold. */
  over: { what: 'fuel' | 'rations' | 'spares' | 'medical'; units: number; marks: number }[];
  /** Selling up: her other debts paid out. */
  debts: { creditor: string; owed: number }[];
  /** Selling up: owed to hands paid off. */
  wages: number;
  cashAfter: number;
  /** What stops it: a text key and its slots for each reason. */
  red: { key: string; slots: Record<string, string | number> }[];
}

function emptyBill(s: GameState): Bill {
  return {
    takes: null,
    gives: { ship: s.ship.note, worth: 0, fetches: 0, by: '', own: false, set: 'survey' },
    owed: 0,
    most: 0,
    principal: 0,
    required: 0,
    more: 0,
    fee: 0,
    back: 0,
    over: [],
    debts: [],
    wages: 0,
    cashAfter: s.money,
    red: [],
  };
}

type Over = Bill['over'][number];

/** A unit of fuel or rations sold here: the port's price where it buys them, else half the usual price. */
function supplyPrice(s: GameState, what: 'fuel' | 'rations'): { each: number; bought: boolean } {
  const perTon = what === 'fuel' ? FUEL_UNITS_PER_TON : RATIONS_PER_TON;
  const m = s.ship.docked === null ? null : market(s, s.ship.docked);
  const ton = m ? sellPrice(s, m, GOOD_INDEX[what]) : 0;
  return ton ? { each: Math.floor(ton / perTon), bought: true } : { each: Math.floor(BASE_PRICE[what] / perTon / 2), bought: false };
}

/** The spares over the racks, cheapest grade first. */
function sparesOver(s: GameState, racks: number): Record<(typeof GRADES)[number], number> {
  let n = GRADES.reduce((k, g) => k + s.ship.spares[g], 0) - racks;
  const out = { new: 0, used: 0, salvaged: 0 };
  for (const g of [...GRADES].sort((a, b) => SPARE_PRICE[a] - SPARE_PRICE[b])) {
    const k = Math.max(0, Math.min(n, s.ship.spares[g]));
    out[g] = k;
    n -= k;
  }
  return out;
}

/**
 * Her supplies beyond what the new hull holds (SPEC 8.10): fuel and rations at the port's price for them where it
 * buys them, else at half; spares and medical packs, which no port buys back, at half their price.
 */
function overSupplies(s: GameState, cls: OwnClass, stats: ClassData): Over[] {
  const out: Over[] = [];
  for (const what of ['fuel', 'rations'] as const) {
    const unit = what === 'fuel' ? FUEL_UNIT : RATION_UNIT;
    const has = what === 'fuel' ? s.ship.fuel : s.ship.rations;
    const room = (what === 'fuel' ? stats.tank : stats.stores) * unit;
    if (has <= room) continue;
    const units = Math.ceil((has - room) / unit);
    out.push({ what, units, marks: units * supplyPrice(s, what).each });
  }
  const spares = sparesOver(s, RACKS[cls]);
  const n = GRADES.reduce((k, g) => k + spares[g], 0);
  if (n > 0) out.push({ what: 'spares', units: n, marks: GRADES.reduce((k, g) => k + spares[g] * Math.floor(SPARE_PRICE[g] / 2), 0) });
  const packs = s.ship.medical - MEDICAL.room[cls];
  if (packs > 0) out.push({ what: 'medical', units: packs, marks: packs * Math.floor(MEDICAL.price / 2) });
  return out;
}

/**
 * What her hull fetches (SPEC 8.10): a lender's share (or, on its own account, the yard's or the lender's) of the
 * lower of her survey and her class's book, never more than was paid for her; and which of the three set it.
 */
function fetchesFor(s: GameState, dealer: boolean): Pick<Bill['gives'], 'worth' | 'fetches' | 'set'> {
  const worth = worthOf(s);
  const book = bookPrice(s.ship.plan as OwnClass);
  const paid = s.sector.start?.price ?? book;
  const offered = Math.floor((Math.min(worth, book) * (dealer ? SHIP_TRADE.dealerPercent : SHIP_TRADE.ownPercent)) / 100);
  return { worth, fetches: Math.min(offered, paid), set: offered > paid ? 'paid' : worth <= book ? 'survey' : 'book' };
}

interface Reckoned {
  bill: Bill;
  sv: Survey | null;
}

/**
 * The bill reckoned (SPEC 8.10): who takes her hull and for what, the mortgage as it will stand on the other, the
 * cash down, the papers, the supplies over her room, and every reason it can't be signed.
 */
function reckon(s: GameState, ship: number, more: number): Reckoned {
  const here = s.ship.docked;
  const sv = Number.isInteger(ship) ? surveyOf(s, ship) : null;
  if (!sv || here === null || sv.at !== here) {
    const b = emptyBill(s);
    b.red = [{ key: 'why.trade.notHere', slots: {} }];
    return { bill: b, sv: null };
  }
  const d = s.debt;
  const mine = s.sector.ships[s.ship.note]!;
  const cls = s.ship.plan as OwnClass;
  const year = calendar(s.time, s.year).year;

  const keeps = lotKeeps(s.sector, year, sv.lender, cls, mine.built, sv.ship);
  const { worth, fetches, set } = fetchesFor(s, keeps);
  const by = !keeps && yardHere(s) ? ref.place(here) : ref.org(sv.lender);

  // The mortgage moves: with nothing owed, the lender doesn't lend again and the trade is cash.
  const owed = Math.max(0, d.principal);
  const lends = owed > 0;
  const most = lends ? principalFor(s.setup, sv.price) : 0;
  const net = owed + sv.price - fetches;
  const required = Math.max(0, net - most);
  const good = Number.isInteger(more) && more >= 0;
  const extra = good ? Math.max(0, Math.min(more, net - required)) : 0;
  const fee = lends ? SHIP_TRADE.papers : 0;
  const back = Math.max(0, -net);
  const plan = hullPlan(s.sector.ships[sv.ship]!, sv.cls);
  const stats = sv.stats;
  const over = overSupplies(s, sv.cls, stats);
  const sold = over.reduce((n, o) => n + o.marks, 0);
  const cashAfter = s.money + back + sold - required - extra - fee;

  const red: Bill['red'] = [];
  const no = (key: string, slots: Record<string, string | number> = {}) => red.push({ key, slots });
  if (!good) no('why.badSum');
  if (s.alerts.length > 0 || s.event || s.law.inspection) no('why.lapseAlert');
  if (s.yardUntil > s.time) no('why.inYard');
  if (d.missed > 0) no('why.trade.missed', { lender: ref.org(d.lender) });
  if (d.lien) no('why.trade.lien', { lender: ref.org(d.lender) });
  if (s.law.impounded >= 0) no('why.trade.impounded');
  const pledged = s.credit.loans.find((l) => !l.closed && l.pledge === 'ship' && l.collect);
  if (pledged) no('why.trade.pledged', { creditor: pledged.creditor });
  const aboard = s.people.length + s.contracts.filter((j) => j.kind === 'fare').length;
  if (stats.berths < aboard || berthSpots(plan).length < crewOf(s).length || !captainBed(plan)) no('why.trade.berths', { berths: stats.berths, need: aboard });
  if (stats.hold < cargoTons(s)) no('why.trade.hold', { hold: stats.hold, need: cargoTons(s) });
  const own = stats.carries;
  const wrong = own ? s.ship.cargo.find((l) => !own.includes(l.good)) : undefined;
  if (wrong) no('why.trade.carries', { good: `@good.${wrong.good}`, cls: `@class.${sv.cls}` });
  if (own && s.ship.mail.length > 0) no('why.trade.sacks', { cls: `@class.${sv.cls}` });
  if (cashAfter < 0) no('why.trade.short', { need: required + extra + fee - back - sold, cash: s.money });

  const bill: Bill = {
    takes: { ship: sv.ship, price: sv.price },
    gives: { ship: s.ship.note, worth, fetches, by, own: !keeps, set },
    owed,
    most,
    principal: Math.max(0, net - required - extra),
    required,
    more: extra,
    fee,
    back,
    over,
    debts: [],
    wages: 0,
    cashAfter,
    red,
  };
  return { bill, sv };
}

/** The bill for taking `ship` off a lot with `more` marks down beyond the required. */
export function billFor(s: GameState, ship: number, more: number): Bill {
  return reckon(s, ship, more).bill;
}

/** Why the trade can't be signed (a text key), or null. */
export function tradeRefused(s: GameState, ship: number, more: number): string | null {
  return reckon(s, ship, more).bill.red[0]?.key ?? null;
}

/**
 * Her hull as she leaves the captain's hands (SPEC 8.10, 8.11): her plan if it isn't her class's drawing, the seams
 * a refit left, her parts as they are, her compartments, and what is still aboard unfound.
 */
function keptOf(s: GameState): KeptHull {
  const kept: KeptHull = { components: JSON.parse(JSON.stringify(s.ship.components)) as KeptHull['components'] };
  if (s.ship.decksKey !== ownPlan(s.ship.plan).decksKey) kept.decks = s.ship.decks;
  if (s.ship.seams) kept.seams = s.ship.seams;
  if (s.ship.compartments.length > 0) kept.compartments = s.ship.compartments;
  const finds = s.ship.finds.filter((f) => f.found < 0);
  if (finds.length > 0) kept.finds = finds;
  return kept;
}

/**
 * Everyone aboard the new hull (SPEC 8.10): whoever kept the way ashore keeps it at her lock; every hand has a
 * berth and stands by it, with a post she has; the captain otherwise where a captain comes aboard. Her doors open,
 * her air fresh, nothing burning, nobody at a task of the old hull's.
 */
function goAboard(s: GameState, before: Plan, plan: Plan): void {
  const doors = holdDoors(before);
  const keeper = s.people.find((p) => p.task?.kind === 'man' && p.task.doing && (fixture(before, p.task.station)?.kind === 'lock' || p.task.station === doors)) ?? s.people.find((p) => p.role === 'captain')!;
  const lock = plan.fixtures.find((f) => f.kind === 'lock' && stationSpot(plan, f.id))!;
  const free = berthSpots(plan);
  for (const p of s.people) {
    p.task = null;
    p.path = [];
    p.along = 0;
    delete p.carry;
    p.at = { ...plan.start };
    const c = p.crew;
    if (c) {
      c.berth = free.shift()!;
      if (c.post !== 'lock' && !stationSpot(plan, c.post)) c.post = postFor(plan, p.skills);
      delete c.fled;
      p.at = stationSpot(plan, c.berth.station, c.berth.spot)!;
    }
  }
  keeper.at = stationSpot(plan, lock.id)!;
  keeper.task = { kind: 'man', station: lock.id, doing: true };
  s.doors = [];
  s.fires = [];
  s.vents = [];
  s.air = plan.rooms.map(() => 100 * AIR_POINT);
}

/** The sector's history as it runs in play (sim/years.ts), on the sim's streams, with every ship's names taken. */
function historyWorld(s: GameState): World {
  const w: World = { s: s.sector, geo: s.rng.politics, h: s.rng.politics, n: s.rng.names, year: calendar(s.time, s.year).year, used: {} };
  for (const x of s.sector.ships) for (const n of x.names) w.used[n.name.toLowerCase()] = 1;
  return w;
}

/** Her old hull sold on by the history's rule, the chronicle's new entries dated to this month. */
function sellOnNow(w: World, s: GameState, ship: number, entry: number, lender?: number): void {
  const first = s.sector.chronicle.length;
  sellOn(w, ship, entry, lender);
  for (let id = first; id < s.sector.chronicle.length; id++) s.sector.chronicle[id]!.month = calendar(s.time, s.year).month;
}

/**
 * The trade signed (SPEC 8.10), in one act: the money, the mortgage, and the hulls. Hers goes onto the lot of the
 * lender whose hull she takes, as she was sold (or, if it may not keep her, the yard or the lender takes her on its
 * own account and she goes the way the history sends such a hull); the other is hers as her record has her, with
 * everyone and everything aboard that fits; she is held for the handover.
 */
export function buyShip(s: GameState, ship: number, more: number): boolean {
  const { bill: b, sv } = reckon(s, ship, more);
  if (b.red.length > 0 || !sv) return false;
  const sec = s.sector;
  const d = s.debt;
  const here = s.ship.docked!;
  const cal = calendar(s.time, s.year);
  // The history's own rules run here as they do in play (sim/years.ts), on the sim's streams.
  const w = historyWorld(s);
  const captain = s.people.find((p) => p.role === 'captain')!;
  const old = sec.ships[s.ship.note]!;
  const hers = sec.ships[sv.ship]!;
  const before = planOf(s);

  // The money: the cash down, the papers, what is paid to her, the supplies over her room sold.
  spend(s, 'mortgage', b.required + b.more);
  spend(s, 'fees', b.fee);
  earn(s, 'trade', b.back);
  for (const o of b.over) {
    if (o.what === 'fuel' || o.what === 'rations') {
      const unit = o.what === 'fuel' ? FUEL_UNIT : RATION_UNIT;
      const perTon = o.what === 'fuel' ? FUEL_UNITS_PER_TON : RATIONS_PER_TON;
      const room = (o.what === 'fuel' ? sv.stats.tank : sv.stats.stores) * unit;
      if (o.what === 'fuel') s.ship.fuel = Math.min(s.ship.fuel, room);
      else s.ship.rations = Math.min(s.ship.rations, room);
      const m = market(s, here);
      if (m && supplyPrice(s, o.what).bought) m.stock[GOOD_INDEX[o.what]]! += Math.floor((o.units * STOCK_PER_TON) / perTon);
    } else if (o.what === 'spares') {
      const off = sparesOver(s, RACKS[sv.cls]);
      for (const g of GRADES) s.ship.spares[g] -= off[g];
    } else s.ship.medical = MEDICAL.room[sv.cls];
    earn(s, 'trade', o.marks);
    addLog(s, 'log.trade.over', { what: `@trade.over.${o.what}`, units: o.units, marks: o.marks });
  }

  // The chronicle: hers bought, on the mortgage or for cash; her old hull taken for a lot, or sold on its own account.
  const principal = b.principal;
  const lends = b.owed > 0;
  const bought = lends
    ? record(w, 'signed', { person: ref.person(captain.note), ship: ref.ship(hers.id), org: ref.org(d.lender), place: ref.place(here), price: sv.price }, [sv.howEntry, old.owners[old.owners.length - 1]!.entry], 1, [captain.note], [], cal.month)
    : record(w, 'sold', { person: ref.person(captain.note), ship: ref.ship(hers.id), org: '', place: ref.place(here) }, [sv.howEntry, old.owners[old.owners.length - 1]!.entry], 1, [captain.note], [], cal.month);
  const kept = keptOf(s);
  leaveOffice(w, captain.note, 'captain', ref.ship(old.id));
  old.captain = -1;
  old.at = here;
  if (!b.gives.own) {
    const sale = record(w, 'bought', { ship: ref.ship(old.id), org: ref.org(sv.lender), place: ref.place(here) }, [bought], 0, [], [ref.person(captain.note)], cal.month);
    changeHands(w, old.id, ref.org(sv.lender), sale, here, false);
    old.kept = kept;
  } else {
    sellOnNow(w, s, old.id, bought, sv.lender);
    // Broken up, nothing is kept; a master's, only her drawing; on another lot, as she was sold.
    if (old.lost < 0) old.kept = old.owner.startsWith('#p') ? { ...(kept.decks ? { decks: kept.decks } : {}), ...(kept.seams ? { seams: kept.seams } : {}) } : kept;
    if (old.kept && Object.keys(old.kept).length === 0) delete old.kept;
  }

  // The other hull hers: her record, the start re-pointed so everything that reads "her hull" reads this one.
  const theirs = hers.kept;
  delete hers.kept;
  if (hers.captain >= 0) leaveOffice(w, hers.captain, 'captain', ref.ship(hers.id));
  changeHands(w, hers.id, ref.person(captain.note), bought, here, false);
  hers.loan = principal > 0 ? { lender: d.lender, owed: principal, entry: bought, missed: 0 } : null;
  hers.captain = captain.note;
  hers.captains.push({ who: captain.note, from: cal.year });
  takeOffice(w, captain.note, 'captain', ref.ship(hers.id));
  sec.start = { port: here, lender: sv.lender, ship: hers.id, howEntry: sv.howEntry, how: sv.how, parts: sv.parts, price: sv.price, t: s.time, gave: { ship: old.id, fetched: b.gives.fetches, by: b.gives.by } };
  // A lender no longer holds her old hull for her.
  for (const k of Object.keys(sec.others) as (keyof typeof sec.others)[]) if (sec.others[k]?.ship === old.id) delete sec.others[k];

  // Aboard: her plan, her parts, what was left in her, and everything carried across.
  s.ship.plan = sv.cls;
  if (theirs?.decks) setPlan(s, theirs.decks);
  else Object.assign(s.ship, ownPlan(sv.cls));
  if (theirs?.seams) s.ship.seams = theirs.seams;
  else delete s.ship.seams;
  s.ship.name = nameOf(hers);
  s.ship.note = hers.id;
  s.ship.compartments = theirs?.compartments ?? [];
  for (const l of s.ship.cargo) delete l.hidden;
  const plan = planOf(s);
  if (theirs?.components) {
    s.ship.components = theirs.components;
    s.ship.finds = theirs.finds ?? [];
  } else {
    s.ship.components = componentsOf(sv.parts);
    s.ship.finds = [];
    giveQuirks(s);
    leaveFinds(s, plan);
  }
  goAboard(s, before, plan);
  if (b.gives.own && old.lost < 0 && old.owner.startsWith('#p')) fleetOfNote(s);

  // The mortgage made over, or paid off by the trade as a last payment is.
  if (lends && principal > 0) {
    d.principal = principal;
    postLetter(s, 'letter.trade', { lender: ref.org(d.lender), ship: ref.ship(hers.id), principal }, sec.orgs[d.lender]?.base ?? -1);
  }
  addLog(s, lends && principal > 0 ? 'log.trade' : 'log.trade.cash', { ship: ref.ship(hers.id), gave: ref.ship(old.id), by: b.gives.by, fetched: b.gives.fetches, price: sv.price, principal, hours: SHIP_TRADE.handoverHours });
  if (lends && principal === 0) {
    creditMortgage(s, b.owed);
    // The trade's line stands for the payment: the log keeps the last payment's line, not a payment's.
    s.log.splice(s.log.map((l) => l.key).lastIndexOf('log.paid'), 1);
  }

  s.yardUntil = s.time + SHIP_TRADE.handoverHours * HOUR;
  startWait(s, SHIP_TRADE.handoverHours);
  s.saveMarks++;
  return true;
}

/**
 * The selling-up bill reckoned (SPEC 8.10): who takes her (a lender short of its lot within reach, by the history's
 * own rule: its purse, one of a government's kind, nothing over a lot's years; else the yard here on its own
 * account), what she fetches as a trade reckons it, every debt and wage paid out of it, and what stops it. Nothing
 * here rolls.
 */
function reckonUp(s: GameState): { bill: Bill; lender: number } {
  const b = emptyBill(s);
  const here = s.ship.docked;
  if (here === null) {
    b.red = [{ key: 'why.notDocked', slots: {} }];
    return { bill: b, lender: -1 };
  }
  const d = s.debt;
  const w: World = { s: s.sector, geo: s.rng.politics, h: s.rng.politics, n: s.rng.names, year: calendar(s.time, s.year).year, used: {} };
  const mine = s.sector.ships[s.ship.note]!;
  const lender = lotBuyer(w, here, mine.cls, mine.built, -1);
  const by = lender >= 0 ? ref.org(lender) : yardHere(s) ? ref.place(here) : '';
  if (by) b.gives = { ship: s.ship.note, ...fetchesFor(s, lender >= 0), by, own: lender < 0 };
  b.owed = Math.max(0, d.principal);
  b.debts = s.credit.loans.filter((l) => !l.closed && l.owed > 0).map((l) => ({ creditor: l.creditor, owed: l.owed }));
  b.wages = wagesOwed(s);
  // The lender releases her by wire, on papers as a trade's.
  b.fee = b.owed > 0 ? SHIP_TRADE.papers : 0;
  const out = b.owed + b.debts.reduce((n, x) => n + x.owed, 0) + b.wages + b.fee;
  b.cashAfter = s.money + b.gives.fetches - out;

  const no = (key: string, slots: Record<string, string | number> = {}) => b.red.push({ key, slots });
  if (s.alerts.length > 0 || s.event || s.law.inspection) no('why.lapseAlert');
  if (!boardHere(s)) no('why.up.noBoard');
  if (s.yardUntil > s.time) no('why.inYard');
  if (s.law.impounded >= 0) no('why.trade.impounded');
  if (s.law.held >= 0) no('why.up.held');
  if (!by) no('why.up.noBuyer');
  const tons = s.ship.cargo.reduce((n, l) => n + l.tons, 0);
  if (tons > 0) no('why.up.cargo', { tons });
  if (s.ship.mail.length > 0) no('why.up.sacks');
  if (s.contracts.length > 0) no('why.up.contracts', { n: s.contracts.length });
  if (by && b.cashAfter < 0) no('why.up.short', { need: out, has: s.money + b.gives.fetches, lender: ref.org(d.lender) });
  return { bill: b, lender };
}

/** The bill for selling her up: nothing taken, what she fetches, every debt and wage paid out of it. */
export function sellUpBill(s: GameState): Bill {
  return reckonUp(s).bill;
}

/** Why she can't be sold up (a text key), or null. */
export function sellUpRefused(s: GameState): string | null {
  return reckonUp(s).bill.red[0]?.key ?? null;
}

/**
 * Her hull sold up and the run ended (SPEC 8.10, 4.6): what she fetches in, the mortgage and every loan paid out
 * of it and the papers, every hand paid what they're owed and signed off ashore here; her hull to a lender's lot
 * as she was sold, or to the yard and on the way the history sends a hull nobody's lot takes.
 */
export function sellUp(s: GameState): boolean {
  const { bill: b, lender } = reckonUp(s);
  if (b.red.length > 0) return false;
  const sec = s.sector;
  const d = s.debt;
  const here = s.ship.docked!;
  const cal = calendar(s.time, s.year);
  // The history's own rules run here as they do in play (sim/years.ts), on the sim's streams.
  const w = historyWorld(s);
  const captain = s.people.find((p) => p.role === 'captain')!;
  const mine = sec.ships[s.ship.note]!;

  // The money: what she fetches in; the mortgage, released by wire on papers; every loan.
  earn(s, 'trade', b.gives.fetches);
  if (b.owed > 0) {
    spend(s, 'mortgage', b.owed);
    spend(s, 'fees', b.fee);
    d.paid += b.owed;
    postLetter(s, 'letter.sellUp', { lender: ref.org(d.lender), ship: ref.ship(mine.id), owed: b.owed }, sec.orgs[d.lender]?.base ?? -1);
  }
  Object.assign(d, { principal: 0, due: 0, missed: 0, lien: false, ahead: 0 });
  for (const l of s.credit.loans) {
    if (l.closed || l.owed <= 0) continue;
    spend(s, 'credit', l.owed);
    credit(s, l, l.owed);
  }
  // The hands: paid what they're owed, and signed off here with an honest letter.
  for (const p of crewOf(s)) discharge(s, p.id, 'honest');

  // The chronicle: her command ended by the sale; her hull to a lot as she was sold, or sold on from the yard.
  const e = record(w, lender >= 0 ? 'captain.sold' : 'captain.sold.yard', { person: ref.person(captain.note), ship: ref.ship(mine.id), org: lender >= 0 ? ref.org(lender) : '', place: ref.place(here) }, [mine.owners[mine.owners.length - 1]!.entry], 2, [captain.note], [], cal.month);
  const kept = keptOf(s);
  leaveOffice(w, captain.note, 'captain', ref.ship(mine.id));
  mine.captain = -1;
  mine.at = here;
  sellOnNow(w, s, mine.id, e);
  mine.kept = mine.owner.startsWith('#o') ? kept : { ...(kept.decks ? { decks: kept.decks } : {}), ...(kept.seams ? { seams: kept.seams } : {}) };
  if (Object.keys(mine.kept).length === 0) delete mine.kept;

  addLog(s, 'log.sellUp', { ship: ref.ship(mine.id), by: lender >= 0 ? b.gives.by : '@broker.yardAt', place: ref.place(here), fetched: b.gives.fetches });
  s.ending = { kind: 'sold', t: s.time, flyOn: false, by: b.gives.by };
  s.saveMarks++;
  return true;
}
