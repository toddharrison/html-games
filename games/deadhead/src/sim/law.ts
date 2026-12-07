// The law (SPEC 13): the authorities (port, system, government) and their sheets; charges that travel up the
// tiers and between allies; standing; the back room, where banned goods go at a smuggler's price and licensed
// goods without the duty, any deal of which may be an informer's; the arrest and SPEC 13.6's penalties: a fine
// and seizure (held at the berth until it is paid), days in a cell with the calendar and payday running, and the
// long sentence that ends the run; and the impound for a lien (SPEC 7.3). The inspection at a berth is
// sim/inspection.ts; collectors are sim/collectors.ts.

import { goodsCrossLines } from './crew.ts';
import { shareOut } from './wages.ts';
import { BASE_PRICE, SPREAD_PERCENT, STOCK_PER_TON } from '../content/economy.ts';
import { GOODS, type Good } from '../content/goods.ts';
import { AUTHORITY, LAW, OFFENCES, type Offence } from '../content/law.ts';
import { moment } from './moments.ts';
import { DAY } from '../content/tuning.ts';
import { cargoTons, holdTakes, shipClass } from './course.ts';
import { addLog } from './log.ts';
import { clamp } from './math.ts';
import { GOOD_INDEX, lawAt, market, priceFactor } from './market.ts';
import { earn, spend } from './money.ts';
import { berthBusiness, portOf } from './port.ts';
import { collectorsAtBerth } from './collectors.ts';
import { nextInt } from './rng.ts';
import type { Government } from './sector/types.ts';
import type { Charge, GameState, Market, Notice, Sheet } from './state.ts';
import { turnCalendar } from './step.ts';
import { ownTons } from './trade.ts';

// ---- Authorities, sheets, and standing (SPEC 13.1-13.3) ----

/** An authority's key: `p<place>` a port's, `s<system>:<polity>` a system's under a government, `g<polity>` a government's. */
export const govKey = (polity: number) => `g${polity}`;

/** What a key names: its tier, and the place, system, and government (-1 where none). */
export function authOf(key: string): { tier: 'port' | 'system' | 'government'; id: number; polity: number } {
  const k = key[0];
  if (k === 'p') return { tier: 'port', id: Number(key.slice(1)), polity: -1 };
  if (k === 's') {
    const [sys, pol] = key.slice(1).split(':');
    return { tier: 'system', id: Number(sys), polity: Number(pol) };
  }
  return { tier: 'government', id: Number(key.slice(1)), polity: Number(key.slice(1)) };
}

/** An authority as a slot's reference (the port, the system, the government): how the text names it. */
export function authRef(key: string): string {
  const a = authOf(key);
  return a.tier === 'port' ? `#l${a.id}` : a.tier === 'system' ? `#y${a.id}` : `#g${a.id}`;
}

/**
 * The authorities over a port, lowest tier first (SPEC 13.1): its own (none at a haven), and under a government
 * its system's and the government's.
 */
export function authoritiesAt(s: GameState, place: number): string[] {
  const port = portOf(s, place);
  if (!port || port.authority === 'none') return [];
  const pl = s.sector.places[place]!;
  if (pl.owner < 0 || port.authority !== 'government') return [`p${place}`];
  return [`p${place}`, `s${pl.system}:${pl.owner}`, govKey(pl.owner)];
}

export function sheetOf(s: GameState, auth: string): Sheet | null {
  return s.sheets.find((x) => x.auth === auth) ?? null;
}

const isOpen = (c: Charge) => c.cleared === '';

/** The sum of open charges on an authority's sheet. */
export function standing(s: GameState, auth: string): number {
  return (sheetOf(s, auth)?.charges ?? []).filter(isOpen).reduce((n, c) => n + c.severity, 0);
}

/** Her standing at a port: the worst of the authorities over it, and whose it is (the lowest tier on a tie). */
export function standingAt(s: GameState, place: number): { sum: number; auth: string } {
  let best = { sum: 0, auth: '' };
  for (const a of authoritiesAt(s, place)) {
    const n = standing(s, a);
    if (n > best.sum || !best.auth) best = { sum: n, auth: a };
  }
  return best;
}

