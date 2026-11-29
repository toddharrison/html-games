import { describe, expect, it } from 'vitest';
import { everyStep, pauseAt, quantumFrame, stopwatch, QUANTUM } from '../src/offline.ts';

/** An offline context's pausing, by hand: `run` renders, stopping at each pause in turn as a browser does. */
function fakeContext(seconds: number, rate = 44100) {
  const pauses = new Map<number, () => void>();
  const log: string[] = [];
  let paused = false;
  const ctx = {
    sampleRate: rate,
    length: Math.ceil(seconds * rate),
    currentTime: 0,
    suspend(t: number) {
      const frame = Math.round(t * rate);
      if (frame % QUANTUM) throw new Error(`pause at ${frame} is not on a render quantum`);
      if (pauses.has(frame)) return Promise.reject(new Error(`two pauses at ${frame}`));
      return new Promise<void>((ok) => pauses.set(frame, ok));
    },
    resume() {
      paused = false;
      log.push(`resume ${Math.round(ctx.currentTime * rate)}`);
      return Promise.resolve();
    },
  };
  const run = async () => {
    for (const frame of [...pauses.keys()].sort((a, b) => a - b)) {
      ctx.currentTime = frame / rate;
      paused = true;
      pauses.get(frame)!();
      await new Promise((r) => setTimeout(r));
      if (paused) throw new Error(`the render was left paused at ${frame}`);
    }
  };
  return { ctx: ctx as unknown as OfflineAudioContext, log, run, frames: () => [...pauses.keys()].sort((a, b) => a - b) };
}

describe('quantumFrame', () => {
  it('moves a time on to the next render quantum, as the browser does', () => {
    expect(quantumFrame(0, 44100)).toBe(0);
    expect(quantumFrame(-1, 44100)).toBe(0);
    expect(quantumFrame(1 / 30, 44100)).toBe(1536);
    expect(quantumFrame(1 / 44100, 44100)).toBe(128);
  });

  it('leaves a time already on one where it is, whatever the division did to it', () => {
    for (const rate of [44100, 48000]) for (let k = 1; k < 4000; k += 7) expect(quantumFrame((k * QUANTUM) / rate, rate)).toBe(k * QUANTUM);
  });
});

describe('pauseAt', () => {
  it('runs at once at the start, and pauses the render for the rest', async () => {
    const f = fakeContext(1);
    const seen: string[] = [];
    const watch = stopwatch();
    pauseAt(f.ctx, 0, () => seen.push('start'), watch);
    expect(seen).toEqual(['start']);
    pauseAt(f.ctx, 0.5, () => seen.push(`at ${f.ctx.currentTime.toFixed(3)}`), watch);
    expect(seen).toEqual(['start']);
    await f.run();
    expect(seen).toEqual(['start', 'at 0.502']);
    expect(f.log).toEqual([`resume ${quantumFrame(0.5, 44100)}`]);
    expect(watch.pauses).toBe(1);
    expect(watch.ms).toBeGreaterThanOrEqual(0);
  });

  it('shares one pause between everything due on the same quantum, in the order asked', async () => {
    const f = fakeContext(1);
    const seen: number[] = [];
    const watch = stopwatch();
    pauseAt(f.ctx, 0.25, () => seen.push(1), watch);
    pauseAt(f.ctx, 0.25 + 1e-5, () => seen.push(2), watch);
    pauseAt(f.ctx, 0.25, () => seen.push(3), watch);
    expect(f.frames()).toHaveLength(1);
    await f.run();
    expect(seen).toEqual([1, 2, 3]);
    expect(f.log).toHaveLength(1);
    expect(watch.pauses).toBe(1);
  });

  it('lets the render go on when what it ran threw', async () => {
    const f = fakeContext(1);
    const caught: unknown[] = [];
    const seen: string[] = [];
    const catcher = (e: unknown) => caught.push(e);
    process.on('unhandledRejection', catcher);
    try {
      pauseAt(f.ctx, 0.25, () => {
        throw new Error('a bad recipe');
      });
      pauseAt(f.ctx, 0.5, () => seen.push('later'));
      await f.run();
      await new Promise((r) => setTimeout(r));
    } finally {
      process.off('unhandledRejection', catcher);
    }
    expect(seen).toEqual(['later']);
    expect(f.log).toHaveLength(2);
    expect(String(caught[0])).toContain('a bad recipe');
  });
});

describe('everyStep', () => {
  it('steps through the render a whole number of quanta at a time, from one step in to one short of the end', async () => {
    const f = fakeContext(1);
    const seen: [number, number][] = [];
    everyStep(f.ctx, (QUANTUM * 16) / 44100, (t, dt) => seen.push([Math.round(t * 44100), Math.round(dt * 44100)]));
    await f.run();
    const step = QUANTUM * 16;
    expect(seen[0]).toEqual([step, step]);
    expect(seen.every(([t], i) => t === (i + 1) * step)).toBe(true);
    expect(seen.at(-1)![0]).toBeLessThan(44100 - step);
    expect(seen.at(-1)![0]).toBeGreaterThanOrEqual(44100 - 2 * step);
  });

  it('can start at the very beginning, and counts what it ran', async () => {
    const f = fakeContext(0.5);
    const times: number[] = [];
    const watch = stopwatch();
    everyStep(f.ctx, 1 / 30, (t) => times.push(t), { from: 0, watch });
    expect(times).toEqual([0]);
    await f.run();
    expect(times[1]).toBeCloseTo(1536 / 44100, 9);
    expect(watch.pauses).toBe(times.length - 1);
    expect(times.length).toBeGreaterThan(10);
  });

  it('never steps by less than a quantum', async () => {
    const f = fakeContext(0.05);
    const times: number[] = [];
    everyStep(f.ctx, 0, (t) => times.push(t));
    await f.run();
    expect(times[0]).toBeCloseTo(QUANTUM / 44100, 9);
    expect(times[1]).toBeCloseTo((2 * QUANTUM) / 44100, 9);
  });
});
