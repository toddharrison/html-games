// What moves, drawn each frame over the still decks: people, the captain's path, the tile under the
// mouse, manned stations lit, and faults marked with a shape as well as a colour (SPEC 18.1).

import { STEP_DS, WALK_MM_PER_DS } from '../content/tuning.ts';
import { fixture, fixtureBox, fixturesOf, spots, workSpot, type Plan } from '../sim/deck.ts';
import { moveCost } from '../sim/path.ts';
import type { GameState, Node, Person } from '../sim/state.ts';
import { stationSpot, taskPlace } from '../sim/tasks.ts';
import { edgeMarker } from './camera.ts';
import { tileOrigin, type DeckLayout } from './layout.ts';
import * as P from './palette.ts';

type Ctx = CanvasRenderingContext2D;

export interface View {
  hover: Node | null;
  /** How far into the next step the sim is, 0-1, so walking looks smooth between steps. */
  alpha: number;
  /** Real milliseconds, for blinking. */
  now: number;
}

/** Where a person is, in tile units on their deck, between `at` and the next tile. */
export function personPoint(p: Person, alpha: number, pace: GameState['clock']['pace']): { deck: number; x: number; y: number } {
  const next = p.path[0];
  if (!next) return { deck: p.at.deck, x: p.at.x + 0.5, y: p.at.y + 0.5 };
  const seg = moveCost(p.at, next);
  const extra = pace === 'action' ? alpha * WALK_MM_PER_DS * STEP_DS.action : 0;
  const f = Math.min(1, (p.along + extra) / seg);
  if (next.deck !== p.at.deck) {
    const on = f < 0.5 ? p.at : next;
    return { deck: on.deck, x: on.x + 0.5, y: on.y + 0.5 };
  }
  return { deck: p.at.deck, x: p.at.x + 0.5 + (next.x - p.at.x) * f, y: p.at.y + 0.5 + (next.y - p.at.y) * f };
}

function facingOf(plan: Plan, p: Person): number {
  const next = p.path[0];
  if (next && next.deck === p.at.deck) return Math.atan2(next.y - p.at.y, next.x - p.at.x) + Math.PI / 2;
  if (p.task && p.task.doing) {
    const t = p.task;
    const f = t.kind === 'repair' ? workSpot(plan, t.component)?.facing : spotFacing(plan, t.station, t.kind === 'man' ? t.spot : undefined);
    return { n: 0, e: Math.PI / 2, s: Math.PI, w: -Math.PI / 2 }[f ?? 's'];
  }
  return Math.PI;
}

function spotFacing(plan: Plan, id: string, spot?: number) {
  const f = fixture(plan, id);
  return f ? spots(f)[spot ?? 0]?.facing : undefined;
}

export function drawScene(ctx: Ctx, plan: Plan, layout: DeckLayout, s: GameState, view: View): void {
  const S = layout.scale;
  const blink = Math.floor(view.now / 450) % 2 === 0;

  // Manned stations: their screens lit.
  for (const p of s.people) {
    if (p.task?.kind !== 'man' || !p.task.doing) continue;
    const st = stationSpot(plan, p.task.station, p.task.spot);
    if (!st) continue;
    const o = tileOrigin(layout, st);
    const g = ctx.createRadialGradient(o.x + S / 2, o.y + S / 2, 1, o.x + S / 2, o.y + S / 2, S * 1.3);
    g.addColorStop(0, 'rgba(160, 220, 140, 0.28)');
    g.addColorStop(1, 'rgba(160, 220, 140, 0)');
    ctx.fillStyle = g;
    ctx.fillRect(o.x - S, o.y - S, S * 3, S * 3);
  }

  // Faults: a blinking amber outline and a warning triangle, so it reads without colour.
  for (const c of s.ship.components) {
    if (!c.fault) continue;
    const f = fixturesOf(plan, c.id).find((x) => !x.external);
    if (!f) continue;
    const at = { deck: f.deck, ...fixtureBox(f) };
    const o = tileOrigin(layout, at);
    const w = at.w * S;
    const h = at.h * S;
    ctx.strokeStyle = blink ? P.AMBER : 'rgba(240, 164, 58, 0.35)';
    ctx.lineWidth = Math.max(2, S * 0.12);
    ctx.setLineDash([S * 0.4, S * 0.25]);
    ctx.strokeRect(o.x - 2, o.y - 2, w + 4, h + 4);
    ctx.setLineDash([]);
    const tx = o.x + w / 2;
    const ty = o.y + h / 2;
    const r = S * 0.7;
    ctx.fillStyle = blink ? P.AMBER : '#8a5a20';
    ctx.beginPath();
    ctx.moveTo(tx, ty - r);
    ctx.lineTo(tx + r * 0.95, ty + r * 0.65);
    ctx.lineTo(tx - r * 0.95, ty + r * 0.65);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = '#1a1208';
    ctx.font = `bold ${Math.round(S * 0.8)}px ${P.TYPEWRITER}`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('!', tx, ty + r * 0.12);
  }

  // The tile under the mouse.
  if (view.hover) {
    const o = tileOrigin(layout, view.hover);
    ctx.strokeStyle = P.HOVER;
    ctx.lineWidth = 1.5;
    ctx.strokeRect(o.x + 1, o.y + 1, S - 2, S - 2);
  }

  for (const p of s.people) {
    drawPath(ctx, plan, layout, s, p);
    drawPerson(ctx, plan, layout, s, p, view.alpha);
  }

  for (const m of alertMarkers(plan, layout, s)) drawMarker(ctx, m, blink);
}

/** An alert's place off screen, marked at the edge of the view (SPEC 18.2). */
export interface Marker {
  alert: number;
  x: number;
  y: number;
  angle: number;
  /** The tile the alert is about, to centre the view on. */
  target: Node;
}

