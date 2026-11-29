import { describe, expect, it } from 'vitest';
import { bandedTail } from '../src/impulse.ts';
import { seeded } from '../src/random.ts';
import { soundStats } from '../src/stats.ts';

const RATE = 44100;

describe('bandedTail', () => {
  it("makes Behemoth's outdoor tail exactly", () => {
    // As the game made it (synth.ts `outdoorImpulse`, at d13f845), before its slaps.
    const len = Math.floor(RATE * 2.6);
    const want = new Float32Array(len);
    const random = seeded(1);
    const kLow = 1 - Math.exp((-2 * Math.PI * 300) / RATE);
    const kMid = 1 - Math.exp((-2 * Math.PI * 2500) / RATE);
    const fall = (t: number, t60: number) => Math.exp((-6.9 * t) / t60);
    const pre = Math.floor(RATE * 0.012);
    let low = 0;
    let mid = 0;
    for (let i = pre; i < len; i++) {
      const t = (i - pre) / RATE;
      const x = random() * 2 - 1;
      low += kLow * (x - low);
      mid += kMid * (x - mid);
      want[i] = 0.3 * Math.min(1, t / 0.08) * (low * 2 * fall(t, 2.4) + (mid - low) * fall(t, 1.5) + (x - mid) * 0.6 * fall(t, 0.5));
    }
    const got = new Float32Array(len);
    bandedTail(got, RATE, { pre, level: 0.3, fadeIn: 0.08, lowBelow: 300, highAbove: 2500, low: [2, 2.4], mid: [1, 1.5], high: [0.6, 0.5] }, seeded(1));
    expect(got).toEqual(want);
  });

  it("makes the music hall's tail exactly", () => {
    // As the game made it (music/engine.ts `hall`, at d13f845), before its early echoes.
    const len = Math.round(RATE * 2.8);
    const pre = Math.round(RATE * 0.022);
    const want = new Float32Array(len);
    const random = seeded(2);
    const kLow = 1 - Math.exp((-2 * Math.PI * 350) / RATE);
    const kMid = 1 - Math.exp((-2 * Math.PI * 3200) / RATE);
    const fall = (seconds: number, rt: number) => Math.exp((-6.9 * seconds) / rt);
    let low = 0;
    let mid = 0;
    for (let i = pre; i < len; i++) {
      const s = (i - pre) / RATE;
      const x = random() * 2 - 1;
      low += kLow * (x - low);
      mid += kMid * (x - mid);
      const bands = low * fall(s, 2.6) + (mid - low) * fall(s, 2.2) + (x - mid) * fall(s, 1);
      want[i] = 0.07 * Math.min(1, s / 0.06) * bands;
    }
    const got = new Float32Array(len);
    bandedTail(got, RATE, { pre, level: 0.07, fadeIn: 0.06, lowBelow: 350, highAbove: 3200, low: [1, 2.6], mid: [1, 2.2], high: [1, 1] }, seeded(2));
    expect(got).toEqual(want);
  });

  it('is silent before the pre-delay, builds up, and dies away, the highs first', () => {
    const d = new Float32Array(RATE * 3);
    const pre = 1000;
    bandedTail(d, RATE, { pre, level: 0.3, fadeIn: 0.08, lowBelow: 300, highAbove: 2500, low: [1, 2.4], mid: [1, 1.5], high: [1, 0.5] }, seeded(3));
    expect([...d.subarray(0, pre)].every((v) => v === 0)).toBe(true);
    expect(d[pre]).toBe(0);
    const at = (from: number, f: number) => soundStats({ channels: [d.subarray(Math.floor(from * RATE), Math.floor((from + 0.5) * RATE))], rate: RATE }).bands.find((b) => b.f === f)!.level;
    // Over a second the top loses more than the bottom (35 dB against 25 here: the bands are split by
    // gentle one-pole filters, so the slow low band leaks up and holds the top from falling further).
    expect(at(0.2, 8000) - at(1.2, 8000)).toBeGreaterThan(at(0.2, 125) - at(1.2, 125) + 8);
    expect(at(2.2, 125)).toBeLessThan(at(0.2, 125) - 30);
  });
});
