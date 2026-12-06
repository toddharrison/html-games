// Where the decks go (SPEC 2.2, 18.2): every deck at once, side by side or stacked, whichever fits the
// window with the larger tiles (stacked wins only when the window is narrow). The arrangement is in tile
// units (the "world"); a camera (camera.ts) scales and moves it onto the canvas. Pure, for tests.

import type { Plan } from '../sim/deck.ts';
import type { Node } from '../sim/state.ts';

/** A deck's used tiles in the plan's frame: its own size and shape (SPEC 8.1). */
export interface Bounds {
  x0: number;
  y0: number;
  w: number;
  h: number;
}

/** The decks placed in tile units. Deck d's frame tile (x, y) is at world (ox + x, oy + y). */
export interface Arrangement {
  arrangement: 'side' | 'stacked';
  decks: { ox: number; oy: number; bounds: Bounds }[];
  /** The world's size in tiles, labels and gaps included. */
  w: number;
  h: number;
}

export interface DeckLayout {
  /** CSS pixels per 1-metre tile. */
  scale: number;
  arrangement: 'side' | 'stacked';
  /** The top-left of each deck's frame tile 0,0 (which may lie outside the deck), CSS pixels. */
  origins: { x: number; y: number }[];
  /** Each deck's used tiles. */
  bounds: Bounds[];
  /** Height of the label row above each deck, CSS pixels. */
  label: number;
  /** The canvas, CSS pixels. */
  width: number;
  height: number;
  /** Where the picture behind the decks lies under this view. */
  back: BackFrame;
}

/**
 * The picture behind the decks (SPEC 18.2): sky, a world's limb, a pad, a field. It is laid out for the fitted
 * view with `pad` pixels to spare on every side, and moves and grows with the ship: drawn `w` by `h` at `scale`
 * pixels a tile, after a translate to (`x`, `y`) and a scale by `k` (`inBack`).
 */
export interface BackFrame {
  k: number;
  x: number;
  y: number;
  w: number;
  h: number;
  pad: number;
  scale: number;
}

/** Tiles between decks, and of label above each. */
export const GAP = 2;
export const LABEL = 1.6;
export const MIN_SCALE = 6;
/** Tiles of the picture behind the decks kept past the fitted view's edge (more than the camera's margin). */
export const BACK_PAD = 3;
/** The share of the window the fitted decks fill. */
const PAD = 0.96;

type PlanShape = Pick<Plan, 'w' | 'h' | 'decks' | 'tiles'> & { shown?: boolean[] };

/** Is tile i part of what is drawn: a tile of the deck, its roof surface, or a fixture on it. */
function shown(plan: PlanShape, i: number): boolean {
  return plan.shown ? plan.shown[i]! : plan.tiles[i] !== 'void';
}

/** The rows and columns deck `d` uses, so empty margins of the frame take no room. */
export function deckBounds(plan: PlanShape, d: number): Bounds {
  let x0 = plan.w;
  let y0 = plan.h;
  let x1 = -1;
  let y1 = -1;
  const per = plan.w * plan.h;
  for (let r = 0; r < per; r++) {
    if (!shown(plan, d * per + r)) continue;
    const x = r % plan.w;
    const y = Math.floor(r / plan.w);
    x0 = Math.min(x0, x);
    y0 = Math.min(y0, y);
    x1 = Math.max(x1, x);
    y1 = Math.max(y1, y);
  }
  return x1 < 0 ? { x0: 0, y0: 0, w: plan.w, h: plan.h } : { x0, y0, w: x1 - x0 + 1, h: y1 - y0 + 1 };
}

function side(bounds: Bounds[]): Arrangement {
  // Side by side the decks share their rows, so a ladder sits at the same height on each.
  const y0 = Math.min(...bounds.map((b) => b.y0));
  const y1 = Math.max(...bounds.map((b) => b.y0 + b.h));
  let cursor = 0;
  const decks = bounds.map((b) => {
    const d = { ox: cursor - b.x0, oy: LABEL - y0, bounds: b };
    cursor += b.w + GAP;
    return d;
  });
  return { arrangement: 'side', decks, w: cursor - GAP, h: LABEL + y1 - y0 };
}

