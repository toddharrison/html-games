// Scheduling on the audio clock. A game's frames come when they come (60 a second, 144, 20 on a bad
// day, none while the tab is hidden), and a sound started "now" from a frame lands late by however long
// that frame took. So sounds are scheduled a little ahead, at times on the audio clock, and what a frame
// does is top the schedule up.

import type { Random } from './random.ts';

/**
 * Things that happen at intervals: drips, crackles, a cricket's chirps, an animal's calls. Call `run`
 * as often as you like (every frame) with the time now, how long until the next one (asked afresh each
 * time: no two gaps need be alike), and what to do: it schedules whichever fall within the look-ahead,
 * each at its own time. After a long gap (a hidden tab) it starts afresh, and doesn't cram in what was missed.
 */
export class Every {
  private next = -1;
  private readonly random: Random;
  /** How far ahead of now things are scheduled (s). More than a slow frame, less than anyone would notice a change taking. */
  private readonly ahead: number;

  constructor(random: Random, ahead = 0.12) {
    this.random = random;
    this.ahead = ahead;
  }

  run(now: number, gap: () => number, fn: (at: number) => void): void {
    // New, stopped, or left behind: the first one comes somewhere in the first gap.
    if (this.next < now - 0.5) this.next = now + gap() * this.random();
    let n = 0;
    while (this.next < now + this.ahead && n++ < 40) {
      fn(this.next);
      this.next += Math.max(0.004, gap());
    }
  }

  /** The next one comes at `at`. */
  from(at: number): void {
    this.next = at;
  }

  stop(): void {
    this.next = -1;
  }
}
