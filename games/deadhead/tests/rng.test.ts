// Named streams (SPEC 17.3): each repeats for a seed, each is independent of the others, and each one's
// state is plain data that carries on exactly after a save.

import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { STREAMS, chance, makeRng, makeStreams, nextInt, nextRange, nextU32, pick } from '../src/sim/rng.ts';

const draw = (r: ReturnType<typeof makeRng>, n: number) => Array.from({ length: n }, () => nextU32(r));

describe('rng streams', () => {
  it('repeat for the same seed and name', () => {
    expect(draw(makeRng('a', 'faults'), 20)).toEqual(draw(makeRng('a', 'faults'), 20));
  });

  it('differ by seed and by name', () => {
    expect(draw(makeRng('a', 'faults'), 5)).not.toEqual(draw(makeRng('b', 'faults'), 5));
    expect(draw(makeRng('a', 'faults'), 5)).not.toEqual(draw(makeRng('a', 'crew'), 5));
  });

  it('are independent: rolling one never moves another', () => {
    const a = makeStreams('seed');
    const b = makeStreams('seed');
    draw(a.faults, 1000);
    for (const name of STREAMS) {
      if (name === 'faults') continue;
      expect(draw(a[name], 10), name).toEqual(draw(b[name], 10));
    }
  });

  it('carry on the same after a JSON round trip', () => {
    const r = makeRng('x', 'economy');
    draw(r, 37);
    const copy = JSON.parse(JSON.stringify(r)) as typeof r;
    expect(draw(copy, 50)).toEqual(draw(r, 50));
    expect(copy.n).toBe(r.n);
  });

  it('every stream the spec names exists (SPEC 17.3)', () => {
    for (const n of ['geography', 'history', 'names', 'economy', 'politics', 'crew', 'faults', 'events.transit', 'events.port', 'law', 'fights', 'rumours', 'banter']) {
      expect(STREAMS).toContain(n);
    }
  });

  it('keeps integers in range', () => {
    fc.assert(
      fc.property(fc.string(), fc.integer({ min: 1, max: 1_000_000 }), (seed, n) => {
        const r = makeRng(seed, 'faults');
        for (let i = 0; i < 20; i++) {
          const v = nextInt(r, n);
          if (!Number.isInteger(v) || v < 0 || v >= n) return false;
        }
        const lo = -n;
        const v = nextRange(r, lo, n);
        return v >= lo && v <= n;
      }),
    );
  });

  it('chance and pick behave at their edges', () => {
    const r = makeRng('e', 'banter');
    for (let i = 0; i < 50; i++) {
      expect(chance(r, 0, 10)).toBe(false);
      expect(chance(r, 10, 10)).toBe(true);
    }
    expect(pick(r, ['only'])).toBe('only');
    expect(() => pick(r, [])).toThrow();
  });
});
