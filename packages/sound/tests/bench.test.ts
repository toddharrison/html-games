import { describe, expect, it } from 'vitest';
import { benchLines, median, peakShare, summarize, type BenchRun } from '../src/bench.ts';

const run = (o: Partial<BenchRun>): BenchRun => ({ setupMs: 0, renderMs: 0, controlMs: 0, pauses: 0, ...o });

describe('median', () => {
  it('is the middle one, or between the middle two', () => {
    expect(median([5, 1, 9])).toBe(5);
    expect(median([4, 1, 9, 2])).toBe(3);
    expect(median([7])).toBe(7);
    expect(median([])).toBe(0);
  });
});

describe('summarize', () => {
  it('splits a render into what the audio thread did and what the main thread did, per second of sound', () => {
    // 10 s of sound: 2 s to render, of which 0.5 s ran the game's own updates and 600 pauses cost 0.5 ms each.
    const r = summarize('storm', 10, [run({ setupMs: 80, renderMs: 2000, controlMs: 500, pauses: 600 })], 0.5);
    expect(r).toMatchObject({ name: 'storm', seconds: 10, runs: 1, setupMs: 80, renderMs: 2000 });
    expect(r.dsp).toBeCloseTo(0.12, 6);
    expect(r.control).toBeCloseTo(50, 6);
  });

  it('takes the middle run, so one slow start does not count', () => {
    const r = summarize('x', 1, [run({ setupMs: 900, renderMs: 500 }), run({ setupMs: 100, renderMs: 100 }), run({ setupMs: 120, renderMs: 110 })]);
    expect(r.runs).toBe(3);
    expect(r.setupMs).toBe(120);
    expect(r.dsp).toBeCloseTo(0.11, 6);
  });

  it('never reports less than nothing when the pauses were over-counted', () => {
    expect(summarize('x', 1, [run({ renderMs: 10, controlMs: 4, pauses: 100 })], 1).dsp).toBe(0);
  });

  it('keeps a note about the run', () => {
    expect(summarize('x', 1, [run({})], 0, '3 of 40 dropped').note).toBe('3 of 40 dropped');
  });
});

describe('benchLines', () => {
  it('prints a heading and a row for each', () => {
    const lines = benchLines([summarize('a quiet meadow', 20, [run({ setupMs: 61.4, renderMs: 400 })]), summarize('storm', 20, [run({ renderMs: 3000, controlMs: 1000 })], 0, 'note here')]);
    expect(lines).toHaveLength(3);
    expect(lines[0]).toMatch(/setup ms.*audio thread.*main thread/);
    expect(lines[1]).toMatch(/^a quiet meadow\s+20\s+61\s+2\.0 %\s+0\.0 ms\/s\s*$/);
    expect(lines[2]).toMatch(/^storm\s+20\s+0\s+10\.0 %\s+50\.0 ms\/s\s+note here$/);
  });
});

describe('peakShare', () => {
  const rate = 1000;
  // Stretches of 50 frames (50 ms of sound) each.
  const chunks = (ms: number[]) => ms.map((m) => ({ frames: 50, ms: m }));

  it('is the busiest tenth of a second, not the average', () => {
    // 5 ms per 50 ms is 10%; two stretches of 30 ms in a row are 60% over that tenth.
    expect(peakShare(chunks([5, 5, 30, 30, 5, 5]), rate)).toBeCloseTo(0.6);
  });

  it('takes the pauses off each stretch', () => {
    expect(peakShare(chunks([5, 5, 5, 5]), rate, 5)).toBe(0);
  });

  it('is nothing when the render is shorter than the window', () => {
    expect(peakShare(chunks([40]), rate)).toBe(0);
  });
});
