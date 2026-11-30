// Contacts' jobs (SPEC 7.1, 7.2, M5a): what a contact puts on the table when she sits with them, each from the
// state of the sector and citing the entry behind it. A broker's better hauls; a clerk's or a fixer's couriers;
// a preacher's or a doctor's refugees from hunger, plague, or war; a quartermaster's arms and medicine to a
// front; a fence's smuggled load, banned where it goes, out of their own stores. From trust 60, a bad idea: an
// exile carried home (a person as cargo), food run through a blockade, a rival's books fetched. A bad idea is
// in steps, each an event at its port (content/events/ideas.ts); its last step settles it.

import { BAD_IDEAS, CONTACT_JOBS, IDEA_ORDER, type BadIdea } from '../content/living.ts';
import { BASE_PRICE, STOCK_PER_TON } from '../content/economy.ts';
import { GOODS, type Good } from '../content/goods.ts';
import { FREIGHT_PER_TON_DAY, JOBS } from '../content/terms.ts';
import { DAY } from '../content/tuning.ts';
import { routeBetween } from './course.ts';
import { eventById, fire } from './events.ts';
import { daysOf, deadlineFor, settle, withEdge } from './jobs.ts';
import { lawAt, market } from './market.ts';
import { nextRange, pick } from './rng.ts';
import { alive } from './sector/world.ts';
import type { Acquaintance, GameState, IdeaJob, Job } from './state.ts';
import { offers, unavailable } from './trust.ts';
import { addLog } from './log.ts';
import { crewOf, crossLine } from './crew.ts';

/** Ports in reach of `from` for a job (SPEC 7.1): a route, no further than JOBS.maxDays at cruise. */
function reachable(s: GameState, from: number): { to: number; hours: number }[] {
  const out: { to: number; hours: number }[] = [];
  for (const m of s.markets) {
    if (m.place === from) continue;
    const r = routeBetween(s.sector, from, m.place);
    if (r && daysOf(r.hours) <= JOBS.maxDays) out.push({ to: m.place, hours: r.hours });
  }
  return out;
}

const plus = (pay: number, percent: number) => Math.floor((pay * (100 + percent)) / 100);

/** A job slip from a contact, filled in. */
function slip(s: GameState, a: Acquaintance, o: Partial<Job> & Pick<Job, 'kind' | 'to' | 'pay' | 'penalty' | 'deadline'>): Job {
  return {
    id: s.nextId++, giver: `#p${a.note}`, from: a.place, good: null, tons: 0, expires: s.time + CONTACT_JOBS.lasts * DAY, who: '', contact: a.note, ...o,
  };
}

/** The trouble at a place that makes refugees (SPEC 5.9, 14.1): hunger, plague, or a war at its door; the entry, or -1. */
function troubleAt(s: GameState, place: number): number {
  const sec = s.sector;
  const p = sec.places[place]!;
  if (p.hunger > 0) return p.hungerCause;
  if (p.plague >= 0 && sec.chronicle[p.plague]!.year >= sec.year - 1) return p.plague;
  const war = sec.wars.find((w) => w.ended < 0 && (w.blockade === p.system || sec.places[w.goal]!.system === p.system));
  return war ? war.entry : -1;
}

/** The systems a war is fought over: its goal's and its blockade's. */
function frontsOf(s: GameState, war: { goal: number; blockade: number }): number[] {
  const out = [s.sector.places[war.goal]!.system];
  if (war.blockade >= 0 && !out.includes(war.blockade)) out.push(war.blockade);
  return out;
}

