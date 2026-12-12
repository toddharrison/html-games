// The cutaway's still picture (SPEC 19.1): every cell painted by its kind, with grain, joints, pillows, shells, and
// masonry, the contacts between bands, the heat round the magma body, and what grows on the surface (grass, the
// jungle as leaf masses, palms on the beach). Painted once into tiles of 16 by 16 cells at a few resolutions and
// kept until a cell in or near a tile changes (`world.rev`); the frame only places tiles.
//
// Open cells are the sky's (left clear, so the sky drawn under them shows) above the surface generation left
// (`site.surface`), and dark hollows under it (the tube, the cave, anything dug). Air and sea water a device has held
// solid are painted here as the air and the sea they are; their glassy look is drawn over the rooms (render/held.ts).

import { hash2 } from '@html-games/core';
import { CELL } from '../../content/cells.ts';
import type { World } from '../../sim/world.ts';

/** Cells a tile, each way. */
export const TILE = 16;
/** Cells round a tile whose drawing may reach into it (a canopy, a pillow, a contact line). */
const REACH = 4;
/** How far the magma's heat reaches into the rock, and how deep into the melt it brightens, in cells. */
const BAKED = 4;
/** Pixels a cell, at each resolution kept. */
export const LEVELS = [8, 16, 32] as const;

type RGB = readonly [number, number, number];

const BASE: Record<number, RGB> = {
  [CELL.sand]: [218, 196, 142],
  [CELL.soil]: [98, 70, 44],
  [CELL.ash]: [160, 148, 124],
  [CELL.scoria]: [118, 80, 68],
  [CELL.clinker]: [124, 74, 52],
  [CELL.coral]: [234, 208, 190],
  [CELL.pillowBasalt]: [60, 78, 72],
  [CELL.basalt]: [62, 64, 76],
  [CELL.dike]: [88, 80, 98],
  [CELL.magma]: [226, 86, 28],
  [CELL.rubble]: [104, 96, 88],
  [CELL.wall]: [158, 152, 138],
};
const HOLLOW: RGB = [22, 17, 15];
const RIND: RGB = [92, 34, 20];
const SEA_TOP: RGB = [68, 148, 182];
const SEA_DEEP: RGB = [8, 28, 56];

/** One generated sheet of tiles at one resolution. */
interface Tile {
  canvas: HTMLCanvasElement;
  /** The cells it was painted from, with REACH round it, to tell when it is stale. */
  snap: number[];
}

let cachedWorld: World | null = null;
let cachedRev = -1;
const sheets = new Map<number, Map<string, Tile>>();

const rgb = (c: RGB, d = 0): string => `rgb(${c[0] + d},${c[1] + d},${c[2] + d})`;

