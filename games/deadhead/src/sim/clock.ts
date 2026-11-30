// Time (SPEC 4.3): one clock, two paces, a fixed step at each. The frame rate never reaches the sim: the
// platform asks how many steps a real second holds and runs that many.

import { DAY, DAYS_PER_MONTH, HOUR, MINUTE, MONTHS_PER_YEAR, STEP_DS, STEPS_PER_SECOND } from '../content/tuning.ts';
import type { GameState } from './state.ts';

/** The length of the next step, ds. */
export function stepLength(s: GameState): number {
  return STEP_DS[s.clock.pace];
}

/**
 * Does the calendar stand still this step? In port, with no incident, no event, and no time being passed,
 * walking the deck costs nothing (SPEC 4.3, 20: 2026-11-30).
 */
export function clockStill(s: GameState): boolean {
  return s.ship.docked !== null && s.flight === null && s.alerts.length === 0 && s.wait === null;
}

/** Steps per real second at the clock's pace and speed. */
export function stepsPerSecond(clock: GameState['clock']): number {
  return STEPS_PER_SECOND[clock.pace][clock.speed];
}

export interface Calendar {
  year: number;
  /** 1-12 */
  month: number;
  /** 1-30 */
  day: number;
  hour: number;
  minute: number;
}

/** SPEC 4.3: 24-hour days, 30-day months, 12-month years. `time` counts from midnight of the first day of `year0`. */
export function calendar(time: number, year0: number): Calendar {
  const days = Math.floor(time / DAY);
  const inDay = time - days * DAY;
  const months = Math.floor(days / DAYS_PER_MONTH);
  const years = Math.floor(months / MONTHS_PER_YEAR);
  return {
    year: year0 + years,
    month: months - years * MONTHS_PER_YEAR + 1,
    day: days - months * DAYS_PER_MONTH + 1,
    hour: Math.floor(inDay / HOUR),
    minute: Math.floor((inDay % HOUR) / MINUTE),
  };
}

/** Whole days until the 1st of the next month (SPEC 4.3, payday); 0 on the 1st itself, but never in the run's first month: the first bill is the 1st of the second. */
export function daysToPayday(time: number): number {
  const day = calendar(time, 0).day;
  const first = time < DAY * DAYS_PER_MONTH;
  return day === 1 && !first ? 0 : DAYS_PER_MONTH - day + 1;
}
