import { afterEach, describe, expect, it, vi } from 'vitest';
import { memoryRecordings } from '@html-games/sound/desk';
import { recordingFiles, RECORDING_FILES } from '../../src/audio/music/recordings';
import { ADVANCE, SCORES, WHITEOUT } from '../../src/audio/music/scores';

const basename = (path: string) => path.slice(path.lastIndexOf('/') + 1);
/** The sound files in the game's assets (only their names: nothing is loaded). */
const ASSETS = Object.keys(import.meta.glob('../../assets/music/*')).map(basename);
const WIND = 'Behemoth Whiteout WIND LOOP.mp3';

/** A context that decodes any bytes but those starting with 0 into a "sound" of a second a thousand bytes. */
const decoder = () =>
  ({
    decodeAudioData: async (bytes: ArrayBuffer) => {
      if (new Uint8Array(bytes)[0] === 0) throw new Error('Unable to decode audio data');
      return { duration: bytes.byteLength / 1000 } as AudioBuffer;
    },
  }) as unknown as BaseAudioContext;

/** `fetch` stubbed: what it was asked for (the file's name), answering each with `answer`. */
function stubFetch(answer: (name: string) => Response | Promise<Response> = () => new Response(new Uint8Array(2000).fill(7))) {
  const asked: string[] = [];
  vi.stubGlobal('fetch', async (url: URL | string) => {
    const name = basename(new URL(String(url), 'file:///').pathname);
    asked.push(name);
    return answer(name);
  });
  return asked;
}

/** The game's modules afresh (the desk's problems are kept by its module), with nothing asked of `fetch` yet. */
async function game() {
  vi.resetModules();
  const asked = stubFetch();
  return { asked, recordings: await import('../../src/audio/music/recordings'), desk: await import('../../src/audio/deskSession') };
}

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("the shipped recordings' files (audio/music/recordings.ts)", () => {
  it('has a file in the assets for every recording a shipped piece plays, and no file no piece plays', () => {
    const files = SCORES.flatMap(({ piece }) => recordingFiles(piece));
    expect(files).toHaveLength(3);
    expect(Object.keys(RECORDING_FILES).sort()).toEqual([...files].sort());
    expect(files.map((file) => basename(RECORDING_FILES[file]!.pathname)).sort()).toEqual([...ASSETS].sort());
  });
});

describe("a battle's recordings (pieceRecordings)", () => {
  it('asks for nothing before the music starts, then only for the playing piece\'s files', async () => {
    const { asked, recordings } = await game();
    expect(asked).toEqual([]);
    recordings.pieceRecordings(decoder(), ADVANCE);
    expect(asked).toEqual([]);
    const loader = recordings.pieceRecordings(decoder(), WHITEOUT);
    await loader.ready([WIND]);
    expect(asked).toEqual(['whiteout-wind.mp3']);
    expect(loader.state(WIND)).toBe('ready');
    expect(loader.sound(WIND)).toMatchObject({ duration: 2 });
    expect(asked).toEqual(['whiteout-wind.mp3']);
  });

  it('says on the debug line whether the wind is loading, playing, ready but out this bar, or failed', async () => {
    const { recordings } = await game();
    let arrive!: (r: Response) => void;
    stubFetch(() => new Promise<Response>((r) => (arrive = r)));
    const loader = recordings.pieceRecordings(decoder(), WHITEOUT);
    const id = Object.keys(WHITEOUT.recordings!)[0]!;
    expect(recordings.recordingStatus(WHITEOUT, loader, [id])).toBe(' REC LOADING');
    arrive(new Response(new Uint8Array(1000).fill(7)));
    await loader.ready([WIND]);
    expect(recordings.recordingStatus(WHITEOUT, loader, ['pulse', id])).toBe(' REC PLAYING');
    expect(recordings.recordingStatus(WHITEOUT, loader, ['pulse'])).toBe(' REC READY');
    expect(recordings.recordingStatus(ADVANCE, loader, ['pulse'])).toBe('');
  });

  for (const [what, answer] of [
    ['a fetch that fails', () => Promise.reject(new TypeError('Failed to fetch'))],
    ['a file the server has not got', () => new Response('Not Found', { status: 404, statusText: 'Not Found' })],
    ['bytes that will not decode', () => new Response(new Uint8Array(500))],
  ] as const) {
    it(`leaves the music without the wind, and the player shown nothing, after ${what}`, async () => {
      const { recordings } = await game();
      stubFetch(answer);
      const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
      const loader = recordings.pieceRecordings(decoder(), WHITEOUT);
      await loader.ready([WIND]);
      // What the player hands the music each bar: nothing, so the recording is left out and the rest plays.
      expect(loader.sound(WIND)).toBeUndefined();
      expect(loader.state(WIND)).toBe('failed');
      // Said in the console and on the debug line, once, and not tried again.
      expect(warn).toHaveBeenCalledTimes(1);
      expect(String(warn.mock.calls[0]![0])).toContain(WIND);
      expect(recordings.recordingStatus(WHITEOUT, loader, Object.keys(WHITEOUT.recordings!))).toBe(' REC FAILED');
    });
  }
});

describe("a ?desk battle's recordings (deskRecordingBytes)", () => {
  it("plays the desk's kept file of a name over the shipped one, and the shipped one when the desk has none", async () => {
    const { asked, desk } = await game();
    const store = memoryRecordings();
    const take = new Uint8Array(3000).fill(9);
    await store.put(WIND, take);
    expect(await desk.deskRecordingBytes(store)(WIND)).toBe(take);
    expect(asked).toEqual([]);
    const shipped = await desk.deskRecordingBytes(memoryRecordings())(WIND);
    expect(shipped?.byteLength).toBe(2000);
    expect(asked).toEqual(['whiteout-wind.mp3']);
    // A browser with no store for the desk plays the shipped file too.
    expect((await desk.deskRecordingBytes(undefined)(WIND))?.byteLength).toBe(2000);
    expect(desk.deskProblems()).toEqual([]);
  });

  it("says a session's file that is neither kept nor shipped is not used, and plays on without it", async () => {
    const { asked, desk } = await game();
    expect(await desk.deskRecordingBytes(memoryRecordings())('Low Drone v2.wav')).toBeUndefined();
    expect(asked).toEqual([]);
    expect(desk.deskProblems()).toEqual(["recording Low Drone v2.wav is not in this browser, or can't be played"]);
  });
});
