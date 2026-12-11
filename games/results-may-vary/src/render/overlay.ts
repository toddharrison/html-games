// What is drawn over everything (SPEC 19.3): the hovered thing outlined, and a mark where the scientist is walking
// to. `thingAt` says what the pointer is over, for the outline, the hover name (ui/hover.ts), and what a click means
// (platform/app.ts): a body (not an unseen one), else a fixture, else a room, else the cell itself.

import { boxOf, type Body } from '../sim/body.ts';
import type { GameState } from '../sim/state.ts';
import { fixtureAt, kindAt, roomAt, type Fixture, type Room } from '../sim/world.ts';
import { cellToScreen, type Screen, type View } from './camera.ts';
import type { Frame } from './draw.ts';

type Thing = { body: Body } | { fixture: Fixture } | { room: Room } | { cell: number };

/** A body's box in cells: left, top, width, height (a body that shares a cell is half a cell by a half). */
function bodyRect(b: Body): { x: number; y: number; w: number; h: number } {
  const box = boxOf(b.species, b.mass);
  const w = box.shares ? 0.5 : box.w;
  const h = box.shares ? 0.5 : box.h;
  return { x: b.x / 1000 - w / 2, y: b.y / 1000 - h, w, h };
}

/** What is at cell (x, y). Bodies drawn last (the highest id) come first. */
export function thingAt(s: GameState, x: number, y: number): Thing {
  for (let i = s.bodies.length - 1; i >= 0; i--) {
    const b = s.bodies[i]!;
    if (b.unseen) continue;
    const r = bodyRect(b);
    if (x + 1 > r.x && x < r.x + r.w && y + 1 > r.y && y < r.y + r.h) return { body: b };
  }
  const f = fixtureAt(s, x, y);
  if (f) return { fixture: f };
  const room = roomAt(s, x, y);
  if (room) return { room };
  return { cell: kindAt(s.world, x, y) };
}

export function drawOverlay(ctx: CanvasRenderingContext2D, s: GameState, view: View, screen: Screen, frame: Frame): void {
  const px = view.ppc;
  ctx.lineWidth = 1;

  // The walk's goal: a small chevron over the floor of the cell being walked to.
  const walk = s.scientist.walk;
  if (walk && walk.path.length > 0) {
    const goal = walk.path[walk.path.length - 1]!;
    const gx = goal % s.world.w;
    const gy = (goal - gx) / s.world.w;
    const a = cellToScreen(view, screen, gx + 0.5, gy + 1);
    const r = Math.max(3, px * 0.25);
    ctx.strokeStyle = 'rgba(255, 236, 190, 0.9)';
    ctx.beginPath();
    ctx.moveTo(a.x - r, a.y - r * 1.6);
    ctx.lineTo(a.x, a.y - r * 0.6);
    ctx.lineTo(a.x + r, a.y - r * 1.6);
    ctx.stroke();
  }

  if (!frame.hover) return;
  const t = thingAt(s, frame.hover.x, frame.hover.y);
  const rect = 'body' in t ? bodyRect(t.body) : 'fixture' in t ? t.fixture : { x: frame.hover.x, y: frame.hover.y, w: 1, h: 1 };
  const a = cellToScreen(view, screen, rect.x, rect.y);
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.8)';
  ctx.strokeRect(Math.round(a.x) + 0.5, Math.round(a.y) + 0.5, Math.max(1, Math.round(rect.w * px) - 1), Math.max(1, Math.round(rect.h * px) - 1));
}
