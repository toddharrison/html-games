// The opening (SPEC 19.2): a new run from the form opens on the whole island, holds, then moves in on the scientist
// to the closest zoom; the page starts the clock and follows when it arrives (platform/app.ts). Pure, for tests: the
// page asks here for the view at each frame.

import type { View } from '../render/camera.ts';

/** The opening's timings, real ms *(tuning, provisional, Q69)*: the hold on the whole island, then the move in. */
export const OPENING = { holdMs: 2000, moveMs: 2400 };

/**
 * The view `ms` after the opening began, from `from` (the whole island) to `to` (the scientist, closest); null once
 * it has arrived. The zoom eases in and out at an even rate of scale, and the centre moves with the picture's width,
 * so the picture's edges move straight and stay inside the island when both ends do.
 */
export function openingView(from: View, to: View, ms: number): View | null {
  if (ms < OPENING.holdMs) return from;
  const t = (ms - OPENING.holdMs) / OPENING.moveMs;
  if (t >= 1) return null;
  const e = t * t * (3 - 2 * t);
  const ppc = from.ppc * (to.ppc / from.ppc) ** e;
  const span = 1 / from.ppc - 1 / to.ppc;
  const u = span === 0 ? e : (1 / from.ppc - 1 / ppc) / span;
  return { cx: from.cx + (to.cx - from.cx) * u, cy: from.cy + (to.cy - from.cy) * u, ppc };
}
