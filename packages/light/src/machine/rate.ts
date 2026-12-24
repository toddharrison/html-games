// How often a page's light is drawn and its picture handed over (docs/FEATURES.md 8), frame by frame, pure:
//
// - `every`: the light drawn and its picture handed to the game's own drawing in the same frame.
// - `late`: the light drawn every frame, but the picture handed over is the one the frame before drew (still in the
//   light's canvas, the card long done with it), handed over before this frame's is drawn and laid at the corner it
//   was drawn for. In Firefox the hand-over reads the canvas back, and in the frame it was drawn waits for the card.
// - `half`: drawn and handed over on every other frame, the same frame; on the frames between nothing of the picture
//   is made, and its seconds go to the next frame that is.
//
// Never a frame without a picture: one with nothing earlier to show (the first, the light back from off, a new look,
// or the rate just changed) is drawn and shown at once, at any rate. With no rate asked for, a game may choose between
// every and late by timing the hand-over at every (`chooseRate`).

/** How often the light is drawn and shown. */
export type Rate = 'every' | 'late' | 'half';

/** The rate chosen from the hand-over's times: late where their middle (`ms`) was over the limit, or where `pretend` said slow. */
export interface RateChoice {
  rate: 'every' | 'late';
  ms: number;
  pretend?: 'slow' | 'fast';
}

/**
 * The choice from the hand-over's times, ms. The middle of them, so a frame the browser held up (a collection, a
 * texture made) does not count, and a clock that gives whole milliseconds (an ordinary Firefox) still reads true:
 * 0.01 ms reads 0 on nearly every frame, 2.8 reads 2 or 3 on every one. Over `limit`, late; at or under it, every.
 * `pretend` decides in place of the reading, which is kept.
 */
export function chooseRate(times: readonly number[], limit: number, pretend: 'slow' | 'fast' | null = null): RateChoice {
  const sorted = [...times].sort((a, b) => a - b);
  const ms = sorted[sorted.length >> 1] ?? 0;
  const slow = pretend ? pretend === 'slow' : ms > limit;
  return { rate: slow ? 'late' : 'every', ms, ...(pretend ? { pretend } : {}) };
}

/** A frame's corner of the world: where its picture is laid. */
export interface Corner {
  x: number;
  y: number;
}

/** What one frame of the light does. */
export interface RateStep {
  /** The picture the frame before drew, handed over first and laid at its corner (`late`); null: none. */
  before: Corner | null;
  /** This frame's picture made: the light drawn. */
  work: boolean;
  /** And handed over in this same frame, at this frame's corner. */
  show: boolean;
  /** The seconds its light is drawn for: this frame's, with those of the frames before it that were not drawn (0 where it is not drawn). */
  dt: number;
}

/** The light's rate, frame by frame: `step` once a frame, `forget` when the light goes off. */
export interface RateClock {
  /** A frame at `rate`, in `look` (any value that changes when the light's canvas does), its corner at `at`, `dt` seconds on. */
  step(rate: Rate, look: string, at: Corner, dt: number): RateStep;
  /** The light off: nothing held, nothing owed, so the next frame is drawn and shown at once. */
  forget(): void;
}

/** A light's rate clock: what the light's canvas holds, and the seconds owed to it. */
export function createRateClock(): RateClock {
  /** The picture last drawn, still in the light's canvas: its corner, and the look and rate it was drawn at. Null: none (no frame yet, or the light off since). */
  let held: { at: Corner; look: string; rate: Rate } | null = null;
  /** Seconds of the frames not drawn since the last that was. */
  let owed = 0;
  /** Whether the frame before was not drawn (`half`). */
  let rested = false;
  return {
    step(rate, look, at, dt) {
      const was = held;
      const fresh = !was || was.look !== look || was.rate !== rate;
      if (rate === 'half' && !fresh && !rested) {
        rested = true;
        owed += dt;
        return { before: null, work: false, show: false, dt: 0 };
      }
      // Nothing owed (every and late always), the frame's own seconds as they are.
      const all = owed + dt;
      owed = 0;
      rested = false;
      held = { at, look, rate };
      return rate === 'late' && !fresh ? { before: was!.at, work: true, show: false, dt: all } : { before: null, work: true, show: true, dt: all };
    },
    forget() {
      held = null;
      owed = 0;
      rested = false;
    },
  };
}
