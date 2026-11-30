// The text table with the sector's names filled in: a slot '#l12' becomes the place's current name.

import { say } from '../content/text/text.ts';
import { nameAt, tell } from '../sim/sector/tell.ts';
import type { GameState, LogLine } from '../sim/state.ts';

export function sayIn(s: GameState, key: string, slots: Record<string, string | number> = {}): string {
  return say(key, slots, (r) => nameAt(s.sector, r));
}

/** A log line in words. A slot `entry` is a chronicle entry, told (the news). */
export function logLine(s: GameState, l: LogLine): string {
  const slots = { ...(l.slots ?? {}) };
  if (typeof slots.entry === 'number' && s.sector.chronicle[slots.entry]) slots.news = tell(s.sector, s.sector.chronicle[slots.entry]!);
  return sayIn(s, l.key, slots);
}
