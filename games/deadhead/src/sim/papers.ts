// Papers and hiding places (SPEC 13.7, 8.10): permits bought at a government's dock office for a licensed good;
// forged permits and a forged registry from the back room's fence, each of a quality 1-3; hidden compartments
// fitted at a yard; and cargo stowed into them and out again by someone at the hold's tie-downs, minutes a ton by
// the cargo gear (which wears by the tons it handles, SPEC 8.4).

import { offers } from './trust.ts';
import { COMPARTMENT, PAPERS, STOW } from '../content/law.ts';
import { CHASE } from '../content/trouble.ts';
import { BASE_PRICE } from '../content/economy.ts';
import { GOODS, type Good } from '../content/goods.ts';
import { CONDITION_POINT, HOUR, MINUTE } from '../content/tuning.ts';
import { authorityHere } from './law.ts';
import { lawAt } from './market.ts';
import { addLog } from './log.ts';
import { spend } from './money.ts';
import { startWait, waitRefused } from './port.ts';
import { part, wear } from './ship.ts';
import { perf } from './upkeep.ts';
import { yardHere } from './yard.ts';
import type { Plan } from './deck.ts';
import type { Acquaintance, GameState, Lot, Permit } from './state.ts';

/** A permit she holds for a good under a government now (a real one first), or null. */
export function permitFor(s: GameState, polity: number, good: Good): Permit | null {
  const ok = s.law.permits.filter((p) => p.polity === polity && p.good === good && p.until > s.time);
  return ok.find((p) => p.quality === 0) ?? ok[0] ?? null;
}

/** Why a permit for `good` can't be bought here (a text key), or null: at a government's dock office, for a good it licenses. */
export function permitRefused(s: GameState, good: Good): string | null {
  const g = authorityHere(s);
  if (!g || !GOODS.includes(good) || lawAt(s, s.ship.docked!, good) !== 'licensed') return 'why.noPermit';
  if (permitFor(s, g.polity, good)?.quality === 0) return 'why.havePermit';
  if (PAPERS.permit > s.money) return 'why.short';
  return null;
}

/** Buy a permit (SPEC 13.7): a licensed good, this government, for PAPERS.permitDays. */
export function buyPermit(s: GameState, good: Good): boolean {
  if (permitRefused(s, good)) return false;
  const g = authorityHere(s)!;
  spend(s, 'papers', PAPERS.permit);
  s.law.permits = s.law.permits.filter((p) => !(p.polity === g.polity && p.good === good));
  s.law.permits.push({ polity: g.polity, good, until: s.time + PAPERS.permitDays * 24 * HOUR, quality: 0 });
  addLog(s, 'log.permit', { good: `@good.${good}`, gov: `#g${g.polity}`, cost: PAPERS.permit });
  return true;
}

/** The contact here who forges (SPEC 7.2, 13.7; Q40, M5a: a fence or a fixer who trusts her enough), or null. */
export function forgerHere(s: GameState): Acquaintance | null {
  return s.contacts.find((c) => c.place === s.ship.docked && offers(s, c, 'forge')) ?? null;
}

/**
 * A contact's forgeries (SPEC 13.7, Q40): their quality by the port's corruption, 1-3, a step better from one
 * who trusts her closely, and the price. A permit for a licensed good here; a registry hides a lien and her sheets.
 */
export function forgeryOffer(s: GameState, what: 'permit' | 'registry'): { quality: number; price: number } | null {
  const g = authorityHere(s);
  const by = forgerHere(s);
  if (!g || !by) return null;
  const quality = Math.max(1, Math.min(3, 1 + Math.floor(g.corruption.value / 2) + (by.trust >= PAPERS.forgerBetter ? 1 : 0)));
  return { quality, price: quality * (what === 'permit' ? PAPERS.forgedPermit : PAPERS.forgedRegistry) };
}

