// The music bus: a channel per voice (its insert, its place on the stage) into a dry path and a hall,
// then a low cut, a glue compressor, the bus's level, and the duck (under the sound effects).
//
// What a game supplies is its band: the instruments, where each sits, the hall, the levels. A note's
// *tone* follows its dynamic (`dyn`: ghost, plain, accent) and its *level* follows `vel` (the dynamic
// times its part's gain), so turning a part down in the mix doesn't also dull it.
//
// Only the voices a piece uses get a channel: an insert left running for a voice that never plays (an
// ensemble's swept delay lines) is worked out sample by sample all the same.
//
// A recording (`Recording` in score.ts) plays into the same bus beside the voices, dry, through a fader of
// its own: the player hands it over a bar at a time, each stretch crossfaded into the next, so it keeps
// to the bar clock whatever the tempo does.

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
/** Seconds one stretch of a recording takes to give way to the next at a bar line. */
export const SEAM = 0.008;
/** A recording's fade, given as the seconds it takes, is an easing with a time constant of this share of them: all but there (-35 dB) when they are up. */
const FADE_SHARE = 0.25;

/** A stretch of a recording: where in it, when, for how long, and how fast. */
export interface Stretch {
  /** Context time it starts at, and the seconds it sounds for before the next takes over. */
  start: number;
  seconds: number;
  /** Seconds into the recording it starts from. */
  offset: number;
  /** Its speed against the recording's own. */
  rate: number;
  /** The seconds of the recording that come round (its bars): a stretch that runs past their end goes on from their start. */
  loop?: { from: number; to: number };
  /** Nothing of the recording was sounding before it (it is coming in): it starts whole, with no seam to come in over. */
  fresh?: boolean;
}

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
  private readonly dry: GainNode;
  /** Each recording's fader, the level it was last sent to, and the stretches of it still to end. */
  private readonly faders = new Map<string, { node: GainNode; level: number }>();
  private readonly stretches = new Set<AudioBufferSourceNode>();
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
    this.dry = dry;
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

  /**
   * Schedules a bar's notes from its downbeat at `start` (context time). `fade`: when the notes marked
   * `fades` (their layer is leaving) start to die away and when they are gone, as a hand on their fader:
   * what they have sent to the hall rings on.
   */
  playBar(notes: readonly NoteEvent<Voice>[], start: number, beatSeconds: number, fade?: { from: number; to: number }): void {
    const { random, seats, instruments, touch = 0.06 } = this.band;
    const rand = (lo: number, hi: number) => lo + random() * (hi - lo);
    /** A fader for this bar's leaving notes of each voice, in front of its channel. */
    const fading = new Map<Voice, GainNode>();
    for (const n of notes) {
      let channel: AudioNode | undefined = this.channels.get(n.voice);
      if (!channel) throw new Error(`music: no channel for "${n.voice}" (not among the voices the engine was made with)`);
      if (fade && n.fades) {
        let fader = fading.get(n.voice);
        if (!fader) {
          fader = this.ctx.createGain();
          fader.gain.setValueAtTime(1, fade.from);
          fader.gain.linearRampToValueAtTime(0, fade.to);
          fader.connect(channel);
          fading.set(n.voice, fader);
        }
        channel = fader;
      }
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

  private fader(id: string): { node: GainNode; level: number } {
    let f = this.faders.get(id);
    if (!f) {
      const node = this.ctx.createGain();
      // Silent until it is told to come in.
      node.gain.value = 0;
      node.connect(this.dry);
      f = { node, level: 0 };
      this.faders.set(id, f);
    }
    return f;
  }

  /** A recording comes in, goes out, or moves to another level: from `at` it eases to `level`, all but there after `seconds` (at once if 0). */
  recordingLevel(id: string, level: number, at: number, seconds: number): void {
    const f = this.fader(id);
    if (seconds > 0) f.node.gain.setTargetAtTime(level, at, seconds * FADE_SHARE);
    else f.node.gain.setValueAtTime(level, at);
    f.level = level;
  }

  /** A recording dies away with a falling level: from the level it is at, at `from`, to nothing at `to`. */
  recordingFall(id: string, from: number, to: number): void {
    const f = this.fader(id);
    f.node.gain.setValueAtTime(f.level, from);
    f.node.gain.linearRampToValueAtTime(0, to);
    f.level = 0;
  }

  /**
   * Plays a stretch of a recording through its fader: a bar of it, from the downbeat. It gives way to the
   * next stretch over `SEAM` after its `seconds`, as the next comes in: what it plays through the seam is
   * what the next begins with (its last bar's seam is the loop's start), so the two add up to the
   * recording itself and a bar line in the middle of a sound, or a hit on the downbeat, is as recorded.
   * A stretch past the recording's end plays nothing.
   */
  playRecording(id: string, buffer: AudioBuffer, { start, seconds, offset, rate, loop, fresh }: Stretch): void {
    if (offset >= buffer.duration || !(rate > 0)) return;
    const source = this.ctx.createBufferSource();
    source.buffer = buffer;
    source.playbackRate.value = rate;
    // Only when the file holds all the bars it is said to: a shorter one runs out into silence instead.
    if (loop && loop.to > loop.from && loop.to <= buffer.duration + 1e-3) {
      source.loop = true;
      source.loopStart = loop.from;
      source.loopEnd = Math.min(loop.to, buffer.duration);
    }
    const seam = this.ctx.createGain();
    // With no stretch before it to give way, its first sound (a hit on the downbeat) is left whole.
    seam.gain.setValueAtTime(fresh ? 1 : 0, start);
    if (!fresh) seam.gain.linearRampToValueAtTime(1, start + SEAM);
    seam.gain.setValueAtTime(1, start + seconds);
    seam.gain.linearRampToValueAtTime(0, start + seconds + SEAM);
    source.connect(seam).connect(this.fader(id).node);
    // Its length is in seconds of the recording, whatever speed it plays at.
    source.start(start, offset, (seconds + SEAM) * rate);
    this.stretches.add(source);
    source.onended = () => this.stretches.delete(source);
  }

  /** Every stretch of a recording still to end, stopped at `at`. */
  private stopRecordings(at: number): void {
    for (const source of this.stretches) source.stop(at);
    this.stretches.clear();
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
    // A recording's bar may run past the silence's end: it stops once the cut has taken hold.
    this.stopRecordings(now + 0.2);
  }

  /**
   * Dips the music under a sound effect; a deeper or longer duck takes over a shallower one. `at`: from a moment a
   * little ahead on this context's clock (now unless given, or if past): where the sound that asks for it is played on
   * another context, whose "now" is heard that much later (a game's music on a context of its own).
   */
  duck({ depth, hold }: Duck, at?: number): void {
    if (this.duckLocked) return;
    const ahead = at !== undefined && at > this.ctx.currentTime;
    const now = ahead ? at : this.ctx.currentTime;
    const active = now < this.duckUntil;
    const d = active ? Math.max(depth, this.duckDepth) : depth;
    const until = Math.max(active ? this.duckUntil : 0, now + hold);
    if (active && d === this.duckDepth && until === this.duckUntil) return;
    const g = this.ducker.gain;
    g.cancelScheduledValues(now);
    // Ahead, the gain is left on whatever curve it is on until then (a target takes up from wherever it has got to):
    // its value now is not its value then.
    if (!ahead) g.setValueAtTime(g.value, now);
    g.setTargetAtTime(1 - d, now, this.band.duck?.attack ?? 0.015);
    g.setTargetAtTime(1, until, this.band.duck?.release ?? 0.4);
    this.duckDepth = d;
    this.duckUntil = until;
  }

  destroy(): void {
    this.ducker.disconnect();
    for (const lfo of this.running) lfo.stop();
    this.stopRecordings(this.ctx.currentTime);
  }
}
