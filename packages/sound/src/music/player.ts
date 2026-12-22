// Plays a piece: just before each downbeat it asks for the game's state, lets the director plan the
// bar, and schedules its notes on the audio clock, so timing never depends on the frame rate.
//
// It is driven by `tick`, and it doesn't matter by what: a timer in a live game (`run`), each step of
// an offline render. One bar clock for both, so a render plays what the game would.
//
// The tempo can follow the game (`pace`: a machine's speed, a walk). It is asked exactly once a bar and
// changes only on a bar line. How fast it may change is the game's to say, in what it answers: a step of
// more than a few parts in a hundred from one bar to the next is heard as a lurch.
//
// A piece's recordings (`Recording`) are played a bar at a time on the same clock: each bar's stretch of
// the recording starts on its downbeat, so it can never drift from the notes. One the plan doesn't have
// fades out and then rests: nothing of it is played until it is wanted again.
//
// Pausing only fades the music: the bar clock keeps running underneath, so it comes back mid-phrase
// with no notes doubled up. A suspended context (before the first click, or a hidden tab) stops the
// audio clock, and the music simply waits with it.

import { barEvents, barRecordings, Director, FADE_FROM, type BarPlan, type MusicInput } from './director.ts';
import { MusicEngine, type Band, type Duck } from './engine.ts';
import { barSeconds, RECORDING_FADE, voicesOf, type Piece } from './score.ts';

/** What a player is made with, beyond its piece and its band. */
export interface PlayerOptions {
  /** The first downbeat (a moment from now unless given). */
  at?: number;
  /** How long before its downbeat a bar is planned (s): enough to survive a slow tick. */
  ahead?: number;
  /** The bar's tempo against the written one (1.06: six parts in a hundred faster), asked once for each bar as it is planned. */
  pace?: () => number;
  /** Told of each bar as it is planned (a display that follows the music). */
  onBar?: (bar: PlannedBar) => void;
  /** Which of a bar's parts are played, by a note's `track` or a recording's name: all of them unless given (a desk's mute and solo). */
  only?: (part: { readonly track: string }) => boolean;
  /** A recording's sound by its file's name, asked every bar it is to play; one not there (yet) is left out. */
  recordings?: (file: string) => AudioBuffer | undefined;
}

/** A bar as it was planned: what from, what plays, and when (context time). */
export interface PlannedBar {
  input: MusicInput;
  plan: BarPlan;
  /** Its tempo against the written one. */
  pace: number;
  /** Its downbeat, and how long it lasts (s). */
  start: number;
  seconds: number;
}

export class MusicPlayer<Voice extends string> {
  /** The last bar planned, what it was planned from, and the tempo it plays at against the written one (for a debug overlay). */
  last: { input: MusicInput; plan: BarPlan; pace: number } | null = null;
  private current: MusicEngine<Voice>;
  private readonly out: AudioNode;
  private readonly band: Band<Voice>;
  private readonly piece: Piece<Voice>;
  private readonly input: () => MusicInput | null;
  private readonly director: Director;
  private readonly ahead: number;
  private readonly pace: (() => number) | null;
  private readonly onBar: ((bar: PlannedBar) => void) | null;
  private readonly only: ((part: { readonly track: string }) => boolean) | null;
  private readonly recordings: ((file: string) => AudioBuffer | undefined) | null;
  /** Each recording as the engine last had it: the level it was sent to, when it will have faded to nothing, and when the last stretch of it played ends. */
  private readonly heard = new Map<string, { level: number; until: number; end: number }>();
  private paused = false;
  /** The next downbeat is at `origin + count * length`: the bars since the tempo last changed, counted and not added up, so nothing drifts. */
  private origin: number;
  private count = 0;
  private length: number;
  private going = true;
  private timer: ReturnType<typeof setInterval> | null = null;

  /**
   * `input`: the game's state, asked once a bar; null says the piece is over (a scripted render's last bar).
   *
   * The piece is read afresh for every bar, its tempo included, so one changed while it plays (a desk)
   * is heard from the next bar line.
   */
  constructor(ctx: BaseAudioContext, out: AudioNode, band: Band<Voice>, piece: Piece<Voice>, input: () => MusicInput | null, o: PlayerOptions = {}) {
    this.current = new MusicEngine(ctx, out, band, voicesOf(piece));
    this.out = out;
    this.band = band;
    this.piece = piece;
    this.input = input;
    this.director = new Director(piece);
    this.ahead = o.ahead ?? 0.3;
    this.pace = o.pace ?? null;
    this.onBar = o.onBar ?? null;
    this.only = o.only ?? null;
    this.recordings = o.recordings ?? null;
    this.length = barSeconds(piece);
    this.origin = o.at ?? ctx.currentTime + 0.1;
  }

  /** The bus the bars are played into now. */
  get engine(): MusicEngine<Voice> {
    return this.current;
  }

  /** Whether bars are still being planned. */
  get playing(): boolean {
    return this.going;
  }

