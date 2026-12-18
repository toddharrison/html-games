// What glows of itself, drawn on nothing and laid over the lit scene by the light layer: the flames themselves, a
// torch's sparks, the glow-worms, the crystal. Each is in the sim's light too (sim/light.ts, sim/deep/light.ts).

import type { LightField } from '@html-games/light';
import type { Hood } from '../content/flames.ts';
import { CAST_LOOK, FLAME_LOOK } from '../content/light.ts';
import type { Level } from '../sim/deep/level.ts';
import type { FlameName } from '../sim/light.ts';
import { blades, onBlade } from './ground.ts';
import { noise, ramp, rollAt } from './noise.ts';

/** A view of the world in whole art pixels: its corner, and pixels a tile. */
export interface Window {
  x0: number;
  y0: number;
  per: number;
}

export interface FlameAt {
  id: number;
  kind: FlameName;
  /** The heart of the flame, in tiles. */
  x: number;
  y: number;
  /** Its size as drawn (1 as it always was): a lantern's wick. */
  size: number;
  /** How far a take has shrunk it, 0 to 100 (the sim's: SPEC 9.7). */
  shrunk: number;
  /** Who holds it (hand or hook), or null on the floor. */
  holder: number | null;
  /** The draught it is in, the way it blows (toward the way out) times its strength, 0 to 1; none for a lantern. */
  wind: { x: number; y: number };
  /** How far it gutters as drawn, 0 to 100: its last stretch, or shaking hands. */
  gutter: number;
  hood: Hood;
  /** Held in shaking hands. */
  shaken: boolean;
}

