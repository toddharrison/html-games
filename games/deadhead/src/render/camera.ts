// The camera over the decks (SPEC 2.2, 18.2): fitting every deck is the default and the zoom-out limit;
// zoom in to about 48 px a tile, pan, held to the ship. UI state, never in GameState. Pure, for tests:
// the UI keeps a Camera and asks here for the next one.

import { fitScale, layoutAt, type Arrangement, type DeckLayout } from './layout.ts';

/** The most CSS pixels a tile is drawn at (unless the fitted view is already bigger). */
export const MAX_SCALE = 48;
/** World tiles the view may run past the ship's edge when zoomed in. */
export const MARGIN = 2;

/**
 * `fit`: every deck fitted, whatever the window does. Otherwise `z` is the wanted tile size (a float, so
 * small wheel steps add up; tiles are drawn at whole pixels) and `cx, cy` the world point at the centre.
 */
export interface Camera {
  fit: boolean;
  z: number;
  cx: number;
  cy: number;
}

export const FIT: Camera = { fit: true, z: 0, cx: 0, cy: 0 };

export interface Viewport {
  a: Arrangement;
  width: number;
  height: number;
}

export function minScale(v: Viewport): number {
  return fitScale(v.a, v.width, v.height);
}

export function maxScale(v: Viewport): number {
  return Math.max(MAX_SCALE, minScale(v));
}

/** The whole-pixel tile size a camera draws at. */
export function scaleOf(v: Viewport, c: Camera): number {
  if (c.fit) return minScale(v);
  return Math.max(minScale(v), Math.min(maxScale(v), Math.round(c.z)));
}

/** Keep the centre where the ship stays on screen: centred on an axis the ship fits, else held to its edges. */
function clampAxis(centre: number, world: number, view: number, scale: number): number {
  const half = view / 2 / scale;
  if (world <= view / scale) return world / 2;
  return Math.max(half - MARGIN, Math.min(world - half + MARGIN, centre));
}

/** The camera made legal for this viewport: zoomed out to the fit, it becomes the fit. */
export function clampCamera(v: Viewport, c: Camera): Camera {
  if (c.fit || c.z <= minScale(v)) return FIT;
  const s = scaleOf(v, c);
  const z = Math.min(maxScale(v), c.z);
  return { fit: false, z, cx: clampAxis(c.cx, v.a.w, v.width, s), cy: clampAxis(c.cy, v.a.h, v.height, s) };
}

/** The world point at the canvas centre. */
function centre(v: Viewport, c: Camera): { cx: number; cy: number } {
  return c.fit ? { cx: v.a.w / 2, cy: v.a.h / 2 } : { cx: c.cx, cy: c.cy };
}

export function cameraLayout(v: Viewport, c: Camera): DeckLayout {
  const k = clampCamera(v, c);
  const { cx, cy } = centre(v, k);
  return layoutAt(v.a, scaleOf(v, k), cx, cy, v.width, v.height);
}

/** Zoom by `factor`, keeping the world point under (px, py) where it is. */
export function zoomAt(v: Viewport, c: Camera, factor: number, px: number, py: number): Camera {
  const s0 = scaleOf(v, c);
  const z0 = c.fit ? s0 : c.z;
  const z = Math.max(minScale(v), Math.min(maxScale(v), z0 * factor));
  const from = centre(v, c);
  const s1 = Math.max(minScale(v), Math.min(maxScale(v), Math.round(z)));
  // The world point under the cursor before, and the centre that keeps it there after.
  const wx = from.cx + (px - v.width / 2) / s0;
  const wy = from.cy + (py - v.height / 2) / s0;
  return clampCamera(v, { fit: false, z, cx: wx - (px - v.width / 2) / s1, cy: wy - (py - v.height / 2) / s1 });
}

/** Move the view by screen pixels (a drag moves the ship with the pointer). */
export function panBy(v: Viewport, c: Camera, dx: number, dy: number): Camera {
  if (c.fit) return c;
  const s = scaleOf(v, c);
  return clampCamera(v, { ...c, cx: c.cx - dx / s, cy: c.cy - dy / s });
}

/** Centre the view on a tile of a deck, zooming in to `z` first if the view is fitted. */
export function centreOn(v: Viewport, c: Camera, deck: number, x: number, y: number, z = 32): Camera {
  const d = v.a.decks[deck];
  if (!d) return c;
  const zoom = c.fit ? Math.max(z, minScale(v) + 1) : c.z;
  return clampCamera(v, { fit: false, z: zoom, cx: d.ox + x, cy: d.oy + y });
}

/**
 * Where the edge marker for something off screen at (px, py) goes: on the line from the view's centre
 * toward it, `inset` pixels inside the edge, with the angle it points along. Null if it is on screen.
 */
export function edgeMarker(width: number, height: number, px: number, py: number, inset: number): { x: number; y: number; angle: number } | null {
  if (px >= inset && py >= inset && px <= width - inset && py <= height - inset) return null;
  const cx = width / 2;
  const cy = height / 2;
  const dx = px - cx;
  const dy = py - cy;
  const kx = dx === 0 ? Infinity : (cx - inset) / Math.abs(dx);
  const ky = dy === 0 ? Infinity : (cy - inset) / Math.abs(dy);
  const k = Math.min(kx, ky);
  return { x: cx + dx * k, y: cy + dy * k, angle: Math.atan2(dy, dx) };
}
