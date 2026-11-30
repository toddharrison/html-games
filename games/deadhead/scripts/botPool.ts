// The bot's seeds in parallel (SPEC 17.7, the playtest kit): `node:worker_threads`, one seed at a time to each
// worker, results put back in seed order. Each run is a pure function of its seed and options, so the runs
// are the ones a serial loop gives, state hash for state hash (`npm run bot -- --check` proves it on the
// seeds asked for; tests/botPool.test.ts on a few short ones).

import { availableParallelism } from 'node:os';
import { Worker } from 'node:worker_threads';
import type { BotOptions, BotRun } from '../src/tools/bot.ts';

/** Workers by default: the cores, at most 8. */
export function defaultThreads(): number {
  return Math.max(1, Math.min(8, availableParallelism()));
}

/** Play each seed with the bot on `threads` workers; `done` hears each run as it finishes. Runs come back in seed order. */
export async function playBots(seeds: string[], o: BotOptions, threads = defaultThreads(), done: (r: BotRun, i: number) => void = () => {}): Promise<BotRun[]> {
  const runs: BotRun[] = new Array(seeds.length);
  let next = 0;
  const one = (w: Worker): Promise<void> =>
    new Promise((ok, fail) => {
      const go = () => {
        if (next >= seeds.length) {
          w.off('message', got);
          w.off('error', fail);
          ok();
          return;
        }
        const i = next++;
        w.postMessage({ i, seed: seeds[i], o });
      };
      const got = (m: { i: number; run: BotRun }) => {
        runs[m.i] = m.run;
        done(m.run, m.i);
        go();
      };
      w.on('message', got);
      w.on('error', fail);
      go();
    });
  const n = Math.max(1, Math.min(threads, seeds.length));
  const workers = Array.from({ length: n }, () => new Worker(new URL('./botWorker.ts', import.meta.url)));
  try {
    await Promise.all(workers.map(one));
  } finally {
    await Promise.all(workers.map((w) => w.terminate()));
  }
  return runs;
}
