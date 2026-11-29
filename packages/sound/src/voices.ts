// How many sounds may play at once, and which.
//
// Every one-shot is a handful of nodes for as long as it sounds, so there is a cap. Two things the games
// learned about it:
// - A voice's place is for its own sound. What it sent to a reverb or an echo rings on without it; held
//   for the echo's second and a half, two rapid-fire guns alone filled the cap and a tenth of a fight's
//   sounds were silently dropped.
// - When the cap is reached, which sound loses should not be an accident of timing. The quietest playing
//   is cut short for a louder one; a sound quieter than everything playing is refused; and a sound the
//   player must hear (an alarm) is never refused and never cut.
//
// Time here is whatever clock the caller sweeps with: the audio clock, so that a render that runs faster
// than real time, or a page whose timers are throttled, lets voices go when their sound is over and not
// when a wall-clock timer gets round to it.

export interface PoolVoice {
  /** When its own sound is over (on the caller's clock). */
  end: number;
  /** How much it matters: how loud it lands. `Infinity`: it must be heard. */
  weight: number;
  /** Disconnects it. Called once, when its time is up. */
  release(): void;
  /** Fades it out quickly: a louder sound needs its place. `release` follows a moment later. */
  cut(): void;
}

/** Seconds a voice cut short is given to fade before it is let go. */
const FADE = 0.05;

export class Voices {
  /** Sounds refused because everything playing was at least as loud. */
  refused = 0;
  /** Sounds cut short for a louder one. */
  cut = 0;
  /** The most that have played at once. */
  most = 0;
  private readonly max: number;
  private live: PoolVoice[] = [];
  private fading: { at: number; voice: PoolVoice }[] = [];

  constructor(max: number) {
    this.max = max;
  }

  /** Voices holding a place. */
  get count(): number {
    return this.live.length;
  }

  /** Lets go of every voice whose time is up. Call it as time passes (each frame). */
  sweep(now: number): void {
    if (this.live.some((v) => v.end <= now)) {
      for (const v of this.live) if (v.end <= now) v.release();
      this.live = this.live.filter((v) => v.end > now);
    }
    if (this.fading.some((f) => f.at <= now)) {
      for (const f of this.fading) if (f.at <= now) f.voice.release();
      this.fading = this.fading.filter((f) => f.at > now);
    }
  }

  /**
   * Whether a sound of this weight may play now. Under the cap: yes. At it: the quietest voice playing
   * is cut short if this one is louder, and otherwise this one is refused. One that must be heard
   * (`Infinity`) always may. If yes, build it and `add` it.
   */
  room(now: number, weight: number): boolean {
    this.sweep(now);
    if (this.live.length < this.max) return true;
    let quietest: PoolVoice | null = null;
    for (const v of this.live) if (v.weight !== Infinity && (!quietest || v.weight < quietest.weight)) quietest = v;
    if (quietest && quietest.weight < weight) {
      quietest.cut();
      this.cut++;
      this.live = this.live.filter((v) => v !== quietest);
      this.fading.push({ at: now + FADE, voice: quietest });
      return true;
    }
    if (weight === Infinity) return true;
    this.refused++;
    return false;
  }

  add(voice: PoolVoice): void {
    this.live.push(voice);
    this.most = Math.max(this.most, this.live.length);
  }
}
