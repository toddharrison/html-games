import type Phaser from 'phaser';
import { hullWidth } from '../../sim/behemoth';
import { commandedBy, commanders } from '../../sim/command';
import type { Enemy } from '../../sim/entities';
import { wrapAngle } from '../../sim/math';
import { jammerAt } from '../../sim/projectiles';
import { radarTracks, served } from '../../sim/radar';
import type { World } from '../../sim/world';
import { pose, type Interp } from '../interp';
import { hex, PAL } from '../palette';
import { revealed } from '../reveal';
import { viewAngle, viewX, viewY } from '../../viewTransform';
import { CHEVRON, COMMAND_LOOK } from './commandView';

/**
 * The mobile radar as drawn (SPEC §7.8; its truck and dish are in render/lit/vehicles.ts):
 * its dish sweeps round until it holds a track, then turns to the hull and follows it; while it holds
 * one, a faint dotted trace runs from the dish to the hull's edge, pulses running along it toward the
 * hull, so the player can see that it has them and follow the trace back to the truck.
 *
 * The trace is phosphor green, a radar screen's colour, which nothing else on the field uses: not
 * the point defense's white line, the launchers' amber lock, the heavy weapons team's red beam, the
 * jammer's cyan crackle, or plasma's violet. Each dot has a dark one under it to the lower right,
 * so it reads on snow and sand as on grass and rock.
 *
 * The marks over the units others are helping, in the manner of the command jeep's chevron
 * (render/views/commandView.ts) and plainly not it, each a few pixels of its own colour with a dark one
 * under each to the lower right: over each unit a radar is giving its track to (`served`, sim/radar.ts),
 * an arc over a dot in the trace's green, a signal (the user, Dec 28, 2026: "show which units are
 * affected by radar, similar to the command jeep"); over each unit a jammer covers (`jammerAt`,
 * sim/projectiles.ts: a missile locked on it would be turned away there; the convoy hauler's jammer
 * and the radar's own, which is the same), a cross in the jammer's cyan, a lock refused, the jammer
 * itself included (the user, Dec 28: "mark the jammer's units too"). Both on one row, side by side,
 * where the chevron stands, or on the row over the chevron on a unit a jeep commands too: none over
 * another. A unit hidden in cover shows none (the mark must not give it away), and each is as strong
 * as its unit is drawn (render/reveal.ts), so by night they come and go with it. Drawn with the
 * traces, over the night's veil and the light, so they show at every quality.
 */

/** The dish: radians a second it sweeps round with no track, and the most it turns a second to find the hull and follow it. */
export const DISH = { sweep: 1.6, turn: 4 };

/**
 * The trace's numbers (game px; at 480×270 a px is a unit): it starts `start` off the dish and stops
 * `gap` short of the hull's edge, a dot every `spacing`; dots are `alpha.base` faint, lit to
 * `alpha.peak` as a pulse passes; pulses are `wave` apart, `width` either side of their middle, and
 * run toward the hull at `speed` a second. `shadow`: the dark dot's strength against the light one's.
 */
export const TRACE = { start: 5, gap: 3, spacing: 3, alpha: { base: 0.5, peak: 1 }, wave: 40, width: 7, speed: 70, shadow: 0.9 };

/** Over the night's and a storm's veil (5.8, its rain 5.9), so the trace reads in the dark too; under rounds in flight (6) and the lock marks (6.3). */
export const TRACE_DEPTH = 5.95;

const TRACE_COLOR = 0x9cf7a8;

type Pixels = readonly (readonly [number, number])[];

/** The mark over a unit a radar serves, from its top middle: an arc over a dot, five wide and three high, as the jeep's chevron. */
export const SIGNAL: Pixels = [
  [-1, 0],
  [0, 0],
  [1, 0],
  [-2, 1],
  [2, 1],
  [0, 2],
];

/** The mark over a unit a jammer covers, from its top middle: a cross, three wide and three high. */
export const JAMMED: Pixels = [
  [-1, 0],
  [1, 0],
  [0, 1],
  [-1, 2],
  [1, 2],
];

const JAM_COLOR = hex(PAL.glow);
/** How high the marks stand (all three rows high), and the room between two marks side by side or on two rows: a pixel for the dark ones and a clear one. */
const MARK_HIGH = 3;
const MARK_GAP = 2;
const CHEVRON_HIGH = Math.max(...CHEVRON.map(([, y]) => y)) + 1;

/** The units that show the radar's mark: alive, not hidden, and given a track by a radar this step (`served`). */
export function servedMarks(w: World): Enemy[] {
  return w.enemies.filter((e) => e.alive && revealed(e) > 0 && served(w, e) !== null);
}

/** The units that show the jammer's mark: alive, not hidden, and where a jammer would turn a missile locked on them (`jammerAt`). */
export function jammedMarks(w: World): Enemy[] {
  return w.enemies.filter((e) => e.alive && revealed(e) > 0 && jammerAt(w, e.x, e.y) !== null);
}

/**
 * The marks over one unit, in order (the radar's, then the jammer's), each with where its top middle
 * stands from the unit's drawn middle (screen px): side by side on one row, the row the chevron
 * stands on (`COMMAND_LOOK.lift` over the unit's top edge), or the row over it when `commanded`.
 */
