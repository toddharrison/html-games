// New debt (SPEC 7.3, 20 "new debt"): loans besides the mortgage, each from a creditor of the sector. When she
// can't pay for something she needs, `shortOfCash` (money.ts) brings the application for an advance: on the
// counter in port, by comms adrift (none with dead comms); it can also be asked for at any lender's desk. Its
// offers come from the creditors in reach who would lend to her, each on its own terms (content/credit.ts):
// the reputable cheaply to the reputable, the rest to anyone, dearly. Signed, the money is in hand and what she
// was short of is bought. Bills fall due on the 1st beside the mortgage's, paid by hand at a desk or by wire;
// falling behind brings letters, fees, a worse rate, a job demanded, and a bad name; only the mortgage's lender
// repossesses. Creditors' jobs go through the job system (jobs.ts), their pay against the loan.

import { CHARACTER, CREDIT, CREDITORS, CREDITOR_ORDER, type CreditorKind } from '../content/credit.ts';
import { GOODS, type Good } from '../content/goods.ts';
import { LAW } from '../content/law.ts';
import { FREIGHT_PER_TON_DAY, JOBS } from '../content/terms.ts';
import { DAY, DAYS_PER_MONTH } from '../content/tuning.ts';
import { STOCK_PER_TON } from '../content/economy.ts';
import { buyPassingFuel, canCall } from './adrift.ts';
import { cargoTons, holdTakes, routeBetween, shipClass } from './course.ts';
import { payingHere, postLetter, wireFee } from './debt.ts';
import { berthsFree, daysOf, deadlineFor } from './jobs.ts';
import { govKey, liftImpound, standing } from './law.ts';
import { addLog } from './log.ts';
import { clamp } from './math.ts';
import { GOOD_INDEX, lawAt, market, sellPrice } from './market.ts';
import { borrowed, earn, spend, type ShortReason } from './money.ts';
import { buySupply, portOf } from './port.ts';
import { pick } from './rng.ts';
import { alive } from './sector/world.ts';
import type { GameState, Job, Loan, LoanForm, LoanOffer, LoanThen } from './state.ts';
import { yardWork } from './yard.ts';
import { contactOf, moveTrust, offers, unavailable } from './trust.ts';
import { TRUST } from '../content/living.ts';

/** A creditor in reach: who (a reference), what kind, where they work from, and the traits of whoever decides. */
interface Creditor {
  ref: string;
  kind: CreditorKind;
  base: number;
  traits: readonly string[];
  /** Systems away: 0 in hers. */
  away: number;
}

const monthOf = (t: number) => Math.floor(t / (DAY * DAYS_PER_MONTH));
const up = (n: number, to: number) => Math.ceil(n / to) * to;

/** Where she asks from: where she lies, or adrift, the port the tow would take her to. */
function askingFrom(s: GameState): number {
  return s.ship.docked ?? s.adrift?.to ?? s.flight?.to ?? -1;
}

/** Systems `hops` lanes or fewer from `sys` (0: only it), in order. */
function systemsNear(s: GameState, sys: number, hops: number): number[] {
  const out = [sys];
  if (hops > 0) for (const l of s.sector.lanes) if (l.a === sys || l.b === sys) out.push(l.a === sys ? l.b : l.a);
  return out.filter((x, i) => out.indexOf(x) === i).sort((a, b) => a - b);
}

/**
 * The creditors in reach of a place (SPEC 7.3): the sector's living concerns of each kind (lenders, companies,
 * ruling houses, congregations, pirate bands) based in its system or, for those that reach further, the next;
 * a private lender (a merchant or banker of note at home in the system, nobody's head). The mortgage's lender
 * isn't among them: what it lends is the mortgage.
 */
