// Ships of note (SPEC 5.2.2, 8.11): built at named yards, bought on credit, captained, renamed, damaged
// and refitted, captured, lost where it happened, and taken back by their lenders when the money runs out.
// The captain's own ship is one of these (SPEC 8.11).

import { ORGS, SHIPS } from '../../content/sector.ts';
import { isGov, type GovClass } from '../../content/ships/classes.ts';
import { chance, nextInt, nextRange, pick } from '../rng.ts';
import { shipName } from './names.ts';
import { mayTurnPirate } from './orgs.ts';
import { kill, newPerson, takeOffice, leaveOffice } from './people.ts';
import type { ComponentPast, Polity, Sector, ShipClass, ShipOfNote } from './types.ts';
import { alive, across, hops, lanesOf, livingPlaces, nameOf, placeName, record, ref, weighted, type World } from './world.ts';

const PARTS: ComponentPast[] = ['drive', 'reactor', 'lifeSupport', 'helm', 'sensors', 'comms', 'hull', 'cargoGear'];

export function newShip(w: World, o: { cls: ShipClass; yard: number; at: number; owner: string; built?: number; name?: string }): ShipOfNote {
  const s = w.s;
  const owner = o.owner.startsWith('#p') ? s.people[Number(o.owner.slice(2))] : null;
  const at = o.at >= 0 ? placeName(w, o.at) : '';
  const sh: ShipOfNote = {
    id: s.ships.length,
    names: [{ name: o.name ?? shipName(w, o.cls, { person: owner ? owner.given : '', place: at }), from: o.built ?? w.year }],
    cls: o.cls, built: o.built ?? w.year, yard: o.yard, entry: -1, owner: o.owner, owners: [], captain: -1, captains: [],
    at: o.at, lost: -1, lostEntry: -1, wreck: null, loan: null, marks: [], lastRefit: o.built ?? w.year, trouble: -1,
  };
  s.ships.push(sh);
  return sh;
}

export function setCaptain(w: World, ship: number, who: number): void {
  const sh = w.s.ships[ship]!;
  if (sh.captain >= 0) leaveOffice(w, sh.captain, 'captain', ref.ship(ship));
  sh.captain = who;
  if (who >= 0) {
    sh.captains.push({ who, from: w.year });
    takeOffice(w, who, 'captain', ref.ship(ship));
  }
}

/** The hulls that carry settlers, the likeliest first: a colony ship, a packet, a big hauler. */
const CARRIERS: readonly ShipClass[] = ['colony', 'hackney', 'bullock', 'sumpter'];

/** A ship to carry settlers from a place: a colony ship, a packet, or a big hauler there, if any. */
export function findCarrier(w: World, place: number, _to: number): number {
  const s = w.s;
  const here = s.ships.filter((sh) => sh.lost < 0 && sh.at === place && CARRIERS.includes(sh.cls));
  return here.length ? here.sort((a, b) => CARRIERS.indexOf(a.cls) - CARRIERS.indexOf(b.cls) || a.id - b.id)[0]!.id : -1;
}

/** The nearest yard to a place (a shipyard works in a place in its system or along charted lanes), or -1. */
function nearestYard(w: World, place: number): number {
  const s = w.s;
  const sys = s.places[place]!.system;
  let best = -1;
  let bestD = 99;
  for (const p of livingPlaces(w)) {
    if (!p.industries.some((i) => i.kind === 'shipyard')) continue;
    const d = p.system === sys ? 0 : hops(w, p.system, sys);
    if (d < 0 || d >= bestD) continue;
    best = p.id;
    bestD = d;
  }
  return best;
}

function yardEntry(w: World, yard: number): number {
  return w.s.places[yard]!.industries.find((i) => i.kind === 'shipyard')?.entry ?? w.s.places[yard]!.entry;
}

/** A lender at or near a place, for a loan. */
function lenderNear(w: World, place: number): number {
  const s = w.s;
  const sys = s.places[place]!.system;
  const ls = s.orgs.filter((o) => o.kind === 'lender' && o.ended < 0).map((o) => ({ o, d: s.places[o.base]!.system === sys ? 0 : hops(w, s.places[o.base]!.system, sys) })).filter((x) => x.d >= 0);
  ls.sort((a, b) => a.d - b.d || a.o.id - b.o.id);
  return ls.length ? ls[0]!.o.id : -1;
}

/**
 * What the port's trade asks a yard for (SPEC 8.9.1): a class, and the entry that is the reason for her where
 * she has one of her own (-1 for the hulls every port wants).
 */
