// The planner (SPEC 10.3, 10.4): the hours ahead as blocks, a row for each person aboard, each block a choice
// done at a station. The plan plays in lapse pace: as each block begins its person is sent to its station
// (walking is charged to the block). An order holds over the plan (SPEC 9.4). An incident breaks it; once
// nothing urgent remains the player re-plans what is left, and an unfinished block carries over. The accounts,
// done at the desk, turn the shoebox into a ledger (SPEC 18.6). "Fill it for me" is a fair rota (SPEC 10.3).

import { CAPTAIN_ONLY, FILL_DAY, FILL_FIRST_DAY, FILL_KEEPS, PLAN_ACTS, PLAN_FILLS, PLAN_MOST_HOURS, PLAN_STATION, ROTA, SLEEP_HOURS, TEND_FROM, TEND_FROM_ACTS } from '../content/plan.ts';
import { SKILLS } from '../content/start.ts';
import { HOUR } from '../content/tuning.ts';
import { skillOf } from './body.ts';
import { bondOf, captainBed } from './crew.ts';
import { fixture, spots, type Plan as DeckPlan } from './deck.ts';
import { CAPTAIN } from './newGame.ts';
import type { GameState, Person, PlanAct, PlanBlock, PlanRow, Skill, Task } from './state.ts';
import { giveTask, partSpot, stationSpot } from './tasks.ts';
import { COMPONENTS } from '../content/ships/components.ts';
import type { ComponentId } from '../content/ships/format.ts';
import { BEASTS, MAKE } from '../content/upkeep.ts';
import { beastTons, sinceFed, tendRefused, tendStation, tendWork } from './beasts.ts';
import { part } from './ship.ts';
import { workFixture } from './upkeep.ts';
import { planTalk, quietTalk } from './talk.ts';

/** The station a choice is done at: the first fixture of its kind that can be used from inside. */
export function planStation(plan: DeckPlan, act: PlanAct): string | null {
  const kind = PLAN_STATION[act];
  return plan.fixtures.filter((f) => f.kind === kind).find((f) => stationSpot(plan, f.id))?.id ?? null;
}

function blocksValid(s: GameState, who: number, blocks: readonly PlanBlock[]): boolean {
  let total = 0;
  for (const b of blocks) {
    if (!PLAN_ACTS.includes(b.act) || !Number.isInteger(b.hours) || b.hours < 1) return false;
    if (who !== CAPTAIN && (CAPTAIN_ONLY as readonly string[]).includes(b.act)) return false;
    if (b.act === 'talk' && !s.people.some((p) => p.id === b.with && p.role === 'crew')) return false;
    if (b.act === 'train' && !(SKILLS as readonly string[]).includes(b.skill ?? '')) return false;
    if (b.part !== undefined && !COMPONENTS.includes(b.part)) return false;
    total += b.hours;
  }
  return blocks.length > 0 && total <= PLAN_MOST_HOURS;
}

export function planHours(blocks: readonly PlanBlock[]): number {
  return blocks.reduce((n, b) => n + b.hours, 0);
}

function push(out: PlanBlock[], act: PlanAct, h: number): void {
  const last = out[out.length - 1];
  if (last && last.act === act) last.hours += h;
  else out.push({ act, hours: h });
}

/** "Fill it for me" (SPEC 10.3) for a captain alone, for `hours`: the helm by day, sleep by night, the accounts once. */
export function fillPlan(hours: number): PlanBlock[] {
  const out: PlanBlock[] = [];
  let left = Math.max(1, hours);
  for (let day = 0; left > 0; day++) {
    for (const b of day === 0 ? FILL_FIRST_DAY : FILL_DAY) {
      if (left <= 0) break;
      const h = Math.min(b.hours, left);
      push(out, b.act, h);
      left -= h;
    }
  }
  return out;
}

/**
 * "Fill it for me" with crew (SPEC 10.3, 10.5): a fair rota. Each person sleeps 8 h, their sleep staggered so
 * someone is always up; hour by hour the helm goes to the best pilot awake, then the engine board to the best
 * mechanic, then the sensors; each eats at a mealtime they are awake for, a cook at the stove the hour before;
 * the rest rest. The captain does the accounts once, the first day. A captain alone gets `fillPlan`.
 */
