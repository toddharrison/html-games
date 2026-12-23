import { COMMENDATION_IDS } from '../content/commendations';
import { DIFFICULTY_IDS, type DifficultyId } from '../content/difficulties';
import { DIRECTIVE_IDS, type DirectiveId } from '../content/directives';
import { MODE_IDS, type BattleModeId } from '../content/modes';
import { RECORD_KINDS, type RecordKind } from '../content/recognition';
import { TRIAL_IDS } from '../content/trials';
import { creditFromOldSaves, emptyRecord, erasedRecord, mergeRecords, type Completions, type ServiceRecord } from '../sim/record';
import { DISCOVERIES_KEY, loadDiscoveries } from './discoveries';
import { ENDLESS_KEY } from './endless';
import { SURVIVORS_KEY } from './survivors';
import { clearRun } from './runSave';
import { loadScores, SCORES_KEY } from './scores';
import { gameStore, SLUG, type StorageLike } from './store';

/**
 * The service record's save (SPEC §9.1): versioned JSON in localStorage beside the scores and the
 * discoveries, kept across runs. A browser with no record file is given one made from what its
 * older saves prove (`creditFromOldSaves`): the discoveries and the score list, which for a new
 * browser is an empty record. The discoveries save stays what drives the first-sight banners; the
 * record's identified kinds are its own once it has a file: a kind discovered at Easy is not
 * identified (SPEC §9.1), so the discoveries are read only when the record is made.
 */

const KEY = 'record';
/** The whole key, as it is in the browser's storage. */
export const RECORD_KEY = `${SLUG}/${KEY}`;
export const RECORD_VERSION = 1;

/** The record in a record file; null for a broken or unknown file. Unknown kinds and commendations are dropped, and a count that isn't one reads as 0. */
export function parseRecord(text: string): ServiceRecord | null {
  try {
    return readRecord(JSON.parse(text));
  } catch {
    return null;
  }
}

/** A whole number of things, 0 or more; anything else is 0. */
const whole = (v: unknown): number => (typeof v === 'number' && Number.isInteger(v) && v > 0 ? v : 0);

const known = <T extends string>(ids: readonly T[], v: unknown): v is T => typeof v === 'string' && (ids as readonly string[]).includes(v);

/** The rows naming one of `ids`, the first of each, with the run it was earned in (null for none). */
function credited<T extends string>(ids: readonly T[], rows: unknown[]): { id: T; run: number | null }[] {
  const out: { id: T; run: number | null }[] = [];
  for (const row of rows) {
    const { id, run } = (row ?? {}) as Record<string, unknown>;
    if (known(ids, id) && !out.some((x) => x.id === id)) out.push({ id, run: typeof run === 'number' && Number.isFinite(run) ? run : null });
  }
  return out;
}

/** The counts kept by id (`kills`, `battlesIn`): the known ids with a count above 0. */
function counts<T extends string>(ids: readonly T[], v: unknown): Partial<Record<T, number>> {
  const out: Partial<Record<T, number>> = {};
  if (typeof v !== 'object' || v === null) return out;
  for (const id of ids) {
    const n = whole((v as Record<string, unknown>)[id]);
    if (n > 0) out[id] = n;
  }
  return out;
}

