// Fixtures drawn in the worn look (SPEC 18.1): every kind of thing on a plan, inside and out, in Canvas 2D
// shapes. A fixture is drawn in its own squares; inside ones turn to face their use spot (the "front"),
// outside ones away from the hull. Wear is drawn from the component's band, and each repair leaves a
// patch. Looks are seeded from the ship and the fixture, so a ship looks like itself.

import type { Facing, FixtureData, FixtureKind } from '../content/ships/format.ts';
import type { Band } from '../content/tuning.ts';
import { fixtureBox, fixtureCells, inside, isHull, tileAt, type Plan } from '../sim/deck.ts';
import { rand3 } from './noise.ts';
import * as P from './palette.ts';
import type { Item, Stock } from './supplies.ts';

type Ctx = CanvasRenderingContext2D;

/** What a fixture is drawn from: where, how big, which way it faces, and how worn. */
export interface Draw {
  ctx: Ctx;
  f: FixtureData;
  /** Canvas pixels of the fixture's (x, y) tile, and of a tile. */
  x: number;
  y: number;
  S: number;
  /** Its box in tiles. */
  w: number;
  h: number;
  /** Its squares relative to (x, y). */
  cells: { x: number; y: number; blocks: boolean }[];
  /** Inside: the side its user stands on. Outside: away from the hull. */
  front: Facing;
  seed: number;
  /** A number in [0, 1) for this fixture. */
  r: number;
  band: Band | null;
  patches: number;
  /** Scorch marks where her past did damage (SPEC 8.11). */
  scars?: number;
  /** What it holds (render/supplies.ts): a tank's level, or a fitting's food or spares. */
  stock?: Stock;
  /** A suit locker's hooks hanging empty, their suits being worn (SPEC 8.6). */
  empty?: number;
}

const OPPOSITE: Record<Facing, Facing> = { n: 's', s: 'n', e: 'w', w: 'e' };
const DIR: Record<Facing, [number, number]> = { n: [0, -1], e: [1, 0], s: [0, 1], w: [-1, 0] };

/** The side of an inside fixture its first user stands on. */
export function frontOf(f: FixtureData): Facing {
  const b = fixtureBox(f);
  const u = f.use[0];
  if (!u) return 's';
  if (u.y >= b.h) return 's';
  if (u.y < 0) return 'n';
  if (u.x < 0) return 'w';
  if (u.x >= b.w) return 'e';
  return OPPOSITE[u.facing];
}

/** Away from the hull: the side of an outside fixture with the least ship next to it. */
export function outwardOf(plan: Plan, f: FixtureData): Facing {
  const cells = fixtureCells(f);
  let sx = 0;
  let sy = 0;
  for (const c of cells) {
    for (let dy = -2; dy <= 2; dy++) {
      for (let dx = -2; dx <= 2; dx++) {
        const n = { deck: f.deck, x: c.x + dx, y: c.y + dy };
        if (!inside(plan, n)) continue;
        const t = tileAt(plan, n);
        const below = n.deck + 1 < plan.decks && isHull(tileAt(plan, { ...n, deck: n.deck + 1 }));
        if (isHull(t) || t === 'super' || below) {
          sx += dx;
          sy += dy;
        }
      }
    }
  }
  if (sx === 0 && sy === 0) return 's';
  return Math.abs(sx) >= Math.abs(sy) ? (sx > 0 ? 'w' : 'e') : sy > 0 ? 'n' : 's';
}

// Small drawing helpers, in canvas pixels.

function box(ctx: Ctx, x0: number, y0: number, x1: number, y1: number, fill: string, edge = 'rgba(0,0,0,0.55)'): void {
  ctx.fillStyle = fill;
  ctx.fillRect(x0, y0, x1 - x0, y1 - y0);
  ctx.strokeStyle = edge;
  ctx.lineWidth = 1;
  ctx.strokeRect(x0 + 0.5, y0 + 0.5, x1 - x0 - 1, y1 - y0 - 1);
}

function dot(ctx: Ctx, x: number, y: number, r: number, fill: string): void {
  ctx.fillStyle = fill;
  ctx.beginPath();
  ctx.arc(x, y, Math.max(0.5, r), 0, Math.PI * 2);
  ctx.fill();
}

function ring(ctx: Ctx, x: number, y: number, r: number, stroke: string, width: number): void {
  ctx.strokeStyle = stroke;
  ctx.lineWidth = Math.max(1, width);
  ctx.beginPath();
  ctx.arc(x, y, Math.max(0.5, r), 0, Math.PI * 2);
  ctx.stroke();
}

function line(ctx: Ctx, x0: number, y0: number, x1: number, y1: number, stroke: string, width: number): void {
  ctx.strokeStyle = stroke;
  ctx.lineWidth = Math.max(1, width);
  ctx.beginPath();
  ctx.moveTo(x0, y0);
  ctx.lineTo(x1, y1);
  ctx.stroke();
}

function shadow(d: Draw): void {
  const { ctx, S } = d;
  ctx.fillStyle = 'rgba(0,0,0,0.35)';
  for (const c of d.cells) if (c.blocks) ctx.fillRect(d.x + c.x * S + S * 0.1, d.y + c.y * S + S * 0.12, S, S);
}

/** The union of the blocked squares, inset at its outer edges, filled; returns nothing. */
function body(d: Draw, fill: string, inset = 0.06, which: 'blocks' | 'all' = 'blocks', edge = 'rgba(0,0,0,0.55)'): void {
  const { ctx, S } = d;
  const has = (x: number, y: number) => d.cells.some((c) => c.x === x && c.y === y && (which === 'all' || c.blocks));
  const k = S * inset;
  ctx.fillStyle = fill;
  for (const c of d.cells) {
    if (which === 'blocks' && !c.blocks) continue;
    const x0 = d.x + c.x * S + (has(c.x - 1, c.y) ? 0 : k);
    const y0 = d.y + c.y * S + (has(c.x, c.y - 1) ? 0 : k);
    const x1 = d.x + (c.x + 1) * S - (has(c.x + 1, c.y) ? 0 : k);
    const y1 = d.y + (c.y + 1) * S - (has(c.x, c.y + 1) ? 0 : k);
    ctx.fillRect(x0, y0, x1 - x0, y1 - y0);
  }
  ctx.strokeStyle = edge;
  ctx.lineWidth = 1;
  ctx.beginPath();
  for (const c of d.cells) {
    if (which === 'blocks' && !c.blocks) continue;
    const x0 = d.x + c.x * S + k;
    const y0 = d.y + c.y * S + k;
    const x1 = d.x + (c.x + 1) * S - k;
    const y1 = d.y + (c.y + 1) * S - k;
    if (!has(c.x, c.y - 1)) {
      ctx.moveTo(x0, y0 + 0.5);
      ctx.lineTo(x1, y0 + 0.5);
    }
    if (!has(c.x, c.y + 1)) {
      ctx.moveTo(x0, y1 - 0.5);
      ctx.lineTo(x1, y1 - 0.5);
    }
    if (!has(c.x - 1, c.y)) {
      ctx.moveTo(x0 + 0.5, y0);
      ctx.lineTo(x0 + 0.5, y1);
    }
    if (!has(c.x + 1, c.y)) {
      ctx.moveTo(x1 - 0.5, y0);
      ctx.lineTo(x1 - 0.5, y1);
    }
  }
  ctx.stroke();
}

/**
 * Draw in the fixture's own frame, turned so its front is down: `fn` gets the box as (-w/2, -h/2) to
 * (w/2, h/2) in pixels, front edge at +h/2.
 */
function turned(d: Draw, front: Facing, fn: (w: number, h: number) => void): void {
  const { ctx, S } = d;
  const angle = { s: 0, n: Math.PI, e: -Math.PI / 2, w: Math.PI / 2 }[front];
  const side = front === 'e' || front === 'w';
  ctx.save();
  ctx.translate(d.x + (d.w * S) / 2, d.y + (d.h * S) / 2);
  ctx.rotate(angle);
  fn((side ? d.h : d.w) * S, (side ? d.w : d.h) * S);
  ctx.restore();
}

/** Screens, lamps, and lights: lit green mostly, an amber or two, one dead. */
function lights(d: Draw, x0: number, y0: number, x1: number, n: number, salt: number): void {
  for (let i = 0; i < n; i++) {
    const v = rand3(d.seed, i, salt, 70);
    const colour = v < 0.08 ? '#222' : v < 0.3 ? P.AMBER : v < 0.38 ? P.RED : P.SCREEN;
    dot(d.ctx, x0 + ((x1 - x0) * (i + 0.5)) / n, y0, d.S * 0.05, colour);
  }
}

const BLANKETS = ['#5b6b4e', '#6b4f45', '#46586b', '#7a6a45', '#5a4a66', '#6a5a3a'];

/** A chair seen from above: seat and back, the back away from what it faces. */
function chair(ctx: Ctx, cx: number, cy: number, S: number, toward: Facing): void {
  const [dx, dy] = DIR[toward];
  dot(ctx, cx, cy, S * 0.24, '#3a3430');
  dot(ctx, cx, cy, S * 0.17, '#5a3b2a');
  const bx = cx - dx * S * 0.26;
  const by = cy - dy * S * 0.26;
  ctx.fillStyle = '#2c2622';
  if (dx === 0) ctx.fillRect(bx - S * 0.22, by - S * 0.06, S * 0.44, S * 0.12);
  else ctx.fillRect(bx - S * 0.06, by - S * 0.22, S * 0.12, S * 0.44);
}

