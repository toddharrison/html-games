// The kid's map (SPEC 6.4): the valley as the survivor would draw it on a page torn from a notebook.
// Only what they have seen and learned, not to scale: what's near camp drawn big, what's far squeezed
// small, north still up, every line a little wobbly. Water as crayon blobs, streams as squiggles,
// mountains as peaks, forest as little trees, trails dotted, and the places they know with their own
// labels ("PLANE", "camp", "BEAR!!", "good berries"). A "me" only when they're near somewhere drawn on
// it. Render only: it reads the state and the world and never feeds back.

import { BAND, F, FLAG, T, WATER } from '../content/terrain.ts';
import { PLANTS, REMEDIES } from '../content/decks.ts';
import { fact, lookName } from '../sim/knowledge.ts';
import type { GameState } from '../sim/state.ts';
import { isExplored } from '../sim/step.ts';
import { clock } from '../sim/time.ts';
import { idx, type World } from '../sim/world.ts';
import { perlin } from '../sim/worldgen/noise.ts';
import { hashString } from '../sim/rng.ts';
import { rh } from './tiles.ts';

/** The page, in pixels. */
export const KID_MAP_SIZE = 720;
/** Tiles to a cell of the rough survey the drawing is made from. */
const CELL = 4;
const HAND = '"Comic Sans MS", "Chalkboard SE", "Marker Felt", "Comic Neue", cursive';
const PENCIL = '#4a4438';
const PAPER = '#efe6cc';
const RULE = 'rgba(110,150,190,0.28)';
const MARGIN = 'rgba(200,80,80,0.45)';
const WATER_INK = '#3f6f9a';
const WATER_CRAYON = 'rgba(90,150,205,0.55)';
const ICE_INK = '#7f9fb5';
const TREE_INK = '#4d7a3a';
const ROCK_INK = '#6b6152';
const RED = '#b23a2e';

type Pt = [number, number];

/** Where things go on the page: a fisheye about home, scaled to fit what's known, wobbled by hand. */
interface Page {
  at(x: number, y: number): Pt;
  /** About how many page pixels a tile spans near (x, y). */
  scale(x: number, y: number): number;
}

function makePage(state: GameState, world: World, home: Pt, seed: number): Page {
  const S = KID_MAP_SIZE;
  const bend = (x: number, y: number): Pt => {
    const dx = x - home[0];
    const dy = y - home[1];
    const r = Math.hypot(dx, dy);
    if (r < 1e-6) return [0, 0];
    // Near home at full size; further out, squeezed more and more (as remembered, not as measured).
    const rr = 12 * Math.pow(r / 12, r < 12 ? 1 : 0.72);
    return [(dx / r) * rr, (dy / r) * rr];
  };
  // Fit what's been seen onto the page.
  let x0 = Infinity;
  let y0 = Infinity;
  let x1 = -Infinity;
  let y1 = -Infinity;
  const fitIn = (x: number, y: number) => {
    const [bx, by] = bend(x, y);
    x0 = Math.min(x0, bx);
    y0 = Math.min(y0, by);
    x1 = Math.max(x1, bx);
    y1 = Math.max(y1, by);
  };
  fitIn(home[0], home[1]);
  for (let y = 0; y < world.size; y += 2) for (let x = 0; x < world.size; x += 2) if (isExplored(state, idx(x, y))) fitIn(x, y);
  // Below the title and the day count, inside the margins.
  const top = 130;
  const bottom = S - 40;
  const left = 70;
  const right = S - 40;
  // As big as the page allows, up to about 20 px a tile near home: what's known fills the page, the way
  // a kid draws it, and only gets smaller as more is added round it.
  const k = Math.min(20, (right - left) / Math.max(x1 - x0, 24), (bottom - top) / Math.max(y1 - y0, 24));
  const cx = (x0 + x1) / 2;
  const cy = (y0 + y1) / 2;
  const at = (x: number, y: number): Pt => {
    const [bx, by] = bend(x, y);
    const wx = perlin(seed + 1, x / 30, y / 30) * 10;
    const wy = perlin(seed + 2, x / 30, y / 30) * 10;
    return [(left + right) / 2 + (bx - cx) * k + wx, (top + bottom) / 2 + (by - cy) * k + wy];
  };
  return {
    at,
    scale(x, y) {
      const [ax, ay] = at(x, y);
      const [bx, by] = at(x + 2, y);
      return Math.max(1.2, Math.hypot(bx - ax, by - ay) / 2);
    },
  };
}

/** A wobbly pencil line through points. */
function pencil(g: CanvasRenderingContext2D, pts: Pt[], col: string, width: number, salt: number): void {
  if (pts.length < 2) return;
  g.strokeStyle = col;
  g.lineWidth = width;
  g.lineCap = 'round';
  g.lineJoin = 'round';
  g.beginPath();
  g.moveTo(pts[0]![0], pts[0]![1]);
  for (let k = 1; k < pts.length; k++) {
    const [ax, ay] = pts[k - 1]!;
    const [bx, by] = pts[k]!;
    const mx = (ax + bx) / 2 + (rh(k, salt, 501) - 0.5) * 2.4;
    const my = (ay + by) / 2 + (rh(salt, k, 502) - 0.5) * 2.4;
    g.quadraticCurveTo(mx, my, bx, by);
  }
  g.stroke();
}

/** The box a line of text written at (x, y) takes up. */
function textBox(x: number, y: number, w: number, size: number): number[] {
  return [x - 4, y - size - 2, x + w + 4, y + 5];
}

/** Is the box on the map's part of the page and clear of everything kept clear so far? */
function free(box: number[], placed: number[][]): boolean {
  if (placed.some((b) => !(box[2]! < b[0]! || box[0]! > b[2]! || box[3]! < b[1]! || box[1]! > b[3]!))) return false;
  return !(box[0]! < 8 || box[2]! > KID_MAP_SIZE - 8 || box[1]! < 8 || box[3]! > KID_MAP_SIZE - 8);
}

/**
 * Text in the kid's hand, tilted a little, with a box for keeping labels apart. `halo`: the pencil rubbed
 * out round the letters first, so a label over a creek or the trees still reads.
 */
function write(g: CanvasRenderingContext2D, text: string, x: number, y: number, size: number, col: string, salt: number, placed: number[][], halo = false): boolean {
  g.font = `${size}px ${HAND}`;
  const box = textBox(x, y, g.measureText(text).width, size);
  if (!free(box, placed)) return false;
  placed.push(box);
  hand(g, text, x, y, size, col, salt, halo);
  return true;
}

/** Text in the kid's hand, wherever it's put. */
function hand(g: CanvasRenderingContext2D, text: string, x: number, y: number, size: number, col: string, salt: number, halo = false): void {
  g.font = `${size}px ${HAND}`;
  g.save();
  g.translate(x, y);
  g.rotate((rh(salt, 3, 503) - 0.5) * 0.12);
  if (halo) {
    g.strokeStyle = 'rgba(239,230,204,0.9)';
    g.lineWidth = 5;
    g.lineJoin = 'round';
    g.strokeText(text, 0, 0);
  }
  g.fillStyle = col;
  g.fillText(text, 0, 0);
  g.restore();
}