export function fillWatchBill(s: GameState, hours: number): PlanRow[] {
  return withTending(s, rota(s, hours));
}

/**
 * Beasts aboard (SPEC 8.2): an hour each day, from `TEND_FROM`, to feed them, taken from whoever is least needed
 * then (the sensors, a rest, the engine board, else the helm).
 */
function withTending(s: GameState, rows: PlanRow[]): PlanRow[] {
  if (!beastTons(s)) return rows;
  const hrs = rows.map((r) => hourly(r.blocks));
  const total = Math.max(0, ...hrs.map((h) => h.length));
  for (let day = 0; day * 24 + TEND_FROM < total; day++) {
    find: for (const act of TEND_FROM_ACTS) {
      for (let h = day * 24 + TEND_FROM; h < Math.min(total, day * 24 + 24); h++) {
        const i = hrs.findIndex((row) => row[h]?.act === act);
        if (i < 0) continue;
        hrs[i]![h] = { act: 'tend', hours: 1 };
        break find;
      }
    }
  }
  return rows.map((r, i) => ({ ...r, blocks: compress(hrs[i]!) }));
}

function rota(s: GameState, hours: number): PlanRow[] {
  if (s.people.length === 1) return [{ who: CAPTAIN, blocks: fillPlan(hours), at: -1 }];
  // The most tired sleep first; among the fresh, the crew before the captain, in ID order.
  const tired = (p: (typeof s.people)[number]) => Math.floor(p.fatigue / (20 * HOUR));
  const people = [...s.people].sort((a, b) => tired(b) - tired(a) || (a.id === CAPTAIN ? 1 : 0) - (b.id === CAPTAIN ? 1 : 0) || a.id - b.id);
  const n = people.length;
  const total = Math.max(1, hours);
  const hourly: PlanAct[][] = people.map(() => []);
  const ate: number[] = people.map(() => -1);
  let accounts = false;
  const best = (cands: number[], k: 'piloting' | 'mechanics' | 'cooking') =>
    cands.sort((a, b) => skillOf(people[b]!, k) - skillOf(people[a]!, k) || people[a]!.id - people[b]!.id)[0];
  for (let h = 0; h < total; h++) {
    const inDay = h % 24;
    const day = Math.floor(h / 24);
    // Person i sleeps from 16 i / (n - 1) for 8 h, so the sleeps are spread over the day and someone is always up.
    const awake = people.map((_, i) => {
      const from = Math.floor(((24 - ROTA.sleep) * i) / (n - 1));
      return inDay < from || inDay >= from + ROTA.sleep;
    });
    const free = people.map((_, i) => i).filter((i) => awake[i]);
    const act: (PlanAct | null)[] = people.map((_, i) => (awake[i] ? null : 'sleep'));
    const take = (i: number | undefined, a: PlanAct) => {
      if (i === undefined) return;
      act[i] = a;
      free.splice(free.indexOf(i), 1);
    };
    // A meal is eaten in the three hours from a mealtime, by everyone awake for it.
    const mealAt = (ROTA.meals as readonly number[]).find((m) => inDay >= m && inDay < m + 3);
    const meal = mealAt !== undefined ? day * 24 + mealAt : -1;
    const hungry = (i: number) => meal >= 0 && ate[i] !== meal;
    // The helm first, never left for a meal if someone else can eat instead.
    const fed = free.filter((i) => !hungry(i));
    const pilot = best(fed.length ? fed : [...free], 'piloting');
    take(pilot, 'helm');
    // Whoever has the helm through a mealtime eats when the window closes, if nobody relieves them sooner.
    if (pilot !== undefined && hungry(pilot) && inDay === (mealAt ?? -9) + 2) ate[pilot] = -2;
    if ((ROTA.meals as readonly number[]).includes((inDay + 1) % 24)) {
      const cooks = free.filter((i) => people[i]!.skills.cooking >= 2);
      take(best(cooks, 'cooking'), 'cook');
    }
    for (const i of [...free]) if (hungry(i)) {
      take(i, 'rest');
      ate[i] = meal;
    }
    take(best([...free], 'mechanics'), 'engine');
    take(free.find(() => true), 'sensors');
    const me = people.findIndex((p) => p.id === CAPTAIN);
    if (!accounts && day === 0 && inDay >= 2 && free.includes(me)) {
      take(me, 'accounts');
      accounts = true;
    }
    for (const i of [...free]) take(i, 'rest');
    act.forEach((a, i) => hourly[i]!.push(a!));
  }
  return people
    .map((p, i) => {
      const blocks: PlanBlock[] = [];
      for (const a of hourly[i]!) push(blocks, a, 1);
      return { who: p.id, blocks, at: -1 };
    })
    .sort((a, b) => (a.who === CAPTAIN ? -1 : b.who === CAPTAIN ? 1 : a.who - b.who));
}

