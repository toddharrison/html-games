// Tasks (SPEC 9.2, 9.3): a place, a kind, and an amount of work. One at a time per person; starting another
// drops the first, but work done on a repair stays on the fault. Manning a station has no end. A station
// is a fixture used from one of its use spots (SPEC 8.2); a component is worked on from its work spot.

import { STATION_KINDS, type ComponentId } from '../content/ships/format.ts';
import { RATE_TENTHS_AT_ZERO, RATE_TENTHS_PER_SKILL } from '../content/tuning.ts';
import { fixture, spots, workSpot, type Plan } from './deck.ts';
import { startFlight } from './flight.ts';
import { courseRefused } from './course.ts';
import { sendTo } from './walk.ts';
import { addLog } from './log.ts';
import { part } from './ship.ts';
import type { GameState, Node, Person, Task } from './state.ts';

/** SPEC 9.2: work rate in tenths, 6 at skill 0 to 16 at skill 5. */
export function rateTenths(skill: number): number {
  return RATE_TENTHS_AT_ZERO + RATE_TENTHS_PER_SKILL * skill;
}

/** Give a person a task and send them to its place. False if there is no way there. */
export function giveTask(plan: Plan, p: Person, task: Task): boolean {
  const at = taskPlace(plan, task);
  if (!at || !sendTo(plan, p, at)) return false;
  p.task = task;
  return true;
}

/** The tile a task is done on. */
export function taskPlace(plan: Plan, t: Task): Node | null {
  if (t.kind === 'repair') {
    const w = workSpot(plan, t.component);
    return w ? { deck: w.deck, x: w.x, y: w.y } : null;
  }
  return stationSpot(plan, t.station, t.kind === 'man' ? t.spot : undefined);
}

/** The use spot a person mans a fixture from: the one asked for, else its first. Null if it has none inside. */
export function stationSpot(plan: Plan, id: string, spot?: number): Node | null {
  const f = fixture(plan, id);
  if (!f || f.external) return null;
  const s = spots(f)[spot ?? 0];
  return s ? { deck: s.deck, x: s.x, y: s.y } : null;
}

function finishRepair(s: GameState, p: Person, id: ComponentId): void {
  const c = part(s, id);
  c.fault = null;
  c.patches++;
  s.ship.spares--;
  s.alerts = s.alerts.filter((a) => a.component !== id);
  p.task = null;
  addLog(s, 'log.repaired', { part: `@part.${id}`, spares: s.ship.spares });
  s.saveMarks++;
}

/** Each person's task, in ID order. `free[i]` is the ds person i had left after walking this step. */
export function tasksStep(s: GameState, plan: Plan, free: number[]): void {
  s.people.forEach((p, i) => {
    const t = p.task;
    if (!t) return;
    if (!t.doing) {
      if (p.path.length > 0) return;
      const at = taskPlace(plan, t);
      if (!at || at.deck !== p.at.deck || at.x !== p.at.x || at.y !== p.at.y) {
        p.task = null;
        return;
      }
      t.doing = true;
      if (t.kind === 'depart') {
        p.task = { kind: 'man', station: t.station, doing: true };
        if (!courseRefused(s, t.to, t.burn)) startFlight(s, t.to, t.burn);
        return;
      }
    }
    if (t.kind === 'repair') {
      const f = part(s, t.component).fault;
      if (!f || s.ship.spares <= 0) {
        p.task = null;
        return;
      }
      f.done = Math.min(f.need, f.done + free[i]! * rateTenths(p.skills.mechanics));
      if (f.done >= f.need) finishRepair(s, p, t.component);
    }
  });
}

/** What can be done at a station or a component, for the menu (SPEC 18.3). `why` is a text key. */
export interface Choice {
  act: 'man' | 'depart' | 'repair' | 'read' | 'plot' | 'burn' | 'ashore';
  to?: number;
  ok: boolean;
  why?: string;
  /** The course plotted on the chart. */
  plotted?: boolean;
}

/** What can be done at a fixture (as a station). Nothing for one with no use spot inside. */
export function stationChoices(s: GameState, plan: Plan, id: string): Choice[] {
  const st = fixture(plan, id);
  if (!st || !STATION_KINDS.includes(st.kind) || !stationSpot(plan, id)) return [];
  if (st.kind === 'helm') {
    const out: Choice[] = [{ act: 'man', ok: true }];
    if (s.course && s.ship.docked !== null) {
      const why = courseRefused(s, s.course.to, s.course.burn);
      out.push({ act: 'depart', to: s.course.to, ok: !why, ...(why ? { why } : {}), plotted: true });
    }
    for (const to of destinations(s)) if (to !== s.course?.to) out.push({ act: 'depart', to, ok: !courseRefused(s, to, 'cruise'), ...(courseRefused(s, to, 'cruise') ? { why: courseRefused(s, to, 'cruise')! } : {}) });
    if (s.ship.docked !== null) out.push({ act: 'plot', ok: true });
    if (s.flight) out.push({ act: 'burn', ok: true });
    if (s.ship.docked === null) out.push({ act: 'depart', ok: false, why: 'why.notDocked' });
    return out;
  }
  if (st.kind === 'board' || st.kind === 'console') return [{ act: 'man', ok: true }];
  // Ashore through the airlock (SPEC 4.2): the port's papers are read standing at the lock.
  if (st.kind === 'lock') return s.ship.docked !== null ? [{ act: 'ashore', ok: true }, { act: 'man', ok: true, why: 'why.nothingYet' }] : [{ act: 'ashore', ok: false, why: 'why.notDocked' }];
  // The logbook is kept at the captain's desk (SPEC 8.11): reading it means sitting there.
  if (st.kind === 'desk') return [{ act: 'read', ok: true }];
  return [{ act: 'man', ok: true, why: 'why.nothingYet' }];
}

export function componentChoices(s: GameState, plan: Plan, id: ComponentId): Choice[] {
  const c = part(s, id);
  if (!workSpot(plan, id)) return [{ act: 'repair', ok: false, why: 'why.noPlace' }];
  if (!c.fault) return [{ act: 'repair', ok: false, why: 'why.noFault' }];
  if (s.ship.spares <= 0) return [{ act: 'repair', ok: false, why: 'why.noSpares' }];
  return [{ act: 'repair', ok: true }];
}

/** Where she can sail from where she is docked: the other ports in her system, nearest first (M1a). */
export function destinations(s: GameState): number[] {
  const from = s.ship.docked;
  if (from === null) return [];
  return s.sector.distances
    .filter((d) => d.a === from || d.b === from)
    .sort((a, b) => a.hours - b.hours || Math.min(a.a, a.b) - Math.min(b.a, b.b))
    .map((d) => (d.a === from ? d.b : d.a));
}
