// The law, as far as the M1b follow-up builds it (SPEC 13, 20: 2026-11-30 "after M1b"): a sheet per
// government with its charges and the standing they make; the back room, where banned goods go at a
// smuggler's price and licensed goods without the duty, any deal of which may be an informer's; a customs
// check on arrival that finds banned goods in the hold; and SPEC 13.6's penalties: a fine and seizure (held
// in port until it is paid), days in a cell with the calendar and payday running, and the long sentence that
// ends the run. Compartments, the declaration, bluffs, bribes, deck inspections, patrols, and the port and
// system tiers are M4.

import { goodsCrossLines } from './crew.ts';
import { shareOut } from './wages.ts';
import { BASE_PRICE, SPREAD_PERCENT, STOCK_PER_TON } from '../content/economy.ts';
import { GOODS, type Good } from '../content/goods.ts';
import { LAW, OFFENCES, type Offence } from '../content/law.ts';
import { DAY } from '../content/tuning.ts';
import { cargoTons, shipClass } from './course.ts';
import { addLog } from './log.ts';
import { clamp } from './math.ts';
import { GOOD_INDEX, lawAt, market, priceFactor } from './market.ts';
import { earn, spend } from './money.ts';
import { portOf } from './port.ts';
import { nextInt } from './rng.ts';
import type { Government } from './sector/types.ts';
import type { Charge, GameState, Market, Sheet } from './state.ts';
import { turnCalendar } from './step.ts';
import { ownTons } from './trade.ts';

// ---- Sheets and standing (SPEC 13.3) ----

export function sheetOf(s: GameState, polity: number): Sheet | null {
  return s.sheets.find((x) => x.polity === polity) ?? null;
}

const isOpen = (c: Charge) => c.cleared === '';

/** The sum of open charges on a government's sheet. */
export function standing(s: GameState, polity: number): number {
  return (sheetOf(s, polity)?.charges ?? []).filter(isOpen).reduce((n, c) => n + c.severity, 0);
}

/** The standing as a word (SPEC 13.3): clean, flagged, wanted, hunted. */
export function standingWord(sum: number): 'clean' | 'flagged' | 'wanted' | 'hunted' {
  return sum >= LAW.huntedAt ? 'hunted' : sum >= LAW.wantedAt ? 'wanted' : sum >= LAW.flaggedAt ? 'flagged' : 'clean';
}

/** SPEC 13.6: 200 x severity squared for each open charge. */
export function fineFor(s: GameState, polity: number): number {
  return (sheetOf(s, polity)?.charges ?? []).filter(isOpen).reduce((n, c) => n + LAW.finePerSeveritySquared * c.severity * c.severity, 0);
}

/** Lay a charge on a government's sheet (opening the sheet if it is the first). */
export function addCharge(s: GameState, polity: number, offence: Offence, place: number): Charge {
  let sheet = sheetOf(s, polity);
  if (!sheet) {
    sheet = { polity, charges: [] };
    s.sheets.push(sheet);
    s.sheets.sort((a, b) => a.polity - b.polity);
  }
  const c: Charge = { id: s.nextId++, offence, severity: OFFENCES[offence], t: s.time, place, cleared: '' };
  sheet.charges.push(c);
  return c;
}

