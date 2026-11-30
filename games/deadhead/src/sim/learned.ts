// What the captain has learned of the chronicle in play (SPEC 5.8, M5a): entries too obscure for the gazetteer
// (fame under 2) that a rumour, a contact, a story, or a wreck has told her. The almanac shows them beside the
// well known, marked as learned.

import type { GameState } from './state.ts';

/** Entries at least this well known are in the gazetteer anyway (SPEC 5.8). */
const WELL_KNOWN = 2;

/** Learn these entries (any of -1 are skipped), kept sorted and once each. */
export function learn(s: GameState, ...entries: number[]): void {
  for (const id of entries) {
    const e = s.sector.chronicle[id];
    if (!e || e.fame >= WELL_KNOWN || s.learned.includes(id)) continue;
    const at = s.learned.findIndex((x) => x > id);
    if (at < 0) s.learned.push(id);
    else s.learned.splice(at, 0, id);
  }
}
