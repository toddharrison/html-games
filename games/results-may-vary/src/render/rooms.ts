// The base's rooms (SPEC 19.1): each room's back wall in its own finish (tile and green enamel in the lab, white tile
// in the chamber, wallpaper in the quarters, hewn rock in the passages, whitewash in the pen), its floor, the cable
// run under its ceiling, and its light. A lit room glows warm from its lamp, by day and by night alike; the dock and
// the hatch room have no lamp and take only what daylight comes in at their openings. Undug rock is never lit: the
// light is clipped to the room. Drawn from the state only, every frame (a base is a few dozen rectangles); detail
// that would be under a pixel is left out at the fitted view. A cell inside a room that has become rock (a device
// filled it) is left out of the room's drawing, so the rock drawn under it shows; air or water held solid is not
// (render/held.ts draws it over the room).

import { CELL, solidKind } from '../content/cells.ts';
import type { RoomKind } from '../content/rooms.ts';
import { timeOf } from '../sim/clock.ts';
import type { GameState } from '../sim/state.ts';
import { kindAt, type Room } from '../sim/world.ts';
import { cellToScreen, type Screen, type View } from './camera.ts';
import type { Frame } from './draw.ts';

type Ctx = CanvasRenderingContext2D;

/** A number in [0, 1) for a cell, for texture that holds still. */
export function grain(x: number, y: number, salt = 0): number {
  let h = (x * 374761393 + y * 668265263 + salt * 2246822519) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

/** How much daylight there is, 0 (night) to 1 (day), from the hour: dawn 05:00–07:00, dusk 17:00–19:00. */
export function daylight(tick: number): number {
  const { hour, minute } = timeOf(tick);
  const h = hour + minute / 60;
  if (h >= 7 && h <= 17) return 1;
  if (h >= 5 && h < 7) return (h - 5) / 2;
  if (h > 17 && h <= 19) return (19 - h) / 2;
  return 0;
}

/** A lamp's flicker: 1 when still, a few per cent either way otherwise. */
export function flicker(frame: Frame, salt: number): number {
  if (frame.still) return 1;
  const t = frame.now / 1000;
  return 1 + 0.035 * Math.sin(t * 7.3 + salt) + 0.025 * Math.sin(t * 17.1 + salt * 3.7) + (Math.sin(t * 1.3 + salt) > 0.995 ? -0.12 : 0);
}

/** Square tiles of `size` cells, with grout, over a rectangle in cell units. */
function tiles(c: Ctx, x: number, y: number, w: number, h: number, size: number, face: string, grout: string, px: number, salt: number): void {
  c.fillStyle = grout;
  c.fillRect(x, y, w, h);
  const g = Math.max(px, size * 0.08);
  for (let ty = 0; ty * size < h; ty++) {
    for (let tx = 0; tx * size < w; tx++) {
      const v = grain(tx, ty, salt);
      c.fillStyle = face;
      c.globalAlpha = 0.9 + v * 0.1;
      c.fillRect(x + tx * size + g / 2, y + ty * size + g / 2, size - g, size - g);
    }
  }
  c.globalAlpha = 1;
}

/** Rough rock, hewn: a base colour with chisel marks. */
function hewn(c: Ctx, r: Room, base: string, mark: string, px: number, detail: boolean): void {
  c.fillStyle = base;
  c.fillRect(0, 0, r.w, r.h);
  if (!detail) return;
  c.strokeStyle = mark;
  c.lineWidth = Math.max(px, 0.03);
  for (let y = 0; y < r.h * 3; y++) {
    for (let x = 0; x < r.w * 3; x++) {
      const v = grain(r.x * 3 + x, r.y * 3 + y, 7);
      if (v > 0.45) continue;
      const cx = (x + grain(x, y, 8)) / 3;
      const cy = (y + grain(x, y, 9)) / 3;
      c.beginPath();
      c.moveTo(cx, cy);
      c.lineTo(cx + 0.12 + v * 0.1, cy + 0.04 - v * 0.08);
      c.stroke();
    }
  }
}

/** A cable run under the ceiling: a conduit with clips, and a lighter brass pipe beneath it. */
function cableRun(c: Ctx, r: Room, px: number, pipe: boolean): void {
  c.strokeStyle = '#1f1b17';
  c.lineWidth = Math.max(px, 0.05);
  c.beginPath();
  c.moveTo(0, 0.09);
  c.lineTo(r.w, 0.09);
  c.stroke();
  c.fillStyle = '#6b6559';
  for (let x = 0.5; x < r.w; x += 1) c.fillRect(x - 0.03, 0.05, 0.06, 0.09);
  if (!pipe) return;
  c.strokeStyle = '#9c7a32';
  c.lineWidth = Math.max(px, 0.07);
  c.beginPath();
  c.moveTo(0, 0.22);
  c.lineTo(r.w, 0.22);
  c.stroke();
  c.strokeStyle = '#d9bd6b';
  c.lineWidth = Math.max(px, 0.02);
  c.beginPath();
  c.moveTo(0, 0.2);
  c.lineTo(r.w, 0.2);
  c.stroke();
}

/** Each room kind's back wall, in cell units with (0, 0) the room's top-left. */
const BACK: Record<RoomKind, (c: Ctx, r: Room, px: number, detail: boolean) => void> = {
  lab(c, r, px, detail) {
    // Cream tile above, green enamel tile to waist height, a black trim between.
    const waist = Math.max(0, r.h - 0.85);
    if (detail) {
      tiles(c, 0, 0, r.w, waist, 0.5, '#ece4cf', '#c4b99d', px, 1);
      tiles(c, 0, waist, r.w, r.h - waist, 0.25, '#4f8162', '#2f4d3a', px, 2);
    } else {
      c.fillStyle = '#e4dac0';
      c.fillRect(0, 0, r.w, waist);
      c.fillStyle = '#4f8162';
      c.fillRect(0, waist, r.w, r.h - waist);
    }
    c.fillStyle = '#1d1a16';
    c.fillRect(0, waist - 0.05, r.w, 0.07);
    if (detail) cableRun(c, r, px, true);
  },
  chamber(c, r, px, detail) {
    if (detail) tiles(c, 0, 0, r.w, r.h, 0.25, '#f1f1ea', '#b8bcb4', px, 3);
    else {
      c.fillStyle = '#e9e9e0';
      c.fillRect(0, 0, r.w, r.h);
    }
    // A painted band at the foot of the wall: black and yellow, slanted, so it reads in grey too.
    const y = r.h - 0.22;
    c.fillStyle = '#e2b62c';
    c.fillRect(0, y, r.w, 0.14);
    c.fillStyle = '#1c1a17';
    for (let x = -0.2; x < r.w; x += 0.28) {
      c.beginPath();
      c.moveTo(x, y + 0.14);
      c.lineTo(x + 0.14, y);
      c.lineTo(x + 0.24, y);
      c.lineTo(x + 0.1, y + 0.14);
      c.fill();
    }
  },
  quarters(c, r, px, detail) {
    c.fillStyle = '#b8955c';
    c.fillRect(0, 0, r.w, r.h);
    if (detail) {
      c.fillStyle = '#a98450';
      for (let x = 0; x < r.w; x += 0.25) c.fillRect(x, 0.3, 0.1, r.h);
      c.fillStyle = '#d8c08a';
      for (let x = 0.125; x < r.w; x += 0.5) for (let y = 0.5; y < r.h - 0.3; y += 0.5) c.fillRect(x - 0.02, y, 0.04, 0.04);
      c.fillStyle = '#5a3a1f';
      c.fillRect(0, 0.26, r.w, 0.05); // picture rail
      cableRun(c, r, px, false);
    }
    c.fillStyle = '#5a3a1f';
    c.fillRect(0, r.h - 0.12, r.w, 0.12); // skirting
  },
  stores(c, r, px, detail) {
    c.fillStyle = '#a3a68f';
    c.fillRect(0, 0, r.w, r.h);
    c.fillStyle = '#6f7562';
    c.fillRect(0, r.h - 0.9, r.w, 0.9);
    if (detail) {
      c.fillStyle = '#c9c7b0';
      c.fillRect(0, r.h - 0.93, r.w, 0.04);
      cableRun(c, r, px, false);
    }
  },
  vats(c, r, px, detail) {
    if (detail) tiles(c, 0, 0, r.w, r.h, 0.33, '#5f8f6f', '#365443', px, 4);
    else {
      c.fillStyle = '#5a8869';
      c.fillRect(0, 0, r.w, r.h);
    }
    if (detail) cableRun(c, r, px, true);
  },
  power(c, r, px, detail) {
    c.fillStyle = '#3f5c4b';
    c.fillRect(0, 0, r.w, r.h);
    if (detail) {
      // Riveted plates.
      c.strokeStyle = '#2a3e33';
      c.lineWidth = Math.max(px, 0.03);
      for (let x = 0; x <= r.w; x += 1) {
        c.beginPath();
        c.moveTo(x, 0);
        c.lineTo(x, r.h);
        c.stroke();
      }
      c.fillStyle = '#7e9384';
      for (let x = 0; x < r.w; x += 1) for (let y = 0.15; y < r.h; y += 0.5) {
        c.fillRect(x + 0.08, y, 0.05, 0.05);
        c.fillRect(x + 0.87, y, 0.05, 0.05);
      }
      // Three cable runs: the circuits.
      for (const [y, col] of [[0.08, '#191714'], [0.16, '#5c2a1c'], [0.24, '#191714']] as const) {
        c.strokeStyle = col;
        c.lineWidth = Math.max(px, 0.05);
        c.beginPath();
        c.moveTo(0, y);
        c.lineTo(r.w, y);
        c.stroke();
      }
    }
  },
  pen(c, r, px, detail) {
    hewn(c, r, '#cdc3aa', '#a99d84', px, detail);
    // Straw on the floor.
    c.strokeStyle = '#c9a54a';
    c.lineWidth = Math.max(px, 0.025);
    for (let i = 0; i < r.w * 9; i++) {
      const x = (i + grain(i, r.id, 11)) / 9;
      const lean = grain(i, r.id, 12) - 0.5;
      c.beginPath();
      c.moveTo(x, r.h);
      c.lineTo(x + lean * 0.3, r.h - 0.1 - grain(i, r.id, 13) * 0.12);
      c.stroke();
    }
  },
  passage(c, r, px, detail) {
    hewn(c, r, '#7c6a57', '#5e4f40', px, detail);
    if (detail && r.w > 1) cableRun(c, r, px, false);
  },
  hatch(c, r, px, detail) {
    hewn(c, r, '#3a332c', '#2a241f', px, detail);
  },
  dock(c, r, px, detail) {
    hewn(c, r, '#2c343a', '#1d2429', px, detail);
    if (!detail) return;
    // Wet glints.
    c.fillStyle = 'rgba(200, 225, 235, 0.35)';
    for (let i = 0; i < r.w * r.h * 2; i++) {
      const x = grain(i, r.id, 21) * r.w;
      const y = grain(i, r.id, 22) * r.h;
      c.fillRect(x, y, 0.06, 0.02);
    }
  },
};

export function drawRooms(ctx: CanvasRenderingContext2D, s: GameState, view: View, screen: Screen, frame: Frame): void {
  const S = view.ppc;
  const px = 1 / S;
  const detail = S >= 10;
  const day = daylight(s.tick);
  for (const r of s.rooms) {
    const a = cellToScreen(view, screen, r.x, r.y);
    if (a.x > screen.w || a.y > screen.h || a.x + r.w * S < 0 || a.y + r.h * S < screen.top) continue;
    ctx.save();
    ctx.translate(a.x, a.y);
    ctx.scale(S, S);
    ctx.beginPath();
    ctx.rect(0, 0, r.w, r.h);
    let filled = false;
    for (let y = r.y; y < r.y + r.h; y++) {
      for (let x = r.x; x < r.x + r.w; x++) {
        const k = kindAt(s.world, x, y);
        if (!solidKind(k) || k === CELL.heldAir || k === CELL.heldSea) continue;
        ctx.rect(x - r.x, y - r.y, 1, 1);
        filled = true;
      }
    }
    ctx.clip(filled ? 'evenodd' : 'nonzero');
    BACK[r.kind](ctx, r, px, detail);
    // The floor: a worn line where the room meets the rock under it.
    ctx.fillStyle = 'rgba(25, 20, 16, 0.55)';
    ctx.fillRect(0, r.h - 0.04, r.w, 0.04);

    if (r.lit) {
      // Warm light from the lamp, falling off to the room's corners.
      const lamp = s.fixtures.find((f) => f.kind === 'lamp' && f.room === r.id);
      const lx = lamp ? lamp.x - r.x + 0.5 : r.w / 2;
      const ly = lamp ? lamp.y - r.y + 0.4 : 0.3;
      const k = flicker(frame, r.id);
      const reach = Math.max(r.w, r.h) * 0.85 + 1;
      const g = ctx.createRadialGradient(lx, ly, 0.1, lx, ly, reach);
      g.addColorStop(0, `rgba(255, 214, 140, ${0.34 * k})`);
      g.addColorStop(0.45, `rgba(255, 190, 110, ${0.16 * k})`);
      g.addColorStop(1, 'rgba(70, 35, 10, 0.38)');
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, r.w, r.h);
    } else {
      // No lamp: dark, but for daylight at the dock's mouth and down the hatch's shaft.
      ctx.fillStyle = 'rgba(8, 10, 14, 0.55)';
      ctx.fillRect(0, 0, r.w, r.h);
      if (day > 0 && r.kind === 'dock') {
        const mouthEast = kindAt(s.world, r.x + r.w, r.y + r.h) === CELL.sea;
        const x0 = mouthEast ? r.w : 0;
        const g = ctx.createLinearGradient(x0, 0, r.w - x0, 0);
        g.addColorStop(0, `rgba(170, 205, 220, ${0.45 * day})`);
        g.addColorStop(1, 'rgba(170, 205, 220, 0)');
        ctx.fillStyle = g;
        ctx.fillRect(0, 0, r.w, r.h);
      }
      if (day > 0 && r.kind === 'hatch') {
        const g = ctx.createLinearGradient(0, 0, 0, r.h);
        g.addColorStop(0, `rgba(190, 200, 205, ${0.25 * day})`);
        g.addColorStop(1, 'rgba(190, 200, 205, 0)');
        ctx.fillStyle = g;
        ctx.fillRect(0, 0, r.w, r.h);
      }
    }
    ctx.restore();
  }
}
