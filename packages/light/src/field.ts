// The light field: how much light lies on each tile, from every source, in whole units. Direct light reaches a tile
// the source can see (symmetric shadowcasting, fov.ts), falling off with the square of the distance to nothing at the
// source's radius; a beam keeps only what lies within its spread. Then one bounce: a lit tile that throws light back
// (its `reflect`) lights its neighbours, and that carries on through open tiles a few steps, losing a share each step,
// which is the glow that shows round a corner before the light does. The bounce is the brightest way a tile is
// reached, never a sum of ways, so it never counts twice. Whole numbers throughout; the same inputs give the same
// field on every engine.

import { fieldOfView } from './fov.ts';
import type { LightGrid } from './grid.ts';

/** A beam: light only within `spread` of the direction (dx, dy). `spread` is the squared tangent of the half angle, as num / den. */
export interface Beam {
  dx: number;
  dy: number;
  num: number;
  den: number;
}

export interface LightSource {
  x: number;
  y: number;
  /** Light on the source's own tile, in the game's units. */
  power: number;
  /** Tiles out to where the light falls to nothing. */
  radius: number;
  beam?: Beam;
}

export interface Bounce {
  /** Percent of the light kept at each step it travels. */
  keep: number;
  /** How many tiles it travels from where it was thrown back. */
  steps: number;
}

/** The default bounce: 60% kept a step, four steps. A starting value for a game to tune. */
export const BOUNCE: Bounce = { keep: 60, steps: 4 };

export interface LightField {
  w: number;
  h: number;
  /** Direct light per tile, summed over the sources. */
  direct: Int32Array;
  /** Light per tile from the bounce. */
  bounce: Int32Array;
  /** `direct + bounce`: what the game reads. */
  total: Int32Array;
}

/** Is (x, y), seen from the source, within its beam? A source with no beam lights all round. */
export function inBeam(s: LightSource, x: number, y: number): boolean {
  if (!s.beam) return true;
  const vx = x - s.x;
  const vy = y - s.y;
  if (vx === 0 && vy === 0) return true;
  const dot = vx * s.beam.dx + vy * s.beam.dy;
  if (dot <= 0) return false;
  const cross = vx * s.beam.dy - vy * s.beam.dx;
  // tan² of the angle off the beam's line is cross² / dot²; within the spread when that is at most num / den.
  return cross * cross * s.beam.den <= dot * dot * s.beam.num;
}

/** Light from one source at squared distance d2: power at the source, falling as the square to nothing at the radius. */
export function falloff(s: LightSource, d2: number): number {
  const r2 = s.radius * s.radius;
  if (r2 <= 0 || d2 >= r2) return d2 === 0 ? s.power : 0;
  return Math.floor((s.power * (r2 - d2)) / r2);
}

/** Add one source's direct light into `into`. */
export function addDirect(g: LightGrid, s: LightSource, into: Int32Array): void {
  if (s.power <= 0) return;
  fieldOfView(g, s.x, s.y, s.radius, (x, y, d2) => {
    if (!inBeam(s, x, y)) return;
    const v = falloff(s, d2);
    if (v > 0) into[y * g.w + x] = into[y * g.w + x]! + v;
  });
}

/**
 * The bounce from a field of direct light: each tile throws back `reflect` percent of what falls on it, and that
 * spreads to the four neighbours and on through open tiles for `b.steps` steps, keeping `b.keep` percent a step. A
 * tile's own thrown-back light isn't added to itself. Opaque tiles throw light back but pass none on.
 */
export function bounceOf(g: LightGrid, direct: Int32Array, b: Bounce = BOUNCE): Int32Array {
  const n = g.w * g.h;
  const thrown = new Int32Array(n);
  for (let i = 0; i < n; i++) thrown[i] = Math.floor((direct[i]! * (g.reflect[i] ?? 0)) / 100);
  let cur = new Int32Array(n);
  for (let step = 0; step < b.steps; step++) {
    const next = new Int32Array(n);
    for (let y = 0; y < g.h; y++) {
      for (let x = 0; x < g.w; x++) {
        const i = y * g.w + x;
        if ((g.opaque[i] ?? 0) !== 0) continue;
        let best = cur[i]!;
        // From each neighbour: what it threw back, or (if it is open) what reached it.
        for (let k = 0; k < 4; k++) {
          const nx = k === 0 ? x : k === 1 ? x + 1 : k === 2 ? x : x - 1;
          const ny = k === 0 ? y - 1 : k === 1 ? y : k === 2 ? y + 1 : y;
          if (nx < 0 || ny < 0 || nx >= g.w || ny >= g.h) continue;
          const j = ny * g.w + nx;
          const open = (g.opaque[j] ?? 0) === 0;
          const from = open && cur[j]! > thrown[j]! ? cur[j]! : thrown[j]!;
          const v = Math.floor((from * b.keep) / 100);
          if (v > best) best = v;
        }
        next[i] = best;
      }
    }
    cur = next;
  }
  return cur;
}

/** The whole field: every source's direct light, then the bounce off all of it (or none, if `b` is null). */
export function lightField(g: LightGrid, sources: readonly LightSource[], b: Bounce | null = BOUNCE): LightField {
  const n = g.w * g.h;
  const direct = new Int32Array(n);
  for (const s of sources) addDirect(g, s, direct);
  const bounce = b ? bounceOf(g, direct, b) : new Int32Array(n);
  const total = new Int32Array(n);
  for (let i = 0; i < n; i++) total[i] = direct[i]! + bounce[i]!;
  return { w: g.w, h: g.h, direct, bounce, total };
}

/** The light on (x, y), or 0 outside the field. */
export function lightAt(f: LightField, x: number, y: number): number {
  if (x < 0 || y < 0 || x >= f.w || y >= f.h) return 0;
  return f.total[y * f.w + x]!;
}
