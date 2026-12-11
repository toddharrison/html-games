// Integer maths: no transcendental Math calls and no `**`, so every engine gives the same answer. Deadhead's.

/** The integer square root: the largest r with r * r <= n, for n >= 0. Newton's method on integers. */
export function isqrt(n: number): number {
  if (n < 0) throw new Error('isqrt of a negative number');
  if (n < 2) return n;
  let x = n;
  let y = Math.floor((x + 1) / 2);
  while (y < x) {
    x = y;
    y = Math.floor((x + Math.floor(n / x)) / 2);
  }
  return x;
}

export function clamp(v: number, lo: number, hi: number): number {
  return v < lo ? lo : v > hi ? hi : v;
}

/** Whole-number distance between two points (rounded down). */
export function dist(ax: number, ay: number, bx: number, by: number): number {
  const dx = ax - bx;
  const dy = ay - by;
  return isqrt(dx * dx + dy * dy);
}

/** `v * num / den`, rounded down, for whole numbers. */
export function scale(v: number, num: number, den: number): number {
  return Math.floor((v * num) / den);
}

/** Linear interpolation over whole numbers: lo at t = 0, hi at t = den, t clamped to that range. */
export function lerp(lo: number, hi: number, t: number, den: number): number {
  return lo + Math.floor(((hi - lo) * clamp(t, 0, den)) / den);
}