function creditorsNear(s: GameState, place: number): Creditor[] {
  const sec = s.sector;
  const at = sec.places[place];
  if (!at) return [];
  const out: Creditor[] = [];
  for (const o of sec.orgs) {
    if (o.ended >= 0 || o.id === s.debt.lender || o.base < 0 || !sec.places[o.base]) continue;
    const kind = o.kind === 'lender' || o.kind === 'company' || o.kind === 'house' || o.kind === 'congregation' || o.kind === 'band' ? o.kind : null;
    const sys = sec.places[o.base]!.system;
    if (!kind || !systemsNear(s, at.system, CREDITORS[kind].reach).includes(sys)) continue;
    const head = o.head >= 0 ? sec.people[o.head] : undefined;
    out.push({ ref: `#o${o.id}`, kind, base: o.base, traits: head && alive(head) ? head.traits : [], away: sys === at.system ? 0 : 1 });
  }
  // A contact who trusts her enough to lend (SPEC 7.2), at home in her system.
  for (const c of s.contacts) {
    if (c.burned || unavailable(s, c.note) || !offers(s, c, 'credit') || sec.places[c.place]?.system !== at.system) continue;
    out.push({ ref: `#p${c.note}`, kind: 'contact', base: c.place, traits: sec.people[c.note]!.traits, away: 0 });
  }
  const heads = sec.orgs.filter((o) => o.ended < 0).map((o) => o.head);
  const shark = sec.people.find((p) => alive(p) && (CREDIT.sharkTrades as readonly string[]).includes(p.trade) && p.org < 0 && !heads.includes(p.id) && sec.places[p.home]?.system === at.system && !out.some((c) => c.ref === `#p${p.id}`) && !unavailable(s, p.id));
  if (shark) out.push({ ref: `#p${shark.id}`, kind: 'shark', base: shark.home, traits: shark.traits, away: 0 });
  // The reputable first; of a kind, the nearest (the sort is stable: then in ID order).
  return out.sort((a, b) => CREDITOR_ORDER.indexOf(a.kind) - CREDITOR_ORDER.indexOf(b.kind) || a.away - b.away);
}

/** Open new debt, all told. */
export function owedOnLoans(s: GameState): number {
  return s.credit.loans.filter((l) => !l.closed).reduce((n, l) => n + l.owed, 0);
}

/** The first of the head's traits that colours terms (content/credit.ts CHARACTER), or ''. */
function characterOf(c: Creditor): string {
  return c.traits.find((t) => CHARACTER[t]) ?? '';
}

/** A creditor's terms for `sum` (SPEC 7.3, tuning): its kind's, coloured by its head, the form's rates, her name. */
function termsOf(s: GameState, c: Creditor, sum: number): LoanOffer {
  const k = CREDITORS[c.kind];
  const character = characterOf(c);
  const ch = CHARACTER[character] ?? {};
  const rates = CREDIT.rates[s.setup.terms.rates];
  const rateBp = Math.floor((((k.rateBp * (100 + (ch.rate ?? 0))) / 100) * rates) / 100) + Math.max(0, -s.credit.name) * CREDIT.namePerPointBp;
  const months = k.months;
  return {
    creditor: c.ref, kind: c.kind, base: c.base, sum, rateBp, months,
    installment: up((sum * (10000 + rateBp * months)) / (10000 * months), 10),
    pledge: k.pledge, favour: k.favour, worseBp: Math.floor((k.worseBp * (100 + (ch.worse ?? 0))) / 100), character,
  };
}

/** The most a creditor lends her at once (SPEC 7.3, tuning). */
function mostOf(c: Creditor): number {
  return Math.floor((CREDITORS[c.kind].most * (100 + (CHARACTER[characterOf(c)]?.most ?? 0))) / 100 / CREDIT.roundTo) * CREDIT.roundTo;
}

/** Why a creditor won't lend her `sum` (a text key), or null. */
function wontLend(s: GameState, c: Creditor, sum: number, place: number): string | null {
  const k = CREDITORS[c.kind];
  if (s.credit.burned.includes(c.ref)) return 'credit.why.burned';
  if (s.credit.loans.some((l) => !l.closed && l.creditor === c.ref)) return 'credit.why.open';
  if (s.credit.name < k.minName) return 'credit.why.name';
  if (k.minds === 'missed' && (s.debt.missed > 0 || s.credit.loans.some((l) => !l.closed && l.missed > 0))) return 'credit.why.missed';
  if (k.minds !== 'nothing' && s.debt.lien) return 'credit.why.lien';
  const owner = s.sector.places[place]?.owner ?? -1;
  if (k.minds !== 'nothing' && owner >= 0 && standing(s, govKey(owner)) >= LAW.wantedAt) return 'credit.why.wanted';
  if (owedOnLoans(s) + sum > CREDIT.mostOwed) return 'credit.why.mostOwed';
  if (mostOf(c) < sum) return 'credit.why.most';
  return null;
}

