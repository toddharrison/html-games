// What glows of itself, drawn on nothing and laid over the lit scene by the light layer: the flames themselves, a
// torch's sparks, the glow-worms, the crystal. Each is in the sim's light too (sim/light.ts, sim/deep/light.ts).

import type { LightField } from '@html-games/light';
import type { FLAMES } from '../content/light.ts';
import type { Level } from '../sim/deep/level.ts';
import { blades, onBlade } from './ground.ts';
import { noise, rollAt } from './noise.ts';

/** A view of the world in whole art pixels: its corner, and pixels a tile. */
export interface Window {
  x0: number;
  y0: number;
  per: number;
}

export interface FlameAt {
  id: number;
  kind: keyof typeof FLAMES;
  /** The heart of the flame, in tiles. */
  x: number;
  y: number;
}

/**
 * Glow-worms on the ceiling: each thread a few beads under a brighter head. A near flame dims them, as it does, and
 * drowns the rest; being higher than the floor, they slide a little against it as the view moves.
 */
export function drawWorms(g: CanvasRenderingContext2D, l: Level, field: LightField, v: Window, t: number): void {
  const midX = v.x0 / v.per + g.canvas.width / v.per / 2;
  const midY = v.y0 / v.per + g.canvas.height / v.per / 2;
  for (let i = 0; i < l.glow.length; i++) {
    const n = l.glow[i]!;
    if (n === 0) continue;
    const x = i % l.w;
    const y = Math.floor(i / l.w);
    if (Math.abs(x - midX) > midX - v.x0 / v.per + 2 || Math.abs(y - midY) > midY - v.y0 / v.per + 2) continue;
    const drowned = Math.max(0, Math.min(1, (field.direct[i]! - 110) / 260));
    for (let s = 0; s < 1 + n * 2; s++) {
      const r = rollAt(x * 7 + s, y * 5, 21);
      const beat = 0.62 + 0.38 * Math.sin(t * (0.0006 + 0.0007 * r) + r * 40);
      const a = beat * (0.45 + 0.55 * rollAt(x, y * 3 + s, 22)) * (1 - 0.93 * drowned);
      const px = Math.round((x + rollAt(x + s * 3, y, 23) + (x - midX) * 0.035) * v.per - v.x0);
      const py = Math.round((y + rollAt(x, y + s * 3, 24) + (y - midY) * 0.035) * v.per - v.y0);
      const beads = Math.floor(r * 4);
      g.fillStyle = `rgba(40,190,170,${0.34 * a})`;
      for (let b = 1; b <= beads; b++) g.fillRect(px, py + b * 2, 1, 1);
      g.fillStyle = `rgba(${r > 0.7 ? '196,255,244' : '104,242,220'},${a})`;
      g.fillRect(px, py, 1, 1);
    }
  }
}

/** The day outside the adit's mouth: what is past the last of the rock, too bright to see into. */
export function drawDay(g: CanvasRenderingContext2D, l: Level, v: Window): void {
  const x = l.mouth.x * v.per - v.x0;
  const y = l.mouth.y * v.per - v.y0;
  if (x < -v.per) return;
  for (let py = 0; py < 2 * v.per; py++) {
    // Fainter to the sides, its inner edge broken by what hangs over the mouth.
    const side = Math.sqrt(Math.sin(((py + 0.5) / (2 * v.per)) * Math.PI));
    const rag = 6 * noise(py * 0.35, 70);
    for (let px = -3 * v.per; px < 2 * v.per; px++) {
      const a = px < 0 ? 0.5 * Math.min(1, (px + 3 * v.per) / (2.4 * v.per)) : 0.6 * Math.max(0, 1 - (px + rag) / (2 * v.per)) ** 1.5;
      if (a <= 0.01) continue;
      g.fillStyle = `rgba(166,188,210,${a * side})`;
      g.fillRect(x + px, y + py, 1, 1);
    }
  }
}

