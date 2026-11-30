// Jobs (SPEC 7.1, 7.4 phase 1): made from the state of the economy. A haul exists because this port has
// more of a good than it wants and another is short of it; couriers and fares go where people need them.
// The board is a port's (size 2+), made at docking and each new day in port, on the `jobs` stream.

import { EDGES } from '../content/start.ts';
import { STOCK_PER_TON } from '../content/economy.ts';
import { FARE_PEOPLE } from '../content/fares.ts';
import { GOODS } from '../content/goods.ts';
import { FREIGHT_PER_TON_DAY, JOBS } from '../content/terms.ts';
import { DAY, HOUR } from '../content/tuning.ts';
import { DOCKING_DS } from '../content/economy.ts';
import { cargoTons, routeBetween, shipClass } from './course.ts';
import { addLog } from './log.ts';
import { lawAt, market, GOOD_INDEX } from './market.ts';
import { earn, spend } from './money.ts';
import { portOf } from './port.ts';
import { nextInt, nextRange, pick } from './rng.ts';
import type { GameState, Job } from './state.ts';
import { goodsCrossLines, polityCrossLines, wordBroken } from './crew.ts';
import { shareOut } from './wages.ts';

/** A purser's better freight rates (SPEC 11.4's edge). */
function withEdge(s: GameState, pay: number): number {
  return Math.floor((pay * (100 + EDGES[s.setup.applicant.background].freight)) / 100);
}

/** Days at cruise for a route's hours, at least one. */
function daysOf(hours: number): number {
  return Math.max(1, Math.ceil(hours / 24));
}

/** By when, given the trip's cruise hours, a share of it, and slack days. */
function deadlineFor(s: GameState, hours: number, percent: number, slack: number): number {
  return s.time + 2 * DOCKING_DS + Math.ceil((hours * HOUR * percent) / 100) + slack * DAY;
}

/** Who gives a job here: a company or shipping concern based at the port, or the port's own people. */
function giverAt(s: GameState, place: number): string {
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
    const pay = withEdge(s, FREIGHT_PER_TON_DAY * tons * daysOf(c.hours));
    return {
      id: s.nextId++, kind: 'haul', giver: giverAt(s, here), from: here, to: c.to, good: GOODS[c.g]!, tons, pay,
      penalty: Math.floor((pay * JOBS.penaltyPercent) / 100), deadline: deadlineFor(s, c.hours, JOBS.haulTime, JOBS.haulSlackDays), expires: lasts, who: '',
    };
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

/**
 * SPEC 4.5: the first job on the board is a short haul to the nearest port in her system, of whatever this
 * port has most of for its wants.
 */
function firstHaul(s: GameState): Job | null {
  const here = s.ship.docked!;
  const m = market(s, here);
  const near = s.sector.distances.filter((d) => d.a === here || d.b === here).sort((a, b) => a.hours - b.hours)[0];
  if (!m || !near) return null;
  const to = near.a === here ? near.b : near.a;
  const there = market(s, to);
  let best = -1;
  for (let g = 0; g < GOODS.length; g++) {
    if (!m.target[g] || !there?.target[g] || lawAt(s, here, GOODS[g]!) === 'banned' || lawAt(s, to, GOODS[g]!) === 'banned') continue;
    if (m.stock[g]! < JOBS.haulTons[1] * STOCK_PER_TON) continue;
    if (best < 0 || m.stock[g]! * m.target[best]! > m.stock[best]! * m.target[g]!) best = g;
  }
  if (best < 0) return null;
  const tons = JOBS.haulTons[1] / 2;
  const pay = withEdge(s, FREIGHT_PER_TON_DAY * tons * daysOf(near.hours));
  return {
    id: s.nextId++, kind: 'haul', giver: giverAt(s, here), from: here, to, good: GOODS[best]!, tons, pay,
    penalty: Math.floor((pay * JOBS.penaltyPercent) / 100), deadline: deadlineFor(s, near.hours, JOBS.haulTime, JOBS.haulSlackDays),
    expires: s.time + JOBS.lasts[1] * DAY, who: '',
  };
}

/** Take down old slips and put up new ones, to the board's size for the port (SPEC 6.6: size 2+). */
export function makeBoard(s: GameState): void {
  const here = s.ship.docked;
  if (here === null) return;
  s.board = s.board.filter((j) => j.expires > s.time && j.from === here);
  if (s.tally.trips === 0 && s.board.length === 0) {
    const j = firstHaul(s);
    if (j) s.board.push(j);
  }
  const size = portOf(s, here)?.size ?? 1;
  if (size < 2) return;
  const want = Math.min(JOBS.most, JOBS.base + size);
  for (let tries = 0; s.board.length < want && tries < want * 3; tries++) {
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
  if (j.kind === 'haul' && cargoTons(s) + j.tons > shipClass(s).hold) return 'why.holdFull';
  if (j.kind === 'fare' && berthsFree(s) <= 0) return 'why.noBerth';
  if (j.kind === 'haul') {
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
    market(s, j.from)!.stock[GOOD_INDEX[j.good!]]! -= j.tons * STOCK_PER_TON;
    s.ship.cargo.push({ good: j.good!, tons: j.tons, job: j.id, cost: 0 });
  }
  s.tally.jobs++;
  if (j.good) goodsCrossLines(s, j.good);
  polityCrossLines(s, [j.from, j.to]);
  addLog(s, `log.take.${j.kind}`, { place: `#l${j.to}`, tons: j.tons, good: j.good ? `@good.${j.good}` : '', pay: j.pay });
  return true;
}

/** What a job pays if delivered now (SPEC 7.1): in full on time, half up to 3 days late, else the penalty. */
export function payNow(s: GameState, j: Job): { pay: number; penalty: number; late: boolean } {
  if (s.time <= j.deadline) return { pay: j.pay, penalty: 0, late: false };
  if (s.time <= j.deadline + JOBS.lateDays * DAY) return { pay: Math.floor(j.pay / 2), penalty: 0, late: true };
  return { pay: 0, penalty: j.penalty, late: true };
}

/** At docking: every job for this port is handed over and paid (or penalised). */
export function deliver(s: GameState): void {
  const here = s.ship.docked;
  for (const j of s.contracts.filter((x) => x.to === here)) {
    // A haul whose cargo was seized (SPEC 13.6) can't be handed over: it fails.
    const gone = j.kind === 'haul' && !s.ship.cargo.some((l) => l.job === j.id);
    const r = gone ? { pay: 0, penalty: j.penalty, late: true } : payNow(s, j);
    earn(s, j.kind, r.pay);
    shareOut(s, r.pay);
    spend(s, 'penalty', r.penalty);
    if (r.penalty) {
      s.tally.failed++;
      wordBroken(s);
    }
    else if (r.late) s.tally.late++;
    const lot = s.ship.cargo.find((l) => l.job === j.id);
    if (lot) {
      const m = market(s, here!);
      if (m) m.stock[GOOD_INDEX[lot.good]]! += lot.tons * STOCK_PER_TON;
      s.ship.cargo = s.ship.cargo.filter((l) => l !== lot);
    }
    addLog(s, r.penalty ? 'log.deliverFailed' : r.late ? 'log.deliverLate' : 'log.deliver', { kind: `@job.${j.kind}`, pay: r.pay, penalty: r.penalty });
  }
  s.contracts = s.contracts.filter((x) => x.to !== here);
}
