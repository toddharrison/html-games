/**
 * The music's tempo follows the Behemoth's speed (SPEC §11.4 "Music"): written at cruise, a little
 * quicker flat out, a little slower at a crawl, so the pulse is the machine's own and worn treads
 * are heard as the music dragging. Pure, render-side: it reads the speed, never changes it.
 *
 * - The speed is the hull's forward speed against the chassis's *rated* speeds (full treads), so
 *   both the throttle and tread wear move it.
 * - It is smoothed over a few seconds, read once a bar, and the tempo moves toward it by a small
 *   step a bar: the speed is under the player's thumb, and music that followed it directly would
 *   lurch with every touch of the brake.
 * - The last stand (Immobilized: no speed at all) has a tempo of its own, well above the written one,
 *   and climbs to it faster: an accelerando into the piece's charge (`lastStand` in scores.ts).
 */
export const PACE = {
  /** The tempo against the written one at the chassis's rated minimum speed and below (cruise is 1). */
  slow: 0.92,
  /** And at its rated top speed and above. */
  fast: 1.06,
  /** Seconds the speed is smoothed over (a time constant). */
  smooth: 3,
  /** The most the tempo changes from one bar to the next, as a share of itself. */
  step: 0.025,
  /** The last stand's tempo against the written one, and the most it climbs toward it a bar. */
  lastStand: 1.12,
  lastStandStep: 0.05,
};

/** A chassis's rated speeds (`ChassisDef.speed`). */
export interface RatedSpeeds {
  min: number;
  cruise: number;
  top: number;
}

/** The tempo a steady speed asks for: `slow` at the rated minimum, 1 at cruise, `fast` at the top, straight lines between. */
export function paceFor(speed: number, rated: RatedSpeeds): number {
  const share = (v: number, lo: number, hi: number) => (hi > lo ? Math.min(1, Math.max(0, (v - lo) / (hi - lo))) : 0);
  if (speed >= rated.cruise) return 1 + (PACE.fast - 1) * share(speed, rated.cruise, rated.top);
  return PACE.slow + (1 - PACE.slow) * share(speed, rated.min, rated.cruise);
}

export class PaceGauge {
  private speed: number | null = null;
  private time: number | null = null;
  private pace: number | null = null;

  /** Takes in the hull's forward speed at a time (every frame). */
  observe(speed: number, time: number): void {
    if (this.speed === null || this.time === null || time <= this.time) this.speed ??= speed;
    else this.speed += (speed - this.speed) * (1 - Math.exp(-(time - this.time) / PACE.smooth));
    this.time = time;
  }

  /**
   * The tempo for the next bar, against the written one. Call it once a bar: each call moves the
   * tempo a step toward what the speed asks for (in the last stand, a bigger step toward the last
   * stand's own). The first bar takes it outright.
   */
  read(rated: RatedSpeeds, lastStand: boolean): number {
    const want = lastStand ? PACE.lastStand : paceFor(this.speed ?? rated.cruise, rated);
    const step = 1 + (lastStand ? PACE.lastStandStep : PACE.step);
    this.pace = this.pace === null ? want : this.pace * Math.min(step, Math.max(1 / step, want / this.pace));
    return this.pace;
  }
}
