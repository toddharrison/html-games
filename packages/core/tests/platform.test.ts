import { describe, expect, it } from 'vitest';
import { frameSteps, inField, makeStore, movedPast, stepCap, trackKeys, wheelFactor, type KeyTarget, type StorageLike } from '../src/platform/index.ts';

describe('frameSteps', () => {
  it('turns elapsed time into whole ticks and carries the fraction', () => {
    expect(frameSteps(0, 100, 10)).toEqual({ steps: 1, carry: 0 });
    const a = frameSteps(0, 16, 20);
    expect(a.steps).toBe(0);
    expect(a.carry).toBeCloseTo(0.32);
    const b = frameSteps(a.carry, 16, 20);
    expect(b.steps).toBe(0);
    const c = frameSteps(b.carry, 16, 20);
    expect(c.steps).toBe(0);
    const d = frameSteps(c.carry, 16, 20);
    expect(d.steps).toBe(1);
    expect(d.carry).toBeCloseTo(0.28);
  });

  it('holds the carry while paused (a rate of 0)', () => {
    expect(frameSteps(0.4, 500, 0)).toEqual({ steps: 0, carry: 0.4 });
  });

  it('runs at most the cap and drops the backlog past it', () => {
    const p = frameSteps(0, 200, 320, 6);
    expect(p.steps).toBe(6);
    expect(p.carry).toBeLessThanOrEqual(1);
    // A long stall counts as a quarter second, no more.
    expect(frameSteps(0, 10_000, 20)).toEqual({ steps: 5, carry: 0 });
  });

  it('never runs a tick while paused, whatever a capped frame left carried', () => {
    // A slow frame at the night pace hits the cap; the player pauses before the next frame.
    const slow = frameSteps(0, 200, 320);
    expect(slow.steps).toBe(stepCap(320));
    expect(slow.carry).toBeLessThan(1);
    expect(frameSteps(slow.carry, 16, 0)).toEqual({ steps: 0, carry: slow.carry });
    // Even handed a whole tick of carry, a rate of 0 runs nothing.
    expect(frameSteps(1, 16, 0)).toEqual({ steps: 0, carry: 1 });
  });

  it('caps by the rate: four frames at 60 a second, never under 5', () => {
    expect(stepCap(20)).toBe(5);
    expect(stepCap(80)).toBe(6);
    expect(stepCap(320)).toBe(22);
  });
});

/** A stand-in for the window: listeners by type, and a way to fire an event at them. */
function standIn() {
  const ls: Record<string, ((e: unknown) => void)[]> = {};
  const target = {
    addEventListener: (t: string, f: (e: unknown) => void) => void (ls[t] ??= []).push(f),
    removeEventListener: (t: string, f: (e: unknown) => void) => void (ls[t] = (ls[t] ?? []).filter((g) => g !== f)),
  };
  const fire = (type: string, e: object = {}) => {
    for (const f of ls[type] ?? []) f({ type, ...e });
  };
  return { target: target as unknown as KeyTarget, fire, count: () => Object.values(ls).flat().length };
}

