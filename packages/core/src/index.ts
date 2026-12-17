// `@html-games/core`: the pure part, safe in a game's sim (streams, integer maths, the state hash, the save
// envelope, the shortest path). No browser or Node API, and it passes the same determinism rules a game's `sim/` does
// (tests/guard.test.ts scans these files). The page's helpers are `@html-games/core/platform`; the tests' guard is
// `@html-games/core/guard`.

export {
  chance,
  cloneRng,
  hash2,
  hashString,
  makeRng,
  makeStreams,
  nextInt,
  nextRange,
  nextU32,
  pick,
  shuffle,
  type RngState,
} from './rng.ts';
export { clamp, dist, isqrt, lerp, scale } from './math.ts';
export { canonicalJson, fnv1a, hashValue } from './hash.ts';
export { openEnvelope, sealEnvelope, type Opened, type Refusal, type SaveHeader } from './save.ts';
export { dijkstra, type Neighbours } from './path.ts';
