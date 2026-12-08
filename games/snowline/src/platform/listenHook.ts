// For `npm run listen` (scripts/listen.mjs), in debug only: render what the kid hears now, held still,
// offline into a 16-bit stereo WAV, returned as base64 with what the simulation says is heard. Or render a
// hearing made up by hand (`given`: one sound on its own, `--solo`), with the knobs in `TUNE` set as asked.
// And for `npm run bench:sound` (scripts/bench-sound.mjs): render a hearing a few times over and say what
// it cost; and render a scene that changes with held sounds resting and never resting, and say how the
// two differ.

import { encodeWav, pauseCost, rmsDb, soundStats, summarize, toBase64, type BenchResult, type BenchRun } from '@html-games/sound';
import { hear, type Hearing } from '../sim/hearing.ts';
import { listenLines } from '../sim/listen.ts';
import type { SimEvent } from '../sim/state.ts';
import { Sound } from './audio.ts';
import type { Session } from './session.ts';
import { TUNE } from './tune.ts';

type Events = { at: number; e: SimEvent }[];
/** A hearing held throughout, or one after another: each from its time on. */
type Given = Hearing | { at: number; h: Hearing }[];

const channels = (buf: AudioBuffer): Float32Array[] => [...Array(buf.numberOfChannels).keys()].map((c) => buf.getChannelData(c));
const wav = (buf: AudioBuffer): string => toBase64(encodeWav(channels(buf), buf.sampleRate));
const heardAt = (given: Given): Hearing | ((t: number) => Hearing) => (Array.isArray(given) ? (t) => given.reduce((now, k) => (k.at <= t ? k : now), given[0]!).h : given);

/** Runs `fn` with knobs in `TUNE` set as asked, and puts them back. */
async function tuned<T>(tune: Partial<typeof TUNE>, fn: () => Promise<T>): Promise<T> {
  const was = { ...TUNE };
  Object.assign(TUNE, tune);
  try {
    return await fn();
  } finally {
    Object.assign(TUNE, was);
  }
}

export function installListenHook(session: () => Session | null): void {
  const hooks = window as unknown as { __snowlineListen: unknown; __snowlineSoundBench: unknown; __snowlineRestCheck: unknown };
  const state = () => {
    const s = session();
    if (!s) throw new Error('no run');
    return s;
  };
  hooks.__snowlineListen = (seconds: number, events: Events = [], given?: Given, tune: Partial<typeof TUNE> = {}) => {
    const s = state();
    const heard = given ?? hear(s.state, s.world);
    return tuned(tune, async () => ({ wav: wav(await Sound.render(s.state, heardAt(heard), seconds, events)), heard, lines: given ? [] : listenLines(s.state, s.world) }));
  };
  // What a hearing costs to play: `runs` renders of `seconds`, stepped as often as the app draws frames.
  let pauseMs: number | null = null;
  hooks.__snowlineSoundBench = async (name: string, seconds: number, given: Given, runs = 3, events: Events = []): Promise<BenchResult> => {
    const s = state();
    pauseMs ??= await pauseCost();
    const times: BenchRun[] = [];
    for (let k = 0; k < runs; k++) {
      const timing: BenchRun = { setupMs: 0, renderMs: 0, controlMs: 0, pauses: 0 };
      await Sound.render(s.state, heardAt(given), seconds, events, { step: 1 / 60, timing, pauseMs: pauseMs! });
      times.push(timing);
    }
    return summarize(name, seconds, times, pauseMs);
  };
  // Whether resting changes what's heard: the same scene with held sounds resting, and never resting.
  // For each stretch between `marks` (s): each render's level, the most any octave band's level differs
  // between them, and the level of the difference between them, sample by sample.
  hooks.__snowlineRestCheck = async (seconds: number, given: Given, marks: number[]) => {
    const s = state();
    // One after the other: the knob is read as each render builds its sounds.
    const render = (rest: boolean) => tuned({ rest }, async () => channels(await Sound.render(s.state, heardAt(given), seconds, [], { step: 1 / 60 })));
    const a = await render(true);
    const b = await render(false);
    const rate = 44100;
    const edges = [0, ...marks, seconds];
    return edges.slice(0, -1).map((from, k) => {
      const [i, j] = [Math.round(from * rate), Math.min(a[0]!.length, Math.round(edges[k + 1]! * rate))];
      const cut = (x: Float32Array[]) => ({ channels: x.map((d) => d.subarray(i, j)), rate });
      const apart = a.map((x, c) => x.subarray(i, j).map((v, n) => v - b[c]![i + n]!));
      const [ra, rb] = [soundStats(cut(a)).bands, soundStats(cut(b)).bands];
      // A band neither render has anything in (under -100 dB) is not a difference.
      const bands = Math.max(...ra.map((band, n) => (Math.max(band.level, rb[n]!.level) < -100 ? 0 : Math.abs(band.level - rb[n]!.level))));
      return { from, to: edges[k + 1]!, rested: rmsDb(a, i, j), awake: rmsDb(b, i, j), bands, apart: rmsDb(apart) };
    });
  };
}
