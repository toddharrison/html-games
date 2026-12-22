// What a live context says of its own work: for a game to show where its sound runs short, on a machine
// nobody here can try. Read on demand: nothing is timed or sampled between reads.

/** What a watched context has done since it was first watched. */
export interface ContextHealth {
  /** The browser's own count (`playbackStats`, where it is offered): the times the output ran dry, and the seconds of silence that put in. */
  dropouts?: { events: number; seconds: number };
  /** The browser's own load (`renderCapacity`, where it is offered): the mean and highest share of a render quantum's time the work took, and the most of its quanta late. */
  load?: { mean: number; peak: number; late: number };
  /**
   * The output clock against the wall's, over the time it ran: the wall's seconds, and the seconds of them it did not
   * play (it fell behind: a thread too slow for the graph drops whole buffers, and its clock stops for them).
   */
  clock: { wall: number; short: number };
}

export interface ContextWatch {
  read(): ContextHealth;
  stop(): void;
}

/** The browser's own counts, where it offers them (W3C's proposed `playbackStats`; Chromium's earlier `renderCapacity`). */
interface Offered {
  playbackStats?: { underrunEvents: number; underrunDuration: number };
  renderCapacity?: EventTarget & { start(o: { updateInterval: number }): void; stop(): void };
}

type Load = Event & { averageLoad: number; peakLoad: number; underrunRatio: number };

/** The context's time being heard now, and the wall's time it is heard at (s). Null where it says nothing yet. */
function stamp(ctx: AudioContext): { ctx: number; wall: number } | null {
  const t = ctx.getOutputTimestamp();
  return t.performanceTime ? { ctx: t.contextTime ?? 0, wall: t.performanceTime / 1000 } : null;
}

/**
 * Watches a live context: its output clock against the wall's (every browser), and what the browser offers of its
 * own count of dropouts and its load. `wall` is the page's clock in seconds, read where the browser gives no output
 * timestamp (then the context's own `currentTime` stands for what it played, a buffer coarser).
 */
export function watchContext(ctx: AudioContext, wall: () => number = () => performance.now() / 1000): ContextWatch {
  const offered = ctx as AudioContext & Offered;
  const stamped = typeof ctx.getOutputTimestamp === 'function';
  const clock = { wall: 0, played: 0 };
  let last: { ctx: number; wall: number } | null = null;
  const sample = () => {
    const now = ctx.state !== 'running' ? null : stamped ? stamp(ctx) : { ctx: ctx.currentTime, wall: wall() };
    if (now && last) {
      clock.wall += now.wall - last.wall;
      clock.played += now.ctx - last.ctx;
    }
    last = now;
  };
  // A stretch across a change of state counts for nothing.
  const changed = () => void (last = null);
  ctx.addEventListener('statechange', changed);
  sample();
  const stats = offered.playbackStats;
  const from = stats && { events: stats.underrunEvents, seconds: stats.underrunDuration };
  const capacity = offered.renderCapacity;
  const load = { n: 0, sum: 0, peak: 0, late: 0 };
  const update = (e: Event) => {
    const l = e as Load;
    load.n++;
    load.sum += l.averageLoad;
    load.peak = Math.max(load.peak, l.peakLoad);
    load.late = Math.max(load.late, l.underrunRatio);
  };
  capacity?.addEventListener('update', update);
  capacity?.start({ updateInterval: 1 });
  return {
    read() {
      sample();
      const now = offered.playbackStats;
      return {
        ...(from && now ? { dropouts: { events: now.underrunEvents - from.events, seconds: now.underrunDuration - from.seconds } } : {}),
        ...(load.n ? { load: { mean: load.sum / load.n, peak: load.peak, late: load.late } } : {}),
        clock: { wall: clock.wall, short: Math.max(0, clock.wall - clock.played) },
      };
    },
    stop() {
      ctx.removeEventListener('statechange', changed);
      capacity?.removeEventListener('update', update);
      capacity?.stop();
    },
  };
}

/**
 * How much later a sound started now on `b` is heard than one started now on `a` (s), each by its own output's
 * timestamp: what two contexts' "now" are apart at the speaker, their outputs' latencies included. Unknown while
 * either isn't running, hasn't played yet, or gives no output timestamp.
 */
export function clockGap(a: AudioContext, b: AudioContext): number | undefined {
  const heard = (x: AudioContext) => {
    if (x.state !== 'running' || typeof x.getOutputTimestamp !== 'function') return undefined;
    const t = stamp(x);
    return t ? t.wall + (x.currentTime - t.ctx) : undefined;
  };
  const ha = heard(a);
  const hb = heard(b);
  return ha === undefined || hb === undefined ? undefined : hb - ha;
}
