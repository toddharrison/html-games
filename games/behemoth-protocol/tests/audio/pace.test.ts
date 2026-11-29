import { describe, expect, it } from 'vitest';
import { PACE, paceFor, PaceGauge } from '../../src/audio/music/pace';

const RATED = { min: 18, cruise: 36, top: 64 };

describe("the music's tempo from the Behemoth's speed", () => {
  it('is as written at cruise, quicker flat out, slower at a crawl', () => {
    expect(paceFor(RATED.cruise, RATED)).toBe(1);
    expect(paceFor(RATED.top, RATED)).toBeCloseTo(PACE.fast, 9);
    expect(paceFor(RATED.min, RATED)).toBeCloseTo(PACE.slow, 9);
    expect(paceFor(50, RATED)).toBeCloseTo(1 + (PACE.fast - 1) / 2, 9);
    expect(paceFor(27, RATED)).toBeCloseTo((1 + PACE.slow) / 2, 9);
  });

  it('goes no further than its ends: worn treads below the rated minimum, a downhill run above the top', () => {
    expect(paceFor(9, RATED)).toBeCloseTo(PACE.slow, 9);
    expect(paceFor(0, RATED)).toBeCloseTo(PACE.slow, 9);
    expect(paceFor(90, RATED)).toBeCloseTo(PACE.fast, 9);
  });

  it('stays within a few parts in a hundred of the written tempo, so a piece keeps its character', () => {
    expect(PACE.fast).toBeLessThanOrEqual(1.1);
    expect(PACE.slow).toBeGreaterThanOrEqual(0.9);
  });

  it('takes the first bar at whatever the speed asks for', () => {
    const g = new PaceGauge();
    g.observe(RATED.top, 0);
    expect(g.read(RATED, false)).toBeCloseTo(PACE.fast, 9);
    // With nothing seen yet, as written.
    expect(new PaceGauge().read(RATED, false)).toBe(1);
  });

  it('moves a small step a bar toward a new speed, and gets there', () => {
    const g = new PaceGauge();
    g.observe(RATED.cruise, 0);
    expect(g.read(RATED, false)).toBe(1);
    // Flat out for long enough that the smoothing has caught up.
    g.observe(RATED.top, 0.1);
    g.observe(RATED.top, 60);
    const bars = Array.from({ length: 5 }, () => g.read(RATED, false));
    expect(bars[0]).toBeCloseTo(1 + PACE.step, 9);
    for (let i = 1; i < bars.length; i++) expect(bars[i]! / bars[i - 1]!).toBeLessThanOrEqual(1 + PACE.step + 1e-9);
    expect(bars.at(-1)).toBeCloseTo(PACE.fast, 9);
    // And back down, no faster.
    g.observe(RATED.min, 120);
    g.observe(RATED.min, 180);
    const down = Array.from({ length: 8 }, () => g.read(RATED, false));
    expect(down[0]).toBeCloseTo(PACE.fast / (1 + PACE.step), 9);
    expect(down.at(-1)).toBeCloseTo(PACE.slow, 9);
  });

  it('a touch of the brake barely moves it: the speed is smoothed over a few seconds', () => {
    const g = new PaceGauge();
    g.observe(RATED.cruise, 0);
    g.read(RATED, false);
    // Ten seconds at cruise, then a quarter of a second at the minimum, read at that moment.
    g.observe(RATED.cruise, 10);
    g.observe(RATED.min, 10.25);
    expect(g.read(RATED, false)).toBeGreaterThan(0.99);
  });

  it('the last stand climbs to its own tempo, well above the written one, in bigger steps', () => {
    expect(PACE.lastStand).toBeGreaterThan(PACE.fast);
    expect(PACE.lastStandStep).toBeGreaterThan(PACE.step);
    const g = new PaceGauge();
    // A limp on worn treads, then Immobilized.
    g.observe(RATED.min, 0);
    expect(g.read(RATED, false)).toBeCloseTo(PACE.slow, 9);
    g.observe(0, 1);
    const bars = Array.from({ length: 6 }, () => g.read(RATED, true));
    expect(bars[0]).toBeCloseTo(PACE.slow * (1 + PACE.lastStandStep), 9);
    for (let i = 1; i < bars.length; i++) expect(bars[i]!).toBeGreaterThanOrEqual(bars[i - 1]!);
    expect(bars.at(-1)).toBeCloseTo(PACE.lastStand, 9);
  });
});
