// The screen's centre (SPEC 2.2, 18.2): all decks at once, side by side, stacked when the window is narrow,
// fitted by default; the camera zooms from the fit to 48 px a tile and pans, held to the ship; a click finds
// the tile it fell on through the camera; trouble off screen is marked at the edge.

import { describe, expect, it } from 'vitest';
import { getPlan } from '../src/sim/plans.ts';
import { cameraLayout, centreOn, clampCamera, edgeMarker, FIT, MARGIN, MAX_SCALE, panBy, scaleOf, zoomAt, type Viewport } from '../src/render/camera.ts';
import { arrange, BACK_PAD, deckBounds, layoutDecks, tileAtPoint, tileOrigin } from '../src/render/layout.ts';

const plan = getPlan('dray');

function view(width: number, height: number): Viewport {
  return { a: arrange(plan, width, height), width, height };
}

function walkables(): { deck: number; x: number; y: number }[] {
  const out = [];
  for (let i = 0; i < plan.tiles.length; i++) {
    if (!plan.walkable[i]) continue;
    const deck = Math.floor(i / (plan.w * plan.h));
    const r = i - deck * plan.w * plan.h;
    out.push({ deck, x: r % plan.w, y: Math.floor(r / plan.w) });
  }
  return out;
}

describe('deck layout', () => {
  it('trims each deck to the rows and columns it uses', () => {
    for (let d = 0; d < plan.decks; d++) {
      const b = deckBounds(plan, d);
      expect(b.w).toBeLessThanOrEqual(plan.w);
      expect(b.h).toBeLessThanOrEqual(plan.h);
    }
  });

  it('puts the decks side by side in a wide window, inside it', () => {
    const l = layoutDecks(plan, 900, 560);
    expect(l.arrangement).toBe('side');
    expect(l.origins[1]!.x).toBeGreaterThan(l.origins[0]!.x);
    expect(l.origins[1]!.y).toBe(l.origins[0]!.y);
    expect(l.scale).toBeGreaterThanOrEqual(14);
    for (const n of walkables()) {
      const o = tileOrigin(l, n);
      expect(o.x).toBeGreaterThanOrEqual(0);
      expect(o.y).toBeGreaterThanOrEqual(0);
      expect(o.x + l.scale).toBeLessThanOrEqual(900);
      expect(o.y + l.scale).toBeLessThanOrEqual(560);
    }
  });

  it('stacks them when the window is narrow', () => {
    const l = layoutDecks(plan, 300, 1400);
    expect(l.arrangement).toBe('stacked');
    expect(l.origins[1]!.y).toBeGreaterThan(l.origins[0]!.y);
  });

  it('finds every walkable tile under its own centre, fitted and zoomed', () => {
    const v = view(1000, 640);
    for (const cam of [FIT, { fit: false, z: 40, cx: 20, cy: 12 }]) {
      const l = cameraLayout(v, cam);
      for (const n of walkables()) {
        const o = tileOrigin(l, n);
        if (o.x < 0 || o.y < 0 || o.x > 1000 || o.y > 640) continue;
        expect(tileAtPoint(l, o.x + l.scale / 2, o.y + l.scale / 2)).toEqual(n);
      }
    }
    expect(tileAtPoint(layoutDecks(plan, 1000, 640), -50, -50)).toBeNull();
  });
});

