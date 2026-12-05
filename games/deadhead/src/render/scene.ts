// What moves, drawn each frame over the still decks: people, the captain's path, the tile under the
// mouse, manned stations lit, and faults marked with a shape as well as a colour (SPEC 18.1).

import { STEP_DS, WALK_MM_PER_DS } from '../content/tuning.ts';
import { fixture, fixtureBox, index, nodeAt, spots, type Plan } from '../sim/deck.ts';
import { alertNode, AIR_POINT } from '../sim/hazards.ts';
import { part } from '../sim/ship.ts';
import { moveCost } from '../sim/path.ts';
import type { GameState, Node, Person, Walker } from '../sim/state.ts';
import { stationSpot, taskPlace, taskProgress } from '../sim/tasks.ts';
import { edgeMarker } from './camera.ts';
import { tileOrigin, type DeckLayout } from './layout.ts';
import * as P from './palette.ts';
import { deckColours } from './portrait.ts';
import { ITEM } from './fixtures.ts';

type Ctx = CanvasRenderingContext2D;

export interface View {
  hover: Node | null;
  /** The person taking orders (SPEC 9.4): a ring underfoot. */
  selected?: number;
  /** What people are saying, to draw as bubbles over them (SPEC 12.6). */
  bubbles?: { who: number; text: string }[];
  /** How far into the next step the sim is, 0-1, so walking looks smooth between steps. */
  alpha: number;
  /** Real milliseconds, for blinking. */
  now: number;
  /** Fixtures the shipper's slip points at (SPEC 18.6): ringed in pencil. */
  hint?: string[];
}

/** Where a person is, in tile units on their deck, between `at` and the next tile. */
export function personPoint(p: Walker, alpha: number, pace: GameState['clock']['pace']): { deck: number; x: number; y: number } {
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
    const f = 'station' in t ? spotFacing(plan, t.station, t.kind === 'man' ? t.spot : undefined) : 'at' in t ? facingTo(plan, t) : undefined;
    return { n: 0, e: Math.PI / 2, s: Math.PI, w: -Math.PI / 2 }[f ?? 's'];
  }
  return Math.PI;
}

