// What the ship builder draws over the plan (SPEC 8.12): the frame and its grid, rooms, fixtures' squares
// and use spots, the start, the checks' problems where they are, the tile under the pointer, and a room
// being drawn. The plan itself is drawn by render/deck.ts, as in play.

import type { Facing } from '../../content/ships/format.ts';
import { fixtureCells, spots, type Plan, type Problem } from '../../sim/deck.ts';
import type { Node } from '../../sim/state.ts';
import { tileOrigin, type DeckLayout } from '../../render/layout.ts';

type Ctx = CanvasRenderingContext2D;

export interface Overlay {
  tool: string;
  chosenFixture: string | null;
  chosenRoom: string | null;
  problems: Problem[];
  hover: Node | null;
  start: Node;
  rect: { deck: number; x0: number; y0: number; x1: number; y1: number } | null;
}

const ARROW: Record<Facing, number> = { n: -Math.PI / 2, e: 0, s: Math.PI / 2, w: Math.PI };

export function drawOverlay(ctx: Ctx, plan: Plan, layout: DeckLayout, o: Overlay): void {
  const S = layout.scale;
  for (let d = 0; d < plan.decks; d++) {
    const b = layout.bounds[d]!;
    const at = (x: number, y: number) => tileOrigin(layout, { deck: d, x, y });
    // The grid over the deck's margin, and the frame's edge.
    ctx.strokeStyle = 'rgba(140, 170, 200, 0.08)';
    ctx.lineWidth = 1;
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
    const f0 = at(0, 0);
    ctx.strokeStyle = 'rgba(140, 170, 200, 0.35)';
    ctx.setLineDash([4, 4]);
    ctx.strokeRect(f0.x + 0.5, f0.y + 0.5, plan.w * S, plan.h * S);
    ctx.setLineDash([]);
  }

  // Rooms: outlined, named.
  if (o.tool === 'rooms') {
    for (const r of plan.rooms) {
      const p = tileOrigin(layout, r);
      const chosen = r.id === o.chosenRoom;
      ctx.strokeStyle = chosen ? '#f3d36b' : 'rgba(120, 200, 255, 0.7)';
      ctx.lineWidth = chosen ? 2.5 : 1.5;
      ctx.setLineDash(chosen ? [] : [5, 3]);
      ctx.strokeRect(p.x + 1, p.y + 1, r.w * S - 2, r.h * S - 2);
      ctx.setLineDash([]);
      ctx.fillStyle = chosen ? '#f3d36b' : 'rgba(160, 215, 255, 0.9)';
      ctx.font = `${Math.max(9, Math.round(S * 0.42))}px ui-monospace, monospace`;
      ctx.textAlign = 'left';
      ctx.textBaseline = 'top';
      ctx.fillText(r.id, p.x + 3, p.y + 3);
    }
  }

  // Fixtures: every one's squares faintly, the chosen one bright, with use spots as arrows.
  if (o.tool === 'fixtures') {
    for (const f of plan.fixtures) {
      const chosen = f.id === o.chosenFixture;
      for (const c of fixtureCells(f)) {
        const p = tileOrigin(layout, { deck: f.deck, x: c.x, y: c.y });
        ctx.strokeStyle = chosen ? '#f3d36b' : f.external ? 'rgba(120, 200, 255, 0.45)' : 'rgba(255, 255, 255, 0.28)';
        ctx.lineWidth = chosen ? 2 : 1;
        ctx.setLineDash(c.blocks ? [] : [3, 3]);
        ctx.strokeRect(p.x + 1.5, p.y + 1.5, S - 3, S - 3);
        ctx.setLineDash([]);
      }
      for (const s of spots(f)) {
        const p = tileOrigin(layout, s);
        ctx.save();
        ctx.translate(p.x + S / 2, p.y + S / 2);
        ctx.rotate(ARROW[s.facing]);
        ctx.fillStyle = chosen ? '#7ee07e' : 'rgba(126, 224, 126, 0.5)';
        ctx.beginPath();
        ctx.moveTo(S * 0.32, 0);
        ctx.lineTo(-S * 0.18, -S * 0.2);
        ctx.lineTo(-S * 0.18, S * 0.2);
        ctx.closePath();
        ctx.fill();
        ctx.restore();
      }
    }
  }

  // The start.
  const s = tileOrigin(layout, o.start);
  ctx.strokeStyle = '#7ee07e';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.arc(s.x + S / 2, s.y + S / 2, S * 0.36, 0, Math.PI * 2);
  ctx.stroke();
  ctx.fillStyle = '#7ee07e';
  ctx.font = `bold ${Math.max(9, Math.round(S * 0.5))}px ui-monospace, monospace`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('S', s.x + S / 2, s.y + S / 2 + 1);

  // Problems, where they are.
  for (const p of o.problems) {
    if (p.deck < 0 || p.deck >= plan.decks) continue;
    const q = tileOrigin(layout, p);
    ctx.strokeStyle = '#ff5a4a';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(q.x + S * 0.2, q.y + S * 0.2);
    ctx.lineTo(q.x + S * 0.8, q.y + S * 0.8);
    ctx.moveTo(q.x + S * 0.8, q.y + S * 0.2);
    ctx.lineTo(q.x + S * 0.2, q.y + S * 0.8);
    ctx.stroke();
  }

  if (o.rect) {
    const x0 = Math.min(o.rect.x0, o.rect.x1);
    const y0 = Math.min(o.rect.y0, o.rect.y1);
    const p = tileOrigin(layout, { deck: o.rect.deck, x: x0, y: y0 });
    ctx.strokeStyle = '#f3d36b';
    ctx.lineWidth = 2;
    ctx.strokeRect(p.x + 1, p.y + 1, (Math.abs(o.rect.x1 - o.rect.x0) + 1) * S - 2, (Math.abs(o.rect.y1 - o.rect.y0) + 1) * S - 2);
  }

  if (o.hover) {
    const p = tileOrigin(layout, o.hover);
    ctx.strokeStyle = 'rgba(255, 240, 200, 0.8)';
    ctx.lineWidth = 1.5;
    ctx.strokeRect(p.x + 1, p.y + 1, S - 2, S - 2);
  }
}
