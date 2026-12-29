import { describe, expect, it } from 'vitest';
import { OUT_OF_LINE, outOfLine, ratios, REFERENCE, SMALL, smallLines, type SmallFigures } from '../../src/audio/smallTimings';

/** User agents as each browser gives its own (Chrome 155 on a Mac, Edge on Windows, Firefox 162 on a Mac, Safari on a Mac, Chrome on an iPhone, which is Safari's engine). */
const AGENTS = {
  chrome: 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/155.0.0.0 Safari/537.36',
  edge: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/155.0.0.0 Safari/537.36 Edg/155.0.0.0',
  firefox: 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10.15; rv:162.0) Gecko/20100101 Firefox/162.0',
  safari: 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/26.0 Safari/605.1.15',
  iphoneChrome: 'Mozilla/5.0 (iPhone; CPU iPhone OS 26_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) CriOS/155.0.0.0 Mobile/15E148 Safari/604.1',
};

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
    const lines = smallLines(times(2, { silence: 4 }), AGENTS.chrome);
    expect(lines[1]).toBe("Against this machine's overall speed (×2.0 the M5 Pro's time, by the oscillators): out of line, a tail into silence (4.0 times what that speed would say).");
  });

  it('a timing not measured says why, and without the plain one the overall is not known', () => {
    const figures = times(1);
    delete figures.oscillators;
    const lines = smallLines(figures, AGENTS.chrome, { oscillators: 'it failed here (out of memory)' });
    expect(lines[0]).toContain('oscillators not measured (it failed here (out of memory)); their pitch moving 44.7 ×1.0;');
    expect(lines[1]).toBe("Against this machine's overall speed: not known, as the plain timing (the oscillators) was not measured.");
    expect(outOfLine(ratios(figures))).toEqual([]);
  });

  it("on Chrome the first line reads as it always has; on any other browser it says the M5 Pro's figures are Chrome's", () => {
    const chrome = "Small timings (ms, the best of 6 in 2 rounds; then × the M5 Pro's of Dec 22): oscillators 29.0 ×2.0;";
    const other = "Small timings (ms, the best of 6 in 2 rounds; then × the M5 Pro's of Dec 22, timed in Chrome): oscillators 29.0 ×2.0;";
    for (const agent of [AGENTS.chrome, AGENTS.edge]) expect(smallLines(times(2), agent)[0]!.startsWith(chrome), agent).toBe(true);
    for (const agent of [AGENTS.firefox, AGENTS.safari, AGENTS.iphoneChrome, 'A browser']) expect(smallLines(times(2), agent)[0]!.startsWith(other), agent).toBe(true);
    // The second line, read against the first, is the same on every browser.
    expect(smallLines(times(2), AGENTS.firefox)[1]).toBe(smallLines(times(2), AGENTS.chrome)[1]);
  });
});
