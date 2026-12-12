// Air and sea water a device has held solid (SPEC 10.4, set: `heldAir`, `heldSea` in content/cells.ts). The tiles
// paint them as the air and the sea they are (render/island/tiles.ts); this draws their look over the rooms, so the
// room or the sky behind still reads through. Held air is pale and glassy, a sheen across it, with a hard edge all
// round and a bright top where it can be stood on; held sea water is the sea's colour stilled, glassy, with the
// same edge. Neither looks like rock, and nothing in the look says what held it.

import { CELL } from '../content/cells.ts';
import type { GameState } from '../sim/state.ts';
import type { World } from '../sim/world.ts';
import { cellToScreen, type Screen, type View } from './camera.ts';
import type { Frame } from './draw.ts';

/** The held cells of a world, kept until a cell changes (`rev`). */
let kept: { world: World; rev: number; cells: { x: number; y: number; k: number }[] } | null = null;

function heldCells(w: World): { x: number; y: number; k: number }[] {
  if (kept && kept.world === w && kept.rev === w.rev) return kept.cells;
  const cells: { x: number; y: number; k: number }[] = [];
  for (let i = 0; i < w.cells.length; i++) {
    const k = w.cells[i]!;
    if (k === CELL.heldAir || k === CELL.heldSea) cells.push({ x: i % w.w, y: Math.floor(i / w.w), k });
  }
  kept = { world: w, rev: w.rev, cells };
  return cells;
}

export function drawHeld(ctx: CanvasRenderingContext2D, s: GameState, view: View, screen: Screen, _frame: Frame): void {
  const cells = heldCells(s.world);
  if (!cells.length) return;
  const S = view.ppc;
  const px = 1 / S;
  const o = cellToScreen(view, screen, 0, 0);
  const w = s.world;
  const same = (x: number, y: number, k: number) => x >= 0 && y >= 0 && x < w.w && y < w.h && w.cells[y * w.w + x] === k;
  ctx.save();
  ctx.translate(o.x, o.y);
  ctx.scale(S, S);
  ctx.lineCap = 'butt';
  for (const { x, y, k } of cells) {
    const a = cellToScreen(view, screen, x, y);
    if (a.x > screen.w || a.y > screen.h || a.x + S < 0 || a.y + S < screen.top) continue;
    const air = k === CELL.heldAir;
    ctx.fillStyle = air ? 'rgba(214, 236, 248, 0.34)' : 'rgba(150, 205, 225, 0.3)';
    ctx.fillRect(x, y, 1, 1);
    if (S >= 10) {
      // A sheen across it, the same slant in every cell so a bridge reads as one pane.
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.45)';
      ctx.lineWidth = 0.07;
      ctx.beginPath();
      ctx.moveTo(x + 0.2, y + 0.9);
      ctx.lineTo(x + 0.6, y + 0.1);
      ctx.moveTo(x + 0.55, y + 0.9);
      ctx.lineTo(x + 0.75, y + 0.5);
      ctx.stroke();
    }
    // The edge, on every side another kind meets it: dark outside, pale inside; the top brighter and thicker.
    const sides: [boolean, number, number, number, number][] = [
      [!same(x, y - 1, k), x, y, x + 1, y],
      [!same(x, y + 1, k), x, y + 1, x + 1, y + 1],
      [!same(x - 1, y, k), x, y, x, y + 1],
      [!same(x + 1, y, k), x + 1, y, x + 1, y + 1],
    ];
    for (const [edge, x0, y0, x1, y1] of sides) {
      if (!edge) continue;
      ctx.strokeStyle = 'rgba(30, 50, 70, 0.75)';
      ctx.lineWidth = Math.max(px * 2, 0.06);
      ctx.beginPath();
      ctx.moveTo(x0, y0);
      ctx.lineTo(x1, y1);
      ctx.stroke();
    }
    for (const [i, [edge, x0, y0, x1, y1]] of sides.entries()) {
      if (!edge) continue;
      const top = i === 0;
      const inX = x0 === x1 ? (x0 === x ? 1 : -1) : 0;
      const inY = y0 === y1 ? (y0 === y ? 1 : -1) : 0;
      const d = Math.max(px * 1.5, 0.05);
      ctx.strokeStyle = top ? 'rgba(250, 254, 255, 0.95)' : 'rgba(235, 248, 255, 0.75)';
      ctx.lineWidth = top ? Math.max(px * 1.5, 0.05) : Math.max(px, 0.03);
      ctx.beginPath();
      ctx.moveTo(x0 + inX * d, y0 + inY * d);
      ctx.lineTo(x1 + inX * d, y1 + inY * d);
      ctx.stroke();
    }
  }
  ctx.restore();
}
