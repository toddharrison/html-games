// A namespaced store over localStorage: every key is `<prefix>/<key>` (the prefix is the game's slug, since
// every game shares the site's origin), values are JSON, and nothing throws. Storage can be missing, blocked (a
// page opened from disk, a private window), or full; a read then gives the fallback and a write says it failed.
// Snowline's `settings`, with Deadhead's stand-in store for tests.

export type StorageLike = Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>;

export interface Store {
  /** The stored value, or `fallback` if there is none, it isn't JSON, or storage can't be read. */
  get<T>(key: string, fallback: T): T;
  /** Store a value as JSON. False if it couldn't be stored (so a failed save can be reported, not swallowed). */
  set(key: string, value: unknown): boolean;
  remove(key: string): void;
}

/** The page's localStorage, or null where the browser has none for this page. */
function pageStorage(): StorageLike | null {
  return globalThis.localStorage ?? null;
}

/**
 * A store whose keys start `<prefix>/`. An empty key is the prefix alone (`results-may-vary`). `backing` is
 * asked for the storage on every call (a test passes a stand-in); by default it is the page's localStorage.
 */
export function makeStore(prefix: string, backing: () => StorageLike | null = pageStorage): Store {
  const name = (key: string) => (key ? `${prefix}/${key}` : prefix);
  return {
    get<T>(key: string, fallback: T): T {
      try {
        const raw = backing()?.getItem(name(key)) ?? null;
        return raw === null ? fallback : (JSON.parse(raw) as T);
      } catch {
        return fallback;
      }
    },
    set(key, value) {
      try {
        const s = backing();
        if (!s) return false;
        s.setItem(name(key), JSON.stringify(value));
        return true;
      } catch {
        return false;
      }
    },
    remove(key) {
      try {
        backing()?.removeItem(name(key));
      } catch {
        // Nothing to report: what was there can't be read either.
      }
    },
  };
}
