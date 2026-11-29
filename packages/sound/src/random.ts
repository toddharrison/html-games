// The sound's own randomness: no two shots alike, gusts that never repeat, a bird now and then. It is
// apart from a game's simulation (which has its own seeded streams, and must never see this one).
//
// Live, it is `Math.random`: what's heard depends on the wall clock anyway, and should differ every time.
// In an offline render it is seeded, so the same code renders the same samples twice, and a change to the
// code can be told from the sound's own variety. For that, every roll in a game's sound code goes through
// one `dice()`, never `Math.random` directly.

export type Random = () => number;

/** A small seeded generator (mulberry32): the same seed gives the same run of numbers in 0 to 1. */
export function seeded(seed: number): Random {
  return () => {
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export interface Dice {
  /** A number in 0 to 1. */
  (): number;
  /** Rolls `source` from now on (null: `Math.random` again). Returns what it rolled before. */
  use(source: Random | null): Random | null;
  /**
   * Rolls `source` while `fn` runs, then what it rolled before. For a render in a page where the game
   * is also playing: the render's own code rolls its seed, and everything else is left alone.
   * (`fn` must not be async: only what runs before it returns is covered.)
   */
  during<T>(source: Random | null, fn: () => T): T;
}

/** A source of randomness that can be swapped for a seeded one. `Math.random` until told otherwise. */
export function dice(): Dice {
  let source: Random | null = null;
  const roll = (() => (source ? source() : Math.random())) as Dice;
  roll.use = (next) => {
    const was = source;
    source = next;
    return was;
  };
  roll.during = (next, fn) => {
    const was = roll.use(next);
    try {
      return fn();
    } finally {
      source = was;
    }
  };
  return roll;
}
