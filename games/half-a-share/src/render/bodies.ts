// Bodies from above, unlit (the light layer lights them), in whole art pixels so they stay crisp whichever way they
// face: legs that stride, shoulders, a pack with its roll, a hooded head, what each hand holds, and a lantern on the
// belt's hook; the party of three each in a look of their own (SPEC 7.9). Fear shows on the body (SPEC 6.5): shaking,
// the figure trembles, and a flame in its hand swings. Down, it lies. Nobody the hireling can't see is drawn.

import type { LightField } from '@html-games/light';
import { FLAME_LOOK } from '../content/light.ts';
import type { Who } from '../content/party.ts';
import { type Body, fearShown, inHand, type Item, strideDone } from '../sim/body.ts';
import { draughtAt } from '../sim/draught.ts';
import { flameOf, gutterOf, seen } from '../sim/light.ts';
import { memberOf } from '../sim/party.ts';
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

type Colour = readonly number[] | null;
type RGB = readonly number[];

const shade = (c: RGB, k: number): RGB => c.map((v) => v * k);
/** How far a point is inside an oval (under 1 inside). */
const round = (x: number, y: number, cx: number, cy: number, rx: number, ry: number) => ((x - cx) / rx) ** 2 + ((y - cy) / ry) ** 2;
/** How far a point is from a line from a to b, and how far along it (0 to 1) its nearest point is. */
function across(x: number, y: number, ax: number, ay: number, bx: number, by: number): { d: number; k: number } {
  const dx = bx - ax;
  const dy = by - ay;
  const k = Math.max(0, Math.min(1, ((x - ax) * dx + (y - ay) * dy) / (dx * dx + dy * dy)));
  return { d: Math.hypot(x - ax - dx * k, y - ay - dy * k), k };
}

/**
 * How a person looks from above, in tiles of their own (x ahead, y to their right; the left is negative): their head,
 * what they wear or carry outside the coat (over the arms), the coat's colour and size, where the arms hang, and a
 * hand always out to what the figure carries. Every look has the same arms and boots and the same stride.
 */
interface Look {
  head(x: number, y: number): Colour;
  gear(x: number, y: number): Colour;
  coat: RGB;
  /** How far ahead the coat's middle sits (back is negative), half its length front to back, and half its width. */
  back: number;
  long: number;
  wide: number;
  /** How far out to the side the arms hang. */
  arm: number;
  holds: readonly [boolean, boolean];
}

const SKIN = [214, 168, 134];
const BOOT = [44, 36, 32];
const EDGE = [12, 10, 12];
const STEEL = [178, 178, 174];
/** Drawn a little bigger than life, to be read at a glance (SPEC 12.1). */
const BIG = 1.22;

// The hireling: a blue wool coat that goes dark by flame and stands off ground that goes gold; a hood; the pack and
// its roll on the back.
const COAT = [58, 70, 92];
const HOOD = [78, 90, 112];
const PACK = [128, 72, 44];
const ROLL = [184, 164, 124];
const HIRELING: Look = {
  head(x, y) {
    const r = round(x, y, 0.04, 0, 0.145, 0.135);
    return r >= 1 ? null : x > 0.1 ? SKIN : r < 0.45 ? HOOD : shade(HOOD, 0.82);
  },
  gear(x, y) {
    if (Math.abs(y) < 0.15 && x > -0.33 && x < -0.06) return x < -0.25 ? ROLL : Math.abs(y) > 0.11 ? shade(PACK, 0.75) : PACK;
    return null;
  },
  coat: COAT,
  back: -0.02,
  long: 0.15,
  wide: 0.27,
  arm: 0.21,
  holds: [false, false],
};

// The party (SPEC 7.9), told apart from each other and from the hireling at a glance, by flame, by shape first: no pack
// and no hood on any of them. Aldith: bareheaded, dark-haired, a faded red coat, a long sword in its scabbard slung back
// from the left hip, its hilt and guard bright.
const ALDITH: Look = {
  head(x, y) {
    const r = round(x, y, 0.04, 0, 0.14, 0.13);
    return r >= 1 ? null : x > 0.11 ? SKIN : r < 0.5 ? [86, 56, 38] : [64, 42, 30];
  },
  gear(x, y) {
    if (Math.abs(x - 0.03) < 0.03 && Math.abs(y + 0.3) < 0.08) return STEEL;
    if (Math.abs(y + 0.3) < 0.03 && x > 0.03 && x < 0.15) return x > 0.12 ? STEEL : [92, 66, 46];
    const s = across(x, y, 0, -0.3, -0.44, -0.37);
    if (s.d < 0.035) return s.k > 0.9 ? STEEL : [132, 100, 66];
    return null;
  },
  coat: [140, 64, 54],
  back: -0.03,
  long: 0.16,
  wide: 0.26,
  arm: 0.21,
  holds: [false, false],
};

