// The decks, drawn from the plan and the ship's state (SPEC 18.1): heavy bulkheads, scuffed plates, oil,
// faded hazard stripes, hand-painted labels, mismatched panels, warm lamps inside and cold dark outside.
// Wear is drawn from state: a rough part looks rough, a repair leaves a patch. This is the still layer,
// redrawn only when its key changes; people and alerts are drawn over it each frame (scene.ts).

import type { ComponentData, Facing, StationData, StationKind } from '../content/ships/format.ts';
import { say } from '../content/text/text.ts';
import { index, tileAt, type Plan, type TileKind } from '../sim/deck.ts';
import { band, part } from '../sim/ship.ts';
import type { ComponentState, GameState } from '../sim/state.ts';
import type { DeckLayout } from './layout.ts';
import { rand3, seedOf } from './noise.ts';
import * as P from './palette.ts';

type Ctx = CanvasRenderingContext2D;

/** What the still layer depends on: when this changes, redraw it. */
export function deckKey(s: GameState, layout: DeckLayout): string {
  const parts = s.ship.components.map((c) => `${c.id}:${band(c.condition)}:${c.patches}`).join(',');
  return `${layout.width}x${layout.height}@${layout.scale}/${layout.arrangement}/${s.ship.name}/${parts}`;
}

export function drawDecks(ctx: Ctx, plan: Plan, layout: DeckLayout, s: GameState): void {
  const seed = seedOf(s.ship.name);
  drawSpace(ctx, layout, seed);
  for (let d = 0; d < plan.decks; d++) drawDeck(ctx, plan, layout, s, d, seed);
}

function drawSpace(ctx: Ctx, layout: DeckLayout, seed: number): void {
  ctx.fillStyle = P.SPACE;
  ctx.fillRect(0, 0, layout.width, layout.height);
  ctx.fillStyle = P.SPACE_DUST;
  const n = Math.floor((layout.width * layout.height) / 9000);
  for (let i = 0; i < n; i++) {
    const x = rand3(seed, i, 0, 1) * layout.width;
    const y = rand3(seed, i, 0, 2) * layout.height;
    const r = rand3(seed, i, 0, 3) < 0.9 ? 0.6 : 1.1;
    ctx.globalAlpha = 0.25 + rand3(seed, i, 0, 4) * 0.5;
    ctx.fillRect(x, y, r, r);
  }
  ctx.globalAlpha = 1;
}

function kind(plan: Plan, d: number, x: number, y: number): TileKind {
  return tileAt(plan, { deck: d, x, y });
}

function touchesVoid(plan: Plan, d: number, x: number, y: number): boolean {
  for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) if (kind(plan, d, x + dx, y + dy) === 'void') return true;
  return false;
}

/** The room a door or a tile belongs to, for its floor colour. */
function roomKindNear(plan: Plan, d: number, x: number, y: number) {
  for (const [dx, dy] of [[0, 0], [0, 1], [0, -1], [1, 0], [-1, 0]] as const) {
    const t = kind(plan, d, x + dx, y + dy);
    if (t === 'void' || t === 'wall' || t === 'hatch') continue;
    const r = plan.roomOf[index(plan, { deck: d, x: x + dx, y: y + dy })]!;
    if (r >= 0) return plan.rooms[r]!.kind;
  }
  return 'corridor' as const;
}