/**
 * The form for `sum` from where she asks: an offer from the nearest of each kind that will lend (at most
 * CREDIT.offers, the reputable first), and the first refusal of each kind that won't.
 */
function formFor(s: GameState, reason: LoanForm['reason'], short: number, sum: number, by: LoanForm['by'], then: LoanThen): LoanForm | null {
  const place = askingFrom(s);
  const near = place >= 0 ? creditorsNear(s, place) : [];
  if (!near.length) return null;
  const offers: LoanOffer[] = [];
  const refused: { creditor: string; why: string; kind: CreditorKind }[] = [];
  const done: CreditorKind[] = [];
  for (const c of near) {
    if (done.includes(c.kind)) continue;
    const why = wontLend(s, c, sum, place);
    if (!why && offers.length < CREDIT.offers) {
      offers.push(termsOf(s, c, sum));
      done.push(c.kind);
    } else if (why && !refused.some((r) => r.kind === c.kind)) refused.push({ creditor: c.ref, why, kind: c.kind });
  }
  // A kind that lent is no refusal.
  return { reason, short, sum, t: s.time, by, offers, refused: refused.filter((r) => !done.includes(r.kind)).slice(0, 3).map((r) => ({ creditor: r.creditor, why: r.why })), then };
}

/**
 * The seam (SPEC 20, "new debt"): she is `amount` short for `reason`. The application comes (on the counter in
 * port, by comms adrift; with dead comms, or the form's Terms saying no further credit, nothing comes) and the
 * caller's fallback stands for now: the money is in hand only once she signs (`borrow`), and then `then` is done.
 * True only if nothing was short.
 */
export function applyFor(s: GameState, reason: ShortReason, amount: number, then: LoanThen): boolean {
  if (amount <= 0) return true;
  if (!s.setup.terms.credit || s.credit.form || (s.ending && !s.ending.flyOn)) return false;
  const by = s.ship.docked !== null ? 'counter' : 'comms';
  if (by === 'comms' && !canCall(s)) return false;
  const form = formFor(s, reason, amount, Math.max(CREDIT.least, up(amount, CREDIT.roundTo)), by, then);
  if (!form) return false;
  s.credit.form = form;
  s.clock.paused = true;
  addLog(s, by === 'comms' ? 'log.credit.formComms' : 'log.credit.form', { what: `@short.${reason}`, short: amount });
  return false;
}

/** Why an advance can't be asked for here (a text key), or null: at a lender's desk, in port, nothing else out. */
export function askRefused(s: GameState, sum: number): string | null {
  if (!s.setup.terms.credit) return 'credit.why.off';
  if (payingHere(s) !== 'desk') return 'credit.why.noDesk';
  if (s.credit.form) return 'credit.why.formOut';
  if (!(CREDIT.asks as readonly number[]).includes(sum)) return 'why.badSum';
  return null;
}

/** At a lender's desk (SPEC 7.3): the application for an advance of `sum`, for nothing in particular. */
export function askAtDesk(s: GameState, sum: number): boolean {
  if (askRefused(s, sum)) return false;
  const form = formFor(s, 'desk', 0, sum, 'desk', { k: 'none' });
  if (!form) return false;
  s.credit.form = form;
  addLog(s, 'log.credit.desk', { sum });
  return true;
}

/**
 * At a contact's table (SPEC 7.2, M5a): the application for an advance of `sum` with only their offer on it; or
 * the refusal why not (a text key).
 */
