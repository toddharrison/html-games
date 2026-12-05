// The planner and the lapse (SPEC 10.3, 10.4): blocks of hours, fill it for me, the plan played in lapse
// (the captain walks to each block's station), broken by an incident and re-planned, the accounts.

import { describe, expect, it } from 'vitest';
import { HOUR } from '../src/content/tuning.ts';
import { applyCommand } from '../src/sim/commands.ts';
import { CAPTAIN, newGame } from '../src/sim/newGame.ts';
import { fillPlan, fillRow, hourly, planHours, planLeft, planStation, replaceHours, shortOfSleep } from '../src/sim/planner.ts';
import { getPlan } from '../src/sim/plans.ts';
import { step } from '../src/sim/step.ts';
import { destinations } from '../src/sim/tasks.ts';

describe('the plan', () => {
  it('fill it for me covers the hours, with sleep every day and the accounts once', () => {
    for (const h of [5, 24, 61, 300]) {
      const p = fillPlan(h);
      expect(planHours(p)).toBe(h);
      expect(shortOfSleep(p)).toEqual([]);
    }
    expect(fillPlan(100).filter((b) => b.act === 'accounts').length).toBe(1);
  });

  it('warns of a day with less than 8 h of sleep', () => {
    expect(shortOfSleep([{ act: 'helm', hours: 20 }, { act: 'sleep', hours: 4 }, { act: 'helm', hours: 24 }])).toEqual([1, 2]);
  });

  it('every choice has a station on the Dray', () => {
    const plan = getPlan('dray');
    for (const act of ['helm', 'engine', 'sensors', 'sleep', 'rest', 'accounts', 'charts'] as const) expect(planStation(plan, act), act).not.toBeNull();
  });

  it('plays in lapse: the captain goes to each block\'s station; an incident breaks it; what is left carries over', () => {
    const s = newGame('plan');
    expect(applyCommand(s, { c: 'plan', blocks: [{ act: 'helm', hours: 1 }] })).toBe(false);
    applyCommand(s, { c: 'depart', who: CAPTAIN, to: destinations(s)[0]! });
    while (!s.flight) step(s);
    expect(applyCommand(s, { c: 'plan', blocks: [{ act: 'accounts', hours: 1 }, { act: 'sleep', hours: 2 }, { act: 'helm', hours: 400 }] })).toBe(true);
    applyCommand(s, { c: 'pace', pace: 'lapse' });
    const t0 = s.time;
    while (s.time - t0 < 30 * 60 * 10) step(s);
    expect(s.people[0]!.task).toMatchObject({ kind: 'man', station: 'desk' });
    while (s.time - t0 < 90 * 60 * 10) step(s);
    expect(s.ledgerAt).toBeGreaterThanOrEqual(t0 + HOUR);
    expect(s.people[0]!.task).toMatchObject({ kind: 'man', station: 'captainBed' });
    // The first trip's fault breaks it; re-planning shows what's left.
    while (s.alerts.length === 0 && s.flight) step(s);
    expect(s.plan!.broken).toBe(true);
    const left = planLeft(s);
    expect(left.length).toBeGreaterThan(0);
    expect(left[left.length - 1]!.act).toBe('helm');
  });
});

describe('filling and changing the watch bill (SPEC 10.3)', () => {
  it('chalks over hours picked on the board, running like blocks together, resting up to a far pick', () => {
    const row = [{ act: 'helm' as const, hours: 10 }, { act: 'sleep' as const, hours: 8 }];
    expect(replaceHours(row, 4, 2, { act: 'maintain' })).toEqual([{ act: 'helm', hours: 4 }, { act: 'maintain', hours: 2 }, { act: 'helm', hours: 4 }, { act: 'sleep', hours: 8 }]);
    expect(replaceHours(row, 0, 10, { act: 'sleep' })).toEqual([{ act: 'sleep', hours: 18 }]);
    expect(replaceHours(row, 20, 2, { act: 'train', skill: 'piloting' })).toEqual([...row, { act: 'rest', hours: 2 }, { act: 'train', hours: 2, skill: 'piloting' }]);
  });

  it('fills a row at one thing: its sleep, meals, and the accounts kept, every other hour at it', () => {
    const s = newGame('fill-row');
    const hours = 60;
    const rota = hourly(fillRow(s, hours, CAPTAIN, 'rota'));
    for (const fill of ['helm', 'maintain', 'train', 'rest'] as const) {
      const row = fillRow(s, hours, CAPTAIN, fill, 'mechanics');
      expect(planHours(row)).toBe(hours);
      const h = hourly(row);
      h.forEach((b, i) => {
        if (rota[i]!.act === 'sleep' || rota[i]!.act === 'accounts') expect(b.act).toBe(rota[i]!.act);
        else expect([fill, 'rest']).toContain(b.act);
      });
      expect(shortOfSleep(row)).toEqual(shortOfSleep(fillRow(s, hours, CAPTAIN, 'rota')));
      if (fill === 'train') expect(row.find((b) => b.act === 'train')?.skill).toBe('mechanics');
      if (fill !== 'rest') expect(h.filter((b) => b.act === fill).length).toBeGreaterThan(hours / 2);
    }
  });
});
