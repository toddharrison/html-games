// A voice's notes rendered ahead into memory and played from there: the cost of a note built from many
// nodes (oscillators, filters, envelopes, noise) becomes one buffer played into the voice's channel.
//
// A note is baked by its pitch, its dynamic, and its level as the score gives it (the dynamic times the
// part's gain): what an instrument's sound follows (engine.ts: *tone* follows `dyn`, *level* follows `vel`).
// So an instrument whose sound follows a note's length, or a slur, can't be baked by this. The scheduler
// still places every note (its raggedness, the tempo) and still rolls each note's touch: a take is played
// at the note's own moment and scaled to its touched level, never stretched or sped up.
//
// An instrument that rolls dice in every note would sound stamped from one take, so each note gets several,
// each from its own seed, and a note never plays the same take twice running. Until a note's takes are
// all made it plays live; a bake that fails plays live throughout; and a note whose instrument's numbers
// have changed since it was baked (a desk, a console) plays live, never an old take.

import { seeded, type Dice } from '../random.ts';
import type { Instrument, Shot } from './engine.ts';

/** A note to bake, as the score gives it: its pitch (Hz), its dynamic, and its level (the dynamic times its part's gain). */
export interface BakeNote {
  f: number;
  dyn: number;
  vel: number;
}

export interface BakeOptions {
  /** Takes made of each note. */
  takes: number;
  /** The longest one of the instrument's notes sounds (s): each take's length. A take still sounding at its end fails the bake. */
  ring: number;
  /** Everything the instrument reads from its tables: a note whose numbers differ from the bake's plays live. */
  numbers: () => unknown;
  /** The dice the instrument rolls. Each take rolls its own seed through it while it is built, and which take plays is rolled on it. */
  dice: Dice;
  /** The bake's seed: take `k` of the `i`th note rolls `seed + i × takes + k`. */
  seed: number;
  /** How far a note's touched level may stray from its baked one (a share) and still be played from its take, scaled. */
  reach: number;
  /** The seconds the bake rests after each take, as a share of the seconds that take took (1 unless given: never more than half a core). 0 in a render. */
  rest?: number;
}

export interface BakeStatus {
  state: 'pending' | 'ready' | 'failed' | 'stale';
  /** Notes asked for, and notes whose takes are all made. */
  notes: number;
  baked: number;
  takes: number;
  /** Memory the takes hold (bytes). */
  bytes: number;
  /** Wall-clock milliseconds from the bake's start to its end (its rests included), or so far. */
  ms: number;
  error?: string;
}

/** A sample under this (-140 dB) is the end of a take's ring. */
const SILENT = 1e-7;
/** The share of a take at its end that must be silent: the whole ring is in it. */
const TAIL = 0.02;

const keyOf = (f: number, dyn: number) => `${f}|${dyn}`;

interface Baked {
  vel: number;
  takes: AudioBuffer[];
  /** The take played last, or -1. */
  last: number;
}

export class Bake {
  /** The instrument to play in place of the one baked: a take where one is ready, the live note where none is. */
  readonly instrument: Instrument;
  private readonly live: Instrument;
  private readonly notes: readonly BakeNote[];
  private readonly o: BakeOptions;
  private readonly ready = new Map<string, Baked[]>();
  private state: BakeStatus['state'] = 'pending';
  private error: string | undefined;
  /** The instrument's numbers as the bake was made from them. */
  private numbers = '';
  private rate = 0;
  private baked = 0;
  private takes = 0;
  private bytes = 0;
  private began = 0;
  private ended = 0;
  private running: Promise<void> | null = null;
  private stopped = false;

  constructor(live: Instrument, notes: readonly BakeNote[], o: BakeOptions) {
    this.live = live;
    // The same note twice is baked once.
    const seen = new Set<string>();
    this.notes = notes.filter((n) => {
      const k = `${keyOf(n.f, n.dyn)}|${n.vel}`;
      return !seen.has(k) && seen.add(k);
    });
    this.o = o;
    this.instrument = (ctx, out, shot) => {
      const take = this.takeFor(ctx, shot);
      if (!take) return this.live(ctx, out, shot);
      const source = ctx.createBufferSource();
      source.buffer = take.buffer;
      const level = ctx.createGain();
      level.gain.value = take.scale;
      source.connect(level).connect(out);
      source.start(shot.t);
    };
  }