export function forgeRefused(s: GameState, what: 'permit' | 'registry', good?: Good): string | null {
  const o = forgeryOffer(s, what);
  if (!o) return 'why.noForger';
  if (what === 'permit' && (!good || lawAt(s, s.ship.docked!, good) !== 'licensed')) return 'why.noPermit';
  if (what === 'registry' && s.law.registry >= o.quality) return 'why.havePermit';
  if (o.price > s.money) return 'why.short';
  return null;
}

export function forge(s: GameState, what: 'permit' | 'registry', good?: Good): boolean {
  if (forgeRefused(s, what, good)) return false;
  const o = forgeryOffer(s, what)!;
  const g = authorityHere(s)!;
  spend(s, 'papers', o.price);
  if (what === 'registry') s.law.registry = o.quality;
  else {
    s.law.permits = s.law.permits.filter((p) => !(p.polity === g.polity && p.good === good));
    s.law.permits.push({ polity: g.polity, good: good!, until: s.time + PAPERS.permitDays * 24 * HOUR, quality: o.quality });
  }
  addLog(s, what === 'registry' ? 'log.forgedRegistry' : 'log.forgedPermit', { good: good ? `@good.${good}` : '', quality: o.quality, cost: o.price });
  return true;
}

// ---- Compartments (SPEC 13.7, 8.10) ----

export function compartmentPrice(grade: number): number {
  return COMPARTMENT.price + COMPARTMENT.perGrade * grade;
}

export function compartmentRefused(s: GameState, grade: number): string | null {
  if (!yardHere(s)) return 'why.noYard';
  if (![1, 2, 3].includes(grade)) return 'why.badSum';
  if (s.ship.compartments.length >= COMPARTMENT.most) return 'why.noRoom';
  if (compartmentPrice(grade) > s.money) return 'why.short';
  return waitRefused(s, COMPARTMENT.hours);
}

/** A hidden compartment fitted at a yard: the yard's hours pass (she is held until they do). */
export function fitCompartment(s: GameState, grade: number): boolean {
  if (compartmentRefused(s, grade)) return false;
  spend(s, 'upkeep', compartmentPrice(grade));
  s.ship.compartments.push({ tons: COMPARTMENT.tons, grade });
  s.yardUntil = Math.max(s.yardUntil, s.time) + COMPARTMENT.hours * HOUR;
  addLog(s, 'log.compartment', { tons: COMPARTMENT.tons, grade, cost: compartmentPrice(grade) });
  startWait(s, COMPARTMENT.hours);
  s.saveMarks++;
  return true;
}

/** Tons in a compartment now. */
export function hiddenTons(s: GameState, i: number): number {
  return s.ship.cargo.filter((l) => l.hidden === i).reduce((n, l) => n + l.tons, 0);
}

/** Tons of a good that can be moved: from the open hold (into a compartment) or out of the compartments. */
function movable(s: GameState, good: Good, into: number): number {
  return s.ship.cargo.filter((l) => l.good === good && (into < 0 ? l.hidden !== undefined : l.hidden === undefined)).reduce((n, l) => n + l.tons, 0);
}

/** The hold's tie-downs (SPEC 8.2): where cargo is worked. */
/** The cargo hatch inside the hold, where cargo goes out under way (SPEC 10.7): the first with a use spot. */
export function cargoHatch(plan: Plan): string | null {
  return plan.fixtures.find((f) => f.kind === 'hatch' && !f.external && f.use.length > 0)?.id ?? null;
}

/** Why `tons` of a good can't go out of the hatch (a text key), or null: under way, from the open hold. */
export function dumpRefused(s: GameState, good: Good, tons: number): string | null {
  if (!s.flight || s.flight.stage !== 'way') return 'why.notUnderWay';
  if (!Number.isInteger(tons) || tons < 1) return 'why.badSum';
  const open = s.ship.cargo.filter((l) => l.good === good && l.hidden === undefined).reduce((n, l) => n + l.tons, 0);
  return tons > open ? 'why.badSum' : null;
}

