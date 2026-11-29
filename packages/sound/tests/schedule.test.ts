import { describe, expect, it } from 'vitest';
import { seeded } from '../src/random.ts';
import { Every } from '../src/schedule.ts';

describe('Every', () => {
  it('schedules a little ahead of now, however often it is asked', () => {
    const e = new Every(() => 0);
    const at: number[] = [];
    // A frame at a time: each thing is scheduled once, in order, never more than the look-ahead early.
    for (let now = 0; now < 2; now += 1 / 60) e.run(now, () => 0.25, (t) => at.push(Number(t.toFixed(4)), Number((t - now).toFixed(4))));
    const times = at.filter((_, i) => i % 2 === 0);
    const early = at.filter((_, i) => i % 2 === 1);
    expect(times).toEqual([0, 0.25, 0.5, 0.75, 1, 1.25, 1.5, 1.75, 2]);
    expect(Math.max(...early)).toBeLessThanOrEqual(0.12);
    expect(Math.min(...early)).toBeGreaterThanOrEqual(0);
  });

  it('keeps time at any frame rate', () => {
    const count = (frame: number) => {
      const e = new Every(() => 0);
      let n = 0;
      for (let now = 0; now < 10; now += frame) e.run(now, () => 0.1, () => n++);
      return n;
    };
    // The same ten a second whatever the frame rate (give or take the one the last frame's look-ahead reaches).
    expect(Math.abs(count(1 / 144) - count(1 / 30))).toBeLessThanOrEqual(1);
    expect(Math.abs(count(1 / 30) - 101)).toBeLessThanOrEqual(1);
  });

  it('starts somewhere within the first gap, by a roll', () => {
    const first = (roll: number) => {
      const e = new Every(() => roll);
      let got = -1;
      for (let now = 10; now < 12 && got < 0; now += 0.01) e.run(now, () => 1, (t) => (got = t));
      return got;
    };
    expect(first(0)).toBeCloseTo(10, 6);
    expect(first(0.5)).toBeCloseTo(10.5, 6);
    const e = new Every(seeded(1));
    let got = -1;
    for (let now = 0; now < 2 && got < 0; now += 0.01) e.run(now, () => 1, (t) => (got = t));
    expect(got).toBeCloseTo(seeded(1)(), 6);
  });

  it('starts afresh after a long gap, and does not cram in what was missed', () => {
    const e = new Every(() => 0);
    let n = 0;
    e.run(0, () => 0.05, () => n++);
    const before = n;
    // A minute later (the tab was hidden): one new start, not twelve hundred catch-ups.
    e.run(60, () => 0.05, () => n++);
    expect(n - before).toBeLessThanOrEqual(4);
  });

  it('never schedules more than forty at once, or closer than 4 ms', () => {
    const e = new Every(() => 0);
    const at: number[] = [];
    e.run(0, () => 0, (t) => at.push(t));
    expect(at.length).toBeLessThanOrEqual(40);
    expect(at[1]! - at[0]!).toBeCloseTo(0.004, 9);
  });

  it('can be told when the next one comes, and stopped', () => {
    const e = new Every(() => 0);
    const at: number[] = [];
    e.from(5);
    for (let now = 0; now < 5.5; now += 0.05) e.run(now, () => 100, (t) => at.push(t));
    expect(at).toEqual([5]);
    e.stop();
    e.run(5.6, () => 100, (t) => at.push(t));
    // Stopped, it starts again like new: the first one at once (the roll here is 0).
    expect(at[1]).toBeCloseTo(5.6, 6);
  });
});
