// What is outside her at a berth or alongside (SPEC 4.2, 8.2, 10.7), drawn each frame over the decks: at a station's
// dock, a boarding tube from the docking collar out to the station (off the edge of the view), clicked to go ashore
// through the lock; down on a world, the hold's cargo doors open as ramps onto the pad, clicked to go ashore that
// way; a ship alongside under way (a patrol, pirates, collectors), her class's plan from above mated to the collar,
// sliding in when she comes. The pad itself is the still layer's ground (deck.ts `drawGround`). Shapes, not only colour (SPEC 18.1).

import type { Facing, FixtureData } from '../content/ships/format.ts';
import { holdDoors, landed } from '../sim/commands.ts';
import { fixtureBox, index, inside, type Plan } from '../sim/deck.ts';
import { getPlan } from '../sim/plans.ts';
import type { GameState, Node } from '../sim/state.ts';
import { outwardOf } from './fixtures.ts';
import type { DeckLayout } from './layout.ts';
import * as P from './palette.ts';

type Ctx = CanvasRenderingContext2D;

const DIR: Record<Facing, [number, number]> = { n: [0, -1], e: [1, 0], s: [0, 1], w: [-1, 0] };

/** Something outside to click: the tube (ashore by the lock) or a ramp (ashore by the hold), as a box in pixels. */
interface BerthHit {
  way: 'lock' | 'hold';
  x: number;
  y: number;
  w: number;
  h: number;
}

function collar(plan: Plan): FixtureData | null {
  return plan.fixtures.find((f) => f.kind === 'collar') ?? null;
}

/** The collar's mouth in pixels and the way out from it. */
function collarMouth(plan: Plan, layout: DeckLayout): { x: number; y: number; d: Facing } | null {
  const f = collar(plan);
  if (!f) return null;
  const b = fixtureBox(f);
  const o = layout.origins[f.deck]!;
  const S = layout.scale;
  const d = outwardOf(plan, f);
  const [dx, dy] = DIR[d];
  return { x: o.x + (b.x + b.w / 2 + (dx * b.w) / 2) * S, y: o.y + (b.y + b.h / 2 + (dy * b.h) / 2) * S, d };
}

/** The tube's box: from the collar's mouth to the edge of the view, a tile wide. */
function tubeBox(plan: Plan, layout: DeckLayout): BerthHit | null {
  const m = collarMouth(plan, layout);
  if (!m) return null;
  const S = layout.scale;
  const half = S * 0.4;
  if (m.d === 'e') return { way: 'lock', x: m.x, y: m.y - half, w: Math.max(0, layout.width - m.x), h: half * 2 };
  if (m.d === 'w') return { way: 'lock', x: 0, y: m.y - half, w: Math.max(0, m.x), h: half * 2 };
  if (m.d === 's') return { way: 'lock', x: m.x - half, y: m.y, w: half * 2, h: Math.max(0, layout.height - m.y) };
  return { way: 'lock', x: m.x - half, y: 0, w: half * 2, h: Math.max(0, m.y) };
}

/** The hold's cargo doors in the hull (a hatch tile with space outside and a hold inside), each with its way out. */
function cargoDoors(plan: Plan): { at: Node; d: Facing }[] {
  const out: { at: Node; d: Facing }[] = [];
  for (let deck = 0; deck < plan.decks; deck++) {
    for (let y = 0; y < plan.h; y++) {
      for (let x = 0; x < plan.w; x++) {
        const n = { deck, x, y };
        if (plan.tiles[index(plan, n)] !== 'hatch' || plan.lockHatch[index(plan, n)]) continue;
        for (const d of ['n', 'e', 's', 'w'] as Facing[]) {
          const [dx, dy] = DIR[d];
          const back = { deck, x: x - dx, y: y - dy };
          const ahead = { deck, x: x + dx, y: y + dy };
          const space = !inside(plan, ahead) || plan.tiles[index(plan, ahead)] === 'void';
          const r = inside(plan, back) ? plan.roomOf[index(plan, back)]! : -1;
          if (space && r >= 0 && plan.rooms[r]!.kind === 'hold') out.push({ at: n, d });
        }
      }
    }
  }
  return out;
}