/** A row hour by hour: one block of an hour each. */
export function hourly(blocks: readonly PlanBlock[]): PlanBlock[] {
  return blocks.flatMap((b) => Array.from({ length: b.hours }, () => ({ ...b, hours: 1 })));
}

const same = (a: PlanBlock, b: PlanBlock) => a.act === b.act && a.with === b.with && a.skill === b.skill && a.part === b.part;

/** Blocks with their like neighbours run together. */
export function compress(blocks: readonly PlanBlock[]): PlanBlock[] {
  const out: PlanBlock[] = [];
  for (const b of blocks) {
    const last = out[out.length - 1];
    if (last && same(last, b)) last.hours += b.hours;
    else out.push({ ...b });
  }
  return out;
}

/**
 * Chalk `b` over `n` hours of a row from hour `from` (SPEC 10.3: a block clicked on the board and changed). A row
 * that ends before `from` is rested up to it.
 */
export function replaceHours(blocks: readonly PlanBlock[], from: number, n: number, b: Omit<PlanBlock, 'hours'>): PlanBlock[] {
  const h = hourly(blocks);
  while (h.length < from) h.push({ act: 'rest', hours: 1 });
  for (let i = from; i < from + n; i++) h[i] = { ...b, hours: 1 };
  return compress(h);
}

export type PlanFill = (typeof PLAN_FILLS)[number];

/**
 * One row filled at one thing (SPEC 10.3): its hours as the fair rota has them for sleep, cooking, and the
 * accounts, one meal in each mealtime they are awake for, and every other hour at `fill` (training in `skill`).
 * 'rota' is the fair rota's own row.
 */
export function fillRow(s: GameState, hours: number, who: number, fill: PlanFill, skill: Skill = 'mechanics'): PlanBlock[] {
  const rota = hourly(fillWatchBill(s, hours).find((r) => r.who === who)?.blocks ?? []);
  if (fill === 'rota') return compress(rota);
  const ate: number[] = [];
  const out = rota.map((b, h) => {
    if ((FILL_KEEPS as readonly string[]).includes(b.act)) return b;
    const meal = (ROTA.meals as readonly number[]).find((m) => h % 24 >= m && h % 24 < m + 3);
    const at = Math.floor(h / 24) * 24 + (meal ?? 0);
    if (meal !== undefined && !ate.includes(at)) {
      ate.push(at);
      return { act: 'rest' as const, hours: 1 };
    }
    return fill === 'train' ? { act: fill, hours: 1, skill } : { act: fill, hours: 1 };
  });
  return compress(out);
}

/** Days of the plan with less than 8 h of sleep planned (SPEC 10.3), counted from 1, whole days only. */
export function shortOfSleep(blocks: readonly PlanBlock[]): number[] {
  const hours: PlanAct[] = [];
  for (const b of blocks) for (let i = 0; i < b.hours; i++) hours.push(b.act);
  const out: number[] = [];
  for (let d = 0; (d + 1) * 24 <= hours.length; d++) {
    if (hours.slice(d * 24, d * 24 + 24).filter((a) => a === 'sleep').length < SLEEP_HOURS) out.push(d + 1);
  }
  return out;
}

/** Hours of `total` with nobody planned at the helm (SPEC 10.3's flag). */
export function bridgeEmpty(rows: readonly { blocks: readonly PlanBlock[] }[], total: number): number {
  let n = 0;
  for (let h = 0; h < total; h++) if (!rows.some((r) => actAt(r.blocks, h) === 'helm')) n++;
  return n;
}

function actAt(blocks: readonly PlanBlock[], hour: number): PlanAct | null {
  let end = 0;
  for (const b of blocks) {
    end += b.hours;
    if (hour < end) return b.act;
  }
  return null;
}