/** A console: dark panel over its blocked squares, a screen strip on the side toward its seats. */
function consolePanel(d: Draw, screens: string[]): void {
  const { ctx, S } = d;
  shadow(d);
  body(d, '#262a2d');
  const seats = d.cells.filter((c) => !c.blocks);
  const toward = d.front;
  const [fx, fy] = DIR[toward];
  d.cells
    .filter((c) => c.blocks)
    .forEach((c, i) => {
      const cx = d.x + (c.x + 0.5) * S;
      const cy = d.y + (c.y + 0.5) * S;
      // The screen leans toward whoever sits at it.
      const sx = cx + fx * S * 0.12;
      const sy = cy + fy * S * 0.12;
      const sw = fx === 0 ? S * 0.66 : S * 0.3;
      const sh = fx === 0 ? S * 0.3 : S * 0.66;
      box(ctx, sx - sw / 2, sy - sh / 2, sx + sw / 2, sy + sh / 2, screens[i % screens.length]!, '#111');
      ctx.fillStyle = 'rgba(200, 255, 190, 0.12)';
      ctx.fillRect(sx - sw / 2 + 1, sy - sh / 2 + 1, sw * 0.4, sh * 0.35);
      const lx = cx - fx * S * 0.3;
      const ly = cy - fy * S * 0.3;
      for (let k = -1; k <= 1; k++) {
        const v = rand3(d.seed, c.x * 7 + k, c.y, 71);
        dot(ctx, lx + (fx === 0 ? k * S * 0.22 : 0), ly + (fx === 0 ? 0 : k * S * 0.22), S * 0.045, v < 0.6 ? P.SCREEN : v < 0.85 ? P.AMBER : '#222');
      }
    });
  for (const c of seats) chair(ctx, d.x + (c.x + 0.5) * S, d.y + (c.y + 0.5) * S, S, OPPOSITE[toward]);
}

