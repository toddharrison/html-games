// What made a sound this tick (SPEC 19.6): the sim says what sounded and where; what is heard of it, at the ear of
// the body holding the scientist's mind, is worked out from these. `GameState.noises` holds one tick's sounds:
// `step` empties it at the start of every tick, so after a step it holds that tick's and nothing older.

import type { GameState } from './state.ts';

/** A device fired, a bang flaw's report, a subject breaking out, a blow landing. */
export type NoiseKind = 'fire' | 'bang' | 'breakout' | 'blow';

export interface Noise {
  kind: NoiseKind;
  /** Where the sound starts, mm. */
  x: number;
  y: number;
  /** The device that made it, and the dose it was used at. */
  device?: number;
  dose?: number;
  /** The body that made it. */
  body?: number;
}

/** A sound made this tick. */
export function noise(s: GameState, n: Noise): void {
  s.noises.push(n);
}