/** A little stream of numbers from a cell's hash, for its grain. */
function grain(x: number, y: number, salt: number): () => number {
  let s = hash2(0x51a7e, x, y, salt) | 1;
  return () => {
    s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

/** Low-frequency tone, -1 to 1: bands vary along their length rather than cell by cell. */
function tone(x: number, y: number): number {
  const gx = Math.floor(x / 7);
  const gy = Math.floor(y / 3);
  const fx = (x % 7) / 7;
  const fy = (y % 3) / 3;
  const v = (a: number, b: number) => (hash2(0x70e, a, b, 9) % 1000) / 500 - 1;
  const top = v(gx, gy) * (1 - fx) + v(gx + 1, gy) * fx;
  const bot = v(gx, gy + 1) * (1 - fx) + v(gx + 1, gy + 1) * fx;
  return top * (1 - fy) + bot * fy;
}

function snapshot(w: World, tx: number, ty: number): number[] {
  const out: number[] = [];
  for (let y = ty * TILE - REACH; y < (ty + 1) * TILE + REACH; y++) {
    for (let x = tx * TILE - REACH; x < (tx + 1) * TILE + REACH; x++) out.push(x < 0 || y < 0 || x >= w.w || y >= w.h ? -1 : w.cells[y * w.w + x]!);
  }
  return out;
}

const same = (a: number[], b: number[]): boolean => a.length === b.length && a.every((v, i) => v === b[i]);

/** Drop the tiles whose cells changed since they were painted (or all of them, for another world). */
function refresh(w: World): void {
  if (w !== cachedWorld) {
    sheets.clear();
    cachedWorld = w;
    cachedRev = w.rev;
    return;
  }
  if (w.rev === cachedRev) return;
  cachedRev = w.rev;
  for (const sheet of sheets.values()) {
    for (const [key, tile] of [...sheet]) {
      const [tx, ty] = key.split(',').map(Number) as [number, number];
      if (!same(tile.snap, snapshot(w, tx, ty))) sheet.delete(key);
    }
  }
}

/**
 * The tile at (tx, ty) painted at `level` pixels a cell: from the cache, or painted now if `budget.left` allows
 * (it counts down), else null.
 */
export function tileAt(w: World, level: number, tx: number, ty: number, budget: { left: number }): HTMLCanvasElement | null {
  refresh(w);
  let sheet = sheets.get(level);
  if (!sheet) {
    sheet = new Map();
    sheets.set(level, sheet);
  }
  const key = `${tx},${ty}`;
  const have = sheet.get(key);
  if (have) return have.canvas;
  if (budget.left <= 0) return null;
  budget.left--;
  const canvas = document.createElement('canvas');
  canvas.width = TILE * level;
  canvas.height = TILE * level;
  paintTile(canvas.getContext('2d')!, w, tx, ty, level);
  sheet.set(key, { canvas, snap: snapshot(w, tx, ty) });
  return canvas;
}

// ---- Painting ----

interface Painter {
  ctx: CanvasRenderingContext2D;
  w: World;
  /** Pixels a cell. */
  p: number;
  /** The tile's top-left cell. */
  ox: number;
  oy: number;
}

const kindAt = (w: World, x: number, y: number): number => {
  if (y < 0) return CELL.air;
  if (y >= w.h) return CELL.pillowBasalt;
  return w.cells[y * w.w + Math.max(0, Math.min(w.w - 1, x))]!;
};
/** Air, or air held solid: painted as air. */
const airy = (k: number): boolean => k === CELL.air || k === CELL.heldAir;
const watery = (k: number): boolean => k === CELL.sea || k === CELL.heldSea;
/** Rock: what is painted as rock (held air and held water are not). */
const solid = (k: number): boolean => !airy(k) && !watery(k);
/** Open air under the surface generation left: a hollow. */
const hollow = (w: World, x: number, y: number): boolean => airy(kindAt(w, x, y)) && y >= (w.site.surface[Math.max(0, Math.min(w.w - 1, x))] ?? 0);
const sky = (w: World, x: number, y: number): boolean => airy(kindAt(w, x, y)) && !hollow(w, x, y);

function paintTile(ctx: CanvasRenderingContext2D, w: World, tx: number, ty: number, p: number): void {
  const pt: Painter = { ctx, w, p, ox: tx * TILE, oy: ty * TILE };
  ctx.lineCap = 'round';
  for (let y = pt.oy; y < pt.oy + TILE; y++) {
    for (let x = pt.ox; x < pt.ox + TILE; x++) {
      if (x < 0 || y < 0 || x >= w.w || y >= w.h) continue;
      paintCell(pt, x, y);
    }
  }
  // What reaches across cells, from the cells round the tile as well, clipped by the tile's edge.
  for (let y = pt.oy - REACH; y < pt.oy + TILE + REACH; y++) {
    for (let x = pt.ox - REACH; x < pt.ox + TILE + REACH; x++) {
      if (x < 0 || y < 0 || x >= w.w || y >= w.h) continue;
      const k = kindAt(w, x, y);
      if (k === CELL.pillowBasalt) pillow(pt, x, y);
    }
  }
  contacts(pt);
  heat(pt);
  for (let x = pt.ox - REACH; x < pt.ox + TILE + REACH; x++) if (x >= 0 && x < w.w) dressSurface(pt, x);
}

/** Screen-space (tile pixel) left and top of a cell. */
const px = (pt: Painter, x: number): number => (x - pt.ox) * pt.p;
const py = (pt: Painter, y: number): number => (y - pt.oy) * pt.p;

function fill(pt: Painter, x: number, y: number, c: string): void {
  pt.ctx.fillStyle = c;
  pt.ctx.fillRect(px(pt, x), py(pt, y), pt.p, pt.p);
}

/** Small marks in a cell: `n` dots of size `s` (fractions of a cell), in colour c. */
function specks(pt: Painter, x: number, y: number, r: () => number, n: number, s: number, c: string): void {
  pt.ctx.fillStyle = c;
  const size = Math.max(1, s * pt.p);
  for (let i = 0; i < n; i++) pt.ctx.fillRect(px(pt, x) + r() * (pt.p - size), py(pt, y) + r() * (pt.p - size), size, size);
}

function paintCell(pt: Painter, x: number, y: number): void {
  const { w, ctx, p } = pt;
  const k = kindAt(w, x, y);
  const r = grain(x, y, k);
  if (airy(k)) {
    if (hollow(w, x, y)) {
      fill(pt, x, y, rgb(HOLLOW, Math.round(tone(x, y) * 3)));
      specks(pt, x, y, r, 2, 0.08, 'rgba(0,0,0,0.35)');
    }
    return;
  }
  if (watery(k)) {
    const t = Math.pow(Math.max(0, y - w.seaRow) / (w.h - w.seaRow), 0.75);
    const c: RGB = [
      Math.round(SEA_TOP[0] + (SEA_DEEP[0] - SEA_TOP[0]) * t),
      Math.round(SEA_TOP[1] + (SEA_DEEP[1] - SEA_TOP[1]) * t),
      Math.round(SEA_TOP[2] + (SEA_DEEP[2] - SEA_TOP[2]) * t),
    ];
    fill(pt, x, y, rgb(c));
    // Motes in the water, fewer with depth.
    if (r() < 0.25 * (1 - t)) specks(pt, x, y, r, 1, 0.06, 'rgba(220,240,250,0.25)');
    return;
  }
  const base = BASE[k] ?? BASE[CELL.basalt]!;
  const shade = Math.round(tone(x, y) * 10 + (r() - 0.5) * 8);
  fill(pt, x, y, rgb(base, shade));
  const X = px(pt, x);
  const Y = py(pt, y);
  switch (k) {
    case CELL.basalt: {
      // Columnar joints: vertical cracks through the whole of a flow's core, placed per flow band.
      let top = y;
      while (top > 0 && kindAt(w, x, top - 1) === CELL.basalt) top--;
      const hj = hash2(0xb45, x, top, 1);
      if (hj % 3 === 0) {
        ctx.fillStyle = 'rgba(14,15,20,0.75)';
        ctx.fillRect(X + ((hj >> 4) % 100) / 100 * p * 0.8, Y, Math.max(1, p / 14), p);
      }
      // Cross joints, and a sheen on the faces.
      if (p >= 16 && r() < 0.3) {
        ctx.fillStyle = 'rgba(14,15,20,0.5)';
        ctx.fillRect(X, Y + r() * p, p, Math.max(1, p / 20));
      }
      specks(pt, x, y, r, p >= 16 ? 3 : 1, 0.07, 'rgba(120,124,140,0.35)');
      break;
    }
    case CELL.clinker: {
      // Rubble of rough lava: dark and rusty lumps.
      const n = p >= 16 ? 7 : 3;
      for (let i = 0; i < n; i++) {
        const s = (0.18 + r() * 0.22) * p;
        ctx.fillStyle = r() < 0.5 ? 'rgba(40,24,20,0.7)' : 'rgba(150,86,56,0.6)';
        ctx.beginPath();
        ctx.ellipse(X + r() * p, Y + r() * p, s * 0.6, s * 0.45, r() * 3, 0, Math.PI * 2);
        ctx.fill();
      }
      break;
    }
    case CELL.ash: {
      // Fine laminations, and grit.
      ctx.fillStyle = 'rgba(255,250,236,0.22)';
      ctx.fillRect(X, Y + p * 0.3, p, Math.max(1, p / 16));
      ctx.fillStyle = 'rgba(90,80,64,0.18)';
      ctx.fillRect(X, Y + p * 0.72, p, Math.max(1, p / 16));
      specks(pt, x, y, r, p >= 16 ? 8 : 2, 0.06, 'rgba(70,62,52,0.5)');
      break;
    }
    case CELL.scoria: {
      // Vesicles: dark holes, and red-hot flecks long cold.
      const n = p >= 16 ? 6 : 2;
      for (let i = 0; i < n; i++) {
        ctx.fillStyle = 'rgba(30,10,8,0.6)';
        ctx.beginPath();
        ctx.arc(X + r() * p, Y + r() * p, Math.max(0.7, (0.06 + r() * 0.08) * p), 0, Math.PI * 2);
        ctx.fill();
      }
      specks(pt, x, y, r, p >= 16 ? 4 : 1, 0.07, 'rgba(196,92,56,0.6)');
      break;
    }
    case CELL.soil: {
      specks(pt, x, y, r, p >= 16 ? 6 : 2, 0.07, 'rgba(30,20,12,0.6)');
      specks(pt, x, y, r, p >= 16 ? 2 : 1, 0.1, 'rgba(140,120,96,0.5)');
      if (p >= 16 && sky(w, x, y - 1)) {
        // Roots under the turf.
        ctx.strokeStyle = 'rgba(40,28,18,0.7)';
        ctx.lineWidth = Math.max(1, p / 24);
        for (let i = 0; i < 2; i++) {
          const sx = X + r() * p;
          ctx.beginPath();
          ctx.moveTo(sx, Y);
          ctx.quadraticCurveTo(sx + (r() - 0.5) * p * 0.6, Y + p * 0.4, sx + (r() - 0.5) * p * 0.4, Y + p * 0.8);
          ctx.stroke();
        }
      }
      break;
    }
    case CELL.sand: {
      specks(pt, x, y, r, p >= 16 ? 10 : 3, 0.05, 'rgba(150,124,80,0.55)');
      specks(pt, x, y, r, p >= 16 ? 5 : 1, 0.05, 'rgba(250,240,214,0.7)');
      break;
    }
    case CELL.coral: {
      // Reef limestone with shells in it; living coral on the crest.
      ctx.strokeStyle = 'rgba(150,132,96,0.7)';
      ctx.lineWidth = Math.max(1, p / 18);
      const n = p >= 16 ? 3 : 1;
      for (let i = 0; i < n; i++) {
        const cx = X + (0.2 + r() * 0.6) * p;
        const cy = Y + (0.2 + r() * 0.6) * p;
        const s = (0.1 + r() * 0.1) * p;
        ctx.beginPath();
        ctx.arc(cx, cy, s, Math.PI * (0.1 + r()), Math.PI * (1.3 + r()));
        ctx.stroke();
      }
      specks(pt, x, y, r, p >= 16 ? 4 : 1, 0.06, 'rgba(170,150,120,0.6)');
      if (!solid(kindAt(w, x, y - 1))) {
        const n2 = p >= 16 ? 4 : 2;
        for (let i = 0; i < n2; i++) {
          ctx.fillStyle = r() < 0.5 ? 'rgba(226,128,120,0.9)' : 'rgba(240,180,96,0.9)';
          ctx.beginPath();
          ctx.arc(X + r() * p, Y + r() * p * 0.35, Math.max(0.8, (0.08 + r() * 0.08) * p), 0, Math.PI * 2);
          ctx.fill();
        }
      }
      break;
    }
    case CELL.dike: {
      // Cooling joints across the dike, and its chilled margins darker.
      ctx.fillStyle = 'rgba(20,16,26,0.45)';
      for (let j = 0; j < 2; j++) ctx.fillRect(X, Y + (j + 0.4 + r() * 0.2) * p * 0.5, p, Math.max(1, p / 18));
      ctx.fillStyle = 'rgba(16,12,22,0.55)';
      if (kindAt(w, x - 1, y) !== CELL.dike) ctx.fillRect(X, Y, Math.max(1, p / 8), p);
      if (kindAt(w, x + 1, y) !== CELL.dike) ctx.fillRect(X + p - Math.max(1, p / 8), Y, Math.max(1, p / 8), p);
      break;
    }
    case CELL.magma: {
      const d = inward(w, x, y);
      if (d === 1) {
        // The rind: part-frozen, dark and crusted, cracked through to the glow.
        fill(pt, x, y, rgb(RIND, shade));
        ctx.fillStyle = 'rgba(34,14,10,0.6)';
        for (let i = 0; i < 3; i++) ctx.fillRect(X + r() * p * 0.7, Y + r() * p * 0.7, (0.2 + r() * 0.3) * p, (0.15 + r() * 0.2) * p);
        ctx.fillStyle = 'rgba(255,140,40,0.7)';
        ctx.fillRect(X + r() * p * 0.8, Y + r() * p, Math.max(1, p * (0.15 + r() * 0.25)), Math.max(1, p / 14));
        break;
      }
      // The melt, hotter and brighter the deeper inside the body; darker plates and glowing seams.
      const t = Math.min(1, (d - 2) / 3);
      fill(pt, x, y, `rgb(${210 + Math.round(45 * t) + shade},${64 + Math.round(120 * t) + shade},${22 + Math.round(60 * t)})`);
      ctx.fillStyle = `rgba(120,30,10,${0.4 - 0.25 * t})`;
      for (let i = 0; i < 2; i++) ctx.fillRect(X + r() * p * 0.6, Y + r() * p * 0.7, (0.25 + r() * 0.3) * p, (0.12 + r() * 0.12) * p);
      break;
    }
    case CELL.rubble: {
      // Loose broken rock: angular chunks with dark gaps.
      fill(pt, x, y, 'rgb(48,42,38)');
      const n = p >= 16 ? 5 : 3;
      for (let i = 0; i < n; i++) {
        const cx = X + r() * p;
        const cy = Y + r() * p;
        const s = (0.22 + r() * 0.2) * p;
        const v = Math.round((r() - 0.5) * 40);
        ctx.fillStyle = rgb(base, v);
        ctx.beginPath();
        ctx.moveTo(cx - s, cy - s * 0.3);
        ctx.lineTo(cx - s * 0.2, cy - s);
        ctx.lineTo(cx + s, cy - s * 0.4);
        ctx.lineTo(cx + s * 0.6, cy + s * 0.8);
        ctx.lineTo(cx - s * 0.7, cy + s * 0.6);
        ctx.closePath();
        ctx.fill();
      }
      break;
    }
    case CELL.wall: {
      // Dressed stone in courses, two blocks to a cell, each course offset.
      ctx.fillStyle = 'rgba(96,92,82,0.9)';
      const line = Math.max(1, p / 12);
      ctx.fillRect(X, Y + p / 2 - line / 2, p, line);
      ctx.fillRect(X, Y + p - line, p, line);
      const off = y % 2 === 0 ? 0 : p / 2;
      ctx.fillRect(X + off, Y, line, p / 2);
      ctx.fillRect(X + ((off + p / 2) % p), Y + p / 2, line, p / 2);
      ctx.fillStyle = 'rgba(255,255,246,0.18)';
      ctx.fillRect(X, Y, p, line);
      break;
    }
  }
}

/** A pillow of the old seafloor: a rounded lobe with a dark rind, two cells long, rows offset like brickwork. */
function pillow(pt: Painter, x: number, y: number): void {
  if ((x + y) % 2 !== 0) return;
  const { ctx, w, p } = pt;
  const two = kindAt(w, x + 1, y) === CELL.pillowBasalt;
  const r = grain(x, y, 77);
  const cx = px(pt, x) + (two ? p : p / 2);
  const cy = py(pt, y) + p / 2 + (r() - 0.5) * p * 0.15;
  const rx = (two ? 0.95 : 0.48) * p;
  const ry = 0.46 * p;
  const g = ctx.createLinearGradient(0, cy - ry, 0, cy + ry);
  g.addColorStop(0, 'rgba(110,128,120,0.55)');
  g.addColorStop(0.6, 'rgba(46,58,55,0)');
  ctx.fillStyle = g;
  ctx.beginPath();
  ctx.ellipse(cx, cy, rx, ry, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = 'rgba(14,20,18,0.8)';
  ctx.lineWidth = Math.max(1, p / 10);
  ctx.stroke();
}

/** Contacts: a dark line where one kind of rock meets another, so the bands read as laid down. */
function contacts(pt: Painter): void {
  const { ctx, w, p } = pt;
  ctx.fillStyle = 'rgba(10,8,8,0.45)';
  const t = Math.max(1, p / 16);
  for (let y = pt.oy; y < pt.oy + TILE; y++) {
    for (let x = pt.ox; x < pt.ox + TILE; x++) {
      const k = kindAt(w, x, y);
      if (!solid(k) || k === CELL.magma) continue;
      const below = kindAt(w, x, y + 1);
      if (solid(below) && below !== k) ctx.fillRect(px(pt, x), py(pt, y + 1) - t / 2, p, t);
      const right = kindAt(w, x + 1, y);
      if (solid(right) && right !== k && (k === CELL.dike || right === CELL.dike || k === CELL.wall || right === CELL.wall)) ctx.fillRect(px(pt, x + 1) - t / 2, py(pt, y), t, p);
    }
  }
}

/** How far a magma cell lies inside the body: 1 at its edge, counting out to `BAKED` cells. The feeder runs on
 * below the section. */
function inward(w: World, x: number, y: number): number {
  const melt = (xx: number, yy: number) => kindAt(w, xx, Math.min(yy, w.h - 1)) === CELL.magma;
  for (let d = 1; d < BAKED; d++) {
    for (let j = -d; j <= d; j++) {
      if (!melt(x + j, y - d) || !melt(x + j, y + d) || !melt(x - d, y + j) || !melt(x + d, y + j)) return d;
    }
  }
  return BAKED;
}

/** How far a cell lies from the nearest magma, up to `BAKED` (none that near). */
function fromMagma(w: World, x: number, y: number): number {
  for (let d = 1; d < BAKED; d++) {
    for (let j = -d; j <= d; j++) {
      if (kindAt(w, x + j, y - d) === CELL.magma || kindAt(w, x + j, y + d) === CELL.magma) return d;
      if (kindAt(w, x - d, y + j) === CELL.magma || kindAt(w, x + d, y + j) === CELL.magma) return d;
    }
  }
  return BAKED;
}

/** The rock round the magma body, baked redder the nearer it lies. */
function heat(pt: Painter): void {
  const { ctx, w, p } = pt;
  const m = w.site.magma;
  for (let y = pt.oy; y < pt.oy + TILE; y++) {
    for (let x = pt.ox; x < pt.ox + TILE; x++) {
      // The body's box and the feeder under it, and the cells round them.
      if (x < m.cx - m.rx - BAKED || x > m.cx + m.rx + BAKED || y < m.cy - m.ry - BAKED) continue;
      if (!solid(kindAt(w, x, y)) || kindAt(w, x, y) === CELL.magma) continue;
      const d = fromMagma(w, x, y);
      if (d >= BAKED) continue;
      ctx.fillStyle = `rgba(176,54,22,${(0.4 * (BAKED - d)) / (BAKED - 1)})`;
      ctx.fillRect(px(pt, x), py(pt, y), p, p);
    }
  }
}

/** The surface of a column: a lit rim, and what grows there. */
function dressSurface(pt: Painter, x: number): void {
  const { ctx, w, p } = pt;
  const s = w.site.surface[x]!;
  const k = kindAt(w, x, s);
  if (!solid(k) || !sky(w, x, s - 1) || s >= w.seaRow) return;
  const X = px(pt, x);
  const Y = py(pt, s);
  const r = grain(x, s, 303);
  // The sunlit rim.
  const rim: Record<number, string> = {
    [CELL.soil]: 'rgb(84,120,52)',
    [CELL.sand]: 'rgb(240,226,184)',
    [CELL.ash]: 'rgb(206,198,180)',
    [CELL.scoria]: 'rgb(134,96,82)',
    [CELL.clinker]: 'rgb(120,80,60)',
    [CELL.basalt]: 'rgb(84,86,96)',
  };
  ctx.fillStyle = rim[k] ?? 'rgb(120,116,108)';
  ctx.fillRect(X, Y, p, Math.max(1, p / 8));
  if (k === CELL.soil) {
    // Grass, then the jungle: layered leaf masses, darker behind, lit in front, with a trunk here and there.
    const blades = grain(x, s, 304);
    ctx.strokeStyle = 'rgb(70,112,48)';
    ctx.lineWidth = Math.max(1, p / 16);
    for (let i = 0; i < (p >= 16 ? 5 : 2); i++) {
      const gx = X + blades() * p;
      ctx.beginPath();
      ctx.moveTo(gx, Y + 1);
      ctx.lineTo(gx + (blades() - 0.5) * p * 0.2, Y - (0.15 + blades() * 0.2) * p);
      ctx.stroke();
    }
    // Undergrowth over the ground, so the jungle closes along the slope.
    ctx.fillStyle = 'rgb(36,72,36)';
    ctx.beginPath();
    ctx.ellipse(X + p / 2, Y - p * 0.15, p * 0.95, p * 0.6, 0, 0, Math.PI * 2);
    ctx.fill();
    const tall = 1.4 + r() * 1.4;
    if (r() < 0.25) {
      ctx.strokeStyle = 'rgb(58,42,30)';
      ctx.lineWidth = Math.max(1, p / 7);
      ctx.beginPath();
      ctx.moveTo(X + p / 2, Y);
      ctx.lineTo(X + p / 2 + (r() - 0.5) * p * 0.4, Y - tall * p * 0.8);
      ctx.stroke();
    }
    const layers: [string, number, number][] = [
      ['rgb(22,54,32)', 1.3, 0.5],
      ['rgb(34,82,40)', 1.05, 0.3],
      ['rgb(58,112,50)', 0.7, 0.12],
      ['rgb(96,146,70)', 0.32, 0.18],
    ];
    for (const [c, size, up] of layers) {
      ctx.fillStyle = c;
      for (let i = 0; i < 3; i++) {
        const rad = (0.6 + r() * 0.45) * size * p;
        ctx.beginPath();
        ctx.arc(X + (r() * 1.2 - 0.1) * p, Y - (tall * (0.5 + up) - r() * 0.4) * p, rad, 0, Math.PI * 2);
        ctx.fill();
      }
    }
  } else if (k === CELL.sand && r() < 0.4 && s < w.seaRow - 1) {
    // A palm, leaning seaward.
    const lean = (x < w.site.vent ? -1 : 1) * (0.3 + r() * 0.5) * p;
    const h = (2.4 + r() * 1.2) * p;
    const topX = X + p / 2 + lean;
    const topY = Y - h;
    ctx.strokeStyle = 'rgb(112,88,60)';
    ctx.lineWidth = Math.max(1, p / 8);
    ctx.beginPath();
    ctx.moveTo(X + p / 2, Y);
    ctx.quadraticCurveTo(X + p / 2, Y - h * 0.6, topX, topY);
    ctx.stroke();
    ctx.strokeStyle = 'rgb(52,112,52)';
    ctx.lineWidth = Math.max(1, p / 9);
    for (let i = 0; i < 6; i++) {
      const a = -Math.PI / 2 + (i - 2.5) * 0.55 + (r() - 0.5) * 0.2;
      const len = (0.9 + r() * 0.5) * p;
      ctx.beginPath();
      ctx.moveTo(topX, topY);
      ctx.quadraticCurveTo(topX + Math.cos(a) * len * 0.6, topY + Math.sin(a) * len * 0.6 - p * 0.2, topX + Math.cos(a) * len, topY + Math.sin(a) * len + p * 0.35);
      ctx.stroke();
    }
  } else if ((k === CELL.ash || k === CELL.clinker) && r() < 0.25) {
    // A low shrub on bare ground.
    ctx.fillStyle = 'rgb(52,84,44)';
    ctx.beginPath();
    ctx.arc(X + p / 2, Y - p * 0.15, p * (0.25 + r() * 0.2), Math.PI, 0);
    ctx.fill();
  }
}
