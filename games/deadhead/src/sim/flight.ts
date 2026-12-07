// Flying (SPEC 10.1, 10.2, 4.3, 9.3, 9.5): casting off (2 h), the run under way, coming in (2 h). The helm
// manned gives full speed; unmanned, the autopilot adds 10%. The class, the burn, and the load set the
// pace; the drive burns fuel by the burn, less with the engine board manned. On the first trip the drive
// throws one fault, which forces action pace and pauses with an alert. Condition and faults in outline.

import { BURNS, DOCKING_DS, ENGINE_WATCH_SAVES_PERCENT, type Burn } from '../content/economy.ts';
import { AUTOPILOT_EXTRA_PERCENT, FAULT, HOUR, MINUTE } from '../content/tuning.ts';
import { FIRE } from '../content/upkeep.ts';
import { SPEED } from '../content/trouble.ts';
import { DISTRESS } from '../content/distress.ts';
import { cargoTons, courseRefused, routeBetween, shipClass, wayRate } from './course.ts';
import { addLog } from './log.ts';
import { arrive, castOff } from './port.ts';
import { nextRange } from './rng.ts';
import { part, wear } from './ship.ts';
import { approachPercent, approachWear, driveThrust, dueStep, faultKind, fuelPercent, helmWander, landedFaults, perf, raiseFault, tellNode, wearHours } from './upkeep.ts';
import { startFire } from './hazards.ts';
import type { GameState } from './state.ts';
import { banter } from './banter.ts';
import { getPlan, planOf } from './plans.ts';
import { skyHours } from './terrain.ts';
import { alongsideStep, comeAlongside, stopsOn } from './way.ts';
import { FLEET } from '../content/fleet.ts';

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
  // A weak helm answers slowly, and the autopilot wanders (SPEC 8.3).
  if (manned(s, 'helm')) return 100 + Math.floor((AUTOPILOT_EXTRA_PERCENT * perf(s, 'helm')) / 100);
  return Math.floor(10000 / (100 + helmWander(s)));
}

/** The port's approach (SPEC 5.4). */
function approachOf(s: GameState, place: number): 'entry' | 'powered' | 'dock' {
  return s.sector.ports.find((p) => p.place === place)?.approach ?? 'dock';
}

/** Progress a ds under way at present: nothing hove to; an overburn adds its share (SPEC 10.7). */
export function progressRate(s: GameState): number {
  const f = s.flight;
  if (!f || f.hove || f.along) return 0;
  const rate = Math.floor((pilotFactor(s) * wayRate(s, f.burn) * driveThrust(s)) / 100);
  // A hull in tow behind her Mule (SPEC 6.9.10): the tow's pace.
  const towing = f.tow ? Math.floor((rate * DISTRESS.towSpeed) / 100) : rate;
  return f.overburn ? Math.floor((towing * (100 + SPEED.overburn)) / 100) : towing;
}

/** Cast off for `to` on `burn`. Someone must be at the helm (the caller sees to that). False if she can't go. */
export function startFlight(s: GameState, to: number, burn: Burn = 'cruise', calling = false): boolean {
  const from = s.ship.docked;
  if (from === null || courseRefused(s, to, burn, calling)) return false;
  const r = route(s, from, to)!;
  const need = r.hours * HOUR * (100 + AUTOPILOT_EXTRA_PERCENT) * 10000;
  s.flights++;
  const faultAt = s.flights === 1 ? Math.floor(need / 100) * nextRange(s.rng.faults, FAULT.atPercent[0], FAULT.atPercent[1]) : -1;
  const deadhead = cargoTons(s) === 0 && s.contracts.length === 0;
  castOff(s);
  const stageLeft = Math.floor((DOCKING_DS * approachPercent(s, approachOf(s, from))) / 100);
  s.flight = { from, to, done: 0, need, faultAt, burn, stage: 'undock', stageLeft, left: s.time, deadhead, hove: false, overburn: false };
  // The way stations she means to call at (SPEC 10.10).
  const stops = calling ? stopsOn(routeBetween(s.sector, from, to)!, need) : [];
  if (stops.length) s.flight.stops = stops;
  s.course = null;
  s.tally.trips++;
  if (deadhead) s.tally.deadheads++;
  addLog(s, deadhead ? 'log.departDeadhead' : 'log.depart', { from: `#l${from}`, to: `#l${to}` });
  const lot = s.ship.cargo[0];
  banter(s, planOf(s), deadhead ? 'deadhead' : lot ? 'cargo' : 'depart', lot ? { good: `@good.${lot.good}`, place: `#l${from}` } : { place: `#l${from}` });
  s.saveMarks++;
  return true;
}

