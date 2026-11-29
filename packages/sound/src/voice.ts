// A one-shot sound, built the way a foley artist layers a real one: a sharp transient, a filtered body,
// a sub-bass drop, a tail. A `Voice` builds one play's node graph from layers of noise and tone, each
// with its own envelope, starting at a time on the audio clock, into a placed channel.
//
// What the layers have that a single burst lacks, learned on Behemoth's guns and blasts:
// - `driven`: a soft-clipping stage shared by the loud layers, for punch and for harmonics a small
//   speaker can carry. Anything quiet sent through it is crushed by the sub tone it shares it with: body
//   layers go straight out.
// - `wide`: a second, unrelated copy of a noise layer, added to one ear and taken from the other. The two
//   ears hear different noise (it spreads) and a mono speaker hears only the first copy (nothing thins).
// - `rough` and `am`: the level shaken at random, or chopped at a rate. A slow shaker makes a short
//   sound's level a lottery: this one is quick enough to shake a short sound more than once.
// - One pitch factor for the whole play scales every frequency and noise rate in it.

import type { Random } from './random.ts';

/** How a layer's level goes: up to `peak` over `attack`, then falling 60 dB over `decay`. */
export interface Shape {
  peak: number;
  attack?: number;
  /** Seconds to fall 60 dB. */
  decay: number;
  /** Seconds after the voice's start. */
  delay?: number;
  /** Where the layer goes (the voice's `out` unless given: `driven`, say). */
  dest?: AudioNode;
  /** A buzz: the level chopped at `f` Hz (an arc, a discharge). `depth` 0–1. */
  am?: { f: number; depth: number };
  /** Turbulence: the level shaken at random, 0–1 (a rocket motor, a fire). */
  rough?: number;
}

export interface FilterSpec {
  type?: BiquadFilterType;
  f?: number;
  /** Frequency to glide to (exponentially) over `glide` seconds. */
  f1?: number;
  glide?: number;
  q?: number;
}

export type NoiseLayer<Colour extends string> = Shape &
  FilterSpec & {
    /** Which noise (white unless given). */
    color?: Colour;
    /** How fast it plays (near 1, by a roll, unless given). */
    rate?: number;
    /** 0–1: how far this layer spreads across both ears when the sound is close (`near`). */
    wide?: number;
  };

export type ToneLayer = Shape & { type?: OscillatorType; f: number; f1?: number; glide?: number; filter?: FilterSpec };

/** What a voice draws on: made once per audio context. */
export interface VoiceKit<Colour extends string> {
  ctx: BaseAudioContext;
  random: Random;
  /** Noise to loop, by colour. White is what a layer gets unless it says, and brown shakes a `rough` one. */
  noise: Record<Colour | 'white' | 'brown', AudioBuffer>;
  /** The soft-clipping curve for `driven`. */
  drive: Float32Array<ArrayBuffer>;
}

/** Nothing is asked to sound above this share of the sample rate. */
const GUARD = 0.45;
const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));

/** Builds one sound's node graph, starting at `t`, into `out`. */
export class Voice<Colour extends string = 'white' | 'brown'> {
  /** When the last of its layers is over. */
  end: number;
  readonly ctx: BaseAudioContext;
  readonly t: number;
  readonly out: AudioNode;
  /** This play's pitch shift: scales every frequency and noise rate in the voice. */
  readonly pitch: number;
  /** 1 right by the listener, falling to 0 with distance: how far `wide` layers spread, and for close-up details. */
  readonly near: number;
  private readonly kit: VoiceKit<Colour>;
  private readonly wideOut: AudioNode | null;
  private readonly width: number;
  private drive: WaveShaperNode | null = null;
  private side: GainNode | null = null;

  /** `wide`: where the spread copies go, past the pan (none: nothing spreads). `width`: how far they spread at most, 0–1. */
  constructor(kit: VoiceKit<Colour>, t: number, out: AudioNode, o: { wide?: AudioNode | null; pitch?: number; near?: number; width?: number } = {}) {
    this.kit = kit;
    this.ctx = kit.ctx;
    this.t = t;
    this.end = t;
    this.out = out;
    this.wideOut = o.wide ?? null;
    this.pitch = o.pitch ?? 1;
    this.near = o.near ?? 1;
    this.width = o.width ?? 1;
  }

  /** `v`, a little off by a roll: `pct` either way. */
  private vary(v: number, pct: number): number {
    return v * (1 + (this.kit.random() * 2 - 1) * pct);
  }

  /** A soft-clipping stage into `out`, shared by this voice's loud layers. */
  get driven(): AudioNode {
    if (!this.drive) {
      this.drive = this.ctx.createWaveShaper();
      this.drive.curve = this.kit.drive;
      this.drive.oversample = '2x';
      const trim = this.ctx.createGain();
      trim.gain.value = 0.8;
      this.drive.connect(trim).connect(this.out);
    }
    return this.drive;
  }