/** The crystal's own light, held in its blades, brightest at their roots; `drunk` 0 to 1 is what a near flame adds. */
export function drawCrystal(g: CanvasRenderingContext2D, l: Level, v: Window, t: number, drunk: number): void {
  if (Math.abs(l.crystal.x * v.per - v.x0 - g.canvas.width / 2) >= g.canvas.width / 2 + 2 * v.per) return;
  const beat = 0.8 + 0.2 * Math.sin(t * 0.0008);
  for (const b of blades(l)) {
    const x0 = Math.floor((b.x - 1) * v.per);
    const y0 = Math.floor((b.y - 1) * v.per);
    for (let py = y0; py < y0 + 2 * v.per; py++) {
      for (let px = x0; px < x0 + 2 * v.per; px++) {
        const at = onBlade(b, (px + 0.5) / v.per, (py + 0.5) / v.per);
        if (!at) continue;
        const a = (0.2 + 0.36 * (1 - at.a) + 0.3 * drunk * (Math.abs(at.b) < 0.3 ? 1 : 0.2)) * beat;
        g.fillStyle = at.b > 0 ? `rgba(168,128,255,${a})` : `rgba(104,78,232,${a})`;
        g.fillRect(px - v.x0, py - v.y0, 1, 1);
      }
    }
  }
}

const SHAPE = {
  torch: { wide: 2.3, high: 8 },
  lantern: { wide: 1.1, high: 3 },
  hooded: { wide: 0.6, high: 2 },
  candle: { wide: 0.8, high: 4 },
} as const satisfies Record<keyof typeof FLAMES, unknown>;

/** A flame, a tongue of a few pixels licking upward, hot at its heart; a torch throws a spark now and then. */
export function drawFlame(g: CanvasRenderingContext2D, f: FlameAt, v: Window, t: number): void {
  const { wide, high } = SHAPE[f.kind];
  const cx = f.x * v.per - v.x0;
  const cy = f.y * v.per - v.y0;
  const beat = t / 90;
  const tall = high * (0.75 + 0.4 * noise(beat * 0.8, f.id * 9 + 2));
  for (let py = Math.floor(-tall); py <= 1; py++) {
    const up = Math.max(0, -py / tall);
    const sway = (noise(beat * 0.6 + up * 1.6, f.id * 9 + 5) - 0.5) * 3.2 * up;
    const half = wide * (1 - up) ** 0.75 * (py > 0 ? 0.6 : 1) * (0.8 + 0.4 * noise(beat + up * 3, f.id * 9 + 7));
    for (let px = Math.floor(-wide - 2); px <= wide + 2; px++) {
      const e = Math.abs(px + 0.5 - sway) / Math.max(half, 0.35);
      if (e > 1) continue;
      const heat = (1 - e * 0.7) * (1 - up * 0.75);
      g.fillStyle = heat > 0.62 ? '#fff3c4' : heat > 0.4 ? '#ffc766' : heat > 0.22 ? '#f58a2c' : '#b8401a';
      g.fillRect(Math.floor(cx) + px, Math.floor(cy) + py, 1, 1);
    }
  }
  if (f.kind !== 'torch') return;
  for (let k = 0; k < 5; k++) {
    const life = 1000 + 240 * k;
    const turn = Math.floor(t / life + k * 0.37);
    const age = t / life + k * 0.37 - turn;
    if (rollAt(turn, k + f.id * 8, 25) > 0.42) continue;
    const x = cx + (rollAt(turn, k, 26) - 0.5) * 14 * age + (noise(age * 4, turn) - 0.5) * 4;
    const y = cy - 5 - age * (12 + 9 * rollAt(turn, k, 27));
    g.fillStyle = age < 0.35 ? `rgba(255,214,130,${1 - age})` : `rgba(255,120,40,${1 - age})`;
    g.fillRect(Math.round(x), Math.round(y), 1, 1);
  }
}
