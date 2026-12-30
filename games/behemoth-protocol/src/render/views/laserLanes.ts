import type Phaser from 'phaser';
import type { LaserLane } from '../../sim/entities';
import { viewX, viewY } from '../../viewTransform';
import { LASER_HOT, LASER_LIGHT, SIGHT_HOT, SIGHT_LIGHT } from '../oldPictures/placeholder';
import { hex, PAL } from '../palette';

/**
 * A heavy laser tower's lanes as drawn (SPEC §7.11; the tower is `laser_*`, its sizes `LASER_TOWER` in render/oldPictures/placeholder.ts).
 *
 * The tower is drawn from straight above, its head on its base, and both leave the emitter there.
 *
 * The targeting laser: a thin magenta line from the emitter to the strike point, where the beam will
 * touch down (half the rake short of where the hull will be as it passes), marked with a small
 * diamond; past it, the stretch the rake will run, through that place, is brighter, with pulses running out along it, away from the tower, so its way reads
 * before anything is hurt. In its last half second it brightens and flickers.
 *
 * The beam: a heavy glowing bar with a white-hot core from the emitter to where it touches the
 * ground, and a flare there. The cut it made glows on for a moment after, fading; the furrow stays
 * scorched on the ground, and what it set alight burns as fire does (`fireView.ts`).
 *
 * A train's laser car's lanes (SPEC §T6, `LaserLane.car`) are drawn the same at the car's scale
 * (`LASER_CAR_LOOK`): thinner pulses, a smaller strike mark, a narrower beam and flare, a thinner cut.
 * Its emitter end moves with the car (the sim keeps it there), so its lines start at the car.
 *
 * Magenta, which nothing else on the field uses: not the heavy weapons team's red designator, the
 * launchers' amber lock, the radar's green trace, the jammer's cyan, or plasma's violet. Every line
 * has a dark one under it to the lower right, so it reads on snow and sand as on grass and rock.
 */

/**
 * The look's numbers (game px; a px is a unit): the targeting line's alpha before (`base`) and in
 * (`last`, s) its last moments, and how fast it flickers then (Hz); the rake's pulses `wave` apart,
 * `width` long, running at `speed` a second, their heads `pulse` wide; the strike mark's size; the beam's
 * glow widths (outer to core) and the flare's radius; a scorch mark every `char` of the furrow, and
 * seconds its cut glows on (`glow`), `cut` wide.
 */
export const LASER_LOOK = {
  base: 0.45,
  last: 0.5,
  flicker: 22,
  wave: 46,
  width: 9,
  speed: 150,
  pulse: 3,
  mark: 3,
  beam: [7, 4, 1],
  flare: 4,
  char: 4,
  glow: 2.5,
  cut: 3,
};

/** A laser car's lanes (`LaserLane.car`): the tower's look at the car's scale. */
const LASER_CAR_LOOK: typeof LASER_LOOK = { ...LASER_LOOK, wave: 30, width: 6, pulse: 2, mark: 2, beam: [4, 2, 1], flare: 2.5, cut: 2 };

const lookOf = (l: LaserLane): typeof LASER_LOOK => (l.car ? LASER_CAR_LOOK : LASER_LOOK);

/** Over the night's and a storm's veil (5.8, its rain 5.9), so the laser reads in the dark; under rounds in flight (6). */
const DEPTH = 5.96;

export class LaserLanes {
  private readonly g: Phaser.GameObjects.Graphics;

  constructor(scene: Phaser.Scene) {
    this.g = scene.add.graphics().setDepth(DEPTH);
  }

  /** How far along each lane's rake its furrow has been scorched. */
  private readonly scorched = new WeakMap<LaserLane, number>();
  /** Each rake's cut, strike point to where the beam is (or stopped), and when it stopped (null: raking still). */
  private readonly cuts = new Map<LaserLane, { x0: number; y0: number; x1: number; y1: number; ended: number | null }>();

