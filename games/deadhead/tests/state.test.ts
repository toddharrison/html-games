// GameState is plain JSON (SPEC 17.3): no classes, functions, cycles, or undefined; a JSON round trip
// gives back the same state; the same seed starts the same run.

import { describe, expect, it } from 'vitest';
import { hashValue } from '../src/sim/hash.ts';
import { newGame } from '../src/sim/newGame.ts';

/** Throws on anything that is not plain JSON data. */
function assertPlain(v: unknown, path = 'state'): void {
  if (v === null || typeof v === 'string' || typeof v === 'boolean') return;
  if (typeof v === 'number') {
    if (!Number.isFinite(v)) throw new Error(`${path} is ${v}`);
    return;
  }
  if (Array.isArray(v)) return v.forEach((x, i) => assertPlain(x, `${path}[${i}]`));
  if (typeof v === 'object') {
    const proto = Object.getPrototypeOf(v);
    if (proto !== Object.prototype && proto !== null) throw new Error(`${path} is a ${proto?.constructor?.name}`);
    for (const [k, x] of Object.entries(v)) assertPlain(x, `${path}.${k}`);
    return;
  }
  throw new Error(`${path} is a ${typeof v}`);
}

describe('GameState', () => {
  it('is plain JSON', () => {
    const s = newGame('plain');
    assertPlain(s);
    expect(JSON.parse(JSON.stringify(s))).toEqual(s);
  });

  it('holds its RNG streams', () => {
    const s = newGame('streams');
    expect(Object.keys(s.rng)).toContain('faults');
    expect(s.rng.faults.n).toBe(0);
  });

  it('starts the same for the same seed, and differently for another', () => {
    expect(hashValue(newGame('one'))).toBe(hashValue(newGame('one')));
    expect(hashValue(newGame('one'))).not.toBe(hashValue(newGame('two')));
  });

  it('keeps people in ID order', () => {
    const ids = newGame('ids').people.map((p) => p.id);
    expect(ids).toEqual([...ids].sort((a, b) => a - b));
  });

  it('hashes the same whatever order keys were added in', () => {
    expect(hashValue({ a: 1, b: [2, { c: 3, d: 4 }] })).toBe(hashValue({ b: [2, { d: 4, c: 3 }], a: 1 }));
  });
});

