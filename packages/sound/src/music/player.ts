// Plays a piece: just before each downbeat it asks for the game's state, lets the director plan the
// bar, and schedules its notes on the audio clock, so timing never depends on the frame rate.
//
// It is driven by `tick`, and it doesn't matter by what: a timer in a live game (`run`), each step of
// an offline render. One bar clock for both, so a render plays what the game would.
//
// Pausing only fades the music: the bar clock keeps running underneath, so it comes back mid-phrase
// with no notes doubled up. A suspended context (before the first click, or a hidden tab) stops the
// audio clock, and the music simply waits with it.

import { barEvents, Director, type BarPlan, type MusicInput } from './director.ts';
import { MusicEngine, type Band, type Duck } from './engine.ts';
import { barSeconds, voicesOf, type Piece } from './score.ts';

export class MusicPlayer<Voice extends string> {
  readonly engine: MusicEngine<Voice>;
  /** The last bar planned and what it was planned from (for a debug overlay). */
  last: { input: MusicInput; plan: BarPlan } | null = null;
  private readonly piece: Piece<Voice>;
  private readonly input: () => MusicInput | null;
  private readonly director: Director;
  private readonly bar: number;
  private readonly ahead: number;
  /** Bar `n`'s downbeat is at `origin + n * bar`. */
  private origin: number;
  private planned = 0;
  private going = true;
  private timer: ReturnType<typeof setInterval> | null = null;

  /**
   * `input`: the game's state, asked once a bar; null says the piece is over (a scripted render's last bar).
   * `at`: the first downbeat (a moment from now unless given). `ahead`: how long before its downbeat a
   * bar is planned (s): enough to survive a slow tick.
   */
  constructor(ctx: BaseAudioContext, out: AudioNode, band: Band<Voice>, piece: Piece<Voice>, input: () => MusicInput | null, o: { at?: number; ahead?: number } = {}) {
    this.engine = new MusicEngine(ctx, out, band, voicesOf(piece));
    this.piece = piece;
    this.input = input;
    this.director = new Director(piece);
    this.bar = barSeconds(piece);
    this.ahead = o.ahead ?? 0.3;
    this.origin = o.at ?? ctx.currentTime + 0.1;
  }

  /** Whether bars are still being planned. */
  get playing(): boolean {
    return this.going;
  }

  /** Plans every bar whose downbeat is within the look-ahead of `now`. Call it often. */
  tick(now = this.engine.ctx.currentTime): void {
    if (!this.going) return;
    // Fell behind (a throttled timer): start again on a fresh downbeat rather than cram bars in.
    if (this.origin + this.planned * this.bar < now) this.origin = now + 0.05 - this.planned * this.bar;
    for (let start = this.origin + this.planned * this.bar; start < now + this.ahead; start = this.origin + this.planned * this.bar) {
      const input = this.input();
      if (!input) return this.halt();
      const plan = this.director.next(input);
      this.last = { input, plan };
      this.engine.playBar(barEvents(this.piece, plan), start, this.bar / this.piece.beatsPerBar);
      this.planned++;
    }
  }

  /** For a live game: ticks from a timer, starting now. (A render ticks it from its own steps.) */
  run(everyMs = 50): this {
    this.timer ??= setInterval(() => this.tick(), everyMs);
    this.tick();
    return this;
  }

  duck(d: Duck): void {
    this.engine.duck(d);
  }

  setPaused(paused: boolean): void {
    if (this.going) this.engine.fade(paused ? 0 : 1, paused ? 0.1 : 0.6);
  }

  /** The music stops dead, and after `delay` seconds of silence a stinger lands (if the piece has it), with nothing ducking it. */
  finale(stinger: string, delay: number): void {
    if (!this.going) return;
    this.halt();
    const at = this.engine.ctx.currentTime + delay;
    this.engine.silenceUntil(at);
    if (this.piece.stingers[stinger]) {
      const notes = barEvents(this.piece, { bar: 0, level: 0, layers: [], stingers: [{ id: stinger, bar: 0 }] });
      this.engine.playBar(notes, at, this.bar / this.piece.beatsPerBar);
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
