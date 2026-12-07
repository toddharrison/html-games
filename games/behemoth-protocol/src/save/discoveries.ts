import { ENEMIES, type EnemyId } from '../content/enemies';
import { browserStorage, safe, type StorageLike } from './runSave';

/**
 * Discoveries (user request, Dec 6, 2026: "every discovery of every unit should have a popup just
 * like the special units do, the first time they are spotted"): the unit kinds ever met, so each
 * one's callout (`per: 'first'`) is made once ever. Versioned JSON in localStorage beside the run
 * save and the scores; kept across runs. The start of the first-sight achievements (SPEC §9, §16 Q32).
 */

export const DISCOVERIES_KEY = 'behemoth-protocol/discovered';
export const DISCOVERIES_VERSION = 1;

/** The kinds in a discoveries file; a broken or unknown file reads as none, unknown kinds are dropped. */
export function parseDiscoveries(text: string): EnemyId[] {
  try {
    const f = JSON.parse(text) as { version?: unknown; units?: unknown };
    if (f?.version !== DISCOVERIES_VERSION || !Array.isArray(f.units)) return [];
    return f.units.filter((id): id is EnemyId => typeof id === 'string' && id in ENEMIES);
  } catch {
    return [];
  }
}

export function loadDiscoveries(storage: StorageLike | null = browserStorage()): EnemyId[] {
  const text = safe(() => storage?.getItem(DISCOVERIES_KEY) ?? null, null);
  return text === null ? [] : parseDiscoveries(text);
}

/** Adds kinds to the saved list (what's there is kept). */
export function saveDiscoveries(ids: readonly EnemyId[], storage: StorageLike | null = browserStorage()): void {
  if (!storage) return;
  const had = loadDiscoveries(storage);
  const units = [...had, ...ids.filter((id) => !had.includes(id))];
  safe(() => storage.setItem(DISCOVERIES_KEY, JSON.stringify({ version: DISCOVERIES_VERSION, units })), undefined);
}
