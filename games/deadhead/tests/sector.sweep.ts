// The sector sweep (SPEC 17.6), run by hand with `npm run sweep`: 1,000 sectors on the default form (set
// SWEEP_COUNT for fewer, SWEEP_FORM=all to cycle through every size, temper, length, and start), every
// check, and the spread of what they hold against SPEC 5.2.7's scale. Too slow for `npm test`. Slices of 25
// sectors run on worker threads (the cores, at most 8; SWEEP_THREADS=1 runs them in-process); each sector is
// a pure function of its seed and form, so the results are the same either way (only `ms` moves).

import { availableParallelism } from 'node:os';
import { Worker } from 'node:worker_threads';
import { describe, expect, it } from 'vitest';
import { sweepSlice, type SweepSlice } from './sweepOne.ts';

const COUNT = Number(process.env.SWEEP_COUNT ?? 1000);
const ALL = process.env.SWEEP_FORM === 'all';
const THREADS = Number(process.env.SWEEP_THREADS ?? Math.max(1, Math.min(8, availableParallelism())));
const SLICE = 25;

async function sweep(): Promise<SweepSlice[]> {
  const slices: { from: number; to: number }[] = [];
  for (let k = 0; k < COUNT; k += SLICE) slices.push({ from: k, to: Math.min(COUNT, k + SLICE) });
  if (THREADS <= 1) return slices.map((x) => sweepSlice(x.from, x.to, ALL));
  const out: SweepSlice[] = new Array(slices.length);
  let next = 0;
  const workers = Array.from({ length: Math.min(THREADS, slices.length) }, () => new Worker(new URL('./sweepWorker.ts', import.meta.url)));
  try {
    await Promise.all(
      workers.map(
        (w) =>
          new Promise<void>((ok, fail) => {
            let at = -1;
            const go = () => {
              if (next >= slices.length) return ok();
              at = next++;
              w.postMessage({ ...slices[at]!, all: ALL });
            };
            w.on('message', (r: SweepSlice) => {
              out[at] = r;
              go();
            });
            w.on('error', fail);
            go();
          }),
      ),
    );
  } finally {
    await Promise.all(workers.map((w) => w.terminate()));
  }
  return out;
}

describe('sector sweep', () => {
  it(`${COUNT} sectors all pass`, async () => {
    const t0 = performance.now();
    const slices = await sweep();
    const failed = slices.flatMap((x) => x.failed).sort((a, b) => a.k - b.k).map((x) => x.why);
    const retries: Record<string, number> = {};
    const spread: Record<string, number[]> = {};
    for (const x of slices) {
      for (const [k, n] of Object.entries(x.retries)) retries[k] = (retries[k] ?? 0) + n;
      for (const [k, v] of Object.entries(x.spread)) (spread[k] ??= []).push(...v);
    }
    console.log(`${COUNT} sectors in ${((performance.now() - t0) / 1000).toFixed(1)} s on ${THREADS} thread(s)${ALL ? ' (every form)' : ' (default form)'}.`);
    for (const [k, v] of Object.entries(spread)) {
      v.sort((a, b) => a - b);
      const at = (q: number) => v[Math.min(v.length - 1, Math.floor(v.length * q))]!;
      console.log(`  ${k.padEnd(14)} min ${v[0]}  10% ${at(0.1)}  median ${at(0.5)}  90% ${at(0.9)}  max ${v[v.length - 1]}`);
    }
    for (const [why, n] of Object.entries(retries).sort((a, b) => b[1] - a[1] || (a[0] < b[0] ? -1 : 1))) console.log(`  remade ${n}x: ${why}`);
    for (const f of failed.slice(0, 20)) console.log(`  FAILED ${f}`);
    expect(failed).toEqual([]);
  });
});
