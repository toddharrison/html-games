// The whole game as plain JSON (SPEC 13.3): no classes, Sets, or Maps; entities in id order. A run is its `Setup`
// and its record of `Recorded` commands, each on the turn it was given (SPEC 5.2, 13.4); `replay` in sim/step.ts
// plays one from the other, in turns or running alike.

import type { Body, Item } from './body.ts';
import type { Command } from './commands.ts';
import type { Level } from './deep/level.ts';
import type { DraughtMap } from './draught.ts';
import type { Hireling } from './hireling.ts';
import type { OrderKind, Outcome } from '../content/party.ts';
import type { Party } from './party.ts';
import type { Streams } from './rng.ts';

/** What a run is made from. */
export interface Setup {
  seed: string;
}

/** Why a flame went out: burnt to its end, blown out by the draught, in water, or put out by a hand. */
export type OutCause = 'spent' | 'blown' | 'drowned' | 'hand';

/**
 * Something that happened this turn, for the page (running drops to turns on some: SPEC 5.2) and for tests. Emptied
 * at the start of every turn, so after a step it holds that turn's (and a command's, until the next turn). `why` is
 * the text key of the line that tells it. A flame's `body` is whoever held it (hand or hook), or null.
 */
export type Event =
  | { kind: 'hurt' | 'died'; body: number }
  /** An order ended by itself: no way there (no `why`), or the light order done or refused. */
  | { kind: 'stopped'; body: number; why?: string }
  /** A flame began its last stretch (once a flame). */
  | { kind: 'gutter'; item: number; body: number | null; why: string }
  | { kind: 'out'; item: number; body: number | null; cause: OutCause; why: string }
  | { kind: 'lit'; item: number; body: number | null; why: string }
  /**
   * A line said aloud by one of the party (SPEC 7.9), heard whether or not the speaker can be seen: `why` is its key.
   * `order`: the line gives that order, newly (running drops to turns). `reply`: it answers how the standing order went.
   */
  | { kind: 'said'; body: number; why: string; order?: OrderKind; reply?: Outcome };

export interface GameState {
  setup: Setup;
  /** Turns played. A turn is about two seconds of the world's time (SPEC 5.1). */
  turn: number;
  rng: Streams;
  /** The level the expedition is in (M0: the one placeholder level, from the seed). */
  level: Level;
  /** In id order. Body 0 is the hireling; 1 to 3 the party, in their order of march. */
  bodies: Body[];
  /** In id order; an item is never removed. */
  items: Item[];
  hireling: Hireling;
  /** The level's draught, worked out once from it (sim/draught.ts). */
  draught: DraughtMap;
  /** The light the crystal holds, 0 to `CRYSTAL.most` (SPEC 8.7). */
  crystal: number;
  /** The party of three (SPEC 7.9): where they are on their way, the order standing, what they think of the hireling. */
  party: Party;
  events: Event[];
}

/** A command and the turn it was applied before. */
export interface Recorded {
  at: number;
  cmd: Command;
}