  /** Plans every bar whose downbeat is within the look-ahead of `now`. Call it often. */
  tick(now = this.engine.ctx.currentTime): void {
    if (!this.going) return;
    // Fell behind (a throttled timer): start again on a fresh downbeat rather than cram bars in.
    if (this.origin + this.count * this.length < now) this.origin = now + 0.05 - this.count * this.length;
    for (let start = this.origin + this.count * this.length; start < now + this.ahead; start = this.origin + this.count * this.length) {
      const input = this.input();
      if (!input) return this.halt();
      const plan = this.director.next(input);
      const pace = this.pace?.() ?? 1;
      const written = barSeconds(this.piece);
      // A new tempo counts its bars from this downbeat.
      if (written / pace !== this.length) {
        this.origin = start;
        this.count = 0;
        this.length = written / pace;
      }
      this.last = { input, plan, pace };
      const notes = barEvents(this.piece, plan);
      // A falling level's layers die away over the end of their last bar.
      const fade = plan.leaving.length ? { from: start + FADE_FROM * this.length, to: start + this.length } : undefined;
      this.engine.playBar(this.only ? notes.filter(this.only) : notes, start, this.length / this.piece.beatsPerBar, fade);
      this.playRecordings(plan, start, fade);
      this.onBar?.({ input, plan, pace, start, seconds: this.length });
      this.count++;
    }
  }

  /** A bar of each recording the plan has, and the fades of those coming in and going out. */
  private playRecordings(plan: BarPlan, start: number, fade: { from: number; to: number } | undefined): void {
    const { piece } = this;
    if (!piece.recordings) return;
    const playing = barRecordings(piece, plan);
    for (const [id, r] of Object.entries(piece.recordings)) {
      const on = playing.includes(id) && (this.only?.({ track: id }) ?? true);
      const was = this.heard.get(id) ?? { level: 0, until: -Infinity, end: -Infinity };
      const now = { ...was };
      this.heard.set(id, now);
      const level = on ? r.gain : 0;
      if (level !== was.level) {
        // In or out with its fade; a gain moved while it plays (a desk) is eased to.
        const seconds = !on ? (r.fadeOut ?? RECORDING_FADE) : was.level === 0 ? (r.fadeIn ?? RECORDING_FADE) : 0.1;
        this.engine.recordingLevel(id, level, start, seconds);
        now.level = level;
        now.until = on ? Infinity : start + 2 * seconds;
      }
      if (on && fade && plan.leaving.includes(id)) {
        this.engine.recordingFall(id, fade.from, fade.to);
        now.level = 0;
        now.until = fade.to;
      }
      // Faded to nothing: it rests.
      if (!on && start >= was.until) continue;
      const buffer = this.recordings?.(r.file);
      if (!buffer) continue;
      now.end = start + this.length;
      // The seconds of the recording that are one bar, and this bar's place in it.
      const own = (piece.beatsPerBar * 60) / (r.tempo ?? piece.tempo);
      const bars = Math.max(1, Math.round(r.bars));
      const lead = r.lead ?? 0;
      this.engine.playRecording(id, buffer, {
        start,
        seconds: this.length,
        offset: lead + (plan.bar % bars) * own,
        rate: r.keeps === 'pitch' ? 1 : own / this.length,
        loop: { from: lead, to: lead + bars * own },
        // Coming in, not carrying on from the bar before.
        fresh: Math.abs(was.end - start) > 1e-6,
      });
    }
  }

  /** For a live game: ticks from a timer, starting now. (A render ticks it from its own steps.) */
  run(everyMs = 50): this {
    this.timer ??= setInterval(() => this.tick(), everyMs);
    this.tick();
    return this;
  }

  /** Starts a stinger on the next bar planned (`Director.cue`). */
  cue(stinger: string): void {
    this.director.cue(stinger);
  }

  /** `at`: the engine's `duck`'s. */
  duck(d: Duck, at?: number): void {
    this.engine.duck(d, at);
  }

  setPaused(paused: boolean): void {
    this.paused = paused;
    if (this.going) this.engine.fade(paused ? 0 : 1, paused ? 0.1 : 0.6);
  }

  /**
   * For a live desk: a new engine, made from the band and the piece as they stand now, takes the bars
   * from the next one planned, and the old one plays out what it was given for `ringOut` seconds before it
   * is taken apart. For what an engine builds once: an insert, the hall's impulse, a channel for a voice
   * the piece didn't use before.
   */
  rebuild(ringOut = 8): void {
    const old = this.current;
    this.current = new MusicEngine(old.ctx, this.out, this.band, voicesOf(this.piece));
    if (this.paused) this.current.fade(0, 0);
    // The recordings that were in are in at once: the old engine's last stretch of each is still sounding.
    for (const [id, { level }] of this.heard) if (level > 0) this.current.recordingLevel(id, level, old.ctx.currentTime, 0);
    setTimeout(() => old.destroy(), ringOut * 1000);
  }

  /** The music stops dead, and after `delay` seconds of silence a stinger lands (if the piece has it), with nothing ducking it. */
  finale(stinger: string, delay: number): void {
    if (!this.going) return;
    this.halt();
    const at = this.engine.ctx.currentTime + delay;
    this.engine.silenceUntil(at);
    if (this.piece.stingers[stinger]) {
      const notes = barEvents(this.piece, { bar: 0, level: 0, layers: [], stingers: [{ id: stinger, bar: 0 }], leaving: [] });
      this.engine.playBar(notes, at, barSeconds(this.piece) / this.piece.beatsPerBar);
    }
  }

  /** No more bars, and what is sounding fades out. */
  fadeOut(seconds: number): void {
    if (!this.going) return;
    this.halt();
    this.engine.fade(0, seconds);
  }

  /** For a live game, when its scene ends: a quick fade, then the engine is taken apart. */
  destroy(): void {
    this.halt();
    this.engine.fade(0, 0.3);
    setTimeout(() => this.engine.destroy(), 400);
  }

  private halt(): void {
    this.going = false;
    if (this.timer) clearInterval(this.timer);
    this.timer = null;
  }
}