  /** @param scorch leaves a burn mark on the ground at a sim point (the furrow, every `LASER_LOOK.char` along the rake) */
  update(lanes: readonly LaserLane[], time: number, scorch: (x: number, y: number) => void): void {
    const g = this.g;
    g.clear();
    // The cuts glow on a moment after the beam has gone, fading (under the beam while it rakes).
    for (const [l, c] of this.cuts) {
      if (c.ended === null && (l.done || !lanes.includes(l))) c.ended = time;
      const fade = c.ended === null ? 1 : 1 - (time - c.ended) / LASER_LOOK.glow;
      if (fade <= 0) {
        this.cuts.delete(l);
        continue;
      }
      const [x0, y0, x1, y1] = [viewX(c.x0, c.y0), viewY(c.x0), viewX(c.x1, c.y1), viewY(c.x1)];
      g.lineStyle(lookOf(l).cut, hex(PAL.ember), 0.6 * fade).lineBetween(x0, y0, x1, y1);
      g.lineStyle(1, hex(LASER_HOT), 0.8 * fade * fade).lineBetween(x0, y0, x1, y1);
    }
    for (const l of lanes) {
      if (l.done) continue;
      if (l.phase === 'aim') {
        this.aim(l, time);
        continue;
      }
      const len = Math.hypot(l.x1 - l.sx, l.y1 - l.sy) || 1;
      const tx = l.sx + ((l.x1 - l.sx) * l.d) / len;
      const ty = l.sy + ((l.y1 - l.sy) * l.d) / len;
      this.cuts.set(l, { x0: l.sx, y0: l.sy, x1: tx, y1: ty, ended: null });
      this.beam(l, tx, ty, time);
      let d = this.scorched.get(l) ?? 0;
      for (; d <= l.d; d += LASER_LOOK.char) scorch(l.sx + ((l.x1 - l.sx) * d) / len, l.sy + ((l.y1 - l.sy) * d) / len);
      this.scorched.set(l, d);
    }
  }

  private aim(l: LaserLane, time: number): void {
    const g = this.g;
    const L = lookOf(l);
    const light = hex(SIGHT_LIGHT);
    const dark = hex(PAL.outline);
    const late = l.t <= L.last;
    // Its last half second: bright, and flickering hard.
    if (late && Math.sin(time * L.flicker * Math.PI * 2 + l.id) < -0.3) return;
    const a = late ? 1 : L.base + (1 - L.base) * (1 - l.t / l.span) * 0.4;
    const [x0, y0, sx, sy, x1, y1] = [viewX(l.x0, l.y0), viewY(l.x0), viewX(l.sx, l.sy), viewY(l.sx), viewX(l.x1, l.y1), viewY(l.x1)];
    for (const [c, k, o] of [[dark, 0.8, 1], [light, 1, 0]] as const) {
      g.lineStyle(1, c, a * k).lineBetween(x0 + o, y0 + o, sx + o, sy + o);
    }
    // The rake's way: brighter, pulses running outward along it, each a bright head with a fading tail.
    const len = Math.hypot(x1 - sx, y1 - sy);
    const ux = (x1 - sx) / (len || 1);
    const uy = (y1 - sy) / (len || 1);
    const bright = Math.min(1, a + 0.3);
    g.lineStyle(1, dark, 0.8 * bright).lineBetween(sx + 1, sy + 1, x1 + 1, y1 + 1);
    g.lineStyle(1, light, bright).lineBetween(sx, sy, x1, y1);
    for (let head = ((time * L.speed) % L.wave) - L.wave; head <= len + L.width; head += L.wave) {
      for (let k = 0; k < 3; k++) {
        const [p0, p1] = [Math.max(0, head - (L.width * (k + 1)) / 3), Math.min(len, head - (L.width * k) / 3)];
        if (p1 <= p0) continue;
        g.lineStyle(Math.max(1, L.pulse - k), hex(SIGHT_HOT), bright * (1 - k * 0.3)).lineBetween(sx + ux * p0, sy + uy * p0, sx + ux * p1, sy + uy * p1);
      }
    }
    // The strike point: a diamond of pixels.
    const m = L.mark;
    const cx = Math.round(sx);
    const cy = Math.round(sy);
    for (let dx = -m; dx <= m; dx++) {
      for (const dy of new Set([m - Math.abs(dx), Math.abs(dx) - m])) {
        g.fillStyle(dark, a).fillRect(cx + dx + 1, cy + dy + 1, 1, 1);
        g.fillStyle(hex(SIGHT_HOT), Math.min(1, a + 0.3)).fillRect(cx + dx, cy + dy, 1, 1);
      }
    }
  }

  /** The beam from the emitter to where it touches the ground (tx, ty), and its flare there. */
  private beam(l: LaserLane, tx: number, ty: number, time: number): void {
    const g = this.g;
    const L = lookOf(l);
    const [x0, y0, x, y] = [viewX(l.x0, l.y0), viewY(l.x0), viewX(tx, ty), viewY(tx)];
    const shimmer = 0.85 + 0.15 * Math.sin(time * 60 + l.id);
    const [outer, mid, core] = L.beam;
    g.lineStyle(outer!, hex(LASER_LIGHT), 0.3 * shimmer).lineBetween(x0, y0, x, y);
    g.lineStyle(mid!, hex(LASER_LIGHT), 0.75 * shimmer).lineBetween(x0, y0, x, y);
    g.lineStyle(core!, 0xffffff, 1).lineBetween(x0, y0, x, y);
    g.fillStyle(hex(LASER_LIGHT), 0.5).fillCircle(x, y, L.flare + 2 * shimmer);
    g.fillStyle(0xffffff, 0.95).fillCircle(x, y, L.flare * 0.5 + shimmer);
  }
}
