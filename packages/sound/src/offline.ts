// Driving a sound system through an offline render the way a game drives it live: the render pauses at
// each step, the game's own code runs (this frame's sounds, the loops' updates, the next bar of music),
// and the render goes on. Both games do this to render sound for listening and measuring.
//
// Why step, and not schedule everything up front: sound code plays at `ctx.currentTime`, as it does live;
// and a graph that holds every note of a piece from the start renders four times slower (each pending
// node is processed from the first sample), which is no measure of what the sound costs in a game.

/** The frames a browser renders at a time. A render can only pause on a multiple of it. */
export const QUANTUM = 128;

/** Counts the time spent in the code a render paused for, and the pauses. */
export interface Stopwatch {
  /** Milliseconds in the code that ran. */
  ms: number;
  /** Times the render stopped and started again (each costs a hop between threads). */
  pauses: number;
  /**
   * If given, each stretch the render ran between two pauses: how many frames, and how long it took (ms,
   * the hop included). The average hides the moments a slow machine can't keep up with: these show them.
   * Counted from `start` (the bench's moment before it renders).
   */
  chunks?: { frames: number; ms: number }[];
  /** When the render last went on, and from what frame. */
  ran?: { at: number; frame: number };
}

export const stopwatch = (): Stopwatch => ({ ms: 0, pauses: 0 });

/** Marks the render as going on from `frame` now: before it starts, and after each pause. */
export function ranFrom(watch: Stopwatch, frame: number): void {
  watch.ran = { at: performance.now(), frame };
}

/** The frame a pause asked for at `seconds` lands on: the next render quantum, as the browser rounds it. */
export function quantumFrame(seconds: number, rate: number): number {
  // A time worked out from a frame comes back a hair over or under it: don't let that cost a quantum.
  return Math.max(0, Math.ceil((seconds * rate) / QUANTUM - 1e-6)) * QUANTUM;
}

const waiting = new WeakMap<OfflineAudioContext, Map<number, (() => void)[]>>();

/**
 * Pauses the render at `seconds` to run `fn`, then lets it go on. At the very start it runs `fn` at once.
 * Everything asked for on one quantum shares one pause (a browser refuses a second), in the order asked.
 * If `fn` throws, the render still goes on: a render left paused never ends.
 */
export function pauseAt(ctx: OfflineAudioContext, seconds: number, fn: () => void, watch?: Stopwatch): void {
  const timed = () => {
    const began = performance.now();
    try {
      fn();
    } finally {
      if (watch) watch.ms += performance.now() - began;
    }
  };
  const frame = quantumFrame(seconds, ctx.sampleRate);
  if (frame <= 0) return timed();
  let frames = waiting.get(ctx);
  if (!frames) waiting.set(ctx, (frames = new Map()));
  const due = frames.get(frame);
  if (due) {
    due.push(timed);
    return;
  }
  const first = [timed];
  frames.set(frame, first);
  void ctx.suspend(frame / ctx.sampleRate).then(() => {
    if (watch) {
      watch.pauses++;
      if (watch.chunks && watch.ran) watch.chunks.push({ frames: frame - watch.ran.frame, ms: performance.now() - watch.ran.at });
    }
    let failed: unknown;
    for (const run of first) {
      try {
        run();
      } catch (e) {
        failed ??= e;
      }
    }
    if (watch) ranFrom(watch, frame);
    void ctx.resume();
    if (failed !== undefined) throw failed;
  });
}

/**
 * Runs `fn(t, dt)` every `every` seconds through the render (moved on to a whole number of quanta; `dt` is
 * the step it came to), from `from` (one step in, unless given) to a step short of the end.
 */
export function everyStep(ctx: OfflineAudioContext, every: number, fn: (t: number, dt: number) => void, o: { from?: number; watch?: Stopwatch } = {}): void {
  const rate = ctx.sampleRate;
  const step = Math.max(QUANTUM, quantumFrame(every, rate));
  const dt = step / rate;
  for (let frame = quantumFrame(o.from ?? dt, rate); frame < ctx.length - step; frame += step) {
    const t = frame / rate;
    pauseAt(ctx, t, () => fn(t, dt), o.watch);
  }
}
