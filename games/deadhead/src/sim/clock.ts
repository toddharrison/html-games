// Time (SPEC 4.3): one clock, two paces, a fixed step at each. The frame rate never reaches the sim: the
// platform asks how many steps a real second holds and runs that many.

import { START } from '../content/start.ts';
import { DAY, DAYS_PER_MONTH, HOUR, MINUTE, MONTHS_PER_YEAR, STEP_DS, STEPS_PER_SECOND } from '../content/tuning.ts';
import type { GameState } from './state.ts';

/** The length of the next step, ds. */
export function stepLength(s: GameState): number {
  return STEP_DS[s.clock.pace];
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

/** SPEC 4.3: 24-hour days, 30-day months, 12-month years. `time` counts from midnight of the first day. */
export function calendar(time: number): Calendar {
  const days = Math.floor(time / DAY);
  const inDay = time - days * DAY;
  const months = Math.floor(days / DAYS_PER_MONTH);
  const years = Math.floor(months / MONTHS_PER_YEAR);
  return {
    year: START.year + years,
    month: months - years * MONTHS_PER_YEAR + 1,
    day: days - months * DAYS_PER_MONTH + 1,
    hour: Math.floor(inDay / HOUR),
    minute: Math.floor((inDay % HOUR) / MINUTE),
  };
}

/** Whole days until the 1st of the next month (SPEC 4.3, payday); 0 on the 1st itself. */
export function daysToPayday(time: number): number {
  const day = calendar(time).day;
  return day === 1 ? 0 : DAYS_PER_MONTH - day + 1;
}