  /**
   * Where a wide layer's second, unrelated copy goes: added to one ear and taken from the other,
   * so the two ears hear different noise (it spreads) and a mono speaker hears only the first.
   */
  private get spread(): AudioNode {
    if (!this.side) {
      this.side = this.ctx.createGain();
      const flip = this.ctx.createGain();
      flip.gain.value = -1;
      const ears = this.ctx.createChannelMerger(2);
      this.side.connect(ears, 0, 0);
      this.side.connect(flip).connect(ears, 0, 1);
      ears.connect(this.wideOut!);
    }
    return this.side;
  }

  private envelope(s: Shape): { gain: GainNode; t0: number; stop: number } {
    const t0 = this.t + (s.delay ?? 0);
    const attack = Math.max(0.0005, s.attack ?? 0.001);
    const g = this.ctx.createGain();
    g.gain.value = 0;
    // Anchored first: a ramp after a plain `.value =` ramps from time 0, not from the note.
    g.gain.setValueAtTime(0, t0);
    g.gain.linearRampToValueAtTime(s.peak, t0 + attack);
    g.gain.setTargetAtTime(0, t0 + attack, s.decay / 6.9);
    const stop = t0 + attack + s.decay * 1.05;
    this.end = Math.max(this.end, stop);
    let last: AudioNode = g;
    if (s.am || s.rough) {
      const shaken = this.ctx.createGain();
      g.connect(shaken);
      last = shaken;
      const by = this.ctx.createGain();
      by.connect(shaken.gain);
      if (s.am) {
        // Between 1 - depth and 1.
        shaken.gain.value = 1 - s.am.depth / 2;
        by.gain.value = s.am.depth / 2;
        const osc = this.ctx.createOscillator();
        osc.type = 'square';
        osc.frequency.value = s.am.f * this.pitch;
        osc.connect(by);
        osc.start(t0);
        osc.stop(stop);
      } else {
        by.gain.value = s.rough!;
        const src = this.ctx.createBufferSource();
        src.buffer = this.kit.noise.brown;
        src.loop = true;
        // Slowed down: a shudder, not a hiss, but quick enough to shake a short sound more than once.
        src.playbackRate.value = 0.45;
        src.connect(by);
        src.start(t0, this.kit.random());
        src.stop(stop);
      }
    }
    last.connect(s.dest ?? this.out);
    return { gain: g, t0, stop };
  }

  /** A filter into `dest`, its frequency set (and gliding, if asked) from `t0`. For recipes that build their own nodes too. */
  filter(f: FilterSpec, t0: number, dest: AudioNode): BiquadFilterNode {
    const nyq = this.ctx.sampleRate * GUARD;
    const node = this.ctx.createBiquadFilter();
    node.type = f.type ?? 'lowpass';
    node.Q.value = f.q ?? (node.type === 'bandpass' ? 1 : 0.7);
    const start = clamp((f.f ?? 1000) * this.pitch, 20, nyq);
    node.frequency.setValueAtTime(start, t0);
    if (f.f1 !== undefined) node.frequency.exponentialRampToValueAtTime(clamp(f.f1 * this.pitch, 20, nyq), t0 + (f.glide ?? 0.2));
    node.connect(dest);
    return node;
  }

  /** A layer of noise, filtered if a filter is described. */
  noise(o: NoiseLayer<Colour>): void {
    this.noiseInto(o, this.envelope(o));
    const width = this.wideOut ? (o.wide ?? 0) * this.near * this.width : 0;
    if (width > 0.05) this.noiseInto(o, this.envelope({ ...o, peak: o.peak * width * 0.8, dest: this.spread }));
  }

  private noiseInto(o: NoiseLayer<Colour>, { gain, t0, stop }: { gain: GainNode; t0: number; stop: number }): void {
    const src = this.ctx.createBufferSource();
    const buf = this.kit.noise[o.color ?? 'white'];
    src.buffer = buf;
    src.loop = true;
    src.playbackRate.value = (o.rate ?? this.vary(1, 0.03)) * this.pitch;
    src.connect(o.f !== undefined || o.type ? this.filter(o, t0, gain) : gain);
    src.start(t0, this.kit.random() * buf.duration);
    src.stop(stop);
  }

  /** A layer of tone, gliding and filtered if asked. */
  tone(o: ToneLayer): void {
    const { gain, t0, stop } = this.envelope(o);
    const osc = this.ctx.createOscillator();
    osc.type = o.type ?? 'sine';
    osc.frequency.setValueAtTime(o.f * this.pitch, t0);
    if (o.f1 !== undefined) osc.frequency.exponentialRampToValueAtTime(Math.max(1, o.f1 * this.pitch), t0 + (o.glide ?? 0.2));
    osc.connect(o.filter ? this.filter(o.filter, t0, gain) : gain);
    osc.start(t0);
    osc.stop(stop);
  }

  /**
   * Struck metal: decaying partials at inharmonic ratios (a plate or beam rings this way, not
   * like a string), each slightly detuned, higher ones dying faster.
   */
  modes(base: number, ratios: readonly number[], peak: number, decay: number, delay = 0): void {
    ratios.forEach((r, i) => {
      const f = this.vary(base * r, 0.015);
      if (f * this.pitch > this.ctx.sampleRate * GUARD) return;
      this.tone({ f, peak: (peak * 0.9) / (1 + i * 0.6), attack: 0.0008, decay: decay / (1 + i * 0.45), delay });
    });
  }
}