describe('the camera (SPEC 18.2)', () => {
  const v = view(926, 560);

  it('fits every deck by default, and that is as far out as it goes', () => {
    const fit = cameraLayout(v, FIT);
    expect(fit).toEqual(layoutDecks(plan, 926, 560));
    expect(zoomAt(v, FIT, 0.5, 100, 100)).toEqual(FIT);
    const inThenOut = zoomAt(v, zoomAt(v, FIT, 2, 300, 200), 0.25, 300, 200);
    expect(inThenOut).toEqual(FIT);
  });

  it('zooms in to 48 px a tile and no further', () => {
    let c = FIT;
    for (let i = 0; i < 40; i++) c = zoomAt(v, c, 1.3, 463, 280);
    expect(scaleOf(v, c)).toBe(MAX_SCALE);
  });

  it('keeps the point under the cursor where it is', () => {
    const before = cameraLayout(v, FIT);
    const n = { deck: 0, x: 10, y: 8 };
    const o = tileOrigin(before, n);
    const px = o.x + before.scale / 2;
    const py = o.y + before.scale / 2;
    const after = cameraLayout(v, zoomAt(v, FIT, 2, px, py));
    expect(after.scale).toBeGreaterThan(before.scale);
    // Rows keep their place; columns too, unless the zoomed ship still fits across and is centred.
    const hit = tileAtPoint(after, px, py)!;
    expect(hit.y).toBe(n.y);
    if (plan.decks * after.bounds[0]!.w * after.scale > 926) expect(hit).toEqual(n);
  });

  it('pans, but never loses the ship', () => {
    const z = zoomAt(v, FIT, 2.5, 463, 280);
    const far = panBy(v, z, 100000, 100000);
    const l = cameraLayout(v, far);
    // Held at the world's top-left corner, with at most the margin of empty space showing past it.
    const worldX = l.origins[0]!.x - Math.round(v.a.decks[0]!.ox * l.scale);
    const worldY = l.origins[0]!.y - Math.round(v.a.decks[0]!.oy * l.scale);
    expect(Math.abs(worldX - MARGIN * l.scale)).toBeLessThanOrEqual(1);
    expect(Math.abs(worldY - MARGIN * l.scale)).toBeLessThanOrEqual(1);
    // Panning the fitted view does nothing.
    expect(panBy(v, FIT, 50, 50)).toEqual(FIT);
  });

  it('centres on a tile, zooming in from the fit', () => {
    const c = centreOn(v, FIT, 1, 10, 12);
    expect(c.fit).toBe(false);
    const l = cameraLayout(v, c);
    const o = tileOrigin(l, { deck: 1, x: 10, y: 12 });
    // Taller than the window when zoomed: centred on its row. (Narrower: centred as a whole.)
    expect(Math.abs(o.y + l.scale / 2 - 280)).toBeLessThanOrEqual(l.scale);
    expect(clampCamera(v, c)).toEqual(c);
  });

  it('marks what is off screen at the edge, pointing at it', () => {
    expect(edgeMarker(800, 600, 400, 300, 20)).toBeNull();
    const right = edgeMarker(800, 600, 2000, 300, 20)!;
    expect(right.x).toBeCloseTo(780);
    expect(right.y).toBeCloseTo(300);
    expect(right.angle).toBeCloseTo(0);
    const up = edgeMarker(800, 600, 400, -900, 20)!;
    expect(up.y).toBeCloseTo(20);
    expect(up.angle).toBeCloseTo(-Math.PI / 2);
  });
});

// The picture behind the decks (sky, a world's limb, a pad, a field) is the ship's surroundings: it pans and
// zooms with her (the user, 2026-12-05).
describe('the frame behind the decks', () => {
  /** Where a tile's corner lies in the frame's own pixels under a layout. */
  const inFrame = (l: ReturnType<typeof layoutDecks>, n: { deck: number; x: number; y: number }) => {
    const o = tileOrigin(l, n);
    return { x: (o.x - l.back.x) / l.back.k, y: (o.y - l.back.y) / l.back.k };
  };

  it('fitted, is the window with tiles to spare on every side', () => {
    const l = layoutDecks(plan, 1200, 700);
    expect(l.back.k).toBe(1);
    expect(l.back.scale).toBe(l.scale);
    expect(l.back.pad).toBe(BACK_PAD * l.scale);
    expect(l.back.x).toBe(-l.back.pad);
    expect(l.back.y).toBe(-l.back.pad);
    expect(l.back.w).toBe(1200 + 2 * l.back.pad);
    expect(l.back.h).toBe(700 + 2 * l.back.pad);
  });

  it('keeps every tile on the same spot of it, zoomed and panned', () => {
    const v = view(1200, 700);
    const fit = cameraLayout(v, FIT);
    let c = zoomAt(v, FIT, 2.5, 300, 200);
    c = panBy(v, c, -180, 90);
    const l = cameraLayout(v, c);
    expect(l.scale).toBeGreaterThan(fit.scale);
    expect(l.back.k).toBeCloseTo(l.scale / fit.scale);
    for (const n of walkables().filter((_, i) => i % 17 === 0)) {
      const a = inFrame(fit, n);
      const b = inFrame(l, n);
      // Deck origins are rounded to whole pixels: within a pixel of the fitted view's.
      expect(Math.abs(a.x - b.x)).toBeLessThan(1);
      expect(Math.abs(a.y - b.y)).toBeLessThan(1);
    }
  });

  it('covers the window wherever the camera may go', () => {
    const v = view(1200, 700);
    for (const [f, dx, dy] of [[1.3, 0, 0], [2, 5000, 5000], [2, -5000, -5000], [6, 5000, -5000], [6, -5000, 5000]] as const) {
      const l = cameraLayout(v, panBy(v, zoomAt(v, FIT, f, 600, 350), dx, dy));
      expect(l.back.x).toBeLessThanOrEqual(0);
      expect(l.back.y).toBeLessThanOrEqual(0);
      expect(l.back.x + l.back.w * l.back.k).toBeGreaterThanOrEqual(1200);
      expect(l.back.y + l.back.h * l.back.k).toBeGreaterThanOrEqual(700);
    }
  });
});