/** Facing the fixture a part's work is at, or the fire. */
function facingTo(plan: Plan, t: { at: Node; kind: string; component?: string; fixture?: string }): 'n' | 'e' | 's' | 'w' {
  const f = t.fixture ? fixture(plan, t.fixture) : t.component ? plan.fixtures.find((x) => x.component === t.component) : null;
  if (!f) return 's';
  const b = fixtureBox(f);
  const dx = b.x + (b.w - 1) / 2 - t.at.x;
  const dy = b.y + (b.h - 1) / 2 - t.at.y;
  return Math.abs(dx) > Math.abs(dy) ? (dx > 0 ? 'e' : 'w') : dy > 0 ? 's' : 'n';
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

  drawHazards(ctx, plan, layout, s, view.now);

  // Tells caught: a pencilled query by the fixture (SPEC 8.4). Jury-rigs: a strip of tape.
  for (const c of s.ship.components) {
    const t = c.tell?.seen ? c.tell : null;
    const fx = t ? (t.fixture ? fixture(plan, t.fixture) : null) : c.jury >= 0 ? plan.fixtures.find((x) => x.component === c.id) : null;
    const n = fx ? { deck: fx.deck, x: fx.x, y: fx.y } : t && t.at >= 0 ? nodeAt(plan, t.at) : null;
    if (!n || c.fault) continue;
    const o = tileOrigin(layout, n);
    ctx.save();
    ctx.fillStyle = t ? 'rgba(226, 218, 190, 0.9)' : 'rgba(200, 190, 150, 0.85)';
    ctx.font = `bold ${Math.round(S * 0.9)}px ${P.TYPEWRITER}`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    if (t) ctx.fillText('?', o.x + S * 0.2, o.y + S * 0.1);
    else ctx.fillRect(o.x + S * 0.05, o.y + S * 0.35, S * 0.9, S * 0.25);
    ctx.restore();
  }

  // Faults: a blinking amber outline and a warning triangle, so it reads without colour.
  for (const c of s.ship.components) {
    if (!c.fault) continue;
    const f = c.fault.fixture ? fixture(plan, c.fault.fixture) : null;
    const hullAt = !f && c.fault.at >= 0 ? nodeAt(plan, c.fault.at) : null;
    if (!f && !hullAt) continue;
    const at = f ? { deck: f.deck, ...fixtureBox(f) } : { deck: hullAt!.deck, x: hullAt!.x, y: hullAt!.y, w: 1, h: 1 };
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

  for (const id of view.hint ?? []) {
    const f = fixture(plan, id);
    if (f) drawPencilRing(ctx, layout, f.deck, fixtureBox(f), view.now);
  }

  // The tile under the mouse.
  if (view.hover) {
    const o = tileOrigin(layout, view.hover);
    ctx.strokeStyle = P.HOVER;
    ctx.lineWidth = 1.5;
    ctx.strokeRect(o.x + 1, o.y + 1, S - 2, S - 2);
  }

  for (const p of s.people) {
    if (p.id === (view.selected ?? 1) || p.role === 'captain') drawPath(ctx, plan, layout, s, p, view.alpha);
    drawPerson(ctx, plan, layout, s, p, view.alpha, p.id === (view.selected ?? 1));
  }
  // Work under way: a bar over whoever is at it, filling as it goes, with a spark at its end (SPEC 18.1).
  for (const p of s.people) {
    const done = taskProgress(s, p);
    if (done !== null) drawProgress(ctx, layout, s, p, done, view.alpha, view.now);
  }
  // Inspectors aboard (SPEC 13.4): two figures in the harbour's grey, each with a clipboard.
  for (const w of s.law.inspection?.party ?? []) drawInspector(ctx, layout, s, w, view.alpha);
  // A patrol's party come through the collar, waiting at the lock while she reads their declaration (SPEC 15a).
  const i = s.law.inspection;
  if (i?.auth && (i.stage === 'declare' || i.stage === 'called') && !i.party.length) {
    const lock = plan.fixtures.find((f) => f.kind === 'lock');
    const at = lock ? stationSpot(plan, lock.id) : null;
    if (at) {
      drawInspector(ctx, layout, s, { at, path: [], along: 0 }, view.alpha);
      const beside = [
        { ...at, x: at.x + 1 },
        { ...at, x: at.x - 1 },
        { ...at, y: at.y + 1 },
        { ...at, y: at.y - 1 },
      ].find((n) => plan.walkable[index(plan, n)]);
      if (beside) drawInspector(ctx, layout, s, { at: beside, path: [], along: 0 }, view.alpha);
    }
  }
  for (const b of view.bubbles ?? []) {
    const p = s.people.find((q) => q.id === b.who);
    if (p) drawBubble(ctx, layout, s, p, b.text, view.alpha);
  }

  for (const m of alertMarkers(plan, layout, s)) drawMarker(ctx, m, blink);
}

/**
 * Fire, air, doors, and vents (SPEC 8.8, 8.1): flames flickering on burning tiles, a cold haze over a room losing
 * its air, a bar across a shut door, hatching on a vented room. Shapes as well as colour (SPEC 18.1).
 */
function drawHazards(ctx: Ctx, plan: Plan, layout: DeckLayout, s: GameState, now: number): void {
  const S = layout.scale;
  plan.rooms.forEach((r, i) => {
    const air = Math.floor((s.air[i] ?? 100 * AIR_POINT) / AIR_POINT);
    const vented = s.vents.includes(i);
    if (air >= 90 && !vented) return;
    const o = tileOrigin(layout, { deck: r.deck, x: r.x, y: r.y });
    ctx.fillStyle = `rgba(120, 150, 190, ${(((100 - air) / 100) * 0.45).toFixed(3)})`;
    ctx.fillRect(o.x, o.y, r.w * S, r.h * S);
    if (vented) {
      ctx.save();
      ctx.strokeStyle = 'rgba(170, 200, 230, 0.5)';
      ctx.lineWidth = 1;
      ctx.beginPath();
      for (let k = -r.h; k < r.w; k++) {
        ctx.moveTo(o.x + k * S, o.y + r.h * S);
        ctx.lineTo(o.x + (k + r.h) * S, o.y);
      }
      ctx.rect(o.x, o.y, r.w * S, r.h * S);
      ctx.clip();
      ctx.stroke();
      ctx.restore();
    }
  });
  for (const d of s.doors) {
    const n = nodeAt(plan, d);
    const o = tileOrigin(layout, n);
    const across = plan.walkable[index(plan, { ...n, x: n.x - 1 })] || plan.walkable[index(plan, { ...n, x: n.x + 1 })];
    ctx.fillStyle = '#c8b27a';
    if (across) ctx.fillRect(o.x + S * 0.4, o.y, S * 0.2, S);
    else ctx.fillRect(o.x, o.y + S * 0.4, S, S * 0.2);
  }
  drawFire(ctx, plan, layout, s, now);
}

/**
 * Fire (SPEC 8.8), seen from above: one roiling body over the burning tiles, white at its heart and red at its
 * edge, its light thrown across the room and beating; a flame's own shape at each tile's heart, so it reads
 * without colour; embers thrown off; smoke lying over it and drifting aft. Held still at `now` 0.
 */
function drawFire(ctx: Ctx, plan: Plan, layout: DeckLayout, s: GameState, now: number): void {
  if (!s.fires.length) return;
  const S = layout.scale;
  const t = now / 1000;
  const fires = s.fires.map((f) => {
    const o = tileOrigin(layout, nodeAt(plan, f.i));
    return { i: f.i, heat: Math.min(1, f.n / 100), cx: o.x + S / 2, cy: o.y + S / 2 };
  });
  const beat = (i: number) => 0.8 + 0.2 * Math.sin(t * 9.1 + i * 1.3) * Math.sin(t * 5.7 + i * 0.7);
  const blob = (x: number, y: number, r: number, stops: [number, string][]) => {
    const g = ctx.createRadialGradient(x, y, 0, x, y, r);
    for (const [at, c] of stops) g.addColorStop(at, c);
    ctx.fillStyle = g;
    ctx.fillRect(x - r, y - r, r * 2, r * 2);
  };
  ctx.save();
  // Scorch under it.
  for (const f of fires) blob(f.cx, f.cy, S * 0.95, [[0, 'rgba(10, 6, 4, 0.75)'], [0.6, 'rgba(10, 6, 4, 0.45)'], [1, 'rgba(10, 6, 4, 0)']]);
  ctx.globalCompositeOperation = 'lighter';
  // Its light on the room.
  for (const f of fires) {
    const a = (0.16 + f.heat * 0.16) * beat(f.i);
    blob(f.cx, f.cy, S * (2.6 + f.heat * 2.4), [[0, `rgba(255, 140, 50, ${a})`], [0.35, `rgba(240, 96, 36, ${a * 0.45})`], [1, 'rgba(240, 96, 36, 0)']]);
  }
  // The body: lobes turning about each tile, running into their neighbours'.
  for (const f of fires) {
    const lobes = 5;
    for (let k = 0; k < lobes; k++) {
      const turn = t * (0.9 + k * 0.37) * (k % 2 ? 1 : -1) + f.i * 0.9 + (k * Math.PI * 2) / lobes;
      const out = S * (0.16 + 0.2 * (0.5 + 0.5 * Math.sin(t * (2.3 + k * 0.6) + f.i + k)));
      const r = S * (0.34 + f.heat * 0.3) * (0.8 + 0.25 * Math.sin(t * (3.1 + k * 0.9) + f.i * 2 + k * 1.7));
      blob(f.cx + Math.cos(turn) * out, f.cy + Math.sin(turn) * out, r, [
        [0, 'rgba(255, 226, 150, 0.5)'],
        [0.3, 'rgba(255, 150, 50, 0.42)'],
        [0.65, 'rgba(214, 62, 20, 0.22)'],
        [1, 'rgba(160, 30, 10, 0)'],
      ]);
    }
  }
  // The heart of each: a flame's shape, white-hot, leaning as it burns.
  for (const f of fires) {
    const lean = Math.sin(t * 6.3 + f.i * 1.9) * S * 0.09;
    const tall = S * (0.42 + f.heat * 0.26) * (0.86 + 0.14 * Math.sin(t * 11.7 + f.i));
    const half = S * (0.15 + f.heat * 0.06);
    const by = f.cy + S * 0.3;
    ctx.fillStyle = `rgba(255, 244, 214, ${0.85 * beat(f.i + 3)})`;
    ctx.beginPath();
    ctx.moveTo(f.cx - half, by - half * 0.4);
    ctx.quadraticCurveTo(f.cx - half * 1.25, by - tall * 0.55, f.cx + lean, by - tall);
    ctx.quadraticCurveTo(f.cx + half * 1.25, by - tall * 0.55, f.cx + half, by - half * 0.4);
    ctx.quadraticCurveTo(f.cx, by + half * 0.5, f.cx - half, by - half * 0.4);
    ctx.fill();
  }
  // Embers thrown off, dying as they go.
  if (now > 0) {
    for (const f of fires) {
      for (let k = 0; k < 4; k++) {
        const life = (t * (0.5 + k * 0.17) + ((f.i * 0.37 + k * 0.29) % 1)) % 1;
        const a = f.i * 2.4 + k * 1.57 + Math.floor(t * (0.5 + k * 0.17) + ((f.i * 0.37 + k * 0.29) % 1)) * 2.1;
        const d = S * (0.3 + life * (1.2 + f.heat));
        const px = Math.max(1, S * 0.06);
        ctx.fillStyle = `rgba(255, 200, 110, ${(1 - life) * 0.9})`;
        ctx.fillRect(f.cx + Math.cos(a) * d, f.cy + Math.sin(a) * d - life * S * 0.3, px, px);
      }
    }
  }
  ctx.globalCompositeOperation = 'source-over';
  // Smoke: soft dark rolls swelling off the fire and drifting aft, thinning as they go.
  for (const f of fires) {
    for (let k = 0; k < 3; k++) {
      const life = now > 0 ? (t * (0.16 + k * 0.05) + ((f.i * 0.61 + k * 0.33) % 1)) % 1 : (k + 1) / 4;
      const drift = S * life * (1.4 + f.heat * 1.4);
      const x = f.cx + Math.sin(f.i * 1.3 + k * 2.2) * S * 0.5 + Math.sin(t * 0.7 + k + f.i) * S * 0.15 * life;
      const y = f.cy - S * 0.2 + drift;
      const r = S * (0.4 + life * (0.9 + f.heat * 0.5));
      const a = 0.34 * (1 - life) * (0.5 + f.heat * 0.5);
      blob(x, y, r, [[0, `rgba(26, 23, 22, ${a})`], [0.6, `rgba(26, 23, 22, ${a * 0.6})`], [1, 'rgba(26, 23, 22, 0)']]);
    }
  }
  ctx.restore();
}

/**
 * A pencil ring round a fixture (SPEC 18.6): two loose, slightly offset loops in a soft graphite, breathing
 * slowly, so it reads as a mark someone made on the plan rather than a light.
 */
function drawPencilRing(ctx: Ctx, layout: DeckLayout, deck: number, box: { x: number; y: number; w: number; h: number }, now: number): void {
  const S = layout.scale;
  const o = tileOrigin(layout, { deck, x: box.x, y: box.y });
  const cx = o.x + (box.w * S) / 2;
  const cy = o.y + (box.h * S) / 2;
  const rx = (box.w * S) / 2 + S * 0.55;
  const ry = (box.h * S) / 2 + S * 0.55;
  const breath = 0.55 + 0.35 * Math.sin(now / 700);
  ctx.save();
  ctx.lineCap = 'round';
  ctx.strokeStyle = `rgba(226, 218, 190, ${breath.toFixed(3)})`;
  for (let k = 0; k < 2; k++) {
    ctx.lineWidth = Math.max(1.2, S * (k ? 0.07 : 0.1));
    ctx.beginPath();
    // A loop drawn by hand: a wobble in the radius, and the end run past the start.
    for (let i = 0; i <= 40; i++) {
      const a = -0.6 + k * 0.4 + (i / 36) * Math.PI * 2;
      const wob = 1 + 0.05 * Math.sin(a * 3 + k * 1.7);
      const x = cx + Math.cos(a) * rx * wob + k * S * 0.08;
      const y = cy + Math.sin(a) * ry * wob - k * S * 0.06;
      if (i === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    }
    ctx.stroke();
  }
  ctx.restore();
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
  if (!a) return null;
  const f = a.component ? part(s, a.component).fault : null;
  const fx = f?.fixture ? fixture(plan, f.fixture) : null;
  if (fx) {
    const b = fixtureBox(fx);
    return { deck: fx.deck, x: b.x + Math.floor(b.w / 2), y: b.y + Math.floor(b.h / 2) };
  }
  return alertNode(s, plan, a);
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

function drawPath(ctx: Ctx, plan: Plan, layout: DeckLayout, s: GameState, p: Person, alpha: number): void {
  if (p.path.length === 0) return;
  const S = layout.scale;
  ctx.strokeStyle = P.PATH;
  ctx.lineWidth = Math.max(1.5, S * 0.08);
  ctx.setLineDash([S * 0.15, S * 0.2]);
  ctx.beginPath();
  // From where the walker is now, part way along the first step: nothing is drawn behind her.
  const pt = personPoint(p, alpha, s.clock.pace);
  let prev: Node = { deck: pt.deck, x: p.at.x, y: p.at.y };
  const here = layout.origins[pt.deck]!;
  ctx.moveTo(here.x + pt.x * S, here.y + pt.y * S);
  for (const n of p.path) {
    const o = tileOrigin(layout, n);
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
}

/** A small bar over someone's head: how far their work has gone, and a working spark that flickers along it. */
function drawProgress(ctx: Ctx, layout: DeckLayout, s: GameState, p: Person, done: number, alpha: number, now: number): void {
  const S = layout.scale;
  const pt = personPoint(p, alpha, s.clock.pace);
  const o = layout.origins[pt.deck]!;
  const w = Math.max(18, S * 1.1);
  const h = Math.max(4, S * 0.2);
  const x = o.x + pt.x * S - w / 2;
  const y = o.y + pt.y * S - S * 0.75 - h;
  ctx.fillStyle = 'rgba(10, 10, 12, 0.8)';
  ctx.fillRect(x - 1, y - 1, w + 2, h + 2);
  ctx.fillStyle = P.AMBER;
  ctx.fillRect(x, y, w * done, h);
  // The spark: on and off, at the bar's leading edge.
  if (Math.floor(now / 160) % 3 !== 0) {
    ctx.fillStyle = '#fff4d0';
    ctx.fillRect(x + w * done - 1, y - 1, 2, h + 2);
  }
}

/** Break a line into rows no wider than `max` pixels, at spaces. */
function wrapText(text: string, max: number, width: (t: string) => number): string[] {
  const rows: string[] = [];
  let row = '';
  for (const word of text.split(' ')) {
    const next = row ? `${row} ${word}` : word;
    if (row && width(next) > max) {
      rows.push(row);
      row = word;
    } else row = next;
  }
  if (row) rows.push(row);
  return rows;
}

/** A speech bubble over someone (SPEC 12.6): a slip of paper with what they said, in full, wrapped. */
function drawBubble(ctx: Ctx, layout: DeckLayout, s: GameState, p: Person, text: string, alpha: number): void {
  const S = layout.scale;
  const pt = personPoint(p, alpha, s.clock.pace);
  const o = layout.origins[pt.deck]!;
  const cx = o.x + pt.x * S;
  const cy = o.y + pt.y * S - S * 0.6;
  const size = Math.max(10, Math.min(13, Math.round(S * 0.55)));
  ctx.font = `${size}px ${P.TYPEWRITER}`;
  const rows = wrapText(text, size * 22, (t) => ctx.measureText(t).width);
  const line = size + 3;
  const w = Math.max(...rows.map((r) => ctx.measureText(r).width)) + 10;
  const h = rows.length * line + 6;
  const x = Math.max(4, Math.min(layout.width - w - 4, cx - w / 2));
  const y = Math.max(4, cy - h - 6);
  ctx.fillStyle = 'rgba(244, 236, 214, 0.94)';
  ctx.strokeStyle = 'rgba(40, 30, 20, 0.6)';
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.rect(x, y, w, h);
  ctx.moveTo(cx - 4, y + h);
  ctx.lineTo(cx, y + h + 6);
  ctx.lineTo(cx + 4, y + h);
  ctx.fill();
  ctx.stroke();
  ctx.fillStyle = '#2a2018';
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  rows.forEach((r, i) => ctx.fillText(r, x + 5, y + 3 + line * (i + 0.5) + 1));
}

function drawInspector(ctx: Ctx, layout: DeckLayout, s: GameState, w: Walker, alpha: number): void {
  const S = layout.scale;
  const pt = personPoint(w, alpha, s.clock.pace);
  const o = layout.origins[pt.deck]!;
  const cx = o.x + pt.x * S;
  const cy = o.y + pt.y * S;
  const next = w.path[0];
  // A bright ring underfoot, so a stranger aboard reads at the fitted view (about 20 px a tile).
  ctx.strokeStyle = P.INSPECTOR_RING;
  ctx.lineWidth = Math.max(2, S * 0.1);
  ctx.beginPath();
  ctx.arc(cx, cy, S * 0.5, 0, Math.PI * 2);
  ctx.stroke();
  ctx.save();
  ctx.translate(cx, cy);
  if (next && next.deck === w.at.deck) ctx.rotate(Math.atan2(next.y - w.at.y, next.x - w.at.x) + Math.PI / 2);
  ctx.fillStyle = 'rgba(0,0,0,0.35)';
  ctx.beginPath();
  ctx.ellipse(S * 0.05, S * 0.07, S * 0.36, S * 0.22, 0, 0, Math.PI * 2);
  ctx.fill();
  // A harbour-blue uniform coat, a white peaked cap, and the clipboard held out in front.
  ctx.fillStyle = P.INSPECTOR_COAT;
  ctx.beginPath();
  ctx.ellipse(0, 0, S * 0.36, S * 0.21, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = 'rgba(255,255,255,0.8)';
  ctx.lineWidth = Math.max(1, S * 0.05);
  ctx.stroke();
  ctx.fillStyle = P.SKIN;
  ctx.beginPath();
  ctx.arc(0, 0, S * 0.14, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = P.INSPECTOR_CAP;
  ctx.beginPath();
  ctx.arc(0, S * 0.01, S * 0.14, Math.PI, 0);
  ctx.fill();
  ctx.fillRect(-S * 0.1, -S * 0.22, S * 0.2, S * 0.08);
  ctx.fillStyle = P.CLIPBOARD;
  ctx.strokeStyle = '#2a2018';
  ctx.lineWidth = 1;
  ctx.fillRect(S * 0.1, -S * 0.46, S * 0.26, S * 0.2);
  ctx.strokeRect(S * 0.1, -S * 0.46, S * 0.26, S * 0.2);
  ctx.restore();
}

function drawPerson(ctx: Ctx, plan: Plan, layout: DeckLayout, s: GameState, p: Person, alpha: number, selected: boolean): void {
  const S = layout.scale;
  const pt = personPoint(p, alpha, s.clock.pace);
  const o = layout.origins[pt.deck]!;
  const cx = o.x + pt.x * S;
  const cy = o.y + pt.y * S;
  // The one taking orders: a ring underfoot.
  if (selected) {
    ctx.strokeStyle = P.SELECT;
    ctx.lineWidth = 1.5;
    ctx.setLineDash([S * 0.2, S * 0.12]);
    ctx.beginPath();
    ctx.arc(cx, cy, S * 0.46, 0, Math.PI * 2);
    ctx.stroke();
    ctx.setLineDash([]);
  }
  const look = p.crew ? deckColours(p.crew.look) : null;
  ctx.save();
  ctx.translate(cx, cy);
  ctx.rotate(facingOf(plan, p));
  ctx.fillStyle = 'rgba(0,0,0,0.35)';
  ctx.beginPath();
  ctx.ellipse(S * 0.05, S * 0.07, S * 0.32, S * 0.2, 0, 0, Math.PI * 2);
  ctx.fill();
  // Shoulders in a long coat (a crew member's own clothes), a head, and the captain's cap with its peak to the front.
  ctx.fillStyle = look ? look.coat : P.CAPTAIN_COAT;
  ctx.beginPath();
  ctx.ellipse(0, 0, S * 0.3, S * 0.17, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = 'rgba(0,0,0,0.5)';
  ctx.lineWidth = 1;
  ctx.stroke();
  ctx.fillStyle = look ? look.skin : P.SKIN;
  ctx.beginPath();
  ctx.arc(0, 0, S * 0.13, 0, Math.PI * 2);
  ctx.fill();
  // A spare in hand (SPEC 8.6): its box held out in front, from the racks to the part.
  if (p.carry) ITEM[p.carry](ctx, 0, -S * 0.3, S * 0.3, 0);
  // In a suit: a helmet's ring round the head (SPEC 8.6).
  if (p.suit) {
    ctx.strokeStyle = 'rgba(235, 235, 225, 0.95)';
    ctx.lineWidth = Math.max(1.5, S * 0.06);
    ctx.beginPath();
    ctx.arc(0, 0, S * 0.2, 0, Math.PI * 2);
    ctx.stroke();
  }
  if (look) {
    ctx.fillStyle = look.hair;
    ctx.beginPath();
    ctx.arc(0, S * 0.03, S * 0.13, Math.PI * 0.9, Math.PI * 2.1);
    ctx.fill();
    // Asleep or dozing: a Z, so it reads without colour (SPEC 18.1).
    if (p.dozing || (p.task?.kind === 'man' && p.task.doing && ['bed', 'bunk'].includes(fixture(plan, p.task.station)?.kind ?? ''))) {
      ctx.restore();
      ctx.fillStyle = 'rgba(230, 230, 255, 0.85)';
      ctx.font = `bold ${Math.round(S * 0.45)}px ${P.TYPEWRITER}`;
      ctx.textAlign = 'center';
      ctx.fillText('z', cx + S * 0.32, cy - S * 0.3);
      return;
    }
    ctx.restore();
    return;
  }
  if (p.dozing) {
    ctx.restore();
    ctx.fillStyle = 'rgba(230, 230, 255, 0.85)';
    ctx.font = `bold ${Math.round(S * 0.45)}px ${P.TYPEWRITER}`;
    ctx.textAlign = 'center';
    ctx.fillText('z', cx + S * 0.32, cy - S * 0.3);
    return;
  }
  ctx.fillStyle = P.CAPTAIN_CAP;
  ctx.beginPath();
  ctx.arc(0, S * 0.01, S * 0.13, Math.PI, 0);
  ctx.fill();
  ctx.fillRect(-S * 0.09, -S * 0.2, S * 0.18, S * 0.08);
  ctx.restore();
}
