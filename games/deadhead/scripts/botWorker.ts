// A worker for scripts/botPool.ts: plays the seeds it is sent, one at a time, and posts each run back.

import { parentPort } from 'node:worker_threads';
import { playBot, type BotOptions } from '../src/tools/bot.ts';

parentPort!.on('message', (m: { i: number; seed: string; o: BotOptions }) => {
  parentPort!.postMessage({ i: m.i, run: playBot(m.seed, m.o) });
});