/** Each day: a charge of severity 1-2 lapses after 180 days while the standing is below wanted (SPEC 13.3). */
export function lawDay(s: GameState): void {
  for (const sheet of s.sheets) {
    if (standing(s, sheet.polity) >= LAW.wantedAt) continue;
    for (const c of sheet.charges) {
      if (isOpen(c) && c.severity <= LAW.lapseMost && s.time - c.t >= LAW.lapseDays * DAY) {
        c.cleared = 'lapsed';
        addLog(s, 'log.lapsed', { charge: `@charge.${c.offence}`, gov: `#g${sheet.polity}` });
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

/** Corruption where she is: the government's, and the port's own far from the capital (SPEC 5.3, 5.4). */
function corruptionHere(s: GameState, g: Government): number {
  return g.corruption.value + (portOf(s, s.ship.docked!)?.farFromCapital ?? 0);
}

// ---- The back room (SPEC 6, 13; 18.6) ----

/** Is there a back room here: a port under a government that bans something? */
export function backRoomHere(s: GameState): boolean {
  const g = authorityHere(s);
  return !!g && !!market(s, s.ship.docked!) && GOODS.some((good) => lawAt(s, s.ship.docked!, good) === 'banned');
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
    const lot = s.ship.cargo.find((l) => l.job < 0 && l.good === good);
    if (lot) {
      lot.cost = Math.floor((lot.cost * lot.tons + sum) / (lot.tons + tons));
      lot.tons += tons;
    } else s.ship.cargo.push({ good, tons, job: -1, cost: Math.floor(sum / tons) });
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
    const c = addCharge(s, g.polity, offence, m.place);
    addLog(s, 'log.informer', { gov: `#g${g.polity}`, charge: `@charge.${offence}` });
    // Wanted now, in their own port: arrested on the spot (SPEC 13.3).
    if (standing(s, g.polity) >= LAW.wantedAt) arrest(s, g, [c.id]);
  }
  return true;
}

// ---- Customs on arrival, and arrest (SPEC 13.4 stand-in, 13.6) ----

/** The chance (percent) of a customs check on arrival here: strictness and her standing. Wanted: certain. */
export function customsChance(s: GameState, g: Government): number {
  const c = LAW.customs;
  const sum = standing(s, g.polity);
  if (sum >= LAW.wantedAt) return 100;
  return clamp(c.base + c.perStrict * g.strictness.value + c.perPoint * sum, c.least, c.most);
}

/** Banned goods in the hold under the law here, by good, in GOODS order (hers and shippers' alike). */
function bannedAboard(s: GameState): { good: Good; tons: number }[] {
  const place = s.ship.docked!;
  return GOODS.filter((g) => lawAt(s, place, g) === 'banned')
    .map((good) => ({ good, tons: s.ship.cargo.filter((l) => l.good === good).reduce((n, l) => n + l.tons, 0) }))
    .filter((x) => x.tons > 0);
}

/**
 * On arrival at a port under a government (sim/port.ts `arrive`): rolled on the `law` stream every time, so
 * the roll is no tell. A check finds banned goods in the hold: a charge for each, and an arrest. Wanted or
 * worse she is arrested on contact, hold or no hold. `sure` is for the tour's shortcut only (a check that comes).
 */
export function customs(s: GameState, sure = false): void {
  const g = authorityHere(s);
  if (!g) return;
  const roll = nextInt(s.rng.law, 100);
  if (!sure && roll >= customsChance(s, g)) return;
  const found = bannedAboard(s);
  const charges = found.map((f) => addCharge(s, g.polity, f.tons >= LAW.loadTons ? 'bannedLoad' : 'banned', s.ship.docked!).id);
  if (!found.length && standing(s, g.polity) < LAW.wantedAt) {
    addLog(s, 'log.customsClean', { gov: `#g${g.polity}` });
    return;
  }
  arrest(s, g, charges);
}

/**
 * The arrest (SPEC 13.6), decided from the sum of open charges on that government's sheet: up to 5, the fine
 * and seizure, and she is held in port until it is paid; 6-11, the same and 10 days in a cell a point (served
 * when the paper is read); 12 or more, a long sentence, and the run ends.
 */
export function arrest(s: GameState, g: Government, charges: number[]): void {
  const place = s.ship.docked!;
  const found = bannedAboard(s);
  // Seizure: every banned ton aboard, hers or a shipper's (a shipper's job then fails on delivery).
  const banned = found.map((f) => f.good);
  s.ship.cargo = s.ship.cargo.filter((l) => !banned.includes(l.good));
  const sum = standing(s, g.polity);
  addLog(s, 'log.arrested', { gov: `#g${g.polity}`, sum });
  if (sum >= LAW.sentenceFrom) {
    s.ending = { kind: 'sentenced', t: s.time, flyOn: false };
    s.law.notice = null;
    addLog(s, 'log.sentenced', { gov: `#g${g.polity}` });
    s.saveMarks++;
    return;
  }
  const days = sum >= LAW.cellFrom ? sum * LAW.cellDaysPerPoint : 0;
  s.law.held = g.polity;
  s.law.notice = { t: s.time, place, polity: g.polity, found, charges, sum, fine: fineFor(s, g.polity), days };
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
  return true;
}

/** Why the fines can't be paid here, or null. At an office of that government's, the fines of its sheet. */
export function finesRefused(s: GameState): string | null {
  const g = authorityHere(s);
  if (!g || standing(s, g.polity) === 0) return 'why.noFines';
  if (fineFor(s, g.polity) > s.money) return 'why.short';
  return null;
}

/** Pay the fines on this government's sheet: every open charge is cleared, and a hold on her lifted. */
export function payFines(s: GameState): boolean {
  if (finesRefused(s)) return false;
  const g = authorityHere(s)!;
  const fine = fineFor(s, g.polity);
  spend(s, 'fines', fine);
  for (const c of sheetOf(s, g.polity)!.charges) if (isOpen(c)) c.cleared = 'paid';
  if (s.law.held === g.polity) s.law.held = -1;
  addLog(s, 'log.finesPaid', { fine, gov: `#g${g.polity}` });
  s.saveMarks++;
  return true;
}
