// Jobs (SPEC 7.1, 7.4 phase 1): made from the state of the economy. A haul exists because this port has
// more of a good than it wants and another is short of it; couriers and fares go where people need them.
// The board is a port's (size 2+), made at docking and each new day in port, on the `jobs` stream. The run's
// first contract is set, not drawn from a board (sim/firstJob.ts).

import { thinPercent } from './beasts.ts';
import { handled } from './papers.ts';
import { moment } from './moments.ts';
import { EDGES } from '../content/start.ts';
import { STOCK_PER_TON } from '../content/economy.ts';
import { FARE_PEOPLE } from '../content/fares.ts';
import { GOODS } from '../content/goods.ts';
import { FREIGHT_PER_TON_DAY, JOBS } from '../content/terms.ts';
import { DAY, HOUR } from '../content/tuning.ts';
import { DOCKING_DS } from '../content/economy.ts';
import { cargoTons, holdTakes, routeBetween, shipClass } from './course.ts';
import { raidsOnWay } from './fleet.ts';
import { addLog } from './log.ts';
import { dangerMoney } from './raids.ts';
import { lawAt, market, GOOD_INDEX } from './market.ts';
import { earn, spend } from './money.ts';
import { portOf } from './port.ts';
import { nextInt, nextRange, pick } from './rng.ts';
import type { GameState, Job } from './state.ts';
import { goodsCrossLines, polityCrossLines, wordBroken } from './crew.ts';
import { shareOut } from './wages.ts';
import { loanJobSettled, shareToLoans } from './credit.ts';
import { contactJobSettled } from './trust.ts';
import { ideaHere } from './work.ts';
import { mailSettled } from './mail.ts';
import { receiptLine } from './delivery.ts';

/** A purser's better freight rates (SPEC 11.4's edge). */
export function withEdge(s: GameState, pay: number): number {
  return Math.floor((pay * (100 + EDGES[s.setup.applicant.background].freight)) / 100);
}

/** Days at cruise for a route's hours, at least one. */
export function daysOf(hours: number): number {
  return Math.max(1, Math.ceil(hours / 24));
}

/** By when, given the trip's cruise hours, a share of it, and slack days. */
export function deadlineFor(s: GameState, hours: number, percent: number, slack: number): number {
  return s.time + 2 * DOCKING_DS + Math.ceil((hours * HOUR * percent) / 100) + slack * DAY;
}

/** Who gives a job here: a company or shipping concern based at the port, or the port's own people. */
export function giverAt(s: GameState, place: number): string {
  const orgs = s.sector.orgs.filter((o) => o.ended < 0 && o.base === place && (o.kind === 'company' || o.kind === 'house'));
  return orgs.length ? `#o${pick(s.rng.jobs, orgs).id}` : `#l${place}`;
}

