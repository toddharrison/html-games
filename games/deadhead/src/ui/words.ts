// The text table with the sector's names filled in: a slot '#l12' becomes the place's current name.

import { say } from '../content/text/text.ts';
import { nameAt } from '../sim/sector/tell.ts';
import type { GameState } from '../sim/state.ts';

export function sayIn(s: GameState, key: string, slots: Record<string, string | number> = {}): string {
  return say(key, slots, (r) => nameAt(s.sector, r));
}
