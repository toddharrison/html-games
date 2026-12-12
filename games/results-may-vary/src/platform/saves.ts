// The run's one slot (SPEC 4.7, 18.7): the save text (sim/save.ts) in IndexedDB, database `results-may-vary`, and
// the same text to and from a file, the backup. Thin and browser-only: what is saved, what is left out, and what is
// refused are sim/save.ts's. Nothing fails quietly: a save that isn't stored answers false, a slot that can't be
// read answers `save.unreadable`, and the page tells the player (`say(key, slots)`).
//
// Closing: the browser abandons an IndexedDB write as the page goes (a reload, a closed tab), so the save made then
// (`saveRunClosing`) is the same text put at once in localStorage, `results-may-vary/closing`, and taken into the
// slot at the next load. A save that reaches the slot afterwards, or clearing the slot, removes it.

import { timeOf } from '../sim/clock.ts';
import { makeStore } from '@html-games/core/platform';
import { readSave, writeSave, type Guesses, type Loaded } from '../sim/save.ts';
import type { GameState, Recorded } from '../sim/state.ts';
import { VERSION } from './version.ts';

const DB = 'results-may-vary';
const STORE = 'saves';
const SLOT = 'run';
/** The save made as the page closed, in localStorage until the next load takes it into the slot. */
const closing = makeStore(DB);
const CLOSING = 'closing';

/**
 * The database, opened once and kept open for the page's life: a save asked for as the page is hidden or closed
 * must reach the store in that moment, with no wait for a connection (the page may be gone after it). A connection
 * that fails or is closed is opened afresh next time.
 */
let open: Promise<IDBDatabase> | null = null;
function openDb(): Promise<IDBDatabase> {
  open ??= new Promise<IDBDatabase>((ok, fail) => {
    const req = indexedDB.open(DB, 1);
    req.onupgradeneeded = () => req.result.createObjectStore(STORE);
    req.onsuccess = () => {
      const db = req.result;
      db.onclose = db.onversionchange = () => {
        db.close();
        open = null;
      };
      ok(db);
    };
    req.onerror = () => fail(req.error);
  }).catch((e: unknown) => {
    open = null;
    throw e;
  });
  return open;
}

/** One request on the slot's store, settled when its transaction completes (so a write is stored, not queued). */
async function inStore<T>(mode: IDBTransactionMode, f: (store: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  const db = await openDb();
  return new Promise<T>((ok, fail) => {
    const tx = db.transaction(STORE, mode);
    const req = f(tx.objectStore(STORE));
    tx.oncomplete = () => ok(req.result);
    tx.onerror = tx.onabort = () => fail(tx.error ?? req.error);
  });
}

/**
 * Save the run into the slot, over whatever was there. False if the browser didn't store it. The run is written
 * out at once, as it stands when asked (the page plays on while the store opens).
 */
export async function saveRun(s: GameState, record: readonly Recorded[], guesses: Guesses): Promise<boolean> {
  try {
    const text = writeSave(s, record, guesses, VERSION);
    await inStore('readwrite', (st) => st.put(text, SLOT));
    closing.remove(CLOSING);
    return true;
  } catch {
    return false;
  }
}

/** Save the run as the page closes: at once, where it will still be at the next load. False if it couldn't be. */
export function saveRunClosing(s: GameState, record: readonly Recorded[], guesses: Guesses): boolean {
  try {
    return closing.set(CLOSING, writeSave(s, record, guesses, VERSION));
  } catch {
    return false;
  }
}

/** The run in the slot; null if the slot is empty. A refusal (another schema, a slot that can't be read) says why. */
export async function loadRun(): Promise<Loaded | null> {
  // The save made as the page last closed is the latest: taken into the slot (kept where it is if that fails).
  const last = closing.get<string | null>(CLOSING, null);
  if (typeof last === 'string') {
    const run = readSave(last);
    if (!run.ok) closing.remove(CLOSING);
    else {
      try {
        await inStore('readwrite', (st) => st.put(last, SLOT));
        closing.remove(CLOSING);
      } catch {
        // Read from where it is again next time.
      }
      return run;
    }
  }
  let text: unknown;
  try {
    text = await inStore('readonly', (st) => st.get(SLOT));
  } catch {
    return { ok: false, key: 'save.unreadable', slots: {} };
  }
  if (text === undefined) return null;
  return typeof text === 'string' ? readSave(text) : { ok: false, key: 'save.refused.notSave', slots: {} };
}

/** Empty the slot (at an ending, SPEC 4.6). False if the browser didn't. */
export async function clearRun(): Promise<boolean> {
  try {
    closing.remove(CLOSING);
    await inStore('readwrite', (st) => st.delete(SLOT));
    return true;
  } catch {
    return false;
  }
}

/** Offer the run to the player as a file: `results-may-vary-<seed>-day-<n>.json`, the same text as the slot's. */
export function saveFile(s: GameState, record: readonly Recorded[], guesses: Guesses): void {
  const url = URL.createObjectURL(new Blob([writeSave(s, record, guesses, VERSION)], { type: 'application/json' }));
  const a = document.createElement('a');
  a.href = url;
  a.download = `${DB}-${s.setup.seed}-day-${timeOf(s.tick).day}.json`;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

/** Read a file the player chose: the run in it, or why it is refused. It is not put in the slot. */
export async function readFile(file: Blob): Promise<Loaded> {
  try {
    return readSave(await file.text());
  } catch {
    return { ok: false, key: 'save.refused.notSave', slots: {} };
  }
}