describe('trackKeys', () => {
  const setup = () => {
    const w = standIn();
    const log: string[] = [];
    const keys = trackKeys(w.target, { down: (c) => log.push(`+${c}`), up: (c) => log.push(`-${c}`) });
    return { ...w, log, keys };
  };

  it('reports a press once, not on auto-repeat, and its release', () => {
    const { fire, log, keys } = setup();
    fire('keydown', { code: 'KeyA' });
    fire('keydown', { code: 'KeyA', repeat: true });
    fire('keydown', { code: 'KeyA' });
    expect(keys.held('KeyA')).toBe(true);
    fire('keyup', { code: 'KeyA' });
    fire('keyup', { code: 'KeyA' });
    expect(log).toEqual(['+KeyA', '-KeyA']);
    expect(keys.held('KeyA')).toBe(false);
  });

  it('releases every held key when Command goes down or comes up (macOS sends no keyup under it)', () => {
    const { fire, log, keys } = setup();
    fire('keydown', { code: 'KeyD' });
    fire('keydown', { code: 'MetaLeft', key: 'Meta', metaKey: true });
    expect(keys.held('KeyD')).toBe(false);
    // D is let go under Command: no keyup arrives. Command comes up; nothing is left down.
    fire('keyup', { code: 'MetaLeft', key: 'Meta' });
    expect(log).toEqual(['+KeyD', '-KeyD']);
    // Held again after, it reports as a fresh press.
    fire('keydown', { code: 'KeyD' });
    expect(log).toEqual(['+KeyD', '-KeyD', '+KeyD']);
  });

  it('releases every held key when the window loses focus', () => {
    const { fire, log } = setup();
    fire('keydown', { code: 'KeyA' });
    fire('keydown', { code: 'KeyW' });
    fire('blur');
    fire('keyup', { code: 'KeyA' });
    expect(log).toEqual(['+KeyA', '+KeyW', '-KeyA', '-KeyW']);
  });

  it('leaves alone keys typed into a field, and keys with Ctrl or Meta', () => {
    const { fire, log } = setup();
    fire('keydown', { code: 'KeyA', target: { tagName: 'INPUT' } });
    fire('keydown', { code: 'KeyB', target: { tagName: 'TEXTAREA' } });
    fire('keydown', { code: 'KeyC', target: { isContentEditable: true } });
    fire('keydown', { code: 'KeyR', ctrlKey: true });
    fire('keydown', { code: 'KeyS', metaKey: true });
    fire('keyup', { code: 'KeyA' });
    expect(log).toEqual([]);
  });

  it('reports the release of a held key even with Ctrl down, or from a field', () => {
    const { fire, log } = setup();
    fire('keydown', { code: 'KeyD' });
    fire('keyup', { code: 'KeyD', ctrlKey: true, target: { tagName: 'INPUT' } });
    expect(log).toEqual(['+KeyD', '-KeyD']);
  });

  it('release() lets go of everything; dispose() stops listening', () => {
    const { fire, log, keys, count } = setup();
    fire('keydown', { code: 'KeyA' });
    keys.release();
    expect(log).toEqual(['+KeyA', '-KeyA']);
    keys.dispose();
    expect(count()).toBe(0);
    fire('keydown', { code: 'KeyB' });
    expect(log).toEqual(['+KeyA', '-KeyA']);
  });

  it('tells a field from anything else', () => {
    expect(inField({ tagName: 'SELECT' })).toBe(true);
    expect(inField({ tagName: 'CANVAS' })).toBe(false);
    expect(inField(null)).toBe(false);
  });
});

describe('pointer helpers', () => {
  it('a press is a drag once it has moved the slop', () => {
    expect(movedPast(0, 0)).toBe(false);
    expect(movedPast(3, 3)).toBe(false);
    expect(movedPast(5, 0)).toBe(true);
    expect(movedPast(-4, 3)).toBe(true);
  });

  it('the wheel zooms in on a pull, out on a push, and lines count more than pixels', () => {
    expect(wheelFactor(-100, 0, false)).toBeGreaterThan(1);
    expect(wheelFactor(100, 0, false)).toBeLessThan(1);
    expect(wheelFactor(0, 0, false)).toBe(1);
    expect(wheelFactor(-3, 1, false)).toBeCloseTo(wheelFactor(-48, 0, false));
    expect(wheelFactor(-10, 0, true)).toBeGreaterThan(wheelFactor(-10, 0, false));
  });
});

describe('makeStore', () => {
  const memory = (): StorageLike & { data: Record<string, string> } => {
    const data: Record<string, string> = {};
    return {
      data,
      getItem: (k) => data[k] ?? null,
      setItem: (k, v) => void (data[k] = v),
      removeItem: (k) => void delete data[k],
    };
  };

  it('keeps values as JSON under the prefix', () => {
    const m = memory();
    const st = makeStore('some-game', () => m);
    expect(st.set('view', { x: 1 })).toBe(true);
    expect(m.data['some-game/view']).toBe('{"x":1}');
    expect(st.get('view', null)).toEqual({ x: 1 });
    expect(st.get('missing', 7)).toBe(7);
    st.set('', 'run');
    expect(m.data['some-game']).toBe('"run"');
    st.remove('view');
    expect(st.get('view', 'gone')).toBe('gone');
  });

  it('never throws: missing storage, storage that throws, and text that is not JSON', () => {
    const none = makeStore('g', () => null);
    expect(none.get('a', 1)).toBe(1);
    expect(none.set('a', 2)).toBe(false);
    expect(() => none.remove('a')).not.toThrow();

    const broken: StorageLike = {
      getItem: () => {
        throw new Error('blocked');
      },
      setItem: () => {
        throw new Error('full');
      },
      removeItem: () => {
        throw new Error('blocked');
      },
    };
    const b = makeStore('g', () => broken);
    expect(b.get('a', 'fallback')).toBe('fallback');
    expect(b.set('a', 1)).toBe(false);
    expect(() => b.remove('a')).not.toThrow();
    const throwsOnAccess = makeStore('g', () => {
      throw new Error('SecurityError');
    });
    expect(throwsOnAccess.get('a', 3)).toBe(3);
    expect(throwsOnAccess.set('a', 3)).toBe(false);

    const m = memory();
    m.data['g/a'] = '{not json';
    expect(makeStore('g', () => m).get('a', 'fallback')).toBe('fallback');
  });
});
