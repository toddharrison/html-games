// PLACEHOLDER (M0 item 6): one level, made by a small rule in the order SPEC 8.1 lays the Deep down, standing in for
// the world's own making (M2). The map is the plan of one depth band; west is the hillside the mine was driven from.
//   1. The rock: bedded limestone with two sets of joints, one running about east-west, one about north-south.
//   2. The cave: water dissolved a chamber where two joints cross, wider along the joints, and tubes out along them.
//      Its floor dips toward the crossing, where the water stands as a pool; rimstone lips the pool where it spills.
//      Drip down the joints grew formations over the chamber's floor: columns, stalagmites, soda straws.
//   3. The mine: an ore vein filled the east-west joint. Miners drove an adit in from the hillside to meet it, then a
//      timbered gallery with rails along it, took a stope where it ran rich, and broke into the chamber, where they
//      left a full cart and went no further.
//   4. What moved in: glow-worms on the ceiling near the water, where the air is still, away from the draught that
//      comes in by the adit.
//   5. The old fire's strangeness: one crystal in the wall farthest from the breakthrough, the deepest-reaching place.
// No stream but `deep` is rolled, and per-tile choices use the position hash.

import { nextInt, nextRange, nextU32, scale, type RngState } from '@html-games/core';
import { DETAIL, KIND, KINDS, LEVEL } from '../../content/deep.ts';
import { tileRoll, valueNoise } from './noise.ts';

export interface Point {
  x: number;
  y: number;
}

export interface Level {
  w: number;
  h: number;
  /** Per tile (`y * w + x`), a `KIND`. */
  kind: number[];
  /** Per tile, `DETAIL` bits. */
  detail: number[];
  /** Glow-worms on the ceiling over each tile, 0 to 3. */
  glow: number[];
  /** The adit's mouth on the hillside: where an expedition comes in. */
  mouth: Point;
  /** The first cave tile the gallery broke into. */
  breakthrough: Point;
  /** The crystal in the wall, and the open tile in front of it. */
  crystal: Point;
  crystalFront: Point;
  /** Where the joints cross: the chamber's heart. */
  chamber: Point;
}

const N4: readonly (readonly [number, number])[] = [
  [0, -1],
  [1, 0],
  [0, 1],
  [-1, 0],
];

/** Can this tile be walked? (Its kind, and nothing on it in the way.) */
export function walkable(l: Level, i: number): boolean {
  return KINDS[l.kind[i]!]!.walk && (l.detail[i]! & DETAIL.cart) === 0;
}

/** Steps from `from` to every tile through tiles `pass` allows; -1 where it doesn't reach. */
export function distances(l: { w: number; h: number }, from: readonly Point[], pass: (i: number) => boolean): number[] {
  const d = new Array<number>(l.w * l.h).fill(-1);
  const queue: number[] = [];
  for (const p of from) {
    const i = p.y * l.w + p.x;
    if (d[i] === -1) {
      d[i] = 0;
      queue.push(i);
    }
  }
  for (let q = 0; q < queue.length; q++) {
    const i = queue[q]!;
    const x = i % l.w;
    const y = (i - x) / l.w;
    for (const [dx, dy] of N4) {
      const nx = x + dx;
      const ny = y + dy;
      if (nx < 0 || ny < 0 || nx >= l.w || ny >= l.h) continue;
      const j = ny * l.w + nx;
      if (d[j] !== -1 || !pass(j)) continue;
      d[j] = d[i]! + 1;
      queue.push(j);
    }
  }
  return d;
}

function count(d: readonly number[]): number {
  let n = 0;
  for (const v of d) if (v >= 0) n++;
  return n;
}

