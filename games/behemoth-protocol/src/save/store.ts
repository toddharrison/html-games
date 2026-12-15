import { makeStore, type StorageLike, type Store } from '@html-games/core/platform';

/**
 * What the game keeps in the browser (the run save, the scores, the kinds met, mute, the dev
 * console's presets) goes through one store from the shared core package: every key is
 * `behemoth-protocol/<key>` (the site's games share one origin), values are JSON, and a browser
 * with no storage, or a blocked or full one, reads as nothing saved and never throws.
 */
export const SLUG = 'behemoth-protocol';

export type { StorageLike };

/** The game's store: over the page's `localStorage`, or over `storage` (a test's stand-in; null is a browser with none). */
export function gameStore(storage?: StorageLike | null): Store {
  return storage === undefined ? makeStore(SLUG) : makeStore(SLUG, () => storage);
}
