import type Phaser from 'phaser';
import { hullWidth } from '../../sim/behemoth';
import { wrapAngle } from '../../sim/math';
import { scramblerLocks } from '../../sim/scrambler';
import type { World } from '../../sim/world';
import { pose, type Interp } from '../interp';
import { hex, PAL } from '../palette';
import { viewAngle, viewX, viewY } from '../../viewTransform';
import { TRACE, TRACE_DEPTH, traceEnd } from './radarView';

/**
 * The scrambler as drawn (SPEC §7.15; its truck and mast are lit pictures, render/lit/vehicles.ts):
 * its mast's crossed bars turn steadily, faster while it takes or holds a lock, still while it is
 * stunned; and while it takes or holds a lock, a dotted line in its magenta (`PAL.scrambler`) runs
 * from the mast toward the hull, ending where the radar's trace ends, short of the hull's edge
 * (`traceEnd`: nothing drawn on the hull). Taking the lock, the line fills in toward the hull over
 * the warning, its front lit; held, it is whole, with pulses running along it toward the hull, so
 * the eye follows it back to the truck. Denser than the radar's trace, its pulses shorter and
 * quicker, and it fills in, which the radar's never does; each dot has the trace's dark one under it,
 * so it reads on snow and sand. Drawn at the trace's depth, over the night's and a storm's veil, and
 * for a scrambler the player cannot see.
 */

/** The bars: radians a second they turn with no lock, and while taking or holding one. */
export const MAST = { idle: 1.2, busy: 7 };

/**
 * The line's numbers (game px): a dot every `spacing` from the trace's start off the mast to its end
 * (`TRACE.start`, `traceEnd`); dots `alpha.base` faint, the front of a lock being taken and a passing
 * pulse lit to `alpha.peak`; pulses `wave` apart, `width` either side of their middle, running toward
 * the hull at `speed` a second. `shadow`: the dark dot's strength against the magenta one's.
 */
export const LOCK_LINE = { spacing: 2, alpha: { base: 0.55, peak: 1 }, wave: 18, width: 3, speed: 120, shadow: 0.9 };

const COLOR = hex(PAL.scrambler);

/** The bars' angle after `dt` (sim radians; 0 while stunned): turning, faster while `busy` taking or holding a lock. */
export function mastTurn(angle: number, busy: boolean, dt: number): number {
  return wrapAngle(angle + (busy ? MAST.busy : MAST.idle) * dt);
}

/**
 * The line's dots from the mast at (x0, y0) to its end (x1, y1) at `time` (s): whole pixels, each
 * with its alpha. Taking the lock (`held` false), only the dots out to `progress` (0 to 1) of the way,
 * the farthest lit; held, every dot, pulses running out toward the hull.
 */
export function lockDots(x0: number, y0: number, x1: number, y1: number, progress: number, held: boolean, time: number): { x: number; y: number; a: number }[] {
  const len = Math.hypot(x1 - x0, y1 - y0);
  const ux = (x1 - x0) / len;
  const uy = (y1 - y0) / len;
  const { spacing, wave, width, speed, alpha } = LOCK_LINE;
  const reach = held ? len : TRACE.start + (len - TRACE.start) * progress;
  const dots: { x: number; y: number; a: number }[] = [];
  for (let s = TRACE.start; s <= reach + 1e-9; s += spacing) {
    let lit: number;
    if (held) {
      const phase = (((s - time * speed) % wave) + wave) % wave;
      lit = Math.max(0, 1 - Math.min(phase, wave - phase) / width);
    } else lit = s + spacing > reach ? 1 : 0;
    dots.push({ x: Math.round(x0 + ux * s), y: Math.round(y0 + uy * s), a: alpha.base + (alpha.peak - alpha.base) * lit });
  }
  return dots;
}

/** Every scrambler's line taking or holding a lock, from its mast as drawn to the hull as drawn. */
export class ScramblerLines {
  private readonly g: Phaser.GameObjects.Graphics;

  constructor(scene: Phaser.Scene) {
    this.g = scene.add.graphics().setDepth(TRACE_DEPTH);
  }

  update(w: World, ip: Interp, time: number): void {
    const g = this.g;
    g.clear();
    const locks = scramblerLocks(w);
    if (locks.length === 0) return;
    const b = w.behemoth;
    const at = pose(ip, b);
    const hull = { x: viewX(at.x, at.y), y: viewY(at.x), angle: viewAngle(at.heading), halfLength: b.chassis.length / 2, halfWidth: hullWidth(b) / 2 };
    const dark = hex(PAL.outline);
    for (const l of locks) {
      const p = pose(ip, w.enemies.find((u) => u.id === l.id)!);
      const x = viewX(p.x, p.y);
      const y = viewY(p.x);
      const end = traceEnd(x, y, hull);
      if (!end) continue;
      const dots = lockDots(x, y, end.x, end.y, l.progress, l.held, time);
      for (const d of dots) g.fillStyle(dark, d.a * LOCK_LINE.shadow).fillRect(d.x + 1, d.y + 1, 1, 1);
      for (const d of dots) g.fillStyle(COLOR, d.a).fillRect(d.x, d.y, 1, 1);
    }
  }
}
