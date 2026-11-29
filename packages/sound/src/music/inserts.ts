// A voice has two halves. What changes with every note (pitch, envelope, the filter's sweep) is built
// per note, by its instrument; what never changes (an instrument's body resonances, a vowel's formants,
// a string machine's ensemble chorus) is built once, as its channel's insert. These are the inserts.

import { filter, phased } from './patch.ts';

/**
 * A channel's fixed processing, built once: takes the channel's input, returns what feeds its pan.
 * Anything it starts that runs on (an LFO) goes in `running`, so the engine can stop it.
 */
export type Insert = (ctx: BaseAudioContext, input: AudioNode, running: OscillatorNode[]) => AudioNode;

export type EqBand = readonly [type: BiquadFilterType, f: number, gainDb?: number, q?: number];

/** Fixed filters in series: an instrument's body, a vowel, a mute. */
export function eq(...bands: EqBand[]): Insert {
  return (ctx, input) =>
    bands.reduce<AudioNode>((node, [type, f, gainDb = 0, q = 0.7]) => {
      const b = filter(ctx, type, f, q);
      b.gain.value = gainDb;
      return node.connect(b);
    }, input);
}

/**
 * The string machine's ensemble (what makes three sawtooths a section): three short delay lines,
 * each swept by a slow and a fast LFO a third of a cycle apart, spread left, centre, and right.
 */
export function ensemble(mix: number): Insert {
  return (ctx, input, running) => {
    const out = ctx.createGain();
    input.connect(out);
    [-1, 0, 1].forEach((side, i) => {
      const line = ctx.createDelay(0.05);
      line.delayTime.value = 0.011 + i * 0.0023;
      for (const [rate, depth] of [
        [0.61, 0.0018],
        [5.9, 0.00012],
      ] as const) {
        const lfo = ctx.createOscillator();
        lfo.setPeriodicWave(phased(ctx, i / 3));
        lfo.frequency.value = rate;
        const amount = ctx.createGain();
        amount.gain.value = depth;
        lfo.connect(amount).connect(line.delayTime);
        lfo.start();
        running.push(lfo);
      }
      const level = ctx.createGain();
      level.gain.value = mix / Math.sqrt(3);
      const pan = ctx.createStereoPanner();
      pan.pan.value = side * 0.6;
      input.connect(line).connect(level).connect(pan).connect(out);
    });
    return out;
  };
}

/** Leans a part's two sides in toward each other (0: left as they are; 1: mono), so it's wide but still sums. */
export function lean(k: number): Insert {
  return (ctx, input) => {
    const split = ctx.createChannelSplitter(2);
    const out = ctx.createChannelMerger(2);
    input.connect(split);
    for (const side of [0, 1]) {
      split.connect(out, side, side);
      const across = ctx.createGain();
      across.gain.value = k;
      split.connect(across, side);
      across.connect(out, 0, 1 - side);
    }
    return out;
  };
}

/**
 * An echo, so a sparse line hangs in the air: the part again `time` seconds later at `mix` of its level,
 * and again after that, each time at `feedback` of the last.
 */
export function echo(time: number, feedback: number, mix: number): Insert {
  return (ctx, input) => {
    const out = ctx.createGain();
    const delay = ctx.createDelay(Math.max(1, time));
    // Held at two channels: a delay is emptied if its channel count changes while its tail is sounding.
    delay.channelCount = 2;
    delay.channelCountMode = 'explicit';
    delay.delayTime.value = time;
    const again = ctx.createGain();
    again.gain.value = feedback;
    const wet = ctx.createGain();
    wet.gain.value = mix;
    delay.connect(again).connect(delay);
    input.connect(out);
    input.connect(delay).connect(wet).connect(out);
    return out;
  };
}

/** Inserts one after another. */
export const chain =
  (...inserts: Insert[]): Insert =>
  (ctx, input, running) =>
    inserts.reduce((node, insert) => insert(ctx, node, running), input);
