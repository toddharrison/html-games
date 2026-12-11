// What every body drawing shares: the pen (a pixel in cell units, the clock for idle motion, the light it stands
// in) and a few strokes. Drawings work in cell units with the feet's centre at (0, 0) and up negative, so they
// keep their shape from the fitted view (7 px a cell) to the zoomed one (32).
//
// Light: a body is lit as the rooms are (render/rooms.ts), so it sits in them: warm under a lit room's lamp, with
// its flicker; dim in an unlit room or a shaft, with what daylight comes in; by the hour's daylight under open sky.

import type { GameState } from '../../sim/state.ts';
import { isSolid, roomAt } from '../../sim/world.ts';
import type { Frame } from '../draw.ts';
import { daylight, flicker } from '../rooms.ts';

export type Ctx = CanvasRenderingContext2D;

export interface Pen {
  /** A screen pixel in cell units. */
  px: number;
  /** Seconds for idle motion; 0 and held when the frame is still. */
  t: number;
  still: boolean;
  /** Fine detail is drawn only from 10 px a cell up. */
  detail: boolean;
  /** A colour under this body's light. */
  col: (hex: string) => string;
}

type Rgb = [number, number, number];
const parsed: Record<string, Rgb> = {};

function rgb(hex: string): Rgb {
  let v = parsed[hex];
  if (!v) {
    const n = parseInt(hex.slice(1), 16);
    v = [(n >> 16) & 255, (n >> 8) & 255, n & 255];
    parsed[hex] = v;
  }
  return v;
}

/** The light at a cell, as a multiplier on each channel. */
export function lightAt(s: GameState, x: number, y: number, frame: Frame): Rgb {
  const room = roomAt(s, x, y) ?? roomAt(s, x - 1, y) ?? roomAt(s, x + 1, y);
  if (room?.lit) {
    const k = flicker(frame, room.id);
    return [1.02 * k, 0.95 * k, 0.84 * k];
  }
  const day = daylight(s.tick);
  let open = y < s.world.seaRow;
  for (let yy = y - 1; open && yy >= 0; yy--) if (isSolid(s.world, x, yy)) open = false;
  if (open) return [0.32 + 0.68 * day, 0.36 + 0.64 * day, 0.52 + 0.48 * day];
  return [0.5 + 0.25 * day, 0.5 + 0.25 * day, 0.56 + 0.22 * day];
}

/** A colour function under a light. */
export function lit(light: Rgb): (hex: string) => string {
  return (hex) => {
    const [r, g, b] = rgb(hex);
    return `rgb(${Math.min(255, r * light[0]) | 0}, ${Math.min(255, g * light[1]) | 0}, ${Math.min(255, b * light[2]) | 0})`;
  };
}

/** A round-capped stroke through points. */
export function stroke(c: Ctx, pts: readonly number[], col: string, w: number): void {
  c.strokeStyle = col;
  c.lineWidth = w;
  c.lineCap = 'round';
  c.lineJoin = 'round';
  c.beginPath();
  c.moveTo(pts[0]!, pts[1]!);
  for (let i = 2; i < pts.length; i += 2) c.lineTo(pts[i]!, pts[i + 1]!);
  c.stroke();
}

export function disc(c: Ctx, x: number, y: number, r: number, fill: string): void {
  c.fillStyle = fill;
  c.beginPath();
  c.arc(x, y, r, 0, Math.PI * 2);
  c.fill();
}

export function ellipse(c: Ctx, x: number, y: number, rx: number, ry: number, rot: number, fill: string, edge?: string, lw = 0): void {
  c.beginPath();
  c.ellipse(x, y, rx, ry, rot, 0, Math.PI * 2);
  c.fillStyle = fill;
  c.fill();
  if (edge) {
    c.strokeStyle = edge;
    c.lineWidth = lw;
    c.stroke();
  }
}

/**
 * A limb of two segments from (x, y): the first at angle `a` from straight down (positive is forward), the second
 * bent `bend` further. Returns the far end.
 */
export function limb(c: Ctx, x: number, y: number, a: number, l1: number, bend: number, l2: number, col: string, w: number): { x: number; y: number } {
  const kx = x + Math.sin(a) * l1;
  const ky = y + Math.cos(a) * l1;
  const ex = kx + Math.sin(a + bend) * l2;
  const ey = ky + Math.cos(a + bend) * l2;
  stroke(c, [x, y, kx, ky, ex, ey], col, w);
  return { x: ex, y: ey };
}
