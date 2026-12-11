// The rock, the sea, and the sky (SPEC 19.1, 5.3, 4.3): the sky by the hour with its sun or moon, clouds, and
// stars; the cutaway's cells from the tile cache (render/island/tiles.ts), the outermost columns drawn on past the
// grid's edges so the sea runs to the window's; then what moves: waves and light in the water, steam from the fumaroles, the magma's
// shimmer, birds and crabs. After dark everything here is washed dark (the base's lit rooms are drawn after it,
// and stay lit); the magma and the stars show through. Animations hold still when `frame.still` is set.

import { hash2 } from '@html-games/core';
import { CELL } from '../content/cells.ts';
import { timeOf } from '../sim/clock.ts';
import type { GameState } from '../sim/state.ts';
import type { World } from '../sim/world.ts';
import { cellToScreen, screenToCell, type Screen, type View } from './camera.ts';
import type { Frame } from './draw.ts';
import { daylight, rgb, skyAt } from './island/sky.ts';
import { LEVELS, TILE, tileAt } from './island/tiles.ts';

/** Tiles painted fresh in one frame at a zoomed resolution; the coarsest is always painted when wanted. */
const PAINT_BUDGET = 4;

/** One kind's cells as one path in cell units, from a row down, kept by world and rev. */
type Kept = { world: World; rev: number; path: Path2D } | null;
let seaPath: Kept = null;
let magmaPath: Kept = null;

function cellsOf(w: World, kind: number, from: number, kept: Kept): NonNullable<Kept> {
  if (kept && kept.world === w && kept.rev === w.rev) return kept;
  const path = new Path2D();
  for (let y = from; y < w.h; y++) {
    let x = 0;
    while (x < w.w) {
      if (w.cells[y * w.w + x] !== kind) {
        x++;
        continue;
      }
      let end = x;
      while (end < w.w && w.cells[y * w.w + end] === kind) end++;
      path.rect(x, y, end - x, 1);
      x = end;
    }
  }
  return { world: w, rev: w.rev, path };
}

function seaCells(w: World): Path2D {
  seaPath = cellsOf(w, CELL.sea, w.seaRow, seaPath);
  return seaPath.path;
}

export function drawTerrain(ctx: CanvasRenderingContext2D, s: GameState, view: View, screen: Screen, frame: Frame): void {
  const w = s.world;
  const t = timeOf(s.tick);
  const hour = t.hour + t.minute / 60;
  const light = daylight(hour);
  const now = frame.still ? 0 : frame.now;
  const dpr = ctx.getTransform().a || 1;
  const at = (x: number, y: number) => cellToScreen(view, screen, x, y);
  const seaY = at(0, w.seaRow).y;

  sky(ctx, w, view, screen, hour, light, now, seaY);
  tiles(ctx, w, view, screen, dpr);
  water(ctx, w, view, screen, light, now, dpr);
  animals(ctx, w, view, screen, now);

  // Night: the island and the sky washed dark; then what shines through it.
  const dark = 1 - light;
  if (dark > 0) {
    ctx.fillStyle = `rgba(4,8,26,${0.66 * dark})`;
    ctx.fillRect(0, 0, screen.w, screen.h);
    stars(ctx, w, view, screen, dark, now);
    moon(ctx, w, view, screen, hour, dark);
  }
  magma(ctx, w, view, screen, now, dark);
  steam(ctx, w, view, screen, now, light);
}

/** Where a body crossing the sky from `from` o'clock for `length` hours stands at `hour`, over the island. */
function arc(w: World, view: View, screen: Screen, from: number, length: number, hour: number): { x: number; y: number; up: boolean } {
  const f = ((hour - from + 24) % 24) / length;
  const left = cellToScreen(view, screen, 0, 0).x;
  const right = cellToScreen(view, screen, w.w, 0).x;
  const seaY = cellToScreen(view, screen, 0, w.seaRow).y;
  const skyTop = cellToScreen(view, screen, 0, 0).y;
  return { x: left + (right - left) * (0.08 + 0.84 * f), y: seaY - Math.sin(Math.PI * Math.min(1, f)) * (seaY - skyTop) * 0.82, up: f <= 1 };
}