/** A ramp's box: two tiles out from its door. */
function rampBox(layout: DeckLayout, door: { at: Node; d: Facing }): BerthHit {
  const S = layout.scale;
  const o = layout.origins[door.at.deck]!;
  const x = o.x + door.at.x * S;
  const y = o.y + door.at.y * S;
  const L = S * 2;
  if (door.d === 'e') return { way: 'hold', x: x + S, y, w: L, h: S };
  if (door.d === 'w') return { way: 'hold', x: x - L, y, w: L, h: S };
  if (door.d === 's') return { way: 'hold', x, y: y + S, w: S, h: L };
  return { way: 'hold', x, y: y - L, w: S, h: L };
}

/** What can be clicked outside just now. */
function berthHits(s: GameState, plan: Plan, layout: DeckLayout): BerthHit[] {
  if (s.ship.docked === null) return [];
  if (!landed(s)) {
    const t = tubeBox(plan, layout);
    return t ? [t] : [];
  }
  return cargoDoors(plan).map((d) => rampBox(layout, d));
}

/** The way ashore under a point, or null. */
export function berthAt(s: GameState, plan: Plan, layout: DeckLayout, px: number, py: number): 'lock' | 'hold' | null {
  const h = berthHits(s, plan, layout).find((b) => px >= b.x && px <= b.x + b.w && py >= b.y && py <= b.y + b.h);
  if (!h) return null;
  // A ship whose cargo doors have no station of their own (the Whippet's belly hatch): ashore by the lock.
  return h.way === 'hold' && !holdDoors(plan) ? 'lock' : h.way;
}

/** When a ship came alongside, for her slide in: kept by the drawing, not the sim. */
let alongsideSince = -1;

export function drawBerth(ctx: Ctx, plan: Plan, layout: DeckLayout, s: GameState, now: number, hover: 'lock' | 'hold' | null): void {
  const S = layout.scale;
  ctx.save();
  for (const h of berthHits(s, plan, layout)) {
    if (h.way === 'lock') tube(ctx, layout, h, now, hover === 'lock');
    else ramp(ctx, h, S, hover === 'hold');
  }
  const along = s.flight ? s.scope.contacts.find((c) => c.stage === 'alongside') : undefined;
  if (along) {
    if (alongsideSince < 0) alongsideSince = now;
    shipAlongside(ctx, plan, layout, along.kind, along.cls, now === 0 ? 1 : Math.min(1, (now - alongsideSince) / 1800), now);
  } else alongsideSince = -1;
  ctx.restore();
}

/** The boarding tube: ribbed, lit along its length, the station's end off the view. */
function tube(ctx: Ctx, layout: DeckLayout, h: BerthHit, now: number, hot: boolean): void {
  const S = layout.scale;
  const across = h.w < h.h;
  ctx.fillStyle = hot ? '#6a7076' : '#50565b';
  ctx.fillRect(h.x, h.y, h.w, h.h);
  ctx.fillStyle = 'rgba(0, 0, 0, 0.35)';
  if (across) ctx.fillRect(h.x + h.w * 0.7, h.y, h.w * 0.3, h.h);
  else ctx.fillRect(h.x, h.y + h.h * 0.7, h.w, h.h * 0.3);
  // Ribs every half tile, and a lamp every third rib, running along it toward the station.
  const len = across ? h.h : h.w;
  const step = S * 0.5;
  const run = Math.floor(now / 140);
  for (let k = 0, at = step / 2; at < len; k++, at += step) {
    ctx.fillStyle = '#2c3034';
    if (across) ctx.fillRect(h.x, h.y + at, h.w, Math.max(1, S * 0.08));
    else ctx.fillRect(h.x + at, h.y, Math.max(1, S * 0.08), h.h);
    if (k % 3 === 0) {
      const lit = (k / 3 + run) % 4 === 0;
      ctx.fillStyle = lit ? '#ffe9a8' : '#8a7a4a';
      const r = Math.max(1.5, S * 0.07);
      ctx.beginPath();
      if (across) ctx.arc(h.x + h.w / 2, h.y + at + step / 2, r, 0, Math.PI * 2);
      else ctx.arc(h.x + at + step / 2, h.y + h.h / 2, r, 0, Math.PI * 2);
      ctx.fill();
    }
  }
  ctx.strokeStyle = hot ? P.SELECT : 'rgba(0, 0, 0, 0.6)';
  ctx.lineWidth = hot ? 2 : 1;
  ctx.strokeRect(h.x + 0.5, h.y + 0.5, h.w - 1, h.h - 1);
}

