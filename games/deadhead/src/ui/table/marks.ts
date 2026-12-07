// What the yard's drawing table draws over her plan (SPEC 8.12): the sheet's grid, the skin the yard won't touch,
// rooms, what is changed in pencil, what is wrong in red pencil, the chosen fitting, the tile under the pointer, and
// a room's box being dragged. The plan itself is drawn by render/deck.ts; the builder's own is ui/builder/overlay.ts.

import type { Facing } from '../../content/ships/format.ts';
import { say } from '../../content/text/text.ts';
import { fixtureCells, nodeAt, spots, type Plan, type Problem } from '../../sim/deck.ts';
import type { Changed } from '../../sim/drawing.ts';
import type { Node } from '../../sim/state.ts';
import { tileOrigin, type DeckLayout } from '../../render/layout.ts';

type Ctx = CanvasRenderingContext2D;

export type TableTool = 'walls' | 'fittings' | 'rooms';

export interface Marks {
  tool: TableTool;
  /** What differs from the plan she has (sim/drawing.ts `changed`). */
  changed: Changed;
  /** What the yard marks in red. */
  problems: Problem[];
  /** The tiles the yard won't touch (sim/refit.ts `skinOf`), by tile index. */
  skin: boolean[];
  chosenFixture: string | null;
  chosenRoom: string | null;
  hover: Node | null;
  /** A room's box while it is dragged. */
  rect: { deck: number; x0: number; y0: number; x1: number; y1: number } | null;
}

const ARROW: Record<Facing, number> = { n: -Math.PI / 2, e: 0, s: Math.PI / 2, w: Math.PI };
/** Graphite on the blue. */
const PENCIL = 'rgba(235, 230, 215, 0.9)';
const RED = '#ff5a4a';