function classAsked(w: World, place: number, yard: number): { cls: ShipClass; cause: number } {
  const s = w.s;
  const p = s.places[place]!;
  const a = SHIPS.asks;
  const afloat = (cls: ShipClass, at: number) => s.ships.some((sh) => sh.lost < 0 && sh.cls === cls && sh.at === at);
  const rows: [{ cls: ShipClass; cause: number }, number][] = [[{ cls: 'dray', cause: -1 }, a.dray], [{ cls: 'whippet', cause: -1 }, a.whippet]];
  // Tonnage on a long lane: the longest one charted out of her system.
  const long = lanesOf(w, p.system).filter((l) => l.charted >= 0 && l.days >= SHIPS.longLane).sort((x, y) => y.days - x.days || x.id - y.id)[0];
  rows.push([{ cls: 'bullock', cause: long ? long.charted : -1 }, long ? a.bullockLong : a.bullock]);
  if (long) rows.push([{ cls: 'sumpter', cause: long.charted }, a.sumpter]);
  // Fuel or ice made here or elsewhere in her system (the works are small places that order no ships), or a depot to keep full.
  const works = [p, ...livingPlaces(w).filter((q) => q.system === p.system && q.id !== p.id)];
  const liquid = works.flatMap((q) => q.industries).find((i) => i.kind === 'refinery' || i.kind === 'iceWorks');
  if ((liquid || p.role === 'depot') && !afloat('tun', place)) rows.push([{ cls: 'tun', cause: liquid ? liquid.entry : p.entry }, a.tun]);
  // People moving: out of a crowded place, or to and from a capital.
  const seat = s.polities.find((g) => g.fell < 0 && g.capital === place);
  if ((p.crowded >= 0 || seat) && !afloat('hackney', place)) rows.push([{ cls: 'hackney', cause: p.crowded >= 0 ? p.crowded : seat!.entry }, a.hackney]);
  // A hull lost adrift within a lane of the yard, and no tug there.
  if (!afloat('mule', yard)) {
    const sys = s.places[yard]!.system;
    const wreck = s.ships
      .filter((sh) => sh.lost >= w.year - SHIPS.muleYears && sh.wreck && sh.lostEntry >= 0 && ADRIFT.includes(s.chronicle[sh.lostEntry]!.kind))
      .filter((sh) => sh.wreck!.system === sys || hops(w, sh.wreck!.system, sys) === 1)
      .sort((x, y) => y.lost - x.lost || y.id - x.id)[0];
    if (wreck) rows.push([{ cls: 'mule', cause: wreck.lostEntry }, a.mule]);
  }
  return weighted(w.h, rows);
}

/** The losses a yard builds a tug for: an accident in the history, and in play a hull that broke down or burned (SPEC 6.9.10). */
const ADRIFT = ['lost.accident', 'lost.adrift', 'lost.burned', 'lost.fire'];

/** A merchant ship ordered from a yard: by a captain on credit, or by a company. A tug lies at her yard. */
function buildMerchant(w: World, port: number): void {
  const s = w.s;
  const yard = nearestYard(w, port);
  if (yard < 0) return;
  const { cls, cause } = classAsked(w, port, yard);
  const place = cls === 'mule' ? yard : port;
  const p = s.places[place]!;
  const company = s.orgs.find((o) => o.ended < 0 && o.kind === 'company' && (o.trade === 'shipping' || o.trade === 'trading') && o.base === place);
  const byCompany = company && chance(w.h, 1, 2);
  const captain = newPerson(w, { home: place, trade: 'captain', lean: ['stubborn', 'brave', 'cautious', 'shrewd', 'reckless'] });
  const owner = byCompany ? ref.org(company.id) : ref.person(captain);
  const sh = newShip(w, { cls, yard, at: place, owner });
  const lender = byCompany ? -1 : lenderNear(w, place);
  const why = cause >= 0 ? cause : byCompany ? company.entry : p.boom >= 0 && p.boomUntil >= w.year ? p.boom : p.crowded >= 0 ? p.crowded : p.industries.length ? p.industries[p.industries.length - 1]!.entry : p.entry;
  sh.entry = record(
    w,
    lender >= 0 ? 'built.loan' : 'built',
    { ship: ref.ship(sh.id), cls: `@class.${cls}`, yard: ref.place(yard), owner, person: ref.person(captain), org: lender >= 0 ? ref.org(lender) : '' },
    [yardEntry(w, yard), why],
    1,
    [captain],
  );
  sh.owners.push({ ref: owner, from: w.year, entry: sh.entry });
  setCaptain(w, sh.id, captain);
  if (lender >= 0) sh.loan = { lender, owed: ORGS.shipPrice[cls]!, entry: sh.entry, missed: 0 };
}