export function contactLoanRefused(s: GameState, note: number, sum: number): string | null {
  if (!s.setup.terms.credit) return 'credit.why.off';
  if (s.credit.form) return 'credit.why.formOut';
  if (!(CREDIT.asks as readonly number[]).includes(sum)) return 'why.badSum';
  const c = contactOf(s, note);
  if (!c || s.ship.docked !== c.place || !offers(s, c, 'credit')) return 'contact.why.trust';
  const me = creditorsNear(s, c.place).find((x) => x.ref === `#p${note}`);
  return me ? wontLend(s, me, sum, c.place) : 'contact.why.trust';
}

export function contactLoan(s: GameState, note: number, sum: number): boolean {
  if (contactLoanRefused(s, note, sum)) return false;
  const me = creditorsNear(s, s.ship.docked!).find((x) => x.ref === `#p${note}`)!;
  s.credit.form = { reason: 'desk', short: 0, sum, t: s.time, by: 'desk', offers: [termsOf(s, me, sum)], refused: [], then: { k: 'none' } };
  addLog(s, 'log.credit.desk', { sum });
  return true;
}

/** The game month of a loan's first bill: the next 1st, unless it is too close (then the one after). */
function firstBill(s: GameState): number {
  const m = monthOf(s.time) + 1;
  return m * DAY * DAYS_PER_MONTH - s.time < CREDIT.graceDays * DAY ? m + 1 : m;
}

/** Sign an offer (SPEC 7.3): the loan opens, the money is in hand, and what she was short of is bought. */
export function borrow(s: GameState, i: number): boolean {
  const f = s.credit.form;
  const o = f?.offers[i];
  if (!f || !o || !Number.isInteger(i)) return false;
  const loan: Loan = {
    ...o, id: s.nextId++, t: s.time, owed: o.sum, due: 0, first: firstBill(s), billed: -1, bills: 0, missed: 0, paid: 0,
    favourDue: o.favour !== 'none', demandDue: false, refusedJobs: 0, closed: '', collect: false,
  };
  s.credit.loans.push(loan);
  s.credit.form = null;
  s.clock.paused = false;
  borrowed(s, o.sum);
  addLog(s, 'log.credit.signed', { creditor: o.creditor, sum: o.sum });
  postLetter(s, 'letter.credit.terms', loanSlots(loan));
  carryOut(s, f.then, true);
  s.saveMarks++;
  return true;
}

/** Put the form away unsigned: what she was short of stays unbought (the passing ship's fuel: what cash runs to). */
export function declineLoan(s: GameState): boolean {
  const f = s.credit.form;
  if (!f) return false;
  s.credit.form = null;
  s.clock.paused = false;
  addLog(s, 'log.credit.declined');
  carryOut(s, f.then, false);
  return true;
}

/** What the money was for. Signed, it is bought; put away, only the passing ship's fuel, as far as the cash goes. */
function carryOut(s: GameState, then: LoanThen, signed: boolean): void {
  if (then.k === 'passingFuel') buyPassingFuel(s, signed);
  else if (!signed) return;
  else if (then.k === 'supply') buySupply(s, then.what, then.units);
  else if (then.k === 'yard') yardWork(s, then.job, then.component);
}

/** A letter's slots for a loan: the creditor, and the sums. */
function loanSlots(l: Loan): Record<string, string | number> {
  return { creditor: l.creditor, sum: l.sum, owed: l.owed, due: l.due, missed: l.missed, rate: String(l.rateBp / 100), months: l.months, installment: l.installment, pledge: `@pledge.${l.pledge}`, favour: `@favour.${l.favour}` };
}

/** Her name with lenders moves (SPEC 7.5), -100 to 100. */
export function creditName(s: GameState, n: number): void {
  s.credit.name = clamp(s.credit.name + n, -100, 100);
}

