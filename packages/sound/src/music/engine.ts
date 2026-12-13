// The music bus: a channel per voice (its insert, its place on the stage) into a dry path and a hall,
// then a low cut, a glue compressor, the bus's level, and the duck (under the sound effects).
//
// What a game supplies is its band: the instruments, where each sits, the hall, the levels. A note's
// *tone* follows its dynamic (`dyn`: ghost, plain, accent) and its *level* follows `vel` (the dynamic
// times its part's gain), so turning a part down in the mix doesn't also dull it.
//
// Only the voices a piece uses get a channel: an insert left running for a voice that never plays (an
// ensemble's swept delay lines) is worked out sample by sample all the same.

import { compressor, type LimiterSpec } from '../mix.ts';
import type { Random } from '../random.ts';
import type { NoteEvent } from './director.ts';
import type { Insert } from './inserts.ts';
import { filter, hz } from './patch.ts';

/** One note, as an instrument plays it. */
export interface Shot {
  /** Hz. */
  f: number;
  /** Start (context time) and length (s). */
  t: number;
  dur: number;
  /** Level: the dynamic times the part's gain. */
  vel: number;
  /** The dynamic alone (0.4 ghost, 0.7 plain, 1 accent): shapes the tone. */
  dyn: number;
  /** Slurred from the note before, this many semitones away: no new attack. */
  slur?: number;
}

/** Builds one note's nodes into `out` (its voice's channel), every one of them scheduled to stop. */
export type Instrument = (ctx: BaseAudioContext, out: AudioNode, note: Shot) => void;

/** Where a voice sits and what its channel does to it. */
export interface Seat {
  level: number;
  /** Where it sits on the stage (-1 left to 1 right). */
  pan: number;
  /** Reverb send: how far back it sits. */
  wet: number;
  /** How ragged its entries are (s): a section never lands together, a drummer nearly does. */
  loose: number;
  insert?: Insert;
}

/** A dip of the music under a sound effect. */
export interface Duck {
  /** 0–1: the share of the music's level taken away. */
  depth: number;
  /** Seconds it stays down before easing back. */
  hold: number;
}

/** What a game's music is played by. */
export interface Band<Voice extends string> {
  /** The whole bus's level. */
  level: number;
  seats: Record<Voice, Seat>;
  instruments: Record<Voice, Instrument>;
  /** The room they play in: its impulse (made once per audio context) and how much of it. None: dry. */
  hall?: { impulse(ctx: BaseAudioContext): AudioBuffer; wet: number };
  /** A high-pass on the whole bus (Hz, 24 dB an octave): the octaves below it are left to something else (an engine's rumble). */
  lowCut?: number;
  /** A compressor on the whole bus, to hold the parts together. */
  glue?: LimiterSpec;
  /** How fast the music dips under a big sound and how slowly it comes back (time constants, s; 0.015 and 0.4 unless given). */
  duck?: { attack: number; release: number };
  /** How far a note's level strays from the one before (0.06, six parts in a hundred either way, unless given): no player strikes twice alike. */
  touch?: number;
  /** Rolls each note's raggedness and touch. */
  random: Random;
}

/** How fast a retuned setting eases to its new value (a time constant, s). */
const RETUNE = 0.03;

export class MusicEngine<Voice extends string> {
  readonly ctx: BaseAudioContext;
  private readonly band: Band<Voice>;
  private readonly master: GainNode;
  private readonly ducker: GainNode;
  private readonly channels = new Map<Voice, GainNode>();
  /** What `retune` moves: each seat's place and send, and the bus's own nodes. */
  private readonly placed = new Map<Voice, { pan: StereoPannerNode; send: GainNode | null }>();
  private readonly glue: DynamicsCompressorNode | null = null;
  private readonly lowCut: BiquadFilterNode[] = [];
  private readonly hallWet: GainNode | null = null;
  /** The inserts' LFOs, which run for as long as the engine does. */
  private readonly running: OscillatorNode[] = [];
  /** The share of the band's level the bus was last faded to, and when that fade is over. */
  private faded = 1;
  private fadeEnd = 0;
  private duckDepth = 0;
  private duckUntil = 0;
  private duckLocked = false;

  /** `voices`: the ones that will play (`voicesOf` a piece); every one the band has, unless given. */
  constructor(ctx: BaseAudioContext, out: AudioNode, band: Band<Voice>, voices?: Iterable<NoInfer<Voice>>) {
    this.ctx = ctx;
    this.band = band;
    this.master = ctx.createGain();
    this.master.gain.value = band.level;
    this.ducker = ctx.createGain();
    this.master.connect(this.ducker).connect(out);
    let mix: AudioNode = this.master;
    if (band.glue) {
      const glue = compressor(ctx, band.glue);
      glue.connect(mix);
      mix = glue;
      this.glue = glue;
    }
    if (band.lowCut !== undefined) {
      // Two stages: 24 dB an octave.
      const lowCut = filter(ctx, 'highpass', band.lowCut);
      const second = filter(ctx, 'highpass', band.lowCut);
      lowCut.connect(second).connect(mix);
      mix = lowCut;
      this.lowCut.push(lowCut, second);
    }
    const dry = ctx.createGain();
    dry.connect(mix);
    let reverb: ConvolverNode | null = null;
    if (band.hall) {
      reverb = ctx.createConvolver();
      reverb.buffer = band.hall.impulse(ctx);
      const wet = ctx.createGain();
      wet.gain.value = band.hall.wet;
      reverb.connect(wet).connect(mix);
      this.hallWet = wet;
    }
    const wanted = voices && new Set(voices);
    // In the band's own order whichever are wanted, so the same parts always sum the same way.
    for (const id of Object.keys(band.seats) as Voice[]) {
      if (wanted && !wanted.has(id)) continue;
      const seat = band.seats[id];
      const input = ctx.createGain();
      // Always two channels, whether a voice plays to one side, both, or the middle.
      input.channelCount = 2;
      input.channelCountMode = 'explicit';
      input.gain.value = seat.level;
      const pan = ctx.createStereoPanner();
      pan.pan.value = seat.pan;
      (seat.insert?.(ctx, input, this.running) ?? input).connect(pan).connect(dry);
      let send: GainNode | null = null;
      if (reverb) {
        send = ctx.createGain();
        send.gain.value = seat.wet;
        pan.connect(send).connect(reverb);
      }
      this.channels.set(id, input);
      this.placed.set(id, { pan, send });
    }
  }

