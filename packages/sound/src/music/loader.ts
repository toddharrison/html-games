// A piece's recordings' sound files, fetched and decoded the first time each is wanted, so the music
// never waits for one (docs/FEATURES.md §21). Hand `sound` to `MusicPlayer`'s `recordings` as it is:
// the player asks every bar, so a file that arrives late joins on the next bar line, in step, and one
// that never arrives is left out while the rest plays. Only what is asked for is fetched: the files of
// the piece playing, never a whole game's at load.
//
// The game says where the bytes come from (its assets, a desk's store); this knows no game. No timers,
// no dice.

export type RecordingState = 'loading' | 'ready' | 'failed';

export interface RecordingLoader {
  /** The file's decoded sound, or undefined while it is loading, if it failed, or before it is first asked for (which starts it). */
  sound(file: string): AudioBuffer | undefined;
  /** Where the file is: undefined if it has never been asked for. */
  state(file: string): RecordingState | undefined;
  /** Starts what isn't started, and resolves once each is ready or has failed (it never rejects): for an offline render that must have its sounds before bar 1. */
  ready(files: Iterable<string>): Promise<void>;
}

/**
 * A loader that decodes on `ctx`. `bytes` gives a file's bytes, or undefined where there is none;
 * `failed` is told once a file that can't be had or decoded, and why. A file is tried once: one that
 * failed stays failed, and nothing is ever thrown to whoever asks.
 */
export function recordingLoader(
  ctx: BaseAudioContext,
  bytes: (file: string) => Promise<ArrayBuffer | Uint8Array | undefined>,
  failed?: (file: string, why: string) => void,
): RecordingLoader {
  type Kept = { state: RecordingState; sound?: AudioBuffer; done: Promise<void> };
  const kept = new Map<string, Kept>();
  const fail = (file: string, why: string) => {
    try {
      failed?.(file, why);
    } catch {
      // Whatever the listener does wrong, the music plays on.
    }
  };
  const start = (file: string) => {
    const had = kept.get(file);
    if (had) return had;
    const k: Kept = { state: 'loading', done: Promise.resolve() };
    kept.set(file, k);
    k.done = (async () => {
      let got: ArrayBuffer | Uint8Array | undefined;
      try {
        got = await bytes(file);
      } catch (err) {
        k.state = 'failed';
        return fail(file, `it could not be fetched (${(err as Error)?.message ?? String(err)})`);
      }
      if (!got) {
        k.state = 'failed';
        return fail(file, 'there is no such file');
      }
      try {
        // A copy: decoding takes the bytes it is given away, and a view may be of a larger buffer.
        k.sound = await ctx.decodeAudioData((got instanceof Uint8Array ? got : new Uint8Array(got)).slice().buffer);
        k.state = 'ready';
      } catch (err) {
        k.state = 'failed';
        fail(file, `it could not be decoded (${(err as Error)?.message ?? String(err)})`);
      }
    })();
    return k;
  };
  return {
    sound: (file) => start(file).sound,
    state: (file) => kept.get(file)?.state,
    ready: async (files) => void (await Promise.all([...files].map((f) => start(f).done))),
  };
}