/** The standing as a word (SPEC 13.3): clean, flagged, wanted, hunted. */
export function standingWord(sum: number): 'clean' | 'flagged' | 'wanted' | 'hunted' {
  return sum >= LAW.huntedAt ? 'hunted' : sum >= LAW.wantedAt ? 'wanted' : sum >= LAW.flaggedAt ? 'flagged' : 'clean';
}

/** The standing's step for thoroughness (SPEC 13.4): clean 0, flagged 1, wanted 2, hunted 3. */
export function standingStep(sum: number): number {
  return ['clean', 'flagged', 'wanted', 'hunted'].indexOf(standingWord(sum));
}

/** Open charges on the sheets of a port's authorities, each charge once (copies share a root). */
function openHere(s: GameState, place: number): Charge[] {
  const out: Charge[] = [];
  for (const a of authoritiesAt(s, place)) for (const c of sheetOf(s, a)?.charges ?? []) if (isOpen(c) && !out.some((x) => x.root === c.root)) out.push(c);
  return out;
}

/** SPEC 13.6: 200 x severity squared for each open charge before the authorities over a port. */
export function fineAt(s: GameState, place: number): number {
  return openHere(s, place).reduce((n, c) => n + LAW.finePerSeveritySquared * c.severity * c.severity, 0);
}

function openSheet(s: GameState, auth: string): Sheet {
  let sheet = sheetOf(s, auth);
  if (!sheet) {
    sheet = { auth, charges: [] };
    s.sheets.push(sheet);
    s.sheets.sort((a, b) => (a.auth < b.auth ? -1 : a.auth > b.auth ? 1 : 0));
  }
  return sheet;
}

/** Lay a charge on an authority's sheet (opening the sheet if it is the first). Every charge is a notable moment (SPEC 14.4). */
export function addCharge(s: GameState, auth: string, offence: Offence, place: number): Charge {
  const id = s.nextId++;
  const c: Charge = { id, root: id, sent: false, offence, severity: OFFENCES[offence], t: s.time, place, cleared: '' };
  openSheet(s, auth).charges.push(c);
  moment(s, 'moment.charge', { charge: `@charge.${offence}`, auth: authRef(auth), place: `#l${place}` });
  return c;
}

/** A charge laid at a port, on the port's own sheet (SPEC 13.3: it travels from there). */
export function chargeHere(s: GameState, offence: Offence): Charge | null {
  const place = s.ship.docked;
  const auth = place === null ? undefined : authoritiesAt(s, place)[0];
  return auth ? addCharge(s, auth, offence, place!) : null;
}

/** A charge's copy on the next sheet up (SPEC 13.3). */
function sendOn(s: GameState, c: Charge, auth: string, last: boolean): void {
  c.sent = true;
  const sheet = openSheet(s, auth);
  if (sheet.charges.some((x) => x.root === c.root)) return;
  sheet.charges.push({ ...c, id: s.nextId++, sent: last, t: s.time });
  addLog(s, 'log.chargeTravels', { charge: `@charge.${c.offence}`, auth: authRef(auth) });
}

/**
 * Each day (SPEC 13.3): charges travel, after the government's reach in days a tier: a port's of severity 3+ to
 * its system, a system's of 4+ to the government, a government's of 4+ to its allies. Nothing travels from an
 * unaligned port. Then a charge of severity 1-2 lapses after 180 days while that sheet is below wanted.
 */
export function lawDay(s: GameState): void {
  for (const sheet of [...s.sheets]) {
    const a = authOf(sheet.auth);
    for (const c of [...sheet.charges]) {
      if (!isOpen(c) || c.sent) continue;
      const owner = a.tier === 'port' ? s.sector.places[c.place]!.owner : a.polity;
      const g = s.sector.governments.find((x) => x.polity === owner);
      if (!g || s.time - c.t < Math.max(AUTHORITY.leastDays, g.reach.days) * DAY) continue;
      if (a.tier === 'port' && c.severity >= AUTHORITY.toSystem && portOf(s, c.place)?.authority === 'government') sendOn(s, c, `s${s.sector.places[c.place]!.system}:${owner}`, false);
      else if (a.tier === 'system' && c.severity >= AUTHORITY.toGovernment) sendOn(s, c, govKey(owner), false);
      else if (a.tier === 'government' && c.severity >= AUTHORITY.toAllies) {
        c.sent = true;
        for (const r of g.relations) if (r.word === 'allied' && s.sector.governments.some((x) => x.polity === r.other)) sendOn(s, c, govKey(r.other), true);
      }
    }
  }
  for (const sheet of s.sheets) {
    if (standing(s, sheet.auth) >= LAW.wantedAt) continue;
    for (const c of sheet.charges) {
      if (isOpen(c) && c.severity <= LAW.lapseMost && s.time - c.t >= LAW.lapseDays * DAY) {
        c.cleared = 'lapsed';
        addLog(s, 'log.lapsed', { charge: `@charge.${c.offence}`, auth: authRef(sheet.auth) });
      }
    }
  }
}

