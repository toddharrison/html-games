// The day's clock (SPEC 4.3): a tick is 12 game seconds, 20 a real second at 1×; 2× and 4× run more ticks, never
// longer ones. Tick 0 is 06:00 on day 1, and the day turns at 06:00.
//
// The pace is the page's to keep (it runs the ticks), from `ticksPerSecond`: the player's speed awake; the night
// pace, 320 a second, while the scientist sleeps, unless an alarm (`alarmAt`, set by the hook on an incident) was
// within the last 30 game minutes, when it runs at 1×. The sleeper wakes at the next 06:00, as the next day
// begins. The page's pace never changes a result.
//
// Unrested (SPEC 7.6): a day that begins with the scientist awake (not in bed at 06:00) is spent unrested, until the
// next 06:00 (station work slower, and a device built then takes one more flaw: sim/hook/).

import type { Command } from './commands.ts';
import type { GameState } from './state.ts';

export const TICKS_PER_HOUR = 300;
export const TICKS_PER_DAY = 7200;
/** Ticks a real second at 1×. */
const TICKS_PER_SECOND = 20;
/** Ticks a real second while the scientist sleeps: 64 game minutes, 16× *(tuning)*. */
export const NIGHT_TICKS_PER_SECOND = 320;
/** Ticks after an alarm that the night runs at 1×: 30 game minutes *(tuning)*. */
export const ALARM_HOLD = 150;

export interface ClockState {
  /** The player's speed: 1×, 2×, or 4×. */
  speed: 1 | 2 | 4;
  asleep: boolean;
  /** The tick of the last alarm, or null. */
  alarmAt: number | null;
  /** The scientist stayed up through the night before this day began. */
  unrested: boolean;
}

/** The clock at a run's start: 1×, awake, no alarm. */
export function newClock(): ClockState {
  return { speed: 1, asleep: false, alarmAt: null, unrested: false };
}

/** The day (from 1), hour, and minute at a tick. */
export function timeOf(tick: number): { day: number; hour: number; minute: number } {
  const t = Math.max(0, tick);
  const inDay = t % TICKS_PER_DAY;
  return {
    day: 1 + Math.floor(t / TICKS_PER_DAY),
    hour: (6 + Math.floor(inDay / TICKS_PER_HOUR)) % 24,
    minute: Math.floor(((inDay % TICKS_PER_HOUR) * 60) / TICKS_PER_HOUR),
  };
}

/** Is the night running at its own pace: asleep, and no alarm in the last 30 game minutes? */
export function atNightPace(clock: ClockState, tick: number): boolean {
  return clock.asleep && (clock.alarmAt === null || tick - clock.alarmAt >= ALARM_HOLD);
}

/** Ticks a real second the page should run now (not counting the pause, which is the page's). */
export function ticksPerSecond(clock: ClockState, tick: number): number {
  if (atNightPace(clock, tick)) return NIGHT_TICKS_PER_SECOND;
  return clock.asleep ? TICKS_PER_SECOND : TICKS_PER_SECOND * clock.speed;
}

/** Apply `speed`: refused unless it is 1, 2, or 4 and not the speed already set. */
export function applyClock(s: GameState, cmd: Command): boolean {
  if (cmd.c !== 'speed') return false;
  if (cmd.n !== 1 && cmd.n !== 2 && cmd.n !== 4) return false;
  if (cmd.n === s.clock.speed) return false;
  s.clock.speed = cmd.n;
  return true;
}

/** As the tick about to end makes it 06:00, the next day begins: the sleeper wakes; one awake begins it unrested. */
export function tickClock(s: GameState): void {
  if ((s.tick + 1) % TICKS_PER_DAY !== 0) return;
  s.clock.unrested = !s.clock.asleep;
  if (!s.clock.asleep) return;
  s.clock.asleep = false;
  const b = s.bodies[s.scientist.body]!;
  b.asleep = false;
  b.motion = 'still';
}