  get status(): BakeStatus {
    const ms = this.began ? (this.ended || performance.now()) - this.began : 0;
    return { state: this.state, notes: this.notes.length, baked: this.baked, takes: this.takes, bytes: this.bytes, ms, error: this.error };
  }

  /**
   * Makes every note's takes at `rate` (the playing context's), one take at a time, resting between them.
   * Each note is played from its takes once they are all made. Never rejects: a failure is the status's.
   */
  start(rate: number): Promise<void> {
    this.running ??= this.run(rate);
    return this.running;
  }

  /** No more takes are made (the music it was for is over): what is made still plays. */
  stop(): void {
    this.stopped = true;
  }

  private async run(rate: number): Promise<void> {
    const { takes, seed, rest = 1 } = this.o;
    this.rate = rate;
    this.began = performance.now();
    try {
      this.numbers = JSON.stringify(this.o.numbers());
      for (const [i, n] of this.notes.entries()) {
        const made: AudioBuffer[] = [];
        for (let k = 0; k < takes; k++) {
          if (this.stopped) return;
          const from = performance.now();
          made.push(await this.take(n, seed + i * takes + k, rate));
          if (rest > 0) await new Promise((go) => setTimeout(go, (performance.now() - from) * rest));
        }
        const key = keyOf(n.f, n.dyn);
        this.ready.set(key, [...(this.ready.get(key) ?? []), { vel: n.vel, takes: made, last: -1 }]);
        this.baked++;
        this.takes += made.length;
        this.bytes += made.reduce((a, b) => a + b.length * b.numberOfChannels * 4, 0);
      }
      if (this.state === 'pending') this.state = 'ready';
    } catch (e) {
      this.state = 'failed';
      this.error = e instanceof Error ? e.message : String(e);
      this.ready.clear();
    } finally {
      this.ended = performance.now();
    }
  }

  /** One take: the note alone, from its moment to the end of its ring, rolled from `seed`, then cut at the end of its ring (one channel if both sides are the same). */
  private async take(n: BakeNote, seed: number, rate: number): Promise<AudioBuffer> {
    const ctx = new OfflineAudioContext(2, Math.ceil(this.o.ring * rate), rate);
    this.o.dice.during(seeded(seed), () => this.live(ctx, ctx.destination, { f: n.f, t: 0, dur: 0, vel: n.vel, dyn: n.dyn }));
    const whole = await ctx.startRendering();
    const channels = Array.from({ length: whole.numberOfChannels }, (_, c) => whole.getChannelData(c));
    let end = 0;
    for (const x of channels) for (let i = x.length - 1; i >= end; i--) if (Math.abs(x[i]!) > SILENT) end = i + 1;
    if (end > whole.length * (1 - TAIL)) throw new Error(`a note still sounds ${this.o.ring} s after it starts`);
    // An instrument that sounds the same on both sides is kept as one channel: half the memory, and it
    // goes into the voice's channel as the live note does (a mono source is heard equally on both sides).
    const one = channels.every((x) => x.subarray(0, end).every((v, i) => v === channels[0]![i]));
    const kept = one ? channels.slice(0, 1) : channels;
    const take = ctx.createBuffer(kept.length, Math.max(1, end), rate);
    kept.forEach((x, c) => take.copyToChannel(x.subarray(0, take.length), c));
    return take;
  }

  /** The take a note plays and its scale, or none (it plays live). */
  private takeFor(ctx: BaseAudioContext, shot: Shot): { buffer: AudioBuffer; scale: number } | null {
    if (this.state === 'failed' || this.state === 'stale' || ctx.sampleRate !== this.rate) return null;
    const baked = this.ready.get(keyOf(shot.f, shot.dyn));
    if (!baked) return null;
    let best: Baked | null = null;
    for (const b of baked) if (!best || Math.abs(Math.log(shot.vel / b.vel)) < Math.abs(Math.log(shot.vel / best.vel))) best = b;
    const scale = shot.vel / best!.vel;
    if (!(Math.abs(scale - 1) <= this.o.reach + 1e-9)) return null;
    if (JSON.stringify(this.o.numbers()) !== this.numbers) {
      this.state = 'stale';
      this.ready.clear();
      return null;
    }
    const n = best!.takes.length;
    const last = best!.last;
    const k = n < 2 ? 0 : last < 0 ? Math.floor(this.o.dice() * n) : (last + 1 + Math.floor(this.o.dice() * (n - 1))) % n;
    best!.last = k;
    return { buffer: best!.takes[k]!, scale };
  }
}