/** The government whose law holds where she is docked, if its authority is there (SPEC 13.1), else null. */
export function authorityHere(s: GameState): Government | null {
  const place = s.ship.docked;
  if (place === null) return null;
  const owner = s.sector.places[place]!.owner;
  if (owner < 0 || portOf(s, place)?.authority !== 'government') return null;
  return s.sector.governments.find((g) => g.polity === owner) ?? null;
}

/** Corruption where she is (or at `place`): the government's, and the port's own far from the capital (SPEC 5.3, 5.4). */
export function corruptionHere(s: GameState, g: Government, place = s.ship.docked!): number {
  return g.corruption.value + (portOf(s, place)?.farFromCapital ?? 0);
}

/**
 * On notices (SPEC 13.3, 18.6): wanted or hunted by an authority with a port in this place's system, the worst
 * such standing; 0 if none. Her notice is on the dock office's board.
 */
export function noticeHere(s: GameState, place: number): number {
  const sys = s.sector.places[place]!.system;
  let worst = 0;
  for (const sheet of s.sheets) {
    const a = authOf(sheet.auth);
    const inSys = a.tier === 'port' ? s.sector.places[a.id]!.system === sys : a.tier === 'system' ? a.id === sys : s.sector.places.some((pl) => pl.system === sys && pl.owner === a.polity);
    const n = standing(s, sheet.auth);
    if (inSys && n >= LAW.wantedAt) worst = Math.max(worst, n);
  }
  return worst;
}

// ---- The back room (SPEC 6, 13; 18.6) ----

/**
 * SPEC 7.7: is gaming against the law at a place (where she is docked, by default): its port under the authority
 * of a government whose law on the card tables, as it stands, bans them (SPEC 5.3: a law with a history).
 */
export function gamingBanned(s: GameState, place: number | null = s.ship.docked): boolean {
  if (place === null) return false;
  const owner = s.sector.places[place]!.owner;
  if (owner < 0 || portOf(s, place)?.authority !== 'government') return false;
  return s.sector.polities[owner]!.laws.find((l) => l.subject === 'gaming')?.status === 'banned';
}

/** Is there a back room here: a port under a government that bans something, a good or the card table? */
export function backRoomHere(s: GameState): boolean {
  const g = authorityHere(s);
  return !!g && !!market(s, s.ship.docked!) && (gamingBanned(s) || GOODS.some((good) => lawAt(s, s.ship.docked!, good) === 'banned'));
}

export function backRoomFound(s: GameState): boolean {
  return s.ship.docked !== null && s.law.rooms.includes(s.ship.docked);
}

/** Why the back room can't be found here, or null. */
function findRefused(s: GameState): string | null {
  if (!backRoomHere(s)) return 'why.noBackRoom';
  if (backRoomFound(s)) return 'why.found';
  return null;
}

/** Follow the note in the market board's margin: the back room is found, and stays found. */
export function findBackRoom(s: GameState): boolean {
  if (findRefused(s)) return false;
  s.law.rooms.push(s.ship.docked!);
  s.law.rooms.sort((a, b) => a - b);
  addLog(s, 'log.backRoom', { place: `#l${s.ship.docked}` });
  return true;
}

/** A banned good's smuggler's price factor here, percent of its legal value: 200-400% by strictness. */
export function smugglerPercent(g: Government): number {
  return LAW.smugglerBase + LAW.smugglerPerStrict * clamp(g.strictness.value, 0, 5);
}

/**
 * The fence's price a ton for good `i`, the captain buying or selling, or 0 if the fence doesn't deal in it:
 * a banned good at the smuggler's price, a licensed one at the market's with no duty, a legal one not at all
 * (that's what the market board is for). The legal value moves with the stock, as the market's does.
 */
