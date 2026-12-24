import type Phaser from 'phaser';
import { hullWidth } from '../../sim/behemoth';
import { wrapAngle } from '../../sim/math';
import { radarTracks } from '../../sim/radar';
import type { World } from '../../sim/world';
import { pose, type Interp } from '../interp';
import { hex, PAL } from '../palette';
import { viewAngle, viewX, viewY } from '../../viewTransform';

/**
 * The mobile radar as drawn (SPEC §7.8; its truck and dish are `makeMobileRadar` in render/oldPictures/placeholder.ts):
 * its dish sweeps round until it holds a track, then turns to the hull and follows it; while it holds
 * one, a faint dotted trace runs from the dish to the hull's edge, pulses running along it toward the
 * hull, so the player can see that it has them and follow the trace back to the truck.
 *
 * The trace is phosphor green, a radar screen's colour, which nothing else on the field uses: not
 * the point defense's white line, the launchers' amber lock, the heavy weapons team's red beam, the
 * jammer's cyan crackle, or plasma's violet. Each dot has a dark one under it to the lower right,
 * so it reads on snow and sand as on grass and rock.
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

/** Every track's trace, from the dish as drawn to the hull as drawn. */
export class RadarTraces {
  private readonly g: Phaser.GameObjects.Graphics;

  constructor(scene: Phaser.Scene) {
    this.g = scene.add.graphics().setDepth(TRACE_DEPTH);
  }

  update(w: World, ip: Interp, time: number): void {
    const g = this.g;
    g.clear();
    const tracks = radarTracks(w);
    if (tracks.length === 0) return;
    const b = w.behemoth;
    const at = pose(ip, b);
    const hull = { x: viewX(at.x, at.y), y: viewY(at.x), angle: viewAngle(at.heading), halfLength: b.chassis.length / 2, halfWidth: hullWidth(b) / 2 };
    const dark = hex(PAL.outline);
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
  }
}