function drawDeck(ctx: Ctx, plan: Plan, layout: DeckLayout, s: GameState, d: number, seed: number): void {
  const S = layout.scale;
  const o = layout.origins[d]!;
  const X = (x: number) => o.x + x * S;
  const Y = (y: number) => o.y + y * S;
  const salt = d * 1000;

  // The hull: plating a little proud of the outer bulkheads.
  ctx.fillStyle = P.HULL;
  for (let y = 0; y < plan.h; y++) {
    for (let x = 0; x < plan.w; x++) {
      if (kind(plan, d, x, y) === 'void') continue;
      ctx.fillRect(X(x) - S * 0.22, Y(y) - S * 0.22, S * 1.44, S * 1.44);
    }
  }

  // Floor plates.
  for (let y = 0; y < plan.h; y++) {
    for (let x = 0; x < plan.w; x++) {
      const t = kind(plan, d, x, y);
      if (t !== 'floor' && t !== 'door' && t !== 'ladder' && t !== 'lift') continue;
      const rk = roomKindNear(plan, d, x, y);
      const [base, alt] = P.FLOOR[rk];
      const odd = rand3(seed, x, y, salt + 1) < 0.1;
      const shade = (rand3(seed, x, y, salt + 2) - 0.5) * 14;
      ctx.fillStyle = P.rgb(odd ? alt! : base!, shade);
      ctx.fillRect(X(x), Y(y), S, S);
      ctx.strokeStyle = P.SEAM;
      ctx.lineWidth = 1;
      ctx.strokeRect(X(x) + 0.5, Y(y) + 0.5, S - 1, S - 1);
      if (rk === 'hold' || rk === 'engine') {
        ctx.strokeStyle = 'rgba(0,0,0,0.12)';
        for (let i = 1; i < 4; i++) {
          ctx.beginPath();
          ctx.moveTo(X(x) + (i * S) / 4, Y(y) + 2);
          ctx.lineTo(X(x) + (i * S) / 4, Y(y) + S - 2);
          ctx.stroke();
        }
      }
      if (S >= 12) {
        ctx.fillStyle = 'rgba(0,0,0,0.3)';
        for (const [cx, cy] of [[0.12, 0.12], [0.88, 0.12], [0.12, 0.88], [0.88, 0.88]] as const) {
          ctx.fillRect(X(x + cx) - 0.75, Y(y + cy) - 0.75, 1.5, 1.5);
        }
      }
      if (rand3(seed, x, y, salt + 3) < 0.35) {
        ctx.strokeStyle = P.SCUFF;
        ctx.beginPath();
        const sx = X(x) + rand3(seed, x, y, salt + 4) * S;
        const sy = Y(y) + rand3(seed, x, y, salt + 5) * S;
        ctx.moveTo(sx, sy);
        ctx.lineTo(sx + (rand3(seed, x, y, salt + 6) - 0.5) * S * 0.8, sy + (rand3(seed, x, y, salt + 7) - 0.5) * S * 0.4);
        ctx.stroke();
      }
      const oily = rk === 'engine' || rk === 'hold' || rk === 'workshop';
      if (rand3(seed, x, y, salt + 8) < (oily ? 0.22 : 0.04)) {
        ctx.fillStyle = P.OIL;
        ctx.beginPath();
        ctx.ellipse(
          X(x) + rand3(seed, x, y, salt + 9) * S,
          Y(y) + rand3(seed, x, y, salt + 10) * S,
          S * (0.15 + rand3(seed, x, y, salt + 11) * 0.35),
          S * (0.1 + rand3(seed, x, y, salt + 12) * 0.2),
          rand3(seed, x, y, salt + 13) * 3,
          0,
          Math.PI * 2,
        );
        ctx.fill();
      }
    }
  }

  // Lamp light, room by room.
  for (const room of plan.rooms) {
    if (room.deck !== d) continue;
    const cx = X(room.x + room.w / 2);
    const cy = Y(room.y + room.h / 2);
    const r = Math.max(room.w, room.h) * S * 0.75;
    const g = ctx.createRadialGradient(cx, cy, S * 0.3, cx, cy, r);
    g.addColorStop(0, P.LAMP);
    g.addColorStop(0.6, 'rgba(255, 196, 120, 0.05)');
    g.addColorStop(1, P.LAMP_EDGE);
    ctx.fillStyle = g;
    ctx.fillRect(X(room.x), Y(room.y), room.w * S, room.h * S);
  }

  // Hazard stripes round the drive and the ladders, faded.
  ctx.globalAlpha = 0.55;
  for (const c of plan.components) {
    if (c.id !== 'drive' || !c.at || c.at.deck !== d) continue;
    const m = S * 0.18;
    stripes(ctx, X(c.at.x) - m, Y(c.at.y) - m, c.at.w * S + 2 * m, m, S);
  }
  ctx.globalAlpha = 1;

  // Bulkheads, hatches, doors, ladders.
  for (let y = 0; y < plan.h; y++) {
    for (let x = 0; x < plan.w; x++) {
      const t = kind(plan, d, x, y);
      if (t === 'wall' || t === 'hatch') drawWall(ctx, plan, d, x, y, X(x), Y(y), S, seed, t === 'hatch');
      else if (t === 'door') drawDoor(ctx, plan, d, x, y, X(x), Y(y), S);
      else if (t === 'ladder' || t === 'lift') drawLadder(ctx, X(x), Y(y), S);
    }
  }

  // Painted room names.
  for (const room of plan.rooms) {
    if (room.deck !== d || room.kind === 'corridor') continue;
    paintLabel(ctx, say(`room.${room.kind}`), X(room.x + room.w / 2), Y(room.y + room.h - 0.75), room.w * S * 0.86, S, rand3(seed, room.x, room.y, salt + 20));
  }

  // Stations and components.
  for (const st of plan.stations) if (st.deck === d) drawStation(ctx, st, X(st.x), Y(st.y), S, seed);
  for (const c of plan.components) {
    if (!c.at || c.at.deck !== d) continue;
    drawComponent(ctx, c, part(s, c.id), X(c.at.x), Y(c.at.y), c.at.w * S, c.at.h * S, S, seed);
  }

  // The deck's name above it.
  ctx.fillStyle = P.PAINT;
  ctx.font = `${Math.max(10, Math.round(S * 0.8))}px ${P.STENCIL}`;
  ctx.textBaseline = 'bottom';
  ctx.textAlign = 'center';
  ctx.fillText(say(`deck.${plan.deckIds[d]}`).toUpperCase(), X(plan.w / 2), Y(layout.top) - S * 0.45);
}