/** A missed payment (SPEC 7.3): a late fee, a worse rate, her name; a job demanded from the second; default at the third. */
function missedPayment(s: GameState, l: Loan): void {
  l.missed++;
  const fee = Math.max(CREDIT.lateLeast, Math.floor((l.due * CREDIT.latePercent) / 100));
  l.owed += fee;
  l.due += fee;
  l.rateBp += l.worseBp;
  creditName(s, CREDIT.name.missed);
  if (l.missed >= CREDIT.demandAt) l.demandDue = true;
  // A contact's own money (SPEC 7.2): a missed payment costs her their trust; in default, they are burned.
  const who = l.kind === 'contact' ? contactOf(s, Number(l.creditor.slice(2))) : null;
  if (who) moveTrust(s, who, l.missed >= CREDIT.defaultAt ? -100 : TRUST.loanMissed);
  if (l.missed >= CREDIT.defaultAt && !l.collect) {
    // In default: collectors wait at the berth in the creditor's home system (sim/collectors.ts), and a second
    // claim impounds her under its government (sim/law.ts `impound`).
    l.collect = true;
    s.credit.burned.push(l.creditor);
    creditName(s, CREDIT.name.defaulted);
  }
  addLog(s, 'log.credit.missed', { creditor: l.creditor, missed: l.missed });
}

/** The 1st (SPEC 7.3, 4.3): each open loan's bill, beside the mortgage's; what is still due from last month is missed. */
export function creditPayday(s: GameState): void {
  const m = monthOf(s.time);
  for (const l of s.credit.loans) {
    if (l.closed || m < l.first || m <= l.billed) continue;
    l.billed = m;
    if (l.due > 0) missedPayment(s, l);
    l.owed += Math.floor((l.owed * l.rateBp) / 10000);
    l.bills++;
    l.due = Math.min(l.owed, l.due + (l.bills >= l.months ? l.owed : l.installment));
    if (l.favour !== 'none') l.favourDue = true;
    const key = l.missed === 0 ? 'letter.credit.bill' : l.missed < CREDIT.demandAt ? 'letter.credit.late' : l.missed < CREDIT.defaultAt ? 'letter.credit.demand' : 'letter.credit.default';
    postLetter(s, key, loanSlots(l), l.base);
    addLog(s, 'log.credit.bill', { creditor: l.creditor, due: l.due });
  }
}

/** Why a payment on a loan can't be made (a text key), or null: at a desk or by wire, as the mortgage (SPEC 7.3). */
export function loanPayRefused(s: GameState, id: number, amount: number): string | null {
  const l = s.credit.loans.find((x) => x.id === id && !x.closed);
  const how = payingHere(s);
  if (!how) return 'why.noLender';
  if (!l || !Number.isInteger(amount) || amount <= 0 || amount > l.owed) return 'why.badSum';
  if (amount + (how === 'wire' ? wireFee(amount) : 0) > s.money) return 'why.short';
  return null;
}

/** Credit `amount` against a loan (a payment, a share of a job, cargo taken, a job's pay, the collectors' take); closed when nothing is owed. */
export function credit(s: GameState, l: Loan, amount: number): void {
  l.owed -= amount;
  l.paid += amount;
  l.due = Math.max(0, l.due - amount);
  if (l.due === 0 && l.missed > 0) l.missed = 0;
  if (l.owed <= 0) {
    l.owed = 0;
    l.due = 0;
    l.closed = 'paid';
    if (!l.collect) creditName(s, CREDIT.name.paidOff);
    const who = l.kind === 'contact' ? contactOf(s, Number(l.creditor.slice(2))) : null;
    if (who && !l.collect) moveTrust(s, who, TRUST.loanPaid);
    postLetter(s, 'letter.credit.paid', loanSlots(l), l.base);
    addLog(s, 'log.credit.paidOff', { creditor: l.creditor });
  }
}

/** Pay toward a loan by hand (SPEC 7.3): what is due first; she chooses what. */
export function payLoan(s: GameState, id: number, amount: number): boolean {
  if (loanPayRefused(s, id, amount)) return false;
  const l = s.credit.loans.find((x) => x.id === id)!;
  if (payingHere(s) === 'wire') spend(s, 'fees', wireFee(amount));
  spend(s, 'credit', amount);
  credit(s, l, amount);
  addLog(s, 'log.credit.paid', { creditor: l.creditor, amount, owed: l.owed });
  liftImpound(s);
  s.saveMarks++;
  return true;
}

