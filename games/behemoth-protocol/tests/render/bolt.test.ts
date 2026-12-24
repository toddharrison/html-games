import { describe, expect, it } from 'vitest';
import { BOLT, boltAlpha, boltLegs, makeJags } from '../../src/render/effects/bolt';
import { Rng } from '../../src/sim/rng';

const rng = new Rng(11);
const rand = () => rng.next();
/** Muzzle, then two units struck. */
const points = [
  { x: 0, y: 0 },
  { x: 80, y: 10 },
  { x: 120, y: 50 },
];

describe('pinned bolts', () => {
  it('starts its first leg at the root it is given, and keeps its far end and leaps on what they struck', () => {
    const jags = makeJags(points, true, rand);
    const moved = { x: 12, y: -5 };
    const [first, second] = boltLegs(points, moved, jags);
    expect(first![0]).toEqual(moved);
    expect(first!.at(-1)).toEqual(points[1]);
    expect(second![0]).toEqual(points[1]);
    expect(second!.at(-1)).toEqual(points[2]);
  });

  it('keeps its shape as the root moves: the same steps, the same jag at each', () => {
    const jags = makeJags(points, false, rand);
    const a = boltLegs(points, points[0]!, jags);
    const b = boltLegs(points, { x: 6, y: 4 }, jags);
    expect(b[0]!.length).toBe(a[0]!.length);
    // The leaps after the first don't move at all.
    expect(b[1]).toEqual(a[1]);
  });

  it('jags no further sideways than its kind allows, and not at the ends', () => {
    for (const heavy of [true, false]) {
      for (const leg of makeJags(points, heavy, rand)) {
        expect(leg[0]).toBe(0);
        expect(leg.at(-1)).toBe(0);
        for (const j of leg) expect(Math.abs(j)).toBeLessThanOrEqual((heavy ? BOLT.jag.heavy : BOLT.jag.light) / 2);
      }
    }
  });

  it('holds full strength until it reshapes, then fades out: the arc projector slower than the tesla coil', () => {
    expect(boltAlpha(0.03, true)).toBe(1);
    expect(boltAlpha(BOLT.reshape + 0.1, true)!).toBeLessThan(1);
    expect(boltAlpha(BOLT.reshape + 0.1, true)!).toBeGreaterThan(boltAlpha(BOLT.reshape + 0.1, false) ?? 0);
    expect(boltAlpha(BOLT.reshape + BOLT.fade.light, false)).toBeNull();
    expect(boltAlpha(BOLT.reshape + BOLT.fade.heavy, true)).toBeNull();
  });
});