export function markRow(radius: number, isServed: boolean, isJammed: boolean, commanded: boolean): { pixels: Pixels; color: number; dx: number; dy: number }[] {
  const marks = [...(isServed ? [{ pixels: SIGNAL, color: TRACE_COLOR }] : []), ...(isJammed ? [{ pixels: JAMMED, color: JAM_COLOR }] : [])];
  const span = (m: Pixels) => [Math.min(...m.map(([x]) => x)), Math.max(...m.map(([x]) => x))] as const;
  const width = marks.reduce((t, m) => t + span(m.pixels)[1] - span(m.pixels)[0] + 1, 0) + MARK_GAP * (marks.length - 1);
  const dy = -radius - COMMAND_LOOK.lift - MARK_HIGH - (commanded ? CHEVRON_HIGH + MARK_GAP : 0);
  let left = -Math.floor(width / 2);
  return marks.map((m) => {
    const [lo, hi] = span(m.pixels);
    const dx = left - lo;
    left += hi - lo + 1 + MARK_GAP;
    return { ...m, dx, dy };
  });
}

/** The dish's angle after `dt` (sim radians): turned toward `toHull` while it tracks (null: no track), sweeping round otherwise. */
export function dishTurn(angle: number, toHull: number | null, dt: number): number {
  if (toHull === null) return wrapAngle(angle + DISH.sweep * dt);
  const d = wrapAngle(toHull - angle);
  const step = DISH.turn * dt;
  return Math.abs(d) <= step ? toHull : wrapAngle(angle + Math.sign(d) * step);
}

/** The hull as drawn: its middle and screen angle, half its length and width (screen px). */
export interface HullShape {
  x: number;
  y: number;
  angle: number;
  halfLength: number;
  halfWidth: number;
}

/**
 * Where a trace from a dish at (x, y) stops: `TRACE.gap` short of the hull's edge, on the line to its
 * middle (screen px). Null when the dish is too near the hull to draw one.
 */
export function traceEnd(x: number, y: number, hull: HullShape): { x: number; y: number } | null {
  const dx = x - hull.x;
  const dy = y - hull.y;
  const d = Math.hypot(dx, dy);
  const c = Math.cos(hull.angle);
  const s = Math.sin(hull.angle);
  // The way to the dish in the hull's own frame, and how far along it the hull's edge is.
  const along = Math.abs((dx * c + dy * s) / d);
  const across = Math.abs((-dx * s + dy * c) / d);
  const edge = Math.min(along > 0 ? hull.halfLength / along : Infinity, across > 0 ? hull.halfWidth / across : Infinity) + TRACE.gap;
  if (!(d > edge + TRACE.start)) return null;
  return { x: hull.x + (dx / d) * edge, y: hull.y + (dy / d) * edge };
}

/** The trace's dots from a dish at (x0, y0) to its end (x1, y1) at `time` (s): whole pixels, each with its alpha. */
export function traceDots(x0: number, y0: number, x1: number, y1: number, time: number): { x: number; y: number; a: number }[] {
  const len = Math.hypot(x1 - x0, y1 - y0);
  const ux = (x1 - x0) / len;
  const uy = (y1 - y0) / len;
  const { base, peak } = TRACE.alpha;
  const dots: { x: number; y: number; a: number }[] = [];
  for (let s = TRACE.start; s <= len; s += TRACE.spacing) {
    // How far this dot is from the nearest pulse, running out from the dish.
    const phase = (((s - time * TRACE.speed) % TRACE.wave) + TRACE.wave) % TRACE.wave;
    const off = Math.min(phase, TRACE.wave - phase);
    const lit = Math.max(0, 1 - off / TRACE.width);
    dots.push({ x: Math.round(x0 + ux * s), y: Math.round(y0 + uy * s), a: base + (peak - base) * lit });
  }
  return dots;
}

/** Every track's trace, from the dish as drawn to the hull as drawn, and the marks over the units the radars and the jammers help. */
export class RadarTraces {
  private readonly g: Phaser.GameObjects.Graphics;

  constructor(scene: Phaser.Scene) {
    this.g = scene.add.graphics().setDepth(TRACE_DEPTH);
  }

  update(w: World, ip: Interp, time: number): void {
    const g = this.g;
    g.clear();
    const dark = hex(PAL.outline);
    const tracks = radarTracks(w);
    const b = w.behemoth;
    const at = pose(ip, b);
    const hull = { x: viewX(at.x, at.y), y: viewY(at.x), angle: viewAngle(at.heading), halfLength: b.chassis.length / 2, halfWidth: hullWidth(b) / 2 };
    for (const t of tracks) {
      const e = w.enemies.find((u) => u.id === t.id)!;
      const p = pose(ip, e);
      const x = viewX(p.x, p.y);
      const y = viewY(p.x);
      const end = traceEnd(x, y, hull);
      if (!end) continue;
      const dots = traceDots(x, y, end.x, end.y, time);
      for (const d of dots) g.fillStyle(dark, d.a * TRACE.shadow).fillRect(d.x + 1, d.y + 1, 1, 1);
      for (const d of dots) g.fillStyle(TRACE_COLOR, d.a).fillRect(d.x, d.y, 1, 1);
    }
    // The marks over the units the radars and the jammers help, every dark pixel laid before any coloured one.
    const jeeps = commanders(w);
    const tracked = new Set(servedMarks(w));
    const covered = new Set(jammedMarks(w));
    const pixels: { x: number; y: number; color: number; a: number }[] = [];
    for (const e of w.enemies) {
      if (!tracked.has(e) && !covered.has(e)) continue;
      const p = pose(ip, e);
      const x = Math.round(viewX(p.x, p.y));
      const y = viewY(p.x);
      for (const m of markRow(e.def.radius, tracked.has(e), covered.has(e), !!commandedBy(jeeps, e))) {
        for (const [dx, dy] of m.pixels) pixels.push({ x: x + m.dx + dx, y: Math.round(y + m.dy) + dy, color: m.color, a: revealed(e) });
      }
    }
    for (const d of pixels) g.fillStyle(dark, d.a * TRACE.shadow).fillRect(d.x + 1, d.y + 1, 1, 1);
    for (const d of pixels) g.fillStyle(d.color, d.a).fillRect(d.x, d.y, 1, 1);
  }
}