function newJob(s: GameState): Job | null {
  const here = s.ship.docked!;
  const m = market(s, here);
  const others = s.markets.filter((x) => x.place !== here);
  if (!m || !others.length) return null;
  const roll = nextInt(s.rng.jobs, 100);
  const lasts = s.time + nextRange(s.rng.jobs, JOBS.lasts[0], JOBS.lasts[1]) * DAY;
  if (roll < 60) {
    // Hauls: this port's surplus to a port that is short, where neither end bans it.
    const cands: { to: number; g: number; hours: number }[] = [];
    for (let g = 0; g < GOODS.length; g++) {
      if (!m.target[g] || m.stock[g]! * 100 < m.target[g]! * JOBS.surplusAbove) continue;
      if (lawAt(s, here, GOODS[g]!) === 'banned') continue;
      for (const o of others) {
        if (!o.target[g] || o.stock[g]! * 100 > o.target[g]! * JOBS.shortBelow || lawAt(s, o.place, GOODS[g]!) === 'banned') continue;
        const r = routeBetween(s.sector, here, o.place);
        if (r && daysOf(r.hours) <= JOBS.maxDays) cands.push({ to: o.place, g, hours: r.hours });
      }
    }
    if (!cands.length) return null;
    const c = pick(s.rng.jobs, cands);
    const spare = Math.floor((m.stock[c.g]! - m.target[c.g]!) / STOCK_PER_TON);
    const tons = Math.min(spare, nextRange(s.rng.jobs, JOBS.haulTons[0], JOBS.haulTons[1]));
    if (tons < JOBS.haulTons[0]) return null;
    // Over water the bands have been working, the shipper pays danger money (SPEC 6.9.7).
    const danger = dangerMoney(raidsOnWay(s, here, c.to));
    const pay = Math.floor((withEdge(s, FREIGHT_PER_TON_DAY * tons * daysOf(c.hours)) * (100 + danger)) / 100);
    const job: Job = {
      id: s.nextId++, kind: 'haul', giver: giverAt(s, here), from: here, to: c.to, good: GOODS[c.g]!, tons, pay,
      penalty: Math.floor((pay * JOBS.penaltyPercent) / 100), deadline: deadlineFor(s, c.hours, JOBS.haulTime, JOBS.haulSlackDays), expires: lasts, who: '',
    };
    if (danger) job.danger = danger;
    return job;
  }
  const o = pick(s.rng.jobs, others);
  const r = routeBetween(s.sector, here, o.place);
  if (!r || daysOf(r.hours) > JOBS.maxDays) return null;
  const days = daysOf(r.hours);
  if (roll < 80) {
    const pay = withEdge(s, JOBS.courierFee + JOBS.courierPerDay * days);
    return {
      id: s.nextId++, kind: 'courier', giver: giverAt(s, here), from: here, to: o.place, good: null, tons: 0, pay,
      penalty: Math.floor((pay * JOBS.penaltyPercent) / 100), deadline: deadlineFor(s, r.hours, JOBS.courierTime, JOBS.courierSlackDays), expires: lasts, who: '',
    };
  }
  const pay = withEdge(s, JOBS.fareFee + JOBS.farePerDay * days);
  return {
    id: s.nextId++, kind: 'fare', giver: `#l${here}`, from: here, to: o.place, good: null, tons: 0, pay,
    penalty: 0, deadline: deadlineFor(s, r.hours, JOBS.fareTime, JOBS.fareSlackDays), expires: lasts, who: pick(s.rng.jobs, FARE_PEOPLE),
  };
}

/** Take down old slips and put up new ones, to the board's size for the port (SPEC 6.6: size 2+). */
export function makeBoard(s: GameState): void {
  const here = s.ship.docked;
  if (here === null) return;
  s.board = s.board.filter((j) => j.expires > s.time && j.from === here);
  const size = portOf(s, here)?.size ?? 1;
  if (size < 2) return;
  const want = Math.min(JOBS.most, JOBS.base + size);
  // A contact's slips (M5a) are on their table, not the board: they don't count against it.
  const pinned = () => s.board.filter((j) => j.contact === undefined).length;
  for (let tries = 0; pinned() < want && tries < want * 3; tries++) {
    const j = newJob(s);
    if (j) s.board.push(j);
  }
}

/** Berths free for fares: the class's berths less the captain and fares aboard. */
export function berthsFree(s: GameState): number {
  return shipClass(s).berths - s.people.length - s.contracts.filter((j) => j.kind === 'fare').length;
}

/** Why a job on the board can't be taken, as a text key, or null. */
export function takeRefused(s: GameState, id: number): string | null {
  const j = s.board.find((x) => x.id === id);
  if (!j || s.ship.docked !== j.from) return 'why.noJob';
  if (j.kind === 'haul' && j.good && !holdTakes(s, j.good)) return 'why.tanksOnly';
  if (j.kind === 'haul' && cargoTons(s) + j.tons > shipClass(s).hold) return 'why.holdFull';
  if (j.kind === 'fare' && berthsFree(s) <= 0) return 'why.noBerth';
  // A creditor's haul is their own goods (SPEC 7.3), not the market's; a contact's from their stores (M5a).
  if (j.kind === 'haul' && j.loan === undefined && !j.stores) {
    const m = market(s, j.from)!;
    if (m.stock[GOOD_INDEX[j.good!]]! < j.tons * STOCK_PER_TON) return 'why.noJob';
  }
  return null;
}

/** Take a job: the shipper's cargo comes aboard from the port's stock. */
export function takeJob(s: GameState, id: number): boolean {
  if (takeRefused(s, id)) return false;
  const j = s.board.find((x) => x.id === id)!;
  s.board = s.board.filter((x) => x.id !== id);
  s.contracts.push(j);
  if (j.kind === 'haul') {
    if (j.loan === undefined && !j.stores) market(s, j.from)!.stock[GOOD_INDEX[j.good!]]! -= j.tons * STOCK_PER_TON;
    s.ship.cargo.push({ good: j.good!, tons: j.tons, job: j.id, cost: 0 });
    handled(s, j.tons);
  }
  s.tally.jobs++;
  if (j.good) goodsCrossLines(s, j.good);
  polityCrossLines(s, [j.from, j.to]);
  addLog(s, `log.take.${j.kind}`, { place: `#l${j.to}`, tons: j.tons, good: j.good ? `@good.${j.good}` : '', pay: j.pay });
  // A bad idea that starts here begins at once (SPEC 7.1).
  if (j.idea) ideaHere(s);
  return true;
}