function stacked(bounds: Bounds[]): Arrangement {
  const w = Math.max(...bounds.map((b) => b.w));
  let cursor = 0;
  const decks = bounds.map((b) => {
    const d = { ox: Math.floor((w - b.w) / 2) - b.x0, oy: cursor + LABEL - b.y0, bounds: b };
    cursor += LABEL + b.h + GAP;
    return d;
  });
  return { arrangement: 'stacked', decks, w, h: cursor - GAP };
}

function fits(a: Arrangement, width: number, height: number): number {
  return Math.min((width * PAD) / a.w, (height * PAD) / a.h);
}

/** Side by side or stacked, for a window this size. `given` replaces each deck's bounds (the builder shows margins). */
export function arrange(plan: PlanShape, width: number, height: number, given?: Bounds[]): Arrangement {
  const bounds = given ?? Array.from({ length: plan.decks }, (_, d) => deckBounds(plan, d));
  const a = side(bounds);
  const b = stacked(bounds);
  return fits(b, width, height) > fits(a, width, height) * 1.05 ? b : a;
}

/** The whole-pixel tile size that fits every deck: the default view and the zoom-out limit (SPEC 18.2). */
export function fitScale(a: Arrangement, width: number, height: number): number {
  return Math.max(MIN_SCALE, Math.floor(fits(a, width, height)));
}

/** The canvas layout for a tile size and the world point at the canvas centre. */
export function layoutAt(a: Arrangement, scale: number, cx: number, cy: number, width: number, height: number): DeckLayout {
  const x = Math.round(width / 2 - cx * scale);
  const y = Math.round(height / 2 - cy * scale);
  // The fitted view's own corner and tile size: the picture behind is laid out for that, and follows the ship from it.
  const fit = fitScale(a, width, height);
  const k = scale / fit;
  const pad = BACK_PAD * fit;
  const fx = Math.round(width / 2 - (a.w / 2) * fit);
  const fy = Math.round(height / 2 - (a.h / 2) * fit);
  return {
    scale,
    arrangement: a.arrangement,
    origins: a.decks.map((d) => ({ x: x + Math.round(d.ox * scale), y: y + Math.round(d.oy * scale) })),
    bounds: a.decks.map((d) => d.bounds),
    label: Math.round(LABEL * scale),
    width,
    height,
    back: { k, x: x - (fx + pad) * k, y: y - (fy + pad) * k, w: width + 2 * pad, h: height + 2 * pad, pad, scale: fit },
  };
}

/** Draw in the frame of the picture behind the decks: `draw` works in its own pixels, `b.w` by `b.h`. */
export function inBack(ctx: Pick<CanvasRenderingContext2D, 'save' | 'translate' | 'scale' | 'restore'>, b: BackFrame, draw: () => void): void {
  ctx.save();
  ctx.translate(b.x, b.y);
  ctx.scale(b.k, b.k);
  draw();
  ctx.restore();
}

/** Every deck fitted to the window, centred. */
export function layoutDecks(plan: PlanShape, width: number, height: number): DeckLayout {
  const a = arrange(plan, width, height);
  return layoutAt(a, fitScale(a, width, height), a.w / 2, a.h / 2, width, height);
}

/** The tile under a point, or null if the point is off every deck. */
export function tileAtPoint(layout: DeckLayout, px: number, py: number): Node | null {
  for (let deck = 0; deck < layout.origins.length; deck++) {
    const o = layout.origins[deck]!;
    const b = layout.bounds[deck]!;
    const x = Math.floor((px - o.x) / layout.scale);
    const y = Math.floor((py - o.y) / layout.scale);
    if (x >= b.x0 && x < b.x0 + b.w && y >= b.y0 && y < b.y0 + b.h) return { deck, x, y };
  }
  return null;
}

/** The top-left of a tile, CSS pixels. */
export function tileOrigin(layout: DeckLayout, n: Node): { x: number; y: number } {
  const o = layout.origins[n.deck]!;
  return { x: o.x + n.x * layout.scale, y: o.y + n.y * layout.scale };
}
