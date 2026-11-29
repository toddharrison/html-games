// Noise: the raw material of most synthesized sound (a blast's roar, wind, rain's wash, a snare's rattle).
// Made once per audio context and looped, each use starting somewhere else in it.
//
// How long and how wide a loop needs to be depends on what it is for. A loop of a second or two is fine
// under a short burst, but held under a scene it can be heard coming round (Snowline's first 4 s loops
// were): held noise wants several seconds, a different length for each colour so they never line up, two
// channels that differ (width), and its ends folded so there is no click where it wraps.

import type { Random } from './random.ts';

/**
 * White: every frequency alike (it rises 3 dB an octave in octave bands), hiss. Pink: 3 dB an octave
 * less, the body of most real noises. Brown: 6 dB an octave less, rumble.
 */
export type NoiseColour = 'white' | 'pink' | 'brown';

/**
 * Fills `out` with noise, one roll of `random` a sample. Given `over`, the same run goes on into it:
 * what would have come after the end, for `foldLoop`.
 */
export function fillNoise(colour: NoiseColour, random: Random, out: Float32Array, over?: Float32Array): void {
  let b0 = 0, b1 = 0, b2 = 0, b3 = 0, b4 = 0, b5 = 0, b6 = 0, last = 0;
  const n = out.length;
  const total = n + (over?.length ?? 0);
  for (let i = 0; i < total; i++) {
    const x = random() * 2 - 1;
    let v = x;
    if (colour === 'pink') {
      // Paul Kellet's pink filter.
      b0 = 0.99886 * b0 + x * 0.0555179;
      b1 = 0.99332 * b1 + x * 0.0750759;
      b2 = 0.969 * b2 + x * 0.153852;
      b3 = 0.8665 * b3 + x * 0.3104856;
      b4 = 0.55 * b4 + x * 0.5329522;
      b5 = -0.7616 * b5 - x * 0.016898;
      v = (b0 + b1 + b2 + b3 + b4 + b5 + b6 + x * 0.5362) * 0.11;
      b6 = x * 0.115926;
    } else if (colour === 'brown') {
      // White, integrated (and leaking, so it stays put).
      last = (last + 0.02 * x) / 1.02;
      v = last * 3.5;
    }
    if (i < n) out[i] = v;
    else over![i - n] = v;
  }
}

/**
 * Makes a loop seamless: the run past its end (`over`) fades out over its start fading in, at equal
 * power. Where the loop comes round, it carries on with what came after its end.
 */
export function foldLoop(d: Float32Array, over: Float32Array): void {
  const fold = over.length;
  for (let i = 0; i < fold; i++) d[i] = d[i]! * Math.sqrt(i / fold) + over[i]! * Math.sqrt(1 - i / fold);
}

/**
 * A buffer of noise to loop. Each channel is its own run (so two channels have width). `fold` is how
 * many samples of the ends are folded into each other (none unless given).
 */
export function noiseBuffer(ctx: BaseAudioContext, colour: NoiseColour, o: { seconds: number; channels?: number; fold?: number; random: Random }): AudioBuffer {
  const n = Math.floor(ctx.sampleRate * o.seconds);
  const buf = ctx.createBuffer(o.channels ?? 1, n, ctx.sampleRate);
  for (let ch = 0; ch < buf.numberOfChannels; ch++) {
    const d = buf.getChannelData(ch);
    if (!o.fold) {
      fillNoise(colour, o.random, d);
      continue;
    }
    const over = new Float32Array(o.fold);
    fillNoise(colour, o.random, d, over);
    foldLoop(d, over);
  }
  return buf;
}