/** What a contact has for her now (SPEC 7.1, 7.2): one slip for each offer of work their trust opens. */
export function contactJobs(s: GameState, a: Acquaintance): Job[] {
  const out: Job[] = [];
  const sec = s.sector;
  const r = s.rng.trust;
  const here = a.place;
  const places = reachable(s, here);
  if (!places.length) return out;
  const m = market(s, here);
  if (offers(s, a, 'haul') && m) {
    // A haul from here: a surplus here to where it is short, legal at both ends, at a broker's rate.
    const cands: { d: { to: number; hours: number }; g: number }[] = [];
    for (const d of places) {
      const o = market(s, d.to)!;
      for (let g = 0; g < GOODS.length; g++) {
        if (!m.target[g] || !o.target[g] || m.stock[g]! * 100 < m.target[g]! * JOBS.surplusAbove || o.stock[g]! * 100 > o.target[g]! * JOBS.shortBelow) continue;
        if (lawAt(s, here, GOODS[g]!) === 'banned' || lawAt(s, d.to, GOODS[g]!) === 'banned') continue;
        cands.push({ d, g });
      }
    }
    const c = cands.length ? pick(r, cands) : null;
    const tons = c ? Math.min(Math.floor((m.stock[c.g]! - m.target[c.g]!) / STOCK_PER_TON), nextRange(r, JOBS.haulTons[0], JOBS.haulTons[1])) : 0;
    if (c && tons >= JOBS.haulTons[0]) {
      const pay = plus(withEdge(s, FREIGHT_PER_TON_DAY * tons * daysOf(c.d.hours)), CONTACT_JOBS.haulBonus);
      out.push(slip(s, a, { kind: 'haul', to: c.d.to, good: GOODS[c.g]!, tons, pay, penalty: Math.floor((pay * JOBS.penaltyPercent) / 100), deadline: deadlineFor(s, c.d.hours, JOBS.haulTime, JOBS.haulSlackDays), why: sec.people[a.note]!.first }));
    }
  }
  if (offers(s, a, 'courier')) {
    // A fixer's papers go to their government's ports; a clerk's anywhere in reach.
    const owner = sec.places[here]!.owner;
    const to = places.filter((d) => a.kind !== 'fixer' || owner < 0 || sec.places[d.to]!.owner === owner);
    if (to.length) {
      const d = pick(r, to);
      const pay = plus(withEdge(s, JOBS.courierFee + JOBS.courierPerDay * daysOf(d.hours)), CONTACT_JOBS.courierBonus);
      out.push(slip(s, a, { kind: 'courier', to: d.to, pay, penalty: Math.floor((pay * JOBS.penaltyPercent) / 100), deadline: deadlineFor(s, d.hours, JOBS.courierTime, JOBS.courierSlackDays), why: sec.people[a.note]!.first }));
    }
  }
  if (offers(s, a, 'refugees')) {
    const why = troubleAt(s, here);
    const quiet = places.filter((d) => troubleAt(s, d.to) < 0).sort((x, y) => x.hours - y.hours || x.to - y.to)[0];
    if (why >= 0 && quiet) {
      const pay = Math.floor((withEdge(s, JOBS.fareFee + JOBS.farePerDay * daysOf(quiet.hours)) * CONTACT_JOBS.refugeePercent) / 100);
      out.push(slip(s, a, { kind: 'fare', to: quiet.to, pay, penalty: 0, deadline: deadlineFor(s, quiet.hours, JOBS.fareTime, JOBS.fareSlackDays), who: 'fare.refugees', why }));
    }
  }
  if (offers(s, a, 'war')) {
    // Their government at war: arms, medicine, fuel, or rations to one of its ports at the front.
    const g = sec.places[here]!.owner;
    const war = g < 0 ? undefined : sec.wars.find((w) => w.ended < 0 && (w.a === g || w.b === g));
    if (war) {
      const front = frontsOf(s, war);
      const to = places.filter((d) => front.includes(sec.places[d.to]!.system) && sec.places[d.to]!.owner === g);
      const goods = CONTACT_JOBS.warGoods.filter((x) => lawAt(s, here, x) !== 'banned');
      if (to.length && goods.length) {
        const d = pick(r, to);
        const tons = nextRange(r, CONTACT_JOBS.warTons[0], CONTACT_JOBS.warTons[1]);
        const pay = plus(withEdge(s, FREIGHT_PER_TON_DAY * tons * daysOf(d.hours)), CONTACT_JOBS.warBonus);
        out.push(slip(s, a, { kind: 'haul', to: d.to, good: pick(r, goods), tons, pay, penalty: Math.floor((pay * JOBS.penaltyPercent) / 100), deadline: deadlineFor(s, d.hours, JOBS.haulTime, JOBS.haulSlackDays), stores: true, why: war.entry }));
      }
    }
  }
  if (offers(s, a, 'smuggle')) {
    // A load banned where it goes, from the fence's own stores: the ban's entry is why it pays.
    const cands: { d: { to: number; hours: number }; good: Good; entry: number }[] = [];
    for (const d of places) {
      const owner = sec.places[d.to]!.owner;
      if (owner < 0) continue;
      for (const l of sec.polities[owner]!.laws) {
        if (l.status !== 'banned' || !GOODS.includes(l.subject as Good)) continue;
        cands.push({ d, good: l.subject as Good, entry: l.entry });
      }
    }
    if (cands.length) {
      const c = pick(r, cands);
      const tons = nextRange(r, CONTACT_JOBS.smuggleTons[0], CONTACT_JOBS.smuggleTons[1]);
      const pay = withEdge(s, FREIGHT_PER_TON_DAY * tons * daysOf(c.d.hours) * CONTACT_JOBS.smuggleTimes);
      out.push(slip(s, a, { kind: 'haul', to: c.d.to, good: c.good, tons, pay, penalty: tons * BASE_PRICE[c.good] * 2, deadline: deadlineFor(s, c.d.hours, JOBS.haulTime, JOBS.haulSlackDays), stores: true, smuggle: true, why: c.entry }));
    }
  }
  if (offers(s, a, 'idea')) {
    const j = badIdea(s, a);
    if (j) out.push(j);
  }
  return out;
}