/** A hull a government builds for itself (SPEC 8.9.1): a cutter or a Mastiff for its navy, a Palfrey for its capital. */
function buildNaval(w: World, polity: number, cls: GovClass, cause: number): void {
  const s = w.s;
  const g = s.polities[polity]!;
  const yard = nearestYard(w, g.capital);
  if (yard < 0) return;
  const sh = newShip(w, { cls, yard, at: g.capital, owner: ref.polity(polity) });
  sh.entry = record(w, `built.${cls}`, { ship: ref.ship(sh.id), yard: ref.place(yard), polity: ref.polity(polity), place: ref.place(g.capital) }, [cause, yardEntry(w, yard)], 1);
  sh.owners.push({ ref: sh.owner, from: w.year, entry: sh.entry });
  setCaptain(w, sh.id, newPerson(w, { home: g.capital, trade: 'officer', lean: ['brave', 'loyal', 'proud'] }));
}

/** The hulls of a class a government has afloat. */
const afloatFor = (w: World, polity: number, cls: GovClass) => w.s.ships.filter((sh) => sh.lost < 0 && sh.owner === ref.polity(polity) && sh.cls === cls).length;

const warOf = (w: World, polity: number) => w.s.wars.find((x) => x.ended < 0 && (x.a === polity || x.b === polity));

/** What a government builds this year, each for a cause (SPEC 8.9.1, 5.2.2). */
function navyYear(w: World, g: Polity): void {
  const s = w.s;
  const n = SHIPS.navy;
  const war = warOf(w, g.id);
  // Cutters: at war, with none, or with smuggling in its space of late.
  const cutters = afloatFor(w, g.id, 'cutter');
  const smuggling = g.smuggling.length && s.chronicle[g.smuggling[0]!]!.year >= w.year - n.smugglingYears ? g.smuggling[0]! : -1;
  if (cutters < 1 + Math.floor(g.navy / n.cutterNavy) && (war || cutters === 0 || smuggling >= 0) && chance(w.h, 1, n.cutterOneIn)) buildNaval(w, g.id, 'cutter', war ? war.entry : smuggling >= 0 ? smuggling : g.entry);
  // Mastiffs: in a war, or under threat from a neighbour it stands badly with.
  const foe = s.relations.filter((r) => (r.a === g.id || r.b === g.id) && r.score <= n.threat && s.polities[r.a === g.id ? r.b : r.a]!.fell < 0).sort((x, y) => x.score - y.score || x.a + x.b - (y.a + y.b))[0];
  const threat = war ? war.entry : foe ? (foe.causes[0] ?? -1) : -1;
  if (threat >= 0 && afloatFor(w, g.id, 'mastiff') < Math.min(n.mastiffs, Math.floor(g.navy / n.mastiffNavy)) && chance(w.h, 1, n.mastiffOneIn)) buildNaval(w, g.id, 'mastiff', threat);
  // A Palfrey at the capital, for whoever holds office.
  if (w.year - g.founded >= n.palfreyAfter && afloatFor(w, g.id, 'palfrey') === 0 && chance(w.h, 1, n.palfreyOneIn)) buildNaval(w, g.id, 'palfrey', g.leaderEntry >= 0 ? g.leaderEntry : g.entry);
}

/**
 * Struck off as surplus (SPEC 8.9.1): for a peace, a debt, or her years, never in a war, and never its last
 * cutter but for her years; and only when a lender near enough has room on its lot for her, which buys her
 * where she lies. With no buyer the government keeps her.
 */
function surplus(w: World, id: number): boolean {
  const s = w.s;
  const sh = s.ships[id]!;
  const g = s.polities[Number(sh.owner.slice(2))]!;
  const n = SHIPS.navy;
  if (g.fell >= 0 || warOf(w, g.id) || lotBuyer(w, sh.at, sh.cls, sh.built, -1) < 0) return false;
  const spare = sh.cls === 'mastiff' || (sh.cls === 'cutter' && afloatFor(w, g.id, 'cutter') > 1);
  const peace = s.wars.filter((x) => x.ended >= 0 && x.ended >= w.year - n.peaceYears && (x.a === g.id || x.b === g.id)).sort((x, y) => y.ended - x.ended || y.id - x.id)[0];
  let why: 'peace' | 'debt' | 'years' | '' = '';
  let cause = -1;
  if (spare && peace && peace.endEntry >= 0 && chance(w.h, 1, n.peaceOneIn)) [why, cause] = ['peace', peace.endEntry];
  else if ((spare || sh.cls === 'palfrey') && g.debt > 0 && chance(w.h, 1, n.debtOneIn)) [why, cause] = ['debt', g.debtCauses[0] ?? g.entry];
  else if (w.year - sh.built >= n.surplusAge && chance(w.h, 1, n.yearsOneIn)) [why, cause] = ['years', sh.lastRefit > sh.built ? lastRefitEntry(w, id) : sh.entry];
  if (!why) return false;
  const e = record(w, `surplus.${why}`, { ship: ref.ship(id), cls: `@class.${sh.cls}`, polity: ref.polity(g.id), place: ref.place(sh.at), age: w.year - sh.built }, [cause, sh.entry], 1);
  sellOn(w, id, e);
  return true;
}

