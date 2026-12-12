// The bot's runs in parallel (SPEC 18.9; Deadhead's scripts/botPool.ts): `node:worker_threads`, one run at a time to
// each worker, results put back in the order asked. Each run is a pure function of its seed and options, so the runs
// are the ones a serial loop gives, state hash for state hash (`npm run bot -- --check` proves it on every pinned
// seed; tests/bot.test.ts on two short ones).

import { availableParallelism } from 'node:os';
import { Worker } from 'node:worker_threads';
import type { BotOptions, BotRun } from '../src/tools/bot.ts';

/** One run to play: a seed and how. */
export interface BotJob {
  seed: string;
  o: BotOptions;
}

/** Workers by default: the cores, at most 8. */
export function defaultThreads(): number {
  return Math.max(1, Math.min(8, availableParallelism()));
}

/** Play each job on `threads` workers; `done` hears each run as it finishes. Runs come back in the jobs' order. */
export async function playBots(jobs: BotJob[], threads = defaultThreads(), done: (r: BotRun, i: number) => void = () => {}): Promise<BotRun[]> {
  const runs: BotRun[] = new Array(jobs.length);
  let next = 0;
  const one = (w: Worker): Promise<void> =>
    new Promise((ok, fail) => {
      const go = () => {
        if (next >= jobs.length) {
          w.off('message', got);
          w.off('error', fail);
          ok();
          return;
        }
        const i = next++;
        w.postMessage({ i, job: jobs[i] });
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
  const n = Math.max(1, Math.min(threads, jobs.length));
  const workers = Array.from({ length: n }, () => new Worker(new URL('./botWorker.ts', import.meta.url)));
  try {
    await Promise.all(workers.map(one));
  } finally {
    await Promise.all(workers.map((w) => w.terminate()));
  }
  return runs;
}
