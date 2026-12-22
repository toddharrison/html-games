import type { LightLook, LightRate, LightRateCheck } from '../../config';

/**
 * How often a battle's light is worked and shown (FEATURES §12 "The light a frame late, or every
 * other frame"), frame by frame, pure. `BattleLight.update` (render/light/pilot.ts) asks once a
 * frame at the page's rate (`lightRate()`, render/lightSwitch.ts; `?lightrate=` and the dev
 * console's lever):
 *
 * - `every`: the light worked and its picture handed to Phaser in the same frame, as it always was.
 * - `late`: the light worked every frame, but the picture handed over is the one the frame before
 *   worked (still in the light's canvas, the card long done with it), handed over before this
 *   frame's is worked and laid at the corner it was worked for. In Firefox the hand-over reads the
 *   canvas back, and in the frame it was worked waits for the card to draw it.
 * - `half`: worked and handed over on every other frame, the same frame; on the frames between
 *   nothing of the picture is made, and its seconds go to the next frame that is.
 *
 * Never a frame without a picture: one with nothing earlier to show (the first, the light back
 * from off, a new look, so a canvas of a new size, or the rate just changed) is worked and shown
 * at once, at any rate.
 *
 * With no rate asked for, the page chooses between every and late by itself, once a visit
 * (`chooseRate`, kept in render/lightSwitch.ts): the hand-over timed at every over a battle's
 * frames after its first `SKIP`, `SAMPLES` of them, the middle against `LIGHT.slowHandOver`.
 */

/** A battle's first frames at every not timed for the choice: the texture made, the shader's first use, the start's noise. */
export const SKIP = 10;
/** Hand-overs timed for the choice; the middle of them counts. */
export const SAMPLES = 30;

/** The rate the page chose by itself: late where the hand-over's middle (`ms`) was over the limit, or where `pretend` said slow. */
export interface RateChoice {
  rate: 'every' | 'late';
  ms: number;
  pretend?: LightRateCheck;
}

/**
 * The choice from the hand-over's times, ms. The middle of them, so a frame the browser held up
 * (a collection, a texture made) does not count, and a clock that gives whole milliseconds (an
 * ordinary Firefox) still reads true: 0.01 ms reads 0 on nearly every frame, 2.8 reads 2 or 3 on
 * every one. Over `limit`, late; at or under it, every. `pretend` (`?lightratecheck=`) decides in
 * place of the reading, which is kept.
 */
export function chooseRate(times: readonly number[], limit: number, pretend: LightRateCheck | null = null): RateChoice {
  const sorted = [...times].sort((a, b) => a - b);
  const ms = sorted[sorted.length >> 1] ?? 0;
  const slow = pretend ? pretend === 'slow' : ms > limit;
  return { rate: slow ? 'late' : 'every', ms, ...(pretend ? { pretend } : {}) };
}

/** Where the page's rate comes from: asked for (in the address, or by the dev console's lever), chosen by itself, or not yet chosen (`timed` hand-overs so far). */
export type RateSource = { by: 'address'; rate: LightRate } | { by: 'lever'; rate: LightRate } | ({ by: 'chosen' } & RateChoice) | { by: 'timing'; rate: 'every'; timed: number };

/** The rate in a line, with where it comes from (the performance report's, beside the light start's; the dev console's). */
export function rateLine(s: RateSource, limit: number): string {
  if (s.by === 'address') return `The light's hand-over: ${s.rate}, asked for in the address (?lightrate=${s.rate}); not timed.`;
  if (s.by === 'lever') return `The light's hand-over: ${s.rate}, asked for in the dev console.`;
  if (s.by === 'timing') return `The light's hand-over, with no rate in the address: every, not chosen yet (the hand-over timed over ${s.timed} of the ${SAMPLES} frames it takes, in a battle under the light).`;
  const what = s.rate === 'late' ? 'late (the picture handed over a frame after it is worked)' : 'every (the picture handed over in the frame it is worked)';
  const read = `handing the light's picture to the game's took ${s.ms.toFixed(2)} ms, ${s.ms > limit ? 'over' : 'at or under'} the limit of ${limit} ms (the middle of ${SAMPLES} frames)`;
  return `The light's hand-over, with no rate in the address: ${what}, chosen by itself; ${read}${s.pretend ? `; pretended ${s.pretend} by ?lightratecheck=${s.pretend}, whatever it read` : ''}.`;
}

/** A frame's corner of the world: where its picture is laid. */
export interface Corner {
  x: number;
  y: number;
}

/** What one frame of the light does. */
export interface RateStep {
  /** The picture the frame before worked, handed over first and laid at its corner (`late`); null: none. */
  before: Corner | null;
  /** This frame's picture made: its heights built and its light worked. */
  work: boolean;
  /** And handed over in this same frame, at this frame's corner. */
  show: boolean;
  /** The seconds its light is worked for: this frame's, with those of the frames before it that were not worked (0 where it is not worked). */
  dt: number;
}

/** A battle's light's rate, frame by frame: what the light's canvas holds, and the seconds owed to it. */
export class LightClock {
  /** The picture last worked, still in the light's canvas: its corner, and the look and rate it was worked at. Null: none (no frame yet, or the light off since). */
  private held: { at: Corner; look: LightLook; rate: LightRate } | null = null;
  /** Seconds of the frames not worked since the last that was. */
  private owed = 0;
  /** Whether the frame before was not worked (`half`). */
  private rested = false;

  /** A frame at `rate`, in `look`, its corner at `at`, `dt` seconds on. */
  step(rate: LightRate, look: LightLook, at: Corner, dt: number): RateStep {
    const held = this.held;
    const fresh = !held || held.look !== look || held.rate !== rate;
    if (rate === 'half' && !fresh && !this.rested) {
      this.rested = true;
      this.owed += dt;
      return { before: null, work: false, show: false, dt: 0 };
    }
    // Nothing owed (every and late always), the frame's own seconds as they are.
    const all = this.owed + dt;
    this.owed = 0;
    this.rested = false;
    this.held = { at, look, rate };
    return rate === 'late' && !fresh ? { before: held!.at, work: true, show: false, dt: all } : { before: null, work: true, show: true, dt: all };
  }

  /** The light off: nothing held, nothing owed, so the next frame is worked and shown at once. */
  forget(): void {
    this.held = null;
    this.owed = 0;
    this.rested = false;
  }
}