/** `plan` is the plan as drawn (with the pencilled changes). */
export function drawMarks(ctx: Ctx, plan: Plan, layout: DeckLayout, m: Marks): void {
  const S = layout.scale;
  // The sheet's grid over each deck's frame.
  ctx.strokeStyle = 'rgba(200, 225, 255, 0.1)';
  ctx.lineWidth = 1;
  for (let d = 0; d < plan.decks; d++) {
    const b = layout.bounds[d]!;
    const at = (x: number, y: number) => tileOrigin(layout, { deck: d, x, y });
    ctx.beginPath();
    for (let x = b.x0; x <= b.x0 + b.w; x++) {
      const p = at(x, b.y0);
      ctx.moveTo(p.x + 0.5, p.y);
      ctx.lineTo(p.x + 0.5, p.y + b.h * S);
    }
    for (let y = b.y0; y <= b.y0 + b.h; y++) {
      const p = at(b.x0, y);
      ctx.moveTo(p.x, p.y + 0.5);
      ctx.lineTo(p.x + b.w * S, p.y + 0.5);
    }
    ctx.stroke();
  }

  // The skin, hatched: not hers to change.
  if (m.tool === 'walls') {
    const step = S / 4;
    ctx.strokeStyle = 'rgba(200, 225, 255, 0.22)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    m.skin.forEach((on, i) => {
      if (!on) return;
      const p = tileOrigin(layout, nodeAt(plan, i));
      // Lines of x + y = t across the square, a quarter tile apart.
      for (let t = step; t < 2 * S; t += step) {
        const a = Math.min(t, S);
        ctx.moveTo(p.x + a, p.y + t - a);
        ctx.lineTo(p.x + t - a, p.y + a);
      }
    });
    ctx.stroke();
  }

  // Rooms: outlined, named.
  if (m.tool === 'rooms') {
    ctx.font = `${Math.max(9, Math.round(S * 0.42))}px ui-monospace, monospace`;
    ctx.textAlign = 'left';
    ctx.textBaseline = 'top';
    for (const r of plan.rooms) {
      const p = tileOrigin(layout, r);
      const chosen = r.id === m.chosenRoom;
      ctx.strokeStyle = chosen ? 'rgba(220, 235, 255, 0.95)' : 'rgba(200, 225, 255, 0.5)';
      ctx.lineWidth = chosen ? 2.5 : 1;
      ctx.strokeRect(p.x + 1, p.y + 1, r.w * S - 2, r.h * S - 2);
      ctx.fillStyle = 'rgba(200, 225, 255, 0.8)';
      ctx.fillText(say(`room.${r.kind}`), p.x + 3, p.y + 3);
    }
  }

  // In pencil: tiles changed, fittings new or moved, where they stood, rooms new or redrawn.
  ctx.strokeStyle = PENCIL;
  ctx.lineWidth = 2;
  for (const n of m.changed.tiles) {
    const p = tileOrigin(layout, n);
    ctx.strokeRect(p.x + 2, p.y + 2, S - 4, S - 4);
  }
  for (const id of m.changed.fixtures) {
    const f = plan.fixtures.find((x) => x.id === id);
    if (!f) continue;
    for (const c of fixtureCells(f)) {
      const p = tileOrigin(layout, { deck: f.deck, x: c.x, y: c.y });
      ctx.strokeRect(p.x + 1.5, p.y + 1.5, S - 3, S - 3);
    }
  }
  for (const g of m.changed.ghosts) {
    for (const c of g.cells) {
      const p = tileOrigin(layout, { deck: g.deck, x: c.x, y: c.y });
      ctx.setLineDash([3, 3]);
      ctx.strokeRect(p.x + 1.5, p.y + 1.5, S - 3, S - 3);
      ctx.setLineDash([]);
      ctx.beginPath();
      ctx.moveTo(p.x + S * 0.2, p.y + S * 0.8);
      ctx.lineTo(p.x + S * 0.8, p.y + S * 0.2);
      ctx.stroke();
    }
  }
  ctx.setLineDash([5, 3]);
  for (const id of m.changed.rooms) {
    const r = plan.rooms.find((x) => x.id === id);
    if (!r) continue;
    const p = tileOrigin(layout, r);
    ctx.strokeRect(p.x + 1, p.y + 1, r.w * S - 2, r.h * S - 2);
  }
  ctx.setLineDash([]);

  // The chosen fitting: heavier, with its use spots as arrows.
  const chosen = plan.fixtures.find((f) => f.id === m.chosenFixture);
  if (chosen) {
    ctx.strokeStyle = PENCIL;
    ctx.lineWidth = 3;
    for (const c of fixtureCells(chosen)) {
      const p = tileOrigin(layout, { deck: chosen.deck, x: c.x, y: c.y });
      ctx.strokeRect(p.x + 1.5, p.y + 1.5, S - 3, S - 3);
    }
    ctx.fillStyle = '#7ee07e';
    for (const s of spots(chosen)) {
      const p = tileOrigin(layout, s);
      ctx.save();
      ctx.translate(p.x + S / 2, p.y + S / 2);
      ctx.rotate(ARROW[s.facing]);
      ctx.beginPath();
      ctx.moveTo(S * 0.32, 0);
      ctx.lineTo(-S * 0.18, -S * 0.2);
      ctx.lineTo(-S * 0.18, S * 0.2);
      ctx.closePath();
      ctx.fill();
      ctx.restore();
    }
  }

  // In red pencil: what is wrong, where.
  ctx.strokeStyle = RED;
  ctx.lineWidth = 2;
  for (const p of m.problems) {
    if (p.deck < 0 || p.deck >= plan.decks) continue;
    const q = tileOrigin(layout, p);
    ctx.beginPath();
    ctx.arc(q.x + S / 2, q.y + S / 2, S * 0.36, 0, Math.PI * 2);
    ctx.stroke();
  }

  if (m.hover) {
    const p = tileOrigin(layout, m.hover);
    ctx.strokeStyle = 'rgba(255, 240, 200, 0.8)';
    ctx.lineWidth = 1.5;
    ctx.strokeRect(p.x + 1, p.y + 1, S - 2, S - 2);
  }

  if (m.rect) {
    const x0 = Math.min(m.rect.x0, m.rect.x1);
    const y0 = Math.min(m.rect.y0, m.rect.y1);
    const p = tileOrigin(layout, { deck: m.rect.deck, x: x0, y: y0 });
    ctx.strokeStyle = PENCIL;
    ctx.lineWidth = 2;
    ctx.setLineDash([5, 3]);
    ctx.strokeRect(p.x + 1, p.y + 1, (Math.abs(m.rect.x1 - m.rect.x0) + 1) * S - 2, (Math.abs(m.rect.y1 - m.rect.y0) + 1) * S - 2);
    ctx.setLineDash([]);
  }
}
