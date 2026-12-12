// The cells a seed makes: the grid exactly as a new game has it before any play (the island, then the base cut into
// it), worked out from the seed alone. So what play has changed is the difference from this, and need not be kept
// whole.
//
// The last seed's answer is kept: it is worked out from the seed and nothing else, so it can't go stale.

import { placeBase } from './base.ts';
import { makeIsland } from './island/index.ts';
import { streamsFor } from './rng.ts';

let last: { seed: string; cells: readonly number[] } | null = null;

export function madeCells(seed: string): readonly number[] {
  if (last?.seed !== seed) {
    const world = makeIsland(seed, streamsFor(seed));
    placeBase(world);
    last = { seed, cells: world.cells };
  }
  return last.cells;
}
