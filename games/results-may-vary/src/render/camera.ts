// The camera over the cutaway (SPEC 19.2, 19.3): the whole island fitted is the default and the furthest out;
// zoom in to 64 px a cell, pan, held to the world. UI state, never in GameState. Pure, for tests: the page keeps a
// View and asks here for the next one. Deadhead's render/camera.ts, for one grid.
//
// A view is the cell at the centre of the picture (`cx`, `cy`, in cells, fractional) and the pixels a cell takes
// (`ppc`, fractional). The screen is the canvas's CSS size; its top `top` pixels are under the strip, so the
// picture's centre is the middle of what lies below the strip.

/** The most CSS pixels a cell is drawn at (unless the fitted view is already bigger) *(tuning)*. */
export const MAX_PPC = 64;
/** How close the run's opening moves in to on the scientist, CSS pixels a cell *(tuning)*. */
export const OPENING_PPC = 32;

export interface View {
  cx: number;
  cy: number;
  ppc: number;
}

export interface Screen {
  w: number;
  h: number;
  /** The strip's height: the picture starts below it. */
  top: number;
}

/** What the camera needs of the world: its size in cells. */
export interface Grid {
  w: number;
  h: number;
}

/** The pixels a cell takes with the whole grid in the picture. */
export function fitPpc(g: Grid, sc: Screen): number {
  return Math.max(0.01, Math.min(sc.w / g.w, (sc.h - sc.top) / g.h));
}

/** The whole grid in the picture, centred. */
export function fitView(g: Grid, sc: Screen): View {
  return { cx: g.w / 2, cy: g.h / 2, ppc: fitPpc(g, sc) };
}

/** Keep a centre where the grid stays in the picture: centred on an axis it fits, else held to its edges. */
function clampAxis(centre: number, world: number, span: number, ppc: number): number {
  const half = span / 2 / ppc;
  if (world <= span / ppc) return world / 2;
  return Math.max(half, Math.min(world - half, centre));
}

/** The view made legal: zoom between the fit and the most, the grid held in the picture. */
export function clampView(g: Grid, sc: Screen, v: View): View {
  const fit = fitPpc(g, sc);
  const ppc = Math.max(fit, Math.min(Math.max(MAX_PPC, fit), v.ppc));
  return { cx: clampAxis(v.cx, g.w, sc.w, ppc), cy: clampAxis(v.cy, g.h, sc.h - sc.top, ppc), ppc };
}

/** Where a point in cells lands on the screen, in CSS pixels. */
export function cellToScreen(v: View, sc: Screen, x: number, y: number): { x: number; y: number } {
  return { x: sc.w / 2 + (x - v.cx) * v.ppc, y: sc.top + (sc.h - sc.top) / 2 + (y - v.cy) * v.ppc };
}

/** The point in cells (fractional) under a screen point. */
export function screenToCell(v: View, sc: Screen, px: number, py: number): { x: number; y: number } {
  return { x: v.cx + (px - sc.w / 2) / v.ppc, y: v.cy + (py - sc.top - (sc.h - sc.top) / 2) / v.ppc };
}

/** Zoom by `factor`, keeping the point under (px, py) where it is. */
export function zoomAt(g: Grid, sc: Screen, v: View, factor: number, px: number, py: number): View {
  const at = screenToCell(v, sc, px, py);
  const fit = fitPpc(g, sc);
  const ppc = Math.max(fit, Math.min(Math.max(MAX_PPC, fit), v.ppc * factor));
  const moved: View = { cx: v.cx, cy: v.cy, ppc };
  const after = screenToCell(moved, sc, px, py);
  return clampView(g, sc, { cx: v.cx + at.x - after.x, cy: v.cy + at.y - after.y, ppc });
}

/** Move the view by screen pixels: a drag moves the island with the pointer. */
export function panBy(g: Grid, sc: Screen, v: View, dx: number, dy: number): View {
  return clampView(g, sc, { cx: v.cx - dx / v.ppc, cy: v.cy - dy / v.ppc, ppc: v.ppc });
}
