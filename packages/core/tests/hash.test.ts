import { describe, expect, it } from 'vitest';
import { canonicalJson, fnv1a, hashValue } from '../src/index.ts';

// Pinned from Deadhead's and Snowline's own `src/sim/hash.ts` on 2026-12-11 (both gave these).
const SAMPLE = { b: [3, { z: 1, a: null }], a: 'x', c: undefined, d: -0.5, e: true };

describe('the state hash', () => {
  it("gives both games' text and hash for the same value", () => {
    expect(canonicalJson(SAMPLE)).toBe('{"a":"x","b":[3,{"a":null,"z":1}],"d":-0.5,"e":true}');
    expect(hashValue(SAMPLE)).toBe('59395a5d');
    expect(fnv1a('')).toBe('811c9dc5');
    expect(fnv1a('abc')).toBe('1a47e90b');
  });

  it("reads a typed array as a plain array, as Snowline's does", () => {
    expect(canonicalJson({ t: new Uint8Array([1, 2, 3]) })).toBe('{"t":[1,2,3]}');
    expect(hashValue({ t: new Uint8Array([1, 2, 3]) })).toBe('fe70dde5');
    expect(hashValue({ t: [1, 2, 3] })).toBe(hashValue({ t: new Int32Array([1, 2, 3]) }));
  });

  it('ignores key order, and leaves out undefined', () => {
    expect(canonicalJson({ a: 1, b: { c: 2, d: 3 } })).toBe(canonicalJson({ b: { d: 3, c: 2 }, a: 1 }));
    expect(hashValue({ a: 1, b: undefined })).toBe(hashValue({ a: 1 }));
    expect(canonicalJson([undefined, 1])).toBe('[null,1]');
  });

  it('tells different values apart', () => {
    expect(hashValue({ a: 1 })).not.toBe(hashValue({ a: 2 }));
    expect(hashValue([1, 2])).not.toBe(hashValue([2, 1]));
  });
});
