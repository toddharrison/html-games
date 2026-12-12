// The opening (SPEC 19.2): the whole island held, then the move in on the scientist, landing exactly there.

import { describe, expect, it } from 'vitest';
import type { View } from '../src/render/camera.ts';
import { OPENING, openingView } from '../src/ui/opening.ts';

describe('the opening (SPEC 19.2)', () => {
  // The whole island (192 cells across, fitted to 1366 px) and the scientist at the closest zoom, near its left.
  const W = 1366;
  const from: View = { cx: 96, cy: 54, ppc: W / 192 };
  const to: View = { cx: W / 2 / 32 + 1, cy: 70, ppc: 32 };

  it('holds on the whole island, then arrives where it was going', () => {
    expect(openingView(from, to, 0)).toEqual(from);
    expect(openingView(from, to, OPENING.holdMs - 1)).toEqual(from);
    const near = openingView(from, to, OPENING.holdMs + OPENING.moveMs - 1)!;
    expect(near.ppc).toBeCloseTo(to.ppc, 3);
    expect(near.cx).toBeCloseTo(to.cx, 2);
    expect(openingView(from, to, OPENING.holdMs + OPENING.moveMs)).toBeNull();
  });

  it('closes in all the way, and the picture never leaves the island', () => {
    let last = from.ppc;
    for (let ms = OPENING.holdMs; ms < OPENING.holdMs + OPENING.moveMs; ms += 50) {
      const v = openingView(from, to, ms)!;
      expect(v.ppc).toBeGreaterThanOrEqual(last);
      last = v.ppc;
      const half = W / 2 / v.ppc;
      expect(v.cx - half).toBeGreaterThanOrEqual(-1e-9);
      expect(v.cx + half).toBeLessThanOrEqual(192 + 1e-9);
    }
  });
});