/** A guttering flame's dip now, 0 to its deepest: slow, now and then, never a strobe; none for less motion. */
export function dipOf(f: FlameAt, t: number, calm: boolean): number {
  if (calm || f.gutter <= 0) return 0;
  return (f.gutter / 100) * FLAME_LOOK.gutter.dip * ramp(0.55, 0.85, noise(t / FLAME_LOOK.gutter.every, f.id * 9 + 11));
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

/**
 * The crystal's own light, held in its blades, brightest at their roots; `held` 0 to 1 is the light it has drunk and
 * gives back (the sim's), in its own cool colour, brightest down the blades' middles.
 */
export function drawCrystal(g: CanvasRenderingContext2D, l: Level, v: Window, t: number, held: number): void {
  if (Math.abs(l.crystal.x * v.per - v.x0 - g.canvas.width / 2) >= g.canvas.width / 2 + 2 * v.per) return;
  const beat = 0.8 + 0.2 * Math.sin(t * 0.0008);
  for (const b of blades(l)) {
    const x0 = Math.floor((b.x - 1) * v.per);
    const y0 = Math.floor((b.y - 1) * v.per);
    for (let py = y0; py < y0 + 2 * v.per; py++) {
      for (let px = x0; px < x0 + 2 * v.per; px++) {
        const at = onBlade(b, (px + 0.5) / v.per, (py + 0.5) / v.per);
        if (!at) continue;
        const a = (0.2 + 0.36 * (1 - at.a)) * beat;
        g.fillStyle = at.b > 0 ? `rgba(168,128,255,${a})` : `rgba(104,78,232,${a})`;
        g.fillRect(px - v.x0, py - v.y0, 1, 1);
        if (held <= 0) continue;
        g.fillStyle = `rgba(194,228,255,${held * (0.25 + 0.6 * (1 - at.a)) * (Math.abs(at.b) < 0.3 ? 1 : 0.45)})`;
        g.fillRect(px - v.x0, py - v.y0, 1, 1);
      }
    }
  }
}

const SHAPE = {
  torch: { wide: 2.3, high: 8 },
  lantern: { wide: 1.1, high: 3 },
  /** A lantern shut down to a slit: what shows through it. */
  slit: { wide: 0.6, high: 2 },
  candle: { wide: 0.8, high: 4 },
} as const;

/**
 * A flame, a tongue of a few pixels licking upward, hot at its heart; a torch throws a spark now and then. Guttering,
 * it is smaller, ragged, and redder, and dips now and then; shrunk by a take, smaller by that. In a draught it is drawn out and bent the way the air goes,
 * its tip by whole pixels, cooler toward the tip, and its sparks stream off that way. A shut lantern shows none.
 */
export function drawFlame(g: CanvasRenderingContext2D, f: FlameAt, v: Window, t: number, calm: boolean): void {
  if (f.hood === 'dark') return;
  const shape = SHAPE[f.hood === 'slit' ? 'slit' : f.kind];
  const gut = f.gutter / 100;
  const scale = f.size * (1 - gut * (1 - FLAME_LOOK.gutter.small)) * (1 - dipOf(f, t, calm)) * (1 - (f.shrunk / 100) * CAST_LOOK.small);
  const wide = shape.wide * Math.max(0.55, scale);
  const cx = f.x * v.per - v.x0;
  const cy = f.y * v.per - v.y0;
  const beat = t / 90;
  const blow = Math.hypot(f.wind.x, f.wind.y);
  const lean = FLAME_LOOK.lean[f.kind] * scale;
  // Blown, it is drawn out longer, thinner, and hotter along its tongue; a draught toward the viewer (south) shortens it.
  const tall = Math.max(1.5, shape.high * scale * (0.75 + 0.4 * noise(beat * 0.8, f.id * 9 + 2)) * (1 + 0.6 * blow) - f.wind.y * lean * 0.6);
  const reach = Math.ceil(Math.abs(f.wind.x) * lean);
  for (let py = Math.floor(-tall); py <= 1; py++) {
    const up = Math.max(0, -py / tall);
    // The tip bends furthest: whole pixels off the base's line.
    const bend = Math.round(f.wind.x * lean * up ** 1.4);
    const sway = (noise(beat * 0.6 + up * 1.6, f.id * 9 + 5) - 0.5) * 3.2 * up * (f.shaken ? 1.6 : 1) * (1 - 0.6 * blow) + bend;
    // Ragged as it gutters: its edge torn by a quicker noise.
    const rag = 0.8 - 0.3 * gut + (0.4 + 0.8 * gut) * noise(beat * (1 + gut) + up * 3, f.id * 9 + 7);
    const half = wide * (1 - up) ** 0.75 * (py > 0 ? 0.6 : 1) * rag * (1 - 0.3 * blow);
    for (let px = Math.floor(-wide - 2 - reach); px <= wide + 2 + reach; px++) {
      const e = Math.abs(px + 0.5 - sway) / Math.max(half, 0.35);
      if (e > 1) continue;
      const heat = (1 - e * 0.7) * (1 - up * (0.75 - 0.3 * blow)) * (1 - FLAME_LOOK.gutter.red * gut);
      g.fillStyle = heat > 0.62 ? '#fff3c4' : heat > 0.4 ? '#ffc766' : heat > 0.22 ? '#f58a2c' : '#b8401a';
      g.fillRect(Math.floor(cx) + px, Math.floor(cy) + py, 1, 1);
    }
  }
  if (f.kind !== 'torch' || gut > 0.5) return;
  for (let k = 0; k < 5; k++) {
    const life = 1000 + 240 * k;
    const turn = Math.floor(t / life + k * 0.37);
    const age = t / life + k * 0.37 - turn;
    // In a draught every one flies, drawn out along the way it goes.
    if (rollAt(turn, k + f.id * 8, 25) > 0.42 + blow) continue;
    // Up from the flame and off with the draught.
    const off = age * FLAME_LOOK.carry * v.per * (1.2 + rollAt(turn, k, 28));
    const x = cx + (rollAt(turn, k, 26) - 0.5) * 14 * age * (1 - 0.6 * blow) + (noise(age * 4, turn) - 0.5) * 4 + f.wind.x * off;
    const y = cy - 5 - age * (12 + 9 * rollAt(turn, k, 27)) * (1 - 0.6 * blow) + f.wind.y * off;
    g.fillStyle = age < 0.35 ? `rgba(255,214,130,${1 - age})` : `rgba(255,120,40,${1 - age})`;
    g.fillRect(Math.round(x), Math.round(y), 1, 1);
    if (blow > 0.3) g.fillRect(Math.round(x - f.wind.x * 1.5), Math.round(y - f.wind.y * 1.5), 1, 1);
  }
}
