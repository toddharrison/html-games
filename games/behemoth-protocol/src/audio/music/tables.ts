import { DUCK } from './duck';
import { HEAT } from './heat';
import { BODY, BUS, HALL, PATCH, SEATS } from './orchestra';
import { PACE } from './pace';

/**
 * Every table the music's sound is made from, by the name a sound desk session keeps its changes
 * under (FEATURES §13 "The sound desk"). The desk edits these in place while the music plays
 * (`../desk.ts`), and a battle opened with `?desk` puts a saved session's changes back on them before
 * it plays (`../deskSession.ts`). A table added here is on the desk and in the saved sessions; one
 * renamed or removed drops that table's changes from every session saved before.
 */
export const SOUND_TABLES = {
  bus: BUS,
  seats: SEATS,
  body: BODY,
  hall: HALL,
  patch: PATCH,
  pace: PACE,
  heat: HEAT,
  duck: DUCK,
} satisfies Record<string, object>;

export type SoundTableId = keyof typeof SOUND_TABLES;

/** The game's slug: what the desk keeps in the browser is under it, as every key of the game's is. */
export const DESK_GAME = 'behemoth-protocol';