/** Pencil already on the page: every pixel darker than the paper and its ruled lines (water's light wash doesn't count). */
function inkOf(g: CanvasRenderingContext2D): Uint8Array {
  const S = KID_MAP_SIZE;
  const d = g.getImageData(0, 0, S, S).data;
  const ink = new Uint8Array(S * S);
  for (let i = 0; i < S * S; i++) ink[i] = 673 - d[i * 4]! - d[i * 4 + 1]! - d[i * 4 + 2]! > 110 ? 1 : 0;
  return ink;
}

/** How much is drawn under a box (every other pixel counted). */
function inkIn(ink: Uint8Array, box: number[]): number {
  const S = KID_MAP_SIZE;
  let n = 0;
  for (let y = Math.max(0, Math.floor(box[1]!)); y < Math.min(S, box[3]!); y += 2) {
    for (let x = Math.max(0, Math.floor(box[0]!)); x < Math.min(S, box[2]!); x += 2) n += ink[y * S + x]!;
  }
  return n;
}

/**
 * A label beside a point: of the places round it that are clear of other labels and marks (right, left,
 * above, below, and the corners, from just beside it out to 40 px), the one that's nearest for what's drawn
 * under it: each pixel farther out costs as much as a few of pencil under the words (2026-11-29, the user:
 * "the labels on the map are too far from the items they mark"; it was the least pencil, however far).
 * Written with a halo, and one pushed out a way gets a pencil line back to its mark.
 */
function label(g: CanvasRenderingContext2D, text: string, p: Pt, size: number, col: string, salt: number, placed: number[][], ink: Uint8Array | null): void {
  g.font = `${size}px ${HAND}`;
  const w = g.measureText(text).width;
  let best: { x: number; y: number; cost: number } | null = null;
  for (const d of [10, 15, 22, 30, 40]) {
    const c = d * 0.7;
    const tries: Pt[] = [
      [p[0] + d, p[1] + 5],
      [p[0] - d - w, p[1] + 5],
      [p[0] - w / 2, p[1] - d + 3],
      [p[0] - w / 2, p[1] + d + 12],
      [p[0] + c, p[1] - c + 3],
      [p[0] - c - w, p[1] - c + 3],
      [p[0] + c, p[1] + c + 10],
      [p[0] - c - w, p[1] + c + 10],
    ];
    for (const [x, y] of tries) {
      const box = textBox(x, y, w, size);
      if (!free(box, placed)) continue;
      const cost = (ink ? inkIn(ink, box) : 0) + LABEL_REACH * d;
      if (!best || cost < best.cost) best = { x, y, cost };
    }
  }
  if (!best || !write(g, text, best.x, best.y, size, col, salt, placed, true)) return;
  // How far the words ended up from the mark: past a little way, a line back to it.
  const box = textBox(best.x, best.y, w, size);
  const nx = Math.max(box[0]! + 4, Math.min(box[2]! - 4, p[0]));
  const ny = Math.max(box[1]! + 3, Math.min(box[3]! - 3, p[1]));
  const gap = Math.hypot(nx - p[0], ny - p[1]);
  if (gap > 18) {
    const k = (gap - 8) / gap;
    pencil(g, [[nx, ny], [nx + (p[0] - nx) * k, ny + (p[1] - ny) * k]], 'rgba(74,68,56,0.55)', 1, salt);
  }
}

/** What a pixel farther from its mark costs a label, in pixels of pencil under its words. */
const LABEL_REACH = 6;

/** A line of the key under the map: the mark as it's drawn on the map, and what it means. */
interface KeyEntry {
  icon: string;
  tint?: string;
  text: string;
  col: string;
}

/**
 * Something drawn on the map that the mouse can be over (2026-11-29, the user: "allow mouseover on the map to
 * tell you what the thing is"): where it is on the page, how near counts, and what it is. Of those the mouse
 * is near, the lowest `rank` wins (me, then the places, then creeks, then mountains and forest, then water
 * and ice), then the nearest.
 */
export interface MapSpot {
  x: number;
  y: number;
  r: number;
  text: string;
  rank: number;
}

/** What's under a point of the page, or null. */
export function spotAt(spots: readonly MapSpot[], x: number, y: number): MapSpot | null {
  let best: MapSpot | null = null;
  let bestD = Infinity;
  for (const sp of spots) {
    const d = Math.hypot(sp.x - x, sp.y - y);
    if (d > sp.r) continue;
    if (!best || sp.rank < best.rank || (sp.rank === best.rank && d < bestD)) [best, bestD] = [sp, d];
  }
  return best;
}

// ---- Little drawings ----

/** A fir as a kid draws it: a trunk and a pointed top, crayoned green. */
function tree(g: CanvasRenderingContext2D, x: number, y: number, s: number, salt: number): void {
  const h = 9 * s;
  const w = h * (0.3 + rh(salt, 1, 504) * 0.1);
  pencil(g, [[x, y], [x, y - h * 0.3]], '#6b5236', 1.3, salt);
  g.fillStyle = 'rgba(95,150,70,0.55)';
  g.beginPath();
  g.moveTo(x - w, y - h * 0.25);
  g.lineTo(x + (rh(salt, 2, 504) - 0.5) * 2, y - h);
  g.lineTo(x + w, y - h * 0.25);
  g.closePath();
  g.fill();
  pencil(g, [[x - w, y - h * 0.25], [x, y - h], [x + w, y - h * 0.25], [x - w, y - h * 0.25]], TREE_INK, 1.3, salt + 1);
}

/** A mountain: a peak with a shoulder, the paper showing through (so the ones in front hide the ones behind), snow on top if high. */
function mountain(g: CanvasRenderingContext2D, x: number, y: number, s: number, snowy: boolean, salt: number): void {
  const w = 14 * s;
  const h = (13 + rh(salt, 1, 505) * 6) * s;
  const lean = (rh(salt, 2, 505) - 0.5) * w * 0.5;
  const pts: Pt[] = [[x - w, y], [x - w * 0.35 + lean * 0.5, y - h * 0.55], [x + lean, y - h], [x + w * 0.4 + lean * 0.5, y - h * 0.5], [x + w, y]];
  g.fillStyle = PAPER;
  g.beginPath();
  g.moveTo(pts[0]![0], pts[0]![1]);
  for (const [px, py] of pts) g.lineTo(px, py);
  g.closePath();
  g.fill();
  if (snowy) {
    g.fillStyle = 'rgba(225,236,245,0.95)';
    g.beginPath();
    g.moveTo(x + lean - w * 0.3, y - h * 0.62);
    g.lineTo(x + lean, y - h);
    g.lineTo(x + lean + w * 0.28, y - h * 0.65);
    g.lineTo(x + lean + w * 0.08, y - h * 0.72);
    g.closePath();
    g.fill();
    pencil(g, [[x + lean - w * 0.3, y - h * 0.62], [x + lean - w * 0.12, y - h * 0.7], [x + lean + w * 0.08, y - h * 0.62], [x + lean + w * 0.28, y - h * 0.65]], ICE_INK, 1.1, salt + 1);
  }
  pencil(g, pts, ROCK_INK, 1.6, salt);
  // A shaded side, a few strokes.
  for (let k = 1; k <= 3; k++) pencil(g, [[x + lean + k * w * 0.12, y - h + k * h * 0.2], [x + lean + k * w * 0.18, y - h * 0.15]], 'rgba(107,97,82,0.45)', 1, salt + 2 + k);
}