/** A share-pledged loan takes its share of every job's pay (SPEC 7.3) as it comes in. */
export function shareToLoans(s: GameState, pay: number): void {
  for (const l of s.credit.loans) {
    if (l.closed || l.pledge !== 'share' || pay <= 0) continue;
    const take = Math.min(l.owed, Math.floor((pay * CREDIT.sharePercent) / 100));
    if (take <= 0) continue;
    spend(s, 'credit', take);
    credit(s, l, take);
    addLog(s, 'log.credit.share', { creditor: l.creditor, amount: take });
  }
}

/** A creditor's job settled (jobs.ts `settle`): its pay goes against the loan (more than is owed, in cash); a penalty is added to it. */
export function loanJobSettled(s: GameState, j: Job, pay: number, penalty: number): void {
  const l = s.credit.loans.find((x) => x.id === j.loan);
  if (!l || l.closed) {
    earn(s, j.kind, pay);
    spend(s, 'penalty', penalty);
    return;
  }
  const against = Math.min(l.owed, pay);
  if (against > 0) credit(s, l, against);
  earn(s, j.kind, pay - against);
  if (penalty > 0) {
    l.owed += penalty;
    l.due += penalty;
    creditName(s, CREDIT.name.missed);
  }
  addLog(s, penalty ? 'log.credit.jobFailed' : 'log.credit.jobPaid', { creditor: l.creditor, amount: against, penalty });
}

/** Where a creditor's job goes from here: their base's port, else another port in a job's reach (on the `credit` stream). */
function jobTo(s: GameState, l: Loan, here: number): { to: number; hours: number } | null {
  const ok = (to: number) => {
    const r = to !== here ? routeBetween(s.sector, here, to) : null;
    return r && daysOf(r.hours) <= JOBS.maxDays ? { to, hours: r.hours } : null;
  };
  if (portOf(s, l.base)) {
    const home = ok(l.base);
    if (home) return home;
  }
  const others = s.sector.ports.map((p) => ok(p.place)).filter((x): x is { to: number; hours: number } => x !== null);
  return others.length ? pick(s.rng.credit, others) : null;
}

/** A creditor's job from here (SPEC 7.3, 7.1): their favour as a job of the board's kinds, their goods for a haul. */
function creditorJob(s: GameState, l: Loan, demanded: boolean): Job | null {
  const here = s.ship.docked!;
  const dest = jobTo(s, l, here);
  if (!dest) return null;
  const days = daysOf(dest.hours);
  const room = shipClass(s).hold - cargoTons(s);
  // What her hold takes (SPEC 8.9.1): a tanker is asked to carry a packet, not a crate.
  const legal = (g: Good) => holdTakes(s, g) && g !== 'fuel' && g !== 'rations' && lawAt(s, here, g) === 'legal' && lawAt(s, dest.to, g) === 'legal';
  const banned = (g: Good) => holdTakes(s, g) && lawAt(s, here, g) !== 'banned' && lawAt(s, dest.to, g) === 'banned';
  let kind = l.favour === 'none' ? 'courier' : l.favour;
  let good: Good | null = null;
  if (kind === 'backroom') {
    const goods = GOODS.filter(banned);
    if (goods.length && room >= CREDIT.backroomTons) good = pick(s.rng.credit, goods);
    else kind = 'haul';
  }
  if (kind === 'haul' && !good) {
    const goods = GOODS.filter(legal);
    if (goods.length && room >= 1) good = pick(s.rng.credit, goods);
    else kind = 'courier';
  }
  if (kind === 'fare' && berthsFree(s) <= 0) kind = 'courier';
  const base = { id: s.nextId++, giver: l.creditor, from: here, to: dest.to, expires: s.time + JOBS.lasts[0] * DAY, who: '', loan: l.id, ...(demanded ? { demanded: true } : {}) };
  if (good) {
    const tons = kind === 'backroom' ? CREDIT.backroomTons : Math.min(room, CREDIT.haulTons);
    const pay = FREIGHT_PER_TON_DAY * tons * days * (kind === 'backroom' ? 2 : 1);
    return { ...base, kind: 'haul', good, tons, pay, penalty: Math.floor((pay * JOBS.penaltyPercent) / 100), deadline: deadlineFor(s, dest.hours, JOBS.haulTime, JOBS.haulSlackDays) };
  }
  if (kind === 'fare') {
    const pay = JOBS.fareFee + JOBS.farePerDay * days;
    return { ...base, kind: 'fare', good: null, tons: 0, pay, penalty: 0, deadline: deadlineFor(s, dest.hours, JOBS.fareTime, JOBS.fareSlackDays), who: 'fare.noQuestions' };
  }
  const pay = JOBS.courierFee + JOBS.courierPerDay * days;
  return { ...base, kind: 'courier', good: null, tons: 0, pay, penalty: Math.floor((pay * JOBS.penaltyPercent) / 100), deadline: deadlineFor(s, dest.hours, JOBS.courierTime, JOBS.courierSlackDays) };
}

