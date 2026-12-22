import { describe, expect, it } from 'vitest';
import { OUT_OF_LINE, outOfLine, ratios, REFERENCE, SMALL, smallLines, type SmallFigures } from '../../src/audio/smallTimings';

/** Figures `k` times this Mac's, with some timings further out. */
const times = (k: number, further: Partial<Record<(typeof SMALL)[number], number>> = {}): SmallFigures =>
  Object.fromEntries(SMALL.map((id) => [id, REFERENCE.figures[id] * k * (further[id] ?? 1)]));

describe('the small timings', () => {
  it("this Mac's reference is dated and has every timing", () => {
    expect(REFERENCE.date).toBe('Dec 22');
    for (const id of SMALL) expect(REFERENCE.figures[id]).toBeGreaterThan(0);
  });

  it('a machine like this Mac: every ratio near 1, the overall near 1, none out of line', () => {
    const r = ratios(times(1, { detune: 1.04, ramps: 0.97, silence: 1.03 }));
    for (const id of SMALL) expect(r[id]).toBeCloseTo(1, 1);
    expect(outOfLine(r)).toEqual([]);
  });

  it('a PC twice as slow overall, its detune five times and its moving filters six: those two out of line, by 2.5 and 3', () => {
    const r = ratios(times(2, { detune: 2.5, ramps: 3 }));
    expect(r.oscillators).toBeCloseTo(2);
    expect(r.filters).toBeCloseTo(2);
    expect(r.detune).toBeCloseTo(5);
    expect(r.ramps).toBeCloseTo(6);
    const odd = outOfLine(r);
    expect(odd.map((o) => o.id)).toEqual(['detune', 'ramps']);
    expect(odd.map((o) => +o.times.toFixed(2))).toEqual([2.5, 3]);
  });

  it('out of line from OUT_OF_LINE times the overall, not under', () => {
    expect(outOfLine(ratios(times(3, { convolver: OUT_OF_LINE - 0.01 })))).toEqual([]);
    expect(outOfLine(ratios(times(3, { convolver: OUT_OF_LINE + 0.01 }))).map((o) => o.id)).toEqual(['convolver']);
  });

  it('the denormal pair: a tail into silence far over the same over a floor', () => {
    const lines = smallLines(times(2, { silence: 4 }));
    expect(lines[1]).toBe("Against this machine's overall speed (×2.0 the M5 Pro's time, by the oscillators): out of line, a tail into silence (4.0 times what that speed would say).");
  });

  it('a timing not measured says why, and without the plain one the overall is not known', () => {
    const figures = times(1);
    delete figures.oscillators;
    const lines = smallLines(figures, { oscillators: 'it failed here (out of memory)' });
    expect(lines[0]).toContain('oscillators not measured (it failed here (out of memory)); their pitch moving 44.7 ×1.0;');
    expect(lines[1]).toBe("Against this machine's overall speed: not known, as the plain timing (the oscillators) was not measured.");
    expect(outOfLine(ratios(figures))).toEqual([]);
  });
});
