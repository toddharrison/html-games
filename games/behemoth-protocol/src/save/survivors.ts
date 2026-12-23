import { ENDLESS } from '../content/tuning';
import type { Survivor } from '../sim/survivors';
import { readBehemoth, RUN_SAVE_VERSION } from './runSave';
import { gameStore, SLUG, type StorageLike } from './store';

/**
 * The survivors (SPEC §3.2 "Survivors"): the Behemoths that came through a Directive run alive, each
 * with its whole fit as the run ended, for No extraction. Versioned JSON in localStorage, apart from
 * the run save (which goes when its run ends) and the service record; the latest `ENDLESS.survivors`
 * are kept, the newest first. *Erase record* deletes it (`eraseSaves`).
 *
 * A fit is a run save's Behemoth, so each entry says which run save version wrote it (`fit`), and
 * loading brings it forward by the run save's own migrations and checks (`readBehemoth`). An entry
 * that can't be read is left out alone; a broken or unknown file reads as none.
 */

const KEY = 'survivors';
/** The whole key, as it is in the browser's storage. */
export const SURVIVORS_KEY = `${SLUG}/${KEY}`;
export const SURVIVORS_VERSION = 1;

/** One entry of a stored file as a survivor; null when it can't be read. */
function readSurvivor(entry: unknown): Survivor | null {
  if (typeof entry !== 'object' || entry === null) return null;
  const e = entry as Record<string, unknown>;
  const behemoth = readBehemoth(e['fit'], e['behemoth']);
  const ok =
    behemoth &&
    typeof e['callsign'] === 'string' &&
    typeof e['seed'] === 'number' &&
    Number.isFinite(e['seed']) &&
    typeof e['date'] === 'string' &&
    (e['outcome'] === 'won' || e['outcome'] === 'failed');
  if (!ok) return null;
  return { callsign: e['callsign'] as string, seed: e['seed'] as number, date: e['date'] as string, outcome: e['outcome'] as Survivor['outcome'], behemoth };
}

/** The survivors kept, the newest first; none for a missing, broken, or unknown file. */
export function loadSurvivors(storage?: StorageLike | null): Survivor[] {
  const file = gameStore(storage).get<unknown>(KEY, null);
  if (typeof file !== 'object' || file === null) return [];
  const f = file as Record<string, unknown>;
  const list = f['survivors'];
  if (f['version'] !== SURVIVORS_VERSION || !Array.isArray(list)) return [];
  return list.map(readSurvivor).filter((s) => s !== null).slice(0, ENDLESS.survivors);
}

/**
 * Keeps a survivor at the head of the list, the oldest pushed off past `ENDLESS.survivors`. One a
 * run: an entry with the same seed is replaced. Returns whether it was written (storage can be
 * full, blocked, or missing).
 */
export function keepSurvivor(s: Survivor, storage?: StorageLike | null): boolean {
  const list = [s, ...loadSurvivors(storage).filter((o) => o.seed !== s.seed)].slice(0, ENDLESS.survivors);
  return gameStore(storage).set(KEY, { version: SURVIVORS_VERSION, survivors: list.map((o) => ({ ...o, fit: RUN_SAVE_VERSION })) });
}
