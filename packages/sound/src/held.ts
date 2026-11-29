// Held sounds: what goes on for as long as something is so (wind, a stream, rain, an engine), its level
// and tone moved by the game from moment to moment.
//
// Two things learned from the games:
// - Nothing real holds a level. Filtered noise at a steady level is static, whatever it was meant to be:
//   a held sound's level and tone wander (`Drift`, `Gusts`), each part of it on its own.
// - A held sound that can't be heard should cost nothing. Every loop left running at zero gain is still
//   worked out sample by sample: a valley's worth of them cost a tenth of a core in silence. So a `Layer`
//   rests: when it has faded to nothing it stops its source, and starts one again when it's asked to sound.

import { channel, type SendSpec } from './place.ts';
import type { Random } from './random.ts';

const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v));

/**
 * A slowly wandering value (a gust's strength, a swell, how near a fly is): it heads for a new target
 * between `lo` and `hi` every so often (`every`: between this many seconds and that), eased over `ease`
 * seconds. `step` it each frame with the time now and the time passed.
 */
export class Drift {
  v: number;
  private target: number;
  private next = 0;
  private readonly random: Random;
  private readonly lo: number;
  private readonly hi: number;
  private readonly every: readonly [number, number];
  private readonly ease: number;

  constructor(random: Random, lo: number, hi: number, every: readonly [number, number], ease: number) {
    this.random = random;
    this.lo = lo;
    this.hi = hi;
    this.every = every;
    this.ease = ease;
    this.v = this.between(lo, hi);
    this.target = this.v;
  }

  private between(a: number, b: number): number {
    return a + this.random() * (b - a);
  }

  step(now: number, dt: number): number {
    if (now >= this.next) {
      this.target = this.between(this.lo, this.hi);
      this.next = now + this.between(this.every[0], this.every[1]);
    }
    this.v += (this.target - this.v) * clamp(dt / this.ease, 0, 1);
    return this.v;
  }
}

/**
 * Wind never holds still: a slow swell (the air rising and dying over many seconds), quicker flurries on
 * it, and the buffeting within those. 0 in a lull, 1 at the top of a gust.
 */
export class Gusts {
  private readonly swell: Drift;
  private readonly flurry: Drift;
  private readonly buffet: Drift;

  constructor(random: Random) {
    this.swell = new Drift(random, 0.03, 1, [3, 10], 2.2);
    this.flurry = new Drift(random, 0, 1, [0.5, 2.2], 0.5);
    this.buffet = new Drift(random, 0.6, 1, [0.08, 0.4], 0.1);
  }

  step(now: number, dt: number): number {
    return this.swell.step(now, dt) * (0.35 + 0.65 * this.flurry.step(now, dt)) * this.buffet.step(now, dt);
  }
}

/** A source that is sounding: what to connect, and how to stop it and let it go. */
export interface LiveSource {
  node: AudioNode;
  stop(): void;
}

/**
 * A buffer that loops, and can be stopped and started again: each start picks up where the loop would
 * have been by then had it never stopped. So resting a sound and waking it rolls nothing and loses its
 * place by nothing, and a seeded render comes out the same whether or not it rested.
 * It first starts somewhere in the buffer, by a roll, so two sounds on the same buffer differ.
 */
export class Loop {
  private readonly ctx: BaseAudioContext;
  private readonly buffer: AudioBuffer;
  private readonly offset: number;
  private readonly from: number;
  private rate: number;

  /** `rate` plays it faster and higher, or slower and lower. */
  constructor(ctx: BaseAudioContext, buffer: AudioBuffer, random: Random, rate = 1) {
    this.ctx = ctx;
    this.buffer = buffer;
    this.rate = rate;
    this.offset = random() * (buffer.duration - 0.5);
    this.from = ctx.currentTime;
  }

