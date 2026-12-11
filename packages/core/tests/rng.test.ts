import { describe, expect, it } from 'vitest';
import { chance, cloneRng, hash2, hashString, makeRng, makeStreams, nextInt, nextRange, nextU32, pick, shuffle } from '../src/index.ts';

// The vectors below were taken on 2026-12-11 by running Deadhead's and Snowline's own `src/sim/rng.ts` once by
// hand (Node, the same seeds and names), and pinned here as literals: the package must never import a game.
// Both games gave the same numbers wherever both have the function. If one of these moves, every save, replay,
// golden, and pinned seed of a game that takes the package would break.

describe('the streams, against the games', () => {
  it('hashes a seed and name as both games do (cyrb128)', () => {
    expect(hashString('island-seed/laws')).toEqual([4222033653, 2966476208, 2206845608, 3546768897]);
  });

  it("starts a stream where Deadhead's and Snowline's makeRng do", () => {
    const r = makeRng('vector-seed', 'geography');
    expect(r).toEqual({ s: [1928760978, 1524196442, 4155161821, 1066939415], n: 0 });
  });

  it("gives Deadhead's and Snowline's numbers: nextU32, nextInt, nextRange, pick", () => {
    const r = makeRng('vector-seed', 'geography');
    expect(Array.from({ length: 8 }, () => nextU32(r))).toEqual([
      224929539, 1334632645, 3880933079, 3820042199, 1897810907, 994561147, 4103040181, 264382606,
    ]);
    expect(Array.from({ length: 6 }, () => nextInt(r, 1000))).toEqual([480, 947, 222, 330, 119, 636]);
    expect(Array.from({ length: 6 }, () => nextRange(r, -5, 5))).toEqual([-1, 1, 4, -1, -2, 4]);
    expect(Array.from({ length: 6 }, () => pick(r, ['a', 'b', 'c', 'd', 'e']))).toEqual(['d', 'a', 'b', 'e', 'a', 'b']);
    expect(r).toEqual({ s: [1360646053, 608675093, 1528537410, 1066939441], n: 26 });
  });

  it("gives Deadhead's integer chance", () => {
    const r = makeRng('vector-seed', 'faults');
    expect(Array.from({ length: 12 }, () => chance(r, 1, 3))).toEqual([
      true, false, false, false, false, false, false, false, true, false, true, true,
    ]);
    expect(r).toEqual({ s: [2916707964, 1432518165, 1357785527, 3911720199], n: 12 });
  });

  it("gives Snowline's shuffle", () => {
    const r = makeRng('vector-seed', 'animals');
    expect(shuffle(r, [0, 1, 2, 3, 4, 5, 6, 7, 8, 9])).toEqual([0, 6, 5, 9, 3, 4, 2, 1, 8, 7]);
    expect(shuffle(r, ['w', 'x', 'y', 'z'])).toEqual(['w', 'x', 'y', 'z']);
    expect(r).toEqual({ s: [981066592, 2013213628, 1317995101, 279568195], n: 12 });
  });

  it("makes each game's named streams as the game does, from its own list of names", () => {
    const dh = makeStreams('42', ['geography', 'history', 'names'] as const);
    expect(dh.geography.s).toEqual([1581546779, 2748087747, 3072489282, 610165393]);
    expect(dh.history.s).toEqual([1830346638, 1692643483, 4118028688, 1280948219]);
    expect(dh.names.s).toEqual([2871429671, 806948036, 736342644, 2330536392]);
    const sl = makeStreams('42', ['worldgen', 'rules', 'protagonist'] as const);
    expect(sl.worldgen.s).toEqual([3406004194, 1104845576, 3380947207, 1681322959]);
    expect(sl.rules.s).toEqual([3352997424, 3843943669, 2388678818, 3680383496]);
    expect(sl.protagonist.s).toEqual([3127856342, 3663559936, 2456888538, 1790937120]);
  });

  it("gives Snowline's position hash", () => {
    const cases: [number, number, number, number, number][] = [
      [0, 0, 0, 0, 2746606380],
      [12345, 7, 9, 0, 352408721],
      [12345, 7, 9, 1, 4053768480],
      [-1, 191, 107, 3, 3422225013],
      [2147483647, -4, -9, 17, 2880124194],
      [987654321, 100, 50, 2, 281081691],
    ];
    for (const [seed, x, y, salt, h] of cases) expect(hash2(seed, x, y, salt), `${seed} ${x} ${y} ${salt}`).toBe(h);
  });
});

describe('the streams, on their own', () => {
  it('gives the same stream twice for the same seed and name', () => {
    const a = makeRng('seed', 'trials');
    const b = makeRng('seed', 'trials');
    expect(Array.from({ length: 100 }, () => nextU32(a))).toEqual(Array.from({ length: 100 }, () => nextU32(b)));
  });

  it('gives another stream for another name or seed', () => {
    expect(nextU32(makeRng('seed', 'a'))).not.toBe(nextU32(makeRng('seed', 'b')));
    expect(nextU32(makeRng('one', 'a'))).not.toBe(nextU32(makeRng('two', 'a')));
  });

  it('keys the streams by the names given, in that order, and one roll moves only its own', () => {
    const s = makeStreams('seed', ['x', 'y'] as const);
    expect(Object.keys(s)).toEqual(['x', 'y']);
    const y = cloneRng(s.y);
    nextU32(s.x);
    expect(s.y).toEqual(y);
  });

  it('nextInt throws on a bound of 0 or less, and stays in range', () => {
    const r = makeRng('seed', 'int');
    expect(() => nextInt(r, 0)).toThrow();
    expect(() => nextInt(r, -3)).toThrow();
    for (let i = 0; i < 1000; i++) {
      const v = nextInt(r, 7);
      expect(v >= 0 && v < 7 && Number.isInteger(v)).toBe(true);
    }
    expect(nextInt(r, 1)).toBe(0);
  });

  it('chance is never at 0 and always at den, and near num/den between', () => {
    const r = makeRng('seed', 'chance');
    let hits = 0;
    for (let i = 0; i < 6000; i++) {
      expect(chance(r, 0, 6)).toBe(false);
      expect(chance(r, 6, 6)).toBe(true);
      if (chance(r, 1, 6)) hits++;
    }
    expect(hits).toBeGreaterThan(850);
    expect(hits).toBeLessThan(1150);
  });

  it('shuffle returns a copy holding the same items, and leaves the original alone', () => {
    const r = makeRng('seed', 'shuffle');
    const items = [1, 2, 3, 4, 5, 6, 7, 8];
    const out = shuffle(r, items);
    expect(items).toEqual([1, 2, 3, 4, 5, 6, 7, 8]);
    expect([...out].sort()).toEqual(items);
    expect(shuffle(r, [])).toEqual([]);
  });

  it('cloneRng copies: the copy rolls what the original would, and the original stays put', () => {
    const r = makeRng('seed', 'clone');
    nextU32(r);
    const c = cloneRng(r);
    expect(c).toEqual(r);
    expect(c.s).not.toBe(r.s);
    const ahead = nextU32(c);
    expect(r.n).toBe(1);
    expect(nextU32(r)).toBe(ahead);
  });

  it('pick throws on an empty list', () => {
    expect(() => pick(makeRng('s', 'p'), [])).toThrow();
  });
});
