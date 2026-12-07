// The first job (SPEC 4.5, 7.1, 9.5, 18.6; SPEC 20, user 2026-11-30): the run starts with a set contract signed
// with the papers, a delivery from the lender's port to a port chosen for its work, so the first trip ends
// somewhere with more of it. The cargo is signed for ashore at the destination. The shipper's slip lists the
// steps of the trip and ticks each as the sim sees it done; it can be put away and taken out, and the form can
// skip it (then the contract stays, with no slip and no hints).

import { STOCK_PER_TON } from '../content/economy.ts';
import { GOODS } from '../content/goods.ts';
import { FREIGHT_PER_TON_DAY, JOBS } from '../content/terms.ts';
import { FIRST_JOB, FIRST_MAIL, POST_STEPS, SLIP_STEPS, type PostStep, type SlipStep } from '../content/tutorial.ts';
import { MAIL } from '../content/mail.ts';
import { estimate, holdTakes, routeBetween, shipClass } from './course.ts';
import { fixture, type Plan as DeckPlan } from './deck.ts';
import { daysOf, deadlineFor, giverAt, settle, withEdge } from './jobs.ts';
import { lawWaiting } from './inspection.ts';
import { postName, postOf, postOfficeAt, reachDays, tieOf } from './mail.ts';
import { addLog } from './log.ts';
import { GOOD_INDEX, lawAt, market } from './market.ts';
import type { FirstJob, GameState, Job } from './state.ts';

interface Pick {
  to: number;
  hours: number;
  rule: FirstJob['rule'];
}

/**
 * Where the first job goes: deterministic, from the sector and the ship as she starts. The rule, first that
 * finds a port:
 * - 'work': in reach on the first tank with the cargo aboard (leaving FIRST_JOB.fuelLeft), a job board (size
 *   2+), within FIRST_JOB.nearDays at cruise: the biggest board, then a lender's desk, then the shortest trip;
 * - 'far': the same without the days limit (the nearest first among equals);
 * - 'reach': any port in reach, the biggest, then the nearest;
 * - 'nearest': the nearest port with a route at all (she must buy fuel first).
 * Every port has a hiring hall and a dock office that wires a payment (SPEC 12.5, 7.3), so those always hold.
 */
export function chooseFirstPort(s: GameState, from: number, tons: number): Pick | null {
  const all: { to: number; hours: number; size: number; desk: boolean; reach: boolean }[] = [];
  for (const p of [...s.sector.ports].sort((a, b) => a.place - b.place)) {
    if (p.place === from) continue;
    const r = routeBetween(s.sector, from, p.place);
    const e = r ? estimate(s, from, p.place, 'cruise', tons) : null;
    if (!r || !e) continue;
    all.push({ to: p.place, hours: r.hours, size: p.size, desk: p.lender >= 0, reach: e.fuel + FIRST_JOB.fuelLeft <= e.fuelAboard });
  }
  const busiest = (xs: typeof all) =>
    [...xs].sort((a, b) => b.size - a.size || Number(b.desk) - Number(a.desk) || a.hours - b.hours || a.to - b.to)[0];
  const board = all.filter((x) => x.reach && x.size >= FIRST_JOB.boardSize);
  const near = board.filter((x) => x.hours <= FIRST_JOB.nearDays * 24);
  const pick = (x: (typeof all)[number] | undefined, rule: FirstJob['rule']): Pick | null => (x ? { to: x.to, hours: x.hours, rule } : null);
  return (
    pick(busiest(near), 'work') ??
    pick(busiest(board), 'far') ??
    pick(busiest(all.filter((x) => x.reach)), 'reach') ??
    pick([...all].sort((a, b) => a.hours - b.hours || a.to - b.to)[0], 'nearest')
  );
}

/**
 * The cargo: a good this port has the tons of to spare, legal at both ends, the one the destination is
 * shortest of (stock against its wants), then the one this port has most over its own. Fuel and rations are
 * her supplies, not cargo. -1 if none: the job is a sealed packet instead.
 */
function cargoFor(s: GameState, from: number, to: number, tons: number): number {
  const m = market(s, from);
  const there = market(s, to);
  if (!m) return -1;
  let best = -1;
  // Shortage there, in parts per thousand of its target (a good it doesn't want counts as never short).
  const short = (g: number) => (there && there.target[g] ? Math.floor((there.stock[g]! * 1000) / there.target[g]!) : 1000000);
  const over = (g: number) => (m.target[g] ? Math.floor((m.stock[g]! * 1000) / m.target[g]!) : 0);
  for (let g = 0; g < GOODS.length; g++) {
    const good = GOODS[g]!;
    if (!holdTakes(s, good) || good === 'fuel' || good === 'rations' || lawAt(s, from, good) === 'banned' || lawAt(s, to, good) === 'banned') continue;
    if (m.stock[g]! < tons * STOCK_PER_TON) continue;
    if (best < 0 || short(g) < short(best) || (short(g) === short(best) && over(g) > over(best))) best = g;
  }
  return best;
}

