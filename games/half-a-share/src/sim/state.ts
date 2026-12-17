// The whole game as plain JSON (SPEC 13.3): no classes, Sets, or Maps; entities in id order. A run is its `Setup`
// and its record of `Recorded` commands, each on the turn it was given (SPEC 5.2, 13.4); `replay` in sim/step.ts
// plays one from the other, in turns or running alike.

import type { Body, Item } from './body.ts';
import type { Command } from './commands.ts';
import type { Level } from './deep/level.ts';
import type { Hireling } from './hireling.ts';
import type { Streams } from './rng.ts';

/** What a run is made from. */
export interface Setup {
  seed: string;
}

/**
 * Something that happened this turn, for the page (running drops to turns on some: SPEC 5.2) and for tests. Emptied
 * at the start of every turn, so after a step it holds that turn's.
 */
export type Event = { kind: 'hurt' | 'died' | 'stopped'; body: number };

export interface GameState {
  setup: Setup;
  /** Turns played. A turn is about two seconds of the world's time (SPEC 5.1). */
  turn: number;
  rng: Streams;
  /** The level the expedition is in (M0: the one placeholder level, from the seed). */
  level: Level;
  /** In id order. Body 0 is the hireling. */
  bodies: Body[];
  /** In id order; an item is never removed. */
  items: Item[];
  hireling: Hireling;
  events: Event[];
}

/** A command and the turn it was applied before. */
export interface Recorded {
  at: number;
  cmd: Command;
}