function stripes(ctx: Ctx, x: number, y: number, w: number, h: number, S: number): void {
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

function drawWall(ctx: Ctx, plan: Plan, d: number, x: number, y: number, px: number, py: number, S: number, seed: number, hatch: boolean): void {
  const outer = touchesVoid(plan, d, x, y);
  ctx.fillStyle = outer ? P.WALL_DARK : P.WALL;
  ctx.fillRect(px, py, S, S);
  // Bevels where the bulkhead meets an open tile.
  const open = (dx: number, dy: number) => {
    const t = kind(plan, d, x + dx, y + dy);
    return t !== 'wall' && t !== 'void' && t !== 'hatch';
  };
  ctx.fillStyle = P.WALL_LIGHT;
  if (open(0, 1)) ctx.fillRect(px, py + S - S * 0.12, S, S * 0.12);
  if (open(1, 0)) ctx.fillRect(px + S - S * 0.12, py, S * 0.12, S);
  ctx.fillStyle = 'rgba(0,0,0,0.35)';
  if (open(0, -1)) ctx.fillRect(px, py, S, S * 0.1);
  if (open(-1, 0)) ctx.fillRect(px, py, S * 0.1, S);
  if (outer && S >= 10) {
    ctx.fillStyle = P.RIVET;
    ctx.fillRect(px + S * 0.5 - 1, py + S * 0.5 - 1, 2, 2);
  }
  // A mismatched plate where something was replaced.
  if (!outer && rand3(seed, x, y, d * 1000 + 30) < 0.12) {
    ctx.fillStyle = 'rgba(110, 100, 80, 0.35)';
    ctx.fillRect(px + S * 0.15, py + S * 0.15, S * 0.7, S * 0.7);
  }
  // The bridge's windows: cold glass in its outer plating.
  const r = [[0, 1], [1, 0], [-1, 0], [0, -1]]
    .map(([dx, dy]) => plan.roomOf[index(plan, { deck: d, x: x + dx!, y: y + dy! })] ?? -1)
    .find((ri) => ri >= 0 && plan.rooms[ri]!.kind === 'bridge');
  if (outer && r !== undefined && !hatch) {
    ctx.fillStyle = '#1d3346';
    ctx.fillRect(px + S * 0.25, py + S * 0.25, S * 0.5, S * 0.5);
    ctx.fillStyle = 'rgba(160, 200, 230, 0.25)';
    ctx.fillRect(px + S * 0.28, py + S * 0.28, S * 0.15, S * 0.44);
  }
  if (hatch) {
    ctx.fillStyle = '#3e4246';
    ctx.fillRect(px + S * 0.1, py + S * 0.05, S * 0.8, S * 0.9);
    ctx.globalAlpha = 0.6;
    stripes(ctx, px + S * 0.1, py + S * 0.05, S * 0.8, S * 0.16, S);
    stripes(ctx, px + S * 0.1, py + S * 0.79, S * 0.8, S * 0.16, S);
    ctx.globalAlpha = 1;
    ctx.strokeStyle = '#15171a';
    ctx.strokeRect(px + S * 0.1 + 0.5, py + S * 0.05 + 0.5, S * 0.8 - 1, S * 0.9 - 1);
  }
}

function drawDoor(ctx: Ctx, plan: Plan, d: number, x: number, y: number, px: number, py: number, S: number): void {
  const solid = (dx: number, dy: number) => kind(plan, d, x + dx, y + dy) === 'wall';
  const across = solid(-1, 0) && solid(1, 0); // a passage running north-south: jambs left and right
  ctx.fillStyle = P.WALL_LIGHT;
  const j = S * 0.16;
  if (across) {
    ctx.fillRect(px, py, j, S);
    ctx.fillRect(px + S - j, py, j, S);
  } else {
    ctx.fillRect(px, py, S, j);
    ctx.fillRect(px, py + S - j, S, j);
  }
  ctx.globalAlpha = 0.5;
  if (across) {
    stripes(ctx, px + j, py + S * 0.44, S - 2 * j, S * 0.12, S);
  } else {
    stripes(ctx, px + S * 0.44, py + j, S * 0.12, S - 2 * j, S);
  }
  ctx.globalAlpha = 1;
}

function drawLadder(ctx: Ctx, px: number, py: number, S: number): void {
  ctx.globalAlpha = 0.6;
  stripes(ctx, px + S * 0.04, py + S * 0.04, S * 0.92, S * 0.92, S);
  ctx.globalAlpha = 1;
  ctx.fillStyle = '#0e1012';
  ctx.fillRect(px + S * 0.16, py + S * 0.16, S * 0.68, S * 0.68);
  ctx.strokeStyle = '#8b8f8a';
  ctx.lineWidth = Math.max(1, S * 0.06);
  ctx.beginPath();
  ctx.moveTo(px + S * 0.3, py + S * 0.18);
  ctx.lineTo(px + S * 0.3, py + S * 0.82);
  ctx.moveTo(px + S * 0.7, py + S * 0.18);
  ctx.lineTo(px + S * 0.7, py + S * 0.82);
  for (let i = 0; i < 3; i++) {
    const ry = py + S * (0.3 + i * 0.2);
    ctx.moveTo(px + S * 0.3, ry);
    ctx.lineTo(px + S * 0.7, ry);
  }
  ctx.stroke();
}

function paintLabel(ctx: Ctx, text: string, cx: number, cy: number, maxW: number, S: number, wobble: number): void {
  let size = Math.round(S * 0.62);
  ctx.font = `${size}px ${P.STENCIL}`;
  const label = text.toUpperCase();
  while (size > 7 && ctx.measureText(label).width > maxW) {
    size--;
    ctx.font = `${size}px ${P.STENCIL}`;
  }
  if (ctx.measureText(label).width > maxW) return;
  ctx.save();
  ctx.translate(cx, cy);
  ctx.rotate((wobble - 0.5) * 0.06);
  ctx.fillStyle = P.PAINT;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(label, 0, 0);
  ctx.restore();
}

const TURN: Record<Facing, number> = { n: 0, e: Math.PI / 2, s: Math.PI, w: -Math.PI / 2 };

/** A station's furniture, drawn against its facing side: in local units, the tile is -0.5..0.5 and "up" is the facing. */
function drawStation(ctx: Ctx, st: StationData, px: number, py: number, S: number, seed: number): void {
  ctx.save();
  ctx.translate(px + S / 2, py + S / 2);
  ctx.rotate(TURN[st.facing]);
  ctx.scale(S, S);
  ctx.lineWidth = 1 / S;
  FURNITURE[st.kind](ctx, rand3(seed, st.x, st.y, st.deck + 40));
  ctx.restore();
}

function box(ctx: Ctx, x0: number, y0: number, x1: number, y1: number, fill: string, edge = 'rgba(0,0,0,0.5)'): void {
  ctx.fillStyle = fill;
  ctx.fillRect(x0, y0, x1 - x0, y1 - y0);
  ctx.strokeStyle = edge;
  ctx.strokeRect(x0, y0, x1 - x0, y1 - y0);
}

function dot(ctx: Ctx, x: number, y: number, r: number, fill: string): void {
  ctx.fillStyle = fill;
  ctx.beginPath();
  ctx.arc(x, y, r, 0, Math.PI * 2);
  ctx.fill();
}

const BLANKETS = ['#5b6b4e', '#6b4f45', '#46586b', '#7a6a45', '#5a4a66'];

const FURNITURE: Record<StationKind, (ctx: Ctx, r: number) => void> = {
  helm: (ctx) => {
    box(ctx, -0.46, -0.5, 0.46, -0.2, '#2a2e31');
    box(ctx, -0.36, -0.46, 0.36, -0.3, P.SCREEN_DIM);
    dot(ctx, 0, 0.12, 0.22, '#5a3b2a');
    dot(ctx, 0, 0.12, 0.14, '#6e4a35');
  },
  console: (ctx) => {
    box(ctx, -0.46, -0.5, 0.46, -0.24, '#2b2f30');
    box(ctx, -0.38, -0.46, -0.04, -0.3, P.SCREEN_DIM);
    box(ctx, 0.04, -0.46, 0.38, -0.3, '#4b3a26');
    dot(ctx, 0, 0.14, 0.17, '#4f3a2c');
  },
  engine: (ctx) => {
    box(ctx, -0.46, -0.5, 0.46, -0.22, '#30332f');
    for (const x of [-0.27, 0, 0.27]) {
      dot(ctx, x, -0.36, 0.1, '#d8d0b8');
      ctx.strokeStyle = '#222';
      ctx.beginPath();
      ctx.moveTo(x, -0.36);
      ctx.lineTo(x + 0.06, -0.42);
      ctx.stroke();
    }
  },
  tiedown: (ctx) => {
    for (const x of [-0.3, 0.3]) {
      ctx.strokeStyle = '#a9a89a';
      ctx.lineWidth = 0.05;
      ctx.beginPath();
      ctx.arc(x, -0.42, 0.07, 0, Math.PI * 2);
      ctx.stroke();
    }
    ctx.strokeStyle = 'rgba(200, 150, 60, 0.7)';
    ctx.lineWidth = 0.06;
    ctx.beginPath();
    ctx.moveTo(-0.3, -0.36);
    ctx.lineTo(-0.1, 0.45);
    ctx.moveTo(0.3, -0.36);
    ctx.lineTo(0.1, 0.45);
    ctx.stroke();
  },
  hatch: (ctx) => {
    box(ctx, -0.2, -0.5, 0.2, -0.3, '#3a3d40');
    box(ctx, -0.04, -0.45, 0.04, -0.18, P.RED);
  },
  stove: (ctx) => {
    box(ctx, -0.44, -0.5, 0.44, -0.12, '#6f706a');
    ctx.strokeStyle = '#222';
    ctx.lineWidth = 0.04;
    for (const [x, y] of [[-0.2, -0.38], [0.2, -0.38], [-0.2, -0.22], [0.2, -0.22]] as const) {
      ctx.beginPath();
      ctx.arc(x, y, 0.07, 0, Math.PI * 2);
      ctx.stroke();
    }
  },
  berth: (ctx, r) => {
    box(ctx, -0.5, -0.5, 0.5, 0.06, '#3b3530');
    box(ctx, -0.46, -0.46, 0.46, 0.02, BLANKETS[Math.floor(r * BLANKETS.length)]!);
    box(ctx, -0.42, -0.44, -0.12, -0.3, '#cfc6b0');
  },
  desk: (ctx) => {
    box(ctx, -0.46, -0.5, 0.46, -0.1, '#5e4630');
    ctx.save();
    ctx.rotate(0.12);
    box(ctx, -0.3, -0.44, -0.02, -0.2, '#ddd5bf', 'rgba(0,0,0,0.2)');
    ctx.restore();
    box(ctx, 0.08, -0.4, 0.3, -0.24, '#c9c0a8', 'rgba(0,0,0,0.2)');
    dot(ctx, 0, 0.16, 0.17, '#4f3a2c');
  },
  cot: (ctx) => {
    box(ctx, -0.42, -0.5, 0.42, 0.3, '#8d9290');
    box(ctx, -0.38, -0.46, 0.38, 0.26, '#d9dcd6');
    box(ctx, -0.38, 0.02, 0.38, 0.26, '#6f8a99');
  },
  bench: (ctx) => {
    box(ctx, -0.48, -0.5, 0.48, -0.1, '#6a5a40');
    box(ctx, -0.36, -0.46, -0.16, -0.3, '#555');
    box(ctx, 0.04, -0.42, 0.36, -0.36, '#999');
    box(ctx, 0.12, -0.3, 0.3, -0.24, '#a33');
  },
  lock: (ctx) => {
    box(ctx, -0.22, -0.5, 0.22, -0.26, '#2c2f33');
    dot(ctx, -0.1, -0.38, 0.05, P.RED);
    dot(ctx, 0.1, -0.38, 0.05, '#4c9a52');
  },
};

function drawComponent(ctx: Ctx, c: ComponentData, st: ComponentState, x: number, y: number, w: number, h: number, S: number, seed: number): void {
  const b = band(st.condition);
  ctx.save();
  ctx.fillStyle = 'rgba(0,0,0,0.4)';
  ctx.fillRect(x + S * 0.08, y + S * 0.1, w, h);
  switch (c.id) {
    case 'drive': {
      box(ctx, x + 1, y + 1, x + w - 1, y + h - 1, P.MACHINE_DARK);
      ctx.strokeStyle = P.MACHINE_LIGHT;
      ctx.lineWidth = Math.max(1, S * 0.05);
      for (let fx = x + S * 0.3; fx < x + w - S * 0.2; fx += S * 0.25) {
        ctx.beginPath();
        ctx.moveTo(fx, y + S * 0.2);
        ctx.lineTo(fx, y + h - S * 0.2);
        ctx.stroke();
      }
      dot(ctx, x + w / 2, y + h / 2, Math.min(w, h) * 0.34, P.MACHINE);
      dot(ctx, x + w / 2, y + h / 2, Math.min(w, h) * 0.2, '#262826');
      ctx.strokeStyle = '#8a7a5a';
      ctx.lineWidth = S * 0.14;
      ctx.beginPath();
      ctx.moveTo(x + w * 0.25, y);
      ctx.lineTo(x + w * 0.25, y + h * 0.3);
      ctx.moveTo(x + w * 0.75, y);
      ctx.lineTo(x + w * 0.75, y + h * 0.3);
      ctx.stroke();
      break;
    }
    case 'reactor': {
      box(ctx, x + 1, y + 1, x + w - 1, y + h - 1, P.MACHINE);
      const g = ctx.createRadialGradient(x + w / 2, y + h / 2, 1, x + w / 2, y + h / 2, h * 0.45);
      g.addColorStop(0, 'rgba(255, 190, 90, 0.75)');
      g.addColorStop(1, 'rgba(80, 60, 30, 0.9)');
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.arc(x + w / 2, y + h / 2, h * 0.38, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#222';
      for (const [bx, by] of [[0.1, 0.15], [0.9, 0.15], [0.1, 0.85], [0.9, 0.85]] as const) ctx.fillRect(x + w * bx - 1, y + h * by - 1, 2, 2);
      break;
    }
    case 'lifeSupport': {
      box(ctx, x + 1, y + 1, x + w - 1, y + h - 1, '#4f5652');
      for (const fy of [0.3, 0.72]) {
        dot(ctx, x + w * 0.38, y + h * fy, S * 0.42, '#2d3230');
        ctx.strokeStyle = '#7d847f';
        ctx.lineWidth = Math.max(1, S * 0.06);
        for (let k = 0; k < 4; k++) {
          const a = (k * Math.PI) / 4;
          ctx.beginPath();
          ctx.moveTo(x + w * 0.38 - Math.cos(a) * S * 0.38, y + h * fy - Math.sin(a) * S * 0.38);
          ctx.lineTo(x + w * 0.38 + Math.cos(a) * S * 0.38, y + h * fy + Math.sin(a) * S * 0.38);
          ctx.stroke();
        }
      }
      box(ctx, x + w * 0.74, y + S * 0.2, x + w - S * 0.15, y + h - S * 0.2, '#3a3f3c');
      break;
    }
    case 'cargoGear': {
      box(ctx, x + 1, y + 1, x + w - 1, y + h - 1, '#5a5444');
      box(ctx, x + w * 0.15, y + h * 0.3, x + w * 0.85, y + h * 0.7, '#8a7a50');
      ctx.strokeStyle = '#2a2a26';
      for (let k = 1; k < 6; k++) {
        ctx.beginPath();
        ctx.moveTo(x + w * (0.15 + k * 0.117), y + h * 0.3);
        ctx.lineTo(x + w * (0.15 + k * 0.117), y + h * 0.7);
        ctx.stroke();
      }
      break;
    }
    case 'helm':
    case 'sensors':
    case 'comms': {
      box(ctx, x + 1, y + 1, x + w - 1, y + h - 1, '#25292c');
      const lights = c.id === 'helm' ? 6 : 4;
      for (let k = 0; k < lights; k++) {
        const lx = x + S * (0.2 + (k % 3) * 0.3);
        const ly = y + S * (0.3 + Math.floor(k / 3) * 0.35);
        dot(ctx, lx, ly, S * 0.06, rand3(seed, k, c.id.length, 50) < 0.7 ? P.SCREEN : P.AMBER);
      }
      break;
    }
    case 'hull':
      break;
  }
  drawWear(ctx, b, st.patches, x, y, w, h, S, seed + c.id.length * 7);
  ctx.restore();
}

/** Wear from state: scratches from worn down, rust from rough down, a crack when failing; one plate per repair. */
function drawWear(ctx: Ctx, b: string, patches: number, x: number, y: number, w: number, h: number, S: number, seed: number): void {
  const n = { good: 0, worn: 3, rough: 7, failing: 12, dead: 12 }[b] ?? 0;
  ctx.strokeStyle = 'rgba(220, 210, 180, 0.35)';
  ctx.lineWidth = 1;
  for (let i = 0; i < n; i++) {
    const sx = x + rand3(seed, i, 1, 60) * w;
    const sy = y + rand3(seed, i, 2, 60) * h;
    ctx.beginPath();
    ctx.moveTo(sx, sy);
    ctx.lineTo(sx + (rand3(seed, i, 3, 60) - 0.5) * S * 0.7, sy + (rand3(seed, i, 4, 60) - 0.5) * S * 0.7);
    ctx.stroke();
  }
  if (b === 'rough' || b === 'failing' || b === 'dead') {
    ctx.fillStyle = P.RUST;
    for (let i = 0; i < n / 2; i++) {
      ctx.beginPath();
      ctx.ellipse(x + rand3(seed, i, 5, 61) * w, y + rand3(seed, i, 6, 61) * h, S * 0.18, S * 0.1, rand3(seed, i, 7, 61) * 3, 0, Math.PI * 2);
      ctx.fill();
    }
  }
  if (b === 'failing' || b === 'dead') {
    ctx.strokeStyle = '#111';
    ctx.lineWidth = Math.max(1, S * 0.06);
    ctx.beginPath();
    ctx.moveTo(x + w * 0.2, y + h * 0.2);
    ctx.lineTo(x + w * 0.45, y + h * 0.5);
    ctx.lineTo(x + w * 0.4, y + h * 0.8);
    ctx.stroke();
  }
  for (let i = 0; i < patches; i++) {
    const pw = Math.min(w * 0.5, S * 0.8);
    const ph = Math.min(h * 0.5, S * 0.55);
    const px = x + rand3(seed, i, 8, 62) * (w - pw);
    const py = y + rand3(seed, i, 9, 62) * (h - ph);
    box(ctx, px, py, px + pw, py + ph, P.PATCH, '#30353a');
    ctx.fillStyle = '#d0d4d0';
    for (const [rx, ry] of [[0.15, 0.2], [0.85, 0.2], [0.15, 0.8], [0.85, 0.8]] as const) ctx.fillRect(px + pw * rx - 0.75, py + ph * ry - 0.75, 1.5, 1.5);
  }
}