/** Inset of an edge marker from the canvas edge, and its radius, CSS pixels. */
export const MARKER_INSET = 22;
export const MARKER_RADIUS = 14;

/** The tile an alert is about: the middle of its component's first fixture inside the hull. */
export function alertTarget(plan: Plan, s: GameState, alert: number): Node | null {
  const a = s.alerts.find((x) => x.id === alert);
  const f = a ? fixturesOf(plan, a.component).find((x) => !x.external) : null;
  if (!f) return null;
  const b = fixtureBox(f);
  return { deck: f.deck, x: b.x + Math.floor(b.w / 2), y: b.y + Math.floor(b.h / 2) };
}

export function alertMarkers(plan: Plan, layout: DeckLayout, s: GameState): Marker[] {
  const out: Marker[] = [];
  for (const a of s.alerts) {
    const target = alertTarget(plan, s, a.id);
    if (!target) continue;
    const o = tileOrigin(layout, target);
    const m = edgeMarker(layout.width, layout.height, o.x + layout.scale / 2, o.y + layout.scale / 2, MARKER_INSET);
    if (m) out.push({ alert: a.id, ...m, target });
  }
  return out;
}

function drawMarker(ctx: Ctx, m: Marker, blink: boolean): void {
  const r = MARKER_RADIUS;
  ctx.save();
  ctx.translate(m.x, m.y);
  // An arrow toward the trouble, then a warning triangle on a dark disc, so it reads without colour.
  ctx.save();
  ctx.rotate(m.angle);
  ctx.fillStyle = blink ? P.AMBER : '#8a5a20';
  ctx.beginPath();
  ctx.moveTo(r + 9, 0);
  ctx.lineTo(r - 1, -7);
  ctx.lineTo(r - 1, 7);
  ctx.closePath();
  ctx.fill();
  ctx.restore();
  ctx.fillStyle = 'rgba(10, 10, 12, 0.85)';
  ctx.beginPath();
  ctx.arc(0, 0, r, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = blink ? P.AMBER : '#8a5a20';
  ctx.lineWidth = 2;
  ctx.stroke();
  ctx.fillStyle = blink ? P.AMBER : '#c08030';
  ctx.beginPath();
  ctx.moveTo(0, -8);
  ctx.lineTo(8, 6);
  ctx.lineTo(-8, 6);
  ctx.closePath();
  ctx.fill();
  ctx.fillStyle = '#1a1208';
  ctx.font = `bold 11px ${P.TYPEWRITER}`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('!', 0, 1.5);
  ctx.restore();
}

function drawPath(ctx: Ctx, plan: Plan, layout: DeckLayout, s: GameState, p: Person): void {
  if (p.path.length === 0) return;
  const S = layout.scale;
  ctx.strokeStyle = P.PATH;
  ctx.lineWidth = Math.max(1.5, S * 0.08);
  ctx.setLineDash([S * 0.15, S * 0.2]);
  ctx.beginPath();
  let prev: Node = p.at;
  let o = tileOrigin(layout, prev);
  ctx.moveTo(o.x + S / 2, o.y + S / 2);
  for (const n of p.path) {
    o = tileOrigin(layout, n);
    if (n.deck !== prev.deck) ctx.moveTo(o.x + S / 2, o.y + S / 2);
    else ctx.lineTo(o.x + S / 2, o.y + S / 2);
    prev = n;
  }
  ctx.stroke();
  ctx.setLineDash([]);
  const end = p.task ? taskPlace(plan, p.task) : p.path[p.path.length - 1]!;
  if (end) {
    const e = tileOrigin(layout, end);
    ctx.strokeStyle = P.SELECT;
    ctx.beginPath();
    ctx.arc(e.x + S / 2, e.y + S / 2, S * 0.3, 0, Math.PI * 2);
    ctx.stroke();
  }
  void s;
}

function drawPerson(ctx: Ctx, plan: Plan, layout: DeckLayout, s: GameState, p: Person, alpha: number): void {
  const S = layout.scale;
  const pt = personPoint(p, alpha, s.clock.pace);
  const o = layout.origins[pt.deck]!;
  const cx = o.x + pt.x * S;
  const cy = o.y + pt.y * S;
  // The captain is always the one selected in M0: a ring underfoot.
  ctx.strokeStyle = P.SELECT;
  ctx.lineWidth = 1.5;
  ctx.setLineDash([S * 0.2, S * 0.12]);
  ctx.beginPath();
  ctx.arc(cx, cy, S * 0.46, 0, Math.PI * 2);
  ctx.stroke();
  ctx.setLineDash([]);
  ctx.save();
  ctx.translate(cx, cy);
  ctx.rotate(facingOf(plan, p));
  ctx.fillStyle = 'rgba(0,0,0,0.35)';
  ctx.beginPath();
  ctx.ellipse(S * 0.05, S * 0.07, S * 0.32, S * 0.2, 0, 0, Math.PI * 2);
  ctx.fill();
  // Shoulders in a long coat, a head, and a cap with its peak to the front.
  ctx.fillStyle = P.CAPTAIN_COAT;
  ctx.beginPath();
  ctx.ellipse(0, 0, S * 0.3, S * 0.17, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = 'rgba(0,0,0,0.5)';
  ctx.lineWidth = 1;
  ctx.stroke();
  ctx.fillStyle = P.SKIN;
  ctx.beginPath();
  ctx.arc(0, 0, S * 0.13, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = P.CAPTAIN_CAP;
  ctx.beginPath();
  ctx.arc(0, S * 0.01, S * 0.13, Math.PI, 0);
  ctx.fill();
  ctx.fillRect(-S * 0.09, -S * 0.2, S * 0.18, S * 0.08);
  ctx.restore();
}