/** Smooth a line by cutting its corners (Chaikin), keeping its ends. */
function smooth(pts: Pt[], times = 2): Pt[] {
  let p = pts;
  for (let t = 0; t < times && p.length > 2; t++) {
    const out: Pt[] = [p[0]!];
    for (let k = 0; k < p.length - 1; k++) {
      const [ax, ay] = p[k]!;
      const [bx, by] = p[k + 1]!;
      out.push([ax * 0.75 + bx * 0.25, ay * 0.75 + by * 0.25], [ax * 0.25 + bx * 0.75, ay * 0.25 + by * 0.75]);
    }
    out.push(p[p.length - 1]!);
    p = out;
  }
  return p;
}

function icon(g: CanvasRenderingContext2D, kind: string, x: number, y: number, salt: number, tint = PENCIL): void {
  const ln = (pts: Pt[], col = PENCIL, w = 1.6) => pencil(g, pts, col, w, salt++);
  const dot = (dx: number, dy: number, r: number, col: string) => {
    g.fillStyle = col;
    g.beginPath();
    g.arc(x + dx, y + dy, r, 0, Math.PI * 2);
    g.fill();
  };
  switch (kind) {
    case 'plane':
      ln([[x - 11, y], [x + 11, y]], PENCIL, 2.2);
      ln([[x - 2, y - 9], [x + 2, y + 9]], PENCIL, 2);
      ln([[x - 11, y - 4], [x - 9, y + 4]], PENCIL, 1.6);
      break;
    case 'tail':
      ln([[x - 8, y + 4], [x + 6, y + 4], [x + 4, y - 8], [x, y - 8], [x - 2, y + 4]], PENCIL, 1.6);
      break;
    case 'camp':
      ln([[x - 9, y + 5], [x, y - 8], [x + 9, y + 5], [x - 9, y + 5]], '#7a5a2e', 1.8);
      ln([[x, y - 8], [x, y + 5]], '#7a5a2e', 1.2);
      ln([[x + 12, y + 5], [x + 14, y - 1], [x + 16, y + 3], [x + 18, y - 3], [x + 19, y + 5]], RED, 1.6);
      break;
    case 'cave':
      g.fillStyle = '#3a342c';
      g.beginPath();
      g.ellipse(x, y + 3, 7, 6, 0, Math.PI, 0);
      g.fill();
      ln([[x - 11, y + 3], [x - 6, y - 7], [x + 6, y - 7], [x + 11, y + 3]], ROCK_INK, 1.4);
      break;
    case 'berries':
      // Crayoned, and gone round in pencil so pale ones show on the paper.
      for (const [dx, dy] of [[-3, 0], [3, 0], [0, -4]] as const) {
        dot(dx, dy, 2.6, tint);
        g.strokeStyle = 'rgba(74,68,56,0.6)';
        g.lineWidth = 0.8;
        g.beginPath();
        g.arc(x + dx, y + dy, 2.7, 0, Math.PI * 2);
        g.stroke();
      }
      break;
    case 'bad-food':
      // The berries, crossed out in red.
      icon(g, 'berries', x, y, salt, tint);
      ln([[x - 7, y - 8], [x + 7, y + 5]], RED, 2.2);
      ln([[x + 7, y - 8], [x - 7, y + 5]], RED, 2.2);
      break;
    case 'falls':
      ln([[x - 4, y - 7], [x - 4, y + 6]], WATER_INK, 1.4);
      ln([[x, y - 8], [x, y + 7]], WATER_INK, 1.4);
      ln([[x + 4, y - 7], [x + 4, y + 6]], WATER_INK, 1.4);
      break;
    case 'snag':
      ln([[x, y + 8], [x, y - 2], [x - 4, y - 9]], '#6b5236', 1.8);
      ln([[x, y - 2], [x + 4, y - 8]], '#6b5236', 1.8);
      ln([[x + 7, y - 10], [x + 4, y - 5], [x + 8, y - 5], [x + 5, y]], '#c9a227', 1.4);
      break;
    case 'bones':
      g.strokeStyle = PENCIL;
      g.lineWidth = 1.4;
      g.beginPath();
      g.arc(x, y - 2, 5, 0, Math.PI * 2);
      g.stroke();
      dot(-2, -3, 1.2, PENCIL);
      dot(2, -3, 1.2, PENCIL);
      ln([[x - 7, y + 7], [x + 7, y + 5]]);
      break;
    case 'arch':
      ln([[x - 9, y + 6], [x - 8, y - 4], [x - 3, y - 9], [x + 3, y - 9], [x + 8, y - 4], [x + 9, y + 6]], ROCK_INK, 2.2);
      ln([[x - 4, y + 6], [x - 3, y - 2], [x + 3, y - 2], [x + 4, y + 6]], ROCK_INK, 1.4);
      break;
    case 'tarn':
      g.fillStyle = WATER_CRAYON;
      g.beginPath();
      g.ellipse(x, y, 8, 5, 0, 0, Math.PI * 2);
      g.fill();
      g.strokeStyle = WATER_INK;
      g.lineWidth = 1.3;
      g.stroke();
      break;
    case 'avalanche':
      for (const dx of [-6, 0, 6]) ln([[x + dx, y - 7], [x + dx, y + 6], [x + dx - 2, y + 3], [x + dx, y + 6], [x + dx + 2, y + 3]], ROCK_INK, 1.2);
      break;
    case 'dam':
      for (let k = -2; k <= 2; k++) ln([[x + k * 3 - 2, y - 4], [x + k * 3 + 2, y + 4]], '#6b5236', 1.4);
      break;
    case 'ford':
      // Stepping stones in a row across the water.
      for (const [dx, dy] of [[-8, 2], [-3, -1], [2, 1], [7, -2]] as const) dot(dx, dy, 2.2, '#8a8478');
      ln([[x - 11, y + 5], [x + 11, y + 4]], '#5b84a8', 1.2);
      break;
    case 'log':
      ln([[x - 11, y + 1], [x + 11, y - 1]], '#6b5236', 4);
      ln([[x - 11, y + 1], [x + 11, y - 1]], '#8a6a44', 1.5);
      ln([[x - 12, y - 3], [x - 11, y + 5]], '#3a2c20', 1.6);
      break;
    case 'carcass':
    case 'x':
      ln([[x - 6, y - 6], [x + 6, y + 6]], RED, 2);
      ln([[x + 6, y - 6], [x - 6, y + 6]], RED, 2);
      break;
    case 'lookout':
      ln([[x - 8, y + 6], [x, y - 6], [x + 8, y + 6]], ROCK_INK, 1.4);
      ln([[x, y - 6], [x, y - 15]], PENCIL, 1.2);
      g.fillStyle = RED;
      g.beginPath();
      g.moveTo(x, y - 15);
      g.lineTo(x + 7, y - 12);
      g.lineTo(x, y - 9);
      g.fill();
      break;
    case 'knoll':
      ln([[x - 10, y + 5], [x - 4, y - 3], [x + 4, y - 3], [x + 10, y + 5]], ROCK_INK, 1.6);
      break;
    case 'spark':
      dot(0, 2, 5, '#8a8274');
      ln([[x + 5, y - 9], [x + 7, y - 4]], '#d9952a', 1.4);
      ln([[x + 9, y - 7], [x + 6, y - 5]], '#d9952a', 1.4);
      break;
    case 'holes':
      // Burrows: little dark holes among stones.
      for (const [dx, dy] of [[-6, 2], [1, -3], [6, 4]] as const) {
        g.fillStyle = '#3a342c';
        g.beginPath();
        g.ellipse(x + dx, y + dy, 2.6, 1.8, 0, 0, Math.PI * 2);
        g.fill();
      }
      break;
    // The key's marks for what's drawn all over the map.
    case 'ice':
      g.fillStyle = 'rgba(235,242,247,0.95)';
      g.beginPath();
      g.ellipse(x, y, 11, 7, 0, 0, Math.PI * 2);
      g.fill();
      g.strokeStyle = ICE_INK;
      g.lineWidth = 1.4;
      g.stroke();
      break;
    case 'creek':
      ln([[x - 12, y + 3], [x - 6, y - 3], [x, y + 2], [x + 6, y - 2], [x + 12, y + 2]], 'rgba(110,165,215,0.5)', 5);
      ln([[x - 12, y + 3], [x - 6, y - 3], [x, y + 2], [x + 6, y - 2], [x + 12, y + 2]], WATER_INK, 2.2);
      break;
    case 'trail':
      g.setLineDash([2, 5]);
      ln([[x - 12, y + 3], [x - 4, y - 1], [x + 4, y + 2], [x + 12, y - 2]], '#8a6a44', 1.3);
      g.setLineDash([]);
      break;
    case 'mountain':
      mountain(g, x, y + 7, 0.9, true, salt);
      break;
    case 'tree':
      tree(g, x - 5, y + 7, 1.1, salt);
      tree(g, x + 5, y + 6, 1, salt + 3);
      break;
    case 'me':
      g.strokeStyle = RED;
      g.lineWidth = 1.6;
      g.beginPath();
      g.arc(x, y - 9, 3, 0, Math.PI * 2);
      g.stroke();
      ln([[x, y - 6], [x, y + 2]], RED, 1.6);
      ln([[x - 4, y - 3], [x + 4, y - 3]], RED, 1.4);
      ln([[x, y + 2], [x - 3, y + 7]], RED, 1.4);
      ln([[x, y + 2], [x + 3, y + 7]], RED, 1.4);
      break;
  }
}

