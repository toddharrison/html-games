import { describe, expect, it, vi } from 'vitest';
import { follow, quietWhenHidden } from '../src/life.ts';

function page() {
  const listeners = new Set<() => void>();
  const doc = {
    hidden: false,
    addEventListener: (_: string, fn: () => void) => listeners.add(fn),
    removeEventListener: (_: string, fn: () => void) => listeners.delete(fn),
  };
  const calls: string[] = [];
  const ctx = {
    state: 'running' as AudioContextState,
    suspend() {
      calls.push('suspend');
      ctx.state = 'suspended';
      return Promise.resolve();
    },
    resume() {
      calls.push('resume');
      ctx.state = 'running';
      return Promise.resolve();
    },
  };
  const show = (hidden: boolean) => {
    doc.hidden = hidden;
    for (const fn of listeners) fn();
  };
  return { doc: doc as unknown as Document, ctx: ctx as unknown as AudioContext, raw: ctx, calls, show, listeners };
}

describe('quietWhenHidden', () => {
  it('stops the sound while the page is hidden, and starts it again when it is seen', () => {
    const p = page();
    quietWhenHidden(p.ctx, p.doc);
    expect(p.calls).toEqual([]);
    p.show(true);
    expect(p.calls).toEqual(['suspend']);
    p.show(false);
    expect(p.calls).toEqual(['suspend', 'resume']);
  });

  it('does not start a sound it did not stop', () => {
    const p = page();
    // Not started yet (the browser waits for a click), or stopped by the game itself.
    p.raw.state = 'suspended';
    quietWhenHidden(p.ctx, p.doc);
    p.show(true);
    p.show(false);
    expect(p.calls).toEqual([]);
  });

  it('stops at once when the page is already hidden', () => {
    const p = page();
    (p.doc as unknown as { hidden: boolean }).hidden = true;
    quietWhenHidden(p.ctx, p.doc);
    expect(p.calls).toEqual(['suspend']);
  });

  it('can be told to stop watching', () => {
    const p = page();
    const stop = quietWhenHidden(p.ctx, p.doc);
    stop();
    expect(p.listeners.size).toBe(0);
    p.show(true);
    expect(p.calls).toEqual([]);
  });

  it('leaves a closed context alone', () => {
    const p = page();
    quietWhenHidden(p.ctx, p.doc);
    p.raw.state = 'closed';
    p.show(true);
    expect(p.calls).toEqual([]);
  });
});

/**
 * A context as `follow` sees it: its state, told to whoever listens for `statechange` as it changes; `resume` and
 * `suspend` that change it at once, or (`stuck`) a resume that never gets it going, as a browser that won't let it
 * start leaves it; and a page to click on.
 */
function audio(state: AudioContextState = 'suspended', o: { stuck?: boolean; refuse?: boolean } = {}) {
  const listeners = new Set<() => void>();
  const calls: string[] = [];
  const ctx = {
    state,
    set(next: AudioContextState) {
      if (ctx.state === next) return;
      ctx.state = next;
      for (const fn of [...listeners]) fn();
    },
    addEventListener: (_: string, fn: () => void) => listeners.add(fn),
    removeEventListener: (_: string, fn: () => void) => listeners.delete(fn),
    resume() {
      calls.push('resume');
      if (o.refuse) return Promise.reject(new DOMException('not allowed', 'NotAllowedError'));
      if (!o.stuck) ctx.set('running');
      return o.stuck ? new Promise<void>(() => {}) : Promise.resolve();
    },
    suspend() {
      calls.push('suspend');
      ctx.set('suspended');
      return Promise.resolve();
    },
    close() {
      calls.push('close');
      ctx.set('closed');
      return Promise.resolve();
    },
  };
  return { ctx: ctx as unknown as AudioContext, raw: ctx, calls, listeners };
}

function clicks() {
  const listeners = new Map<string, Set<() => void>>();
  const doc = {
    addEventListener: (type: string, fn: () => void) => (listeners.get(type) ?? listeners.set(type, new Set()).get(type)!).add(fn),
    removeEventListener: (type: string, fn: () => void) => listeners.get(type)?.delete(fn),
  };
  const press = (type = 'mousedown') => {
    for (const fn of [...(listeners.get(type) ?? [])]) fn();
  };
  const count = () => [...listeners.values()].reduce((n, s) => n + s.size, 0);
  return { doc: doc as unknown as EventTarget, press, count };
}

const settle = () => new Promise((ok) => setTimeout(ok, 0));

