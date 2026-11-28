// Loose things on the ground (SPEC 6.7) and things washed up or put down, drawn in code. Each has a few
// variants and, except tracks, a soft dark outline so it reads against the drawn ground detail, which
// never has one. Tracks are drawn faint on purpose: they are for a careful eye.

import { L, isFlat } from '../content/loose.ts';
import { rh } from './tiles.ts';

type G = CanvasRenderingContext2D;

function px(g: G, x: number, y: number, c: string, w = 1, h = 1): void {
  g.fillStyle = c;
  g.fillRect(x, y, w, h);
}

/** A one-pixel line from (x0, y0) to (x1, y1). */
function line(g: G, x0: number, y0: number, x1: number, y1: number, c: string): void {
  const n = Math.max(Math.abs(x1 - x0), Math.abs(y1 - y0));
  for (let k = 0; k <= n; k++) px(g, Math.round(x0 + ((x1 - x0) * k) / Math.max(1, n)), Math.round(y0 + ((y1 - y0) * k) / Math.max(1, n)), c);
}

/**
 * A blade of grass from (x, y) at the root, `len` long, leaning `lean` (sideways per step up) and bending
 * `droop` more each step, so a long one arches over; `root` colours its lowest two pixels.
 */
function blade(g: G, x: number, y: number, lean: number, len: number, droop: number, c: string, root: string): void {
  let bx = x;
  let by = y;
  let dx = lean * 0.5;
  let dy = -1;
  for (let k = 0; k < len; k++) {
    px(g, Math.round(bx), Math.round(by), k < 2 ? root : c);
    dx += droop;
    dy += Math.abs(droop) * 0.9;
    const l = Math.hypot(dx, dy) || 1;
    bx += dx / l;
    by += dy / l;
    if (by > y) break;
  }
}

function outline(c: HTMLCanvasElement, colour: string): void {
  const g = c.getContext('2d')!;
  const d = g.getImageData(0, 0, c.width, c.height);
  const a = (x: number, y: number) => (x < 0 || y < 0 || x >= c.width || y >= c.height ? 0 : d.data[(y * c.width + x) * 4 + 3]!);
  const ring: [number, number][] = [];
  for (let y = 0; y < c.height; y++) for (let x = 0; x < c.width; x++) if (!a(x, y) && (a(x - 1, y) || a(x + 1, y) || a(x, y - 1) || a(x, y + 1))) ring.push([x, y]);
  g.fillStyle = colour;
  for (const [x, y] of ring) g.fillRect(x, y, 1, 1);
}

function stone(g: G, x: number, y: number, w: number, h: number, body: string, lit: string, dark: string): void {
  px(g, x + 1, y, body, w - 2, 1);
  px(g, x, y + 1, body, w, h - 2);
  px(g, x + 1, y + h - 1, dark, w - 2, 1);
  px(g, x + 1, y + 1, lit, Math.max(1, w - 3), 1);
  px(g, x + w - 1, y + 1, dark, 1, h - 2);
}

const STONE_TINT: [string, string, string][] = [
  ['#2a2d36', '#5d6a96', '#14161a'],
  ['#6f736f', '#c4c9c4', '#3b4350'],
  ['#8a4a32', '#c4552b', '#4a2a1e'],
  ['#9a9a92', '#e9ece6', '#5f666c'],
  ['#77746b', '#b3afa3', '#3b3a33'],
];

