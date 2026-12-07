// A worker for scripts/repin.ts: asks a pin's rule of the seeds it is sent, one at a time.

import { parentPort } from 'node:worker_threads';
import { PIN_RULES } from '../src/tools/pinRules.ts';
import type { Pin } from '../src/tools/pins.ts';

parentPort!.on('message', (m: { i: number; pin: Pin; seed: string }) => {
  let why: string | null;
  try {
    why = PIN_RULES[m.pin].holds(m.seed);
  } catch (e) {
    why = (e as Error).message;
  }
  parentPort!.postMessage({ i: m.i, why });
});