/** The sky: a gradient by the hour down to the sea line, the sun or the moon on its arc, clouds drifting. */
function sky(ctx: CanvasRenderingContext2D, w: World, view: View, screen: Screen, hour: number, light: number, now: number, seaY: number): void {
  const { top, horizon } = skyAt(hour);
  const g = ctx.createLinearGradient(0, Math.min(seaY - 1, cellToScreen(view, screen, 0, 0).y), 0, seaY);
  g.addColorStop(0, rgb(top));
  g.addColorStop(1, rgb(horizon));
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, screen.w, Math.max(0, seaY + 2));
  const cell = view.ppc;
  const sun = arc(w, view, screen, 5.5, 13.5, hour);
  if (sun.up) {
    const r = Math.max(9, cell * 2.4);
    const glow = ctx.createRadialGradient(sun.x, sun.y, r * 0.5, sun.x, sun.y, r * 4);
    glow.addColorStop(0, 'rgba(255,240,200,0.55)');
    glow.addColorStop(1, 'rgba(255,240,200,0)');
    ctx.fillStyle = glow;
    ctx.fillRect(sun.x - r * 4, sun.y - r * 4, r * 8, r * 8);
    ctx.fillStyle = hour < 7.5 || hour > 17 ? 'rgb(255,206,150)' : 'rgb(255,248,224)';
    ctx.beginPath();
    ctx.arc(sun.x, sun.y, r, 0, Math.PI * 2);
    ctx.fill();
  }
  // Clouds: a few soft heaps in cell space, drifting on the wind.
  const wind = w.site.wind;
  for (let i = 0; i < 6; i++) {
    const h = hash2(0xc10d, i, 0, 1);
    const span = w.w + 40;
    const x0 = (h % span) + (wind * now) / (9000 + (h % 5000));
    const x = ((((x0 % span) + span) % span) - 20) as number;
    const y = 3 + ((h >> 8) % Math.max(4, w.seaRow - 26));
    const size = 2 + ((h >> 16) % 4);
    const tint = light > 0.5 ? 'rgba(255,255,255,0.8)' : `rgba(${Math.round(horizon[0] * 0.6 + 90)},${Math.round(horizon[1] * 0.6 + 80)},${Math.round(horizon[2] * 0.6 + 90)},0.65)`;
    ctx.fillStyle = tint;
    for (let k = 0; k < 4; k++) {
      const p = cellToScreen(view, screen, x + k * size * 0.7, y - (k === 1 || k === 2 ? size * 0.35 : 0));
      ctx.beginPath();
      ctx.ellipse(p.x, p.y, size * cell * 0.75, size * cell * 0.42, 0, 0, Math.PI * 2);
      ctx.fill();
    }
  }
}

/** The cells, from the tiles at the resolution nearest the zoom, and the grid's edge columns drawn out to the window's. */
function tiles(ctx: CanvasRenderingContext2D, w: World, view: View, screen: Screen, dpr: number): void {
  const want = view.ppc * dpr;
  const level = LEVELS.find((l) => l >= want * 0.9) ?? LEVELS[LEVELS.length - 1]!;
  const coarse = LEVELS[0];
  const budget = { left: PAINT_BUDGET };
  const unbounded = { left: Infinity };
  const a = screenToCell(view, screen, 0, screen.top);
  const b = screenToCell(view, screen, screen.w, screen.h);
  const cols = Math.ceil(w.w / TILE);
  const rows = Math.ceil(w.h / TILE);
  const tx0 = Math.max(0, Math.floor(a.x / TILE));
  const tx1 = Math.min(cols - 1, Math.floor(b.x / TILE));
  const ty0 = Math.max(0, Math.floor(a.y / TILE));
  const ty1 = Math.min(rows - 1, Math.floor(b.y / TILE));
  const snap = (v: number) => Math.round(v * dpr) / dpr;
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';
  const place = (tx: number, ty: number, flip: number) => {
    const img = tileAt(w, level, tx, ty, level === coarse ? unbounded : budget) ?? tileAt(w, coarse, tx, ty, unbounded);
    if (!img) return;
    const p0 = cellToScreen(view, screen, tx * TILE, ty * TILE);
    const p1 = cellToScreen(view, screen, (tx + 1) * TILE, (ty + 1) * TILE);
    const x0 = snap(p0.x);
    const x1 = snap(p1.x);
    const y0 = snap(p0.y);
    const y1 = snap(p1.y);
    if (flip === 0) {
      ctx.drawImage(img, x0, y0, x1 - x0, y1 - y0);
      return;
    }
    // Past the grid's edge: its outermost column drawn out to the window's (open sea over a level floor).
    const one = img.width / TILE;
    if (flip < 0 && x0 > 0) ctx.drawImage(img, 0, 0, one, img.height, 0, y0, x0, y1 - y0);
    if (flip > 0 && x1 < screen.w) ctx.drawImage(img, img.width - one, 0, one, img.height, x1, y0, screen.w - x1, y1 - y0);
  };
  for (let ty = ty0; ty <= ty1; ty++) {
    for (let tx = tx0; tx <= tx1; tx++) place(tx, ty, 0);
    place(0, ty, -1);
    place(cols - 1, ty, 1);
  }
  const bottom = snap(cellToScreen(view, screen, 0, w.h).y);
  if (bottom < screen.h) {
    ctx.fillStyle = 'rgb(30,38,36)';
    ctx.fillRect(0, bottom, screen.w, screen.h - bottom);
  }
}