  /**
   * Takes up the band's settings as they stand now (a mixing desk has moved them): the bus's level, the
   * hall's share, the low cut, the glue, and each seat's level, place, and send. Each eases over, so
   * nothing jumps. What is built once (an insert, the hall's impulse, a part of the bus the band didn't
   * have) is not touched: that takes a new engine (`MusicPlayer.rebuild`).
   */
  retune(): void {
    const { band } = this;
    const now = this.ctx.currentTime;
    const ease = (p: AudioParam, v: number) => p.setTargetAtTime(v, now, RETUNE);
    // Not across a fade or a silence under way: those end at the level they were given.
    if (now >= this.fadeEnd) ease(this.master.gain, this.faded * band.level);
    if (band.hall && this.hallWet) ease(this.hallWet.gain, band.hall.wet);
    if (band.lowCut !== undefined) for (const f of this.lowCut) ease(f.frequency, band.lowCut);
    if (band.glue && this.glue) {
      ease(this.glue.threshold, band.glue.threshold);
      ease(this.glue.knee, band.glue.knee);
      ease(this.glue.ratio, band.glue.ratio);
      if (band.glue.attack !== undefined) ease(this.glue.attack, band.glue.attack);
      if (band.glue.release !== undefined) ease(this.glue.release, band.glue.release);
    }
    for (const [id, input] of this.channels) {
      const seat = band.seats[id];
      const { pan, send } = this.placed.get(id)!;
      ease(input.gain, seat.level);
      ease(pan.pan, seat.pan);
      if (send) ease(send.gain, seat.wet);
    }
  }

  /** Schedules a bar's notes from its downbeat at `start` (context time). */
  playBar(notes: readonly NoteEvent<Voice>[], start: number, beatSeconds: number): void {
    const { random, seats, instruments, touch = 0.06 } = this.band;
    const rand = (lo: number, hi: number) => lo + random() * (hi - lo);
    for (const n of notes) {
      const channel = this.channels.get(n.voice);
      if (!channel) throw new Error(`music: no channel for "${n.voice}" (not among the voices the engine was made with)`);
      instruments[n.voice](this.ctx, channel, {
        f: hz(n.pitch),
        // No two players land together, or strike twice alike.
        t: start + n.beat * beatSeconds + rand(0, seats[n.voice].loose),
        dur: n.dur * beatSeconds,
        vel: n.vel * rand(1 - touch, 1 + touch),
        dyn: n.dyn,
        slur: n.slur,
      });
    }
  }

  /** Fades the whole bus to `level` (0–1 of the band's level) over `seconds`. */
  fade(level: number, seconds: number): void {
    const g = this.master.gain;
    const now = this.ctx.currentTime;
    g.cancelScheduledValues(now);
    g.setValueAtTime(g.value, now);
    g.linearRampToValueAtTime(level * this.band.level, now + seconds);
    this.faded = level;
    this.fadeEnd = now + seconds;
  }

  /**
   * Cuts the music to silence now and brings it back at `until` (for a finale after a silence), with
   * ducking switched off from then on, so nothing dips the last chord.
   */
  silenceUntil(until: number): void {
    const now = this.ctx.currentTime;
    const m = this.master.gain;
    m.cancelScheduledValues(now);
    m.setValueAtTime(m.value, now);
    m.setTargetAtTime(0, now, 0.03);
    m.setValueAtTime(this.band.level, until);
    this.faded = 1;
    this.fadeEnd = until;
    const d = this.ducker.gain;
    d.cancelScheduledValues(now);
    d.setValueAtTime(1, now);
    this.duckLocked = true;
  }

  /** Dips the music under a sound effect; a deeper or longer duck takes over a shallower one. */
  duck({ depth, hold }: Duck): void {
    if (this.duckLocked) return;
    const now = this.ctx.currentTime;
    const active = now < this.duckUntil;
    const d = active ? Math.max(depth, this.duckDepth) : depth;
    const until = Math.max(active ? this.duckUntil : 0, now + hold);
    if (active && d === this.duckDepth && until === this.duckUntil) return;
    const g = this.ducker.gain;
    g.cancelScheduledValues(now);
    g.setValueAtTime(g.value, now);
    g.setTargetAtTime(1 - d, now, this.band.duck?.attack ?? 0.015);
    g.setTargetAtTime(1, until, this.band.duck?.release ?? 0.4);
    this.duckDepth = d;
    this.duckUntil = until;
  }

  destroy(): void {
    this.ducker.disconnect();
    for (const lfo of this.running) lfo.stop();
  }
}
