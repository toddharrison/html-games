// The first flight (SPEC 19.1, 9.5): a scripted trip between two points. The helm manned gives full
// speed; unmanned, the autopilot adds 10%. On the first trip the drive throws one fault, which forces
// action pace and pauses with an alert (SPEC 4.3). Condition and faults in outline (SPEC 8.4-8.6).

import { ROUTES } from '../content/start.ts';
import { AUTOPILOT_EXTRA_PERCENT, DRIVE_WEAR_TENTHS_PER_HOUR, FAULT, HOUR } from '../content/tuning.ts';
import { addLog } from './log.ts';
import { nextRange } from './rng.ts';
import { driveThrust, part, wear } from './ship.ts';
import type { GameState } from './state.ts';

export function route(from: string, to: string) {
  return ROUTES.find((r) => r.from === from && r.to === to) ?? null;
}

/** Is someone standing at this station and manning it? */
export function manned(s: GameState, station: string): boolean {
  return s.people.some((p) => p.task?.kind === 'man' && p.task.station === station && p.task.doing);
}

/** Progress per ds at full thrust: the helm manned is the autopilot's speed plus its 10%. */
function pilotFactor(s: GameState): number {
  return manned(s, 'helm') ? 100 + AUTOPILOT_EXTRA_PERCENT : 100;
}

/** Cast off for `to`. Someone must be at the helm (the caller sees to that). False if she can't go. */
export function startFlight(s: GameState, to: string): boolean {
  const from = s.ship.docked;
  if (!from) return false;
  const r = route(from, to);
  if (!r) return false;
  const need = r.hours * HOUR * (100 + AUTOPILOT_EXTRA_PERCENT) * 100;
  s.flights++;
  const faultAt = s.flights === 1 ? Math.floor(need / 100) * nextRange(s.rng.faults, FAULT.atPercent[0], FAULT.atPercent[1]) : -1;
  s.flight = { from, to, done: 0, need, faultAt };
  s.ship.docked = null;
  addLog(s, 'log.depart', { from: `@place.${from}`, to: `@place.${to}` });
  s.saveMarks++;
  return true;
}

/** Faults age and wear their part whether or not she is flying; the drive wears while it runs. */
export function shipStep(s: GameState, dt: number): void {
  const drive = part(s, 'drive');
  const running = s.flight !== null && driveThrust(s) > 0;
  if (running) wear(drive, dt * DRIVE_WEAR_TENTHS_PER_HOUR);
  for (const c of s.ship.components) {
    const f = c.fault;
    if (!f) continue;
    const before = f.age < FAULT.shutdownDs;
    if (before && (c.id !== 'drive' || running)) wear(c, dt * FAULT.wearTenthsPerHour);
    f.age += dt;
    if (before && f.age >= FAULT.shutdownDs) addLog(s, 'log.shutdown', { part: `@part.${c.id}` });
  }
}

export function flightStep(s: GameState, dt: number): void {
  const f = s.flight;
  if (!f) return;
  const drive = part(s, 'drive');
  f.done += dt * pilotFactor(s) * driveThrust(s);
  if (f.faultAt >= 0 && f.done >= f.faultAt && !drive.fault) {
    f.faultAt = -1;
    drive.fault = { kind: 'coolantLine', age: 0, done: 0, need: FAULT.repairDs * 10 };
    s.alerts.push({ id: s.nextId++, kind: 'fault', component: 'drive' });
    s.clock.pace = 'action';
    s.clock.paused = true;
    addLog(s, 'log.fault', { part: '@part.drive', fault: '@fault.coolantLine' });
  }
  if (f.done >= f.need) {
    s.flight = null;
    s.ship.docked = f.to;
    s.clock.pace = 'action';
    addLog(s, 'log.arrive', { place: `@place.${f.to}` });
    s.saveMarks++;
  }
}

/** Game ds left to run at the present speed, or null when she is making no way. */
export function timeToRun(s: GameState): number | null {
  const f = s.flight;
  if (!f) return null;
  const rate = pilotFactor(s) * driveThrust(s);
  return rate > 0 ? Math.ceil((f.need - f.done) / rate) : null;
}