/** The sea: light falling through it from the surface by day, the waves on top, foam at the shore. */
function water(ctx: CanvasRenderingContext2D, w: World, view: View, screen: Screen, light: number, now: number, dpr: number): void {
  const cell = view.ppc;
  const origin = cellToScreen(view, screen, 0, 0);
  if (light > 0) {
    // Shafts of light, in cell space, clipped to the sea's cells.
    ctx.save();
    ctx.setTransform(dpr * cell, 0, 0, dpr * cell, dpr * origin.x, dpr * origin.y);
    ctx.clip(seaCells(w));
    for (let i = 0; i < 9; i++) {
      const h = hash2(0x5a7f, i, 0, 2);
      const x = (h % w.w) + Math.sin(now / 2600 + i) * 1.5;
      const width = 1.5 + ((h >> 8) % 4);
      const depth = 18 + ((h >> 12) % 22);
      const g = ctx.createLinearGradient(0, w.seaRow, 0, w.seaRow + depth);
      g.addColorStop(0, `rgba(220,245,255,${0.16 * light})`);
      g.addColorStop(1, 'rgba(220,245,255,0)');
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.moveTo(x, w.seaRow);
      ctx.lineTo(x + width, w.seaRow);
      ctx.lineTo(x + width + depth * 0.35 + 2, w.seaRow + depth);
      ctx.lineTo(x + depth * 0.35 - 2, w.seaRow + depth);
      ctx.closePath();
      ctx.fill();
    }
    ctx.restore();
  }
  // The surface: where open water meets the air, across the grid and out past it.
  const open = (x: number) => x < 0 || x >= w.w || (w.cells[w.seaRow * w.w + x] === CELL.sea && w.cells[(w.seaRow - 1) * w.w + x] === CELL.air);
  const a = screenToCell(view, screen, 0, 0);
  const b = screenToCell(view, screen, screen.w, 0);
  const top = cellToScreen(view, screen, 0, w.seaRow).y;
  const phase = now / 700;
  const wave = (x: number) => top + (Math.sin(x * 1.3 + phase) * 0.14 + Math.sin(x * 0.47 - phase * 0.7) * 0.1) * cell;
  let x = Math.floor(a.x) - 1;
  while (x <= b.x + 1) {
    if (!open(x)) {
      x++;
      continue;
    }
    let end = x;
    while (end <= b.x + 1 && open(end)) end++;
    const left = cellToScreen(view, screen, x, 0).x;
    const right = cellToScreen(view, screen, end, 0).x;
    ctx.beginPath();
    ctx.moveTo(left, top + cell * 0.45);
    const step = Math.max(0.25, 2 / cell);
    for (let u = x; u <= end; u += step) ctx.lineTo(cellToScreen(view, screen, u, 0).x, wave(u));
    ctx.lineTo(right, wave(end));
    ctx.lineTo(right, top + cell * 0.45);
    ctx.closePath();
    ctx.fillStyle = 'rgb(76,156,188)';
    ctx.fill();
    ctx.beginPath();
    for (let u = x; u <= end; u += step) {
      const sx = cellToScreen(view, screen, u, 0).x;
      if (u === x) ctx.moveTo(sx, wave(u));
      else ctx.lineTo(sx, wave(u));
    }
    ctx.strokeStyle = 'rgba(232,248,255,0.8)';
    ctx.lineWidth = Math.max(1, cell / 8);
    ctx.stroke();
    // Foam where the water meets the land.
    for (const edge of [x - 1, end]) {
      if (edge < 0 || edge >= w.w) continue;
      const fx = cellToScreen(view, screen, edge === x - 1 ? x : end, 0).x;
      ctx.fillStyle = 'rgba(245,252,255,0.85)';
      for (let k = 0; k < 3; k++) {
        const puff = 0.3 + 0.12 * Math.sin(now / 400 + k * 2 + edge);
        ctx.beginPath();
        ctx.arc(fx + (edge === x - 1 ? 1 : -1) * k * cell * 0.4, top + cell * 0.05, Math.max(1.5, puff * cell), 0, Math.PI * 2);
        ctx.fill();
      }
    }
    x = end;
  }
}

