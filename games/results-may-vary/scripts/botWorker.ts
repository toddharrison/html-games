// A worker for scripts/botPool.ts: plays the runs it is sent, one at a time, and posts each back.

import { parentPort } from 'node:worker_threads';
import { playBot } from '../src/tools/bot.ts';
import type { BotJob } from './botPool.ts';

parentPort!.on('message', (m: { i: number; job: BotJob }) => {
  parentPort!.postMessage({ i: m.i, run: playBot(m.job.seed, m.job.o) });
});
