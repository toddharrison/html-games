// Yards and spares (SPEC 8.10, 8.6, 6.6): a port with a shipyard repairs, brings parts up, and overhauls them
// (restoring the ceiling), and sells spares of every grade; any dock office's chandler sells used and salvaged.
// Yard work charges its time: the hours pass in port and she can't cast off until it is done (SPEC 4.3).
// Refits within a hull are M9. A yard bill she can't pay goes through `shortOfCash` (the seam for new debt).

import { CONDITION_POINT, HOUR } from '../content/tuning.ts';
import { CEILING, CHANDLER_PERCENT, GRADES, MEDICAL, RACKS, SPARE_PRICE, YARD, type Grade } from '../content/upkeep.ts';
import type { ComponentId } from '../content/ships/format.ts';
import { addLog } from './log.ts';
import { shortOfCash, spend } from './money.ts';
import { portOf, startWait } from './port.ts';
import { part, points } from './ship.ts';
import type { GameState } from './state.ts';
import { faultKind } from './upkeep.ts';

/** Is there a yard where she is docked? */
export function yardHere(s: GameState): boolean {
  return s.ship.docked !== null && !!portOf(s, s.ship.docked)?.yard;
}

/** A spare's price here, or 0 if it isn't sold here: every grade at a yard, used and salvaged at the chandler's dearer. */
export function sparePrice(s: GameState, g: Grade): number {
  if (s.ship.docked === null) return 0;
  if (yardHere(s)) return SPARE_PRICE[g];
  return g === 'new' ? 0 : Math.ceil((SPARE_PRICE[g] * CHANDLER_PERCENT) / 100);
}

export function rackRoom(s: GameState): number {
  return RACKS[s.ship.plan as keyof typeof RACKS] - GRADES.reduce((n, g) => n + s.ship.spares[g], 0);
}

export function buySpares(s: GameState, g: Grade, n: number): boolean {
  const price = sparePrice(s, g);
  if (!price || n < 1 || n > rackRoom(s) || n * price > s.money) return false;
  spend(s, 'upkeep', n * price);
  s.ship.spares[g] += n;
  addLog(s, 'log.sparesBought', { n, grade: `@grade.${g}`, cost: n * price });
  return true;
}

/** Room left in the medicine cabinet, in packs (SPEC 8.7). */
export function cabinetRoom(s: GameState): number {
  return MEDICAL.room[s.ship.plan as keyof typeof MEDICAL.room] - s.ship.medical;
}

/** Medical stores from the dock office (SPEC 6.6, 8.7): any port, a pack at a time. */
export function buyMedical(s: GameState, n: number): boolean {
  if (s.ship.docked === null || n < 1 || n > cabinetRoom(s) || n * MEDICAL.price > s.money) return false;
  spend(s, 'medical', n * MEDICAL.price);
  s.ship.medical += n;
  addLog(s, 'log.medicalBought', { n, cost: n * MEDICAL.price });
  return true;
}

/** What a yard job costs and how long it takes (SPEC 8.10, tuning), or null if there is nothing to do. */
export function yardQuote(s: GameState, job: 'repair' | 'bringUp' | 'overhaul', id: ComponentId): { cost: number; hours: number } | null {
  const c = part(s, id);
  if (job === 'repair') {
    const k = c.fault ? faultKind(c.fault.kind, id) : c.tell?.seen ? faultKind(c.tell.kind, id) : c.jury >= 0 ? faultKind(c.juryKind, id) : null;
    if (!k) return null;
    return { cost: YARD.repair * k.difficulty + SPARE_PRICE.used, hours: YARD.repairHours };
  }
  if (job === 'bringUp') {
    const gap = points(c.ceiling) - points(c.condition);
    if (gap <= 0) return null;
    return { cost: gap * YARD.perPoint, hours: Math.max(1, Math.ceil(gap / YARD.pointsPerHour)) };
  }
  const below = CEILING.overhaul - points(c.ceiling);
  if (below <= 0 && points(c.condition) >= CEILING.overhaul && !c.fault) return null;
  return { cost: YARD.overhaulBase + Math.max(0, below) * YARD.overhaulPerPoint, hours: YARD.overhaulDays * 24 + Math.max(0, below) };
}

/** Yard work (SPEC 8.10): done, paid, and its hours charged: she is held until it is finished. */
export function yardWork(s: GameState, job: 'repair' | 'bringUp' | 'overhaul', id: ComponentId): boolean {
  if (!yardHere(s) || s.alerts.length > 0 || s.event) return false;
  const q = yardQuote(s, job, id);
  if (!q) return false;
  if (q.cost > s.money && !shortOfCash(s, 'yard', q.cost - s.money, { k: 'yard', job, component: id })) return false;
  const c = part(s, id);
  spend(s, 'upkeep', q.cost);
  if (job === 'repair') {
    c.fault = null;
    c.tell = null;
    c.jury = -1;
    c.juryKind = '';
    c.grade = 'used';
    c.condition = Math.max(c.condition, Math.min(c.ceiling, 80 * CONDITION_POINT));
    c.patches++;
  } else if (job === 'bringUp') c.condition = c.ceiling;
  else {
    c.ceiling = Math.max(c.ceiling, CEILING.overhaul * CONDITION_POINT);
    c.condition = c.ceiling;
    c.fault = null;
    c.tell = null;
    c.jury = -1;
    c.juryKind = '';
    c.grade = 'new';
  }
  s.alerts = s.alerts.filter((a) => a.component !== id);
  s.yardUntil = Math.max(s.yardUntil, s.time) + q.hours * HOUR;
  addLog(s, `log.yard.${job}`, { part: `@part.${id}`, cost: q.cost, hours: q.hours });
  startWait(s, Math.min(24 * 7, Math.ceil((s.yardUntil - s.time) / HOUR)));
  s.saveMarks++;
  return true;
}
