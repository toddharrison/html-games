// Bodies from above, unlit (the light layer lights them), in whole art pixels so they stay crisp whichever way they
// face: legs that stride, shoulders, a pack with its roll, a hooded head, what each hand holds, and a lantern on the
// belt's hook. Fear shows on the body (SPEC 6.5): shaking, the figure trembles, and a flame in its hand swings. Down,
// it lies.

import { FLAME_LOOK } from '../content/light.ts';
import { type Body, fearShown, inHand, type Item, strideDone } from '../sim/body.ts';
import { draughtAt } from '../sim/draught.ts';
import { flameOf, gutterOf } from '../sim/light.ts';
import type { GameState } from '../sim/state.ts';
import type { FlameAt, Window } from './glow.ts';
import { noise } from './noise.ts';

/** Where a body is drawn, in tiles (its centre), `alpha` of the way into the next turn. */
export function drawnAt(s: GameState, b: Body, alpha: number): { x: number; y: number } {
  const k = strideDone(s, b, alpha);
  return { x: b.px + (b.x - b.px) * k + 0.5, y: b.py + (b.y - b.py) * k + 0.5 };
}

/** Where a hand is, in tiles: out to its side and a little ahead. Hand 0 is the left. */
export function handAt(s: GameState, b: Body, hand: 0 | 1, alpha: number): { x: number; y: number } {
  const at = drawnAt(s, b, alpha);
  const n = Math.hypot(b.fx, b.fy) || 1;
  const fx = b.fx / n;
  const fy = b.fy / n;
  const side = hand === 0 ? 1 : -1;
  return { x: at.x + fx * 0.34 + fy * 0.25 * side, y: at.y + fy * 0.34 - fx * 0.25 * side };
}

/** Where the belt's hook is, in tiles: at the right hip, a little back. */
export function hookAt(s: GameState, b: Body, alpha: number): { x: number; y: number } {
  const at = drawnAt(s, b, alpha);
  const n = Math.hypot(b.fx, b.fy) || 1;
  const fx = b.fx / n;
  const fy = b.fy / n;
  const { side, back } = FLAME_LOOK.hook;
  return { x: at.x - fx * back - fy * side, y: at.y - fy * back + fx * side };
}

/**
 * Every flame alight, where its fire is drawn and how: a lantern's wick and hood, how far it gutters, the draught it
 * is in, and a held one swinging in shaking hands (not for someone who asks for less motion).
 */
export function flamesAt(s: GameState, alpha: number, t: number, calm: boolean): FlameAt[] {
  const out: FlameAt[] = [];
  for (const it of s.items) {
    const kind = flameOf(it);
    if (!it.lit || !kind || !it.trim || it.at.on === 'belt' || it.at.on === 'pack') continue;
    const holder = it.at.on === 'floor' ? null : s.bodies[it.at.body]!;
    const at = it.at.on === 'floor' ? { x: it.at.x + 0.5, y: it.at.y + 0.5 } : it.at.on === 'hand' ? handAt(s, holder!, it.at.hand, alpha) : hookAt(s, holder!, alpha);
    const shaken = it.at.on === 'hand' && fearShown(holder!) >= 2;
    if (shaken && !calm) {
      at.x += (noise(t * 0.003, it.id * 5 + 1) - 0.5) * 2 * FLAME_LOOK.shaking.swing;
      at.y += (noise(t * 0.003, it.id * 5 + 2) - 0.5) * 2 * FLAME_LOOK.shaking.swing;
    }
    const d = holder ? draughtAt(s, holder.x, holder.y) : draughtAt(s, (it.at as { x: number }).x, (it.at as { y: number }).y);
    // Behind glass, no draught; set down, half of it.
    const k = kind === 'lantern' ? 0 : (d.strength * (holder ? 1 : 0.5)) / 100 / (Math.hypot(d.dx, d.dy) || 1);
    out.push({
      id: it.id,
      kind,
      ...at,
      holder: holder?.id ?? null,
      size: kind === 'lantern' ? FLAME_LOOK.wick[it.trim.wick] : 1,
      wind: { x: d.dx * k, y: d.dy * k },
      gutter: Math.max(gutterOf(kind, it.life ?? 0), shaken ? FLAME_LOOK.shaking.gutter : 0),
      hood: kind === 'lantern' ? it.trim.hood : 'open',
      shaken,
    });
  }
  return out;
}

// A blue wool coat: by flame it goes dark, and stands off ground that goes gold.
const COAT = [58, 70, 92];
const HOOD = [78, 90, 112];
const SKIN = [214, 168, 134];
const PACK = [128, 72, 44];
const ROLL = [184, 164, 124];
const BOOT = [44, 36, 32];
const EDGE = [12, 10, 12];
/** Drawn a little bigger than life, to be read at a glance (SPEC 12.1). */
const BIG = 1.22;

type Colour = readonly number[] | null;