function paintLoose(g: G, l: number, v: number, stoneTint: number): void {
  const r = (k: number) => rh(v, k, 200 + l);
  switch (l) {
    case L.twigs:
      for (let k = 0; k < 3; k++) {
        const x = 3 + Math.floor(r(k) * 6);
        const y = 8 + Math.floor(r(k + 5) * 5);
        line(g, x, y + (k % 2) * 2, x + 5 + Math.floor(r(k + 9) * 3), y + 2 - (k % 2) * 2, k === 1 ? '#8a6d4c' : '#5e4a36');
      }
      break;
    case L.branch: {
      line(g, 1, 12, 14, 7 + (v % 2), '#5e4a36');
      line(g, 1, 13, 14, 8 + (v % 2), '#3d2f22');
      line(g, 6, 11, 9, 14, '#5e4a36');
      line(g, 10, 9, 12, 5, '#5e4a36');
      for (const [x, y] of [[11, 4], [12, 5], [13, 4], [8, 14], [9, 15], [15, 7]] as const) px(g, x, y, v === 2 ? '#7a6a3a' : '#3d5a36');
      break;
    }
    case L.stones:
      stone(g, 3 + (v % 3), 9, 5, 4, '#8b877b', '#c4c3b8', '#56544d');
      stone(g, 8, 11, 4, 3, '#77746b', '#b3afa3', '#4a4842');
      if (v !== 1) stone(g, 10 - (v % 2) * 6, 7, 3, 3, '#9a978c', '#d0cec4', '#5f5d56');
      break;
    case L.chip: {
      const [body, lit, dark] = STONE_TINT[stoneTint] ?? STONE_TINT[1]!;
      for (let k = 0; k < 3; k++) {
        const x = 3 + Math.floor(r(k) * 9);
        const y = 8 + Math.floor(r(k + 3) * 5);
        px(g, x, y, lit, 2, 1);
        px(g, x, y + 1, body, 3, 1);
        px(g, x + 1, y + 2, dark, 2, 1);
      }
      break;
    }
    case L.grass: {
      // A tuft of dead, pale straw: a dozen blades from one matted root, each its own length and
      // lean, the long ones arching over and the odd one snapped and hanging; darker toward the root.
      const n = 7 + Math.floor(r(0) * 3);
      const sway = (r(1) - 0.5) * 0.3;
      for (let k = 0; k < n; k++) {
        const t = k / (n - 1) - 0.5;
        const len = 5 + r(10 + k) * 7 * (1 - Math.abs(t) * 0.7);
        const lean = t * 2.2 + sway + (r(30 + k) - 0.5) * 0.3;
        const droop = Math.abs(t) > 0.25 && (len > 7 || r(50 + k) < 0.3) ? 0.05 + r(70 + k) * 0.04 : 0;
        blade(g, 8 + t * 4 + (r(90 + k) - 0.5), 14, lean, len, droop * Math.sign(t), k % 3 === 0 ? '#c8b47a' : k % 3 === 1 ? '#e0d3a0' : '#b5a06a', '#8d7a4e');
      }
      px(g, 5, 14, '#7d6c45', 7, 1);
      px(g, 6, 13, '#9c8656', 5, 1);
      break;
    }
    case L.fluff: {
      // Cattails gone to seed: two or three stems of different heights, each with its brown head split
      // and the down bursting out of it in soft lumps, a wisp or two drifting off; a strap leaf arching
      // up among them.
      const n = 2 + Math.floor(r(0) * 2);
      line(g, 4 + Math.floor(r(1) * 3), 15, 2 + Math.floor(r(2) * 3), 6, '#6e7440');
      px(g, 2 + Math.floor(r(2) * 3), 5, '#8a8a4a');
      for (let k = 0; k < n; k++) {
        const x = 5 + k * 3 + Math.floor(r(3 + k) * 2);
        const top = 2 + Math.floor(r(6 + k) * 4);
        const lean = r(9 + k) < 0.5 ? 0 : k % 2 ? 1 : -1;
        line(g, x, 15, x + lean, top + 5, k % 2 ? '#7a7a42' : '#6e7440');
        // The head: a brown cylinder, lit on its left, split open down one side.
        const hx = x + lean;
        px(g, hx, top, '#4a3424', 2, 5);
        px(g, hx, top + 1, '#7a5a3a', 1, 3);
        px(g, hx + 1, top - 1, '#6e7440');
        const side = r(12 + k) < 0.5 ? -1 : 1;
        const burst = 2 + Math.floor(r(15 + k) * 3);
        for (let b = 0; b < burst; b++) {
          const by = top + Math.floor(r(18 + k * 4 + b) * 5);
          const bx = side < 0 ? hx - 1 - Math.floor(r(28 + k * 4 + b) * 2) : hx + 2 + Math.floor(r(28 + k * 4 + b) * 2) - 1;
          px(g, bx, by, '#f2efe6', 2, 2);
          px(g, bx + (side < 0 ? 0 : 1), by + 1, '#cfc8b8');
        }
        if (r(40 + k) < 0.6) px(g, hx + side * (3 + Math.floor(r(43 + k) * 2)), top - 1 - Math.floor(r(46 + k) * 2), '#e9e6dc');
      }
      break;
    }
    case L.driftwood:
      line(g, 2, 11 + (v % 2), 12, 9, '#c9c2ad');
      line(g, 2, 12 + (v % 2), 12, 10, '#9d9584');
      line(g, 9, 9, 12, 6, '#c9c2ad');
      break;
    case L.driftlog:
      px(g, 1, 9, '#d4ccb6', 13, 2);
      px(g, 1, 11, '#a59d89', 13, 2);
      px(g, 0, 10, '#8a8270', 1, 2);
      px(g, 14, 9, '#b8af98', 1, 4);
      px(g, 14, 10, '#8a7f66', 1, 2);
      px(g, 4, 10, '#a59d89', 3, 1);
      px(g, 10, 9, '#ece6d4', 2, 1);
      break;
    case L.stalks: {
      // A stand of tall, stiff stalks gone dry and reddish, not from one root but a few apart, each its
      // own height, with paired leaves curling down off them and a rusty plume of seed at the top.
      const n = 3 + Math.floor(r(0) * 3);
      for (let k = 0; k < n; k++) {
        const x = 3 + Math.floor(((k + r(1 + k) * 0.8) / n) * 10);
        const base = 14 + (r(8 + k) < 0.4 ? 1 : 0);
        const top = 1 + Math.floor(r(12 + k) * 7);
        const tx = x + (r(16 + k) < 0.5 ? (x < 8 ? -1 : 1) * (1 + Math.floor(r(18 + k) * 2)) : 0);
        const stem = k % 2 ? '#7d6a44' : '#86593a';
        line(g, x, base, tx, top + 2, stem);
        // Leaves in pairs down the stalk, drooping.
        for (let y = top + 5; y < base - 2; y += 4) {
          const sx = Math.round(x + ((tx - x) * (base - y)) / (base - top - 2));
          const leaf = r(20 + y + k);
          if (leaf < 0.4) px(g, sx - 1, y + 1, '#6a5a32');
          else if (leaf < 0.8) px(g, sx + 1, y + 1, '#7a6638');
        }
        // The seed plume: rusty, a little lighter at the tip, and a white wisp off it now and then.
        px(g, tx, top, '#a5603e', 1, 3);
        px(g, tx, top - 1, '#c0805a');
        if (r(40 + k) < 0.5) px(g, tx + (k % 2 ? 1 : -1), top, '#9a5a3a');
        if (r(44 + k) < 0.3) px(g, tx + (k % 2 ? -1 : 1), top - 2, '#e9e6dc');
      }
      break;
    }
    case L.cones:
      for (let k = 0; k < 2 + (v % 2); k++) {
        const x = 3 + k * 4 + Math.floor(r(k) * 2);
        const y = 9 + Math.floor(r(k + 4) * 3);
        px(g, x, y, '#7a5a3a', 3, 4);
        px(g, x + 1, y - 1, '#5e4430');
        px(g, x, y + 1, '#a07850');
        px(g, x + 2, y + 2, '#4a3424');
      }
      break;
    case L.feather: {
      // A grey-white feather lying on its side: dark quill, a soft vane, a dark tip.
      const rows = ['...........k', '.........wwk', '.......wwwg.', '.....wwwgg..', '....wwgg....', '...wgg......', '..kg........', '.k..........'];
      rows.forEach((row, y) => {
        for (let x = 0; x < row.length; x++) {
          const ch = row[x];
          if (ch === '.') continue;
          px(g, x + 2 + (v % 2), y + 6, ch === 'k' ? '#3b3b36' : ch === 'w' ? '#eceee8' : '#bfc4bf');
        }
      });
      break;
    }
    case L.diggings: {
      // Earth torn up and thrown back: a dark scrape, clods round it, raked claw lines, a pale skin or two.
      const cx = 7 + (v % 2);
      for (let y = -3; y <= 3; y++) {
        for (let x = -5; x <= 5; x++) {
          const e = (x * x) / 30 + (y * y) / 10 + (r(20 + ((x + 5) * 7 + y + 3) % 40) - 0.5) * 0.35;
          if (e < 1) px(g, cx + x, 10 + y, e < 0.45 ? '#2f241a' : '#4a3a2a');
        }
      }
      for (let k = 0; k < 3; k++) line(g, cx - 3 + k * 2, 8, cx - 2 + k * 2, 12, '#21180f');
      for (let k = 0; k < 6; k++) px(g, Math.floor(1 + r(k) * 14), Math.floor(5 + r(k + 6) * 10), r(k + 12) < 0.5 ? '#5a4632' : '#3e3024', 2, 1);
      px(g, cx + 3, 9, '#e4dcc4', 2, 1);
      if (v !== 1) px(g, cx - 4, 12, '#d8cfb2', 1, 1);
      break;
    }
    case L.nibbled: {
      // Two or three small brown caps, bites taken out of their rims, and crumbs about.
      const n = 2 + (v % 2);
      for (let k = 0; k < n; k++) {
        const x = 3 + k * 4 + Math.floor(r(k) * 2);
        const y = 9 + Math.floor(r(k + 3) * 3);
        px(g, x + 1, y + 2, '#d8cbb0', 1, 2);
        px(g, x, y, '#8a5a34', 3, 2);
        px(g, x + 1, y - 1, '#a6703f');
        px(g, x, y, '#b98a58');
        // The bite: a notch out of the rim.
        g.clearRect(x + (k % 2 ? 0 : 2), y, 1, 1);
      }
      for (let k = 0; k < 3; k++) px(g, Math.floor(2 + r(k + 9) * 12), Math.floor(12 + r(k + 12) * 3), '#c2a47a');
      break;
    }
    case L.midden: {
      // A low heap of chewed cone scales, rusty brown and speckled, a few whole cones on top.
      for (let y = -3; y <= 2; y++) {
        for (let x = -6; x <= 6; x++) {
          if ((x * x) / 40 + (y * y) / 9 > 1) continue;
          const n = r(30 + ((x + 6) * 6 + y + 3) % 60);
          px(g, 8 + x, 12 + y, n < 0.3 ? '#5e3f26' : n < 0.7 ? '#7a5434' : n < 0.92 ? '#94683f' : '#b68a5a');
        }
      }
      for (const [x, y] of [[5, 8], [9, 9], [11, 8]] as const) {
        if (x === 11 && v === 2) continue;
        px(g, x, y, '#6a4a2e', 2, 3);
        px(g, x, y, '#9a6e44');
        px(g, x + 1, y + 2, '#4a3220');
      }
      break;
    }
    case L.nest: {
      // A shallow cup of pale grass, darker inside, with speckled eggs.
      for (let y = -3; y <= 3; y++) {
        for (let x = -5; x <= 5; x++) {
          const e = (x * x) / 26 + (y * y) / 9;
          if (e > 1) continue;
          px(g, 8 + x, 11 + y, e > 0.55 ? (r(40 + ((x + 5) * 7 + y + 3) % 50) < 0.5 ? '#c8b47a' : '#a8925e') : '#6e5a3a');
        }
      }
      line(g, 3, 10, 6, 8, '#d9c890');
      line(g, 10, 8, 13, 10, '#d9c890');
      const eggs = v === 0 ? 3 : v === 1 ? 2 : 4;
      for (let k = 0; k < eggs; k++) {
        const x = 5 + (k % 2) * 3 + (k > 1 ? 1 : 0);
        const y = 10 + (k > 1 ? 1 : 0) - (k % 2);
        px(g, x, y, '#e6dcc6', 2, 2);
        px(g, x + 1, y + 1, '#8a7a62');
      }
      break;
    }
    case L.pool: {
      // Rainwater in a hollow of the rock: a dark wet rim, the water dark with the sky in it, a glint.
      const w0 = 5 + (v % 2);
      for (let y = -3; y <= 3; y++) {
        for (let x = -w0 - 1; x <= w0 + 1; x++) {
          const e = (x * x) / ((w0 + 1) * (w0 + 1)) + (y * y) / 10 + (r(50 + ((x + 7) * 7 + y + 3) % 60) - 0.5) * 0.2;
          if (e > 1) continue;
          px(g, 8 + x, 10 + y, e > 0.7 ? 'rgba(40,44,46,0.55)' : y < 0 ? '#5d7a86' : '#3c5560');
        }
      }
      px(g, 5, 8, '#a9c3cc', 4, 1);
      px(g, 10, 9, '#e9f2f4', 1, 1);
      break;
    }
    case L.tracksHare:
      for (const [x, y] of [[5, 4], [6, 6], [9, 9], [10, 11], [6, 13]] as const) {
        px(g, x, y, 'rgba(40,32,24,0.35)', 2, 1);
        px(g, x + 3, y, 'rgba(40,32,24,0.35)', 1, 1);
      }
      break;
    case L.tracksElk:
      for (const [x, y] of [[4, 3], [9, 7], [5, 11]] as const) {
        px(g, x, y, 'rgba(40,32,24,0.4)', 1, 3);
        px(g, x + 2, y, 'rgba(40,32,24,0.4)', 1, 3);
      }
      break;
    case L.tracksBear:
      for (const [x, y] of [[3, 3], [9, 9]] as const) {
        px(g, x, y + 2, 'rgba(40,32,24,0.4)', 4, 3);
        for (let k = 0; k < 5; k++) px(g, x + k - 0.5, y, 'rgba(40,32,24,0.4)', 1, 1);
      }
      break;
    case L.tracksCougar:
      for (const [x, y] of [[4, 2], [8, 7], [5, 12]] as const) {
        px(g, x, y + 2, 'rgba(40,32,24,0.38)', 3, 2);
        for (let k = 0; k < 4; k++) px(g, x - 1 + k + (k > 1 ? 1 : 0) - 1, y, 'rgba(40,32,24,0.38)', 1, 1);
      }
      break;
  }
}