// ---- The drawing ----

/**
 * A smooth blob from points (metaballs): each point pulls the field up near it, and the blob is where
 * the field is over a half. Built on a coarse
 * grid and read smoothly, so its edge is a soft curve.
 */
function blobField(points: { x: number; y: number; r: number }[]): (x: number, y: number) => number {
  const S = KID_MAP_SIZE;
  const STEP = 3;
  const n = Math.ceil(S / STEP) + 1;
  const f = new Float32Array(n * n);
  for (const p of points) {
    const reach = p.r * 2.2;
    const gx0 = Math.max(0, Math.floor((p.x - reach) / STEP));
    const gx1 = Math.min(n - 1, Math.ceil((p.x + reach) / STEP));
    const gy0 = Math.max(0, Math.floor((p.y - reach) / STEP));
    const gy1 = Math.min(n - 1, Math.ceil((p.y + reach) / STEP));
    for (let gy = gy0; gy <= gy1; gy++) {
      for (let gx = gx0; gx <= gx1; gx++) {
        const d2 = ((gx * STEP - p.x) ** 2 + (gy * STEP - p.y) ** 2) / (p.r * p.r);
        if (d2 >= 4.84) continue;
        const v = (1 - d2 / 4.84) ** 2;
        f[gy * n + gx]! += v;
      }
    }
  }
  return (x, y) => {
    const fx = Math.min(n - 1.001, Math.max(0, x / STEP));
    const fy = Math.min(n - 1.001, Math.max(0, y / STEP));
    const x0 = Math.floor(fx);
    const y0 = Math.floor(fy);
    const u = fx - x0;
    const v = fy - y0;
    const a = f[y0 * n + x0]! + (f[y0 * n + x0 + 1]! - f[y0 * n + x0]!) * u;
    const b = f[(y0 + 1) * n + x0]! + (f[(y0 + 1) * n + x0 + 1]! - f[(y0 + 1) * n + x0]!) * u;
    return a + (b - a) * v;
  };
}

/** Fill where `inside` holds with crayon scribble (or solid), and run a pencil line round its edge. */
/** Fill the area `inside` with crayon, with a pencil edge; returns its mask (opaque inside), to keep other lines out of it. */
function crayon(g: CanvasRenderingContext2D, inside: (x: number, y: number) => boolean, fill: string, edge: string | null, salt: number, solid = false): HTMLCanvasElement {
  const S = KID_MAP_SIZE;
  const mask = document.createElement('canvas');
  mask.width = mask.height = S;
  const mg = mask.getContext('2d')!;
  const img = mg.createImageData(S, S);
  const on = new Uint8Array(S * S);
  for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) if (inside(x, y)) (on[y * S + x] = 1), (img.data[(y * S + x) * 4 + 3] = 255);
  mg.putImageData(img, 0, 0);
  const fillC = document.createElement('canvas');
  fillC.width = fillC.height = S;
  const fg = fillC.getContext('2d')!;
  if (solid) {
    fg.fillStyle = fill;
    fg.fillRect(0, 0, S, S);
  } else {
    fg.strokeStyle = fill;
    fg.lineWidth = 3;
    fg.lineCap = 'round';
    for (let k = -S; k < S; k += 5) {
      fg.beginPath();
      fg.moveTo(k + (rh(k, salt, 510) - 0.5) * 4, 0);
      fg.lineTo(k + S * 0.7 + (rh(salt, k, 511) - 0.5) * 6, S);
      fg.stroke();
    }
  }
  fg.globalCompositeOperation = 'destination-in';
  fg.drawImage(mask, 0, 0);
  g.drawImage(fillC, 0, 0);
  if (!edge) return mask;
  const at = (x: number, y: number) => x >= 0 && y >= 0 && x < S && y < S && on[y * S + x] === 1;
  g.fillStyle = edge;
  for (let y = 0; y < S; y++) {
    for (let x = 0; x < S; x++) {
      if (!at(x, y) || (at(x - 1, y) && at(x + 1, y) && at(x, y - 1) && at(x, y + 1))) continue;
      g.fillRect(x - 0.6, y - 0.6, 1.8, 1.8);
    }
  }
  return mask;
}

