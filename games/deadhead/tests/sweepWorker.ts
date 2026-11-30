// A worker for the sector sweep (tests/sector.sweep.ts): runs the slices it is sent and posts each back.

import { parentPort } from 'node:worker_threads';
import { sweepSlice } from './sweepOne.ts';

parentPort!.on('message', (m: { from: number; to: number; all: boolean }) => {
  parentPort!.postMessage(sweepSlice(m.from, m.to, m.all));
});
