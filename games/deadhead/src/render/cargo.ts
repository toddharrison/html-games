// The cargo in the hold, drawn on its bays (SPEC 8.2, 18.1): what is aboard in the open hold takes the share of
// the cargo floor that its tons are of her hold, in crates, sacks, drums, bins, bales, or pens by the good,
// filled in rows from the far end of the hold towards its cargo doors, the first good aboard deepest. Only drawing: the sim knows
// tons, not where each crate stands. What is in a hidden compartment isn't seen.

import type { Good } from '../content/goods.ts';
import { index, inside, nodeAt, type Plan } from '../sim/deck.ts';
import type { Node } from '../sim/state.ts';
import { rand3 } from './noise.ts';
import * as P from './palette.ts';
import { polityColour } from './map.ts';

type Ctx = CanvasRenderingContext2D;

/** A quarter of a tile: what stands there; `mail:` and a government's id (or -1) is a mail sack of its post (SPEC 7.6). */
export type Quarter = Good | `mail:${number}` | null;

const orders = new WeakMap<Plan, Node[]>();

/**
 * The bays' tiles in the order they fill: the rows farthest from where cargo comes in (the hull's cargo doors
 * into a hold, or its doorways if it has none) first, a row port to starboard, so each good lies in a band.
 */
export function baySlots(plan: Plan): Node[] {
  const hit = orders.get(plan);
  if (hit) return hit;
  const tiles = plan.bay.flatMap((b, i) => (b ? [i] : []));
  const ins = new Map<number, number[]>();
  for (const i of tiles) {
    const r = plan.roomOf[i]!;
    if (ins.has(r)) continue;
    const room = plan.rooms[r]!;
    const edge = (k: 'hatch' | 'door') => {
      const ys: number[] = [];
      for (let y = room.y - 1; y <= room.y + room.h; y++) for (let x = room.x - 1; x <= room.x + room.w; x++) {
        const n = { deck: room.deck, x, y };
        if (inside(plan, n) && plan.tiles[index(plan, n)] === k) ys.push(y);
      }
      return ys;
    };
    const hatches = edge('hatch');
    ins.set(r, hatches.length ? hatches : edge('door'));
  }
  const far = (i: number) => {
    const y = nodeAt(plan, i).y;
    const ys = ins.get(plan.roomOf[i]!)!;
    return ys.length ? Math.min(...ys.map((v) => Math.abs(y - v))) : 0;
  };
  tiles.sort((a, b) => far(b) - far(a) || nodeAt(plan, b).y - nodeAt(plan, a).y || a - b);
  const slots = tiles.map((i) => nodeAt(plan, i));
  orders.set(plan, slots);
  return slots;
}

/**
 * What stands on each bay tile, by tile index, four quarters a tile: each good its share of the bays by its tons
 * over the hold (at least a quarter), in the order it came aboard.
 */
export function stowage(plan: Plan, cargo: readonly { good: Good; tons: number }[], hold: number, mail: readonly { post: number; tons: number }[] = []): Map<number, Quarter[]> {
  const slots = baySlots(plan);
  const out = new Map<number, Quarter[]>();
  if (!slots.length || hold <= 0) return out;
  const goods: { good: Exclude<Quarter, null>; tons: number }[] = [];
  for (const lot of cargo) {
    if (lot.tons <= 0) continue;
    const g = goods.find((x) => x.good === lot.good);
    if (g) g.tons += lot.tons;
    else goods.push({ good: lot.good, tons: lot.tons });
  }
  // The mail last, nearest the doors: loaded last, out first (SPEC 7.6), a band of sacks for each post.
  for (const m of mail) {
    if (m.tons <= 0) continue;
    const key = `mail:${m.post}` as const;
    const g = goods.find((x) => x.good === key);
    if (g) g.tons += m.tons;
    else goods.push({ good: key, tons: m.tons });
  }
  const total = slots.length * 4;
  let q = 0;
  for (const g of goods) {
    const n = Math.min(total - q, Math.max(1, Math.round((g.tons * total) / hold)));
    for (let k = 0; k < n; k++, q++) {
      const at = index(plan, slots[Math.floor(q / 4)]!);
      const tile = out.get(at) ?? [null, null, null, null];
      tile[q % 4] = g.good;
      out.set(at, tile);
    }
  }
  return out;
}