/** Birds wheeling over the coast and crabs on the beach: drawn only, from the site's dressing. */
function animals(ctx: CanvasRenderingContext2D, w: World, view: View, screen: Screen, now: number): void {
  const cell = view.ppc;
  for (const [i, a] of (w.site.animals ?? []).entries()) {
    if (a.kind === 'bird') {
      const x = a.x + Math.sin(now / 3100 + i * 1.7) * 4;
      const y = a.y + Math.sin(now / 1900 + i) * 0.6;
      const p = cellToScreen(view, screen, x, y);
      const flap = Math.sin(now / 160 + i * 3) * 0.35;
      const s = Math.max(4, cell * 0.8);
      ctx.strokeStyle = 'rgb(40,44,52)';
      ctx.lineWidth = Math.max(1, cell / 8);
      ctx.beginPath();
      ctx.moveTo(p.x - s, p.y - s * (0.3 + flap));
      ctx.quadraticCurveTo(p.x - s * 0.4, p.y - s * 0.5, p.x, p.y);
      ctx.quadraticCurveTo(p.x + s * 0.4, p.y - s * 0.5, p.x + s, p.y - s * (0.3 + flap));
      ctx.stroke();
    } else {
      const x = a.x + 0.5 + Math.sin(now / 1300 + i * 2.3) * 0.4;
      const p = cellToScreen(view, screen, x, a.y + 1);
      const s = Math.max(2, cell * 0.28);
      ctx.fillStyle = 'rgb(196,72,48)';
      ctx.strokeStyle = 'rgb(140,50,34)';
      ctx.lineWidth = Math.max(1, cell / 16);
      for (const side of [-1, 1]) {
        ctx.beginPath();
        ctx.moveTo(p.x + side * s * 0.6, p.y - s * 0.4);
        ctx.lineTo(p.x + side * s * 1.4, p.y);
        ctx.stroke();
      }
      ctx.beginPath();
      ctx.ellipse(p.x, p.y - s * 0.55, s, s * 0.55, 0, Math.PI, 0);
      ctx.fill();
    }
  }
}

/** Stars over the sky's cells, twinkling. */
function stars(ctx: CanvasRenderingContext2D, w: World, view: View, screen: Screen, dark: number, now: number): void {
  for (let i = 0; i < 160; i++) {
    const h = hash2(0x57a2, i, 0, 3);
    const x = (h % (w.w + 40)) - 20 + ((h >> 20) % 100) / 100;
    const y = ((h >> 10) % Math.max(1, w.seaRow - 3)) - 2 + ((h >> 24) % 10) / 10;
    const cx = Math.floor(x);
    if (cx >= 0 && cx < w.w && y >= (w.site.surface[cx] ?? 0) - 0.5) continue;
    const p = cellToScreen(view, screen, x, y);
    const tw = 0.6 + 0.4 * Math.sin(now / (500 + (h % 700)) + i);
    ctx.fillStyle = `rgba(236,240,255,${dark * tw * (0.5 + ((h >> 4) % 50) / 100)})`;
    const size = 1 + ((h >> 6) % 3 === 0 ? 1 : 0);
    ctx.fillRect(p.x, p.y, size, size);
  }
}