  start(): LiveSource & { node: AudioBufferSourceNode } {
    const src = this.ctx.createBufferSource();
    src.buffer = this.buffer;
    src.loop = true;
    src.playbackRate.value = this.rate;
    const now = this.ctx.currentTime;
    if (now === this.from) src.start(now, this.offset);
    else {
      // Where it would have been, to the frame: a browser starts a buffer on the frame nearest the offset
      // it's given, so the first start was there, and at a rate of 1 this start joins it exactly. (At
      // another rate it is within a frame, and if the rate has been moved since it began, about right.)
      const frames = this.buffer.length;
      const at = Math.round(this.offset * this.buffer.sampleRate) + Math.round((now - this.from) * this.buffer.sampleRate * this.rate);
      src.start(now, (((at % frames) + frames) % frames) / this.buffer.sampleRate);
    }
    return {
      node: src,
      stop() {
        src.stop();
        src.disconnect();
      },
    };
  }

  /** Plays it at another rate from now on: `live` (what is playing, if anything) eases to it over `tc`. */
  tune(rate: number, tc: number, live: { node: AudioNode } | null): void {
    this.rate = rate;
    (live?.node as AudioBufferSourceNode | undefined)?.playbackRate.setTargetAtTime(rate, this.ctx.currentTime, tc);
  }
}

/** Time constants a fade is given to finish before its sound is stopped: 87 dB down. */
const FADE = 10;

/**
 * A held sound: a source through filters into a level and a pan (and what it sends to a reverb), its
 * level set from moment to moment. `make` makes and starts the source. It is called at once (so whatever
 * it rolls is rolled where it always was), and again each time the layer wakes: a layer rests, its source
 * stopped, whenever it has faded to nothing, unless told not to (`rests: false`).
 * What `make` returns is `live` while it sounds (null while it rests), for moving the source's own knobs.
 */
export class Layer<S extends LiveSource = LiveSource> {
  readonly gain: GainNode;
  readonly pan: StereoPannerNode;
  readonly filters: BiquadFilterNode[];
  live: S | null = null;
  private readonly ctx: BaseAudioContext;
  private readonly make: () => S;
  private readonly rests: boolean;
  /** When the fade to nothing will be done; null while it's asked to sound. */
  private quietAt: number | null = 0;

  constructor(ctx: BaseAudioContext, out: AudioNode, make: () => S, o: { filters?: BiquadFilterNode[]; pan?: number; sends?: readonly SendSpec[]; rests?: boolean } = {}) {
    this.ctx = ctx;
    this.make = make;
    this.rests = o.rests ?? true;
    this.filters = o.filters ?? [];
    const placed = channel(ctx, out, { level: 0, pan: o.pan ?? 0, sends: o.sends ?? [] });
    this.gain = placed.level!;
    this.pan = placed.pan;
    this.filters.forEach((f, i) => f.connect(this.filters[i + 1] ?? this.gain));
    this.wake();
    if (this.rests) this.rest();
  }

  private wake(): void {
    this.live = this.make();
    this.live.node.connect(this.filters[0] ?? this.gain);
  }

  private rest(): void {
    this.live?.stop();
    this.live = null;
  }

  /** The level to ease to over `tc` seconds (a time constant). Nothing, held for long enough to fade, rests it. */
  set(v: number, tc = 0.5): void {
    const now = this.ctx.currentTime;
    const level = Math.max(0, v);
    if (level > 0) {
      this.quietAt = null;
      if (!this.live) this.wake();
    } else if (this.live && this.rests) {
      if (this.quietAt === null) this.quietAt = now + FADE * tc;
      else if (now >= this.quietAt) this.rest();
    }
    this.gain.gain.setTargetAtTime(level, now, tc);
  }

  panTo(p: number, tc = 0.6): void {
    this.pan.pan.setTargetAtTime(clamp(p, -1, 1), this.ctx.currentTime, tc);
  }

  /** Move the n-th filter's frequency. */
  tune(n: number, freq: number, tc = 0.4, at?: number): void {
    this.filters[n]?.frequency.setTargetAtTime(freq, at ?? this.ctx.currentTime, tc);
  }
}
