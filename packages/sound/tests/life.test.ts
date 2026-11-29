import { describe, expect, it } from 'vitest';
import { quietWhenHidden } from '../src/life.ts';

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
