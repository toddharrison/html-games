// Where the decks go on the canvas (SPEC 18.2): all decks at once, scaled to fit, side by side or stacked,
// whichever gives the larger tiles (stacked wins only when the window is narrow). Pure, for tests.

import type { Plan } from '../sim/deck.ts';
import type { Node } from '../sim/state.ts';

export interface DeckLayout {
  /** CSS pixels per 1-metre tile. */
  scale: number;
  arrangement: 'side' | 'stacked';
  /** The top-left of each deck's whole grid (tile 0,0, which may lie in the trimmed margin), CSS pixels. */
  origins: { x: number; y: number }[];
  /** Height of the label row above each deck, CSS pixels. */
  label: number;
  /** The first row any deck uses: deck labels sit above it. */
  top: number;
  width: number;
  height: number;
}

/** Tiles between decks, and of label above each. */
const GAP = 2;
const LABEL = 1.6;
const MIN_SCALE = 6;

/** The rows and columns any deck uses, so empty margins of the grid take no room. */
export function planBounds(plan: Pick<Plan, 'w' | 'h' | 'decks' | 'tiles'>): { x0: number; y0: number; w: number; h: number } {
  let x0 = plan.w;
  let y0 = plan.h;
  let x1 = -1;
  let y1 = -1;
  plan.tiles.forEach((t, i) => {
    if (t === 'void') return;
    const r = i % (plan.w * plan.h);
    const x = r % plan.w;
    const y = Math.floor(r / plan.w);
    x0 = Math.min(x0, x);
    y0 = Math.min(y0, y);
    x1 = Math.max(x1, x);
    y1 = Math.max(y1, y);
  });
  return x1 < 0 ? { x0: 0, y0: 0, w: plan.w, h: plan.h } : { x0, y0, w: x1 - x0 + 1, h: y1 - y0 + 1 };
}

export function layoutDecks(plan: Pick<Plan, 'w' | 'h' | 'decks' | 'tiles'>, width: number, height: number): DeckLayout {
  const n = plan.decks;
  const b = planBounds(plan);
  const sideW = n * b.w + (n - 1) * GAP;
  const sideH = b.h + LABEL;
  const stackW = b.w;
  const stackH = n * (b.h + LABEL) + (n - 1) * GAP;
  const pad = 0.96;
  const side = Math.min((width * pad) / sideW, (height * pad) / sideH);
  const stacked = Math.min((width * pad) / stackW, (height * pad) / stackH);
  const arrangement = stacked > side * 1.05 ? 'stacked' : 'side';
  const scale = Math.max(MIN_SCALE, Math.floor(arrangement === 'side' ? side : stacked));
  const usedW = (arrangement === 'side' ? sideW : stackW) * scale;
  const usedH = (arrangement === 'side' ? sideH : stackH) * scale;
  const x0 = Math.round((width - usedW) / 2);
  const y0 = Math.round((height - usedH) / 2);
  const label = Math.round(LABEL * scale);
  const origins = Array.from({ length: n }, (_, d) =>
    arrangement === 'side'
      ? { x: x0 + (d * (b.w + GAP) - b.x0) * scale, y: y0 + label - b.y0 * scale }
      : { x: x0 - b.x0 * scale, y: y0 + label + (d * (b.h + LABEL + GAP) - b.y0) * scale },
  );
  return { scale, arrangement, origins, label, top: b.y0, width, height };
}

/** The tile under a point, or null if the point is off every deck's grid. */
export function tileAtPoint(layout: DeckLayout, plan: Pick<Plan, 'w' | 'h'>, px: number, py: number): Node | null {
  for (let deck = 0; deck < layout.origins.length; deck++) {
    const o = layout.origins[deck]!;
    const x = Math.floor((px - o.x) / layout.scale);
    const y = Math.floor((py - o.y) / layout.scale);
    if (x >= 0 && x < plan.w && y >= 0 && y < plan.h) return { deck, x, y };
  }
  return null;
}

/** The top-left of a tile, CSS pixels. */
export function tileOrigin(layout: DeckLayout, n: Node): { x: number; y: number } {
  const o = layout.origins[n.deck]!;
  return { x: o.x + n.x * layout.scale, y: o.y + n.y * layout.scale };
}