describe('follow', () => {
  it('resumes, suspends, and closes the follower with its leader', () => {
    const lead = audio();
    const next = audio();
    const page = clicks();
    follow(lead.ctx, next.ctx, { doc: page.doc });
    expect(next.calls).toEqual([]);
    lead.raw.set('running');
    expect(next.raw.state).toBe('running');
    lead.raw.set('suspended');
    expect(next.raw.state).toBe('suspended');
    // Safari's: a phone call takes the sound.
    lead.raw.set('running');
    lead.raw.set('interrupted' as AudioContextState);
    expect(next.raw.state).toBe('suspended');
    lead.raw.set('running');
    lead.raw.set('closed');
    expect(next.raw.state).toBe('closed');
    expect(next.calls).toEqual(['resume', 'suspend', 'resume', 'suspend', 'resume', 'close']);
  });

  it('starts at once where the leader already runs, and stops one that runs where the leader does not', () => {
    const lead = audio('running');
    const next = audio();
    follow(lead.ctx, next.ctx, { doc: clicks().doc });
    expect(next.raw.state).toBe('running');
    const still = audio();
    const going = audio('running');
    follow(still.ctx, going.ctx, { doc: clicks().doc });
    expect(going.raw.state).toBe('suspended');
  });

  it('starts the follower inside the first click, touch, or key, as the leader is started, and listens for them no longer once it runs', async () => {
    const lead = audio();
    const next = audio();
    const page = clicks();
    follow(lead.ctx, next.ctx, { doc: page.doc });
    // Phaser's own listeners: the same five, so whatever starts the leader starts the follower in the same event.
    expect(page.count()).toBe(5);
    page.press('keydown');
    expect(next.calls).toEqual(['resume']);
    lead.raw.set('running');
    await settle();
    expect(next.raw.state).toBe('running');
    expect(page.count()).toBe(0);
  });

  it('puts back a follower a click started where the leader stayed stopped, a grace later', () => {
    vi.useFakeTimers();
    try {
      const lead = audio();
      const next = audio();
      const page = clicks();
      follow(lead.ctx, next.ctx, { doc: page.doc, grace: 2000 });
      page.press();
      // The leader's own start may land after the follower's: nothing is undone at once.
      expect(next.raw.state).toBe('running');
      vi.advanceTimersByTime(2000);
      expect(next.raw.state).toBe('suspended');
      expect(next.calls).toEqual(['resume', 'suspend']);
      // Started inside a gesture once, it may be started again outside one when the leader goes.
      lead.raw.set('running');
      expect(next.raw.state).toBe('running');
    } finally {
      vi.useRealTimers();
    }
  });

  it('starts the follower again if it stops by itself while the leader runs', () => {
    const lead = audio('running');
    const next = audio();
    follow(lead.ctx, next.ctx, { doc: clicks().doc });
    next.raw.set('interrupted' as AudioContextState);
    expect(next.raw.state).toBe('running');
  });

  it("reports a follower that won't start: still not running a grace after the leader runs", () => {
    vi.useFakeTimers();
    try {
      const lead = audio();
      const next = audio('suspended', { stuck: true });
      const stuck = vi.fn();
      follow(lead.ctx, next.ctx, { doc: clicks().doc, onStuck: stuck, grace: 2000 });
      // Before the leader runs nothing is owed: the browser waits for a click.
      vi.advanceTimersByTime(10000);
      expect(stuck).not.toHaveBeenCalled();
      lead.raw.set('running');
      vi.advanceTimersByTime(1999);
      expect(stuck).not.toHaveBeenCalled();
      vi.advanceTimersByTime(1);
      expect(stuck).toHaveBeenCalledOnce();
      // Once.
      lead.raw.set('suspended');
      lead.raw.set('running');
      vi.advanceTimersByTime(5000);
      expect(stuck).toHaveBeenCalledOnce();
    } finally {
      vi.useRealTimers();
    }
  });

  it('reports one whose start is refused outright, at once', async () => {
    const lead = audio();
    const next = audio('suspended', { refuse: true });
    const stuck = vi.fn();
    follow(lead.ctx, next.ctx, { doc: clicks().doc, onStuck: stuck });
    lead.raw.set('running');
    await settle();
    expect(stuck).toHaveBeenCalledOnce();
  });

  it('does not report one that starts within the grace, however slowly', () => {
    vi.useFakeTimers();
    try {
      const lead = audio();
      const next = audio('suspended', { stuck: true });
      const stuck = vi.fn();
      follow(lead.ctx, next.ctx, { doc: clicks().doc, onStuck: stuck, grace: 2000 });
      lead.raw.set('running');
      vi.advanceTimersByTime(1500);
      next.raw.set('running');
      vi.advanceTimersByTime(5000);
      expect(stuck).not.toHaveBeenCalled();
    } finally {
      vi.useRealTimers();
    }
  });

  it('leaves nothing listening once stopped, and does nothing after', () => {
    vi.useFakeTimers();
    try {
      const lead = audio();
      const next = audio('suspended', { stuck: true });
      const page = clicks();
      const stuck = vi.fn();
      const stop = follow(lead.ctx, next.ctx, { doc: page.doc, onStuck: stuck });
      lead.raw.set('running');
      stop();
      expect([lead.listeners.size, next.listeners.size, page.count()]).toEqual([0, 0, 0]);
      vi.advanceTimersByTime(10000);
      lead.raw.set('suspended');
      page.press();
      expect(stuck).not.toHaveBeenCalled();
      expect(next.calls).toEqual(['resume']);
    } finally {
      vi.useRealTimers();
    }
  });

  it('stops by itself once either is closed', () => {
    const lead = audio('running');
    const next = audio();
    const page = clicks();
    follow(lead.ctx, next.ctx, { doc: page.doc });
    next.raw.close();
    expect([lead.listeners.size, next.listeners.size, page.count()]).toEqual([0, 0, 0]);
    lead.raw.set('suspended');
    expect(lead.calls).toEqual([]);
  });
});
