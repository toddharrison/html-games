// The air the light shows (SPEC 12.1): mist over the cold pool where no draught stirs it, a torch's smoke hanging where
// it was carried in still air and streaming toward the way out in a draught, dust off a dug floor underfoot. Drawn coarse on a canvas of its own; the light layer gives it the
// light's colour and shadows and tears it into wisps. The drawing's own: nothing in the sim reads it.

import { distanceAt } from '@html-games/light/webgl';
import { KIND, LEVEL } from '../content/deep.ts';
import { AIR, FLAME_LOOK, FLAMES } from '../content/light.ts';
import { distances, type Level } from '../sim/deep/level.ts';
import type { FlameAt } from './glow.ts';
import type { Ground } from './ground.ts';
import { ramp, rollAt } from './noise.ts';

/** Pixels of air a tile. */
export const AIR_PER = 4;

interface Puff {
  x: number;
  y: number;
  born: number;
  life: number;
  /** Its size when new and when gone, in tiles. */
  from: number;
  to: number;
  /** The way it drifts, in tiles a second. */
  vx: number;
  vy: number;
  kind: 'smoke' | 'dust';
}

export interface Air {
  mist: HTMLCanvasElement;
  puffs: Puff[];
  /** When each flame last smoked, by its item. */
  last: Map<number, number>;
  count: number;
}

/** The level's standing air: its mist, worked out once from the water and the draught. */
export function makeAir(l: Level, ground: Ground): Air {
  const mist = document.createElement('canvas');
  mist.width = l.w * AIR_PER;
  mist.height = l.h * AIR_PER;
  const g = mist.getContext('2d')!;
  const img = g.createImageData(mist.width, mist.height);
  // The draught comes in by the adit and the breakthrough: near it, no mist lies.
  const draught = distances(l, [l.breakthrough], (i) => l.kind[i] !== KIND.rock);
  for (let py = 0; ground.water && py < mist.height; py++) {
    for (let px = 0; px < mist.width; px++) {
      const x = (px + 0.5) / AIR_PER;
      const y = (py + 0.5) / AIR_PER;
      const i = Math.floor(y) * l.w + Math.floor(x);
      const still = draught[i]! < 0 ? 0 : ramp(2, LEVEL.wormStill, draught[i]!);
      const a = AIR.mist.thick * ramp(3.2, -0.6, distanceAt(ground.water, x, y)) * still * ramp(-0.1, 0.4, distanceAt(ground.rock, x, y));
      const k = (py * mist.width + px) * 4;
      for (const c of [0, 1, 2] as const) img.data[k + c] = AIR.mist.color[c];
      img.data[k + 3] = Math.round(a * 255);
    }
  }
  g.putImageData(img, 0, 0);
  return { mist, puffs: [], last: new Map(), count: 0 };
}

function smokeFrom(a: Air, f: FlameAt, t: number): void {
  const n = a.count++;
  // In a draught it goes with the air, toward the way out, and rises less.
  const blow = Math.hypot(f.wind.x, f.wind.y);
  const vx = 0.14 * (rollAt(n, 1, 40) - 0.5) * (1 - 0.5 * blow) + f.wind.x * FLAME_LOOK.carry;
  const vy = (-0.16 - 0.1 * rollAt(n, 2, 40)) * (1 - 0.7 * blow) + f.wind.y * FLAME_LOOK.carry;
  // Let go a little downwind, so a blown flame isn't wrapped in its own smoke.
  a.puffs.push({ x: f.x + f.wind.x * 0.45, y: f.y - 0.35 * (1 - blow) + f.wind.y * 0.45, born: t, life: 3600, from: 0.12, to: 0.95, vx, vy, kind: 'smoke' });
}

/** The flames that smoke: those one body holds smoke as one (the first), so two in hand don't bury their holder. */
function smokers(flames: readonly FlameAt[]): FlameAt[] {
  return flames.filter((f, i) => f.holder === null || !flames.slice(0, i).some((o) => o.holder === f.holder && FLAMES[o.kind].smoke > 0));
}

/** A flame smokes as time passes: each puff stays where it was let go, and rises and spreads. */
export function smoke(a: Air, flames: readonly FlameAt[], t: number): void {
  for (const f of smokers(flames)) {
    const rate = FLAMES[f.kind].smoke;
    if (rate <= 0 || t - (a.last.get(f.id) ?? -1e9) < 1000 / rate) continue;
    a.last.set(f.id, t);
    smokeFrom(a, f, t);
  }
  a.puffs = a.puffs.filter((p) => t - p.born < p.life && p.born <= t);
}

/** The air as it would be if every flame had stood a while (for a still picture). */
export function settle(a: Air, flames: readonly FlameAt[], t: number): void {
  a.puffs = [];
  a.count = 0;
  for (const f of smokers(flames)) for (let k = 0; k < FLAMES[f.kind].smoke * 3.6; k++) smokeFrom(a, f, t - (k * 1000) / FLAMES[f.kind].smoke);
}

/** Dust off the floor where a foot came down. */
export function kick(a: Air, x: number, y: number, t: number): void {
  const n = a.count++;
  a.puffs.push({ x: x + 0.2 * (rollAt(n, 3, 40) - 0.5), y: y + 0.15, born: t, life: 1500, from: 0.16, to: 0.55, vx: 0.1 * (rollAt(n, 4, 40) - 0.5), vy: -0.05, kind: 'dust' });
}

/** Draw the air over an area (its corner in tiles) onto `g`, at AIR_PER pixels a tile. */
export function drawAir(g: CanvasRenderingContext2D, a: Air, x0: number, y0: number, t: number): void {
  g.clearRect(0, 0, g.canvas.width, g.canvas.height);
  g.drawImage(a.mist, -x0 * AIR_PER, -y0 * AIR_PER);
  for (const p of a.puffs) {
    const age = (t - p.born) / p.life;
    const sec = (t - p.born) / 1000;
    const x = (p.x + p.vx * sec - x0) * AIR_PER;
    const y = (p.y + p.vy * sec - y0) * AIR_PER;
    const r = (p.from + (p.to - p.from) * Math.sqrt(age)) * AIR_PER;
    const look = AIR[p.kind];
    const thick = look.thick * (1 - age) * Math.min(1, age * 8);
    const c = look.color.join(',');
    const blob = g.createRadialGradient(x, y, 0, x, y, r);
    blob.addColorStop(0, `rgba(${c},${thick})`);
    blob.addColorStop(1, `rgba(${c},0)`);
    g.fillStyle = blob;
    g.fillRect(x - r, y - r, r * 2, r * 2);
  }
}