/** A cargo door let down as a ramp: treadplate, hazard edges, darker where it meets the ground. */
function ramp(ctx: Ctx, h: BerthHit, S: number, hot: boolean): void {
  ctx.fillStyle = '#5a5d5f';
  ctx.fillRect(h.x, h.y, h.w, h.h);
  ctx.strokeStyle = 'rgba(0, 0, 0, 0.35)';
  ctx.lineWidth = 1;
  const across = h.w > h.h;
  for (let k = S * 0.2; k < (across ? h.w : h.h); k += S * 0.25) {
    ctx.beginPath();
    if (across) {
      ctx.moveTo(h.x + k, h.y + 2);
      ctx.lineTo(h.x + k, h.y + h.h - 2);
    } else {
      ctx.moveTo(h.x + 2, h.y + k);
      ctx.lineTo(h.x + h.w - 2, h.y + k);
    }
    ctx.stroke();
  }
  ctx.fillStyle = P.HAZARD_A;
  const e = Math.max(1.5, S * 0.08);
  if (across) {
    ctx.fillRect(h.x, h.y, h.w, e);
    ctx.fillRect(h.x, h.y + h.h - e, h.w, e);
  } else {
    ctx.fillRect(h.x, h.y, e, h.h);
    ctx.fillRect(h.x + h.w - e, h.y, e, h.h);
  }
  ctx.strokeStyle = hot ? P.SELECT : 'rgba(0, 0, 0, 0.6)';
  ctx.lineWidth = hot ? 2 : 1;
  ctx.strokeRect(h.x + 0.5, h.y + 0.5, h.w - 1, h.h - 1);
}

/** A class's shape from above for a ship alongside (and on a survey sheet): every square any deck shows, the squares her top deck shows, and her collar's mouth. */
export interface Shape {
  cells: { x: number; y: number; top: boolean }[];
  /** The outline: each side of a square with nothing beyond it, as a line in tiles. */
  edges: [number, number, number, number][];
  mouth: { x: number; y: number; d: Facing };
}

const SHAPES: Record<string, Shape | null> = {};

export function shapeOf(cls: string): Shape | null {
  if (cls in SHAPES) return SHAPES[cls]!;
  const plan = getPlan(cls);
  const f = collar(plan);
  if (!f) return (SHAPES[cls] = null);
  const any = (x: number, y: number) => x >= 0 && y >= 0 && x < plan.w && y < plan.h && plan.deckIds.some((_, deck) => plan.shown[index(plan, { deck, x, y })]);
  const cells: Shape['cells'] = [];
  const edges: Shape['edges'] = [];
  for (let y = 0; y < plan.h; y++) {
    for (let x = 0; x < plan.w; x++) {
      if (!any(x, y)) continue;
      const top = plan.decks > 1 && !!plan.shown[index(plan, { deck: plan.decks - 1, x, y })] && !plan.roof[index(plan, { deck: plan.decks - 1, x, y })];
      cells.push({ x, y, top });
      if (!any(x, y - 1)) edges.push([x, y, x + 1, y]);
      if (!any(x, y + 1)) edges.push([x, y + 1, x + 1, y + 1]);
      if (!any(x - 1, y)) edges.push([x, y, x, y + 1]);
      if (!any(x + 1, y)) edges.push([x + 1, y, x + 1, y + 1]);
    }
  }
  const box = fixtureBox(f);
  const d = outwardOf(plan, f);
  const [dx, dy] = DIR[d];
  return (SHAPES[cls] = { cells, edges, mouth: { x: box.x + box.w / 2 + (dx * box.w) / 2, y: box.y + box.h / 2 + (dy * box.h) / 2, d } });
}