// Bram: broad, in dull green; a steel cap bright on the crown; a round shield on the left arm, its iron rim and boss.
const BRAM: Look = {
  head(x, y) {
    const r = round(x, y, 0.03, 0, 0.165, 0.16);
    if (r >= 1) return null;
    if (x > 0.15) return SKIN;
    return r > 0.7 ? [104, 106, 112] : round(x, y, 0.07, 0.04, 0.08, 0.07) < 1 ? [214, 214, 212] : [156, 158, 162];
  },
  gear(x, y) {
    const r = round(x, y, 0.06, -0.35, 0.16, 0.16);
    if (r >= 1) return null;
    return r > 0.62 ? [96, 96, 102] : r < 0.08 ? [196, 196, 198] : [150, 112, 66];
  },
  coat: [66, 88, 54],
  back: -0.02,
  long: 0.17,
  wide: 0.32,
  arm: 0.26,
  holds: [false, false],
};

// Ivaine: slight, fair-haired with a braid down the back, a long blue-grey coat paler and greyer than the hireling's
// blue and longer behind, a staff in the right hand reaching out ahead, a book at the left hip.
const IVAINE: Look = {
  head(x, y) {
    const r = round(x, y, 0.04, 0, 0.13, 0.12);
    if (r < 1) return x > 0.1 ? SKIN : r < 0.5 ? [206, 178, 120] : [176, 148, 96];
    return round(x, y, -0.13, 0, 0.07, 0.04) < 1 ? [176, 148, 96] : null;
  },
  gear(x, y) {
    const s = across(x, y, -0.18, 0.23, 0.38, 0.2);
    if (s.d < 0.035) return s.k > 0.88 ? [204, 184, 128] : [136, 100, 62];
    if (x > -0.12 && x < 0.02 && Math.abs(y + 0.27) < 0.05) return x > -0.02 ? [222, 210, 176] : [122, 46, 40];
    return null;
  },
  coat: [106, 118, 128],
  back: -0.09,
  long: 0.24,
  wide: 0.24,
  arm: 0.2,
  holds: [false, true],
};

/** Each of the party's look, by who they are in the sim's roster (SPEC 7.9); everyone else has the hireling's. */
const LOOKS: Record<Who, Look> = { aldith: ALDITH, bram: BRAM, ivaine: IVAINE };

/** The figure's colour at a point of its own (tiles; x ahead, y to its right), or null outside it. */
function figure(look: Look, x: number, y: number, swing: number, reach: readonly [boolean, boolean]): Colour {
  const head = look.head(x, y);
  if (head) return head;
  const gear = look.gear(x, y);
  if (gear) return gear;
  for (const side of [-1, 1] as const) {
    // An arm out to what it holds, or swinging at the side.
    const hand = side === -1 ? 0 : 1;
    const out = reach[hand] || look.holds[hand];
    const ahead = out ? 0.24 : 0.02 + 0.08 * swing * side;
    const dx = x - Math.max(0, Math.min(ahead, x));
    const dy = y - side * look.arm;
    if (dx * dx + dy * dy < 0.0046) return x > ahead - 0.06 ? SKIN : shade(look.coat, 0.86);
  }
  if (round(x, y, look.back, 0, look.long, look.wide) < 1) return look.coat;
  for (const side of [-1, 1] as const) if (round(x, y, 0.15 * swing * side, side * 0.1, 0.12, 0.06) < 1) return BOOT;
  return null;
}

/**
 * The bodies drawn this frame, with their shadows in the light and their rings in the shallows: the hireling always;
 * anyone else only while the hireling can see them (SPEC 2.2: lit, and no rock between), judged on the tile they stand
 * on or, mid-stride, either tile of the step, so they walk into the dark and out of it rather than blink at its edge.
 */
export function shownBodies(s: GameState, field: LightField, sight: Uint8Array, alpha: number): Body[] {
  const w = s.level.w;
  return s.bodies.filter(
    (b) => b.id === s.hireling.body || seen(field, sight, b.y * w + b.x) || (strideDone(s, b, alpha) < 1 && seen(field, sight, b.py * w + b.px)),
  );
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

/** Draw these bodies, and what lies on the floor, onto the scene. */
export function drawBodies(g: CanvasRenderingContext2D, s: GameState, bodies: readonly Body[], v: Window, alpha: number, t: number): void {
  for (const it of s.items) if (it.at.on === 'floor') drawHeld(g, it, it.at.x + 0.5, it.at.y + 0.5, 0.7, -0.7, v);
  for (const b of bodies) {
    const member = memberOf(s, b.id);
    const who = member ? LOOKS[member.who] : HIRELING;
    const at = drawnAt(s, b, alpha);
    const fear = fearShown(b);
    if (fear >= 2 && !b.dead) {
      // Each to their own trembling.
      at.x += (noise(t * 0.03, 3 + b.id * 11) - 0.5) * 0.06 * fear;
      at.y += (noise(t * 0.03, 8 + b.id * 11) - 0.5) * 0.05 * fear;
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
      return b.down ? figure(who, ahead * 0.62, right * 1.1, 0.9, [true, true]) : figure(who, ahead, right, swing, [held[0] !== null, held[1] !== null]);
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