/** The record in a record file as parsed. */
function readRecord(file: unknown): ServiceRecord | null {
  try {
    if (typeof file !== 'object' || file === null) return null;
    const f = file as Record<string, unknown>;
    if (f['version'] !== RECORD_VERSION) return null;
    const list = (v: unknown): unknown[] => (Array.isArray(v) ? v : []);
    const seen = [...new Set(list(f['seen']).filter((k): k is RecordKind => known(RECORD_KINDS, k)))];
    const complete: Completions[] = [];
    for (const row of list(f['complete'])) {
      const c = (row ?? {}) as Record<string, unknown>;
      const directive = c['directive'];
      const difficulty = c['difficulty'];
      const sectors = whole(c['sectors']);
      const runs = whole(c['runs']);
      const dup = complete.some((x) => x.directive === directive && x.sectors === sectors && x.difficulty === difficulty);
      if (known<DirectiveId>(DIRECTIVE_IDS, directive) && known<DifficultyId>(DIFFICULTY_IDS, difficulty) && sectors > 0 && runs > 0 && !dup) complete.push({ directive, sectors, difficulty, runs });
    }
    const earned = credited(COMMENDATION_IDS, list(f['earned']));
    const authorized = credited(TRIAL_IDS, list(f['authorized']));
    const viewed = f['viewed'] as Record<string, unknown> | null | undefined;
    return {
      seen,
      kills: counts(RECORD_KINDS, f['kills']),
      battles: whole(f['battles']),
      battlesIn: counts<BattleModeId>(MODE_IDS, f['battlesIn']),
      objectives: whole(f['objectives']),
      bestBlast: whole(f['bestBlast']),
      deepest: whole(f['deepest']),
      runs: whole(f['runs']),
      complete,
      earned,
      // Field trials (Dec 16, 2026): a record from before them has none.
      trials: counts(TRIAL_IDS, f['trials']),
      authorized,
      // No more than the record holds: a kind, a commendation, or a weapon dropped above was counted when it was opened.
      viewed: typeof viewed === 'object' && viewed !== null ? { kinds: Math.min(seen.length, whole(viewed['kinds'])), earned: Math.min(earned.length, whole(viewed['earned'])), weapons: Math.min(authorized.length, whole(viewed['weapons'])) } : null,
      erased: whole(f['erased']),
    };
  } catch {
    return null;
  }
}

/** The record file as it is stored; null when there is none, or it is broken. */
export function storedRecord(storage?: StorageLike | null): ServiceRecord | null {
  return readRecord(gameStore(storage).get<unknown>(KEY, null));
}

/**
 * The browser's record: its record file; or, with no file (or a broken one), the record made now
 * from the older saves. Nothing is written.
 */
export function loadRecord(storage?: StorageLike | null): ServiceRecord {
  return storedRecord(storage) ?? creditFromOldSaves(loadDiscoveries(storage), loadScores(storage));
}

/** Saves the record, merged with what is stored (`mergeRecords`): another tab's progress is kept, and an erasure stands. */
export function saveRecord(record: ServiceRecord, storage?: StorageLike | null): void {
  const stored = storedRecord(storage);
  gameStore(storage).set(KEY, { version: RECORD_VERSION, ...(stored ? mergeRecords(stored, record) : record) });
}

const LOCKS_KEY = 'locksOpen';
/**
 * Every lock open (SPEC §9.1 "The secret phrase"): kept on a key of its own beside the record, `true`
 * while open and gone while not, so the record's file and the run save are untouched by it. An older
 * build never reads the key: to it the locks are what the record earned.
 */
export const LOCKS_OPEN_KEY = `${SLUG}/${LOCKS_KEY}`;

/** Whether this browser keeps every lock open: no key, anything but `true`, or no storage reads as closed. */
export function loadLocksOpen(storage?: StorageLike | null): boolean {
  return gameStore(storage).get<unknown>(LOCKS_KEY, null) === true;
}

export function saveLocksOpen(open: boolean, storage?: StorageLike | null): void {
  if (open) gameStore(storage).set(LOCKS_KEY, true);
  else gameStore(storage).remove(LOCKS_KEY);
}

/**
 * Erases everything the browser holds of the player's progress, for good (SPEC §9.1 "Starting
 * over"), and returns what is left of the record: an empty record file (so nothing is ever credited
 * to it from older saves, and no other tab's copy merges back in). The discoveries save, the score
 * list, the endless best, the survivors, every lock open, and the run save (a run under way ends
 * here, with no summary and no score) are deleted.
 * Settings that aren't progress (mute, the dev console's and the sound desk's stores) stay.
 */
export function eraseSaves(storage?: StorageLike | null): ServiceRecord {
  const store = gameStore(storage);
  const erased = erasedRecord(storedRecord(storage) ?? emptyRecord());
  store.set(KEY, { version: RECORD_VERSION, ...erased });
  // Their keys within the game's store: each file exports only its whole key.
  for (const key of [DISCOVERIES_KEY, SCORES_KEY, ENDLESS_KEY, SURVIVORS_KEY, LOCKS_OPEN_KEY]) store.remove(key.slice(SLUG.length + 1));
  clearRun(storage);
  return erased;
}
