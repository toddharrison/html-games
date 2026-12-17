// The game's named streams (SPEC 13.3), made through `@html-games/core`. A system rolls only its own stream, so a new
// roll in one never moves another; two systems never share. Per-tile choices in generation use the core's position
// hash `hash2` instead. Add a stream by adding its name at the end of the list.

import { makeStreams, type RngState } from '@html-games/core';

export const STREAMS = [
  'deep', // the Deep's making (SPEC 8)
  'party', // who the party are, and what they decide (SPEC 7)
  'creatures', // where creatures are and what they do (SPEC 8.5)
  'fights', // the fight rule (SPEC 10)
  'flames', // draught, and a flint's strikes (SPEC 5.1, 9.2)
  'names', // generated names (SPEC 3)
  'hireling', // who the hireling is (SPEC 6.1, 6.5)
] as const;
type StreamName = (typeof STREAMS)[number];
export type Streams = Record<StreamName, RngState>;

/** Every stream for a seed. */
export function streamsFor(seed: string): Streams {
  return makeStreams(seed, STREAMS);
}
