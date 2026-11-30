// Flying (SPEC 10.1, 10.2, 4.3, 9.3, 9.5): casting off (2 h), the run under way, coming in (2 h). The helm
// manned gives full speed; unmanned, the autopilot adds 10%. The class, the burn, and the load set the
// pace; the drive burns fuel by the burn, less with the engine board manned. On the first trip the drive
// throws one fault, which forces action pace and pauses with an alert. Condition and faults in outline.

import { BURNS, DOCKING_DS, ENGINE_WATCH_SAVES_PERCENT, type Burn } from '../content/economy.ts';
import { AUTOPILOT_EXTRA_PERCENT, DRIVE_WEAR_PER_HOUR, FAULT, HOUR } from '../content/tuning.ts';
import { cargoTons, courseRefused, routeBetween, shipClass, wayRate } from './course.ts';
import { addLog } from './log.ts';
import { arrive, castOff } from './port.ts';
import { nextRange } from './rng.ts';
import { driveThrust, part, wear } from './ship.ts';
import type { GameState } from './state.ts';
import { banter } from './banter.ts';
import { getPlan } from './plans.ts';

/** A trip's hours at cruise (SPEC 5.1, 10.1), or null if there is no way there. */
export function route(s: GameState, from: number, to: number): { from: number; to: number; hours: number } | null {
  const r = routeBetween(s.sector, from, to);
  return r ? { from, to, hours: r.hours } : null;
}

/** Is someone standing at this station and manning it? */
export function manned(s: GameState, station: string): boolean {
  return s.people.some((p) => p.task?.kind === 'man' && p.task.station === station && p.task.doing && !p.dozing);
}

/** The pilot's part: the helm manned is the autopilot's speed plus its 10%. */
function pilotFactor(s: GameState): number {
  return manned(s, 'helm') ? 100 + AUTOPILOT_EXTRA_PERCENT : 100;
}

/** Progress a ds under way at present. */
function progressRate(s: GameState): number {
  const f = s.flight;
  if (!f) return 0;
  return Math.floor((pilotFactor(s) * wayRate(s, f.burn) * driveThrust(s)) / 100);
}

/** Cast off for `to` on `burn`. Someone must be at the helm (the caller sees to that). False if she can't go. */
export function startFlight(s: GameState, to: number, burn: Burn = 'cruise'): boolean {
  const from = s.ship.docked;
  if (from === null || courseRefused(s, to, burn)) return false;
  const r = route(s, from, to)!;
  const need = r.hours * HOUR * (100 + AUTOPILOT_EXTRA_PERCENT) * 10000;
  s.flights++;
  const faultAt = s.flights === 1 ? Math.floor(need / 100) * nextRange(s.rng.faults, FAULT.atPercent[0], FAULT.atPercent[1]) : -1;
  const deadhead = cargoTons(s) === 0 && s.contracts.length === 0;
  castOff(s);
  s.flight = { from, to, done: 0, need, faultAt, burn, stage: 'undock', stageLeft: DOCKING_DS, left: s.time, deadhead };
  s.course = null;
  s.tally.trips++;
  if (deadhead) s.tally.deadheads++;
  addLog(s, deadhead ? 'log.departDeadhead' : 'log.depart', { from: `#l${from}`, to: `#l${to}` });
  const lot = s.ship.cargo[0];
  banter(s, getPlan(s.ship.plan), deadhead ? 'deadhead' : lot ? 'cargo' : 'depart', lot ? { good: `@good.${lot.good}`, place: `#l${from}` } : { place: `#l${from}` });
  s.saveMarks++;
  return true;
}

/** Faults age and wear their part whether or not she is flying; the drive wears while it runs. */
export function shipStep(s: GameState, dt: number): void {
  const drive = part(s, 'drive');
  const f = s.flight;
  const running = f !== null && f.stage === 'way' && driveThrust(s) > 0;
  if (running) {
    // Wear by the hour run, scaled by the burn (SPEC 8.4, 10.2).
    const hours = Math.floor((s.time + dt) / HOUR) - Math.floor(s.time / HOUR);
    if (hours > 0) wear(drive, Math.floor((hours * DRIVE_WEAR_PER_HOUR * BURNS[f.burn].wear) / 100));
    const save = manned(s, 'engine') ? ENGINE_WATCH_SAVES_PERCENT : 0;
    const burnt = Math.floor((dt * shipClass(s).fuelPerDay * BURNS[f.burn].fuel * (100 - save)) / 100);
    const was = s.ship.fuel;
    s.ship.fuel = Math.max(0, s.ship.fuel - burnt);
    if (was > 0 && s.ship.fuel === 0) addLog(s, 'log.noFuel');
  }
  for (const c of s.ship.components) {
    const fault = c.fault;
    if (!fault) continue;
    const before = fault.age < FAULT.shutdownDs;
    if (before && (c.id !== 'drive' || running)) wear(c, dt * FAULT.wearTenthsPerHour);
    fault.age += dt;
    if (before && fault.age >= FAULT.shutdownDs) addLog(s, 'log.shutdown', { part: `@part.${c.id}` });
  }
}

export function flightStep(s: GameState, dt: number): void {
  const f = s.flight;
  if (!f) return;
  if (f.stage !== 'way') {
    f.stageLeft -= dt;
    if (f.stageLeft > 0) return;
    if (f.stage === 'undock') {
      f.stage = 'way';
      return;
    }
    s.flight = null;
    arrive(s, f.to);
    return;
  }
  const drive = part(s, 'drive');
  f.done += dt * progressRate(s);
  if (f.faultAt >= 0 && f.done >= f.faultAt && !drive.fault) {
    f.faultAt = -1;
    drive.fault = { kind: 'coolantLine', age: 0, done: 0, need: FAULT.repairDs * 10 };
    s.alerts.push({ id: s.nextId++, kind: 'fault', component: 'drive' });
    s.clock.pace = 'action';
    s.clock.paused = true;
    if (s.plan) s.plan.broken = true;
    addLog(s, 'log.fault', { part: '@part.drive', fault: '@fault.coolantLine' });
    banter(s, getPlan(s.ship.plan), 'fault', { part: '@part.drive' });
  }
  if (f.done >= f.need) {
    f.stage = 'dock';
    f.stageLeft = DOCKING_DS;
    addLog(s, 'log.approach', { place: `#l${f.to}` });
  }
}

/** Game ds left to run at the present speed, docking included, or null when she is making no way. */
export function timeToRun(s: GameState): number | null {
  const f = s.flight;
  if (!f) return null;
  if (f.stage === 'dock') return f.stageLeft;
  const rate = progressRate(s);
  if (rate <= 0) return null;
  return Math.ceil((f.need - f.done) / rate) + DOCKING_DS + (f.stage === 'undock' ? f.stageLeft : 0);
}
