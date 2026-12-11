import { describe, expect, it } from 'vitest';
import { clamp, dist, isqrt, lerp, scale } from '../src/index.ts';

describe('integer maths', () => {
  it('isqrt is the largest r with r * r <= n, at the edges too', () => {
    expect(isqrt(0)).toBe(0);
    expect(isqrt(1)).toBe(1);
    expect(isqrt(2)).toBe(1);
    expect(isqrt(3)).toBe(1);
    expect(isqrt(4)).toBe(2);
    expect(isqrt(99)).toBe(9);
    expect(isqrt(100)).toBe(10);
    expect(isqrt(2 ** 52)).toBe(2 ** 26);
    expect(isqrt(2 ** 52 - 1)).toBe(2 ** 26 - 1);
    for (let n = 0; n < 2000; n++) {
      const r = isqrt(n);
      expect(r * r <= n && (r + 1) * (r + 1) > n).toBe(true);
    }
    expect(() => isqrt(-1)).toThrow();
  });

  it('clamp holds a value to its range, ends included', () => {
    expect(clamp(5, 0, 10)).toBe(5);
    expect(clamp(-1, 0, 10)).toBe(0);
    expect(clamp(11, 0, 10)).toBe(10);
    expect(clamp(10, 0, 10)).toBe(10);
  });

  it('dist rounds down', () => {
    expect(dist(0, 0, 3, 4)).toBe(5);
    expect(dist(0, 0, 1, 1)).toBe(1);
    expect(dist(-2, -2, 2, 2)).toBe(5);
    expect(dist(7, 7, 7, 7)).toBe(0);
  });

  it('scale rounds down, toward minus infinity for negatives', () => {
    expect(scale(10, 1, 3)).toBe(3);
    expect(scale(300, 3, 2)).toBe(450);
    expect(scale(-10, 1, 3)).toBe(-4);
    expect(scale(0, 5, 7)).toBe(0);
  });

  it('lerp runs lo to hi over 0 to den, clamped outside', () => {
    expect(lerp(10, 20, 0, 4)).toBe(10);
    expect(lerp(10, 20, 4, 4)).toBe(20);
    expect(lerp(10, 20, 1, 4)).toBe(12);
    expect(lerp(10, 20, -3, 4)).toBe(10);
    expect(lerp(10, 20, 9, 4)).toBe(20);
    expect(lerp(20, 10, 1, 4)).toBe(17);
  });
});