/** The ds of work dumping takes: minutes a ton at the hatch, by the cargo gear (a quarter speed at worst). */
export function dumpWork(s: GameState, tons: number): number {
  return Math.ceil((tons * CHASE.dumpMinutes * MINUTE * 100) / Math.max(25, perf(s, 'cargoGear')));
}

/** The cargo goes out: the open hold's lots of the good, a shipper's last (its job then fails); what it was worth. */
export function finishDump(s: GameState, good: Good, tons: number): number {
  let left = tons;
  for (const l of [...s.ship.cargo].filter((x) => x.good === good && x.hidden === undefined).sort((a, b) => a.job - b.job)) {
    if (left <= 0) break;
    const take = Math.min(left, l.tons);
    l.tons -= take;
    left -= take;
  }
  s.ship.cargo = s.ship.cargo.filter((l) => l.tons > 0);
  handled(s, tons - left);
  addLog(s, 'log.dumped', { tons: tons - left, good: `@good.${good}` });
  return (tons - left) * BASE_PRICE[good];
}

export function tieDowns(plan: Plan): string | null {
  return plan.fixtures.find((f) => f.kind === 'tiedown' && !f.external)?.id ?? null;
}

export function stowRefused(s: GameState, plan: Plan, good: Good, tons: number, into: number): string | null {
  if (!tieDowns(plan)) return 'why.noPlace';
  if (!Number.isInteger(tons) || tons < 1 || !Number.isInteger(into) || into < -1 || into >= s.ship.compartments.length) return 'why.badSum';
  if (tons > movable(s, good, into)) return 'why.badSum';
  if (into >= 0 && hiddenTons(s, into) + tons > s.ship.compartments[into]!.tons) return 'why.noRoom';
  return null;
}

/** The ds of work a stow takes: minutes a ton, slower as the cargo gear weakens (a quarter speed at worst). */
export function stowWork(s: GameState, tons: number): number {
  return Math.ceil((tons * STOW.minutes * MINUTE * 100) / Math.max(25, perf(s, 'cargoGear')));
}

/** In port, the stow's time is charged (SPEC 4.3): the hours it takes pass. */
export function stowHours(s: GameState, tons: number): number {
  return Math.max(1, Math.ceil(stowWork(s, tons) / HOUR));
}

/** The work done: the tons moved, and the cargo gear worn by them (SPEC 8.4). */
export function finishStow(s: GameState, good: Good, tons: number, into: number): void {
  let left = tons;
  const moved: Lot[] = [];
  for (const l of s.ship.cargo) {
    if (left <= 0 || l.good !== good || (into < 0 ? l.hidden === undefined : l.hidden !== undefined)) continue;
    const take = Math.min(left, l.tons);
    l.tons -= take;
    left -= take;
    moved.push({ ...l, tons: take });
  }
  for (const m of moved) {
    const lot: Lot = { good: m.good, tons: m.tons, job: m.job, cost: m.cost, ...(into >= 0 ? { hidden: into } : {}), ...(m.dark ? { dark: true } : {}) };
    const same = s.ship.cargo.find((l) => l.good === lot.good && l.job === lot.job && l.hidden === lot.hidden && !!l.dark === !!lot.dark && l.tons > 0);
    if (same) {
      same.cost = Math.floor((same.cost * same.tons + lot.cost * lot.tons) / (same.tons + lot.tons));
      same.tons += lot.tons;
    } else s.ship.cargo.push(lot);
  }
  s.ship.cargo = s.ship.cargo.filter((l) => l.tons > 0);
  handled(s, tons);
  addLog(s, into >= 0 ? 'log.stowed' : 'log.unstowed', { tons, good: `@good.${good}` });
}

/** The cargo gear wears by the tons it handles (SPEC 8.4, M4): stowing, buying, selling, loading. */
export function handled(s: GameState, tons: number): void {
  if (tons > 0) wear(part(s, 'cargoGear'), Math.floor((tons * STOW.wear * CONDITION_POINT) / 100));
}