export function fencePrice(s: GameState, m: Market, i: number, side: 'buy' | 'sell'): number {
  const g = authorityHere(s);
  if (!g || !m.target[i]) return 0;
  const law = lawAt(s, m.place, GOODS[i]!);
  if (law === 'legal') return 0;
  if (side === 'buy' && m.stock[i]! < STOCK_PER_TON) return 0;
  const legal = Math.max(1, Math.floor((BASE_PRICE[GOODS[i]!] * priceFactor(m.stock[i]!, m.target[i]!)) / 100));
  const mid = law === 'banned' ? Math.floor((legal * smugglerPercent(g)) / 100) : legal;
  return side === 'buy' ? Math.ceil((mid * (100 + SPREAD_PERCENT)) / 100) : Math.max(1, Math.floor((mid * (100 - SPREAD_PERCENT)) / 100));
}

/** The whole deal, ton by ton as the stock moves (SPEC 6.3), or 0 if the fence won't take or give that many. */
function fenceDeal(s: GameState, m: Market, i: number, side: 'buy' | 'sell', tons: number): number {
  const was = m.stock[i]!;
  let sum = 0;
  for (let t = 0; t < tons; t++) {
    const p = fencePrice(s, m, i, side);
    if (!p) {
      sum = 0;
      break;
    }
    sum += p;
    m.stock[i]! += side === 'buy' ? -STOCK_PER_TON : STOCK_PER_TON;
  }
  m.stock[i] = was;
  return sum;
}

/** The chance (percent) a deal here is an informer's: strictness less corruption. */
export function informerChance(s: GameState, g: Government): number {
  const i = LAW.informer;
  return clamp(i.base + i.perPoint * (g.strictness.value - corruptionHere(s, g)), i.least, i.most);
}

/** Why a back-room deal can't be done, as a text key, or null. */
export function fenceRefused(s: GameState, side: 'buy' | 'sell', good: Good, tons: number): string | null {
  if (!backRoomFound(s) || !backRoomHere(s)) return 'why.noBackRoom';
  if (!Number.isInteger(tons) || tons < 1) return 'why.badSum';
  const m = market(s, s.ship.docked!)!;
  const i = GOOD_INDEX[good];
  if (side === 'sell' && tons > ownTons(s, good)) return 'why.badSum';
  if (side === 'buy' && !holdTakes(s, good)) return 'why.tanksOnly';
  if (side === 'buy' && cargoTons(s) + tons > shipClass(s).hold) return 'why.holdFull';
  const sum = fenceDeal(s, m, i, side, tons);
  if (!sum) return side === 'buy' ? 'why.notSold' : 'why.noBuyer';
  if (side === 'buy' && sum > s.money) return 'why.short';
  return null;
}

/** A deal in the back room. Any one of them may be an informer's: then a charge goes on the sheet. */
export function fence(s: GameState, side: 'buy' | 'sell', good: Good, tons: number): boolean {
  if (fenceRefused(s, side, good, tons)) return false;
  const g = authorityHere(s)!;
  const m = market(s, s.ship.docked!)!;
  const i = GOOD_INDEX[good];
  const sum = fenceDeal(s, m, i, side, tons);
  goodsCrossLines(s, good);
  if (side === 'buy') {
    m.stock[i]! -= tons * STOCK_PER_TON;
    spend(s, 'goods', sum);
    // Bought here, a licensed good has paid no duty: it wants a permit wherever it is looked at (SPEC 13.7).
    const lot = s.ship.cargo.find((l) => l.job < 0 && l.good === good && l.hidden === undefined);
    if (lot) {
      lot.dark = true;
      lot.cost = Math.floor((lot.cost * lot.tons + sum) / (lot.tons + tons));
      lot.tons += tons;
    } else s.ship.cargo.push({ good, tons, job: -1, cost: Math.floor(sum / tons), dark: true });
  } else {
    m.stock[i]! += tons * STOCK_PER_TON;
    earn(s, 'trade', sum);
    const cost = (s.ship.cargo.find((l) => l.job < 0 && l.good === good)?.cost ?? 0) * tons;
    shareOut(s, sum - cost);
    let left = tons;
    for (const l of s.ship.cargo) {
      if (left <= 0 || l.job >= 0 || l.good !== good) continue;
      const take = Math.min(left, l.tons);
      l.tons -= take;
      left -= take;
    }
    s.ship.cargo = s.ship.cargo.filter((l) => l.tons > 0);
  }
  addLog(s, side === 'buy' ? 'log.fenceBought' : 'log.fenceSold', { tons, good: `@good.${good}`, sum });
  // The informer: the deal goes through, and the harbour office has her name.
  if (nextInt(s.rng.law, 100) < informerChance(s, g)) {
    const banned = lawAt(s, m.place, good) === 'banned';
    const offence: Offence = !banned ? 'duty' : tons >= LAW.loadTons ? 'bannedLoad' : 'banned';
    const c = chargeHere(s, offence)!;
    // The harbour office is tipped off: her next inspection under this government is a harder one (SPEC 13.4).
    if (!s.law.tips.includes(g.polity)) s.law.tips = [...s.law.tips, g.polity].sort((x, y) => x - y);
    addLog(s, 'log.informer', { gov: `#g${g.polity}`, charge: `@charge.${offence}` });
    // Wanted now, in their own port: arrested on the spot (SPEC 13.3).
    if (standingAt(s, m.place).sum >= LAW.wantedAt) arrest(s, [c.id]);
  }
  return true;
}