/** Sign the first contract with the papers: the cargo comes aboard from the port's stock (SPEC 4.5). */
export function signFirstJob(s: GameState): void {
  const from = s.ship.docked;
  if (from === null) return;
  // No more than her hold takes (a Mule's is 8 t).
  const load = Math.min(FIRST_JOB.tons, shipClass(s).hold);
  const pick = chooseFirstPort(s, from, load);
  if (!pick) return;
  const g = cargoFor(s, from, pick.to, load);
  const tons = g >= 0 ? load : 0;
  const pay = withEdge(s, FREIGHT_PER_TON_DAY * tons * daysOf(pick.hours)) + FIRST_JOB.fee;
  const deadline = deadlineFor(s, pick.hours, JOBS.haulTime, JOBS.haulSlackDays + FIRST_JOB.slackDays);
  const job: Job = {
    id: s.nextId++, kind: g >= 0 ? 'haul' : 'courier', giver: giverAt(s, from), from, to: pick.to, good: g >= 0 ? GOODS[g]! : null, tons, pay,
    penalty: Math.floor((pay * JOBS.penaltyPercent) / 100), deadline, expires: deadline, who: '',
  };
  s.contracts.push(job);
  if (g >= 0) {
    market(s, from)!.stock[GOOD_INDEX[GOODS[g]!]]! -= tons * STOCK_PER_TON;
    s.ship.cargo.push({ good: GOODS[g]!, tons, job: job.id, cost: 0 });
  }
  s.tally.jobs++;
  s.first = {
    job: { ...job },
    rule: pick.rule,
    handed: false,
    slip: s.setup.help.slip ? { done: SLIP_STEPS.map(() => false), away: false } : null,
    post: s.setup.help.slip ? setAsideMail(s, from, pick.to) : null,
  };
  addLog(s, g >= 0 ? 'log.firstJob' : 'log.firstPacket', { tons, good: g >= 0 ? `@good.${GOODS[g]}` : '', place: `#l${pick.to}`, pay });
}

/**
 * The postmaster's note (SPEC 18.6, 7.6): where both ends of the first job have a post office in each other's reach,
 * the post runs between them, and the post here will give her sacks, a few are set aside for the first job's port, so there is mail to take.
 */
function setAsideMail(s: GameState, from: number, to: number): NonNullable<FirstJob['post']> | null {
  if (!postOfficeAt(s, from) || !postOfficeAt(s, to) || !reachDays(s, from, to)) return null;
  // No post between them (a war between their governments): no mail to set aside.
  if (!MAIL.ties[tieOf(s, from, to)]) return null;
  if (postName(s, postOf(s, from)) < MAIL.name.noSacks) return null;
  const h = s.mail.find((x) => x.from === from && x.to === to);
  if (!h) {
    s.mail.push({ from, to, n: FIRST_MAIL.sacks, t: s.time });
    s.mail.sort((a, b) => a.from - b.from || a.to - b.to);
  } else if (h.n < FIRST_MAIL.sacks) h.n = FIRST_MAIL.sacks;
  return { done: POST_STEPS.map(() => false), away: false, job: -1, to: -1 };
}

/** The next step on the postmaster's note not yet done, or null (no note, or every step done). */
export function nextPostStep(s: GameState): PostStep | null {
  const post = s.first?.post;
  if (!post) return null;
  const i = post.done.indexOf(false);
  return i < 0 ? null : POST_STEPS[i]!;
}

/** Is this step on the postmaster's note ticked? */
export function postStepDone(s: GameState, step: PostStep): boolean {
  return s.first?.post?.done[POST_STEPS.indexOf(step)] === true;
}

function tickPost(s: GameState, step: PostStep, now: boolean): void {
  const post = s.first?.post;
  const i = POST_STEPS.indexOf(step);
  if (!post || !now || post.done[i]) return;
  post.done[i] = true;
  addLog(s, 'log.postTick', { step: `@postNote.step.${step}`, place: `#l${s.first!.job.to}` });
  if (post.done.every((d) => d)) addLog(s, 'log.postDone');
}

/**
 * The note's steps: the pigeonholes read (a command), sacks taken anywhere (the first ones are remembered), and
 * those handed over at their port.
 */
function postStep(s: GameState): void {
  const post = s.first?.post;
  if (!post) return;
  if (post.job < 0 && s.ship.mail.length) {
    const bag = s.ship.mail[0]!;
    post.job = bag.job;
    post.to = bag.to;
  }
  // Sacks can't be taken without the counter: reading it ticks too.
  tickPost(s, 'counter', post.job >= 0);
  tickPost(s, 'take', post.job >= 0);
  tickPost(s, 'deliver', post.job >= 0 && s.ship.docked === post.to && !s.contracts.some((j) => j.id === post.job));
}

/** The post office's pigeonholes read ashore: the note's to tick (a command, so the sim sees it). */
export function readPost(s: GameState): boolean {
  if (!s.first?.post || postStepDone(s, 'counter') || s.ship.docked === null || !postOfficeAt(s, s.ship.docked)) return false;
  tickPost(s, 'counter', true);
  return true;
}

