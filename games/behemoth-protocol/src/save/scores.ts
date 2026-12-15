import { DIFFICULTIES } from '../content/difficulties';
import { DIRECTIVES } from '../content/directives';
import { addScore, scoreEntry, type ScoreEntry } from '../sim/scores';
import type { RunSummary } from '../sim/run';
import { gameStore, SLUG, type StorageLike } from './store';

/**
 * The score list (user request, Nov 2026): the best finished runs, for the title screen. Versioned
 * JSON in localStorage beside the run save; kept when a run ends (the run save goes, this stays).
 */

const KEY = 'scores';
/** The whole key, as it is in the browser's storage. */
export const SCORES_KEY = `${SLUG}/${KEY}`;
export const SCORES_VERSION = 1;

const OUTCOMES = ['won', 'failed', 'destroyed'];

/** A well-formed entry; one saved before difficulties has none (`parseScores` reads it as Hard). */
function isEntry(v: unknown): v is Omit<ScoreEntry, 'difficulty'> & { difficulty?: ScoreEntry['difficulty'] } {
  if (typeof v !== 'object' || v === null) return false;
  const e = v as Record<string, unknown>;
  const num = (k: string) => typeof e[k] === 'number' && Number.isFinite(e[k] as number);
  return (
    typeof e['callsign'] === 'string' &&
    num('score') &&
    OUTCOMES.includes(e['outcome'] as string) &&
    num('reached') &&
    num('sectors') &&
    typeof e['directive'] === 'string' &&
    e['directive'] in DIRECTIVES &&
    (e['difficulty'] === undefined || (typeof e['difficulty'] === 'string' && e['difficulty'] in DIFFICULTIES)) &&
    num('seed') &&
    typeof e['date'] === 'string'
  );
}

/** The list in a scores file; a broken or unknown file reads as empty (entries that don't parse are dropped). */
export function parseScores(text: string): ScoreEntry[] {
  try {
    return readScores(JSON.parse(text));
  } catch {
    return [];
  }
}

/** The list in a scores file as parsed. */
function readScores(file: unknown): ScoreEntry[] {
  try {
    if (typeof file !== 'object' || file === null) return [];
    const f = file as Record<string, unknown>;
    if (f['version'] !== SCORES_VERSION || !Array.isArray(f['scores'])) return [];
    return f['scores']
      .filter(isEntry)
      .map((e): ScoreEntry => ({ ...e, difficulty: e.difficulty ?? 'hard' }))
      .sort((a, b) => b.score - a.score);
  } catch {
    return [];
  }
}

export function loadScores(storage?: StorageLike | null): ScoreEntry[] {
  return readScores(gameStore(storage).get<unknown>(KEY, null));
}

/** Adds a finished run to the list and saves it. Returns its place (1-based), or null if it didn't make the list. */
export function recordScore(summary: RunSummary, storage?: StorageLike | null, date = new Date().toISOString().slice(0, 10)): number | null {
  const { list, rank } = addScore(loadScores(storage), scoreEntry(summary, date));
  if (rank !== null) gameStore(storage).set(KEY, { version: SCORES_VERSION, scores: list });
  return rank;
}
