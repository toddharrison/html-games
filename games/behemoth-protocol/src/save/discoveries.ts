import { ENEMIES, type EnemyId } from '../content/enemies';
import { gameStore, SLUG, type StorageLike } from './store';

/**
 * Discoveries (user request, Dec 6, 2026: "every discovery of every unit should have a popup just
 * like the special units do, the first time they are spotted"): the unit kinds ever met, so each
 * one's callout (`per: 'first'`) is made once ever. Versioned JSON in localStorage beside the run
 * save and the scores; kept across runs. The start of the first-sight achievements (SPEC §9, §16 Q32).
 */

const KEY = 'discovered';
/** The whole key, as it is in the browser's storage. */
export const DISCOVERIES_KEY = `${SLUG}/${KEY}`;
export const DISCOVERIES_VERSION = 1;

/** The kinds in a discoveries file; a broken or unknown file reads as none, unknown kinds are dropped. */
export function parseDiscoveries(text: string): EnemyId[] {
  try {
    return readDiscoveries(JSON.parse(text));
  } catch {
    return [];
  }
}

/** The kinds in a discoveries file as parsed. */
function readDiscoveries(file: unknown): EnemyId[] {
  try {
    const f = file as { version?: unknown; units?: unknown } | null;
    if (f?.version !== DISCOVERIES_VERSION || !Array.isArray(f.units)) return [];
    return f.units.filter((id): id is EnemyId => typeof id === 'string' && id in ENEMIES);
  } catch {
    return [];
  }
}

export function loadDiscoveries(storage?: StorageLike | null): EnemyId[] {
  return readDiscoveries(gameStore(storage).get<unknown>(KEY, null));
}

/** Adds kinds to the saved list (what's there is kept). */
export function saveDiscoveries(ids: readonly EnemyId[], storage?: StorageLike | null): void {
  const had = loadDiscoveries(storage);
  const units = [...had, ...ids.filter((id) => !had.includes(id))];
  gameStore(storage).set(KEY, { version: DISCOVERIES_VERSION, units });
}
