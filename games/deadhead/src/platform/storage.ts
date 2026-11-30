// The one save slot (SPEC 4.7, 17.5): `deadhead/run` in localStorage. A save that fails is reported, never
// swallowed. The store is passed in, so tests can use a stand-in.

import { decodeSave, encodeSave, type Loaded } from '../sim/save.ts';
import type { Setup } from '../sim/setup.ts';
import type { GameState, Recorded } from '../sim/state.ts';

export const RUN_KEY = 'deadhead/run';

export type Store = Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>;

/** The page's localStorage, or null where the browser has none for this page. */
export function pageStore(): Store | null {
  try {
    return window.localStorage;
  } catch {
    return null;
  }
}

/** Save the run. Returns null on success, or a text key saying why it failed. */
export function saveRun(store: Store | null, s: GameState, recorded: readonly Recorded[], version: string): string | null {
  if (!store) return 'save.storage';
  try {
    store.setItem(RUN_KEY, encodeSave(s, recorded, version));
    return null;
  } catch {
    return 'save.storage';
  }
}

/** The saved run, a refusal saying why it can't be used, or null when there is none. */
export function loadRun(store: Store | null): Loaded | null {
  if (!store) return null;
  let text: string | null = null;
  try {
    text = store.getItem(RUN_KEY);
  } catch {
    return null;
  }
  return text === null ? null : decodeSave(text);
}

export function deleteRun(store: Store | null): void {
  try {
    store?.removeItem(RUN_KEY);
  } catch {
    // Nothing to do: the slot is gone or never was.
  }
}

export const SETTINGS_KEY = 'deadhead/settings';

/** The last form used (SPEC 4.5), or null. A broken or foreign record is ignored. */
export function loadLastSetup(store: Store | null): Setup | null {
  try {
    const text = store?.getItem(SETTINGS_KEY);
    if (!text) return null;
    const r = JSON.parse(text) as { lastSetup?: Setup };
    const s = r.lastSetup;
    return s && typeof s.seed === 'string' && s.applicant && s.sector ? s : null;
  } catch {
    return null;
  }
}

export function saveLastSetup(store: Store | null, setup: Setup): void {
  try {
    store?.setItem(SETTINGS_KEY, JSON.stringify({ lastSetup: setup }));
  } catch {
    // Settings are a convenience: a failure to keep them costs only the form's defaults next time.
  }
}