/** What a job pays if delivered now (SPEC 7.1): in full on time, half up to 3 days late, else the penalty. */
export function payNow(s: GameState, j: Job): { pay: number; penalty: number; late: boolean } {
  if (s.time <= j.deadline) return { pay: j.pay, penalty: 0, late: false };
  if (s.time <= j.deadline + JOBS.lateDays * DAY) return { pay: Math.floor(j.pay / 2), penalty: 0, late: true };
  return { pay: 0, penalty: j.penalty, late: true };
}

/**
 * Hand a job over and settle it (SPEC 7.1): paid in full, half, or the penalty; the shipper's cargo goes ashore.
 * `failed`: it can't be done (a bad idea gone wrong, M5a): the penalty.
 */
export function settle(s: GameState, j: Job, failed = false): void {
  const here = s.ship.docked;
  // A haul whose cargo was seized (SPEC 13.6) can't be handed over: it fails.
  // Mail (SPEC 7.6) is settled by the post's rules: late pays less, lost pays nothing, and neither costs cash.
  const mail = j.kind === 'mail' ? mailSettled(s, j) : null;
  const gone = failed || (j.kind === 'haul' && !s.ship.cargo.some((l) => l.job === j.id)) || !!mail?.lost;
  const r = mail ?? (gone ? { pay: 0, penalty: j.penalty, late: true } : payNow(s, j));
  // Beasts gone thin for want of feed (SPEC 8.2): the consignee docks the pay.
  const thin = j.kind === 'haul' && !gone ? thinPercent(s.ship.cargo.filter((l) => l.job === j.id)) : 0;
  if (thin > 0 && r.pay > 0) {
    r.pay = Math.floor((r.pay * (100 - thin)) / 100);
    addLog(s, 'log.beastsDocked', { percent: thin });
  }
  // A creditor's job is paid against the loan (SPEC 7.3); any other's in cash, a share-pledged loan taking its share.
  if (j.loan !== undefined) loanJobSettled(s, j, r.pay, r.penalty);
  else {
    earn(s, j.kind, r.pay);
    shareOut(s, r.pay);
    shareToLoans(s, r.pay);
    spend(s, 'penalty', r.penalty);
  }
  if (r.penalty || gone) {
    s.tally.failed++;
    wordBroken(s);
  }
  else if (r.late) s.tally.late++;
  // A contact's job (SPEC 7.2): their trust follows how it went.
  contactJobSettled(s, j, r);
  // Its lots (some may be stowed in a compartment, SPEC 13.7) go ashore, by the cargo gear.
  for (const lot of s.ship.cargo.filter((l) => l.job === j.id)) {
    const m = here === null ? null : market(s, here);
    // A contact's own goods go to their people, not the market (M5a).
    if (m && !j.stores) m.stock[GOOD_INDEX[lot.good]]! += lot.tons * STOCK_PER_TON;
    handled(s, lot.tons);
  }
  s.ship.cargo = s.ship.cargo.filter((l) => l.job !== j.id);
  // The biggest payout is a notable moment (SPEC 14.4).
  if (r.pay > s.tally.best) {
    s.tally.best = r.pay;
    moment(s, 'moment.best', { pay: r.pay, kind: `@job.${j.kind}`, place: here === null ? '' : `#l${here}` });
  }
  s.contracts = s.contracts.filter((x) => x.id !== j.id);
  // The consignee's receipt, to be signed (SPEC 7.1, 18.6).
  receiptLine(s, j, r, gone);
  addLog(s, r.penalty ? 'log.deliverFailed' : r.late ? 'log.deliverLate' : 'log.deliver', { kind: `@job.${j.kind}`, pay: r.pay, penalty: r.penalty });
}

/**
 * At docking: every job for this port is handed over and paid (or penalised). The first contract waits to be
 * signed for ashore (sim/firstJob.ts).
 */
export function deliver(s: GameState): void {
  const here = s.ship.docked;
  const first = s.first && !s.first.handed ? s.first.job.id : -1;
  // A bad idea is settled by its last step's event (sim/work.ts), not on docking.
  for (const j of s.contracts.filter((x) => x.to === here && x.id !== first && !x.idea)) settle(s, j);
}