// ---- Bad ideas (SPEC 7.1) ----

/** The latest entry of a kind naming someone in a slot. */
function latest(s: GameState, kind: string, slot: string, value: string): number {
  for (let i = s.sector.chronicle.length - 1; i >= 0; i--) {
    const e = s.sector.chronicle[i]!;
    if (e.kind === kind && e.slots[slot] === value) return i;
  }
  return -1;
}

const isPort = (s: GameState, place: number) => s.sector.ports.some((p) => p.place === place) && s.sector.places[place]!.abandoned < 0;

/** A bad idea a contact could put to her (SPEC 7.1), from a cause the chronicle has; the first kind that has one. */
function badIdea(s: GameState, a: Acquaintance): Job | null {
  for (const id of IDEA_ORDER) {
    if (!(BAD_IDEAS[id].from as readonly string[]).includes(a.kind)) continue;
    const j = ideaOf(s, a, id);
    if (j) return j;
  }
  return null;
}

/** Days at cruise over a list of legs, or -1 if any is unreachable. */
function legsDays(s: GameState, legs: number[]): number {
  let days = 0;
  for (let i = 1; i < legs.length; i++) {
    if (legs[i] === legs[i - 1]) continue;
    const r = routeBetween(s.sector, legs[i - 1]!, legs[i]!);
    if (!r) return -1;
    days += daysOf(r.hours);
  }
  return Math.max(1, days);
}

