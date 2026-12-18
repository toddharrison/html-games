// The wick's work and the creatures' own light as drawn (SPEC 9.7, 10.5): a thin thread of a flame's light running to
// the head of the staff while she draws on it, the spill's cold streak from the staff to its mark, the pale's thin ring
// on the floor, a fed moth's ember; and the light the layer is given for them, from the very sources the sim's field
// has (sim/cast.ts `castLights`, sim/creatures.ts `creatureLights`), so the drawing and the field agree. The streak,
// the ring, and the ember are drawn only while the field has their light, and nothing on a tile the hireling can't
// see.

import type { LightSource } from '@html-games/light';
import type { LayerLight } from '@html-games/light/webgl';
import { CAST_LOOK } from '../content/light.ts';
import type { Body } from '../sim/body.ts';
import { castLights } from '../sim/cast.ts';
import { creatureLights, creatureOf } from '../sim/creatures.ts';
import { apart } from '../sim/party.ts';
import type { GameState } from '../sim/state.ts';
import { creatureAt, drawnAt, type Nudge, staffHead } from './bodies.ts';
import type { FlameAt, Window } from './glow.ts';
import { noise } from './noise.ts';

type At = { x: number; y: number };

/** Is this light of the cast's the pale's: a pale stands and it is within a step of the pale's centre? (Else the spill's.) */
function paleLight(s: GameState, l: LightSource): boolean {
  const p = s.cast.pale;
  return p !== null && s.turn < p.until && apart(l, p) <= 1;
}

/** The layer's lights for the cast's and the creatures' light: the same sources as the field's, in their colours. */
export function castLayerLights(s: GameState): LayerLight[] {
  const out: LayerLight[] = [];
  for (const l of castLights(s)) {
    const look = paleLight(s, l) ? CAST_LOOK.pale : CAST_LOOK.spill;
    // No flame to see at a point of it: no halo.
    out.push({ x: l.x + 0.5, y: l.y + 0.5, z: look.z, size: 0.05, halo: 0, color: look.color, power: l.power, radius: l.radius, ...(l.beam ? { beam: l.beam } : {}) });
  }
  for (const l of creatureLights(s)) out.push({ x: l.x + 0.5, y: l.y + 0.5, power: l.power, radius: l.radius, color: CAST_LOOK.ember.color, soft: true });
  return out;
}

/** What of the wick's work and the moths' embers is drawn now (in tiles), each only where the rules above allow. */
export interface CastMarks {
  /** From each flame drawn on to the staff's head, while she draws and is drawn. */
  threads: { from: At; to: At }[];
  /** The spill thrown in the turn just played, while the field has its light. */
  streak: { from: At; to: At } | null;
  /** The pale standing, while the field has its light: its centre and radius. */
  ring: { x: number; y: number; r: number } | null;
  /** Each fed moth drawn whose own light the field has: where, and how strong its ember is (0 to 1). */
  embers: { body: number; x: number; y: number; k: number }[];
}

/**
 * The marks to draw: `shown` are the bodies drawn this frame (render/bodies.ts `shownBodies`), `fires` the flames as
 * drawn, `nudges` each body's lunge or flinch.
 */
export function castMarks(s: GameState, shown: readonly Body[], fires: readonly FlameAt[], nudges: readonly Nudge[], alpha: number, t: number, calm: boolean): CastMarks {
  const lights = castLights(s);
  const drawn = (id: number) => shown.some((b) => b.id === id);
  const marks: CastMarks = { threads: [], streak: null, ring: null, embers: [] };
  const d = s.cast.drawing;
  if (d && drawn(d.by)) {
    const to = staffHead(s, s.bodies[d.by]!, alpha);
    for (const item of d.items) {
      const f = fires.find((o) => o.id === item);
      if (f && f.hood !== 'dark') marks.threads.push({ from: { x: f.x, y: f.y }, to });
    }
  }
  const sp = s.cast.spill;
  if (sp && sp.turn === s.turn - 1 && lights.some((l) => !paleLight(s, l))) {
    const from = drawn(sp.by) ? staffHead(s, s.bodies[sp.by]!, alpha) : { x: sp.x0 + 0.5, y: sp.y0 + 0.5 };
    marks.streak = { from, to: { x: sp.x1 + 0.5, y: sp.y1 + 0.5 } };
  }
  const p = s.cast.pale;
  if (p && s.turn < p.until && lights.some((l) => paleLight(s, l))) marks.ring = { x: p.x + 0.5, y: p.y + 0.5, r: CAST_LOOK.pale.radius };
  const glows = creatureLights(s);
  for (const b of shown) {
    const c = creatureOf(s, b.id);
    if (!c || c.glow <= 0 || b.dead || !glows.some((l) => l.x === b.x && l.y === b.y)) continue;
    const at = c.kind === 'moth' ? creatureAt(s, b, c, fires, alpha, t, calm) : drawnAt(s, b, alpha);
    const push = nudges.find((n) => n.body === b.id);
    marks.embers.push({ body: b.id, x: at.x + (push?.x ?? 0), y: at.y + (push?.y ?? 0), k: Math.min(1, c.glow / 100) });
  }
  return marks;
}

