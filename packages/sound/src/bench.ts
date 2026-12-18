// What a game's sound costs, measured by rendering it offline and timing the render. Stepped as the game
// steps it (offline.ts), a render does the work the game does live: the audio thread's (every node of the
// graph, every sample) and the main thread's (building each sound's nodes, moving the loops' parameters).
//
// The two are reported apart, per second of sound, because they land in different places live: the audio
// thread's share is what can make sound crackle, the main thread's comes out of the frame.
// A render uses one core and so does a browser's audio thread, so "10 %" means a tenth of one core.
//
// What it can't see: a live context's output latency, a slow device, or other tabs. Read the numbers
// against each other (before and after a change, one scene against another), not as a promise.

import { everyStep, ranFrom, stopwatch, type Stopwatch } from './offline.ts';

/** One render's times. */
export interface BenchRun {
  /** Building the graph before any sound plays (ms): generating noise, decoding recordings. The hitch on the first click. */
  setupMs: number;
  /** The whole render (ms). */
  renderMs: number;
  /** Of that, the code the render paused for (ms). */
  controlMs: number;
  /** How many times it paused. */
  pauses: number;
  /** The audio thread's share of one core over the render's busiest tenth of a second (`peakShare`). */
  peak?: number;
}

export interface BenchResult {
  name: string;
  /** Seconds of sound rendered. */
  seconds: number;
  runs: number;
  /** The middle run's times (ms). */
  setupMs: number;
  renderMs: number;
  /** The audio thread's work, as a share of real time on one core (0.1: a tenth of a core). */
  dsp: number;
  /** The main thread's work, in ms per second of sound. */
  control: number;
  /**
   * The audio thread's share of one core over the busiest tenth of a second (the middle run's). A live
   * context has to finish every few milliseconds of sound in time, so it's the busy moments, not the
   * average, that crackle on a slower machine.
   */
  peak?: number;
  /** Anything else worth a column (sounds dropped, voices at once). */
  note?: string;
}

export function median(xs: readonly number[]): number {
  if (!xs.length) return 0;
  const s = [...xs].sort((a, b) => a - b);
  const mid = s.length >> 1;
  return s.length % 2 ? s[mid]! : (s[mid - 1]! + s[mid]!) / 2;
}

/**
 * The middle of several runs. `pauseMs` is what one pause of a render costs by itself (`pauseCost`): it
 * is neither thread's work, so it comes off.
 */
export function summarize(name: string, seconds: number, runs: readonly BenchRun[], pauseMs = 0, note?: string): BenchResult {
  const dspMs = median(runs.map((r) => Math.max(0, r.renderMs - r.controlMs - r.pauses * pauseMs)));
  return {
    name,
    seconds,
    runs: runs.length,
    setupMs: median(runs.map((r) => r.setupMs)),
    renderMs: median(runs.map((r) => r.renderMs)),
    dsp: dspMs / (seconds * 1000),
    control: median(runs.map((r) => r.controlMs)) / seconds,
    ...(runs.some((r) => r.peak !== undefined) ? { peak: median(runs.map((r) => r.peak ?? 0)) } : {}),
    ...(note === undefined ? {} : { note }),
  };
}

/**
 * The audio thread's share of one core over the busiest `window` seconds of a render, from the stretches
 * it ran between pauses (`Stopwatch.chunks`). Each stretch's time includes the hop of its pause, which is
 * neither thread's work: `pauseMs` comes off each. A window is whole stretches, at least `window` long.
 */
export function peakShare(chunks: readonly { frames: number; ms: number }[], rate: number, pauseMs = 0, window = 0.1): number {
  let worst = 0;
  let lo = 0;
  let frames = 0;
  let ms = 0;
  for (const c of chunks) {
    frames += c.frames;
    ms += Math.max(0, c.ms - pauseMs);
    // Drop stretches from the front while what's left is still a whole window.
    while (lo < chunks.length && frames - chunks[lo]!.frames >= window * rate) {
      frames -= chunks[lo]!.frames;
      ms -= Math.max(0, chunks[lo]!.ms - pauseMs);
      lo++;
    }
    if (frames >= window * rate) worst = Math.max(worst, ms / ((frames / rate) * 1000));
  }
  return worst;
}

/** What pausing a render and starting it again costs (ms), measured on an empty one. Browser only. */
export async function pauseCost(): Promise<number> {
  const rate = 44100;
  const once = async () => {
    const ctx = new OfflineAudioContext(1, rate * 2, rate);
    const watch = stopwatch();
    everyStep(ctx, 512 / rate, () => undefined, { watch });
    const began = performance.now();
    await ctx.startRendering();
    return (performance.now() - began) / Math.max(1, watch.pauses);
  };
  return median([await once(), await once(), await once()]);
}

/**
 * Times a render the caller has staged: `make` builds the graph on the context and sets its steps going
 * (`everyStep` with the stopwatch it's given), and may return a function that says something about the
 * run afterwards. `rate`: the render's sample rate (44.1 kHz unless given), for what a context at a lower
 * one would cost. Browser only.
 */
export async function bench(
  name: string,
  seconds: number,
  make: (ctx: OfflineAudioContext, watch: Stopwatch) => void | (() => string) | Promise<void | (() => string)>,
  o: { runs?: number; pauseMs?: number; rate?: number } = {},
): Promise<BenchResult> {
  const rate = o.rate ?? 44100;
  const runs: BenchRun[] = [];
  let note: string | undefined;
  for (let k = 0; k < (o.runs ?? 3); k++) {
    const ctx = new OfflineAudioContext(2, Math.ceil(seconds * rate), rate);
    const watch = stopwatch();
    watch.chunks = [];
    const began = performance.now();
    const after = await make(ctx, watch);
    const built = performance.now();
    // Whatever ran at the start, before the render, was setting up.
    watch.ms = 0;
    ranFrom(watch, 0);
    await ctx.startRendering();
    const peak = peakShare(watch.chunks, rate, o.pauseMs ?? 0);
    runs.push({ setupMs: built - began, renderMs: performance.now() - built, controlMs: watch.ms, pauses: watch.pauses, peak });
    note = after ? after() : undefined;
  }
  return summarize(name, seconds, runs, o.pauseMs ?? 0, note);
}

/** A table: a heading, then a row for each. */
export function benchLines(results: readonly BenchResult[]): string[] {
  const wide = Math.max(8, ...results.map((r) => r.name.length));
  const row = (name: string, seconds: string, setup: string, dsp: string, peak: string, control: string, note = '') =>
    `${name.padEnd(wide)}  ${seconds.padStart(7)}  ${setup.padStart(8)}  ${dsp.padStart(12)}  ${peak.padStart(13)}  ${control.padStart(11)}${note ? `  ${note}` : ''}`;
  return [
    row('scene', 'sound s', 'setup ms', 'audio thread', 'busiest 0.1 s', 'main thread'),
    ...results.map((r) => row(r.name, String(r.seconds), r.setupMs.toFixed(0), `${(r.dsp * 100).toFixed(1)} %`, r.peak === undefined ? '' : `${(r.peak * 100).toFixed(1)} %`, `${r.control.toFixed(1)} ms/s`, r.note)),
  ];
}
