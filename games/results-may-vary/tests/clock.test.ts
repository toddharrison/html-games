// The clock's pace and the night (SPEC 4.3): 20, 40, 80 ticks a second by speed; the bed puts the scientist to
// sleep at the night pace until 06:00, when the next day has begun; an alarm holds the night at 1× for 30 game
// minutes.

import { describe, expect, it } from 'vitest';
import { ALARM_HOLD, newClock, NIGHT_TICKS_PER_SECOND, ticksPerSecond, timeOf, TICKS_PER_DAY } from '../src/sim/clock.ts';
import { applyCommand } from '../src/sim/commands.ts';
import type { GameState } from '../src/sim/state.ts';
import { hashState, step } from '../src/sim/step.ts';
import { IDS, testState, UPPER } from './helpers.ts';

/** Walk to the bed and lie down. */
function toBed(s: GameState): void {
  expect(applyCommand(s, { c: 'goto', x: 3, y: UPPER, use: IDS.fixture.bed })).toBe(true);
  for (let i = 0; i < 2000 && !s.clock.asleep; i++) step(s);
  expect(s.clock.asleep).toBe(true);
}

describe('the pace (SPEC 4.3)', () => {
  it('runs 20, 40, or 80 ticks a second awake', () => {
    const c = newClock();
    expect(ticksPerSecond(c, 0)).toBe(20);
    expect(ticksPerSecond({ ...c, speed: 2 }, 0)).toBe(40);
    expect(ticksPerSecond({ ...c, speed: 4 }, 0)).toBe(80);
  });

  it('runs the night pace asleep, at any speed, and 1× for 30 game minutes after an alarm', () => {
    const c = { ...newClock(), asleep: true, speed: 4 as const };
    expect(ticksPerSecond(c, 100)).toBe(NIGHT_TICKS_PER_SECOND);
    expect(NIGHT_TICKS_PER_SECOND).toBe(320);
    expect(ticksPerSecond({ ...c, alarmAt: 100 }, 100)).toBe(20);
    expect(ticksPerSecond({ ...c, alarmAt: 100 }, 100 + ALARM_HOLD - 1)).toBe(20);
    expect(ticksPerSecond({ ...c, alarmAt: 100 }, 100 + ALARM_HOLD)).toBe(320);
    expect(ALARM_HOLD).toBe(150); // 30 game minutes at 5 ticks a minute
  });
});

describe('the bed and the night (SPEC 4.3, 7.2)', () => {
  it('sleeps until 06:00, when the next day has begun', () => {
    const s = testState();
    toBed(s);
    const b = s.bodies[IDS.scientist]!;
    expect(b).toMatchObject({ motion: 'sleep', asleep: true, x: 3500 });
    expect(s.scientist.at).toBeNull();
    expect(ticksPerSecond(s.clock, s.tick)).toBe(320);
    // Asleep, the scientist can't be driven: every command is refused and changes nothing.
    const before = hashState(s);
    expect(applyCommand(s, { c: 'move', dir: 1 })).toBe(false);
    expect(applyCommand(s, { c: 'use' })).toBe(false);
    expect(applyCommand(s, { c: 'goto', x: 5, y: UPPER })).toBe(false);
    expect(hashState(s)).toBe(before);
    while (s.tick < TICKS_PER_DAY - 1) step(s);
    expect(s.clock.asleep).toBe(true);
    expect(timeOf(s.tick)).toMatchObject({ day: 1, hour: 5, minute: 59 });
    step(s);
    expect(timeOf(s.tick)).toEqual({ day: 2, hour: 6, minute: 0 });
    expect(s.clock.asleep).toBe(false);
    expect(b).toMatchObject({ motion: 'still', asleep: false, x: 3500 });
    expect(applyCommand(s, { c: 'move', dir: 1 })).toBe(true);
  });

  it('an alarm drops the night to 1×, and the night pace comes back 30 game minutes later', () => {
    const s = testState();
    toBed(s);
    s.clock.alarmAt = s.tick;
    expect(ticksPerSecond(s.clock, s.tick)).toBe(20);
    for (let i = 0; i < ALARM_HOLD; i++) step(s);
    expect(s.clock.asleep).toBe(true);
    expect(ticksPerSecond(s.clock, s.tick)).toBe(320);
  });
});