/** The bay's painted edge where it meets a lane, and lashing rings at its corners: the cargo floor, empty. */
export function drawBay(ctx: Ctx, plan: Plan, n: Node, px: number, py: number, S: number): void {
  const lane = (dx: number, dy: number) => {
    const m = { deck: n.deck, x: n.x + dx, y: n.y + dy };
    return inside(plan, m) && !plan.bay[index(plan, m)] && plan.walkable[index(plan, m)]!;
  };
  ctx.fillStyle = P.BAY_LINE;
  const k = Math.max(1, S * 0.07);
  if (lane(0, -1)) ctx.fillRect(px, py, S, k);
  if (lane(0, 1)) ctx.fillRect(px, py + S - k, S, k);
  if (lane(-1, 0)) ctx.fillRect(px, py, k, S);
  if (lane(1, 0)) ctx.fillRect(px + S - k, py, k, S);
  if (S >= 12) {
    ctx.strokeStyle = 'rgba(20, 18, 14, 0.55)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.arc(px + S * 0.5, py + S * 0.5, S * 0.07, 0, Math.PI * 2);
    ctx.stroke();
  }
}

/** The cargo on one bay tile: each quarter in its good's packing, strapped down when the tile is full. */
export function drawStowed(ctx: Ctx, quarters: readonly Quarter[], px: number, py: number, S: number, seed: number, x: number, y: number): void {
  const h = S / 2;
  quarters.forEach((good, q) => {
    if (!good) return;
    const r = rand3(seed, x * 2 + (q % 2), y * 2 + (q >> 1), 70);
    const m = h * (0.06 + r * 0.05);
    const box = { x: px + (q % 2) * h + m, y: py + (q >> 1) * h + m, w: h - 2 * m };
    ctx.fillStyle = 'rgba(0, 0, 0, 0.35)';
    ctx.fillRect(box.x + h * 0.08, box.y + h * 0.1, box.w, box.w);
    if (good.startsWith('mail:')) mailSack(ctx, box.x, box.y, box.w, r, polityColour(Number(good.slice(5))));
    else PACKING[good as Good](ctx, box.x, box.y, box.w, r);
  });
  const full = quarters.every((g) => g !== null);
  if (full && STRAPPED.includes(quarters[0] as Good) && S >= 10) {
    ctx.strokeStyle = 'rgba(200, 170, 60, 0.7)';
    ctx.lineWidth = Math.max(1, S * 0.05);
    ctx.beginPath();
    const across = rand3(seed, x, y, 71) < 0.5;
    if (across) {
      ctx.moveTo(px + 1, py + S * 0.5);
      ctx.lineTo(px + S - 1, py + S * 0.5);
    } else {
      ctx.moveTo(px + S * 0.5, py + 1);
      ctx.lineTo(px + S * 0.5, py + S - 1);
    }
    ctx.stroke();
  }
}

type Pack = (ctx: Ctx, x: number, y: number, w: number, r: number) => void;