/** Put the postmaster's note away or take it out again; `gone`: binned and emptied, for good (as `putSlip`). */
export function putPostNote(s: GameState, away: boolean, gone = false): boolean {
  const post = s.first?.post;
  if (!post || typeof away !== 'boolean') return false;
  if (gone === true) {
    s.first!.post = null;
    return true;
  }
  if (post.away === away) return false;
  post.away = away;
  return true;
}

/** Is the captain standing at a fixture of this kind, at it? */
function captainAt(s: GameState, plan: DeckPlan, kind: string): boolean {
  const me = s.people.find((p) => p.role === 'captain');
  const t = me?.task;
  return !!t && t.kind === 'man' && t.doing && !me.dozing && fixture(plan, t.station)?.kind === kind;
}

/** The next step on the slip not yet done, or null (no slip, or every step done). */
export function nextStep(s: GameState): SlipStep | null {
  const slip = s.first?.slip;
  if (!slip) return null;
  const i = slip.done.indexOf(false);
  return i < 0 ? null : SLIP_STEPS[i]!;
}

/** Is this step ticked? */
export function stepDone(s: GameState, step: SlipStep): boolean {
  return s.first?.slip?.done[SLIP_STEPS.indexOf(step)] === true;
}

function tick(s: GameState, step: SlipStep, now: boolean): void {
  const slip = s.first?.slip;
  const i = SLIP_STEPS.indexOf(step);
  if (!slip || !now || slip.done[i]) return;
  slip.done[i] = true;
  addLog(s, 'log.slipTick', { step: `@slip.step.${step}`, place: `#l${s.first!.job.to}` });
  if (slip.done.every((d) => d)) addLog(s, 'log.slipDone');
}

/**
 * Each step: the first contract is signed for when the captain stands ashore at its port; the slip's steps tick
 * as what they ask is seen done (in any order; each once).
 */
export function firstJobStep(s: GameState, plan: DeckPlan): void {
  const f = s.first;
  if (!f) return;
  postStep(s);
  const job = f.job;
  // Customs first (SPEC 13.4): nothing is handed over while the declaration or the inspectors are about.
  const clear = s.ship.docked === job.to && s.flights > 0 && !lawWaiting(s);
  if (!f.handed && clear && captainAt(s, plan, 'lock')) {
    f.handed = true;
    const j = s.contracts.find((x) => x.id === job.id);
    if (j) settle(s, j);
    else addLog(s, 'log.firstGone');
  }
  if (!f.slip) return;
  tick(s, 'helm', captainAt(s, plan, 'helm'));
  tick(s, 'plot', s.course?.to === job.to || s.flight?.to === job.to);
  tick(s, 'castOff', s.flight !== null);
  tick(s, 'bill', s.flight !== null && s.plan !== null);
  tick(s, 'fault', s.ship.components.some((c) => c.patches > 0));
  tick(s, 'dock', s.ship.docked === job.to && s.flights > 0);
  tick(s, 'customs', clear);
  tick(s, 'handOver', f.handed);
  tick(s, 'hire', s.people.some((p) => p.role === 'crew'));
}

/** Docked at the first cargo's port (sim/port.ts `arrive`): ticked at once, before customs stop the clock. */
export function firstJobDocked(s: GameState): void {
  const f = s.first;
  if (f && s.ship.docked === f.job.to && s.flights > 0) tick(s, 'dock', true);
}

/** Customs' first look is the lesson (SPEC 18.6): the declaration at the first cargo's port while the slip is out. */
export function customsLesson(s: GameState, place: number): boolean {
  return firstCargoChecked(s, place) && !s.first!.slip!.away;
}

/**
 * Customs look at a new master's first cargo (SPEC 13.4, 18.6): docking with it at its port while the slip is out
 * to be learned from, the check comes for sure, so the slip's step shows the declaration and the inspectors once.
 */
export function firstCargoChecked(s: GameState, place: number): boolean {
  const f = s.first;
  return !!f?.slip && !f.handed && f.job.to === place && !stepDone(s, 'customs');
}

/** The job board read ashore, at any port (a command, so the sim sees it): opening it is enough. False if nothing to tick. */
export function readBoard(s: GameState): boolean {
  if (!s.first?.slip || stepDone(s, 'board')) return false;
  tick(s, 'board', true);
  return true;
}

/**
 * Put the slip away (in the desk's drawer, or the bin), or take it out again (SPEC 18.6). `gone`: the bin was
 * emptied with it in, and it is gone for good: no slip, no hints, nothing more to tick.
 */
export function putSlip(s: GameState, away: boolean, gone = false): boolean {
  const slip = s.first?.slip;
  if (!slip || typeof away !== 'boolean') return false;
  if (gone === true) {
    s.first!.slip = null;
    return true;
  }
  if (slip.away === away) return false;
  slip.away = away;
  return true;
}