export class LooseArt {
  private readonly cache = new Map<string, HTMLCanvasElement>();
  private readonly undrawn = new Set<string>();

  /** A loose thing's drawing, variant `v`; `stone` tints a chip. */
  get(l: number, v: number, stone = 1): HTMLCanvasElement {
    const key = `${l}:${v}:${stone}`;
    let c = this.cache.get(key);
    if (!c) {
      c = document.createElement('canvas');
      c.width = 16;
      c.height = 16;
      paintLoose(c.getContext('2d')!, l, v, stone);
      if (!isFlat(l)) outline(c, l === L.nibbled ? 'rgba(18,20,24,0.35)' : 'rgba(18,20,24,0.55)');
      this.cache.set(key, c);
    }
    return c;
  }

  /** Something put down or washed up, drawn as what it is when there's a drawing for it. */
  item(k: string): HTMLCanvasElement | null {
    const key = `item:${k}`;
    if (this.undrawn.has(key)) return null;
    if (this.cache.has(key)) return this.cache.get(key)!;
    const c = document.createElement('canvas');
    c.width = 16;
    c.height = 16;
    const g = c.getContext('2d')!;
    if (k === 'cord') {
      for (let a = 0; a < 3; a++) {
        const r = 2 + a;
        for (let t = 0; t < 12; t++) px(g, Math.round(8 + Math.cos(t / 1.9) * r), Math.round(11 + Math.sin(t / 1.9) * r * 0.6), a % 2 ? '#2a2d36' : '#5a5f6a');
      }
      line(g, 12, 11, 15, 8, '#2a2d36');
    } else if (k === 'peanuts') {
      px(g, 5, 8, '#d8a23a', 7, 6);
      px(g, 5, 7, '#c4552b', 7, 1);
      px(g, 6, 10, '#9a3a32', 4, 2);
      px(g, 11, 9, '#e8c070', 1, 4);
      px(g, 4, 13, '#c9a06a', 2, 1);
    } else if (k === 'metal-scrap') {
      for (let y = 0; y < 5; y++) px(g, 3 + y, 8 + y, '#c4c9c4', 8 - y, 1);
      px(g, 4, 9, '#e9ece6', 3, 1);
      px(g, 9, 12, '#8f979a', 3, 1);
    } else {
      this.undrawn.add(key);
      return null;
    }
    outline(c, 'rgba(18,20,24,0.55)');
    this.cache.set(key, c);
    return c;
  }
}
