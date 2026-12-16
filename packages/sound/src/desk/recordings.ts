// Where the desk keeps the sound files of a session's recordings: in the browser, beside the session,
// so they are still there on the next visit and a game on the same site can play them (`?desk`). A
// session only names a file and says what it is (`FileFacts`); the bytes are here.
//
// The browser's own store is IndexedDB (`<slug>/sound-desk`): a sound file is far too big for
// `localStorage`. Where there is none (Node, a browser that blocks it) the desk keeps them only while
// the page is open (`memoryRecordings`).

export interface RecordingStore {
  get(file: string): Promise<Uint8Array | undefined>;
  put(file: string, bytes: Uint8Array): Promise<void>;
  delete(file: string): Promise<void>;
  files(): Promise<string[]>;
}

/** Kept only for as long as whoever holds it. */
export function memoryRecordings(): RecordingStore {
  const kept = new Map<string, Uint8Array>();
  return {
    get: async (file) => kept.get(file),
    put: async (file, bytes) => void kept.set(file, bytes),
    delete: async (file) => void kept.delete(file),
    files: async () => [...kept.keys()],
  };
}

const STORE = 'recordings';

/** A game's sound files in this browser, or undefined where there is no IndexedDB. */
export function browserRecordings(game: string): RecordingStore | undefined {
  if (typeof indexedDB === 'undefined') return undefined;
  let opened: Promise<IDBDatabase> | null = null;
  const open = () =>
    (opened ??= new Promise<IDBDatabase>((resolve, reject) => {
      const request = indexedDB.open(`${game}/sound-desk`, 1);
      request.onupgradeneeded = () => request.result.createObjectStore(STORE);
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error ?? new Error('the browser would not open its store'));
    }));
  const run = async <T>(mode: IDBTransactionMode, ask: (store: IDBObjectStore) => IDBRequest<T>): Promise<T> => {
    const db = await open();
    return new Promise<T>((resolve, reject) => {
      const request = ask(db.transaction(STORE, mode).objectStore(STORE));
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error ?? new Error('the browser would not keep the file'));
    });
  };
  return {
    get: async (file) => {
      const kept = await run<unknown>('readonly', (s) => s.get(file));
      return kept instanceof Uint8Array ? kept : kept instanceof ArrayBuffer ? new Uint8Array(kept) : undefined;
    },
    put: async (file, bytes) => void (await run('readwrite', (s) => s.put(bytes, file))),
    delete: async (file) => void (await run('readwrite', (s) => s.delete(file))),
    files: async () => (await run('readonly', (s) => s.getAllKeys())).map(String),
  };
}

/** A file's SHA-256 in hex, or undefined where the browser won't work one out (a page not served securely). */
export async function sha256(bytes: Uint8Array): Promise<string | undefined> {
  try {
    const digest = await crypto.subtle.digest('SHA-256', bytes as Uint8Array<ArrayBuffer>);
    return [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, '0')).join('');
  } catch {
    return undefined;
  }
}

/** A sound file's name as a name for its recording in a piece: `Low Drone v2.wav` is `lowDroneV2`. */
export function recordingName(file: string, taken: (name: string) => boolean): string {
  const words = file.replace(/\.[^.]+$/, '').split(/[^A-Za-z\d]+/).filter(Boolean);
  const base = words.map((w, i) => (i ? w.charAt(0).toUpperCase() + w.slice(1) : w.charAt(0).toLowerCase() + w.slice(1))).join('') || 'recording';
  let name = /^\d/.test(base) ? `r${base}` : base;
  for (let n = 2; taken(name); n++) name = `${base}${n}`;
  return name;
}
