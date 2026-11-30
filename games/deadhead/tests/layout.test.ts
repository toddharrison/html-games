// The screen's centre (SPEC 18.2): all decks at once, side by side, stacked when the window is narrow,
// scaled to fit; a click finds the tile it fell on.

import { describe, expect, it } from 'vitest';
import { getPlan } from '../src/sim/deck.ts';
import { layoutDecks, planBounds, tileAtPoint, tileOrigin } from '../src/render/layout.ts';

const plan = getPlan('dray');

describe('deck layout', () => {
  it('trims the grid to the rows and columns any deck uses', () => {
    expect(planBounds(plan)).toEqual({ x0: 1, y0: 1, w: 13, h: 36 });
  });

  it('puts the decks side by side in a wide window, inside it', () => {
    const l = layoutDecks(plan, 900, 560);
    expect(l.arrangement).toBe('side');
    expect(l.origins[1]!.x).toBeGreaterThan(l.origins[0]!.x);
    expect(l.origins[1]!.y).toBe(l.origins[0]!.y);
    expect(l.scale).toBeGreaterThanOrEqual(14);
    for (const d of [0, 1]) {
      const a = tileOrigin(l, { deck: d, x: 1, y: 1 });
      const z = tileOrigin(l, { deck: d, x: 14, y: 37 });
      expect(a.x).toBeGreaterThanOrEqual(0);
      expect(a.y).toBeGreaterThanOrEqual(0);
      expect(z.x).toBeLessThanOrEqual(900);
      expect(z.y).toBeLessThanOrEqual(560);
    }
  });

  it('stacks them when the window is narrow', () => {
    const l = layoutDecks(plan, 300, 1400);
    expect(l.arrangement).toBe('stacked');
    expect(l.origins[1]!.y).toBeGreaterThan(l.origins[0]!.y);
  });

  it('finds every walkable tile under its own centre', () => {
    const l = layoutDecks(plan, 1000, 640);
    for (let i = 0; i < plan.tiles.length; i++) {
      if (!plan.walkable[i]) continue;
      const deck = Math.floor(i / (plan.w * plan.h));
      const r = i - deck * plan.w * plan.h;
      const n = { deck, x: r % plan.w, y: Math.floor(r / plan.w) };
      const o = tileOrigin(l, n);
      expect(tileAtPoint(l, plan, o.x + l.scale / 2, o.y + l.scale / 2)).toEqual(n);
    }
    expect(tileAtPoint(l, plan, -50, -50)).toBeNull();
  });
});