/** The figure's colour at a point of its own (tiles; x ahead, y to its right), or null outside it. */
function figure(x: number, y: number, swing: number, reach: readonly [boolean, boolean]): Colour {
  const round = (cx: number, cy: number, rx: number, ry: number) => ((x - cx) / rx) ** 2 + ((y - cy) / ry) ** 2;
  const head = round(0.04, 0, 0.145, 0.135);
  if (head < 1) return x > 0.1 ? SKIN : head < 0.45 ? HOOD : HOOD.map((c) => c * 0.82);
  if (Math.abs(y) < 0.15 && x > -0.33 && x < -0.06) return x < -0.25 ? ROLL : Math.abs(y) > 0.11 ? PACK.map((c) => c * 0.75) : PACK;
  for (const side of [-1, 1] as const) {
    // An arm out to what it holds, or swinging at the side.
    const out = reach[side === -1 ? 0 : 1];
    const ahead = out ? 0.24 : 0.02 + 0.08 * swing * side;
    const dx = x - Math.max(0, Math.min(ahead, x));
    const dy = y - side * 0.21;
    if (dx * dx + dy * dy < 0.0046) return x > ahead - 0.06 ? SKIN : COAT.map((c) => c * 0.86);
  }
  if (round(-0.02, 0, 0.15, 0.27) < 1) return COAT;
  for (const side of [-1, 1] as const) if (round(0.15 * swing * side, side * 0.1, 0.12, 0.06) < 1) return BOOT;
  return null;
}

/** What is held, along the way its holder faces. */
function drawHeld(g: CanvasRenderingContext2D, it: Item, x: number, y: number, fx: number, fy: number, v: Window): void {
  const px = Math.round(x * v.per - v.x0);
  const py = Math.round(y * v.per - v.y0);
  if (it.kind === 'torch') {
    // The shaft, back from the fire toward the hand.
    g.fillStyle = '#6a4728';
    for (let k = 0; k < 4; k++) g.fillRect(Math.round(px - fx * k), Math.round(py - fy * k) + 1, 1, 1);
    g.fillStyle = '#2a1d14';
    g.fillRect(px, py, 1, 1);
  } else if (it.kind === 'lantern') {
    // Shut, its shutters show dark.
    g.fillStyle = it.trim?.hood === 'dark' ? '#3e3222' : '#6e5a38';
    g.fillRect(px - 1, py - 2, 3, 4);
  } else if (it.kind === 'candle') {
    g.fillStyle = '#e0d4b4';
    g.fillRect(px, py, 1, 2);
  } else {
    g.fillStyle = it.kind === 'knife' ? '#b8b8b4' : '#a08a66';
    g.fillRect(px - 1, py - 1, 2, 2);
  }
}

/** Draw every body, and what lies on the floor, onto the scene. */
export function drawBodies(g: CanvasRenderingContext2D, s: GameState, v: Window, alpha: number, t: number): void {
  for (const it of s.items) if (it.at.on === 'floor') drawHeld(g, it, it.at.x + 0.5, it.at.y + 0.5, 0.7, -0.7, v);
  for (const b of s.bodies) {
    const at = drawnAt(s, b, alpha);
    const fear = fearShown(b);
    if (fear >= 2 && !b.dead) {
      at.x += (noise(t * 0.03, 3) - 0.5) * 0.06 * fear;
      at.y += (noise(t * 0.03, 8) - 0.5) * 0.05 * fear;
    }
    const n = Math.hypot(b.fx, b.fy) || 1;
    const fx = b.fx / n;
    const fy = b.fy / n;
    const done = strideDone(s, b, alpha);
    // One foot, then the other.
    const swing = done < 1 ? Math.sin(done * Math.PI) * ((b.x + b.y) % 2 === 0 ? 1 : -1) : 0;
    const held = [inHand(s, b.id, 0), inHand(s, b.id, 1)] as const;
    for (const h of [0, 1] as const) {
      const it = held[h];
      const p = handAt(s, b, h, alpha);
      if (it && !b.down) drawHeld(g, it, p.x, p.y, fx, fy, v);
    }
    const mx = Math.round(at.x * v.per - v.x0);
    const my = Math.round(at.y * v.per - v.y0);
    const look = (px: number, py: number): Colour => {
      const x = (px + 0.5) / v.per / BIG;
      const y = (py + 0.5) / v.per / BIG;
      const ahead = x * fx + y * fy;
      const right = y * fx - x * fy;
      // Lying, it is the same figure at its length.
      return b.down ? figure(ahead * 0.62, right * 1.1, 0.9, [true, true]) : figure(ahead, right, swing, [held[0] !== null, held[1] !== null]);
    };
    const R = 12;
    for (let py = -R; py < R; py++) {
      for (let px = -R; px < R; px++) {
        let c = look(px, py);
        // A dark line round it, so it reads against any floor.
        if (!c && (look(px + 1, py) || look(px - 1, py) || look(px, py + 1) || look(px, py - 1))) c = EDGE;
        if (!c) continue;
        const k = b.dead ? 0.55 : 1;
        g.fillStyle = `rgb(${Math.round(c[0]! * k)},${Math.round(c[1]! * k)},${Math.round(c[2]! * k)})`;
        g.fillRect(mx + px, my + py, 1, 1);
      }
    }
    const hooked = s.items.find((it) => it.at.on === 'hook' && it.at.body === b.id);
    if (hooked && !b.down) {
      const p = hookAt(s, b, alpha);
      drawHeld(g, hooked, p.x, p.y, fx, fy, v);
    }
  }
}
