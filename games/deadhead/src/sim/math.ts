// Integer maths shared by the sim (SPEC 17.3): no transcendental Math calls and no `**`, so every engine
// gives the same answer.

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

/** Linear interpolation over whole numbers: lo at t = 0, hi at t = den. */
export function lerp(lo: number, hi: number, t: number, den: number): number {
  return lo + Math.floor(((hi - lo) * clamp(t, 0, den)) / den);
}

/** Sixteen directions as whole-number unit vectors (x 1000), for laying things out round a centre. */
export const DIRECTIONS: readonly (readonly [number, number])[] = [
  [1000, 0], [924, 383], [707, 707], [383, 924], [0, 1000], [-383, 924], [-707, 707], [-924, 383],
  [-1000, 0], [-924, -383], [-707, -707], [-383, -924], [0, -1000], [383, -924], [707, -707], [924, -383],
];

/** Do segments ab and cd cross (sharing an end doesn't count)? Exact on whole numbers. */
export function segmentsCross(
  ax: number, ay: number, bx: number, by: number,
  cx: number, cy: number, dx: number, dy: number,
): boolean {
  const o = (px: number, py: number, qx: number, qy: number, rx: number, ry: number) =>
    Math.sign((qx - px) * (ry - py) - (qy - py) * (rx - px));
  if ((ax === cx && ay === cy) || (ax === dx && ay === dy) || (bx === cx && by === cy) || (bx === dx && by === dy)) return false;
  const o1 = o(ax, ay, bx, by, cx, cy);
  const o2 = o(ax, ay, bx, by, dx, dy);
  const o3 = o(cx, cy, dx, dy, ax, ay);
  const o4 = o(cx, cy, dx, dy, bx, by);
  return o1 !== o2 && o3 !== o4 && o1 !== 0 && o2 !== 0 && o3 !== 0 && o4 !== 0;
}