/** Lose a ship where she is: her captain and crew with her. */
export function loseShip(w: World, ship: number, how: string, cause: number, where: { system: number; place: number; lane: number }, slots: Record<string, string | number> = {}): number {
  const sh = w.s.ships[ship]!;
  const e = record(
    w,
    `lost.${how}`,
    { ship: ref.ship(ship), system: ref.system(where.system), place: where.place >= 0 ? ref.place(where.place) : '', person: sh.captain >= 0 ? ref.person(sh.captain) : '', ...slots },
    [cause],
    2,
  );
  sh.lost = w.year;
  sh.lostEntry = e;
  sh.wreck = where;
  sh.at = -1;
  if (sh.captain >= 0 && alive(w.s.people[sh.captain]!)) {
    const c = sh.captain;
    leaveOffice(w, c, 'captain', ref.ship(ship));
    sh.captain = -1;
    kill(w, c, 'withShip', e, 2, { ship: ref.ship(ship) });
  }
  return e;
}

/** Change hands: the owner's record, an optional new name, and where she now lies. */
export function changeHands(w: World, ship: number, owner: string, entry: number, at: number, rename: boolean, renameCause = entry): void {
  const sh = w.s.ships[ship]!;
  sh.owner = owner;
  sh.owners.push({ ref: owner, from: w.year, entry });
  if (at >= 0) sh.at = at;
  sh.loan = null;
  sh.trouble = -1;
  if (rename) {
    const before = nameOf(sh);
    const person = owner.startsWith('#p') ? w.s.people[Number(owner.slice(2))]! : null;
    const name = shipName(w, sh.cls, { person: person ? person.given : '', place: sh.at >= 0 ? placeName(w, sh.at) : '' });
    sh.names.push({ name, from: w.year });
    record(w, 'renamed', { ship: ref.ship(ship), was: before, name }, [renameCause], 1);
  }
}

/** Pirates take her: her captain may die, and she sails for the band under another name. */
export function takeShip(w: World, ship: number, band: number, entry: number): void {
  const sh = w.s.ships[ship]!;
  const o = w.s.orgs[band]!;
  if (sh.captain >= 0 && alive(w.s.people[sh.captain]!) && chance(w.h, 1, 2)) {
    const c = sh.captain;
    leaveOffice(w, c, 'captain', ref.ship(ship));
    sh.captain = -1;
    kill(w, c, 'pirates', entry, 2, { org: ref.org(band) });
  } else if (sh.captain >= 0) {
    leaveOffice(w, sh.captain, 'captain', ref.ship(ship));
    sh.captain = -1;
  }
  changeHands(w, ship, ref.org(band), entry, o.base, chance(w.h, 2, 3));
  setCaptain(w, ship, newPerson(w, { home: o.base, trade: 'pirate', lean: ['reckless', 'cruel', 'brave'], org: band }));
}

/** SPEC 5.2.3, for ships: new hulls, a year's work, accidents, refits, debts, sales, the end. */
export function shipsYear(w: World): void {
  const s = w.s;
  // New merchant ships where places are big enough to keep them.
  // A hull laid up on a lender's lot carries nothing: the places it would serve still want a ship (SPEC 8.11).
  const laidUp = (sh: ShipOfNote) => sh.owner.startsWith('#o') && s.orgs[Number(sh.owner.slice(2))]!.kind === 'lender';
  const merchants = s.ships.filter((sh) => sh.lost < 0 && !isGov(sh.cls) && sh.cls !== 'colony' && !laidUp(sh)).length;
  for (const p of livingPlaces(w)) {
    if (merchants >= SHIPS.maxMerchants || p.pop < 3000) continue;
    const here = s.ships.filter((sh) => sh.lost < 0 && sh.at === p.id && !isGov(sh.cls) && !laidUp(sh)).length;
    if (here * SHIPS.perPeople < p.pop && chance(w.h, 1, 6)) buildMerchant(w, p.id);
  }
  // Governments build for themselves: cutters, Mastiffs, a Palfrey (SPEC 8.9.1).
  for (const g of s.polities) if (g.fell < 0) navyYear(w, g);
  const count = s.ships.length;
  for (let i = 0; i < count; i++) {
    const sh = s.ships[i]!;
    if (sh.lost >= 0) continue;
    shipYear(w, sh.id);
  }
}