/** A line of single pixels from one point to another (tiles), each pixel given to `put` with how far along it is (0 to 1). */
function line(from: At, to: At, v: Window, put: (px: number, py: number, k: number) => void): void {
  const x0 = from.x * v.per - v.x0;
  const y0 = from.y * v.per - v.y0;
  const x1 = to.x * v.per - v.x0;
  const y1 = to.y * v.per - v.y0;
  const n = Math.max(1, Math.ceil(Math.max(Math.abs(x1 - x0), Math.abs(y1 - y0))));
  for (let i = 0; i <= n; i++) put(Math.floor(x0 + ((x1 - x0) * i) / n), Math.floor(y0 + ((y1 - y0) * i) / n), i / n);
}

/** Is the tile under this pixel of the picture seen by the hireling? */
const onSeen = (v: Window, seenAt: (x: number, y: number) => boolean) => (px: number, py: number) =>
  seenAt(Math.floor((px + v.x0) / v.per), Math.floor((py + v.y0) / v.per));

/** The pale's ring on the floor, in the scene (the layer lights it by the pale's own light). */
export function drawRing(g: CanvasRenderingContext2D, m: CastMarks, v: Window, seenAt: (x: number, y: number) => boolean): void {
  if (!m.ring) return;
  const ok = onSeen(v, seenAt);
  const cx = m.ring.x * v.per - v.x0;
  const cy = m.ring.y * v.per - v.y0;
  const R = m.ring.r * v.per;
  const [r, gr, b] = CAST_LOOK.pale.ring;
  g.fillStyle = `rgb(${r},${gr},${b})`;
  for (let py = Math.floor(cy - R - 1); py <= cy + R + 1; py++) {
    for (let px = Math.floor(cx - R - 1); px <= cx + R + 1; px++) {
      if (Math.abs(Math.hypot(px + 0.5 - cx, py + 0.5 - cy) - R) < 0.5 && ok(px, py)) g.fillRect(px, py, 1, 1);
    }
  }
}

/**
 * The glowing marks, in the emissive picture: each thread a thin, broken shimmer of the flame's light; the streak a
 * cold white line with a faint edge, fading over the turn (`fade` 0 to 1); each ember a warm point.
 */
export function drawCastGlow(g: CanvasRenderingContext2D, m: CastMarks, v: Window, seenAt: (x: number, y: number) => boolean, t: number, fade: number): void {
  const ok = onSeen(v, seenAt);
  const [tr, tg, tb] = CAST_LOOK.thread.color;
  for (const th of m.threads) {
    line(th.from, th.to, v, (px, py, k) => {
      // Broken here and there, the breaks running along it from the flame.
      const a = CAST_LOOK.thread.alpha * noise(k * 9 - t * 0.006, 41);
      if (a < 0.3 * CAST_LOOK.thread.alpha || !ok(px, py)) return;
      g.fillStyle = `rgba(${tr},${tg},${tb},${a})`;
      g.fillRect(px, py, 1, 1);
    });
  }
  if (m.streak) {
    const [r, gr, b] = CAST_LOOK.spill.streak;
    const n = Math.hypot(m.streak.to.x - m.streak.from.x, m.streak.to.y - m.streak.from.y) || 1;
    // A pixel to each side of the line, across it.
    const sx = Math.round(-(m.streak.to.y - m.streak.from.y) / n);
    const sy = Math.round((m.streak.to.x - m.streak.from.x) / n);
    const a = 1 - 0.7 * fade;
    line(m.streak.from, m.streak.to, v, (px, py) => {
      if (!ok(px, py)) return;
      g.fillStyle = `rgba(${r},${gr},${b},${a})`;
      g.fillRect(px, py, 1, 1);
      g.fillStyle = `rgba(${r},${gr},${b},${a * 0.3})`;
      for (const k of [-1, 1]) if (ok(px + sx * k, py + sy * k)) g.fillRect(px + sx * k, py + sy * k, 1, 1);
    });
  }
  const [er, eg, eb] = CAST_LOOK.ember.dot;
  for (const e of m.embers) {
    const px = Math.floor(e.x * v.per - v.x0);
    const py = Math.floor(e.y * v.per - v.y0);
    if (!ok(px, py)) continue;
    g.fillStyle = `rgba(${er},${eg},${eb},${e.k})`;
    g.fillRect(px, py, 1, 1);
    g.fillStyle = `rgba(${er},${eg},${eb},${e.k * 0.35})`;
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]] as const) g.fillRect(px + dx, py + dy, 1, 1);
  }
}