/** Which block is playing at `time`: its index, or blocks.length once the plan is spent. */
function blockAt(blocks: readonly PlanBlock[], elapsed: number): number {
  let end = 0;
  for (let i = 0; i < blocks.length; i++) {
    end += blocks[i]!.hours * HOUR;
    if (elapsed < end) return i;
  }
  return blocks.length;
}

function rowLeft(s: GameState, row: PlanRow): PlanBlock[] {
  const elapsed = s.time - s.plan!.start;
  const i = blockAt(row.blocks, elapsed);
  if (i >= row.blocks.length) return [];
  let start = 0;
  for (let k = 0; k < i; k++) start += row.blocks[k]!.hours * HOUR;
  const left = Math.ceil((start + row.blocks[i]!.hours * HOUR - elapsed) / HOUR);
  return [{ ...row.blocks[i]!, hours: Math.max(1, left) }, ...row.blocks.slice(i + 1).map((b) => ({ ...b }))];
}

/** What is left of the captain's plan from now: the current block's remaining whole hours, then the rest. */
export function planLeft(s: GameState): PlanBlock[] {
  const row = s.plan?.rows.find((r) => r.who === CAPTAIN);
  return row ? rowLeft(s, row) : [];
}

/** What is left of every row, for re-planning. */
export function rowsLeft(s: GameState): PlanRow[] {
  return (s.plan?.rows ?? []).map((r) => ({ who: r.who, blocks: rowLeft(s, r), at: -1 }));
}

/**
 * Set the plan: the captain's blocks, and the crew's rows as given or else from the rota. A row for someone
 * not aboard, or a choice they can't make, refuses the whole plan.
 */
export function setPlan(s: GameState, blocks: PlanBlock[], given?: { who: number; blocks: PlanBlock[] }[]): boolean {
  if (s.flight === null || !blocksValid(s, CAPTAIN, blocks)) return false;
  const hours = planHours(blocks);
  const auto = fillWatchBill(s, hours);
  const rows: PlanRow[] = [{ who: CAPTAIN, blocks: blocks.map((b) => ({ ...b })), at: -1 }];
  for (const p of s.people) {
    if (p.id === CAPTAIN) continue;
    const g = given?.find((r) => r.who === p.id);
    if (g && !blocksValid(s, p.id, g.blocks)) return false;
    rows.push({ who: p.id, blocks: (g ? g.blocks : auto.find((r) => r.who === p.id)!.blocks).map((b) => ({ ...b })), at: -1 });
  }
  if (given?.some((g) => !rows.some((r) => r.who === g.who))) return false;
  s.plan = { start: s.time, rows, broken: false };
  return true;
}

/** A seat at the mess table by bonds (SPEC 12.3): beside friends, away from friction; alone at the counter if it must be. */
export function seatFor(s: GameState, plan: DeckPlan, p: Person): { station: string; spot?: number } | null {
  const table = planStation(plan, 'rest');
  if (!table) return null;
  const f = fixture(plan, table)!;
  const seats = spots(f);
  const taken = (i: number) =>
    s.people.some((q) => q.id !== p.id && q.task?.kind === 'man' && q.task.station === table && (q.task.spot ?? 0) === i);
  let bestSeat = -1;
  let bestScore = -1000;
  seats.forEach((st, i) => {
    if (taken(i)) return;
    let score = 0;
    for (const q of s.people) {
      if (q.id === p.id || q.task?.kind !== 'man' || q.task.station !== table) continue;
      const o = seats[q.task.spot ?? 0]!;
      const near = Math.abs(o.x - st.x) + Math.abs(o.y - st.y) <= 2;
      if (near) score += p.role === 'crew' && q.role === 'crew' ? bondOf(s, p.id, q.id) : 5;
    }
    if (score > bestScore) {
      bestScore = score;
      bestSeat = i;
    }
  });
  // Nobody they can sit near: they eat alone at the counter.
  if (bestSeat < 0 || bestScore <= -30) {
    const counter = plan.fixtures.find((x) => x.kind === 'counter' && stationSpot(plan, x.id));
    return counter ? { station: counter.id } : bestSeat >= 0 ? { station: table, spot: bestSeat } : null;
  }
  return { station: table, spot: bestSeat };
}