/**
 * A ship alongside (SPEC 8.9.1, 10.7): her class's plan from above at our own scale, her collar to ours, a short
 * tube between, sliding in along our flank as she comes (`t` 0-1). The paint and the lights say whose she is.
 */
function shipAlongside(ctx: Ctx, plan: Plan, layout: DeckLayout, kind: string, cls: string, t: number, now: number): void {
  const m = collarMouth(plan, layout);
  const her = shapeOf(cls);
  if (!m || !her) return;
  const S = layout.scale;
  const [dx, dy] = DIR[m.d];
  const [hx, hy] = DIR[her.mouth.d];
  const ease = 1 - (1 - t) * (1 - t);
  const gap = S * 1.6;
  const slide = (1 - ease) * S * 14;
  const along: [number, number] = dx !== 0 ? [0, 1] : [1, 0];
  ctx.save();
  // Her collar's mouth is the origin, turned so it faces ours.
  ctx.translate(m.x + dx * gap + along[0] * slide, m.y + dy * gap + along[1] * slide);
  ctx.rotate(Math.atan2(-dy, -dx) - Math.atan2(hy, hx));
  ctx.translate(-her.mouth.x * S, -her.mouth.y * S);
  const paint = kind === 'patrol' ? '#c9ccd0' : kind === 'pirate' ? '#4a4038' : '#7a7468';
  const house = kind === 'patrol' ? '#e2e4e6' : kind === 'pirate' ? '#5c5046' : '#8e887a';
  const trim = kind === 'patrol' ? P.INSPECTOR_COAT : kind === 'pirate' ? '#8a2a20' : '#9a8a50';
  for (const c of her.cells) {
    ctx.fillStyle = c.top ? house : paint;
    ctx.fillRect(c.x * S - 0.5, c.y * S - 0.5, S + 1, S + 1);
  }
  // Her outline: a band of her colours, and a dark line round it.
  const line = (width: number, style: string) => {
    ctx.lineWidth = width;
    ctx.strokeStyle = style;
    ctx.lineCap = 'square';
    ctx.beginPath();
    for (const [x0, y0, x1, y1] of her.edges) {
      ctx.moveTo(x0 * S, y0 * S);
      ctx.lineTo(x1 * S, y1 * S);
    }
    ctx.stroke();
  };
  line(Math.max(3, S * 0.3), trim);
  line(1.5, 'rgba(0, 0, 0, 0.7)');
  // Her running light at the collar, blinking; a patrol's in the law's blue.
  const blink = Math.floor(now / 500) % 2 === 0;
  ctx.fillStyle = blink ? (kind === 'patrol' ? '#6fa8ff' : '#ff6040') : '#333';
  ctx.beginPath();
  ctx.arc((her.mouth.x - hx * 0.5) * S, (her.mouth.y - hy * 0.5) * S, S * 0.18, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
  // The mating tube, once she is in.
  if (ease > 0.95) {
    ctx.fillStyle = '#50565b';
    const w = S * 0.8;
    if (dx !== 0) ctx.fillRect(Math.min(m.x, m.x + dx * gap), m.y - w / 2, gap, w);
    else ctx.fillRect(m.x - w / 2, Math.min(m.y, m.y + dy * gap), w, gap);
  }
}
