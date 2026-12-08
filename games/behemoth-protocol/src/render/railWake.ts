import { rampTable, type RampStop } from './flameField';

/**
 * The wake a railgun or coilgun slug tears through the air (SPEC §6, the railgun's "Its look"):
 * no Phaser, so it's tested. The slug is too fast to see; along its path a pale cloud of puffs
 * swells, drifts, and thins out, staying where it was made. Puffs are splatted into a density field
 * (one cell per game pixel) and painted through a few flat bands, so it reads as a cloud on whole
 * pixels, never as a glowing line. The only straight bright line is the `snap`: a one-pixel crack
 * along the path for the first `snapFrames` frames drawn, no longer.
 *
 * Everything here is in view coordinates (game pixels, screen-up), fixed to the ground.
 */

export interface WakeLook {
  /** Seconds the longest-lived puff lasts (each lives 65–100% of it). */
  life: number;
  /** Game px between puffs along the path. */
  spacing: number;
  /** A puff's radius at birth and once swollen (each is 60–150% of it), and the seconds to most of its swell. */
  r0: number;
  r1: number;
  swell: number;
  /** A fresh puff's density at its middle (the bands start at `WAKE_RAMP[0].heat`). */
  density: number;
  /** How far off the line a puff is born, how fast it spreads away from the line (px/s, slowing), and how fast the cloud drifts (px/s). */
  jitter: number;
  spread: number;
  drift: number;
  /** Extra, bigger puffs at the muzzle: the blast where the slug left the rails. */
  muzzle: number;
  /** Frames the snap (a one-pixel crack along the path) is drawn for: two at most. */
  snapFrames: number;
}

/** The railgun's (L) and the coilgun's (M: thinner, smaller, gone sooner). */
export const WAKE_LOOKS: Record<'rail' | 'coil', WakeLook> = {
  rail: { life: 1.2, spacing: 3, r0: 3, r1: 9, swell: 0.14, density: 85, jitter: 2.4, spread: 14, drift: 6, muzzle: 5, snapFrames: 2 },
  coil: { life: 0.6, spacing: 4, r0: 2, r1: 5, swell: 0.12, density: 70, jitter: 1.5, spread: 8, drift: 5, muzzle: 2, snapFrames: 1 },
};

/** Spreading away from the line slows to nothing over about this many seconds. */
const SPREAD_TIME = 0.35;
/** The far end of a long wake is a little thinner than the end at the muzzle. */
const TAPER = 0.35;

/** The cloud's bands, thinnest first: cold grey-blue at the edges to near-white where it's thick. Never opaque, never glowing. */
export const WAKE_RAMP: readonly RampStop[] = [
  { heat: 16, color: 0x7c8c9c, alpha: 0.3 },
  { heat: 46, color: 0xa2b0bf, alpha: 0.42 },
  { heat: 88, color: 0xccd6df, alpha: 0.55 },
];
/** The snap's color, and the field value that marks it (above anything a cloud can sum to). */
export const SNAP: RampStop = { heat: 0xffff, color: 0xf2f8ff, alpha: 0.95 };

export interface Puff {
  x: number;
  y: number;
  r0: number;
  r1: number;
  /** Outward from the line (px/s at birth), and its own drift (px/s). */
  ox: number;
  oy: number;
  dx: number;
  dy: number;
  life: number;
  density: number;
}

export interface Wake {
  look: WakeLook;
  /** The slug's path (view coordinates), for the snap. */
  x0: number;
  y0: number;
  x1: number;
  y1: number;
  puffs: Puff[];
  /** Seconds since the shot, and frames drawn so far. */
  age: number;
  frames: number;
}

