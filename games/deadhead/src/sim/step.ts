// The fixed step (SPEC 4.3, 17.3): every system advances by the same step length, in a fixed order.
// `run` replays a seed and a command list, which is all a run is (SPEC 17.4).

import { DAY, DAYS_PER_MONTH } from '../content/tuning.ts';
import { applyCommand } from './commands.ts';
import { clockStill, stepLength } from './clock.ts';
import { payday } from './debt.ts';
import { eventStep } from './events.ts';
import { getPlan } from './plans.ts';
import { flightStep, shipStep } from './flight.ts';
import { makeBoard } from './jobs.ts';
import { lawDay } from './law.ts';
import { addLog } from './log.ts';
import { marketDay } from './market.ts';
import { newGame } from './newGame.ts';
import { planStep } from './planner.ts';
import { monthStep } from './sector/month.ts';
import type { Setup } from './setup.ts';
import type { GameState, Recorded } from './state.ts';
import { tasksStep } from './tasks.ts';
import { walkStep } from './walk.ts';

/**
 * Advance the run one step. The pace is read once, at the start: a change inside the step takes effect next
 * step. In port with nothing happening the calendar stands still (SPEC 4.3): people walk, the clock doesn't.
 */
export function step(s: GameState): void {
  s.tick++;
  if (s.ending && !s.ending.flyOn) return;
  const plan = getPlan(s.ship.plan);
  const dt = stepLength(s);
  const still = clockStill(s);
  planStep(s, plan);
  const free = walkStep(s, dt);
  tasksStep(s, plan, free);
  if (still) return;
  shipStep(s, dt);
  flightStep(s, dt);
  const aboard = s.people.length + s.contracts.filter((j) => j.kind === 'fare').length;
  if (s.ship.rations > 0) {
    s.ship.rations = Math.max(0, s.ship.rations - aboard * dt);
    if (s.ship.rations === 0) addLog(s, 'log.noRations');
  }
  const was = s.time;
  s.time += dt;
  turnCalendar(s, was);
  eventStep(s);
  if (s.wait !== null && s.time >= s.wait) {
    s.wait = null;
    s.clock.pace = 'action';
    addLog(s, 'log.waited');
  }
}

/**
 * What the calendar does as time passes from `was` to now: each new day the markets, the board, and the law's
 * clock (SPEC 6.2, 7.1, 13.3); each 1st, payday, the month's history, and an autosave point (SPEC 4.7, 5.5, 7.3).
 * Also used when time is passed in one go (days in a cell, sim/law.ts).
 */
export function turnCalendar(s: GameState, was: number): void {
  if (Math.floor(s.time / DAY) !== Math.floor(was / DAY)) {
    marketDay(s);
    if (s.ship.docked !== null) makeBoard(s);
    lawDay(s);
  }
  if (Math.floor(s.time / (DAY * DAYS_PER_MONTH)) !== Math.floor(was / (DAY * DAYS_PER_MONTH))) {
    payday(s);
    monthStep(s);
    s.saveMarks++;
  }
}

/**
 * Apply each recorded command at its tick and step until `ticks`. The commands must be in tick order.
 * A command recorded at tick t is applied when `s.tick === t`, before step t+1.
 */
export function run(s: GameState, commands: readonly Recorded[], ticks: number): GameState {
  let next = 0;
  while (next < commands.length && commands[next]!.at < s.tick) next++;
  while (s.tick < ticks) {
    while (next < commands.length && commands[next]!.at === s.tick) applyCommand(s, commands[next++]!.cmd);
    step(s);
  }
  while (next < commands.length && commands[next]!.at === s.tick) applyCommand(s, commands[next++]!.cmd);
  return s;
}

/** A whole run from its seed. */
export function replay(setup: Setup | string, commands: readonly Recorded[], ticks: number): GameState {
  return run(newGame(setup), commands, ticks);
}