function ideaOf(s: GameState, a: Acquaintance, id: BadIdea): Job | null {
  const sec = s.sector;
  const r = s.rng.trust;
  const b = BAD_IDEAS[id];
  const make = (kind: Job['kind'], places: number[], polity: number, slots: Record<string, string | number>, why: number, o: Partial<Job> = {}): Job | null => {
    const days = legsDays(s, [a.place, ...places]);
    if (days < 0 || days > JOBS.maxDays * 2) return null;
    const pay = withEdge(s, b.fee + b.perDay * days);
    const idea: IdeaJob = { id, step: 0, places, slots: { ...slots, contact: `#p${a.note}` }, polity, aboard: false };
    return slip(s, a, { kind, to: places[places.length - 1]!, pay, penalty: Math.floor((pay * b.penaltyPercent) / 100), deadline: s.time + (days * 2 + 10) * DAY, why, idea, ...o });
  };
  if (id === 'lift') {
    // An exile who wants to go home, to the place that put them out: whoever holds it now would object.
    // Not one she is carrying already, or has on a table.
    const taken = [...s.contracts, ...s.board].filter((j) => j.idea?.id === 'lift').map((j) => j.idea!.slots.exile);
    const exiles = sec.people.filter((p) => alive(p) && p.trade === 'exile' && isPort(s, p.home) && !unavailable(s, p.id) && !taken.includes(`#p${p.id}`));
    for (const p of exiles) {
      const e = latest(s, 'exiled', 'person', `#p${p.id}`);
      const home = e >= 0 ? Number(String(sec.chronicle[e]!.slots.place).slice(2)) : -1;
      if (home < 0 || home === p.home || !isPort(s, home) || sec.places[home]!.owner < 0) continue;
      const j = make('fare', [p.home, home], sec.places[home]!.owner, { exile: `#p${p.id}`, from: `#l${p.home}`, home: `#l${home}`, gov: `#g${sec.places[home]!.owner}` }, e, { who: 'fare.exile' });
      if (j) return j;
    }
    return null;
  }
  if (id === 'blockade') {
    for (const war of sec.wars) {
      if (war.ended >= 0 || war.blockade < 0) continue;
      const e = latest(s, 'blockade', 'war', `#w${war.id}`);
      if (e < 0) continue;
      const by = Number(String(sec.chronicle[e]!.slots.polity).slice(2));
      const other = Number(String(sec.chronicle[e]!.slots.other).slice(2));
      const port = sec.ports.map((p) => p.place).filter((x) => sec.places[x]!.system === war.blockade && sec.places[x]!.owner === other).sort((x, y) => x - y)[0];
      if (port === undefined || port === a.place) continue;
      const goods = (['medicine', 'rations'] as const).filter((g) => lawAt(s, port, g) !== 'banned');
      if (!goods.length) continue;
      const tons = nextRange(r, BAD_IDEAS.blockade.tons[0], BAD_IDEAS.blockade.tons[1]);
      const j = make('haul', [port], by, { war: `#w${war.id}`, blockader: `#g${by}`, other: `#g${other}`, place: `#l${port}` }, e, { good: goods[0]!, tons, stores: true });
      if (j) return j;
    }
    return null;
  }
  // The grudge: a rival of theirs, alive, at a port of their own; their books fetched back here.
  const p = sec.people[a.note]!;
  for (const rv of p.rivals) {
    const q = sec.people[rv.who];
    if (!q || !alive(q) || q.home === a.place || !isPort(s, q.home) || unavailable(s, q.id)) continue;
    const j = make('courier', [q.home, a.place], sec.places[q.home]!.owner, { rival: `#p${q.id}`, place: `#l${q.home}`, back: `#l${a.place}` }, rv.entry);
    if (j) return j;
  }
  return null;
}

/** A bad idea's step due where she is (SPEC 7.1): its event fires, unless another is showing. */
export function ideaHere(s: GameState): void {
  const here = s.ship.docked;
  if (here === null || s.event) return;
  for (const j of s.contracts) {
    const i = j.idea;
    if (!i || i.places[i.step] !== here) continue;
    const e = eventById(BAD_IDEAS[i.id].steps[i.step]!);
    if (!e) continue;
    fire(s, e, {}, { ...i.slots, place: `#l${here}` }, j.id);
    return;
  }
}

/** A bad idea moves on (an event's effect): the next step; done (settled and paid); or failed (the penalty, their goods lost). */
export function ideaMoves(s: GameState, jobId: number, then: 'next' | 'done' | 'fail'): void {
  const j = s.contracts.find((x) => x.id === jobId);
  const i = j?.idea;
  if (!j || !i) return;
  if (then === 'next') {
    i.step++;
    if (i.id === 'lift') {
      i.aboard = true;
      // A person carried as cargo (SPEC 12.2): a hand who holds the line takes it badly.
      for (const p of crewOf(s)) if (p.crew!.lines.some((l) => l.id === 'noPeopleCargo')) crossLine(s, p, 'noPeopleCargo');
    }
    addLog(s, 'log.idea.next', { place: `#l${i.places[i.step]}` });
    return;
  }
  if (then === 'done') {
    // Their goods are handed over with it.
    settle(s, j);
    return;
  }
  failIdea(s, j);
}

/** A bad idea gone wrong: the contact's penalty, their goods gone, the passenger gone. */
function failIdea(s: GameState, j: Job): void {
  s.ship.cargo = s.ship.cargo.filter((l) => l.job !== j.id);
  j.deadline = -1;
  j.expires = -1;
  // Settled as failed: nothing paid, the penalty charged, trust lost (trust.ts `contactJobSettled`).
  settle(s, j, true);
  addLog(s, 'log.idea.failed');
}

/** The lift's passenger found aboard by the government that put them out (SPEC 13.3): harbouring, and the job is lost. */
export function liftFound(s: GameState, polity: number): Job | null {
  const j = s.contracts.find((x) => x.idea?.id === 'lift' && x.idea.aboard && x.idea.polity === polity);
  if (!j) return null;
  addLog(s, 'log.idea.liftTaken', { person: String(j.idea!.slots.exile) });
  failIdea(s, j);
  return j;
}