/**
 * At a berth (port.ts `arrive`, after the board is up): a cargo pledge called where she is behind (her own goods
 * taken against what is due, at the port's price), a job demanded signed into her contracts (their goods loaded),
 * and each favour due pinned on the board.
 */
export function creditArrival(s: GameState): void {
  const here = s.ship.docked;
  if (here === null) return;
  for (const l of s.credit.loans) {
    if (l.closed) continue;
    if (l.pledge === 'cargo' && l.missed > 0 && l.due > 0) takePledge(s, l, here);
    if (l.demandDue) {
      const j = creditorJob(s, l, true);
      if (j) {
        l.demandDue = false;
        s.contracts.push(j);
        if (j.good) s.ship.cargo.push({ good: j.good, tons: j.tons, job: j.id, cost: 0 });
        s.tally.jobs++;
        addLog(s, 'log.credit.demand', { creditor: l.creditor, place: `#l${j.to}`, job: `@job.${j.kind}` });
      }
    }
    if (l.favourDue && (portOf(s, here)?.size ?? 0) >= 2) {
      const j = creditorJob(s, l, false);
      if (j) {
        l.favourDue = false;
        s.board.push(j);
        addLog(s, 'log.credit.favour', { creditor: l.creditor, place: `#l${j.to}` });
      }
    }
  }
}

/** Her own goods taken against a cargo-pledged loan's arrears, at the port's selling price. */
function takePledge(s: GameState, l: Loan, here: number): void {
  const m = market(s, here);
  if (!m) return;
  let value = 0;
  let tons = 0;
  for (const lot of s.ship.cargo) {
    if (lot.job >= 0 || value >= l.due) continue;
    const per = sellPrice(s, m, GOOD_INDEX[lot.good]);
    if (per <= 0) continue;
    const take = Math.min(lot.tons, Math.ceil((l.due - value) / per));
    lot.tons -= take;
    tons += take;
    value += take * per;
    m.stock[GOOD_INDEX[lot.good]]! += take * STOCK_PER_TON;
  }
  if (!tons) return;
  s.ship.cargo = s.ship.cargo.filter((x) => x.tons > 0);
  credit(s, l, Math.min(value, l.owed));
  addLog(s, 'log.credit.cargo', { creditor: l.creditor, tons, value });
}

/** Casting off (port.ts `castOff`): a creditor's favour left on the board is refused, and the rate worsens (SPEC 7.3). */
export function refuseFavours(s: GameState): void {
  for (const j of s.board) {
    const l = j.loan === undefined ? undefined : s.credit.loans.find((x) => x.id === j.loan && !x.closed);
    if (!l) continue;
    l.refusedJobs++;
    l.rateBp += Math.floor((l.worseBp * CREDIT.refusedPercent) / 100);
    postLetter(s, 'letter.credit.refused', loanSlots(l), l.base);
    addLog(s, 'log.credit.refused', { creditor: l.creditor });
  }
}

/** Her name with lenders as a word (SPEC 7.5). */
export function creditWord(name: number): 'good' | 'fair' | 'poor' | 'bad' {
  return name >= 10 ? 'good' : name >= -15 ? 'fair' : name >= -40 ? 'poor' : 'bad';
}
