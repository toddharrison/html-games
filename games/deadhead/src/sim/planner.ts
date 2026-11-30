// The planner (SPEC 10.3, 10.4): the captain's hours ahead as blocks, each a choice done at a station. The
// plan plays in lapse pace: as each block begins the captain is sent to its station (walking is charged to
// the block). An incident breaks it; once nothing urgent remains the player re-plans what is left, and an
// unfinished block carries over. The accounts, done at the desk, turn the shoebox into a ledger (SPEC 18.6).

import { FILL_DAY, FILL_FIRST_DAY, PLAN_ACTS, PLAN_MOST_HOURS, PLAN_STATION, SLEEP_HOURS } from '../content/plan.ts';
import { HOUR } from '../content/tuning.ts';
import type { Plan as DeckPlan } from './deck.ts';
import { CAPTAIN } from './newGame.ts';
import type { GameState, PlanAct, PlanBlock } from './state.ts';
import { giveTask, stationSpot } from './tasks.ts';

/** The station a choice is done at: the first fixture of its kind that can be used from inside. */
export function planStation(plan: DeckPlan, act: PlanAct): string | null {
  const kind = PLAN_STATION[act];
  return plan.fixtures.filter((f) => f.kind === kind).find((f) => stationSpot(plan, f.id))?.id ?? null;
}

function planValid(blocks: readonly PlanBlock[]): boolean {
  let total = 0;
  for (const b of blocks) {
    if (!PLAN_ACTS.includes(b.act) || !Number.isInteger(b.hours) || b.hours < 1) return false;
    total += b.hours;
  }
  return blocks.length > 0 && total <= PLAN_MOST_HOURS;
}

export function planHours(blocks: readonly PlanBlock[]): number {
  return blocks.reduce((n, b) => n + b.hours, 0);
}

/** "Fill it for me" (SPEC 10.3), for `hours`: the helm by day, sleep by night, the accounts once. */
export function fillPlan(hours: number): PlanBlock[] {
  const out: PlanBlock[] = [];
  let left = Math.max(1, hours);
  for (let day = 0; left > 0; day++) {
    for (const b of day === 0 ? FILL_FIRST_DAY : FILL_DAY) {
      if (left <= 0) break;
      const h = Math.min(b.hours, left);
      const last = out[out.length - 1];
      if (last && last.act === b.act) last.hours += h;
      else out.push({ act: b.act, hours: h });
      left -= h;
    }
  }
  return out;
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

/** Which block is playing at `time`: its index, or blocks.length once the plan is spent. */
function blockAt(blocks: readonly PlanBlock[], elapsed: number): number {
  let end = 0;
  for (let i = 0; i < blocks.length; i++) {
    end += blocks[i]!.hours * HOUR;
    if (elapsed < end) return i;
  }
  return blocks.length;
}

/** What is left of the plan from now: the current block's remaining whole hours, then the rest. */
export function planLeft(s: GameState): PlanBlock[] {
  const p = s.plan;
  if (!p) return [];
  const elapsed = s.time - p.start;
  const i = blockAt(p.blocks, elapsed);
  if (i >= p.blocks.length) return [];
  let start = 0;
  for (let k = 0; k < i; k++) start += p.blocks[k]!.hours * HOUR;
  const left = Math.ceil((start + p.blocks[i]!.hours * HOUR - elapsed) / HOUR);
  return [{ act: p.blocks[i]!.act, hours: Math.max(1, left) }, ...p.blocks.slice(i + 1).map((b) => ({ ...b }))];
}

export function setPlan(s: GameState, blocks: PlanBlock[]): boolean {
  if (!planValid(blocks) || s.flight === null) return false;
  s.plan = { start: s.time, blocks: blocks.map((b) => ({ act: b.act, hours: b.hours })), at: -1, broken: false };
  return true;
}

/** Play the plan: in lapse, with nothing urgent, send the captain to each block's station as it begins. */
export function planStep(s: GameState, plan: DeckPlan): void {
  const p = s.plan;
  if (!p || p.broken || s.clock.pace !== 'lapse' || s.alerts.length > 0 || s.event) return;
  const i = blockAt(p.blocks, s.time - p.start);
  if (i === p.at) return;
  const was = p.at >= 0 ? p.blocks[p.at] : undefined;
  const me = s.people.find((x) => x.id === CAPTAIN)!;
  if (was?.act === 'accounts' && me.task?.kind === 'man' && me.task.doing && me.task.station === planStation(plan, 'accounts')) s.ledgerAt = s.time;
  p.at = i;
  const b = p.blocks[i];
  if (!b) return;
  const station = planStation(plan, b.act);
  if (station) giveTask(plan, me, { kind: 'man', station, doing: false });
}