// ---- Arrest, fines, and the impound (SPEC 13.6, 7.3) ----

/** Banned goods aboard under the law here, by good, in GOODS order (hers and shippers' alike); `open` only those in the open hold. */
export function bannedAboard(s: GameState, open: boolean): { good: Good; tons: number }[] {
  const place = s.ship.docked!;
  return GOODS.filter((g) => lawAt(s, place, g) === 'banned')
    .map((good) => ({ good, tons: s.ship.cargo.filter((l) => l.good === good && (!open || l.hidden === undefined)).reduce((n, l) => n + l.tons, 0) }))
    .filter((x) => x.tons > 0);
}

/**
 * The arrest (SPEC 13.6), decided from the worst sheet over the port (the arresting authority's): up to 5, the
 * fine and seizure of what was found, and she is held at the berth until it is paid; 6-11, the same and 10 days
 * in a cell a point (served when the paper is read); 12 or more, a long sentence, and the run ends. `found` is
 * what the search turned up (seized); by default every banned ton in the open hold.
 */
export function arrest(s: GameState, charges: number[], found = bannedAboard(s, true), extra: Partial<Notice> = {}, seize = true): void {
  const place = s.ship.docked!;
  const { sum, auth } = standingAt(s, place);
  const polity = s.sector.places[place]!.owner;
  // Seizure: what was found, hers or a shipper's (a shipper's job then fails on delivery).
  for (const f of seize ? found : []) {
    let left = f.tons;
    for (const l of s.ship.cargo) {
      if (left <= 0 || l.good !== f.good) continue;
      const take = Math.min(left, l.tons);
      l.tons -= take;
      left -= take;
    }
  }
  s.ship.cargo = s.ship.cargo.filter((l) => l.tons > 0);
  s.tally.arrests++;
  addLog(s, 'log.arrested', { auth: authRef(auth), sum });
  moment(s, 'moment.arrested', { auth: authRef(auth), place: `#l${place}` });
  if (sum >= LAW.sentenceFrom) {
    s.ending = { kind: 'sentenced', t: s.time, flyOn: false, by: authRef(auth) };
    s.law.notice = null;
    addLog(s, 'log.sentenced', { auth: authRef(auth) });
    s.saveMarks++;
    return;
  }
  const days = sum >= LAW.cellFrom ? sum * LAW.cellDaysPerPoint : 0;
  s.law.held = place;
  s.law.notice = { kind: 'arrest', t: s.time, place, auth, polity, creditor: '', due: 0, lied: false, opened: 0, taken: [], found, charges, sum, fine: fineAt(s, place), days, ...extra };
  stopForPaper(s);
}

/** A paper that must be read stops the clock (SPEC 4.3): action pace, paused, the plan broken. */
export function stopForPaper(s: GameState): void {
  s.wait = null;
  s.clock.pace = 'action';
  s.clock.paused = true;
  if (s.plan) s.plan.broken = true;
  s.saveMarks++;
}

/**
 * The paper is read (the `noted` command). If it gave her days in a cell, they pass now, all at once: the
 * markets, the board, payday and the lender, the month's history, as the calendar would turn them (SPEC 13.6:
 * "time passes"). The dock fee runs all the while (the ship impounded at the daily fee).
 */
