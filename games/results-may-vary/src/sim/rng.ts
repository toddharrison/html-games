// The game's named streams (SPEC 18.3), made through `@html-games/core`. A system rolls only its own stream, so a
// new roll in one never moves another; two systems never share. Per-cell choices in generation use the package's
// position hash `hash2` instead. Add a stream by adding its name at the end of the list.

import { makeStreams, type RngState } from '@html-games/core';

export const STREAMS = [
  'island', // geology and generation (SPEC 5.2), with hash2
  'wildlife', // the island's animals (SPEC 5.6)
  'laws', // the inventions' deal (SPEC 10.3)
  'fever', // flaws made at the workbench (SPEC 10.8)
  'trials', // spread and flaws showing, at each use (SPEC 10.8, 10.9)
  'grant', // the grant application and its reviewers (SPEC 4.4)
  'names', // generated names (SPEC 3.4)
  'roam', // the wandering of penned and loose animals
  'fights', // the fight rule (SPEC 16.1)
  'pieces', // each piece's size and fittings, rolled as it enters the stores (SPEC 10.1)
  'vials', // each glass vial's shape, rolled as it enters the stores (SPEC 10.1)
] as const;
type StreamName = (typeof STREAMS)[number];
export type Streams = Record<StreamName, RngState>;

/** Every stream for a seed. */
export function streamsFor(seed: string): Streams {
  return makeStreams(seed, STREAMS);
}
