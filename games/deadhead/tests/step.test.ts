// The fixed step, both paces, commands at step boundaries, pause and speeds (SPEC 4.3, 17.4).

import { describe, expect, it } from 'vitest';
import { STEPS_PER_SECOND } from '../src/content/tuning.ts';
import { frameSteps } from '../src/platform/loop.ts';
import { calendar, daysToPayday, stepLength, stepsPerSecond } from '../src/sim/clock.ts';
import { applyCommand } from '../src/sim/commands.ts';
import { hashValue } from '../src/sim/hash.ts';
import { CAPTAIN, newGame } from '../src/sim/newGame.ts';
import type { Recorded } from '../src/sim/state.ts';
import { replay, run, step } from '../src/sim/step.ts';

describe('the step', () => {
  it('stands still in port, and is 0.1 s in action pace and a minute in lapse when time moves', () => {
    const s = newGame('step');
    const t0 = s.time;
    expect(stepLength(s)).toBe(1);
    step(s);
    expect(s.time).toBe(t0);
    expect(s.tick).toBe(1);
    s.wait = s.time + 36000;
    step(s);
    expect(s.time - t0).toBe(1);
    expect(s.tick).toBe(2);
    s.clock.pace = 'lapse';
    step(s);
    expect(s.time - t0).toBe(601);
  });

  it('runs at the spec speeds', () => {
    expect(STEPS_PER_SECOND.action).toEqual([10, 20, 40]);
    expect(STEPS_PER_SECOND.lapse).toEqual([15, 30, 60]);
    expect(stepsPerSecond({ pace: 'action', speed: 2, paused: false })).toBe(40);
  });

  it('keeps a 30-day month, payday on the 1st', () => {
    expect(calendar(0, 211)).toEqual({ year: 211, month: 1, day: 1, hour: 0, minute: 0 });
    const day = 24 * 36000;
    expect(calendar(29 * day + 5 * 36000 + 600 * 7, 211)).toEqual({ year: 211, month: 1, day: 30, hour: 5, minute: 7 });
    expect(calendar(30 * day, 211).month).toBe(2);
    expect(calendar(360 * day, 211).year).toBe(212);
    // The run starts on the 1st, but the first bill is the 1st of month 2.
    expect(daysToPayday(0)).toBe(30);
    expect(daysToPayday(30 * day)).toBe(0);
    expect(daysToPayday(day)).toBe(29);
    expect(daysToPayday(29 * day)).toBe(1);
  });
});

describe('commands', () => {
  it('pause and speed', () => {
    const s = newGame('pause');
    expect(applyCommand(s, { c: 'pause', on: true })).toBe(true);
    expect(s.clock.paused).toBe(true);
    expect(applyCommand(s, { c: 'speed', speed: 2 })).toBe(true);
    expect(s.clock.speed).toBe(2);
    expect(applyCommand(s, { c: 'speed', speed: 7 as 0 })).toBe(false);
  });

  it('refuse lapse pace in port, and with trouble aboard', () => {
    const s = newGame('lapse');
    expect(applyCommand(s, { c: 'pace', pace: 'lapse' })).toBe(false);
    s.flight = { from: 0, to: 1, done: 0, need: 100, faultAt: -1, burn: 'cruise', stage: 'way', stageLeft: 0, left: 0, deadhead: true, hove: false, overburn: false };
    s.ship.docked = null;
    expect(applyCommand(s, { c: 'pace', pace: 'lapse' })).toBe(true);
    s.alerts.push({ id: 1, kind: 'fault', component: 'drive', room: -1 });
    s.clock.pace = 'action';
    expect(applyCommand(s, { c: 'pace', pace: 'lapse' })).toBe(false);
  });

  it('refuse a walk to somewhere nobody can stand', () => {
    const s = newGame('walls');
    expect(applyCommand(s, { c: 'walk', who: CAPTAIN, to: { deck: 0, x: 5, y: 7 } })).toBe(false);
    expect(applyCommand(s, { c: 'walk', who: 99, to: { deck: 0, x: 6, y: 7 } })).toBe(false);
    expect(s.people[0]!.path).toEqual([]);
  });

  it('apply at the step boundary they were recorded at', () => {
    const cmds: Recorded[] = [{ at: 5, cmd: { c: 'walk', who: CAPTAIN, to: { deck: 0, x: 6, y: 7 } } }];
    const s = replay('boundary', cmds, 5);
    expect(s.people[0]!.path.length).toBeGreaterThan(0);
    expect(s.people[0]!.along).toBe(0);
    run(s, cmds, 6);
    expect(s.people[0]!.along).toBe(150);
  });

  it('give the same run from the same seed and commands', () => {
    const cmds: Recorded[] = [
      { at: 0, cmd: { c: 'walk', who: CAPTAIN, to: { deck: 1, x: 12, y: 15 } } },
      { at: 40, cmd: { c: 'pause', on: true } },
      { at: 40, cmd: { c: 'speed', speed: 1 } },
      { at: 41, cmd: { c: 'man', who: CAPTAIN, station: 'helm' } },
    ];
    expect(hashValue(replay('same', cmds, 600))).toBe(hashValue(replay('same', cmds, 600)));
    expect(hashValue(replay('same', cmds, 600))).not.toBe(hashValue(replay('same', cmds.slice(0, 1), 600)));
  });
});

describe('the frame loop', () => {
  it('turns real time into whole steps and carries the rest', () => {
    expect(frameSteps(0, 100, 10)).toEqual({ steps: 1, carry: 0 });
    const a = frameSteps(0, 16, 10);
    expect(a.steps).toBe(0);
    expect(a.carry).toBeCloseTo(0.16);
    let carry = 0;
    let steps = 0;
    for (let i = 0; i < 60; i++) {
      const f = frameSteps(carry, 1000 / 60, 40);
      carry = f.carry;
      steps += f.steps;
    }
    expect(steps).toBeGreaterThanOrEqual(39);
    expect(steps).toBeLessThanOrEqual(40);
  });

  it('caps a long frame instead of spiralling', () => {
    const f = frameSteps(0, 5000, 60, 8);
    expect(f.steps).toBe(8);
    expect(f.carry).toBeLessThanOrEqual(1);
  });
});