export function makeLevel(r: RngState): Level {
  const { w, h } = LEVEL;
  const n = w * h;
  const seed = nextU32(r);
  const kind = new Array<number>(n).fill(KIND.rock);
  const detail = new Array<number>(n).fill(0);
  const glow = new Array<number>(n).fill(0);
  const at = (x: number, y: number) => y * w + x;
  const inside = (x: number, y: number) => x >= 1 && y >= 1 && x < w - 1 && y < h - 1;

  // 1. The joints, through the crossing: A runs about east-west (y as x goes), B about north-south (x as y goes).
  const cx = nextRange(r, scale(w, 55, 100), scale(w, 70, 100));
  const cy = nextRange(r, scale(h, 40, 100), scale(h, 60, 100));
  const an = nextRange(r, -1, 1);
  const ad = nextRange(r, 4, 7);
  const bn = nextRange(r, -1, 1);
  const bd = nextRange(r, 3, 6);
  const jointA = (x: number) => cy + scale(x - cx, an, ad);
  const jointB = (y: number) => cx + scale(y - cy, bn, bd);
  const nearJoint = (x: number, y: number, by: number) => Math.abs(y - jointA(x)) <= by || Math.abs(x - jointB(y)) <= by;

  // 2. The chamber: an ellipse pushed out along the joints, its edge made ragged.
  const rx = nextRange(r, LEVEL.chamberRx[0], LEVEL.chamberRx[1]);
  const ry = nextRange(r, LEVEL.chamberRy[0], LEVEL.chamberRy[1]);
  const inChamber = new Array<boolean>(n).fill(false);
  /** The ellipse's measure at a tile: 0 at the crossing, 100 on the plain ellipse. */
  const bowl = new Array<number>(n).fill(0);
  for (let y = 1; y < h - 1; y++) {
    for (let x = 1; x < w - 1; x++) {
      const dx = x - cx;
      const dy = y - cy;
      const v = Math.floor((dx * dx * 100) / (rx * rx) + (dy * dy * 100) / (ry * ry));
      let edge = 100 + Math.floor(((valueNoise(seed, x, y, 4, 1) - 128) * LEVEL.ragged) / 128);
      if (nearJoint(x, y, 1)) edge += LEVEL.jointLobe;
      if (v < edge) {
        kind[at(x, y)] = KIND.floor;
        inChamber[at(x, y)] = true;
        bowl[at(x, y)] = v;
      }
    }
  }

  // Tubes out along the joints (east on A, north and south on B), wandering a little either side of the joint.
  // Each starts at the crossing and runs out through the chamber, so it always opens off it.
  const tube = (start: number, dir: 1 | -1, alongX: boolean) => {
    const len = (alongX ? rx : ry) + nextRange(r, LEVEL.tube[0], LEVEL.tube[1]);
    let o = 0;
    let px = -1;
    let py = -1;
    for (let k = 0; k < len; k++) {
      const s = start + k * dir;
      const x = alongX ? s : jointB(s) + o;
      const y = alongX ? jointA(s) + o : s;
      if (!inside(x, y)) break;
      if (kind[at(x, y)] === KIND.rock) kind[at(x, y)] = KIND.floor;
      // A step that moves both ways is joined round its corner: water doesn't pass through a diagonal.
      if (px >= 0 && px !== x && py !== y && kind[at(px, y)] === KIND.rock) kind[at(px, y)] = KIND.floor;
      px = x;
      py = y;
      // Wider where the rock was weaker.
      if (tileRoll(seed, x, y, 2, 3) === 0) {
        const wx = alongX ? x : x + 1;
        const wy = alongX ? y + 1 : y;
        if (inside(wx, wy) && kind[at(wx, wy)] === KIND.rock) kind[at(wx, wy)] = KIND.floor;
      }
      if (nextInt(r, 4) === 0) o = Math.max(-2, Math.min(2, o + nextInt(r, 3) - 1));
    }
  };
  tube(cx, 1, true);
  tube(cy, -1, false);
  tube(cy, 1, false);

  // The floor's height: lowest at the crossing, uneven. The pool is the water standing in the lowest hollow.
  const height = (i: number) => Math.floor(bowl[i]! / 2) + Math.floor(valueNoise(seed, i % w, Math.floor(i / w), 3, 3) / 6);
  let low = -1;
  let chamberSize = 0;
  for (let i = 0; i < n; i++) {
    if (!inChamber[i]) continue;
    chamberSize++;
    if (low < 0 || height(i) < height(low)) low = i;
  }
  const target = Math.floor((chamberSize * nextRange(r, LEVEL.pool[0], LEVEL.pool[1])) / 100);
  const lx = low % w;
  const ly = (low - lx) / w;
  let level = height(low);
  let pool = distances({ w, h }, [{ x: lx, y: ly }], (i) => inChamber[i]! && height(i) <= level);
  while (count(pool) < target && level < 200) {
    level++;
    pool = distances({ w, h }, [{ x: lx, y: ly }], (i) => inChamber[i]! && height(i) <= level);
  }
  for (let i = 0; i < n; i++) if (pool[i]! >= 0) kind[i] = KIND.water;
  // Rimstone where the floor by the water stands only a little above it.
  for (let i = 0; i < n; i++) {
    if (kind[i] !== KIND.floor || !inChamber[i] || height(i) > level + LEVEL.rimBand) continue;
    const x = i % w;
    const y = (i - x) / w;
    const byWater = N4.some(([dx, dy]) => kind[at(x + dx, y + dy)] === KIND.water);
    if (byWater && tileRoll(seed, x, y, 4, 3) !== 0) kind[i] = KIND.rimstone;
  }
  // Flowstone where a joint meets the chamber's wall: water ran down it in sheets.
  for (let y = 1; y < h - 1; y++) {
    for (let x = 1; x < w - 1; x++) {
      if (kind[at(x, y)] !== KIND.rock || !nearJoint(x, y, 0)) continue;
      if (N4.some(([dx, dy]) => inChamber[at(x + dx, y + dy)]!)) kind[at(x, y)] = KIND.flowstone;
    }
  }

  // 3. The mine. The vein fills joint A; the adit runs level from the hillside (x = 0) to meet it.
  const xj = nextRange(r, LEVEL.adit[0], LEVEL.adit[1]);
  const my = jointA(xj);
  const dug: Point[] = [];
  const dig = (x: number, y: number) => {
    if (y < 1 || y >= h - 1 || x < 0 || x >= w - 1) return;
    if (kind[at(x, y)] === KIND.rock || kind[at(x, y)] === KIND.flowstone) {
      kind[at(x, y)] = KIND.gallery;
      dug.push({ x, y });
    }
  };
  for (let x = 0; x <= xj; x++) {
    dig(x, my);
    dig(x, my + 1);
    detail[at(x, my)]! |= DETAIL.rail;
    if (x % LEVEL.timberEvery === 0) {
      detail[at(x, my)]! |= DETAIL.timber;
      detail[at(x, my + 1)]! |= DETAIL.timber;
    }
  }
  // The gallery follows the vein east until the next step is the cave.
  let bx = xj;
  for (let x = xj + 1; x < w - 1; x++) {
    const y = jointA(x);
    if (inChamber[at(x, y)] || kind[at(x, y)] === KIND.floor) {
      // The last round broke through: what rock is left in it is dug out, so the way is never only a corner.
      dig(x, y);
      dig(x, y + 1);
      bx = x;
      break;
    }
    dig(x, y);
    dig(x, y + 1);
    detail[at(x, y)]! |= DETAIL.rail;
    if (x % LEVEL.timberEvery === 0) {
      detail[at(x, y)]! |= DETAIL.timber;
      detail[at(x, y + 1)]! |= DETAIL.timber;
    }
    for (const vy of [y - 1, y + 2]) if (inside(x, vy) && kind[at(x, vy)] === KIND.rock) detail[at(x, vy)]! |= DETAIL.vein;
  }
  const breakthrough = { x: bx, y: jointA(bx) };
  // Where the vein ran rich, a stope taken out of one side of the gallery.
  if (bx - xj >= 12) {
    const xs = nextRange(r, xj + 3, bx - 9);
    const long = nextRange(r, LEVEL.stopeLong[0], LEVEL.stopeLong[1]);
    const deep = nextRange(r, LEVEL.stopeDeep[0], LEVEL.stopeDeep[1]);
    const north = nextInt(r, 2) === 0;
    for (let x = xs; x < xs + long && x < bx - 4; x++) {
      const d = deep - tileRoll(seed, x, 0, 5, 2);
      for (let k = 1; k <= d; k++) {
        const y = north ? jointA(x) - k : jointA(x) + 1 + k;
        if (!inside(x, y) || kind[at(x, y)] !== KIND.rock) continue;
        kind[at(x, y)] = tileRoll(seed, x, y, 6, 3) === 0 ? KIND.rubble : KIND.gallery;
        detail[at(x, y)]! &= ~DETAIL.vein;
      }
    }
  }
  // The cart, left full on the rails short of the breakthrough.
  // Only where the gallery runs straight past it, so the way round it stays open.
  let cartX = Math.max(xj + 2, bx - nextRange(r, 3, 6));
  while (cartX > xj + 1 && (jointA(cartX - 1) !== jointA(cartX) || jointA(cartX + 1) !== jointA(cartX))) cartX--;
  if (cartX > xj + 1 && cartX < bx) detail[at(cartX, jointA(cartX))]! |= DETAIL.cart;
  const mouth = { x: 0, y: my };

  // Formations from the drip down the joints (laid down before the mine; placed here, after it, so each is kept only
  // if it leaves every walkable tile reachable from the mouth).
  const walk = (i: number) => KINDS[kind[i]!]!.walk && (detail[i]! & DETAIL.cart) === 0;
  const shell: Level = { w, h, kind, detail, glow, mouth, breakthrough, crystal: mouth, crystalFront: mouth, chamber: { x: cx, y: cy } };
  let reached = count(distances(shell, [mouth], walk));
  for (let y = 1; y < h - 1; y++) {
    for (let x = 1; x < w - 1; x++) {
      const i = at(x, y);
      if (kind[i] !== KIND.floor || !inChamber[i] || !nearJoint(x, y, 1)) continue;
      // The miners broke in where nothing stood in the way.
      if (Math.abs(x - breakthrough.x) <= 1 && Math.abs(y - breakthrough.y) <= 1) continue;
      const roll = tileRoll(seed, x, y, 7, 100);
      if (roll < LEVEL.column + LEVEL.stalagmite) {
        kind[i] = roll < LEVEL.column ? KIND.column : KIND.stalagmite;
        const now = count(distances(shell, [mouth], walk));
        if (now < reached - 1) kind[i] = KIND.floor;
        else reached = now;
      } else if (roll < LEVEL.column + LEVEL.stalagmite + LEVEL.straws) {
        detail[i]! |= DETAIL.straws;
      }
    }
  }

  // Where the pool cuts ground off from the way in, a rimstone dam crosses it (the shortest way over the water).
  for (let guard = 0; guard < 20; guard++) {
    const reach = distances(shell, [mouth], walk);
    let cut = -1;
    for (let i = 0; i < n && cut < 0; i++) if (walk(i) && reach[i]! < 0) cut = i;
    if (cut < 0) break;
    const back = distances(shell, [{ x: cut % w, y: Math.floor(cut / w) }], (i) => walk(i) || kind[i] === KIND.water);
    let near = -1;
    for (let i = 0; i < n; i++) if (reach[i]! >= 0 && back[i]! >= 0 && (near < 0 || back[i]! < back[near]!)) near = i;
    if (near < 0) {
      // Shut in by rock: not ground anyone reaches, so the whole pocket is left as rock.
      for (let i = 0; i < n; i++) if (back[i]! >= 0) kind[i] = KIND.rock;
      continue;
    }
    // Walk back down the distances from the reached side, damming the water on the way.
    let i = near;
    while (back[i]! > 0) {
      const x = i % w;
      const y = (i - x) / w;
      let next = i;
      for (const [dx, dy] of N4) {
        const j = at(x + dx, y + dy);
        if (back[j] === back[i]! - 1) next = j;
      }
      if (kind[next] === KIND.water) kind[next] = KIND.rimstone;
      i = next;
    }
  }

  // 4. Glow-worms: near the water, in still air, over the chamber.
  const open = (i: number) => !KINDS[kind[i]!]!.opaque;
  const draught = distances(shell, [breakthrough], open);
  const waters: Point[] = [];
  for (let i = 0; i < n; i++) if (kind[i] === KIND.water) waters.push({ x: i % w, y: Math.floor(i / w) });
  const fromWater = distances(shell, waters, open);
  for (let i = 0; i < n; i++) {
    if (!inChamber[i] || !open(i)) continue;
    if (fromWater[i]! < 0 || fromWater[i]! > LEVEL.wormWater || draught[i]! < LEVEL.wormStill) continue;
    const x = i % w;
    const y = (i - x) / w;
    if (tileRoll(seed, x, y, 8, 100) < LEVEL.wormChance) glow[i] = 1 + tileRoll(seed, x, y, 9, 3);
  }

  // 5. The crystal: in the wall farthest (by the air) from the breakthrough, before a tile that can be walked to.
  const walked = distances(shell, [mouth], walk);
  let best = -1;
  let bestFront = -1;
  for (let i = 0; i < n; i++) {
    if (kind[i] !== KIND.rock) continue;
    const x = i % w;
    const y = (i - x) / w;
    for (const [dx, dy] of N4) {
      const fx = x + dx;
      const fy = y + dy;
      if (!inside(fx, fy)) continue;
      const f = at(fx, fy);
      if (walked[f]! < 0 || !inChamber[f]) continue;
      if (best < 0 || draught[f]! > draught[bestFront]!) {
        best = i;
        bestFront = f;
      }
    }
  }
  if (best < 0) throw new Error('makeLevel: no wall by the chamber can be walked to');
  kind[best] = KIND.crystal;
  const crystal = { x: best % w, y: Math.floor(best / w) };
  const crystalFront = { x: bestFront % w, y: Math.floor(bestFront / w) };

  return { w, h, kind, detail, glow, mouth, breakthrough, crystal, crystalFront, chamber: { x: cx, y: cy } };
}