/** The moon, crossing the night's half of the sky where the island does not hide it. */
function moon(ctx: CanvasRenderingContext2D, w: World, view: View, screen: Screen, hour: number, dark: number): void {
  const m = arc(w, view, screen, 18.5, 11, hour);
  const under = screenToCell(view, screen, m.x, m.y);
  const col = Math.floor(under.x);
  if (!m.up || (col >= 0 && col < w.w && under.y >= (w.site.surface[col] ?? 0))) return;
  const r = Math.max(7, view.ppc * 1.6);
  const glow = ctx.createRadialGradient(m.x, m.y, r, m.x, m.y, r * 4);
  glow.addColorStop(0, `rgba(200,210,240,${0.18 * dark})`);
  glow.addColorStop(1, 'rgba(200,210,240,0)');
  ctx.fillStyle = glow;
  ctx.fillRect(m.x - r * 4, m.y - r * 4, r * 8, r * 8);
  // A waxing crescent: the lit limb, and the inner edge of the shadow.
  ctx.fillStyle = `rgba(236,232,214,${dark})`;
  ctx.beginPath();
  ctx.arc(m.x, m.y, r, -Math.PI / 2, Math.PI / 2);
  ctx.ellipse(m.x, m.y, r * 0.45, r, 0, Math.PI / 2, -Math.PI / 2, true);
  ctx.fill();
}

/** The magma body's slow churn and shimmer, and its glow that shows through the night. */
function magma(ctx: CanvasRenderingContext2D, w: World, view: View, screen: Screen, now: number, dark: number): void {
  const m = w.site.magma;
  // The churn: hot patches drifting slowly through the melt, clipped to it.
  magmaPath = cellsOf(w, CELL.magma, m.cy - m.ry, magmaPath);
  const o = cellToScreen(view, screen, 0, 0);
  ctx.save();
  ctx.translate(o.x, o.y);
  ctx.scale(view.ppc, view.ppc);
  ctx.clip(magmaPath.path);
  for (let i = 0; i < 7; i++) {
    const x = m.cx + m.rx * 0.75 * Math.sin(now / 11000 + i * 2.1);
    const y = m.cy + m.ry * 0.5 * Math.sin(now / 8000 + i * 1.3);
    const r = 2.5 + (i % 3);
    const g = ctx.createRadialGradient(x, y, 0, x, y, r);
    g.addColorStop(0, 'rgba(255,226,130,0.35)');
    g.addColorStop(1, 'rgba(255,170,60,0)');
    ctx.fillStyle = g;
    ctx.fillRect(x - r, y - r, 2 * r, 2 * r);
  }
  ctx.restore();
  const c = cellToScreen(view, screen, m.cx + 0.5, m.cy + 0.5);
  const rx = (m.rx + 0.5) * view.ppc;
  const ry = (m.ry + 0.5) * view.ppc;
  const pulse = 0.5 + 0.5 * Math.sin(now / 650);
  ctx.save();
  ctx.translate(c.x, c.y);
  ctx.scale(1, ry / rx);
  const g = ctx.createRadialGradient(0, 0, rx * 0.2, 0, 0, rx * 1.15);
  g.addColorStop(0, `rgba(255,190,80,${0.16 + 0.1 * pulse + 0.35 * dark})`);
  g.addColorStop(0.75, `rgba(255,110,30,${0.08 + 0.06 * pulse + 0.3 * dark})`);
  g.addColorStop(1, 'rgba(255,80,20,0)');
  ctx.fillStyle = g;
  ctx.beginPath();
  ctx.arc(0, 0, rx * 1.15, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}

/** Steam rising from each fumarole in the crater, puffs swelling and fading as they climb. */
function steam(ctx: CanvasRenderingContext2D, w: World, view: View, screen: Screen, now: number, light: number): void {
  for (const [i, f] of (w.site.fumaroles ?? []).entries()) {
    for (let k = 0; k < 6; k++) {
      const phase = (now / 2400 + k / 6 + i * 0.37) % 1;
      const x = f.x + 0.5 + Math.sin(phase * 4 + k + i) * 0.5 + phase * w.site.wind * 2;
      const y = f.y + 0.8 - phase * 7;
      const p = cellToScreen(view, screen, x, y);
      const a = 0.45 * (1 - phase) * (0.4 + 0.6 * light);
      ctx.fillStyle = `rgba(236,236,232,${a})`;
      ctx.beginPath();
      ctx.arc(p.x, p.y, (0.35 + phase * 1.3) * view.ppc, 0, Math.PI * 2);
      ctx.fill();
    }
  }
}
