import Phaser from 'phaser';
import type { Barrage } from '../../sim/entities';
import { hex, PAL } from '../palette';
import { viewX, viewY } from '../../viewTransform';

/** Dashes around a zone's ring. */
const DASHES = 12;
/** Dashes around a heavy zone's outer ring. */
const HEAVY_DASHES = 16;
/** Ring turn rate (rad/s), so it reads as live rather than painted on. */
const SPIN = 0.8;

/**
 * Artillery target zones (SPEC §7 fairness: big attacks get long, loud telegraphs). A dashed red
 * ring on the ground where a battery's volley is coming down, with a disc that closes in from the
 * ring as the shells fall, so the timing reads, and blinks faster in the last half-second. The
 * rings are drawn over the hull and just above the night veil (the crew can always see where the
 * shells will land); the zone's faint fill goes under the hull, so it doesn't tint the machine.
 * Zones don't move, so no interpolation.
 *
 * A **heavy** zone (one big round: the Monolith's rocket, SPEC §4.4) has a sign of its own, so it
 * is never taken for a battery's: a solid amber ring with a second, dashed one turning the other
 * way outside it, four chevrons that close on the middle as the rocket falls, and a larger cross.
 */
export class BarrageViews {
  private readonly g: Phaser.GameObjects.Graphics;
  private readonly fill: Phaser.GameObjects.Graphics;

  constructor(scene: Phaser.Scene) {
    this.g = scene.add.graphics().setDepth(5.9);
    this.fill = scene.add.graphics().setDepth(4.4);
  }

  update(zones: readonly Barrage[], time: number): void {
    const g = this.g;
    g.clear();
    this.fill.clear();
    for (const z of zones) {
      const x = viewX(z.x, z.y);
      const y = viewY(z.x);
      const left = z.lands - time;
      const progress = Phaser.Math.Clamp((time - z.from) / Math.max(0.01, z.lands - z.from), 0, 1);
      // Blinks faster as the first round nears; steady while the volley lands.
      const blink = left > 0.5 ? 0.75 + 0.25 * Math.sin(time * 12) : left > 0 ? (Math.floor(time * 16) % 2 === 0 ? 1 : 0.45) : 1;
      if (z.heavy) {
        this.heavy(x, y, z.radius, progress, blink, time);
        continue;
      }
      this.fill.fillStyle(hex(PAL.enemy), 0.12 + 0.15 * progress);
      this.fill.fillCircle(x, y, z.radius);
      g.lineStyle(1, hex(PAL.enemyHi), 0.55 * blink);
      g.strokeCircle(x, y, z.radius * Math.max(0.08, 1 - progress));
      g.lineStyle(2, hex(PAL.enemyHi), 0.9 * blink);
      const turn = time * SPIN;
      for (let i = 0; i < DASHES; i++) {
        const a = turn + (i / DASHES) * Math.PI * 2;
        g.beginPath();
        g.arc(x, y, z.radius, a, a + (Math.PI / DASHES) * 0.9);
        g.strokePath();
      }
      // Crosshair ticks at the center.
      g.lineStyle(1, hex(PAL.amber), 0.8 * blink);
      g.lineBetween(x - 4, y, x + 4, y);
      g.lineBetween(x, y - 4, x, y + 4);
    }
  }

  /**
   * A heavy rocket still under the frame's foot: a blinking arrow just inside the foot at (screen)
   * `x`, where it will come up. Drawn after `update`, which clears it each frame.
   */
  inbound(x: number, foot: number, time: number): void {
    const g = this.g;
    const on = Math.floor(time * 8) % 2 === 0 ? 1 : 0.5;
    const tip = foot - 16;
    g.fillStyle(hex(PAL.amberHot), on);
    g.fillTriangle(x, tip, x - 6, tip + 8, x + 6, tip + 8);
    g.lineStyle(2, hex(PAL.bad), on);
    g.lineBetween(x - 6, tip + 11, x + 6, tip + 11);
  }

  /** A heavy rocket's mark (screen x, y). */
  private heavy(x: number, y: number, radius: number, progress: number, blink: number, time: number): void {
    const g = this.g;
    this.fill.fillStyle(hex(PAL.bad), 0.16 + 0.2 * progress);
    this.fill.fillCircle(x, y, radius);
    g.lineStyle(2, hex(PAL.amberHot), 0.95 * blink);
    g.strokeCircle(x, y, radius);
    g.lineStyle(1, hex(PAL.enemyHi), 0.8 * blink);
    const turn = -time * SPIN;
    for (let i = 0; i < HEAVY_DASHES; i++) {
      const a = turn + (i / HEAVY_DASHES) * Math.PI * 2;
      g.beginPath();
      g.arc(x, y, radius + 4, a, a + (Math.PI / HEAVY_DASHES) * 0.9);
      g.strokePath();
    }
    // Chevrons on the four sides, pointing in, closing on the middle as it falls.
    const at = 6 + (radius - 12) * (1 - progress);
    g.lineStyle(2, hex(PAL.amberHot), blink);
    for (let i = 0; i < 4; i++) {
      const a = (i * Math.PI) / 2 + Math.PI / 4;
      const [cx, cy] = [Math.cos(a), Math.sin(a)];
      const [tx, ty] = [x + cx * at, y + cy * at];
      // The two arms open away from the middle, a quarter turn apart.
      for (const s of [-1, 1]) {
        const b = a + s * 0.6;
        g.lineBetween(tx, ty, tx + Math.cos(b) * 6, ty + Math.sin(b) * 6);
      }
    }
    g.lineStyle(1, hex(PAL.white), 0.9 * blink);
    g.lineBetween(x - 7, y, x + 7, y);
    g.lineBetween(x, y - 7, x, y + 7);
  }

  destroy(): void {
    this.g.destroy();
    this.fill.destroy();
  }
}
