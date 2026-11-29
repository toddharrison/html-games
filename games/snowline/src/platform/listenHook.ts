// For `npm run listen` (scripts/listen.mjs), in debug only: render what the kid hears now, held still,
// offline into a 16-bit stereo WAV, returned as base64 with what the simulation says is heard. Or render a
// hearing made up by hand (`given`: one sound on its own, `--solo`), with the knobs in `TUNE` set as asked.
// And for `npm run bench:sound` (scripts/bench-sound.mjs): render a hearing a few times over and say what
// it cost.

import { encodeWav, pauseCost, summarize, toBase64, type BenchResult, type BenchRun } from '@html-games/sound';
import { hear, type Hearing } from '../sim/hearing.ts';
import { listenLines } from '../sim/listen.ts';
import type { SimEvent } from '../sim/state.ts';
import { Sound } from './audio.ts';
import type { Session } from './session.ts';
import { TUNE } from './tune.ts';

const wav = (buf: AudioBuffer): string => toBase64(encodeWav([...Array(buf.numberOfChannels).keys()].map((c) => buf.getChannelData(c)), buf.sampleRate));

export function installListenHook(session: () => Session | null): void {
  const hooks = window as unknown as { __snowlineListen: unknown; __snowlineSoundBench: unknown };
  hooks.__snowlineListen = async (seconds: number, events: { at: number; e: SimEvent }[] = [], given?: Hearing, tune: Partial<typeof TUNE> = {}) => {
    const s = session();
    if (!s) throw new Error('no run');
    const heard = given ?? hear(s.state, s.world);
    const was = { ...TUNE };
    Object.assign(TUNE, tune);
    try {
      const buf = await Sound.render(s.state, heard, seconds, events);
      return { wav: wav(buf), heard, lines: given ? [] : listenLines(s.state, s.world) };
    } finally {
      Object.assign(TUNE, was);
    }
  };
  // What a hearing costs to play: `runs` renders of `seconds`, stepped as often as the app draws frames.
  let pauseMs: number | null = null;
  hooks.__snowlineSoundBench = async (name: string, seconds: number, given: Hearing, runs = 3, events: { at: number; e: SimEvent }[] = []): Promise<BenchResult> => {
    const s = session();
    if (!s) throw new Error('no run');
    pauseMs ??= await pauseCost();
    const times: BenchRun[] = [];
    for (let k = 0; k < runs; k++) {
      const timing: BenchRun = { setupMs: 0, renderMs: 0, controlMs: 0, pauses: 0 };
      await Sound.render(s.state, given, seconds, events, { step: 1 / 60, timing });
      times.push(timing);
    }
    return summarize(name, seconds, times, pauseMs);
  };
}