/**
 * Faults age, wear their part, shut it down, and at the drive and reactor start a fire (SPEC 8.5, 8.8); the
 * parts wear by the hour under way (sim/upkeep.ts); the drive burns fuel by the burn and its state.
 */
export function shipStep(s: GameState, dt: number): void {
  const plan = planOf(s);
  const f = s.flight;
  const running = f !== null && f.stage === 'way' && !f.hove && !f.along && driveThrust(s) > 0;
  const hours = Math.floor((s.time + dt) / HOUR) - Math.floor(s.time / HOUR);
  if (running) {
    const save = manned(s, 'engine') ? ENGINE_WATCH_SAVES_PERCENT : 0;
    const burnt = Math.floor((dt * shipClass(s).fuelPerDay * BURNS[f.burn].fuel * (100 - save) * fuelPercent(s)) / 10000);
    const was = s.ship.fuel;
    s.ship.fuel = Math.max(0, s.ship.fuel - burnt);
    if (was > 0 && s.ship.fuel === 0) addLog(s, 'log.noFuel');
  }
  if (hours > 0) wearHours(s, plan, hours);
  if (hours > 0) skyHours(s, plan, hours);
  // A fault worsens only while the part is in use: under way (in port the drive is cold).
  for (const c of s.ship.components) {
    const fault = c.fault;
    if (!fault || fault.shut || !f) continue;
    const k = faultKind(fault.kind, c.id);
    const shutAt = k.shutdown * MINUTE;
    const before = fault.age < shutAt;
    if (before && (c.id !== 'drive' || running)) wear(c, dt * k.wear);
    fault.age += dt;
    if (before && fault.age >= shutAt) addLog(s, k.worse === 'breach' ? 'log.breach' : 'log.shutdown', { part: `@part.${c.id}` });
    // Left burning past its shutdown, the drive or reactor catches fire (SPEC 8.5, 8.8); once, at the fixture.
    if (k.worse === 'fire' && fault.at < 0 && fault.age >= shutAt + FIRE.after * MINUTE) {
      const at = tellNode(plan, fault);
      fault.at = at ? startFire(s, plan, nearFloor(plan, fault.fixture) ?? at) : 0;
    }
  }
  dueStep(s, plan);
}

/** A floor tile by a fixture: its first use spot. */
function nearFloor(plan: ReturnType<typeof getPlan>, id: string): { deck: number; x: number; y: number } | null {
  const fx = plan.fixtures.find((x) => x.id === id);
  const u = fx?.use[0];
  return fx && u ? { deck: fx.deck, x: fx.x + u.x, y: fx.y + u.y } : null;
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
    // What was noticed at the last landing gives out at this one; then this landing's wear (SPEC 8.4).
    landedFaults(s, planOf(s));
    approachWear(s, planOf(s), f.to);
    arrive(s, f.to, f.tow);
    return;
  }
  // Alongside a way station (SPEC 10.10): no way on her until the chit is signed and the hours are up.
  if (f.along) {
    alongsideStep(s, dt);
    return;
  }
  const drive = part(s, 'drive');
  f.done += dt * progressRate(s);
  const stop = f.stops?.[0];
  if (stop && f.done >= stop.at) {
    f.done = stop.at;
    f.stops!.shift();
    if (!f.stops!.length) delete f.stops;
    comeAlongside(s, stop.lane);
    return;
  }
  if (f.faultAt >= 0 && f.done >= f.faultAt && !drive.fault) {
    // The first trip's one scripted fault (SPEC 9.5): a coolant line at the drive.
    f.faultAt = -1;
    drive.tell = null;
    raiseFault(s, planOf(s), drive, 'coolantLine', 'drive', -1);
    drive.fault!.need = FAULT.repairDs * 10;
  }
  if (f.done >= f.need) {
    f.stage = 'dock';
    f.stageLeft = Math.floor((DOCKING_DS * approachPercent(s, approachOf(s, f.to))) / 100);
    addLog(s, 'log.approach', { place: `#l${f.to}` });
  }
}

/** Game ds left to run at the present speed, docking included, or null when she is making no way. */
export function timeToRun(s: GameState): number | null {
  const f = s.flight;
  if (!f) return null;
  if (f.stage === 'dock') return f.stageLeft;
  // Alongside, the chit unsigned, she is going nowhere; signed, the hours left there and the rest at the plotted burn.
  if (f.along?.chit) return null;
  const calls = (f.stops?.length ?? 0) * FLEET.bunkerStop * HOUR + (f.along?.left ?? 0);
  const rate = f.along ? Math.floor((pilotFactor(s) * wayRate(s, f.burn) * driveThrust(s)) / 100) : progressRate(s);
  if (rate <= 0) return null;
  return Math.ceil((f.need - f.done) / rate) + DOCKING_DS + (f.stage === 'undock' ? f.stageLeft : 0) + calls;
}