/** The task a block asks of its person, at its station. */
export function blockTask(s: GameState, plan: DeckPlan, p: Person, b: PlanBlock): Task | null {
  if (b.act === 'sleep') {
    if (p.crew) return { kind: 'man', station: p.crew.berth.station, spot: p.crew.berth.spot, doing: false };
    const bed = captainBed(plan);
    return bed ? { kind: 'man', station: bed, doing: false } : null;
  }
  if (b.act === 'rest' || b.act === 'talk') {
    const seat = seatFor(s, plan, p);
    return seat ? { kind: 'man', ...seat, doing: false } : null;
  }
  // Maintenance (SPEC 8.6): the part named, else the neediest worked from inside; nothing if all are at their ceilings.
  if (b.act === 'maintain') {
    const id = b.part ?? neediest(s, plan);
    const spot = id ? partSpot(s, plan, id, workFixture(s, plan, id)) : null;
    if (!id || !spot || spot.out || part(s, id).condition >= part(s, id).ceiling) return null;
    return { kind: 'maintain', component: id, fixture: workFixture(s, plan, id), at: spot.at, out: false, until: -1, doing: false };
  }
  if (b.act === 'tend') {
    const station = tendStation(plan);
    return station && beastTons(s) > 0 && !tendRefused(s, plan) && sinceFed(s) >= BEASTS.fedFor * HOUR ? { kind: 'tend', station, left: tendWork(s), doing: false } : null;
  }
  if (b.act === 'make') {
    const bench = planStation(plan, 'make');
    return bench && s.ship.spares.salvaged >= MAKE.takes ? { kind: 'make', station: bench, done: 0, doing: false } : null;
  }
  const station = planStation(plan, b.act);
  if (!station) return null;
  if (b.act === 'train' && b.skill) return { kind: 'man', station, doing: false, skill: b.skill };
  return { kind: 'man', station, doing: false };
}

/** The part most below its ceiling that can be maintained from inside (SPEC 8.6), or null. */
export function neediest(s: GameState, plan: DeckPlan): ComponentId | null {
  let best: ComponentId | null = null;
  let gap = 0;
  for (const c of s.ship.components) {
    if (c.id === 'hull' || c.fault) continue;
    const spot = partSpot(s, plan, c.id, workFixture(s, plan, c.id));
    if (!spot || spot.out) continue;
    const g = c.ceiling - c.condition;
    if (g > gap) {
      gap = g;
      best = c.id;
    }
  }
  return best;
}

/** Play the plan: in lapse, with nothing urgent, send each person to their block's station as it begins. */
export function planStep(s: GameState, plan: DeckPlan): void {
  const p = s.plan;
  if (!p || p.broken || s.clock.pace !== 'lapse' || s.alerts.length > 0 || s.event) return;
  for (const row of p.rows) {
    const who = s.people.find((x) => x.id === row.who);
    if (!who || who.dozing) continue;
    const i = blockAt(row.blocks, s.time - p.start);
    const changed = i !== row.at;
    // Someone with nothing to do mid-block (a repair done, an order stood down) goes back to the block.
    if (!changed && (who.task || who.path.length > 0)) continue;
    const was = row.at >= 0 ? row.blocks[row.at] : undefined;
    if (changed && row.who === CAPTAIN) {
      if (was?.act === 'accounts' && who.task?.kind === 'man' && who.task.doing && who.task.station === planStation(plan, 'accounts')) s.ledgerAt = s.time;
      if (was?.act === 'talk' && was.with !== undefined) quietTalk(s, plan, was.with);
      const now = row.blocks[i];
      if (now?.act === 'talk' && now.with !== undefined) planTalk(s, plan, now.with);
    }
    row.at = i;
    // An order holds until done or replaced, and a repair is finished (SPEC 9.4); someone being talked to stays.
    if (who.task?.ordered || who.task?.kind === 'repair' || who.task?.kind === 'fetch' || who.task?.kind === 'suit' || who.task?.kind === 'douse' || s.talking?.who === who.id) continue;
    const b = row.blocks[i];
    if (!b) continue;
    const task = blockTask(s, plan, who, b);
    if (task) giveTask(plan, who, task);
  }
}
