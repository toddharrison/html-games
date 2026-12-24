import type { RateChoice } from '@html-games/light/machine';
import type { LightRate } from '../../config';

/**
 * How often a battle's light is worked and shown (FEATURES §12 "The light a frame late, or every
 * other frame"): the game's counts and words over the light package's rate
 * (`@html-games/light/machine`, its FEATURES 8: `createRateClock`, which `BattleLight.update` in
 * render/light/pilot.ts steps once a frame at the page's rate, and `chooseRate`). `every`, the light
 * worked and its picture handed to Phaser in the same frame, as it always was; `late`, the picture
 * handed over is the one the frame before worked (in Firefox the hand-over in the frame it was
 * worked waits for the card); `half`, every other frame. Never a frame without a picture.
 *
 * With no rate asked for, the page chooses between every and late by itself, once a visit
 * (`chooseRate`, kept in render/light/lightSwitch.ts): the hand-over timed at every over a battle's
 * frames after its first `SKIP`, `SAMPLES` of them, the middle against `LIGHT.slowHandOver`.
 */

/** A battle's first frames at every not timed for the choice: the texture made, the shader's first use, the start's noise. */
export const SKIP = 10;
/** Hand-overs timed for the choice; the middle of them counts. */
export const SAMPLES = 30;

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
