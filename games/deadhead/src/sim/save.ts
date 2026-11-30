// What a save holds and how it is checked (SPEC 4.7, 17.5): the run's GameState and its command record,
// with the schema and the game's version. Before 1.0 a save from another schema is refused with a plain
// message rather than migrated. Pure: the platform does the storing.

import { SCHEMA } from './newGame.ts';
import type { GameState, Recorded } from './state.ts';

export interface SaveRecord {
  game: 'deadhead';
  schema: number;
  version: string;
  state: GameState;
  recorded: Recorded[];
}

export type Loaded =
  | { ok: true; state: GameState; recorded: Recorded[] }
  | { ok: false; reason: string; slots?: Record<string, string> };

export function encodeSave(state: GameState, recorded: readonly Recorded[], version: string): string {
  const r: SaveRecord = { game: 'deadhead', schema: SCHEMA, version, state, recorded: [...recorded] };
  return JSON.stringify(r);
}

/** Read a save. A refusal carries a text key (and slots) saying why, in the game's words. */
export function decodeSave(text: string): Loaded {
  let r: Partial<SaveRecord>;
  try {
    r = JSON.parse(text) as Partial<SaveRecord>;
  } catch {
    return { ok: false, reason: 'save.notJson' };
  }
  if (!r || typeof r !== 'object' || r.game !== 'deadhead' || typeof r.schema !== 'number' || !r.state || !Array.isArray(r.recorded)) {
    return { ok: false, reason: 'save.notOurs' };
  }
  const version = String(r.version ?? '?');
  if (r.schema > SCHEMA) return { ok: false, reason: 'save.newer', slots: { version } };
  if (r.schema < SCHEMA) return { ok: false, reason: 'save.older', slots: { version } };
  return { ok: true, state: r.state, recorded: r.recorded };
}