function shipYear(w: World, id: number): void {
  const s = w.s;
  const sh = s.ships[id]!;
  const at = s.places[sh.at];
  if (!at) return;
  const age = w.year - sh.built;
  // A captain gone: the owner finds another, or the ship passes on.
  if (sh.captain < 0 || !alive(s.people[sh.captain]!)) {
    if (sh.captain >= 0) sh.captain = -1;
    captainLost(w, id);
    if (sh.lost >= 0) return;
  }
  // The end of a long life.
  if (age >= SHIPS.scrapAge && chance(w.h, SHIPS.scrap, 100) && sh.cls !== 'colony') {
    const e = record(w, 'scrapped', { ship: ref.ship(id), place: ref.place(sh.at), age }, [sh.lastRefit > sh.built ? lastRefitEntry(w, id) : sh.entry], 1);
    sh.lost = w.year;
    sh.lostEntry = e;
    sh.at = -1;
    if (sh.captain >= 0) {
      leaveOffice(w, sh.captain, 'captain', ref.ship(id));
      sh.captain = -1;
    }
    return;
  }
  // A government lets a hull go (SPEC 8.9.1).
  if (isGov(sh.cls) && sh.owner.startsWith('#g') && surplus(w, id)) return;
  if (sh.cls === 'colony' && age > 90 && chance(w.h, 1, 8)) {
    const e = record(w, 'hulked', { ship: ref.ship(id), place: ref.place(sh.at) }, [sh.entry], 2);
    sh.lost = w.year;
    sh.lostEntry = e;
    sh.at = -1;
    return;
  }
  // Accidents: more with age, fewer after a refit.
  const odds = SHIPS.accident + Math.max(0, age - 20) * SHIPS.accidentAge - (w.year - sh.lastRefit < 5 ? 20 : 0);
  if (nextInt(w.h, 1000) < odds) {
    const part = pick(w.h, PARTS);
    const lanes = lanesOf(w, at.system).filter((l) => l.charted >= 0);
    const lane = lanes.length && chance(w.h, 1, 2) ? pick(w.h, lanes) : null;
    const cause = sh.trouble >= 0 ? sh.trouble : w.year - sh.lastRefit > SHIPS.refitEvery ? (sh.lastRefit > sh.built ? lastRefitEntry(w, id) : sh.entry) : sh.entry;
    if (chance(w.h, SHIPS.lostInAccident, 100)) {
      const where = lane ? { system: across(lane, at.system), place: -1, lane: lane.id } : { system: at.system, place: -1, lane: -1 };
      loseShip(w, id, 'accident', cause, where, { part: `@part.${part}` });
      return;
    }
    const e = record(w, 'accident', { ship: ref.ship(id), part: `@part.${part}`, place: ref.place(sh.at), person: sh.captain >= 0 ? ref.person(sh.captain) : '' }, [cause], 1, sh.captain >= 0 ? [sh.captain] : []);
    sh.marks.push({ part, kind: 'damage', entry: e });
    sh.trouble = e;
  }
  // Money: an owner-captain's year, by the trade around her home port.
  if (sh.owner.startsWith('#p')) {
    const owner = s.people[Number(sh.owner.slice(2))]!;
    const war = s.wars.find((x) => x.ended < 0 && (x.blockade === at.system || x.a === at.owner || x.b === at.owner));
    const raid = s.chronicle.length > 0 ? s.chronicle.slice(-200).reverse().find((e) => e.kind.startsWith('raid') && e.year >= w.year - 1 && e.refs.includes(ref.place(sh.at))) : undefined;
    let income = ORGS.shipIncome + (at.boomUntil >= w.year ? 15 : 0) - (war ? 25 : 0) - (raid ? 20 : 0) - (at.hunger > 0 ? 10 : 0) + nextRange(w.h, -20, 20);
    if (sh.trouble >= 0 && s.chronicle[sh.trouble]!.year === w.year) income -= 30;
    if (war && sh.trouble < 0) sh.trouble = war.blockade === at.system ? (s.chronicle.slice().reverse().find((e) => e.kind === 'blockade' && e.refs.includes(ref.system(at.system)))?.id ?? war.entry) : war.entry;
    if (raid && sh.trouble < 0) sh.trouble = raid.id;
    owner.purse += income;
    if (sh.loan) {
      // Interest, then what the owner can pay. Missing the interest three years running loses her.
      const interest = Math.floor((sh.loan.owed * ORGS.loanInterest) / 100);
      sh.loan.owed += interest;
      const pay = Math.max(0, Math.min(sh.loan.owed, owner.purse, ORGS.loanPayment));
      sh.loan.owed -= pay;
      owner.purse -= pay;
      sh.loan.missed = pay < interest ? sh.loan.missed + 1 : 0;
      if (sh.loan.owed <= 0) {
        record(w, 'paidOff', { ship: ref.ship(id), person: ref.person(owner.id), org: ref.org(sh.loan.lender) }, [sh.loan.entry], 0, [owner.id]);
        sh.loan = null;
      } else if (sh.loan.missed >= ORGS.missesToLose) {
        repossess(w, id);
        return;
      }
    }
    if (owner.purse > 40) sh.trouble = -1;
    // An old owner with a loan still open may give her up rather than leave it to the estate.
    if (sh.loan && w.year - owner.born >= 64 && chance(w.h, 1, 4)) {
      surrender(w, id);
      return;
    }
  }
  // Refits: after damage, or by age, when the owner has the money.
  const money = sh.owner.startsWith('#p') ? s.people[Number(sh.owner.slice(2))]!.purse : sh.owner.startsWith('#o') ? s.orgs[Number(sh.owner.slice(2))]!.wealth : 200;
  const damaged = sh.marks.length > 0 && sh.marks[sh.marks.length - 1]!.kind === 'damage';
  if (money >= 80 && (damaged || w.year - sh.lastRefit >= SHIPS.refitEvery) && chance(w.h, 1, 2)) refit(w, id, damaged);
  // Lenders sell what they hold, after a while.
  if (sh.owner.startsWith('#o')) {
    const o = s.orgs[Number(sh.owner.slice(2))]!;
    const held = sh.owners[sh.owners.length - 1]!;
    // What is beyond its lot, or too old to offer a new master (SPEC 8.11): the lot itself it keeps.
    if (o.kind === 'lender' && w.year - held.from >= 4) {
      const old = w.year - sh.built > ORGS.lotOldest;
      if ((old || lotOf(w, o.id) > ORGS.lenderLot) && chance(w.h, 1, old ? 4 : 8)) sellOn(w, id, held.entry, o.id);
    }
  }
}

