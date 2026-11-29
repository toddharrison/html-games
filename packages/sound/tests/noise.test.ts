import { describe, expect, it } from 'vitest';
import { fillNoise, foldLoop, noiseBuffer } from '../src/noise.ts';
import { seeded } from '../src/random.ts';
import { soundStats } from '../src/stats.ts';
import { fakeContext } from './fakeAudio.ts';

const RATE = 44100;
const band = (x: Float32Array, f: number) => soundStats({ channels: [x], rate: RATE }).bands.find((b) => b.f === f)!.level;

describe('fillNoise', () => {
  it('is one roll a sample, spread over -1 to 1, for white', () => {
    const out = new Float32Array(1000);
    fillNoise('white', seeded(1), out);
    const r = seeded(1);
    expect([...out]).toEqual([...Float32Array.from({ length: 1000 }, () => r() * 2 - 1)]);
  });

  it('colours it: white rises 3 dB an octave in octave bands, pink is flat, brown falls', () => {
    const slope = (colour: 'white' | 'pink' | 'brown') => {
      const out = new Float32Array(RATE * 6);
      fillNoise(colour, seeded(2), out);
      return (band(out, 4000) - band(out, 500)) / 3;
    };
    expect(slope('white')).toBeCloseTo(3, 0);
    expect(Math.abs(slope('pink'))).toBeLessThan(0.7);
    expect(slope('brown')).toBeCloseTo(-3, 0);
  });

  it('runs on past the end into a second stretch, as one unbroken run', () => {
    for (const colour of ['white', 'pink', 'brown'] as const) {
      const whole = new Float32Array(600);
      fillNoise(colour, seeded(3), whole);
      const out = new Float32Array(500);
      const over = new Float32Array(100);
      fillNoise(colour, seeded(3), out, over);
      expect([...out, ...over]).toEqual([...whole]);
    }
  });
});

describe('foldLoop', () => {
  it('fades the run past the end out over the start fading in, so the loop has no seam', () => {
    const d = new Float32Array(1000).fill(1);
    const over = new Float32Array(100).fill(-1);
    foldLoop(d, over);
    // Where the loop comes round, it carries on with what came after its end.
    expect(d[0]).toBe(-1);
    expect(d[50]).toBeCloseTo(Math.sqrt(0.5) - Math.sqrt(0.5), 6);
    expect(d[99]).toBeCloseTo(Math.sqrt(0.99) - Math.sqrt(0.01), 6);
    expect(d[100]).toBe(1);
  });
});

describe('noiseBuffer', () => {
  it("makes Behemoth's bank noise exactly: one channel, no fold", () => {
    // As the game made it (synth.ts `bank`, at d13f845), pink.
    const reference = (random: () => number) => {
      const d = new Float32Array(Math.floor(RATE * 2));
      let b0 = 0, b1 = 0, b2 = 0, b3 = 0, b4 = 0, b5 = 0, b6 = 0;
      for (let i = 0; i < d.length; i++) {
        const w = random() * 2 - 1;
        b0 = 0.99886 * b0 + w * 0.0555179;
        b1 = 0.99332 * b1 + w * 0.0750759;
        b2 = 0.969 * b2 + w * 0.153852;
        b3 = 0.8665 * b3 + w * 0.3104856;
        b4 = 0.55 * b4 + w * 0.5329522;
        b5 = -0.7616 * b5 - w * 0.016898;
        d[i] = (b0 + b1 + b2 + b3 + b4 + b5 + b6 + w * 0.5362) * 0.11;
        b6 = w * 0.115926;
      }
      return d;
    };
    const buf = noiseBuffer(fakeContext(RATE).ctx, 'pink', { seconds: 2, random: seeded(4) });
    expect(buf.numberOfChannels).toBe(1);
    expect(buf.getChannelData(0)).toEqual(reference(seeded(4)));
    // And brown.
    const brown = noiseBuffer(fakeContext(RATE).ctx, 'brown', { seconds: 2, random: seeded(5) });
    const r = seeded(5);
    let last = 0;
    const want = Float32Array.from({ length: RATE * 2 }, () => {
      last = (last + 0.02 * (r() * 2 - 1)) / 1.02;
      return last * 3.5;
    });
    expect(brown.getChannelData(0)).toEqual(want);
  });

  it("makes Snowline's noise exactly: two channels, each its own run, ends folded", () => {
    // As the game made it (platform/synth.ts `noiseBuffers`, at d13f845).
    const reference = (random: () => number, seconds: number, colour: 'white' | 'pink' | 'brown') => {
      const fold = 2048;
      const n = Math.floor(RATE * seconds);
      const out: Float32Array[] = [];
      for (let ch = 0; ch < 2; ch++) {
        const d = new Float32Array(n);
        const over = new Float32Array(fold);
        let b0 = 0, b1 = 0, b2 = 0, b3 = 0, b4 = 0, b5 = 0, b6 = 0, last = 0;
        for (let i = 0; i < n + fold; i++) {
          const x = random() * 2 - 1;
          let v = x;
          if (colour === 'pink') {
            b0 = 0.99886 * b0 + x * 0.0555179;
            b1 = 0.99332 * b1 + x * 0.0750759;
            b2 = 0.969 * b2 + x * 0.153852;
            b3 = 0.8665 * b3 + x * 0.3104856;
            b4 = 0.55 * b4 + x * 0.5329522;
            b5 = -0.7616 * b5 - x * 0.016898;
            v = (b0 + b1 + b2 + b3 + b4 + b5 + b6 + x * 0.5362) * 0.11;
            b6 = x * 0.115926;
          } else if (colour === 'brown') {
            last = (last + 0.02 * x) / 1.02;
            v = last * 3.5;
          }
          if (i < n) d[i] = v;
          else over[i - n] = v;
        }
        for (let i = 0; i < fold; i++) d[i] = d[i]! * Math.sqrt(i / fold) + over[i]! * Math.sqrt(1 - i / fold);
        out.push(d);
      }
      return out;
    };
    for (const [colour, seconds] of [['white', 0.5], ['pink', 0.7], ['brown', 0.9]] as const) {
      const buf = noiseBuffer(fakeContext(RATE).ctx, colour, { seconds, channels: 2, fold: 2048, random: seeded(6) });
      const want = reference(seeded(6), seconds, colour);
      expect(buf.numberOfChannels).toBe(2);
      expect(buf.getChannelData(0)).toEqual(want[0]);
      expect(buf.getChannelData(1)).toEqual(want[1]);
    }
  });
});