const DRAW: Record<FixtureKind, (d: Draw) => void> = {
  helm: (d) => consolePanel(d, [P.SCREEN_DIM, '#2e4a3a']),
  console: (d) => consolePanel(d, ['#2d4440', '#4b3a26']),
  breakers: (d) =>
    turned(d, d.front, (w, h) => {
      const { ctx, S } = d;
      box(ctx, -w * 0.42, -h / 2, w * 0.42, -h / 2 + S * 0.42, '#4a4e50');
      for (let i = 0; i < 4; i++) {
        const bx = -w * 0.32 + (i * w * 0.64) / 3;
        box(ctx, bx - S * 0.05, -h / 2 + S * 0.1, bx + S * 0.05, -h / 2 + S * 0.3, i === 2 ? P.RED : '#c9c3ae', '#111');
      }
    }),
  bed: (d) => {
    const { ctx, S } = d;
    shadow(d);
    body(d, '#3b3530', 0.08);
    const colour = BLANKETS[Math.floor(d.r * BLANKETS.length)]!;
    const u = d.f.use[0] ?? { x: 0, y: 0 };
    const along = d.w >= d.h;
    // Blanket over all but the pillow end, which is the use spot's square.
    const k = S * 0.14;
    box(ctx, d.x + k, d.y + k, d.x + d.w * S - k, d.y + d.h * S - k, colour, 'rgba(0,0,0,0.3)');
    const px = d.x + (u.x + 0.5) * S;
    const py = d.y + (u.y + 0.5) * S;
    const pw = along ? S * 0.34 : S * 0.6;
    const ph = along ? S * 0.6 : S * 0.34;
    const off = along ? (u.x === 0 ? -S * 0.14 : S * 0.14) : 0;
    const offY = along ? 0 : u.y === 0 ? -S * 0.14 : S * 0.14;
    box(ctx, px + off - pw / 2, py + offY - ph / 2, px + off + pw / 2, py + offY + ph / 2, '#cfc6b0', 'rgba(0,0,0,0.25)');
    // A fold in the blanket, and something left on it.
    ctx.strokeStyle = 'rgba(255,255,255,0.12)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(d.x + d.w * S * 0.55, d.y + k);
    ctx.lineTo(d.x + d.w * S * 0.5, d.y + d.h * S - k);
    ctx.stroke();
    if (d.r > 0.5) box(ctx, d.x + d.w * S * 0.62, d.y + d.h * S * 0.35, d.x + d.w * S * 0.62 + S * 0.22, d.y + d.h * S * 0.35 + S * 0.16, '#d8cfb0', 'rgba(0,0,0,0.3)');
  },
  bunk: (d) => {
    const { ctx, S } = d;
    shadow(d);
    body(d, '#2f2a26', 0.04);
    const k = S * 0.1;
    // The upper berth over the lower: its frame and mattress, offset, and the rungs at its foot.
    box(ctx, d.x + k, d.y + k, d.x + d.w * S - k, d.y + d.h * S - k, BLANKETS[Math.floor(d.r * BLANKETS.length)]!, 'rgba(0,0,0,0.35)');
    box(ctx, d.x + k * 2.2, d.y + k * 2.2, d.x + d.w * S - k * 2.2, d.y + d.h * S - k * 2.2, BLANKETS[Math.floor(rand3(d.seed, d.f.x, d.f.y, 72) * BLANKETS.length)]!, 'rgba(0,0,0,0.45)');
    const along = d.w >= d.h;
    if (along) {
      box(ctx, d.x + k * 2.4, d.y + S * 0.3, d.x + k * 2.4 + S * 0.28, d.y + S * 0.7, '#cfc6b0', 'rgba(0,0,0,0.25)');
      for (let i = 0; i < 3; i++) line(ctx, d.x + d.w * S - S * 0.18, d.y + S * (0.25 + i * 0.25), d.x + d.w * S - S * 0.04, d.y + S * (0.25 + i * 0.25), '#8a8f8a', S * 0.04);
    } else {
      box(ctx, d.x + S * 0.3, d.y + k * 2.4, d.x + S * 0.7, d.y + k * 2.4 + S * 0.28, '#cfc6b0', 'rgba(0,0,0,0.25)');
      for (let i = 0; i < 3; i++) line(ctx, d.x + S * (0.25 + i * 0.25), d.y + d.h * S - S * 0.18, d.x + S * (0.25 + i * 0.25), d.y + d.h * S - S * 0.04, '#8a8f8a', S * 0.04);
    }
  },
  desk: (d) =>
    turned(d, d.front, (w, h) => {
      const { ctx, S } = d;
      box(ctx, -w / 2 + S * 0.04, -h / 2, w / 2 - S * 0.04, -h / 2 + h * 0.5, '#5e4630');
      ctx.save();
      ctx.rotate(0.12);
      box(ctx, -w * 0.3, -h / 2 + S * 0.08, -w * 0.02, -h / 2 + S * 0.32, '#ddd5bf', 'rgba(0,0,0,0.2)');
      ctx.restore();
      box(ctx, w * 0.08, -h / 2 + S * 0.1, w * 0.3, -h / 2 + S * 0.26, '#c9c0a8', 'rgba(0,0,0,0.2)');
      dot(ctx, w * 0.36, -h / 2 + S * 0.36, S * 0.06, '#7a4a2a');
      chair(ctx, 0, h * 0.2, S, 'n');
    }),
  shelf: (d) =>
    turned(d, d.front, (w, h) => {
      const { ctx, S } = d;
      box(ctx, -w * 0.44, -h / 2, w * 0.44, -h / 2 + S * 0.4, '#5a4a36');
      ctx.fillStyle = 'rgba(0,0,0,0.35)';
      ctx.fillRect(-w * 0.4, -h / 2 + S * 0.04, w * 0.8, S * 0.3);
      contents(d, w * 0.88, h, 1, 0.32);
      line(ctx, -w * 0.44, -h / 2 + S * 0.38, w * 0.44, -h / 2 + S * 0.38, '#7a6a4e', S * 0.04);
    }),
  locker: (d) =>
    turned(d, d.front, (w, h) => {
      const { ctx, S } = d;
      box(ctx, -w * 0.42, -h / 2, w * 0.42, -h / 2 + S * 0.4, d.r < 0.5 ? '#56605e' : '#5e5a4c');
      for (let i = 0; i < 3; i++) line(ctx, -w * 0.2, -h / 2 + S * (0.1 + i * 0.07), w * 0.05, -h / 2 + S * (0.1 + i * 0.07), 'rgba(0,0,0,0.5)', 1);
      dot(ctx, w * 0.24, -h / 2 + S * 0.24, S * 0.04, '#b9b29a');
      line(ctx, 0, -h / 2, 0, -h / 2 + S * 0.4, 'rgba(0,0,0,0.4)', 1);
    }),
  head: (d) => {
    const { ctx, S } = d;
    shadow(d);
    body(d, '#8e9693', 0.05);
    const cells = d.cells.filter((c) => c.blocks);
    const a = cells[0];
    const b = cells[1] ?? cells[0];
    if (a) {
      const cx = d.x + (a.x + 0.5) * S;
      const cy = d.y + (a.y + 0.5) * S;
      ctx.fillStyle = '#d8dcd6';
      ctx.beginPath();
      ctx.ellipse(cx, cy, S * 0.26, S * 0.32, 0, 0, Math.PI * 2);
      ctx.fill();
      dot(ctx, cx, cy + S * 0.04, S * 0.14, '#6c8288');
    }
    if (b && b !== a) {
      const cx = d.x + (b.x + 0.5) * S;
      const cy = d.y + (b.y + 0.5) * S;
      box(ctx, cx - S * 0.32, cy - S * 0.3, cx + S * 0.32, cy + S * 0.3, '#c8ccc6');
      dot(ctx, cx, cy, S * 0.17, '#7a8c90');
      dot(ctx, cx, cy - S * 0.2, S * 0.04, '#999');
    }
  },
  cot: (d) => {
    const { ctx, S } = d;
    shadow(d);
    body(d, '#8d9290', 0.08);
    const k = S * 0.16;
    box(ctx, d.x + k, d.y + k, d.x + d.w * S - k, d.y + d.h * S - k, '#d9dcd6', 'rgba(0,0,0,0.25)');
    const along = d.w >= d.h;
    if (along) box(ctx, d.x + k * 1.4, d.y + S * 0.28, d.x + S * 0.6, d.y + S * 0.72, '#6f8a99', 'rgba(0,0,0,0.2)');
    else box(ctx, d.x + S * 0.28, d.y + k * 1.4, d.x + S * 0.72, d.y + S * 0.6, '#6f8a99', 'rgba(0,0,0,0.2)');
    const cx = d.x + (d.w * S) * 0.7;
    const cy = d.y + (d.h * S) * 0.5;
    ctx.fillStyle = 'rgba(190, 60, 50, 0.7)';
    ctx.fillRect(cx - S * 0.12, cy - S * 0.04, S * 0.24, S * 0.08);
    ctx.fillRect(cx - S * 0.04, cy - S * 0.12, S * 0.08, S * 0.24);
  },
  medCabinet: (d) =>
    turned(d, d.front, (w, h) => {
      const { ctx, S } = d;
      box(ctx, -w * 0.44, -h / 2, w * 0.44, -h / 2 + S * 0.46, '#d6d8d2');
      // Its open shelf: the stores in it (SPEC 8.7), and the red cross on the lid's edge.
      ctx.fillStyle = '#5a605e';
      ctx.fillRect(-w * 0.4, -h / 2 + S * 0.04, w * 0.8, S * 0.3);
      contents(d, w * 0.84, h, 2, 0.3);
      ctx.fillStyle = '#b8443a';
      ctx.fillRect(-S * 0.08, -h / 2 + S * 0.37, S * 0.16, S * 0.05);
      ctx.fillRect(-S * 0.025, -h / 2 + S * 0.34, S * 0.05, S * 0.11);
    }),
  counter: (d) =>
    turned(d, d.front, (w, h) => {
      const { ctx, S } = d;
      box(ctx, -w / 2 + 1, -h / 2 + 1, w / 2 - 1, h / 2 - S * 0.1, '#7d7464');
      ctx.fillStyle = 'rgba(0,0,0,0.25)';
      ctx.fillRect(-w / 2 + 1, h / 2 - S * 0.22, w - 2, S * 0.1);
      box(ctx, -w * 0.4, -h * 0.25, -w * 0.08, h * 0.12, '#a88a60', 'rgba(0,0,0,0.3)');
      dot(ctx, w * 0.15, -h * 0.05, S * 0.11, '#d0c8b4');
      dot(ctx, w * 0.15, -h * 0.05, S * 0.07, '#5a3a22');
      dot(ctx, w * 0.33, h * 0.05, S * 0.09, '#b8b0a0');
      contents(d, w, h, 2, 0.66);
    }),
  stove: (d) =>
    turned(d, d.front, (w, h) => {
      const { ctx, S } = d;
      box(ctx, -w / 2 + 1, -h / 2 + 1, w / 2 - 1, h / 2 - S * 0.08, '#6f706a');
      const n = Math.max(2, Math.round(w / S) * 2);
      for (let i = 0; i < n; i++) {
        const cx = -w / 2 + (w * (Math.floor(i / 2) + 0.5)) / (n / 2);
        const cy = i % 2 === 0 ? -h * 0.22 : h * 0.12;
        ring(ctx, cx, cy, S * 0.13, '#222', S * 0.05);
      }
      dot(ctx, -w / 2 + w * 0.25, -h * 0.22, S * 0.17, '#40403c');
      ring(ctx, -w / 2 + w * 0.25, -h * 0.22, S * 0.17, '#8a8a80', S * 0.03);
      for (let i = 0; i < 4; i++) dot(ctx, -w * 0.3 + (i * w * 0.6) / 3, h / 2 - S * 0.16, S * 0.04, '#1a1a1a');
    }),
  table: (d) => {
    const { ctx, S } = d;
    shadow(d);
    body(d, '#6a5038', 0.08);
    ctx.strokeStyle = 'rgba(0,0,0,0.22)';
    ctx.lineWidth = 1;
    for (let i = 1; i < d.w * 3; i++) {
      ctx.beginPath();
      ctx.moveTo(d.x + (i * S) / 3, d.y + S * 0.1);
      ctx.lineTo(d.x + (i * S) / 3, d.y + d.h * S - S * 0.1);
      ctx.stroke();
    }
    // Plates and cups where people sit, and a ring where a mug stood.
    for (const u of d.f.use) {
      const cx = Math.max(0.35, Math.min(d.w - 0.35, u.x + 0.5));
      const cy = Math.max(0.35, Math.min(d.h - 0.35, u.y + 0.5));
      dot(ctx, d.x + cx * S, d.y + cy * S, S * 0.15, '#cfc8b6');
      dot(ctx, d.x + cx * S, d.y + cy * S, S * 0.09, '#b8ae98');
      chair(ctx, d.x + (u.x + 0.5) * S, d.y + (u.y + 0.5) * S, S, u.facing);
    }
    ring(ctx, d.x + d.w * S * 0.55, d.y + d.h * S * 0.4, S * 0.09, 'rgba(40,20,10,0.5)', 1);
  },
  coldStore: (d) =>
    turned(d, d.front, (w, h) => {
      const { ctx, S } = d;
      box(ctx, -w / 2 + 1, -h / 2 + 1, w / 2 - 1, h / 2 - S * 0.06, '#b9c2c4');
      ctx.fillStyle = '#2c3436';
      ctx.fillRect(-w / 2 + S * 0.08, -h / 2 + S * 0.08, w - S * 0.16, S * 0.62);
      contents(d, w, h, 2, 0.62);
      ctx.fillStyle = 'rgba(200, 225, 240, 0.22)';
      ctx.fillRect(-w / 2 + S * 0.08, -h / 2 + S * 0.08, w - S * 0.16, S * 0.62);
      line(ctx, 0, -h / 2 + 2, 0, h / 2 - S * 0.1, 'rgba(0,0,0,0.35)', 1);
      for (const sx of [-1, 1]) box(ctx, sx * S * 0.12 - S * 0.04, h / 2 - S * 0.34, sx * S * 0.12 + S * 0.04, h / 2 - S * 0.14, '#555', '#222');
      ctx.fillStyle = 'rgba(160, 200, 230, 0.25)';
      ctx.fillRect(-w / 2 + 2, -h / 2 + 2, w - 4, h * 0.3);
    }),
  crane: (d) =>
    turned(d, d.front, (w, h) => {
      const { ctx, S } = d;
      box(ctx, -S * 0.3, -h / 2, S * 0.3, -h / 2 + S * 0.42, '#3a3c38');
      ctx.globalAlpha = 0.7;
      stripes(ctx, -S * 0.3, -h / 2 + S * 0.3, S * 0.6, S * 0.12, S);
      ctx.globalAlpha = 1;
      dot(ctx, -S * 0.12, -h / 2 + S * 0.16, S * 0.07, '#111');
      dot(ctx, S * 0.12, -h / 2 + S * 0.16, S * 0.07, P.RED);
      void w;
    }),
  bench: (d) =>
    turned(d, d.front, (w, h) => {
      const { ctx, S } = d;
      box(ctx, -w / 2 + 1, -h / 2, w / 2 - 1, -h / 2 + S * 0.46, '#6a5a40');
      box(ctx, -w / 2 + S * 0.12, -h / 2 + S * 0.06, -w / 2 + S * 0.36, -h / 2 + S * 0.24, '#555');
      line(ctx, -w * 0.05, -h / 2 + S * 0.15, w * 0.2, -h / 2 + S * 0.3, '#a9a9a0', S * 0.06);
      box(ctx, w * 0.25, -h / 2 + S * 0.08, w * 0.4, -h / 2 + S * 0.2, '#a33', '#311');
      dot(ctx, w * 0.05, -h / 2 + S * 0.34, S * 0.04, '#ccc');
      ctx.fillStyle = P.OIL;
      ctx.fillRect(-w * 0.1, -h / 2 + S * 0.32, S * 0.3, S * 0.1);
    }),
  racks: (d) => {
    shadow(d);
    body(d, '#2e302e', 0.04);
    turned(d, d.front, (w, h) => {
      const { ctx, S } = d;
      for (const y of [-h / 2 + S * 0.08, 0, h / 2 - S * 0.12]) line(ctx, -w / 2 + 2, y, w / 2 - 2, y, '#555a55', 1);
      contents(d, w, h, 2, 0.8);
    });
  },
  toolChest: (d) =>
    turned(d, d.front, (w, h) => {
      const { ctx, S } = d;
      box(ctx, -w * 0.38, -h / 2, w * 0.38, -h / 2 + S * 0.44, '#8a2e26');
      for (let i = 1; i < 4; i++) line(ctx, -w * 0.34, -h / 2 + S * 0.11 * i, w * 0.34, -h / 2 + S * 0.11 * i, 'rgba(0,0,0,0.5)', 1);
      for (let i = 0; i < 3; i++) line(ctx, -S * 0.08, -h / 2 + S * (0.06 + 0.11 * i), S * 0.08, -h / 2 + S * (0.06 + 0.11 * i), '#c8c0a8', 1);
    }),
  suits: (d) => {
    const { ctx, S } = d;
    shadow(d);
    body(d, '#3c4044', 0.04);
    let empty = d.empty ?? 0;
    for (const c of d.cells) {
      if (!c.blocks) continue;
      const cx = d.x + (c.x + 0.5) * S;
      const cy = d.y + (c.y + 0.5) * S;
      if (empty > 0) {
        // Its suit is out: a bare hook and the outline worn into the paint where it hangs.
        empty--;
        ctx.strokeStyle = 'rgba(0,0,0,0.35)';
        ctx.lineWidth = 1;
        ctx.strokeRect(cx - S * 0.26, cy - S * 0.1, S * 0.52, S * 0.46);
        line(ctx, cx, cy - S * 0.36, cx, cy - S * 0.2, '#8a8e90', Math.max(1, S * 0.06));
        line(ctx, c.x * S + d.x + 2, cy + S * 0.4, (c.x + 1) * S + d.x - 2, cy + S * 0.4, 'rgba(0,0,0,0.5)', 1);
        continue;
      }
      // A hanging suit: orange body, a helmet dome with a visor glint.
      box(ctx, cx - S * 0.26, cy - S * 0.1, cx + S * 0.26, cy + S * 0.36, rand3(d.seed, c.x, c.y, 74) < 0.7 ? '#b8662a' : '#a8a090', 'rgba(0,0,0,0.5)');
      dot(ctx, cx, cy - S * 0.16, S * 0.2, '#c8c4b8');
      dot(ctx, cx, cy - S * 0.14, S * 0.13, '#2b3a46');
      dot(ctx, cx - S * 0.05, cy - S * 0.19, S * 0.04, 'rgba(255,255,255,0.5)');
      line(ctx, c.x * S + d.x + 2, cy + S * 0.4, (c.x + 1) * S + d.x - 2, cy + S * 0.4, 'rgba(0,0,0,0.5)', 1);
    }
  },
  lock: (d) =>
    turned(d, d.front, (w, h) => {
      const { ctx, S } = d;
      box(ctx, -S * 0.24, -h / 2, S * 0.24, -h / 2 + S * 0.3, '#2c2f33');
      dot(ctx, -S * 0.1, -h / 2 + S * 0.15, S * 0.06, P.RED);
      dot(ctx, S * 0.1, -h / 2 + S * 0.15, S * 0.06, '#4c9a52');
      void w;
    }),
  hatch: (d) =>
    turned(d, d.front, (w, h) => {
      const { ctx, S } = d;
      box(ctx, -S * 0.22, -h / 2, S * 0.22, -h / 2 + S * 0.32, '#b39a3a');
      dot(ctx, 0, -h / 2 + S * 0.16, S * 0.1, P.RED);
      ring(ctx, 0, -h / 2 + S * 0.16, S * 0.1, '#311', 1);
      void w;
    }),
  tiedown: (d) => {
    const { ctx, S } = d;
    for (const c of d.cells) {
      const cx = d.x + (c.x + 0.5) * S;
      const cy = d.y + (c.y + 0.5) * S;
      ring(ctx, cx - S * 0.25, cy - S * 0.25, S * 0.08, '#a9a89a', S * 0.05);
      ring(ctx, cx + S * 0.25, cy + S * 0.25, S * 0.08, '#a9a89a', S * 0.05);
      line(ctx, cx - S * 0.25, cy - S * 0.18, cx + S * 0.2, cy + S * 0.25, 'rgba(200, 150, 60, 0.75)', S * 0.07);
    }
  },
  cargoHatch: (d) => {
    const { ctx, S } = d;
    const x0 = d.x + S * 0.08;
    const y0 = d.y + S * 0.08;
    const w = d.w * S - S * 0.16;
    const h = d.h * S - S * 0.16;
    ctx.globalAlpha = 0.75;
    stripes(ctx, x0, y0, w, h, S);
    ctx.globalAlpha = 1;
    box(ctx, x0 + S * 0.16, y0 + S * 0.16, x0 + w - S * 0.16, y0 + h - S * 0.16, '#4a4c48');
    line(ctx, x0 + w / 2, y0 + S * 0.16, x0 + w / 2, y0 + h - S * 0.16, 'rgba(0,0,0,0.6)', 1.5);
    for (const fx of [0.3, 0.7]) dot(ctx, x0 + w * fx, y0 + h / 2, S * 0.05, '#777');
  },
  sensorRack: (d) => {
    const { ctx, S } = d;
    shadow(d);
    body(d, '#23272a', 0.06);
    for (const c of d.cells) {
      if (!c.blocks) continue;
      for (let k = 0; k < 4; k++) {
        const y = d.y + c.y * S + S * (0.2 + k * 0.18);
        line(ctx, d.x + c.x * S + S * 0.14, y, d.x + (c.x + 1) * S - S * 0.14, y, '#3a4044', 1);
        lights(d, d.x + c.x * S + S * 0.2, y + S * 0.05, d.x + (c.x + 1) * S - S * 0.2, 3, c.x * 10 + k + c.y * 3);
      }
    }
  },
  gearWell: (d) => {
    const { ctx, S } = d;
    body(d, '#0e0f10', 0.04);
    const x0 = d.x + S * 0.05;
    const y0 = d.y + S * 0.05;
    const w = d.w * S - S * 0.1;
    const h = d.h * S - S * 0.1;
    ctx.globalAlpha = 0.6;
    stripes(ctx, x0, y0, w, S * 0.14, S);
    stripes(ctx, x0, y0 + h - S * 0.14, w, S * 0.14, S);
    ctx.globalAlpha = 1;
    // The gear folded in its well: a strut and a pair of wheels.
    const cx = d.x + (d.w * S) / 2;
    const cy = d.y + (d.h * S) / 2;
    line(ctx, cx, cy - h * 0.3, cx, cy + h * 0.1, '#6a6e68', S * 0.14);
    box(ctx, cx - w * 0.3, cy + h * 0.02, cx - w * 0.06, cy + h * 0.32, '#1c1c1c', '#000');
    box(ctx, cx + w * 0.06, cy + h * 0.02, cx + w * 0.3, cy + h * 0.32, '#1c1c1c', '#000');
  },
  scrubber: (d) => {
    const { ctx, S } = d;
    shadow(d);
    body(d, '#4f5652');
    const blocked = d.cells.filter((c) => c.blocks);
    blocked.forEach((c, i) => {
      const cx = d.x + (c.x + 0.5) * S;
      const cy = d.y + (c.y + 0.5) * S;
      if (i % 2 === 0) {
        dot(ctx, cx, cy, S * 0.36, '#2d3230');
        for (let k = 0; k < 4; k++) {
          const a = (k * Math.PI) / 4 + d.r;
          line(ctx, cx - Math.cos(a) * S * 0.32, cy - Math.sin(a) * S * 0.32, cx + Math.cos(a) * S * 0.32, cy + Math.sin(a) * S * 0.32, '#7d847f', S * 0.05);
        }
        dot(ctx, cx, cy, S * 0.08, '#555');
      } else {
        box(ctx, cx - S * 0.36, cy - S * 0.36, cx + S * 0.36, cy + S * 0.36, '#3a3f3c');
        for (let k = 0; k < 5; k++) line(ctx, cx - S * 0.3, cy - S * 0.28 + k * S * 0.14, cx + S * 0.3, cy - S * 0.28 + k * S * 0.14, '#5d635f', 1);
      }
    });
  },
  waterTank: (d) => {
    const { ctx, S } = d;
    shadow(d);
    for (const c of d.cells) {
      if (!c.blocks) continue;
      const cx = d.x + (c.x + 0.5) * S;
      const cy = d.y + (c.y + 0.5) * S;
      dot(ctx, cx, cy, S * 0.44, '#3e5560');
      dot(ctx, cx - S * 0.08, cy - S * 0.08, S * 0.3, '#4f6b78');
      ring(ctx, cx, cy, S * 0.44, '#1d2a30', 1.5);
      dot(ctx, cx, cy, S * 0.07, '#9aa');
    }
    line(ctx, d.x + S * 0.2, d.y + (d.h * S) / 2, d.x + d.w * S - S * 0.2, d.y + (d.h * S) / 2, '#2a2a28', S * 0.08);
  },
  airPlant: (d) => {
    const { ctx, S } = d;
    shadow(d);
    body(d, '#5a6058');
    const cx = d.x + (d.w * S) / 2;
    const cy = d.y + (d.h * S) / 2;
    dot(ctx, cx, cy, Math.min(d.w, d.h) * S * 0.4, '#2f3430');
    for (let k = 0; k < 6; k++) {
      const a = (k * Math.PI) / 3 + d.r;
      line(ctx, cx, cy, cx + Math.cos(a) * S * 0.36, cy + Math.sin(a) * S * 0.36, '#8a918a', S * 0.06);
    }
    line(ctx, d.x + S * 0.1, d.y + S * 0.2, d.x + d.w * S - S * 0.1, d.y + S * 0.2, '#7a6a4a', S * 0.08);
  },
  reactor: (d) => {
    const { ctx, S } = d;
    shadow(d);
    body(d, '#3f433f');
    // A squat armoured vessel: bolted flange, coolant pipes, one small dull port.
    const b = d.cells.filter((c) => c.blocks);
    const xs = b.map((c) => c.x);
    const ys = b.map((c) => c.y);
    const cx = d.x + ((Math.min(...xs) + Math.max(...xs) + 1) / 2) * S;
    const cy = d.y + ((Math.min(...ys) + Math.max(...ys) + 1) / 2) * S;
    const r = Math.min(Math.max(...xs) - Math.min(...xs) + 1, Math.max(...ys) - Math.min(...ys) + 1) * S * 0.42;
    dot(ctx, cx, cy, r, '#575c57');
    ring(ctx, cx, cy, r, '#2a2d2a', S * 0.08);
    for (let k = 0; k < 10; k++) {
      const a = (k * Math.PI * 2) / 10;
      dot(ctx, cx + Math.cos(a) * r * 0.82, cy + Math.sin(a) * r * 0.82, S * 0.04, '#9a9a90');
    }
    dot(ctx, cx, cy, r * 0.45, '#454a45');
    dot(ctx, cx + r * 0.15, cy - r * 0.1, r * 0.13, 'rgba(200, 140, 60, 0.55)');
    for (const side of [-1, 1]) line(ctx, cx + side * r * 0.9, cy, cx + side * (d.w * S) * 0.5, cy - side * S * 0.2, '#8a7a5a', S * 0.12);
  },
  board: (d) =>
    turned(d, d.front, (w, h) => {
      const { ctx, S } = d;
      box(ctx, -w / 2 + 1, -h / 2, w / 2 - 1, -h / 2 + S * 0.5, '#30332f');
      const n = Math.max(3, Math.round(w / S) * 3);
      for (let i = 0; i < n; i++) {
        const x = -w / 2 + (w * (i + 0.5)) / n;
        dot(ctx, x, -h / 2 + S * 0.18, S * 0.09, '#d8d0b8');
        line(ctx, x, -h / 2 + S * 0.18, x + S * 0.05, -h / 2 + S * 0.12, '#222', 1);
        box(ctx, x - S * 0.04, -h / 2 + S * 0.32, x + S * 0.04, -h / 2 + S * 0.44, i % 4 === 1 ? P.RED : '#9a948a', '#111');
      }
    }),
  pump: (d) =>
    turned(d, d.front, (w, h) => {
      // The cargo pumps: a casing against the bulkhead, a pipe through it for each square, a red wheel on each.
      const { ctx, S } = d;
      box(ctx, -w / 2 + 1, -h / 2, w / 2 - 1, -h / 2 + S * 0.6, P.MACHINE_DARK);
      const n = Math.max(1, Math.round(w / S));
      for (let i = 0; i < n; i++) {
        const x = -w / 2 + (w * (i + 0.5)) / n;
        line(ctx, x, -h / 2, x, -h / 2 + S * 0.6, '#8a7a5a', S * 0.16);
        ring(ctx, x, -h / 2 + S * 0.34, S * 0.17, P.RED, S * 0.06);
        dot(ctx, x, -h / 2 + S * 0.34, S * 0.05, '#1c1e1c');
      }
    }),
  winch: (d) => {
    // The towing winch (SPEC 8.9.1, the Mule): a bed, a drum wound with cable, a cheek at each end, a brake wheel.
    const { ctx, S } = d;
    shadow(d);
    body(d, P.MACHINE_DARK);
    const along = d.w >= d.h;
    const x0 = d.x + S * (along ? 0.22 : 0.24);
    const y0 = d.y + S * (along ? 0.24 : 0.22);
    const w = d.w * S - S * (along ? 0.44 : 0.48);
    const h = d.h * S - S * (along ? 0.48 : 0.44);
    box(ctx, x0, y0, x0 + w, y0 + h, '#6e6a5e');
    if (along) for (let x = x0 + S * 0.1; x < x0 + w - 1; x += S * 0.12) line(ctx, x, y0 + 1, x, y0 + h - 1, '#3c3a34', 1);
    else for (let y = y0 + S * 0.1; y < y0 + h - 1; y += S * 0.12) line(ctx, x0 + 1, y, x0 + w - 1, y, '#3c3a34', 1);
    const k = S * 0.08;
    if (along) {
      box(ctx, x0 - k, y0 - k, x0, y0 + h + k, P.MACHINE_LIGHT);
      box(ctx, x0 + w, y0 - k, x0 + w + k, y0 + h + k, P.MACHINE_LIGHT);
      ring(ctx, x0 + w + k / 2, y0 + h / 2, S * 0.12, P.RED, S * 0.05);
    } else {
      box(ctx, x0 - k, y0 - k, x0 + w + k, y0, P.MACHINE_LIGHT);
      box(ctx, x0 - k, y0 + h, x0 + w + k, y0 + h + k, P.MACHINE_LIGHT);
      ring(ctx, x0 + w / 2, y0 + h + k / 2, S * 0.12, P.RED, S * 0.05);
    }
  },
  drive: (d) => {
    const { ctx, S } = d;
    shadow(d);
    body(d, P.MACHINE_DARK);
    const x0 = d.x + S * 0.1;
    const y0 = d.y + S * 0.1;
    const w = d.w * S - S * 0.2;
    const h = d.h * S - S * 0.2;
    // Cooling ribs across it, a great drum, and the feed lines coming in from the front.
    for (let fx = x0 + S * 0.25; fx < x0 + w - S * 0.1; fx += S * 0.25) line(ctx, fx, y0 + S * 0.1, fx, y0 + h - S * 0.1, P.MACHINE_LIGHT, S * 0.05);
    dot(ctx, x0 + w / 2, y0 + h / 2, Math.min(w, h) * 0.38, P.MACHINE);
    ring(ctx, x0 + w / 2, y0 + h / 2, Math.min(w, h) * 0.38, '#1c1e1c', S * 0.08);
    dot(ctx, x0 + w / 2, y0 + h / 2, Math.min(w, h) * 0.2, '#262826');
    for (let k = 0; k < 8; k++) {
      const a = (k * Math.PI) / 4;
      dot(ctx, x0 + w / 2 + Math.cos(a) * Math.min(w, h) * 0.3, y0 + h / 2 + Math.sin(a) * Math.min(w, h) * 0.3, S * 0.04, '#999');
    }
    const [fx, fy] = DIR[d.front];
    for (const side of [-0.28, 0.28]) {
      const sx = x0 + w / 2 + (fy !== 0 ? side * w : 0);
      const sy = y0 + h / 2 + (fx !== 0 ? side * h : 0);
      line(ctx, sx, sy, sx + fx * (w / 2 + S * 0.1), sy + fy * (h / 2 + S * 0.1), '#8a7a5a', S * 0.14);
    }
  },

  heatShield: (d) => {
    const { ctx, S } = d;
    body(d, '#2a2622', 0.0);
    for (const c of d.cells) {
      for (let k = 0; k < 4; k++) {
        const v = rand3(d.seed, c.x * 4 + k, c.y, 75);
        const tx = d.x + c.x * S + (k % 2) * S * 0.5;
        const ty = d.y + c.y * S + Math.floor(k / 2) * S * 0.5;
        ctx.fillStyle = v < 0.25 ? '#3d2e24' : v < 0.6 ? '#2e2a27' : '#24211f';
        ctx.fillRect(tx + 1, ty + 1, S * 0.5 - 2, S * 0.5 - 2);
      }
    }
    // Scorched toward the outside edge.
    const [ox, oy] = DIR[d.front];
    const g = ctx.createLinearGradient(d.x + (d.w * S) / 2 - (ox * d.w * S) / 2, d.y + (d.h * S) / 2 - (oy * d.h * S) / 2, d.x + (d.w * S) / 2 + (ox * d.w * S) / 2, d.y + (d.h * S) / 2 + (oy * d.h * S) / 2);
    g.addColorStop(0, 'rgba(0,0,0,0)');
    g.addColorStop(1, 'rgba(90, 40, 15, 0.45)');
    ctx.fillStyle = g;
    for (const c of d.cells) ctx.fillRect(d.x + c.x * S, d.y + c.y * S, S, S);
  },
  thruster: (d) => {
    const { ctx, S } = d;
    body(d, '#4a4e52', 0.12);
    const [ox, oy] = DIR[d.front];
    for (const c of d.cells) {
      const cx = d.x + (c.x + 0.5) * S + ox * S * 0.2;
      const cy = d.y + (c.y + 0.5) * S + oy * S * 0.2;
      dot(ctx, cx, cy, S * 0.2, '#151617');
      ring(ctx, cx, cy, S * 0.2, '#7a6a5a', S * 0.05);
    }
  },
  liftEngine: (d) => {
    const { ctx, S } = d;
    body(d, '#3e4246', 0.06);
    const cx = d.x + (d.w * S) / 2;
    const cy = d.y + (d.h * S) / 2;
    const r = Math.min(d.w, d.h) * S * 0.42;
    dot(ctx, cx, cy, r, '#191b1c');
    ring(ctx, cx, cy, r, '#6a6e70', S * 0.08);
    for (let k = 0; k < 7; k++) {
      const a = (k * Math.PI * 2) / 7 + d.r * 2;
      ctx.strokeStyle = '#4a4e50';
      ctx.lineWidth = Math.max(1, S * 0.1);
      ctx.beginPath();
      ctx.moveTo(cx, cy);
      ctx.quadraticCurveTo(cx + Math.cos(a) * r * 0.6, cy + Math.sin(a) * r * 0.6, cx + Math.cos(a + 0.5) * r * 0.9, cy + Math.sin(a + 0.5) * r * 0.9);
      ctx.stroke();
    }
    dot(ctx, cx, cy, r * 0.2, '#5a5e60');
  },
  wing: (d) => {
    const { ctx, S } = d;
    // A stub wing: squares where the sketch has them, and where the leading edge steps out, a diagonal, so
    // it reads as swept. Lighter at the root, panel lines, a faded stripe along the leading edge.
    const [ox] = DIR[d.front];
    const has = (x: number, y: number) => d.cells.some((c) => c.x === x && c.y === y);
    const xs = d.cells.map((c) => c.x);
    const root = ox < 0 ? Math.max(...xs) + 1 : Math.min(...xs);
    const g = ctx.createLinearGradient(d.x + root * S, 0, d.x + (ox < 0 ? Math.min(...xs) : Math.max(...xs) + 1) * S, 0);
    g.addColorStop(0, '#50565b');
    g.addColorStop(1, '#34393d');
    ctx.fillStyle = g;
    ctx.strokeStyle = 'rgba(0,0,0,0.6)';
    ctx.lineWidth = 1;
    const shape = (c: { x: number; y: number }) => {
      const x0 = d.x + c.x * S;
      const y0 = d.y + c.y * S;
      ctx.beginPath();
      if (!has(c.x, c.y - 1) && !has(c.x + ox, c.y)) {
        // The leading edge: from the outer bottom corner up to the inner top corner.
        const inner = ox < 0 ? x0 + S : x0;
        const outer = ox < 0 ? x0 : x0 + S;
        ctx.moveTo(inner, y0);
        ctx.lineTo(inner, y0 + S);
        ctx.lineTo(outer, y0 + S);
      } else ctx.rect(x0, y0, S, S);
      ctx.closePath();
    };
    for (const c of d.cells) {
      shape(c);
      ctx.fill();
    }
    ctx.strokeStyle = 'rgba(0,0,0,0.28)';
    for (const c of d.cells) {
      shape(c);
      ctx.stroke();
      if (rand3(d.seed, c.x, c.y, 76) < 0.25 && (has(c.x, c.y - 1) || has(c.x + ox, c.y))) {
        ctx.fillStyle = 'rgba(120, 110, 90, 0.22)';
        ctx.fillRect(d.x + c.x * S + S * 0.2, d.y + c.y * S + S * 0.25, S * 0.55, S * 0.45);
      }
    }
    // The leading edge's stripe: along the top of each column.
    ctx.strokeStyle = 'rgba(200, 170, 70, 0.45)';
    ctx.lineWidth = Math.max(1.5, S * 0.12);
    ctx.beginPath();
    for (const c of d.cells) {
      if (has(c.x, c.y - 1)) continue;
      const x0 = d.x + c.x * S;
      const y0 = d.y + c.y * S;
      if (!has(c.x + ox, c.y)) {
        const inner = ox < 0 ? x0 + S : x0;
        const outer = ox < 0 ? x0 : x0 + S;
        ctx.moveTo(outer, y0 + S);
        ctx.lineTo(inner, y0);
      } else {
        ctx.moveTo(x0, y0 + S * 0.06);
        ctx.lineTo(x0 + S, y0 + S * 0.06);
      }
    }
    ctx.stroke();
  },
  elevon: (d) => {
    const { ctx, S } = d;
    body(d, '#383c40', 0.04);
    const y = d.y + S * 0.18;
    line(ctx, d.x + S * 0.05, y, d.x + d.w * S - S * 0.05, y, '#202224', S * 0.06);
    ctx.strokeStyle = 'rgba(255,255,255,0.08)';
    ctx.lineWidth = 1;
    for (let i = 0; i < d.w * 3; i++) {
      ctx.beginPath();
      ctx.moveTo(d.x + (i * S) / 3, d.y + S * 0.3);
      ctx.lineTo(d.x + (i * S) / 3 + S * 0.2, d.y + d.h * S - S * 0.1);
      ctx.stroke();
    }
  },
  fuelTank: (d) => {
    const { ctx, S } = d;
    const x0 = d.x + S * 0.1;
    const y0 = d.y + S * 0.08;
    const w = d.w * S - S * 0.2;
    const h = d.h * S - S * 0.16;
    const r = Math.min(w, h) / 2;
    ctx.fillStyle = '#6a5a3e';
    ctx.beginPath();
    ctx.roundRect(x0, y0, w, h, r);
    ctx.fill();
    ctx.strokeStyle = '#2a2418';
    ctx.lineWidth = 1.5;
    ctx.stroke();
    ctx.fillStyle = 'rgba(255, 230, 170, 0.15)';
    if (w > h) ctx.fillRect(x0 + r * 0.5, y0 + h * 0.2, w - r, h * 0.16);
    else ctx.fillRect(x0 + w * 0.2, y0 + r * 0.5, w * 0.16, h - r);
    // Straps, and a hazard band where the line goes in.
    const long = Math.max(d.w, d.h);
    for (let i = 1; i < long; i++) {
      if (w > h) line(ctx, x0 + i * S, y0, x0 + i * S, y0 + h, '#2a2418', S * 0.08);
      else line(ctx, x0, y0 + i * S, x0 + w, y0 + i * S, '#2a2418', S * 0.08);
    }
    ctx.globalAlpha = 0.6;
    if (w > h) stripes(ctx, x0 + w * 0.45, y0, S * 0.2, h, S);
    else stripes(ctx, x0, y0 + h * 0.45, w, S * 0.2, S);
    ctx.globalAlpha = 1;
    if (d.stock && 'fill' in d.stock) sightGlass(d, x0, y0, w, h, r, d.stock);
  },
  cargoTank: (d) => {
    // A cask lying on its side (SPEC 8.9.1, the Tun): steel, hooped, a dome where its line goes in.
    const { ctx, S } = d;
    const x0 = d.x + S * 0.12;
    const y0 = d.y + S * 0.12;
    const w = d.w * S - S * 0.24;
    const h = d.h * S - S * 0.24;
    const r = Math.min(w, h) * 0.42;
    ctx.fillStyle = '#56616a';
    ctx.beginPath();
    ctx.roundRect(x0, y0, w, h, r);
    ctx.fill();
    ctx.strokeStyle = '#1c2226';
    ctx.lineWidth = 1.5;
    ctx.stroke();
    ctx.fillStyle = 'rgba(220, 235, 245, 0.12)';
    if (w > h) ctx.fillRect(x0 + r * 0.6, y0 + h * 0.18, w - r * 1.2, h * 0.14);
    else ctx.fillRect(x0 + w * 0.18, y0 + r * 0.6, w * 0.14, h - r * 1.2);
    const long = Math.max(d.w, d.h);
    for (let i = 1; i < long; i++) {
      if (w > h) line(ctx, x0 + i * S - S * 0.12, y0 + 1, x0 + i * S - S * 0.12, y0 + h - 1, '#1c2226', S * 0.07);
      else line(ctx, x0 + 1, y0 + i * S - S * 0.12, x0 + w - 1, y0 + i * S - S * 0.12, '#1c2226', S * 0.07);
    }
    dot(ctx, x0 + w / 2, y0 + h / 2, Math.min(w, h) * 0.2, '#3a4349');
    ring(ctx, x0 + w / 2, y0 + h / 2, Math.min(w, h) * 0.2, '#1c2226', S * 0.06);
    dot(ctx, x0 + w / 2, y0 + h / 2, Math.min(w, h) * 0.07, '#8a7a5a');
    if (d.stock && 'fill' in d.stock) sightGlass(d, x0, y0, w, h, r, d.stock);
  },
  towHitch: (d) => {
    // The tow hitch: a yoke bolted to the stern, a jaw each side, and the eye the cable runs out through.
    const { ctx, S } = d;
    body(d, '#42474b', 0.1);
    for (const c of d.cells) if (c.blocks) ring(ctx, d.x + (c.x + 0.5) * S, d.y + (c.y + 0.5) * S, S * 0.12, '#1c1e1c', S * 0.05);
    dot(ctx, d.x + (d.w * S) / 2, d.y + S * 0.5, S * 0.22, '#8a7a5a');
    ring(ctx, d.x + (d.w * S) / 2, d.y + S * 0.5, S * 0.22, '#1c1e1c', S * 0.06);
  },
  hardpoint: (d) => {
    // A gun mount with no gun on it (SPEC 8.9.1): an armoured plate, the bolt ring, and the capped well.
    const { ctx, S } = d;
    body(d, '#3d4144', 0.05);
    const cx = d.x + (d.w * S) / 2;
    const cy = d.y + (d.h * S) / 2;
    const r = Math.min(d.w, d.h) * S * 0.4;
    ring(ctx, cx, cy, r, '#1c1e1c', S * 0.08);
    for (let k = 0; k < 8; k++) {
      const a = (k * Math.PI) / 4;
      dot(ctx, cx + Math.cos(a) * r, cy + Math.sin(a) * r, S * 0.05, '#8a8c88');
    }
    dot(ctx, cx, cy, r * 0.5, '#2a2d2f');
    ring(ctx, cx, cy, r * 0.5, '#55595c', S * 0.04);
  },
  radiator: (d) => {
    const { ctx, S } = d;
    body(d, '#2b2e31', 0.04);
    const x0 = d.x + S * 0.1;
    const y0 = d.y + S * 0.1;
    const w = d.w * S - S * 0.2;
    const h = d.h * S - S * 0.2;
    // Fins, pale with a faint heat stain toward the middle.
    const fins = Math.max(4, Math.round((w / S) * 4));
    for (let i = 0; i < fins; i++) {
      const fx = x0 + ((i + 0.5) * w) / fins;
      line(ctx, fx, y0, fx, y0 + h, i % 2 === 0 ? '#8d9294' : '#6e7476', S * 0.07);
    }
    const g = ctx.createRadialGradient(x0 + w / 2, y0 + h / 2, 1, x0 + w / 2, y0 + h / 2, Math.max(w, h) * 0.6);
    g.addColorStop(0, 'rgba(160, 90, 40, 0.28)');
    g.addColorStop(1, 'rgba(160, 90, 40, 0)');
    ctx.fillStyle = g;
    ctx.fillRect(x0, y0, w, h);
    line(ctx, x0, y0 + h * 0.5, x0 + w, y0 + h * 0.5, '#3a3d40', S * 0.1);
  },
  sensorMast: (d) => mast(d, true),
  commsMast: (d) => mast(d, false),
  beacon: (d) => {
    const { ctx, S } = d;
    const c = d.cells[0]!;
    const cx = d.x + (c.x + 0.5) * S;
    const cy = d.y + (c.y + 0.5) * S;
    box(ctx, cx - S * 0.26, cy - S * 0.26, cx + S * 0.26, cy + S * 0.26, '#4c5054');
    dot(ctx, cx, cy, S * 0.13, '#8a2a20');
    dot(ctx, cx, cy, S * 0.07, '#e06040');
  },
  derrick: (d) => {
    const { ctx, S } = d;
    const along = d.h >= d.w;
    const x0 = d.x + S * 0.2;
    const y0 = d.y + S * 0.1;
    const w = d.w * S - S * 0.4;
    const h = d.h * S - S * 0.2;
    // A lattice boom folded along the flank, with its hook at the end.
    ctx.strokeStyle = '#b39a3a';
    ctx.lineWidth = Math.max(1, S * 0.07);
    ctx.strokeRect(x0, y0, w, h);
    ctx.beginPath();
    const n = Math.max(2, Math.round((along ? h : w) / (S * 0.5)));
    for (let i = 0; i < n; i++) {
      if (along) {
        ctx.moveTo(x0, y0 + (i * h) / n);
        ctx.lineTo(x0 + w, y0 + ((i + 1) * h) / n);
      } else {
        ctx.moveTo(x0 + (i * w) / n, y0);
        ctx.lineTo(x0 + ((i + 1) * w) / n, y0 + h);
      }
    }
    ctx.stroke();
    const hx = along ? x0 + w / 2 : x0 + w;
    const hy = along ? y0 + h : y0 + h / 2;
    ring(ctx, hx, hy, S * 0.12, '#888', S * 0.05);
  },
  collar: (d) => {
    const { ctx, S } = d;
    body(d, '#3a3e42', 0.08);
    const cx = d.x + (d.w * S) / 2;
    const cy = d.y + (d.h * S) / 2;
    const r = Math.max(d.w, d.h) * S * 0.36;
    ring(ctx, cx, cy, r, '#7a7e80', S * 0.18);
    for (let k = 0; k < 8; k++) {
      const a = (k * Math.PI) / 4;
      dot(ctx, cx + Math.cos(a) * r, cy + Math.sin(a) * r, S * 0.05, '#c8c4b0');
    }
    dot(ctx, cx, cy, r * 0.55, '#1c1e20');
  },
  bell: (d) => {
    const { ctx, S } = d;
    // A nozzle flaring away from the hull: narrow throat at the hull, wide mouth outside.
    turned(d, d.front, (w, h) => {
      ctx.fillStyle = '#3c3a36';
      ctx.beginPath();
      ctx.moveTo(-w * 0.22, -h / 2);
      ctx.lineTo(w * 0.22, -h / 2);
      ctx.lineTo(w * 0.48, h / 2);
      ctx.lineTo(-w * 0.48, h / 2);
      ctx.closePath();
      ctx.fill();
      ctx.strokeStyle = '#1a1a18';
      ctx.lineWidth = 1.5;
      ctx.stroke();
      ctx.fillStyle = 'rgba(120, 60, 25, 0.5)';
      ctx.fillRect(-w * 0.46, h / 2 - S * 0.18, w * 0.92, S * 0.18);
      ctx.fillStyle = '#121212';
      ctx.fillRect(-w * 0.36, h / 2 - S * 0.12, w * 0.72, S * 0.1);
      void S;
    });
  },
};