function lastRefitEntry(w: World, id: number): number {
  const sh = w.s.ships[id]!;
  for (let i = sh.marks.length - 1; i >= 0; i--) if (sh.marks[i]!.kind !== 'damage') return sh.marks[i]!.entry;
  return sh.entry;
}

/** A refit at the nearest yard: the damaged part made good, or the oldest parts overhauled; sometimes a part
 * salvaged from a wreck of another class. */
function refit(w: World, id: number, damaged: boolean): void {
  const s = w.s;
  const sh = s.ships[id]!;
  const yard = nearestYard(w, sh.at);
  if (yard < 0) return;
  const part = damaged ? sh.marks[sh.marks.length - 1]!.part : pick(w.h, PARTS);
  const cause = damaged ? sh.marks[sh.marks.length - 1]!.entry : sh.lastRefit > sh.built ? lastRefitEntry(w, id) : sh.entry;
  const wreck = s.ships.filter((x) => x.lost >= 0 && x.wreck && x.cls !== sh.cls && x.lost >= w.year - 25 && x.wreck.place < 0 && x.lostEntry >= 0);
  if (wreck.length && chance(w.h, 1, 6)) {
    const from = pick(w.h, wreck);
    const e = record(w, 'refit.salvage', { ship: ref.ship(id), part: `@part.${part}`, yard: ref.place(yard), other: ref.ship(from.id), cls: `@class.${from.cls}` }, [cause, from.lostEntry], 1);
    sh.marks.push({ part, kind: 'salvage', entry: e });
  } else {
    const e = record(w, 'refit', { ship: ref.ship(id), part: `@part.${part}`, yard: ref.place(yard) }, [cause], 0);
    sh.marks.push({ part, kind: 'refit', entry: e });
  }
  sh.lastRefit = w.year;
  if (sh.owner.startsWith('#p')) s.people[Number(sh.owner.slice(2))]!.purse -= 60;
  else if (sh.owner.startsWith('#o')) s.orgs[Number(sh.owner.slice(2))]!.wealth -= 60;
}