/** A mail sack (SPEC 7.6): pale canvas, tied at the neck, a band in its post's colour and a tag. */
function mailSack(ctx: Ctx, x: number, y: number, w: number, r: number, band: string): void {
  ctx.fillStyle = P.rgb([208, 196, 168], (r - 0.5) * 14);
  ctx.beginPath();
  ctx.ellipse(x + w / 2, y + w * 0.54, w * 0.46, w * 0.42, (r - 0.5) * 0.6, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = 'rgba(0, 0, 0, 0.35)';
  ctx.lineWidth = 1;
  ctx.stroke();
  ctx.fillStyle = band;
  ctx.fillRect(x + w * 0.12, y + w * 0.5, w * 0.76, w * 0.14);
  ctx.fillStyle = 'rgba(60, 40, 20, 0.6)';
  ctx.fillRect(x + w * 0.42, y + w * 0.06, w * 0.16, w * 0.14);
  ctx.fillStyle = '#efe6c8';
  ctx.fillRect(x + w * 0.62, y + w * 0.2, w * 0.18, w * 0.12);
}

/** A crate: planks, an edge, a brace across, and a stencil mark if it has one. */
const crate = (fill: [number, number, number], mark?: string): Pack => (ctx, x, y, w, r) => {
  ctx.fillStyle = P.rgb(fill, (r - 0.5) * 18);
  ctx.fillRect(x, y, w, w);
  ctx.strokeStyle = 'rgba(0, 0, 0, 0.45)';
  ctx.lineWidth = 1;
  ctx.strokeRect(x + 0.5, y + 0.5, w - 1, w - 1);
  ctx.strokeStyle = 'rgba(0, 0, 0, 0.22)';
  ctx.beginPath();
  ctx.moveTo(x + 1, y + 1);
  ctx.lineTo(x + w - 1, y + w - 1);
  ctx.stroke();
  if (mark) {
    ctx.fillStyle = mark;
    ctx.fillRect(x + w * 0.2, y + w * 0.4, w * 0.6, w * 0.2);
  }
};

/** A case: a smooth box with a band or a lamp. */
const case_ = (fill: [number, number, number], band: string): Pack => (ctx, x, y, w, r) => {
  ctx.fillStyle = P.rgb(fill, (r - 0.5) * 10);
  ctx.fillRect(x, y, w, w);
  ctx.fillStyle = 'rgba(255, 255, 255, 0.12)';
  ctx.fillRect(x, y, w, w * 0.18);
  ctx.fillStyle = band;
  ctx.fillRect(x, y + w * 0.42, w, w * 0.16);
  ctx.strokeStyle = 'rgba(0, 0, 0, 0.4)';
  ctx.lineWidth = 1;
  ctx.strokeRect(x + 0.5, y + 0.5, w - 1, w - 1);
};

/** A sack: a soft lump, tied at one end. */
const sack = (fill: [number, number, number]): Pack => (ctx, x, y, w, r) => {
  ctx.fillStyle = P.rgb(fill, (r - 0.5) * 20);
  ctx.beginPath();
  ctx.ellipse(x + w / 2, y + w / 2, w * 0.5, w * 0.42, (r - 0.5) * 0.8, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = 'rgba(0, 0, 0, 0.3)';
  ctx.lineWidth = 1;
  ctx.stroke();
  ctx.fillStyle = 'rgba(0, 0, 0, 0.3)';
  ctx.fillRect(x + w * 0.44, y + w * 0.08, w * 0.12, w * 0.14);
};

/** A drum or a barrel, from above: a lid, a rim, and hoops or a band. */
const drum = (fill: [number, number, number], band: string, hoops: boolean): Pack => (ctx, x, y, w, r) => {
  const cx = x + w / 2;
  const cy = y + w / 2;
  ctx.fillStyle = P.rgb(fill, (r - 0.5) * 16);
  ctx.beginPath();
  ctx.arc(cx, cy, w * 0.5, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = band;
  ctx.lineWidth = Math.max(1, w * 0.1);
  ctx.beginPath();
  ctx.arc(cx, cy, w * (hoops ? 0.42 : 0.3), 0, Math.PI * 2);
  ctx.stroke();
  ctx.fillStyle = 'rgba(0, 0, 0, 0.5)';
  ctx.beginPath();
  ctx.arc(cx + w * 0.18, cy - w * 0.12, Math.max(0.8, w * 0.07), 0, Math.PI * 2);
  ctx.fill();
};

/** Ore in an open bin: a steel lip round a heap of rubble. */
const bin: Pack = (ctx, x, y, w, r) => {
  ctx.fillStyle = '#3a3d40';
  ctx.fillRect(x, y, w, w);
  ctx.fillStyle = '#2a2622';
  ctx.fillRect(x + w * 0.12, y + w * 0.12, w * 0.76, w * 0.76);
  for (let i = 0; i < 6; i++) {
    const a = rand3(i, Math.floor(r * 1e6), 0, 72);
    const b = rand3(i, Math.floor(r * 1e6), 0, 73);
    ctx.fillStyle = i % 2 ? '#6b5a48' : '#55504a';
    ctx.fillRect(x + w * (0.18 + a * 0.55), y + w * (0.18 + b * 0.55), w * 0.16, w * 0.13);
  }
};

/** Metals: ingots stacked crosswise. */
const ingots: Pack = (ctx, x, y, w, r) => {
  for (let i = 0; i < 3; i++) {
    ctx.fillStyle = P.rgb([132, 138, 142], (i - 1) * 10 + (r - 0.5) * 10);
    ctx.fillRect(x, y + (i * w) / 3, w, w / 3 - 1);
    ctx.fillStyle = 'rgba(255, 255, 255, 0.18)';
    ctx.fillRect(x + 1, y + (i * w) / 3, w - 2, 1);
  }
};

/** Ice: a block, frosted, with a gleam. */
const ice: Pack = (ctx, x, y, w, r) => {
  ctx.fillStyle = P.rgb([178, 210, 226], (r - 0.5) * 14);
  ctx.fillRect(x, y, w, w);
  ctx.fillStyle = 'rgba(255, 255, 255, 0.45)';
  ctx.beginPath();
  ctx.moveTo(x + w * 0.15, y + w * 0.7);
  ctx.lineTo(x + w * 0.7, y + w * 0.15);
  ctx.lineTo(x + w * 0.82, y + w * 0.15);
  ctx.lineTo(x + w * 0.15, y + w * 0.82);
  ctx.fill();
  ctx.strokeStyle = 'rgba(40, 70, 90, 0.5)';
  ctx.lineWidth = 1;
  ctx.strokeRect(x + 0.5, y + 0.5, w - 1, w - 1);
};

/** Textiles: a bale wrapped and banded, its cloth's colour showing. */
const bale: Pack = (ctx, x, y, w, r) => {
  const cloth: [number, number, number][] = [[120, 60, 52], [60, 84, 110], [150, 130, 80], [80, 100, 70]];
  ctx.fillStyle = P.rgb(cloth[Math.floor(r * cloth.length)]!, 0);
  ctx.fillRect(x, y + w * 0.08, w, w * 0.84);
  ctx.fillStyle = 'rgba(30, 24, 18, 0.6)';
  ctx.fillRect(x + w * 0.28, y + w * 0.08, w * 0.08, w * 0.84);
  ctx.fillRect(x + w * 0.64, y + w * 0.08, w * 0.08, w * 0.84);
};

/** Rations: cartons, taped. */
const carton: Pack = (ctx, x, y, w, r) => {
  ctx.fillStyle = P.rgb([150, 118, 78], (r - 0.5) * 16);
  ctx.fillRect(x, y, w, w);
  ctx.fillStyle = 'rgba(210, 190, 140, 0.55)';
  ctx.fillRect(x + w * 0.44, y, w * 0.12, w);
  ctx.strokeStyle = 'rgba(0, 0, 0, 0.35)';
  ctx.lineWidth = 1;
  ctx.strokeRect(x + 0.5, y + 0.5, w - 1, w - 1);
};

/** Livestock: straw in a railed pen, a beast lying in it. */
const pen: Pack = (ctx, x, y, w, r) => {
  ctx.fillStyle = '#8c7a46';
  ctx.fillRect(x, y, w, w);
  ctx.fillStyle = P.rgb([112, 84, 60], (r - 0.5) * 40);
  ctx.beginPath();
  ctx.ellipse(x + w / 2, y + w / 2, w * 0.34, w * 0.22, r * 3, 0, Math.PI * 2);
  ctx.fill();
  ctx.beginPath();
  ctx.arc(x + w / 2 + Math.cos(r * 3) * w * 0.34, y + w / 2 + Math.sin(r * 3) * w * 0.34, w * 0.12, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = '#5a5248';
  ctx.lineWidth = Math.max(1, w * 0.08);
  ctx.strokeRect(x, y, w, w);
};

const PACKING: Record<Good, Pack> = {
  grain: sack([170, 146, 98]),
  livestock: pen,
  rations: carton,
  ice,
  ore: bin,
  fuel: drum([150, 58, 40], '#2a2a2a', false),
  chemicals: drum([196, 166, 48], '#1b1a17', false),
  metals: ingots,
  machinery: crate([98, 106, 72]),
  electronics: case_([104, 110, 118], P.SCREEN_DIM),
  textiles: bale,
  shipParts: crate([82, 98, 112], 'rgba(230, 230, 220, 0.35)'),
  medicine: case_([206, 206, 196], '#4f8a5a'),
  liquor: drum([118, 78, 44], '#3a2c22', true),
  luxuries: crate([176, 136, 88], 'rgba(200, 160, 60, 0.6)'),
  arms: crate([62, 72, 54], 'rgba(220, 210, 160, 0.35)'),
  narcotics: crate([150, 124, 86]),
};

/** What is strapped down when a tile is full. */
const STRAPPED: Good[] = ['machinery', 'shipParts', 'luxuries', 'arms', 'narcotics', 'electronics', 'medicine', 'rations', 'metals', 'ice'];