function mast(d: Draw, dish: boolean): void {
  const { ctx, S } = d;
  const c = d.cells[0]!;
  const cx = d.x + (c.x + 0.5) * S;
  const cy = d.y + (c.y + 0.5) * S;
  dot(ctx, cx, cy, S * 0.18, '#4c5054');
  const [ox, oy] = DIR[d.front];
  line(ctx, cx, cy, cx + ox * S * 0.45, cy + oy * S * 0.45, '#8a8e90', S * 0.06);
  if (dish) {
    ctx.fillStyle = '#9a9e9c';
    ctx.beginPath();
    ctx.ellipse(cx + ox * S * 0.1, cy + oy * S * 0.1, S * 0.34, S * 0.2, Math.atan2(oy, ox) + Math.PI / 2, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = '#3a3e40';
    ctx.lineWidth = 1;
    ctx.stroke();
    dot(ctx, cx + ox * S * 0.1, cy + oy * S * 0.1, S * 0.05, '#333');
  } else {
    for (const k of [0.15, 0.3]) line(ctx, cx + ox * S * k - oy * S * 0.18, cy + oy * S * k - ox * S * 0.18, cx + ox * S * k + oy * S * 0.18, cy + oy * S * k + ox * S * 0.18, '#8a8e90', S * 0.04);
    dot(ctx, cx + ox * S * 0.45, cy + oy * S * 0.45, S * 0.05, '#d05040');
  }
}

export function stripes(ctx: Ctx, x: number, y: number, w: number, h: number, S: number): void {
  ctx.save();
  ctx.beginPath();
  ctx.rect(x, y, w, h);
  ctx.clip();
  ctx.fillStyle = P.HAZARD_A;
  ctx.fillRect(x, y, w, h);
  ctx.strokeStyle = P.HAZARD_B;
  ctx.lineWidth = S * 0.12;
  const step = S * 0.32;
  for (let i = -h; i < w + h; i += step) {
    ctx.beginPath();
    ctx.moveTo(x + i, y + h);
    ctx.lineTo(x + i + h, y);
    ctx.stroke();
  }
  ctx.restore();
}

/** Wear from state: scratches from worn down, rust from rough down, a crack when failing; one plate per repair. */
function drawWear(d: Draw): void {
  if (!d.band) return;
  const { ctx, S } = d;
  const blocked = d.cells.filter((c) => c.blocks);
  if (blocked.length === 0) return;
  const n = { good: 0, worn: 2, rough: 4, failing: 7, dead: 7 }[d.band];
  const seed = d.seed + d.f.x * 31 + d.f.y * 17;
  const at = (i: number, salt: number) => {
    const c = blocked[Math.floor(rand3(seed, i, salt, 63) * blocked.length)]!;
    return { x: d.x + (c.x + rand3(seed, i, salt, 64)) * S, y: d.y + (c.y + rand3(seed, i, salt, 65)) * S };
  };
  for (let i = 0; i < n * blocked.length; i++) {
    const p = at(i, 1);
    line(ctx, p.x, p.y, p.x + (rand3(seed, i, 3, 60) - 0.5) * S * 0.6, p.y + (rand3(seed, i, 4, 60) - 0.5) * S * 0.6, 'rgba(220, 210, 180, 0.3)', 1);
  }
  if (d.band === 'rough' || d.band === 'failing' || d.band === 'dead') {
    ctx.fillStyle = P.RUST;
    for (let i = 0; i < (n * blocked.length) / 2; i++) {
      const p = at(i, 5);
      ctx.beginPath();
      ctx.ellipse(p.x, p.y, S * 0.16, S * 0.09, rand3(seed, i, 7, 61) * 3, 0, Math.PI * 2);
      ctx.fill();
    }
  }
  if (d.band === 'failing' || d.band === 'dead') {
    const p = at(0, 9);
    ctx.strokeStyle = '#111';
    ctx.lineWidth = Math.max(1, S * 0.06);
    ctx.beginPath();
    ctx.moveTo(p.x - S * 0.3, p.y - S * 0.3);
    ctx.lineTo(p.x, p.y);
    ctx.lineTo(p.x - S * 0.05, p.y + S * 0.3);
    ctx.stroke();
  }
  // Her past's scars: a scorch where it burned or was struck, drawn as a ragged dark smudge.
  for (let i = 0; i < (d.scars ?? 0); i++) {
    const p = at(i, 23);
    const g = ctx.createRadialGradient(p.x, p.y, 0, p.x, p.y, S * 0.45);
    g.addColorStop(0, 'rgba(20, 16, 12, 0.55)');
    g.addColorStop(1, 'rgba(20, 16, 12, 0)');
    ctx.fillStyle = g;
    ctx.fillRect(p.x - S * 0.5, p.y - S * 0.5, S, S);
  }
  for (let i = 0; i < d.patches; i++) {
    const p = at(i, 11);
    const pw = S * 0.55;
    const ph = S * 0.4;
    box(ctx, p.x - pw / 2, p.y - ph / 2, p.x + pw / 2, p.y + ph / 2, P.PATCH, '#30353a');
    ctx.fillStyle = '#d0d4d0';
    for (const [rx, ry] of [[0.15, 0.2], [0.85, 0.2], [0.15, 0.8], [0.85, 0.8]] as const) ctx.fillRect(p.x - pw / 2 + pw * rx - 0.75, p.y - ph / 2 + ph * ry - 0.75, 1.5, 1.5);
  }
}

/**
 * A tank's sight glass (SPEC 8.7): a slit along it, amber to the fuel's level from the end nearest the hull,
 * ticked in quarters, and a red mark at a day's cruise.
 */
function sightGlass(d: Draw, x0: number, y0: number, w: number, h: number, r: number, g: { fill: number; mark: number; from: 'start' | 'end' }): void {
  const { ctx, S } = d;
  const long = w > h;
  const len = (long ? w : h) - r * 1.2;
  const k = Math.max(2, (long ? h : w) * 0.16);
  // Along the slit from 0 (the end it fills from) to len; across, at the far side from the gleam.
  const start = (long ? x0 : y0) + r * 0.6;
  const from = g.from === 'start' ? start : start + len;
  const dir = g.from === 'start' ? 1 : -1;
  const across = (long ? y0 + h * 0.62 : x0 + w * 0.62);
  const rect = (a: number, b: number, fill: string) => {
    const lo = Math.min(from + dir * a, from + dir * b);
    ctx.fillStyle = fill;
    if (long) ctx.fillRect(lo, across, Math.abs(b - a), k);
    else ctx.fillRect(across, lo, k, Math.abs(b - a));
  };
  rect(-1, len + 1, '#14110d');
  rect(0, len, '#2a2318');
  if (g.fill > 0) rect(0, len * g.fill, P.AMBER);
  for (let q = 1; q < 4; q++) rect((len * q) / 4 - 0.5, (len * q) / 4 + 0.5, 'rgba(10, 8, 6, 0.7)');
  if (g.mark > 0 && g.mark < 1) rect(len * g.mark - S * 0.04, len * g.mark + S * 0.04, P.RED);
}

/** What a fitting holds, in rows along its back (`depth` tiles deep), in its turned frame. */
function contents(d: Draw, w: number, h: number, rows: number, depth: number): void {
  if (!d.stock || !('items' in d.stock)) return;
  const { ctx, S } = d;
  const items = d.stock.items;
  const cols = Math.ceil(items.length / rows);
  const cw = (w - S * 0.16) / cols;
  const ch = (S * depth) / rows;
  const z = Math.min(cw, ch) * 0.94;
  items.forEach((it, i) => {
    if (!it) return;
    const cx = -w / 2 + S * 0.08 + ((i % cols) + 0.5) * cw;
    const cy = -h / 2 + S * 0.08 + (Math.floor(i / cols) + 0.5) * ch;
    dot(ctx, cx + z * 0.06, cy + z * 0.08, z * 0.52, 'rgba(0,0,0,0.45)');
    ITEM[it](ctx, cx, cy, z, rand3(d.seed, d.f.x * 8 + i, d.f.y, 75));
  });
}

/** One thing on a shelf, centred at (x, y), `z` across. */
/** A supply's look, drawn `z` across round (x, y); also a spare carried in hand. */
export const ITEM: Record<Item, (ctx: Ctx, x: number, y: number, z: number, r: number) => void> = {
  tin: (ctx, x, y, z, r) => {
    dot(ctx, x, y, z * 0.44, r < 0.5 ? '#d4d6cc' : '#cdb07a');
    ring(ctx, x, y, z * 0.44, r < 0.5 ? '#b0483a' : '#3f6a8e', Math.max(1, z * 0.12));
    ring(ctx, x, y, z * 0.24, 'rgba(0,0,0,0.3)', 1);
  },
  jar: (ctx, x, y, z, r) => {
    dot(ctx, x, y, z * 0.42, ['#c0582e', '#e0a838', '#88a03c'][Math.floor(r * 3)]!);
    ring(ctx, x, y, z * 0.42, '#efe8d2', Math.max(1, z * 0.12));
  },
  sack: (ctx, x, y, z, r) => {
    ctx.fillStyle = P.rgb([204, 178, 120], (r - 0.5) * 20);
    ctx.beginPath();
    ctx.ellipse(x, y, z * 0.48, z * 0.4, r, 0, Math.PI * 2);
    ctx.fill();
    dot(ctx, x, y - z * 0.3, z * 0.1, 'rgba(0,0,0,0.4)');
  },
  packet: (ctx, x, y, z, r) => {
    box(ctx, x - z * 0.46, y - z * 0.34, x + z * 0.46, y + z * 0.34, '#ece6d4', 'rgba(0,0,0,0.5)');
    ctx.fillStyle = r < 0.5 ? '#c4503e' : '#4a7aa4';
    ctx.fillRect(x - z * 0.45, y - z * 0.06, z * 0.9, z * 0.12);
  },
  greens: (ctx, x, y, z, r) => {
    for (let i = 0; i < 3; i++) dot(ctx, x + (i - 1) * z * 0.22, y + ((i + Math.floor(r * 3)) % 2) * z * 0.14 - z * 0.07, z * 0.24, i === 1 ? '#94c850' : '#6e9e3c');
  },
  carton: (ctx, x, y, z, r) => {
    box(ctx, x - z * 0.46, y - z * 0.46, x + z * 0.46, y + z * 0.46, P.rgb([186, 146, 94], (r - 0.5) * 16), 'rgba(0,0,0,0.55)');
    ctx.fillStyle = 'rgba(236, 220, 170, 0.7)';
    ctx.fillRect(x - z * 0.06, y - z * 0.46, z * 0.12, z * 0.92);
  },
  new: (ctx, x, y, z) => {
    box(ctx, x - z * 0.46, y - z * 0.4, x + z * 0.46, y + z * 0.4, '#86a6bc', '#1a1f24');
    ctx.fillStyle = '#f4f0e4';
    ctx.fillRect(x - z * 0.2, y - z * 0.12, z * 0.4, z * 0.24);
  },
  used: (ctx, x, y, z) => {
    box(ctx, x - z * 0.46, y - z * 0.4, x + z * 0.46, y + z * 0.4, '#b09a66', '#1f1a12');
    ctx.fillStyle = 'rgba(240, 230, 200, 0.75)';
    ctx.fillRect(x - z * 0.2, y - z * 0.12, z * 0.4, z * 0.24);
    line(ctx, x - z * 0.3, y + z * 0.26, x + z * 0.1, y + z * 0.02, 'rgba(0,0,0,0.5)', 1);
  },
  bottle: (ctx, x, y, z, r) => {
    dot(ctx, x, y, z * 0.38, r < 0.5 ? '#c87a2a' : '#e8e4d8');
    dot(ctx, x, y, z * 0.18, '#f4f0e4');
    ring(ctx, x, y, z * 0.38, 'rgba(0,0,0,0.5)', 1);
  },
  roll: (ctx, x, y, z) => {
    dot(ctx, x, y, z * 0.42, '#f2efe4');
    ring(ctx, x, y, z * 0.16, '#b8b2a0', Math.max(1, z * 0.1));
  },
  kit: (ctx, x, y, z) => {
    box(ctx, x - z * 0.44, y - z * 0.36, x + z * 0.44, y + z * 0.36, '#e8e6de', '#2a2a28');
    ctx.fillStyle = '#c4443a';
    ctx.fillRect(x - z * 0.22, y - z * 0.07, z * 0.44, z * 0.14);
    ctx.fillRect(x - z * 0.07, y - z * 0.22, z * 0.14, z * 0.44);
  },
  salvaged: (ctx, x, y, z) => {
    box(ctx, x - z * 0.46, y - z * 0.4, x + z * 0.46, y + z * 0.4, '#b0663c', '#1f120c');
    ctx.fillStyle = '#8a9a98';
    ctx.fillRect(x, y - z * 0.4, z * 0.46, z * 0.4);
  },
};

export function drawFixture(d: Draw): void {
  d.ctx.save();
  DRAW[d.f.kind](d);
  drawWear(d);
  d.ctx.restore();
}