/** The lender takes her back (SPEC 8.11: repossessed). The ruined captain may turn to piracy. */
function repossess(w: World, id: number): void {
  const s = w.s;
  const sh = s.ships[id]!;
  const loan = sh.loan!;
  const owner = Number(sh.owner.slice(2));
  const lender = s.orgs[loan.lender]!;
  if (lender.ended >= 0) {
    sh.loan = null;
    return;
  }
  const e = record(w, 'repossessed', { ship: ref.ship(id), person: ref.person(owner), org: ref.org(lender.id), place: ref.place(lender.base) }, [sh.trouble >= 0 ? sh.trouble : loan.entry, loan.entry], 1, [owner]);
  if (sh.captain >= 0) {
    leaveOffice(w, sh.captain, 'captain', ref.ship(id));
    sh.captain = -1;
  }
  changeHands(w, id, ref.org(lender.id), e, lender.base, false);
  mayTurnPirate(w, owner, e, 25);
}

/** An old captain hands her back to the lender to settle what is owed (SPEC 8.11: surrendered). */
function surrender(w: World, id: number): void {
  const s = w.s;
  const sh = s.ships[id]!;
  const loan = sh.loan!;
  const owner = Number(sh.owner.slice(2));
  const lender = s.orgs[loan.lender]!;
  if (lender.ended >= 0) return;
  const e = record(w, 'surrendered', { ship: ref.ship(id), person: ref.person(owner), org: ref.org(lender.id), place: ref.place(lender.base) }, [loan.entry, s.people[owner]!.first], 1, [owner]);
  if (sh.captain >= 0) {
    leaveOffice(w, sh.captain, 'captain', ref.ship(id));
    sh.captain = -1;
  }
  changeHands(w, id, ref.org(lender.id), e, lender.base, false);
}

/** Her captain is gone: an owner-captain's estate passes her on; a company or navy appoints another. */
function captainLost(w: World, id: number): void {
  const s = w.s;
  const sh = s.ships[id]!;
  const owner = sh.owner;
  if (owner.startsWith('#p')) {
    const p = s.people[Number(owner.slice(2))]!;
    if (alive(p)) {
      // The owner lives but no longer sails her: they take her out again themselves.
      setCaptain(w, id, p.id);
      return;
    }
    const death = p.deathEntry >= 0 ? p.deathEntry : p.first;
    if (sh.loan && s.orgs[sh.loan.lender]!.ended < 0) {
      const lender = s.orgs[sh.loan.lender]!;
      const e = record(w, 'auctioned', { ship: ref.ship(id), person: ref.person(p.id), org: ref.org(lender.id), place: ref.place(lender.base) }, [death, sh.loan.entry], 1);
      changeHands(w, id, ref.org(lender.id), e, lender.base, false);
      return;
    }
    const heir = p.children.map((c) => s.people[c]!).find((c) => alive(c) && w.year - c.born >= 18);
    if (heir) {
      const e = record(w, 'inherited', { ship: ref.ship(id), person: ref.person(heir.id), other: ref.person(p.id) }, [death], 1, [heir.id]);
      changeHands(w, id, ref.person(heir.id), e, -1, false);
      heir.trade = 'captain';
      setCaptain(w, id, heir.id);
      return;
    }
    sellOn(w, id, death);
    return;
  }
  if (owner.startsWith('#o') && s.orgs[Number(owner.slice(2))]!.kind === 'lender') return;
  if (owner.startsWith('#o') && s.orgs[Number(owner.slice(2))]!.ended >= 0) {
    sellOn(w, id, s.orgs[Number(owner.slice(2))]!.endEntry);
    return;
  }
  if (owner.startsWith('#g') && s.polities[Number(owner.slice(2))]!.fell >= 0) {
    sellOn(w, id, s.polities[Number(owner.slice(2))]!.fellEntry);
    return;
  }
  const trade = owner.startsWith('#g') ? 'officer' : 'captain';
  const who = newPerson(w, { home: sh.at, trade, lean: ['brave', 'cautious', 'stubborn'] });
  setCaptain(w, id, who);
  record(w, 'command', { person: ref.person(who), ship: ref.ship(id) }, [sh.owners[sh.owners.length - 1]!.entry], 0, [who]);
}

/** The hulls a lender holds: its lot (SPEC 8.11). */
function lotOf(w: World, lender: number): number {
  const owner = ref.org(lender);
  return w.s.ships.filter((x) => x.lost < 0 && x.owner === owner).length;
}