/** The page: notebook paper, ruled, a red margin, a little grain; `h` tall. */
function paper(g: CanvasRenderingContext2D, h: number): void {
  const S = KID_MAP_SIZE;
  g.fillStyle = PAPER;
  g.fillRect(0, 0, S, h);
  g.fillStyle = 'rgba(120,100,70,0.08)';
  for (let y = 0; y < S * h; y += 997) g.fillRect(y % S, (Math.floor(y / S) * 13) % h, 2, 2);
  g.strokeStyle = RULE;
  g.lineWidth = 1;
  for (let y = 70; y < h; y += 26) {
    g.beginPath();
    g.moveTo(0, y + 0.5);
    g.lineTo(S, y + 0.5);
    g.stroke();
  }
  g.strokeStyle = MARGIN;
  g.beginPath();
  g.moveTo(54.5, 0);
  g.lineTo(54.5, h);
  g.stroke();
}

/** Each line of the key, in pixels. */
const KEY_LINE = 30;

/**
 * The survivor's map of the valley, drawn on `out`'s canvas, which it sizes: KID_MAP_SIZE wide, and as
 * tall again as the key under the map needs (2026-11-29, the user: "on the kid map have a legend, use that
 * to keep text off the page, for key landmarks that are singular, keep those on the page"). Only the places
 * there's one of are named on the map itself; everything else is a mark, and the key says what it means.
 */
