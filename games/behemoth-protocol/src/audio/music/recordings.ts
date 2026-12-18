import { recordingLoader, type RecordingLoader } from '@html-games/sound/music';
import type { Piece } from './score';

/**
 * The sound files the shipped pieces' recordings play (FEATURES §13 "The composer's first revisions"), by the `file`
 * a score's `Recording` names: the composer's wind loops, as he sent them, in `assets/music/`.
 *
 * Each is a URL, not an import: the build copies the file beside its scripts under a hashed name and the
 * URL follows it wherever the site is served from (the dev server, `dist/`, the public subpath), and a
 * Node script can read the table without a bundler. Nothing is fetched until a piece that plays it starts.
 */
export const RECORDING_FILES: Record<string, URL> = {
  'Behemoth Whiteout WIND LOOP.mp3': new URL('../../../assets/music/whiteout-wind.mp3', import.meta.url),
  'Behemoth Mirage Wind LOOP.mp3': new URL('../../../assets/music/mirage-wind.mp3', import.meta.url),
  'Behemoth Ashes Wind LOOP.mp3': new URL('../../../assets/music/ashes-wind.mp3', import.meta.url),
};

/** A shipped file's bytes, fetched; undefined if the game has no file of that name. Rejects if the fetch fails. */
export async function shippedRecording(file: string): Promise<ArrayBuffer | undefined> {
  const url = RECORDING_FILES[file];
  if (!url) return undefined;
  const res = await fetch(url);
  if (!res.ok) throw new Error(`${res.status} ${res.statusText}`);
  return res.arrayBuffer();
}

/** The sound files a piece's recordings play. */
export const recordingFiles = (piece: Pick<Piece, 'recordings'>): string[] => Object.values(piece.recordings ?? {}).map((r) => r.file);

/**
 * A battle's recordings: the piece's files, fetched and decoded from now (its music is starting), and
 * no other's. The music doesn't wait: each joins on a bar line once it is decoded. One that can't be
 * had or decoded is left out and said in the browser's console, never to the player.
 */
export function pieceRecordings(ctx: BaseAudioContext, piece: Pick<Piece, 'recordings'>, bytes: (file: string) => Promise<ArrayBuffer | Uint8Array | undefined> = shippedRecording): RecordingLoader {
  const loader = recordingLoader(ctx, bytes, (file, why) => console.warn(`The music plays without ${file}: ${why}.`));
  void loader.ready(recordingFiles(piece));
  return loader;
}

/**
 * For the debug overlay: each of the piece's recordings, `REC` and where it is: `PLAYING` (decoded and
 * in this bar), `READY` (decoded, out this bar), `LOADING`, or `FAILED`. Empty for a piece with none.
 */
export function recordingStatus(piece: Pick<Piece, 'recordings'>, loader: RecordingLoader, layers: readonly string[]): string {
  return Object.entries(piece.recordings ?? {})
    .map(([id, { file }]) => {
      const state = loader.state(file);
      return ` REC ${state === 'ready' ? (layers.includes(id) ? 'PLAYING' : 'READY') : state === 'failed' ? 'FAILED' : 'LOADING'}`;
    })
    .join('');
}
