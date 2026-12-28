import { ENEMIES, type EnemyId } from '../content/enemies';
import type { Gen } from '../content/upgrades';
import { gameStore, SLUG, type StorageLike } from './store';

/**
 * Discoveries (user request, Dec 6, 2026: "every discovery of every unit should have a popup just
 * like the special units do, the first time they are spotted"): the unit kinds ever met, so each
 * one's callout (`per: 'first'`) is made once ever. Versioned JSON in localStorage beside the run
 * save and the scores; kept across runs. The start of the first-sight achievements (SPEC §9, §16 Q32).
 * Beside the kinds, whether a trench has ever been seen (`trench`, SPEC §4.5 "Trenches"), so its banner
 * is made once ever too: an optional field, so the version is the same and a file without it is one
 * that has seen none. The same for an overpass (`overpass`, SPEC §4.6 "Bridges that fall in a city"),
 * and for the enemy's generations above Gen 1 (`gens`, SPEC §8.2a): the ones whose banner has gone
 * up, each once ever. The service record reads only the kinds.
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
  write([...had, ...ids.filter((id) => !had.includes(id))], loadTrenchSeen(storage), loadOverpassSeen(storage), loadGensSeen(storage), storage);
}

/** Whether a trench has ever been seen (its banner made). */
export function loadTrenchSeen(storage?: StorageLike | null): boolean {
  const f = gameStore(storage).get<{ version?: unknown; trench?: unknown } | null>(KEY, null);
  return f?.version === DISCOVERIES_VERSION && f.trench === true;
}

/** Notes that a trench has been seen (the kinds, an overpass, and the generations are kept). */
export function saveTrenchSeen(storage?: StorageLike | null): void {
  write(loadDiscoveries(storage), true, loadOverpassSeen(storage), loadGensSeen(storage), storage);
}

/** Whether an overpass has ever been seen (its banner made); a file without the field has seen none. */
export function loadOverpassSeen(storage?: StorageLike | null): boolean {
  const f = gameStore(storage).get<{ version?: unknown; overpass?: unknown } | null>(KEY, null);
  return f?.version === DISCOVERIES_VERSION && f.overpass === true;
}

/** Notes that an overpass has been seen (the kinds, a trench, and the generations are kept). */
export function saveOverpassSeen(storage?: StorageLike | null): void {
  write(loadDiscoveries(storage), loadTrenchSeen(storage), true, loadGensSeen(storage), storage);
}

/** The enemy's generations above Gen 1 ever seen (their banners made); a file without the field has seen none. */
export function loadGensSeen(storage?: StorageLike | null): Gen[] {
  const f = gameStore(storage).get<{ version?: unknown; gens?: unknown } | null>(KEY, null);
  if (f?.version !== DISCOVERIES_VERSION || !Array.isArray(f.gens)) return [];
  return f.gens.filter((g): g is Gen => g === 2 || g === 3);
}

/** Notes that a generation has been seen (what is there is kept). */
export function saveGenSeen(gen: Gen, storage?: StorageLike | null): void {
  const had = loadGensSeen(storage);
  write(loadDiscoveries(storage), loadTrenchSeen(storage), loadOverpassSeen(storage), had.includes(gen) ? had : [...had, gen], storage);
}

function write(units: readonly EnemyId[], trench: boolean, overpass: boolean, gens: readonly Gen[], storage?: StorageLike | null): void {
  gameStore(storage).set(KEY, { version: DISCOVERIES_VERSION, units, ...(trench ? { trench } : {}), ...(overpass ? { overpass } : {}), ...(gens.length > 0 ? { gens } : {}) });
}