export function noted(s: GameState): boolean {
  const n = s.law.notice;
  if (!n) return false;
  s.law.notice = null;
  s.clock.paused = false;
  if (n.days > 0) {
    const end = s.time + n.days * DAY;
    while (s.time < end && !(s.ending && !s.ending.flyOn)) {
      const was = s.time;
      s.time = Math.min(end, s.time + DAY);
      turnCalendar(s, was);
    }
    addLog(s, 'log.released', { days: n.days });
    s.saveMarks++;
  }
  // Delivery (and the rest of the berth's business) waited for the inspection (sim/inspection.ts).
  if (n.kind === 'arrest') berthBusiness(s);
  else collectorsAtBerth(s);
  return true;
}

/** Why the fines can't be paid here, or null: at the port's office, every open charge before its authorities. */
export function finesRefused(s: GameState): string | null {
  const place = s.ship.docked;
  if (place === null || openHere(s, place).length === 0) return 'why.noFines';
  if (fineAt(s, place) > s.money) return 'why.short';
  return null;
}

/** Pay the fines here: every open charge before the port's authorities is cleared, every copy of it too, and a hold lifted. */
export function payFines(s: GameState): boolean {
  if (finesRefused(s)) return false;
  const place = s.ship.docked!;
  const fine = fineAt(s, place);
  const roots = openHere(s, place).map((c) => c.root);
  spend(s, 'fines', fine);
  for (const sh of s.sheets) for (const c of sh.charges) if (isOpen(c) && roots.includes(c.root)) c.cleared = 'paid';
  if (s.law.held === place) s.law.held = -1;
  addLog(s, 'log.finesPaid', { fine, auth: authRef(authoritiesAt(s, place).at(-1)!) });
  s.saveMarks++;
  return true;
}

/**
 * A lien on her (SPEC 7.3): the mortgage's at two missed, or a second claim's on a loan in default. At a berth
 * under the creditor's government she is impounded until what is due is paid. Returns the creditor's reference
 * and the sum, or null. A forged registry hides the lien until it is seen through (SPEC 13.7).
 */
function lienHere(s: GameState, place: number): { creditor: string; due: number } | null {
  if (s.law.registry > 0) return null;
  const owner = s.sector.places[place]!.owner;
  if (owner < 0 || portOf(s, place)?.authority !== 'government') return null;
  const lender = s.sector.orgs[s.debt.lender];
  if (s.debt.lien && s.debt.due > 0 && lender && orgPolity(s, s.debt.lender) === owner) return { creditor: `#o${s.debt.lender}`, due: s.debt.due };
  for (const l of s.credit.loans) {
    if (l.closed || !l.collect || l.pledge !== 'ship' || l.due <= 0) continue;
    if (s.sector.places[l.base]?.owner === owner) return { creditor: l.creditor, due: l.due };
  }
  return null;
}

/** The government a concern answers to: the owner of its base. */
function orgPolity(s: GameState, org: number): number {
  const o = s.sector.orgs[org]!;
  return s.sector.places[o.base]?.owner ?? -1;
}

/** At a berth (port.ts `arrive`): a lien impounds her, with its notice. */
export function impound(s: GameState): void {
  const place = s.ship.docked!;
  const lien = lienHere(s, place);
  if (!lien) return;
  s.law.impounded = place;
  s.tally.impounds++;
  addLog(s, 'log.impounded', { creditor: lien.creditor, due: lien.due });
  moment(s, 'moment.impounded', { creditor: lien.creditor, place: `#l${place}` });
  if (!s.law.notice) s.law.notice = { kind: 'impound', t: s.time, place, auth: authoritiesAt(s, place).at(-1)!, polity: s.sector.places[place]!.owner, creditor: lien.creditor, due: lien.due, lied: false, opened: 0, taken: [], found: [], charges: [], sum: 0, fine: 0, days: 0 };
  stopForPaper(s);
}

/** The impound is lifted once nothing is due on the lien (paid at a desk or by wire). Called after each payment. */
export function liftImpound(s: GameState): void {
  if (s.law.impounded < 0 || lienHere(s, s.law.impounded)) return;
  s.law.impounded = -1;
  addLog(s, 'log.impoundLifted');
}
