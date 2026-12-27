import { CHASSIS, type ChassisId } from '../content/chassis';
import { SCALE } from '../content/tuning';
import { gameStore, SLUG, type StorageLike } from './store';

/**
 * The endless best (SPEC §3.2 "The record"): the one best No extraction run, for its line on the
 * title. Versioned JSON in localStorage beside the score list, and apart from it: an endless run
 * never enters the top runs. Only the best is kept; *Erase record* deletes it (`eraseSaves`).
 *
 * The file says the scale its metres were counted at (`unitsPerMetre`, `SCALE`'s when it was
 * written); a best written before Dec 26, 2026 has none, and was counted at ten units a metre. A best
 * is read on today's scale: its score and distance times what it was written at over today's, so a
 * best of 4,000 from before reads as 20,000 at two units a metre. Nothing is rewritten on reading: an
 * old file is read the same way however often, and the next best written replaces it on today's.
 */

const KEY = 'endless';
/** The whole key, as it is in the browser's storage. */
export const ENDLESS_KEY = `${SLUG}/${KEY}`;
export const ENDLESS_VERSION = 1;
/** The scale of a file that doesn't say (every best written before Dec 26, 2026). */
const OLD_UNITS_PER_METRE = 10;

export interface EndlessBest {
  score: number;
  /** Whole metres. */
  distance: number;
  callsign: string;
  hull: ChassisId;
  seed: number;
  /** ISO, YYYY-MM-DD. */
  date: string;
}

/** The best in a stored file; null for a missing, broken, or unknown one. */
function readBest(file: unknown): EndlessBest | null {
  if (typeof file !== 'object' || file === null) return null;
  const f = file as Record<string, unknown>;
  const b = f['best'] as Record<string, unknown> | null | undefined;
  if (f['version'] !== ENDLESS_VERSION || typeof b !== 'object' || b === null) return null;
  const num = (k: string) => typeof b[k] === 'number' && Number.isFinite(b[k] as number);
  const ok =
    num('score') &&
    num('distance') &&
    typeof b['callsign'] === 'string' &&
    typeof b['hull'] === 'string' &&
    Object.hasOwn(CHASSIS, b['hull']) &&
    num('seed') &&
    typeof b['date'] === 'string';
  if (!ok) return null;
  const at = f['unitsPerMetre'] === undefined ? OLD_UNITS_PER_METRE : f['unitsPerMetre'];
  if (typeof at !== 'number' || !(at > 0)) return null;
  const metres = (n: number) => Math.round((n * at) / SCALE.unitsPerMetre);
  return { score: metres(b['score'] as number), distance: metres(b['distance'] as number), callsign: b['callsign'] as string, hull: b['hull'] as ChassisId, seed: b['seed'] as number, date: b['date'] as string };
}

export function loadEndlessBest(storage?: StorageLike | null): EndlessBest | null {
  return readBest(gameStore(storage).get<unknown>(KEY, null));
}

/**
 * Offers a finished endless run's entry: kept when it scores strictly more than the best kept (the
 * first one ever is kept). `beaten`: it was kept, so it is the best now; `previous`: the best before it.
 */
export function offerEndlessBest(entry: EndlessBest, storage?: StorageLike | null): { beaten: boolean; previous: EndlessBest | null } {
  const previous = loadEndlessBest(storage);
  const beaten = !previous || entry.score > previous.score;
  if (beaten) gameStore(storage).set(KEY, { version: ENDLESS_VERSION, unitsPerMetre: SCALE.unitsPerMetre, best: entry });
  return { beaten, previous };
}