/**
 * May a lender keep this hull on its lot (SPEC 8.11, 8.9.1): a class a master may buy, no older than a lot keeps,
 * and one of a government's kind to a lot (few masters ask for them). `freeing`: a hull of its leaving the lot as
 * she comes onto it (the ship trade's part exchange, SPEC 8.10).
 */
export function lotKeeps(s: Sector, year: number, lender: number, cls: string, built: number, freeing = -1): boolean {
  if (!(cls in ORGS.shipPrice) || cls === 'colony' || year - built > ORGS.lotOldest) return false;
  return !isGov(cls) || !s.ships.some((sh) => sh.id !== freeing && sh.lost < 0 && sh.owner === ref.org(lender) && isGov(sh.cls));
}

/**
 * A lender short of its lot, with the money, near enough to hear of a hull for sale at `place`: the nearest, then
 * the shortest of hulls. Not `seller` (a lender letting one go doesn't buy her back). -1 if none.
 */
export function lotBuyer(w: World, place: number, cls: string, built: number, seller: number): number {
  const s = w.s;
  if (!(cls in ORGS.shipPrice) || cls === 'colony' || w.year - built > ORGS.lotOldest) return -1;
  const sys = s.places[place]!.system;
  const price = Math.floor(ORGS.shipPrice[cls]! / 2);
  const ls = s.orgs
    .filter((o) => o.kind === 'lender' && o.ended < 0 && o.id !== seller && o.wealth >= price + ORGS.lotPurse)
    .map((o) => ({ o, d: s.places[o.base]!.system === sys ? 0 : hops(w, s.places[o.base]!.system, sys), n: lotOf(w, o.id) }))
    .filter((x) => x.d >= 0 && x.d <= ORGS.lotReach && x.n < ORGS.lenderLot)
    .filter((x) => lotKeeps(s, w.year, x.o.id, cls, built));
  ls.sort((a, b) => a.d - b.d || a.n - b.n || a.o.id - b.o.id);
  return ls.length ? ls[0]!.o.id : -1;
}

/**
 * Sold: to a lender short of its lot if one is near (SPEC 8.11), else to a new owner-captain, often on credit,
 * often renamed. `seller`: the lender letting her go, if it is one.
 */
export function sellOn(w: World, id: number, cause: number, seller = -1): void {
  const s = w.s;
  const sh = s.ships[id]!;
  if (sh.captain >= 0) {
    leaveOffice(w, sh.captain, 'captain', ref.ship(id));
    sh.captain = -1;
  }
  const lot = lotBuyer(w, sh.at, sh.cls, sh.built, seller);
  if (lot >= 0) {
    const o = s.orgs[lot]!;
    const e = record(w, 'bought', { ship: ref.ship(id), org: ref.org(lot), place: ref.place(o.base) }, [cause], 0);
    o.wealth -= Math.floor(ORGS.shipPrice[sh.cls]! / 2);
    changeHands(w, id, ref.org(lot), e, o.base, false);
    return;
  }
  // A government's kind of hull that no lot will take off a lender's hands goes to the breakers (SPEC 8.9.1).
  if (seller >= 0 && isGov(sh.cls)) {
    sh.lostEntry = record(w, 'scrapped', { ship: ref.ship(id), place: ref.place(sh.at), age: w.year - sh.built }, [cause], 1);
    sh.lost = w.year;
    sh.at = -1;
    return;
  }
  const buyer = newPerson(w, { home: sh.at, trade: 'captain', lean: ['stubborn', 'shrewd', 'reckless', 'brave'] });
  const lender = lenderNear(w, sh.at);
  const e = record(w, lender >= 0 ? 'sold.loan' : 'sold', { ship: ref.ship(id), person: ref.person(buyer), org: lender >= 0 ? ref.org(lender) : '', place: ref.place(sh.at) }, [cause], 1, [buyer]);
  changeHands(w, id, ref.person(buyer), e, -1, chance(w.h, 2, 5));
  setCaptain(w, id, buyer);
  if (lender >= 0) sh.loan = { lender, owed: Math.floor((ORGS.shipPrice[sh.cls]! * 2) / 3), entry: e, missed: 0 };
}

/** The founding ship: built beyond the sector, years before the landing. */
export function foundingShip(w: World, at: number): ShipOfNote {
  const sh = newShip(w, { cls: 'colony', yard: -1, at, owner: '', built: w.year - nextRange(w.h, 6, 30) });
  return sh;
}

