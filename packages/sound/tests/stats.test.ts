import { describe, expect, it } from 'vitest';
import { BANDS, correlation, difference, flaws, rmsDb, same, slice, soundStats, statLines, summaryLine } from '../src/stats.ts';
import type { Pcm } from '../src/wav.ts';

const RATE = 44100;

/** A small seeded generator: the tests hear the same noise every time. */
function seeded(seed: number): () => number {
  return () => {
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const noise = (seconds: number, seed: number, amp = 0.3) => {
  const r = seeded(seed);
  return Float32Array.from({ length: Math.floor(RATE * seconds) }, () => (r() * 2 - 1) * amp);
};
const sine = (seconds: number, f: number, amp: number) => Float32Array.from({ length: Math.floor(RATE * seconds) }, (_, i) => amp * Math.sin((2 * Math.PI * f * i) / RATE));
const pcm = (...channels: Float32Array[]): Pcm => ({ channels, rate: RATE });
const band = (st: ReturnType<typeof soundStats>, f: number) => st.bands.find((b) => b.f === f)!;

describe('soundStats', () => {
  it('measures a tone: its level, its peak, and the band it is in', () => {
    const st = soundStats(pcm(sine(2, 1000, 0.5)));
    expect(st.rms).toBeCloseTo(-9.03, 1);
    expect(st.peak).toBeCloseTo(-6.02, 1);
    const loudest = [...st.bands].sort((a, b) => b.level - a.level)[0]!;
    expect(loudest.f).toBe(1000);
    // The bands are an octave wide and gentle: two octaves off, a tone is 14.6 dB down.
    expect(band(st, 1000).level - band(st, 250).level).toBeCloseTo(14.6, 0);
  });

  it('finds steady noise steady and smooth (static)', () => {
    const st = soundStats(pcm(noise(8, 1)));
    for (const b of st.bands) {
      expect(b.swell).toBeLessThan(3);
      expect(b.events).toBeLessThan(8);
    }
    // White noise rises about 3 dB an octave in octave bands.
    expect(band(st, 4000).level - band(st, 500).level).toBeGreaterThan(6);
  });

  it('finds the swell in noise that comes and goes over seconds', () => {
    const x = noise(16, 2);
    for (let i = 0; i < x.length; i++) x[i] = x[i]! * (0.52 + 0.48 * Math.sin((2 * Math.PI * 0.2 * i) / RATE));
    const st = soundStats(pcm(x));
    expect(band(st, 1000).swell).toBeGreaterThan(10);
    expect(band(st, 1000).events).toBeLessThan(band(st, 1000).swell + 8);
  });

  it('finds the events in a sound made of separate ticks', () => {
    const x = noise(8, 3, 0.002);
    const r = seeded(4);
    for (let k = 0; k < 60; k++) {
      const at = Math.floor(r() * (x.length - 400));
      for (let j = 0; j < 300; j++) x[at + j] = x[at + j]! + 0.6 * Math.exp(-j / 40) * Math.sin(j * 0.45);
    }
    expect(band(soundStats(pcm(x)), 4000).events).toBeGreaterThan(15);
  });

  it('measures the two sides mixed together, and how alike they are', () => {
    const a = noise(2, 5);
    const b = noise(2, 6);
    expect(soundStats(pcm(a, a)).correlation).toBeCloseTo(1, 5);
    expect(soundStats(pcm(a, a)).rms).toBeCloseTo(soundStats(pcm(a)).rms, 5);
    expect(Math.abs(soundStats(pcm(a, b)).correlation!)).toBeLessThan(0.05);
    expect(soundStats(pcm(a)).correlation).toBeNull();
  });

  it('gives numbers, not NaN, for silence and for a sound shorter than a frame', () => {
    for (const x of [new Float32Array(RATE), noise(0.001, 7), new Float32Array(0)]) {
      const st = soundStats(pcm(x));
      for (const v of [st.rms, st.peak, ...st.bands.flatMap((b) => [b.level, b.swell, b.events])]) expect(Number.isFinite(v)).toBe(true);
    }
    expect(soundStats(pcm(new Float32Array(RATE))).rms).toBe(-180);
  });

  it('prints one row each for level, swell, and events under the bands', () => {
    const st = soundStats(pcm(noise(1, 8), noise(1, 9)));
    const lines = statLines(st).split('\n');
    expect(lines).toHaveLength(4);
    for (const f of BANDS) expect(lines[0]).toContain(String(f));
    expect(lines.slice(1).map((l) => l.trim().split(/\s+/)[0])).toEqual(['level', 'swell', 'events']);
    expect(summaryLine(st)).toMatch(/^rms -?\d+\.\d dB, peak -?\d+\.\d dB, left\/right -?\d\.\d\d$/);
    expect(summaryLine(soundStats(pcm(noise(1, 8))))).toMatch(/^rms -?\d+\.\d dB, peak -?\d+\.\d dB$/);
  });
});

describe('correlation', () => {
  it('is 1 for a point, -1 for sides that cancel in mono, and 1 for silence', () => {
    const a = noise(1, 10);
    expect(correlation(a, a)).toBeCloseTo(1, 6);
    expect(correlation(a, a.map((v) => -v))).toBeCloseTo(-1, 6);
    expect(correlation(new Float32Array(100), new Float32Array(100))).toBe(1);
  });

  it('can look at a stretch', () => {
    const a = noise(1, 11);
    const b = Float32Array.from(a, (v, i) => (i < 1000 ? v : -v));
    expect(correlation(a, b, 0, 1000)).toBeCloseTo(1, 6);
    expect(correlation(a, b, 1000, 2000)).toBeCloseTo(-1, 6);
  });
});

describe('rmsDb', () => {
  it('is the power of every channel together, over a window', () => {
    const full = new Float32Array(1000).fill(1);
    const half = new Float32Array(1000).fill(-0.5);
    expect(rmsDb([full])).toBeCloseTo(0, 5);
    expect(rmsDb([half])).toBeCloseTo(-6.02, 2);
    expect(rmsDb([full, new Float32Array(1000)])).toBeCloseTo(-3.01, 2);
    const late = Float32Array.from({ length: 1000 }, (_, i) => (i < 500 ? 0 : 1));
    expect(rmsDb([late], 500, 1000)).toBeCloseTo(0, 5);
    expect(rmsDb([late], 0, 500)).toBeLessThan(-100);
  });
});

describe('slice', () => {
  it('cuts a stretch out by seconds, as a sound starts: its first tenth of a second', () => {
    // A bang: a bright crack, then a long low tail that swamps it in the whole sound's numbers.
    const n = RATE * 3;
    const x = new Float32Array(n);
    const r = seeded(12);
    for (let i = 0; i < n; i++) x[i] = 0.5 * Math.exp(-i / (RATE * 1.2)) * Math.sin((2 * Math.PI * 60 * i) / RATE) + (i < RATE * 0.05 ? (r() * 2 - 1) * 0.5 : 0);
    const whole = soundStats(pcm(x));
    const onset = soundStats(slice(pcm(x), 0, 0.1));
    expect(slice(pcm(x), 0, 0.1).channels[0]).toHaveLength(4410);
    expect(band(onset, 4000).level).toBeGreaterThan(band(whole, 4000).level + 10);
    expect(slice(pcm(x), 2.9, 99).channels[0]).toHaveLength(4410);
  });
});

describe('flaws', () => {
  it('counts what should never be in a render', () => {
    expect(flaws([Float32Array.of(0, 0.5, -0.99)])).toEqual({ nan: 0, clipped: 0 });
    expect(flaws([Float32Array.of(NaN, 1, -1.2), Float32Array.of(0.2, NaN, 1)])).toEqual({ nan: 2, clipped: 3 });
  });
});

describe('difference', () => {
  it('finds nothing between a sound and itself', () => {
    const a = noise(1, 20);
    const d = difference(pcm(a, a), pcm(a.slice(), a.slice()));
    expect(d).toMatchObject({ samples: 2 * RATE, differing: 0, first: -1, largest: 0, level: -180, shape: null });
    expect(same(d)).toBe(true);
  });

  it('calls a few samples one step apart the same sound, and says where they are', () => {
    const a = noise(1, 21);
    const b = a.slice();
    b[22050] = b[22050]! + 1 / 32768;
    b[30000] = b[30000]! - 1 / 32768;
    const d = difference(pcm(a), pcm(b));
    expect(d.differing).toBe(2);
    expect(d.first).toBeCloseTo(0.5, 6);
    expect(d.largest).toBeCloseTo(1 / 32768, 9);
    expect(d.level).toBeLessThan(-120);
    expect(d.of).toBeCloseTo(rmsDb([a]), 6);
    expect(same(d)).toBe(true);
  });

  it('calls a real change a change', () => {
    const a = noise(1, 22);
    const quieter = a.map((v) => v * 0.9);
    const d = difference(pcm(a), pcm(quieter));
    expect(same(d)).toBe(false);
    expect(d.level).toBeCloseTo(d.of - 20, 0);
    expect(same(difference(pcm(a), pcm(noise(1, 23))))).toBe(false);
  });

  it('will not compare sounds of different shapes', () => {
    const a = noise(1, 24);
    expect(difference(pcm(a), pcm(a.subarray(0, 100))).shape).toMatch(/1\.000 s against 0\.002 s/);
    expect(difference(pcm(a), pcm(a, a)).shape).toMatch(/1 channels against 2/);
    expect(difference(pcm(a), { channels: [a], rate: 48000 }).shape).toMatch(/44100 Hz against 48000 Hz/);
    expect(same(difference(pcm(a), pcm(a, a)))).toBe(false);
  });
});
