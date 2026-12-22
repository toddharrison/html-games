import { describe, expect, it } from 'vitest';
import { clockGap, watchContext } from '../src/watch.ts';

/**
 * A live context as the watch reads it: its state, its clock and its output's timestamp (`play` moves both: so many
 * seconds of the wall, so many of them played), and what the browser offers of its own (`stats`: `playbackStats`;
 * `capacity`: `renderCapacity`, whose updates `report` sends).
 */
function live(o: { stats?: boolean; capacity?: boolean; stamp?: boolean } = {}) {
  const listeners = new Set<() => void>();
  const updates = new Set<(e: { averageLoad: number; peakLoad: number; underrunRatio: number }) => void>();
  const t = { wall: 100, ctx: 0 };
  const ctx: Record<string, unknown> & { state: AudioContextState; currentTime: number } = {
    state: 'running',
    currentTime: 0.02,
    addEventListener: (_: string, fn: () => void) => listeners.add(fn),
    removeEventListener: (_: string, fn: () => void) => listeners.delete(fn),
  };
  if (o.stamp !== false) ctx.getOutputTimestamp = () => ({ contextTime: t.ctx, performanceTime: t.wall * 1000 });
  const stats = { underrunEvents: 2, underrunDuration: 0.05, totalDuration: 9 };
  if (o.stats) ctx.playbackStats = stats;
  const capacity = { started: [] as unknown[], stopped: 0, start: (opts: unknown) => capacity.started.push(opts), stop: () => capacity.stopped++, addEventListener: (_: string, fn: never) => updates.add(fn), removeEventListener: (_: string, fn: never) => updates.delete(fn) };
  if (o.capacity) ctx.renderCapacity = capacity;
  return {
    ctx: ctx as unknown as AudioContext,
    t,
    stats,
    capacity,
    listeners,
    updates,
    /** `wall` seconds go by, of which `played` are played. */
    play(wall: number, played = wall) {
      t.wall += wall;
      t.ctx += played;
      ctx.currentTime = t.ctx + 0.02;
    },
    set(state: AudioContextState) {
      ctx.state = state;
      for (const fn of [...listeners]) fn();
    },
    report(e: { averageLoad: number; peakLoad: number; underrunRatio: number }) {
      for (const fn of [...updates]) fn(e);
    },
  };
}

describe('watching a live context', () => {
  it("counts the wall's seconds it ran, and how many of them it did not play", () => {
    const c = live();
    const w = watchContext(c.ctx);
    c.play(10);
    expect(w.read().clock).toEqual({ wall: 10, short: 0 });
    // Its thread overloaded: of 3 s, 0.6 s played.
    c.play(3, 0.6);
    expect(w.read().clock.wall).toBeCloseTo(13);
    expect(w.read().clock.short).toBeCloseTo(2.4);
  });

  it('counts none of the time it was not running, nor the stretch across a change of state', () => {
    const c = live();
    const w = watchContext(c.ctx);
    c.play(2);
    w.read();
    c.set('suspended');
    c.play(5, 0);
    w.read();
    c.set('running');
    w.read();
    c.play(1);
    expect(w.read().clock).toEqual({ wall: 3, short: 0 });
  });

  it("reads the clock against the page's where the browser has no output timestamp", () => {
    const c = live({ stamp: false });
    let wall = 50;
    const w = watchContext(c.ctx, () => wall);
    c.play(4, 3);
    wall += 4;
    const { clock } = w.read();
    expect(clock.wall).toBeCloseTo(4);
    expect(clock.short).toBeCloseTo(1);
  });

  it("gives the browser's own dropouts (`playbackStats`) since it was watched, where offered, and none where not", () => {
    const c = live({ stats: true });
    const w = watchContext(c.ctx);
    expect(w.read().dropouts).toEqual({ events: 0, seconds: 0 });
    c.stats.underrunEvents = 5;
    c.stats.underrunDuration = 0.08;
    expect(w.read().dropouts!.events).toBe(3);
    expect(w.read().dropouts!.seconds).toBeCloseTo(0.03);
    expect(watchContext(live().ctx).read().dropouts).toBeUndefined();
  });

  it("gives the browser's own load (`renderCapacity`) where offered: the mean, the busiest, and the share late", () => {
    const c = live({ capacity: true });
    const w = watchContext(c.ctx);
    expect(c.capacity.started).toEqual([{ updateInterval: 1 }]);
    expect(w.read().load).toBeUndefined();
    c.report({ averageLoad: 0.2, peakLoad: 0.5, underrunRatio: 0 });
    c.report({ averageLoad: 0.4, peakLoad: 0.9, underrunRatio: 0.01 });
    const load = w.read().load!;
    expect([load.mean, load.peak, load.late]).toEqual([expect.closeTo(0.3), 0.9, 0.01]);
    expect(watchContext(live().ctx).read().load).toBeUndefined();
  });

  it('leaves nothing listening or reporting once stopped', () => {
    const c = live({ capacity: true });
    const w = watchContext(c.ctx);
    w.stop();
    expect([c.listeners.size, c.updates.size, c.capacity.stopped]).toEqual([0, 0, 1]);
  });
});

describe('the gap between two clocks', () => {
  it('is how much later a sound started now on the second is heard than one started now on the first', () => {
    const a = live();
    const b = live();
    // The second's output a little behind, its clock read a little further ahead.
    b.t.wall += 0.004;
    (b.ctx as unknown as { currentTime: number }).currentTime = 0.025;
    (a.ctx as unknown as { currentTime: number }).currentTime = 0.02;
    expect(clockGap(a.ctx, b.ctx)).toBeCloseTo(0.009);
    expect(clockGap(b.ctx, a.ctx)).toBeCloseTo(-0.009);
  });

  it('is unknown while either is not running, has not yet played, or has no output timestamp', () => {
    const a = live();
    const b = live();
    b.set('suspended');
    expect(clockGap(a.ctx, b.ctx)).toBeUndefined();
    const fresh = live();
    fresh.t.wall = 0;
    expect(clockGap(a.ctx, fresh.ctx)).toBeUndefined();
    expect(clockGap(a.ctx, live({ stamp: false }).ctx)).toBeUndefined();
  });
});
