import { afterEach, describe, expect, it, vi } from 'vitest';
import { dice, seeded } from '../src/random.ts';

afterEach(() => vi.restoreAllMocks());

describe('seeded', () => {
  it('gives the same run of numbers for the same seed, every time', () => {
    const a = seeded(7);
    const b = seeded(7);
    const run = Array.from({ length: 50 }, a);
    expect(Array.from({ length: 50 }, b)).toEqual(run);
    // The scripted battle in Behemoth's renders was written against this run: it must not move.
    expect(run.slice(0, 3).map((v) => v.toFixed(6))).toEqual(['0.011705', '0.061958', '0.976908']);
  });

  it('gives another run for another seed', () => {
    expect(seeded(1)()).not.toBe(seeded(2)());
  });

  it('stays in 0 to 1 and fills it evenly', () => {
    const r = seeded(3);
    let sum = 0;
    for (let i = 0; i < 20000; i++) {
      const v = r();
      expect(v).toBeGreaterThanOrEqual(0);
      expect(v).toBeLessThan(1);
      sum += v;
    }
    expect(sum / 20000).toBeCloseTo(0.5, 2);
  });
});

describe('dice', () => {
  it('rolls Math.random until told otherwise: live sound is never the same twice', () => {
    const spy = vi.spyOn(Math, 'random').mockReturnValue(0.25);
    const random = dice();
    expect(random()).toBe(0.25);
    expect(spy).toHaveBeenCalledTimes(1);
  });

  it('rolls a given source instead, and says what it had', () => {
    const spy = vi.spyOn(Math, 'random').mockReturnValue(0.25);
    const random = dice();
    const mine = seeded(5);
    expect(random.use(mine)).toBeNull();
    expect([random(), random()]).toEqual(Array.from({ length: 2 }, seeded(5)));
    expect(spy).not.toHaveBeenCalled();
    expect(random.use(null)).toBe(mine);
    expect(random()).toBe(0.25);
  });

  it('rolls a source for as long as one piece of code runs, and puts back what was there', () => {
    vi.spyOn(Math, 'random').mockReturnValue(0.25);
    const random = dice();
    const outer = seeded(1);
    random.use(outer);
    const got = random.during(seeded(9), () => [random(), random.during(null, () => random()), random()]);
    const nine = seeded(9);
    expect(got).toEqual([nine(), 0.25, nine()]);
    expect(random()).toBe(seeded(1)());
  });

  it('puts it back when the code throws', () => {
    vi.spyOn(Math, 'random').mockReturnValue(0.25);
    const random = dice();
    expect(() =>
      random.during(seeded(9), () => {
        throw new Error('no');
      }),
    ).toThrow('no');
    expect(random()).toBe(0.25);
  });

  it('keeps each of two dice to itself', () => {
    vi.spyOn(Math, 'random').mockReturnValue(0.25);
    const a = dice();
    const b = dice();
    a.use(seeded(4));
    expect(b()).toBe(0.25);
    expect(a()).toBe(seeded(4)());
  });
});