export function drawKidMap(out: CanvasRenderingContext2D, state: GameState, world: World): MapSpot[] {
  const S = KID_MAP_SIZE;
  const seed = hashString(`${world.genSeed}/kid-map`)[0];
  const seen = (x: number, y: number) => x >= 0 && y >= 0 && x < world.size && y < world.size && isExplored(state, idx(x, y));
  // The map is drawn on a square sheet of its own, then set on a page tall enough for its key.
  const sheet = document.createElement('canvas');
  sheet.width = sheet.height = S;
  const g = sheet.getContext('2d', { willReadFrequently: true })!;
  paper(g, S);
  const key: KeyEntry[] = [];
  const spots: MapSpot[] = [];

  // Home: the camp, or the plane until there's a camp.
  const camp = state.builds[0] ?? state.fires[0];
  const home: Pt = camp ? [camp.x, camp.y] : [world.crash.x, world.crash.y];
  const page = makePage(state, world, home, seed);
  const placed: number[][] = [];

  // A rough survey, cell by cell, of what's been seen: water, ice, rock, forest.
  const C = Math.ceil(world.size / CELL);
  const kind = new Uint8Array(C * C); // 0 unseen, 1 open, 2 water, 3 ice, 4 rock, 5 forest
  const high = new Uint8Array(C * C);
  for (let cy = 0; cy < C; cy++) {
    for (let cx = 0; cx < C; cx++) {
      let n = 0;
      let water = 0;
      let ice = 0;
      let rock = 0;
      let trees = 0;
      let band = 0;
      for (let y = cy * CELL; y < Math.min(world.size, cy * CELL + CELL); y++) {
        for (let x = cx * CELL; x < Math.min(world.size, cx * CELL + CELL); x++) {
          const i = idx(x, y);
          if (!isExplored(state, i)) continue;
          n++;
          const t = world.terrain[i]!;
          const w = world.water[i]!;
          if ((w === WATER.lake || w === WATER.tarn) && (t === T.deep || t === T.shallows)) water++;
          else if (t === T.snow) ice++;
          else if (t === T.headwall || t === T.cliff || t === T.rock || t === T.talus || t === T.scree || t === T.boulders) rock++;
          const f = world.feature[i]!;
          if (f === F.conifer || f === F.aspen || f === F.thicket) trees++;
          band = Math.max(band, world.band[i]!);
        }
      }
      if (!n) continue;
      const c = cy * C + cx;
      high[c] = band;
      kind[c] = water / n > 0.45 ? 2 : ice / n > 0.5 ? 3 : rock / n > 0.55 ? 4 : trees / n > 0.3 ? 5 : 1;
    }
  }
  const centre = (cx: number, cy: number) => page.at(cx * CELL + CELL / 2, cy * CELL + CELL / 2);

  // Ice: smooth blobs from the survey's cells, white crayon and a pencil edge.
  {
    const pts: { x: number; y: number; r: number }[] = [];
    for (let cy = 0; cy < C; cy++) {
      for (let cx = 0; cx < C; cx++) {
        if (kind[cy * C + cx] !== 3) continue;
        const [x, y] = centre(cx, cy);
        pts.push({ x, y, r: page.scale(cx * CELL, cy * CELL) * CELL * 0.75 });
      }
    }
    if (pts.length) {
      const field = blobField(pts);
      crayon(g, (x, y) => field(x, y) > 0.5, 'rgba(235,242,247,0.95)', ICE_INK, 3);
      key.push({ icon: 'ice', text: 'snow and ice', col: PENCIL });
      for (const q of pts) spots.push({ x: q.x, y: q.y, r: q.r, text: 'snow and ice', rank: 4 });
    }
  }

  // Water, finer than the survey (2-tile cells), so a shore keeps its shape: a light wash, a pencil
  // edge, a few waves drawn in, and the lake named.
  const WC = 2;
  const wn = Math.ceil(world.size / WC);
  const wet: { x: number; y: number; r: number }[] = [];
  let lakeX = 0;
  let lakeY = 0;
  let lakeN = 0;
  for (let cy = 0; cy < wn; cy++) {
    for (let cx = 0; cx < wn; cx++) {
      let n = 0;
      let water = 0;
      let lake = 0;
      for (let y = cy * WC; y < Math.min(world.size, cy * WC + WC); y++) {
        for (let x = cx * WC; x < Math.min(world.size, cx * WC + WC); x++) {
          if (!seen(x, y)) continue;
          n++;
          const i = idx(x, y);
          const t = world.terrain[i]!;
          const w = world.water[i]!;
          if ((w === WATER.lake || w === WATER.tarn) && (t === T.deep || t === T.shallows)) {
            water++;
            if (w === WATER.lake) lake++;
          }
        }
      }
      if (!n || water * 2 < n) continue;
      const [x, y] = page.at(cx * WC + WC / 2, cy * WC + WC / 2);
      wet.push({ x, y, r: page.scale(cx * WC, cy * WC) * WC * 0.8 });
      spots.push({ x, y, r: page.scale(cx * WC, cy * WC) * WC * 0.8, text: lake ? 'the lake' : 'a little lake', rank: 4 });
      if (lake) {
        lakeX += x;
        lakeY += y;
        lakeN++;
      }
    }
  }
  // Where the lake and tarns are drawn: the creeks stop at their shores (2026-11-28, the user: a river ran on
  // into the lake, forks and all).
  let waterMask: HTMLCanvasElement | null = null;
  if (wet.length) {
    const field = blobField(wet);
    waterMask = crayon(g, (x, y) => field(x, y) > 0.5, 'rgba(120,172,215,0.38)', WATER_INK, 2, true);
    // Waves: little squiggles here and there, well inside the water.
    for (let y = 40; y < S; y += 34) {
      for (let x = 40 + ((y / 34) % 2) * 17; x < S; x += 44) {
        const wx = x + (rh(x, y, 530) - 0.5) * 14;
        const wy = y + (rh(y, x, 531) - 0.5) * 10;
        if (field(wx - 10, wy) < 0.9 || field(wx + 10, wy) < 0.9 || field(wx, wy - 8) < 0.9 || field(wx, wy + 8) < 0.9) continue;
        pencil(g, [[wx - 7, wy], [wx - 3.5, wy - 2.5], [wx, wy], [wx + 3.5, wy - 2.5], [wx + 7, wy]], 'rgba(63,111,154,0.6)', 1.2, x + y);
      }
    }
  }

  // Streams: each seen stream as one smooth pencil line, tributaries and all. Its tiles are gathered
  // into small cells (the middle of each); neighbouring cells are joined as a tree (shortest joins
  // first, never a loop, which is what made the line zigzag), and each run between forks is drawn as
  // one curve.
  const SC = 3;
  const sn = Math.ceil(world.size / SC);
  const sum = new Float64Array(sn * sn * 3);
  for (let y = 0; y < world.size; y++) {
    for (let x = 0; x < world.size; x++) {
      if (!seen(x, y)) continue;
      const t = world.terrain[idx(x, y)]!;
      if (t !== T.stream && t !== T.gravel && t !== T.waterfall) continue;
      const c = (Math.floor(y / SC) * sn + Math.floor(x / SC)) * 3;
      sum[c]! += x + 0.5;
      sum[c + 1]! += y + 0.5;
      sum[c + 2]! += 1;
    }
  }
  const node = new Int32Array(sn * sn).fill(-1);
  const nodes: Pt[] = [];
  for (let c = 0; c < sn * sn; c++) {
    if (!sum[c * 3 + 2]) continue;
    node[c] = nodes.length;
    nodes.push(page.at(sum[c * 3]! / sum[c * 3 + 2]!, sum[c * 3 + 1]! / sum[c * 3 + 2]!));
  }
  const joins: [number, number, number][] = [];
  for (let cy = 0; cy < sn; cy++) {
    for (let cx = 0; cx < sn; cx++) {
      const a = node[cy * sn + cx]!;
      if (a < 0) continue;
      for (const [dx, dy] of [[1, 0], [0, 1], [1, 1], [-1, 1]] as const) {
        const nx = cx + dx;
        const ny = cy + dy;
        if (nx < 0 || ny >= sn || nx >= sn) continue;
        const b = node[ny * sn + nx]!;
        if (b >= 0) joins.push([dx && dy ? 1.414 : 1, a, b]);
      }
    }
  }
  joins.sort((p, q) => p[0] - q[0] || p[1] - q[1] || p[2] - q[2]);
  const root = nodes.map((_, i) => i);
  const find = (i: number): number => (root[i] === i ? i : (root[i] = find(root[i]!)));
  const links: number[][] = nodes.map(() => []);
  for (const [, a, b] of joins) {
    const ra = find(a);
    const rb = find(b);
    if (ra === rb) continue;
    root[ra] = rb;
    links[a]!.push(b);
    links[b]!.push(a);
  }
  const done = new Set<string>();
  const runs: Pt[][] = [];
  for (let i = 0; i < nodes.length; i++) {
    if (links[i]!.length === 2) continue;
    for (const first of links[i]!) {
      if (done.has(`${i}:${first}`)) continue;
      const run = [nodes[i]!];
      let prev = i;
      let at = first;
      done.add(`${i}:${first}`);
      for (;;) {
        run.push(nodes[at]!);
        if (links[at]!.length !== 2) {
          done.add(`${at}:${prev}`);
          break;
        }
        const next = links[at]![0] === prev ? links[at]![1]! : links[at]![0]!;
        prev = at;
        at = next;
      }
      runs.push(run);
    }
  }
  // Drawn on a sheet of their own with the water cut out of it, so each creek ends at the shore.
  const creeks = document.createElement('canvas');
  creeks.width = creeks.height = S;
  const cg = creeks.getContext('2d')!;
  runs.forEach((run, k) => {
    const pts = smooth(run, 3);
    pencil(cg, pts, 'rgba(110,165,215,0.5)', 5, 700 + k);
    pencil(cg, pts, WATER_INK, 2.2, 800 + k);
  });
  if (waterMask) {
    cg.globalCompositeOperation = 'destination-out';
    cg.drawImage(waterMask, 0, 0);
  }
  g.drawImage(creeks, 0, 0);
  if (runs.length) key.push({ icon: 'creek', text: 'creek', col: WATER_INK });
  for (const run of runs) for (const [x, y] of run) spots.push({ x, y, r: 8, text: 'a creek', rank: 2 });

  // Trails the survivor has seen: dotted, along each trail's line.
  g.setLineDash([2, 5]);
  let trailed = false;
  for (const line of world.trailLines ?? []) {
    const pts: Pt[] = [];
    for (const i of line) {
      const x = i % world.size;
      const y = Math.floor(i / world.size);
      if (!seen(x, y)) {
        if (pts.length > 1) pencil(g, pts, '#8a6a44', 1.3, i);
        trailed ||= pts.length > 1;
        pts.length = 0;
        continue;
      }
      pts.push(page.at(x + 0.5, y + 0.5));
    }
    if (pts.length > 1) pencil(g, pts, '#8a6a44', 1.3, line[0] ?? 0);
    trailed ||= pts.length > 1;
  }
  g.setLineDash([]);
  if (trailed) key.push({ icon: 'trail', text: 'animal trail', col: PENCIL });

  // Mountains along the high, rocky ground and trees through the forest, spaced out on the page the
  // way a kid fills them in, back to front so the near ones overlap the far.
  const peaks: [number, number, number, boolean, number][] = [];
  const trees: [number, number, number, number][] = [];
  const order: number[] = [];
  for (let c = 0; c < C * C; c++) if (kind[c] === 4 || kind[c] === 5 || (kind[c] === 1 && high[c]! >= BAND.alpine)) order.push(c);
  order.sort((p, q) => rh(p % C, Math.floor(p / C), 522) - rh(q % C, Math.floor(q / C), 522) || p - q);
  for (const c of order) {
    const cx = c % C;
    const cy = Math.floor(c / C);
    const [x0, y0] = centre(cx, cy);
    const x = x0 + (rh(cx, cy, 523) - 0.5) * 8;
    const y = y0 + (rh(cy, cx, 524) - 0.5) * 8;
    const sc = page.scale(cx * CELL, cy * CELL);
    if (kind[c] === 5) {
      const s2 = Math.min(1.3, Math.max(0.85, sc / 4));
      const gap = 12 * s2;
      if (trees.some(([tx, ty]) => Math.abs(tx - x) < gap && Math.abs(ty - y) < gap * 0.8)) continue;
      if (peaks.some(([px, py, ps]) => Math.abs(px - x) < 14 * ps && y < py && py - y < 16 * ps)) continue;
      trees.push([x, y, s2, c]);
    } else {
      const alpine = high[c]! >= BAND.alpine;
      const s2 = Math.min(2, Math.max(1.1, sc / 3.5)) * (alpine ? 1.15 : 0.95);
      const gap = 20 * s2;
      if (peaks.some(([px, py]) => Math.abs(px - x) < gap && Math.abs(py - y) < gap * 0.6)) continue;
      peaks.push([x, y, s2, alpine, c]);
    }
  }
  peaks.sort((p, q) => p[1] - q[1] || p[0] - q[0]);
  // (A label over a peak is only more pencil under it: `label` weighs that against going farther off.)
  for (const [x, y, s2, snowy, c] of peaks) mountain(g, x, y, s2, snowy, c);
  trees.sort((p, q) => p[1] - q[1] || p[0] - q[0]);
  for (const [x, y, s2, c] of trees) tree(g, x, y, s2, c);
  for (const [x, y, s2, snowy] of peaks) spots.push({ x, y: y - 8 * s2, r: 12 * s2, text: snowy ? 'big snowy mountains' : 'mountains', rank: 3 });
  for (const [x, y] of trees) spots.push({ x, y: y - 5, r: 7, text: 'forest', rank: 3 });
  if (peaks.length) key.push({ icon: 'mountain', text: 'mountains', col: ROCK_INK });
  if (trees.length) key.push({ icon: 'tree', text: 'forest', col: TREE_INK });
  // The places, with what's known of them.
  const places: { x: number; y: number; first: boolean; draw: () => void; write: () => void }[] = [];
  const written = new Set<string>();
  // Each drawn first (keeping its room clear of labels); then the labels of the places there's only one of,
  // each written once (the first, the most important, gets the best room). A place there can be more than
  // one of (`keyed`) is only its mark, and its words go in the key, once.
  const put = (kindName: string, x: number, y: number, text: string, col = PENCIL, size = 16, tint?: string, keyed = false) => {
    const p = page.at(x + 0.5, y + 0.5);
    if (keyed && text && !key.some((e) => e.text === text)) key.push({ icon: kindName, text, col, ...(tint ? { tint } : {}) });
    if (text) spots.push({ x: p[0], y: p[1], r: 11, text: HOVER[text] ?? text, rank: 1 });
    places.push({
      x,
      y,
      // What matters most is labelled first: home, the wreckage, and warnings (in red).
      first: size >= 17 || col === RED,
      draw: () => {
        icon(g, kindName, p[0], p[1], x * 13 + y, tint);
        placed.push([p[0] - 5, p[1] - 6, p[0] + 5, p[1] + 5]);
      },
      write: () => {
        if (keyed || !text || written.has(text)) return;
        written.add(text);
        label(g, text, p, size, col, x * 7 + y, placed, ink);
      },
    });
  };
  let ink: Uint8Array | null = null;
  put('plane', world.crash.x, world.crash.y, 'PLANE', PENCIL, 18);
  if (camp) put('camp', camp.x, camp.y, 'camp', PENCIL, 18);
  const { shelter } = world.overhang;
  if (seen(shelter.x, shelter.y)) put('cave', shelter.x, shelter.y, 'dry spot under the rock');
  if (seen(world.wreck.x, world.wreck.y)) put('tail', world.wreck.x, world.wreck.y, 'TAIL of the plane!', PENCIL, 17);
  if (seen(world.knoll.x, world.knoll.y)) put('knoll', world.knoll.x, world.knoll.y, 'high open spot');
  world.viewpoints.forEach((v, i) => {
    if (state.viewpoints[i]) put('lookout', v.x, v.y, 'lookout (can see a long way)', PENCIL, 16, undefined, true);
  });
  // Fallen trees across the streams, seen: a way over without getting wet.
  for (const b of world.bridges ?? []) {
    const mx = b.x + (b.dx * (b.len - 1)) / 2;
    const my = b.y + (b.dy * (b.len - 1)) / 2;
    if (seen(Math.round(mx), Math.round(my))) put('log', Math.round(mx), Math.round(my), 'log bridge (stay dry!)', '#6b5236', 14, undefined, true);
  }
  // Gravel shallows across the streams, seen: one mark for each crossing (not the lake's fans).
  const fords: [number, number][] = [];
  for (let i = 0; i < world.size * world.size; i++) {
    if (!(world.flags[i]! & FLAG.ford) || world.terrain[i] === T.shallows) continue;
    const x = i % world.size;
    const y = Math.floor(i / world.size);
    if (!seen(x, y) || fords.some(([fx, fy]) => Math.abs(fx - x) + Math.abs(fy - y) <= 6)) continue;
    fords.push([x, y]);
    put('ford', x, y, 'shallow crossing', '#5b84a8', 14, undefined, true);
  }
  // Rocks that spark, once a stone from them has.
  const sx = world.sparkOutcrop.x;
  const sy = world.sparkOutcrop.y;
  const stone = world.data[idx(sx, sy)]!;
  if (seen(sx, sy) && fact(state, 'stone', stone)?.value === 'sparks') put('spark', sx, sy, 'spark rocks');
  // Landmarks noticed.
  const LANDMARK_LABEL: Record<string, [string, string]> = {
    waterfall: ['falls', 'waterfall'],
    snag: ['snag', 'lightning tree'],
    bones: ['bones', 'bones'],
    avalanche: ['avalanche', 'knocked-down trees'],
    tarn: ['tarn', 'little lake'],
    arch: ['arch', 'hole in the rock'],
    'beaver-dam': ['dam', 'stick dam'],
    carcass: ['carcass', 'dead thing in the water'],
  };
  world.landmarks.forEach((lm, k) => {
    if (!state.memory[`noticed-${k}`]) return;
    const [ic, text] = LANDMARK_LABEL[lm.kind] ?? ['x', lm.kind];
    put(ic, lm.x, lm.y, text, ic === 'carcass' ? RED : PENCIL, 16, undefined, true);
  });
  // Dens: once looked into, what lives there.
  for (let i = 0; i < world.size * world.size; i++) {
    if (world.feature[i] !== F.den) continue;
    const x = i % world.size;
    const y = Math.floor(i / world.size);
    if (!seen(x, y)) continue;
    const d = world.data[i]!;
    const animal = d === 0 ? 'bear' : d === 1 ? 'cougar' : 'marmot';
    const looked = !!state.memory[`den-${animal}`];
    if (animal === 'bear') put('cave', x, y, looked ? 'BEAR!! stay away' : 'big hole under a rock', looked ? RED : PENCIL, looked ? 18 : 15);
    else if (animal === 'cougar') put('cave', x, y, looked ? 'something hunts from here' : 'rock shelf', looked ? RED : PENCIL);
    else put('holes', x, y, 'little holes (whistlers)', PENCIL, 16, undefined, true);
  }
  // Berries and plants: where seen, drawn; labelled by look once something is known of them (what
  // tasting taught), and berries not yet tried just "berries?". Nearest home first.
  const TINT: Record<string, string> = { red: '#b8352c', blue: '#3f5f9a', white: '#e8e4d6', pale: '#d8cfa8', purple: '#6a3f7a', green: '#4d7a3a', brown: '#7a5a3a', orange: '#d9822b' };
  const patches = world.patches
    .filter((p) => seen(p.center.x, p.center.y))
    .map((p) => ({ p, d: (p.center.x - home[0]) ** 2 + (p.center.y - home[1]) ** 2 }))
    .sort((a, b) => a.d - b.d)
    .map((e) => e.p);
  for (const p of patches) {
    const row = p.role === 'herb' ? 'remedy' : 'plant';
    const def = row === 'plant' ? PLANTS[p.thing] : REMEDIES[p.thing];
    const name = lookName(row, p.thing);
    const f = fact(state, row, p.thing);
    // Every patch in the key by its look: what tasting taught, or that it hasn't been tried.
    let text = `${name} - not tried`;
    let col = PENCIL;
    // Known to be bad food: crossed out in red (2026-11-29, the user: "mark known bad food with a red X").
    let mark = 'berries';
    if (f && row === 'plant') {
      const good = f.value === 'safe' || f.value === 'nourishing' || f.value === 'poor';
      text = good ? `${name} - ok to eat${f.level === 'suspected' ? '?' : ''}` : `${name} - BAD!${f.level === 'suspected' ? '?' : ''}`;
      col = good ? '#3f6f2e' : RED;
      if (!good && f.level === 'known') mark = 'bad-food';
    } else if (f) text = `${name} - ${f.value}`;
    put(mark, p.center.x, p.center.y, text, col, 14, TINT[(def as { tint?: string } | undefined)?.tint ?? ''] ?? '#6b8a3a', true);
  }
  // Water the survivor has found to be foul.
  world.waterCauseSites.forEach((site, i) => {
    const f = fact(state, 'water', i);
    if (f?.value === 'foul' && seen(site.x, site.y)) put('x', site.x, site.y, f.level === 'known' ? 'BAD WATER' : 'bad water?', RED, 16, undefined, true);
  });
  // The marks first; then the names, the most important first so they get the best places, each where the
  // least is drawn under it.
  for (const p of places) p.draw();
  ink = inkOf(g);
  for (const p of places) if (p.first) p.write();
  for (const p of places) if (!p.first) p.write();
  // The lake, named on it, if there's room.
  if (lakeN > 12) write(g, 'the lake', lakeX / lakeN - 30, lakeY / lakeN + 6, 20, WATER_INK, 12, placed, true);

  // Me: only near somewhere drawn on the map.
  const pl = state.player;
  let near: { x: number; y: number } | null = null;
  let best = 13 * 13;
  for (const p of places) {
    const d = (p.x - pl.x) ** 2 + (p.y - pl.y) ** 2;
    if (d < best) [best, near] = [d, p];
  }
  if (near) {
    const p = page.at(pl.x + 0.5, pl.y + 0.5);
    icon(g, 'me', p[0], p[1], 7);
    spots.push({ x: p[0], y: p[1] - 2, r: 10, text: 'me (about here)', rank: 0 });
    write(g, 'me', p[0] + 7, p[1] + 14, 15, RED, 9, placed);
  } else write(g, "(not sure where I am now)", 70, S - 22, 15, RED, 11, placed);

  // The title, a north arrow, and the days, counted in fives.
  write(g, `${state.protagonist.name}'s map`, 70, 46, 26, PENCIL, 1, placed);
  pencil(g, [[S - 46, 92], [S - 46, 52]], PENCIL, 2, 3);
  pencil(g, [[S - 53, 62], [S - 46, 50], [S - 39, 62]], PENCIL, 2, 4);
  write(g, 'N', S - 52, 46, 18, PENCIL, 5, placed);
  const day = clock(state.tick).day;
  g.strokeStyle = PENCIL;
  g.lineWidth = 1.6;
  for (let k = 0; k < day; k++) {
    const group = Math.floor(k / 5);
    const inGroup = k % 5;
    const gx = S - 150 + (group % 4) * 26;
    const gy = 108 + Math.floor(group / 4) * 22;
    g.beginPath();
    if (inGroup < 4) {
      g.moveTo(gx + inGroup * 5, gy);
      g.lineTo(gx + inGroup * 5 + 1, gy + 14);
    } else {
      g.moveTo(gx - 3, gy + 11);
      g.lineTo(gx + 19, gy + 2);
    }
    g.stroke();
  }
  write(g, 'days', S - 150, 100, 14, PENCIL, 6, placed);

  // The page: the map, and under it the key, in two columns, what's drawn first down the left.
  const rows = Math.ceil(key.length / 2);
  const tall = key.length ? S + 50 + rows * KEY_LINE + 10 : S;
  out.canvas.width = S;
  out.canvas.height = tall;
  paper(out, tall);
  out.drawImage(sheet, 0, 0);
  if (!key.length) return spots;
  hand(out, 'What the marks mean:', 70, S + 28, 18, PENCIL, 21);
  key.forEach((e, k) => {
    const x = 70 + (k < rows ? 0 : 320);
    const y = S + 50 + (k % rows) * KEY_LINE + KEY_LINE / 2;
    icon(out, e.icon, x + 14, y, 40 + k, e.tint);
    // A long line is written smaller to fit its column.
    let size = 14;
    out.font = `${size}px ${HAND}`;
    while (size > 10 && out.measureText(e.text).width > 270) out.font = `${--size}px ${HAND}`;
    hand(out, e.text, x + 34, y + 5, size, e.col, 30 + k);
  });
  return spots;
}

/** What the mouse over a place says, where the words on the map are the kid's shorthand. */
const HOVER: Record<string, string> = {
  PLANE: 'the plane',
  'TAIL of the plane!': 'the tail of the plane',
  camp: 'my camp',
};
