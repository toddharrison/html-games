// The fixed step (SPEC 4.3, 17.3): every system advances by the same step length, in a fixed order.
// `run` replays a seed and a command list, which is all a run is (SPEC 17.4).

import { DAY, DAYS_PER_MONTH } from '../content/tuning.ts';
import { applyCommand } from './commands.ts';
import { stepLength } from './clock.ts';
import { getPlan } from './plans.ts';
import { flightStep, shipStep } from './flight.ts';
import { newGame } from './newGame.ts';
import type { Setup } from './setup.ts';
import type { GameState, Recorded } from './state.ts';
import { tasksStep } from './tasks.ts';
import { walkStep } from './walk.ts';

/** Advance the run one step. The pace is read once, at the start: a change inside the step takes effect next step. */
export function step(s: GameState): void {
  const plan = getPlan(s.ship.plan);
  const dt = stepLength(s);
  const free = walkStep(s, dt);
  tasksStep(s, plan, free);
  shipStep(s, dt);
  flightStep(s, dt);
  const month = Math.floor(s.time / (DAY * DAYS_PER_MONTH));
  s.time += dt;
  s.tick++;
  // Payday, the 1st of the month, is an autosave point (SPEC 4.7).
  if (Math.floor(s.time / (DAY * DAYS_PER_MONTH)) !== month) s.saveMarks++;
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