/** A fresh wake along a slug's path from the muzzle (x0, y0) to where it stopped (x1, y1), view coordinates. */
export function makeWake(x0: number, y0: number, x1: number, y1: number, look: WakeLook, rand: () => number = Math.random): Wake {
  const len = Math.hypot(x1 - x0, y1 - y0);
  const ux = len > 0 ? (x1 - x0) / len : 1;
  const uy = len > 0 ? (y1 - y0) / len : 0;
  // The whole cloud drifts one way; each puff a little off it.
  const da = rand() * Math.PI * 2;
  const [cdx, cdy] = [Math.cos(da) * look.drift, Math.sin(da) * look.drift];
  const puffs: Puff[] = [];
  const puff = (along: number, size: number, density: number): void => {
    const side = (rand() * 2 - 1) * look.jitter * size;
    const out = (side >= 0 ? 1 : -1) * look.spread * (0.4 + 0.6 * rand());
    const k = 0.6 + 0.9 * rand();
    puffs.push({
      x: x0 + ux * along - uy * side,
      y: y0 + uy * along + ux * side,
      r0: look.r0 * size * k,
      r1: look.r1 * size * k,
      ox: -uy * out,
      oy: ux * out,
      dx: cdx * (0.7 + 0.6 * rand()),
      dy: cdy * (0.7 + 0.6 * rand()),
      life: look.life * (0.65 + 0.35 * rand()),
      density: density * (0.75 + 0.5 * rand()),
    });
  };
  for (let d = rand() * look.spacing; d <= len; d += look.spacing) puff(d, 1, look.density * (1 - (TAPER * d) / Math.max(len, 1)));
  for (let i = 0; i < look.muzzle; i++) puff(rand() * 6, 1.7, look.density * 1.1);
  return { look, x0, y0, x1, y1, puffs, age: 0, frames: 0 };
}

/** Where a puff is `age` seconds in, how big, and how thick; null once it's gone. */
export function puffAt(p: Puff, age: number, look: WakeLook): { x: number; y: number; r: number; density: number } | null {
  const u = age / p.life;
  if (u >= 1) return null;
  const out = SPREAD_TIME * (1 - Math.exp(-age / SPREAD_TIME));
  return {
    x: p.x + p.ox * out + p.dx * age,
    y: p.y + p.oy * out + p.dy * age,
    r: p.r0 + (p.r1 - p.r0) * (1 - Math.exp(-age / look.swell)),
    density: p.density * Math.pow(1 - u, 0.7),
  };
}

/** Whether every puff of the wake is gone. */
export function wakeDone(w: Wake): boolean {
  return w.age >= w.look.life;
}

/**
 * Adds the wake as it is now to `field` (`fw`×`fh`, one cell per game pixel, whose (0, 0) is the
 * view point (`ox`, `oy`)): each puff a soft disc. While the wake is in its first `snapFrames`
 * frames, the snap is marked over it.
 */
export function splatWake(w: Wake, field: Uint16Array, fw: number, fh: number, ox: number, oy: number): void {
  for (const p of w.puffs) {
    const at = puffAt(p, w.age, w.look);
    if (!at) continue;
    const cx = at.x - ox;
    const cy = at.y - oy;
    const r2 = at.r * at.r;
    const xa = Math.max(0, Math.floor(cx - at.r));
    const xb = Math.min(fw - 1, Math.ceil(cx + at.r));
    const ya = Math.max(0, Math.floor(cy - at.r));
    const yb = Math.min(fh - 1, Math.ceil(cy + at.r));
    for (let y = ya; y <= yb; y++) {
      const ddy = y + 0.5 - cy;
      for (let x = xa; x <= xb; x++) {
        const ddx = x + 0.5 - cx;
        const d2 = ddx * ddx + ddy * ddy;
        if (d2 >= r2) continue;
        const i = y * fw + x;
        field[i] = Math.min(SNAP.heat - 1, field[i]! + Math.round(at.density * (1 - d2 / r2)));
      }
    }
  }
  if (w.frames >= w.look.snapFrames) return;
  // The crack: one whole pixel per step along the longer axis.
  const [ax, ay, bx, by] = [w.x0 - ox, w.y0 - oy, w.x1 - ox, w.y1 - oy];
  const n = Math.max(1, Math.ceil(Math.max(Math.abs(bx - ax), Math.abs(by - ay))));
  for (let k = 0; k <= n; k++) {
    const x = Math.floor(ax + ((bx - ax) * k) / n);
    const y = Math.floor(ay + ((by - ay) * k) / n);
    if (x >= 0 && x < fw && y >= 0 && y < fh) field[y * fw + x] = SNAP.heat;
  }
}

/** The bands as packed pixels (as `rampTable`), with the snap's color in a cell of its own. */
export function wakeTable(): { cloud: Uint32Array; snap: number } {
  return { cloud: rampTable(WAKE_RAMP), snap: rampTable([{ ...SNAP, heat: 0 }])[0]! };
}

/** Paints `field` into `out` (packed pixels, the same size) through `table`. */
export function paintWake(field: Uint16Array, out: Uint32Array, table: { cloud: Uint32Array; snap: number }): void {
  for (let i = 0; i < field.length; i++) {
    const v = field[i]!;
    out[i] = v === SNAP.heat ? table.snap : table.cloud[Math.min(255, v)]!;
  }
}
