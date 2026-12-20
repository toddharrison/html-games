import { STRUCTURES, structuresOf, type TreeId } from '../../content/structures';
import { Rng } from '../../sim/rng';
import { LOOKS, lookPalette, type Pal } from '../looks';
import { shadeOf } from '../structureArt';
import { CLUMP, frameName, TILE } from '../tileFrames';
import { HEIGHTS } from './heights';
import { dome, paint, type LitPainter, type LitPicture } from './picture';
import type { Entry } from './index';

/**
 * The temperate ground's standing features as lit pictures (SPEC §11.5), in one look: woods (the
 * clump frames and the three temperate species, a burnt clump, trees run over), boulders and their
 * rubble, and two buildings, the house and the farmhouse, whole and damaged. Held under the old
 * sheets' keys and frame names (render/tileArt.ts `lookSheets`, render/tileFrames.ts), coloured
 * from the look's palette, with no drop shadows, lit rims, or shaded slopes: crowns are domes and
 * cones, rocks are stones cut from flat faces, roofs are their pitch.
 *
 * What a material looks like of itself is kept, in its own tones (SPEC §11.5 "The rule": a surface
 * keeps its own pattern), laid the same whichever way the light comes, with the heights following
 * it: a crown's pale top, leaf tufts, and the dark gaps between crowns; a rock's faces, each one
 * tone of the stone, with a dark seam along a ridge here and there; a roof's tile courses and ridge
 * capping.
 */

/** The biome and look the lit terrain is drawn in: spring paints the least light into its ground (fewest old ruts). */
export const LIT_TERRAIN = { biome: 'temperate', look: 'spring' } as const;

const LOOK = LOOKS[LIT_TERRAIN.biome].find((l) => l.id === LIT_TERRAIN.look)!;

/** The old sheets' keys for the lit look (as `lookSheets` names them). */
export const LIT_SHEETS = { tiles: `tiles_${LIT_TERRAIN.biome}_${LIT_TERRAIN.look}`, clumps: `clumps_${LIT_TERRAIN.biome}_${LIT_TERRAIN.look}` } as const;

/**
 * A sheet no old picture stands behind: every stone picture an outcrop is laid from (`ROCKS`),
 * frames `0`, `1`, …. The old sheet has two rock frames, and two pictures over many tiles show as a
 * repeat; the light pilot gives each rock tile one of these by where it stands (render/light/pilot.ts).
 */
export const LIT_ROCKS = 'lit_rocks';

const T = HEIGHTS.trees;
const R = HEIGHTS.rock;
const B = HEIGHTS.building;

// ── Trees ────────────────────────────────────────────────────────────────────────────────────

/** A crown: its middle, its radius, and its top. */
type Crown = readonly [x: number, y: number, r: number, top: number];

/** A crown's own tones: its leaves, the pale growth on its top and in tufts, and the dark between crowns. */
type Leaves = readonly [base: string, pale: string, dark: string];

/** Whether a pixel lies along the join of two crowns: the one to its right or below it is another's (`who`: which crown each pixel is, -1 for none). */
function joins(who: Int8Array, w: number, x: number, y: number): boolean {
  const right = x + 1 < w ? who[y * w + x + 1]! : -1;
  const below = who[(y + 1) * w + x] ?? -1;
  return [right, below].some((k) => k !== -1 && k !== who[y * w + x]);
}

/**
 * Crowns laid together: each pixel as high as the highest crown over it, round (a dome) or a cone.
 * Each crown is pale on its top, with a leaf tuft or two elsewhere, and dark where it meets the
 * next, the same all round; a tuft stands a little proud and a gap lies low.
 */
function crowns(p: LitPainter, list: readonly Crown[], [base, pale, dark]: Leaves, cone: boolean, rng: Rng): void {
  // Which crown stands highest over each pixel (-1: none), and how high.
  const who = new Int8Array(p.w * p.h).fill(-1);
  const z = new Float32Array(p.w * p.h);
  for (let y = 0; y < p.h; y++) {
    for (let x = 0; x < p.w; x++) {
      list.forEach(([cx, cy, r, top], k) => {
        const t = 1 - Math.hypot(x + 0.5 - cx, y + 0.5 - cy) / r;
        const h = t < 0 ? 0 : cone ? top * (T.coneEdge + (1 - T.coneEdge) * t) : top * (T.edge + (1 - T.edge) * dome(t));
        if (h > z[y * p.w + x]!) [who[y * p.w + x], z[y * p.w + x]] = [k, h];
      });
    }
  }
  // Each crown's pale top: off its middle by under a pixel, ragged at its edge.
  const tops = list.map(([cx, cy, r]) => [cx + rng.range(-0.8, 0.8), cy + rng.range(-0.8, 0.8), r * rng.range(0.38, 0.5)] as const);
  for (let y = 0; y < p.h; y++) {
    for (let x = 0; x < p.w; x++) {
      const k = who[y * p.w + x]!;
      if (k < 0) continue;
      const h = z[y * p.w + x]! + rng.range(-T.leaf, T.leaf);
      const [tx, ty, tr] = tops[k]!;
      const tuft = rng.chance(0.07);
      if (joins(who, p.w, x, y)) p.px(x, y, dark, h - T.gap);
      else if (Math.hypot(x + 0.5 - tx, y + 0.5 - ty) < tr + rng.range(-0.5, 0.5) || tuft) p.px(x, y, pale, h + (tuft ? T.tuft : 0));
      else p.px(x, y, base, h);
    }
  }
}

/** Spots jittered as the old art's (a pixel either way), each its own height. */
const jitter = (spots: readonly (readonly [number, number, number])[], top: number, rng: Rng): Crown[] =>
  spots.map(([x, y, r]) => [x + rng.range(-1, 1), y + rng.range(-1, 1), r, top + rng.range(-T.vary, T.vary)] as const);

const C = CLUMP / 2;
/** A broadleaf wood's five crowns (four in a sparser one). */
const BROADLEAF: readonly (readonly [number, number, number])[] = [
  [C - 4, C - 4, 5],
  [C + 4, C - 3, 5],
  [C - 3, C + 4, 5],
  [C + 4, C + 4, 4.5],
  [C, C, 5.5],
];

function tree(species: TreeId, v: number, pal: Pal, seed: number): LitPicture {
  const rng = new Rng(seed);
  const c = 11;
  return paint(CLUMP, CLUMP, (p) => {
    if (species === 'broadleaf') crowns(p, jitter(v === 1 ? BROADLEAF.slice(0, 4) : BROADLEAF, T.broadleaf, rng), leaves(pal), false, rng);
    else if (species === 'conifer') {
      // Pines: cones, with a ring of dark needle tips round each.
      const spots =
        v === 0
          ? ([[c - 4, c - 3, 4.5], [c + 4, c - 2, 4], [c - 1, c + 4, 4.5], [c + 5, c + 5, 3.5]] as const)
          : ([[c - 3, c - 4, 4], [c + 3, c + 1, 5], [c - 4, c + 4, 3.5]] as const);
      const list = spots.map(([x, y, r]) => [x, y, r, T.conifer + rng.range(-T.vary, T.vary)] as const);
      for (const [x, y, r, top] of list) {
        for (let k = 0; k < 8; k++) {
          const a = (k / 8) * Math.PI * 2;
          p.px(Math.round(x + Math.cos(a) * (r + 0.6)), Math.round(y + Math.sin(a) * (r + 0.6)), pal.pineDark, top * T.coneEdge);
        }
      }
      crowns(p, list, [pal.pine, pal.pineHi, pal.pineDark], true, rng);
    } else {
      // Birch: small, light, airy crowns, their pale trunks showing between them.
      const spots =
        v === 0
          ? ([[c - 4, c - 3, 3.5], [c + 3, c - 4, 3], [c + 4, c + 3, 3.5], [c - 3, c + 4, 3]] as const)
          : ([[c - 2, c - 4, 3.5], [c + 4, c, 3.5], [c - 4, c + 3, 3.5]] as const);
      for (const [x, y] of spots) p.rect(Math.round(x + 1), Math.round(y + 2), 1, 3, pal.bark, T.birch * T.edge);
      crowns(p, spots.map(([x, y, r]) => [x, y, r, T.birch + rng.range(-T.vary, T.vary)] as const), [pal.birch, pal.birchHi, pal.canopy], false, rng);
    }
  });
}

/** A broadleaf crown's tones in a look. */
const leaves = (pal: Pal): Leaves => [pal.canopy, pal.canopyLight, pal.canopyShadow];

/** A wood with no species (`clump0`/`clump1`), as broadleaf; `clump_damaged`: two burnt crowns, low, flecked with ash. */
function clump(damaged: boolean, pal: Pal, seed: number): LitPicture {
  const rng = new Rng(seed);
  return paint(CLUMP, CLUMP, (p) => {
    if (!damaged) {
      crowns(p, jitter(BROADLEAF, T.broadleaf, rng), leaves(pal), false, rng);
      return;
    }
    const spots = [
      [C - 3, C - 2, 4],
      [C + 4, C + 3, 3.5],
    ] as const;
    crowns(p, jitter(spots, T.broadleaf * T.burnt, rng), leaves(pal), false, rng);
    p.speckle(rng, 4, 4, 14, 14, 6, pal.ash);
  });
}

/**
 * Trees run over (`forest_flattened…`, as the old `fallenTrees`): two or three trunks pushed over
 * the way the hull drove, each crown crushed flat at its top (dark round its edge, pale leaves
 * through it) and a splintered stump at its foot, over churned ground; see-through round it.
 */
function fallenTrees(pal: Pal, seed: number): LitPicture {
  const rng = new Rng(seed);
  return paint(TILE, TILE, (p) => {
    for (let i = 0; i < 10; i++) p.px(1 + rng.int(0, TILE - 3), 1 + rng.int(0, TILE - 3), pal.dirtDark, 0);
    const n = rng.chance(0.3) ? 3 : 2;
    for (let i = 0; i < n; i++) {
      const a = rng.sign() * rng.range(0.5, 1.2);
      const len = rng.range(8, 12);
      const sx = Math.sin(a);
      const cy = -Math.cos(a);
      const tx = rng.range(4, TILE - 4);
      const ty = ((i + rng.range(0.15, 0.85)) / n) * (TILE - 8) + 3.5;
      const x0 = tx - sx * len;
      const y0 = ty - cy * len;
      const rx = rng.range(2.4, 3.2);
      const ry = rng.range(2, 2.6);
      for (let y = -3; y <= 3; y++) {
        for (let x = -4; x <= 4; x++) {
          const d = Math.hypot((x + 0.5 - (tx % 1)) / rx, (y + 0.5 - (ty % 1)) / ry);
          if (d > 1 + rng.range(-0.3, 0.05)) continue;
          p.px(Math.floor(tx) + x, Math.floor(ty) + y, d > 0.7 ? pal.canopyShadow : rng.chance(0.3) ? pal.canopyLight : pal.canopy, T.crushed * (1 - 0.5 * Math.min(1, d)));
        }
      }
      for (let t = 0; t <= len - 2; t += 0.5) p.px(Math.round(x0 + sx * t), Math.round(y0 + cy * t), pal.trunk, T.log);
      p.px(Math.round(x0), Math.round(y0), pal.ashLight, T.log);
    }
  });
}

// ── Rock ─────────────────────────────────────────────────────────────────────────────────────

/**
 * The outcrop's pictures: each one's seed, where its stones lie (each one's middle from the
 * picture's, and about how far out its foot is), and where its curling crack is, if it has one. The
 * first two are also the old sheet's `boulder0` and `boulder1`.
 */
const ROCKS: readonly { seed: number; stones: readonly (readonly [dx: number, dy: number, size: number])[]; curl?: readonly [dx: number, dy: number] }[] = [
  { seed: 3093, stones: [[-0.5, 0, 9.5]], curl: [-2, -1] },
  { seed: 3124, stones: [[-2.5, 2, 8], [5, -4.5, 5]] },
  { seed: 3151, stones: [[1, -0.5, 9]] },
  { seed: 3187, stones: [[3, 2.5, 8], [-5, -4, 5.5]], curl: [3, 2.5] },
  { seed: 3203, stones: [[0, 1, 9.5]] },
  { seed: 3242, stones: [[-4.5, -1, 6.5], [4.5, 1.5, 6.5]] },
];

/** One flat face of a stone: the height at a point from the stone's middle. */
type Face = (dx: number, dy: number) => number;

/**
 * An outcrop's tile: two or three angular stones of different sizes, lying against each other. A
 * stone is cut from flat faces: three or four sides sloping in from an uneven foot, each its own
 * steepness and facing, and a top that is two faces meeting along a ridge on a diagonal, or one face
 * tilted. So every face is one tilted plane, and faces meet at ridges with no step between: under a
 * low sun a face is one tone, not a rim of glare. The colours follow the faces (SPEC §11.5 "The
 * rule"): each face in one of three tones of the stone, no two sides of a ridge round the foot
 * alike, the same whichever way the light comes; a dark seam along some ridges and wherever stone
 * lies on stone, cut a little into the height; on some a curling crack; flecks and moss.
 *
 * The stones stand off the tile's own square (22 px of picture on a 16-px tile), so where tiles lie
 * together a later one's stones lie over the earlier one's, and the joins are the stones' own
 * slanted edges, not the grid's.
 */
function boulder(pal: Pal, { seed, stones, curl }: (typeof ROCKS)[number]): LitPicture {
  const rng = new Rng(seed);
  const tones = [pal.stoneHi, pal.stone, shadeOf(pal.stone, -16)];
  const made = stones.map(([dx, dy, size]) => {
    // A small stone has fewer faces, so its faces are no smaller.
    const small = size < 7;
    const n = small ? 3 : rng.int(3, 4);
    // The sides' facings: unevenly round the compass.
    const gaps = Array.from({ length: n }, () => rng.range(0.6, 1.5));
    const round = gaps.reduce((a, g) => a + g, 0);
    let turn = rng.range(0, Math.PI * 2);
    const sides: Face[] = gaps.map((gap) => {
      turn += (gap / round) * Math.PI * 2;
      const [ux, uy, out, slope] = [Math.cos(turn), Math.sin(turn), size * rng.range(0.82, 1.05), rng.range(R.slope[0], R.slope[1])];
      return (x, y) => R.edge + slope * (out - x * ux - y * uy);
    });
    // The top: a ridge on a diagonal, its two faces falling away either side, or one face tilted.
    const lie = Math.PI / 4 + rng.int(0, 3) * (Math.PI / 2) + rng.range(-0.3, 0.3);
    const top = R.edge + size * R.slope[1] * rng.range(0.45, 0.6);
    const [vx, vy, off] = [Math.cos(lie) * R.tilt, Math.sin(lie) * R.tilt, rng.range(-0.25, 0.25) * size * R.tilt];
    const tops: Face[] = !small && rng.chance(0.7) ? [(x, y) => top + x * vx + y * vy + off, (x, y) => top - x * vx - y * vy - off] : [(x, y) => top + x * vx + y * vy];
    const first = rng.int(0, 2);
    return {
      x: C + dx,
      y: C + dy,
      faces: [...sides, ...tops],
      // Round the foot no two neighbours alike (the last differs from the first as well); the top's faces in the two paler tones.
      tone: [...sides.map((_, k) => tones[k === n - 1 && n % 3 === 1 ? (first + 1) % 3 : (first + k) % 3]!), ...tops.map((_, k) => tones[(first + k) % 2]!)],
      // Which faces have a dark seam along their ridges with the faces after them: one side always.
      seam: [...sides.map((_, k) => k === 0 || rng.chance(0.25)), ...tops.map(() => rng.chance(0.5))],
    };
  });
  return paint(CLUMP, CLUMP, (p) => {
    // Which stone stands highest over each pixel, and which of its faces is the lowest there (-1: no stone).
    const stone = new Int8Array(p.w * p.h).fill(-1);
    const face = new Int8Array(p.w * p.h).fill(-1);
    for (let y = 0; y < p.h; y++) {
      for (let x = 0; x < p.w; x++) {
        let best = 0;
        made.forEach((s, k) => {
          const zs = s.faces.map((f) => f(x + 0.5 - s.x, y + 0.5 - s.y));
          const z = Math.min(...zs);
          if (z < R.edge || z <= best) return;
          best = z;
          stone[y * p.w + x] = k;
          face[y * p.w + x] = zs.indexOf(z);
        });
        const s = made[stone[y * p.w + x]!];
        if (s) p.px(x, y, s.tone[face[y * p.w + x]!]!, best);
      }
    }
    const at = (x: number, y: number) => (x >= 0 && y >= 0 && x < p.w && y < p.h ? y * p.w + x : -1);
    for (let y = 0; y < p.h; y++) {
      for (let x = 0; x < p.w; x++) {
        const i = at(x, y);
        const s = made[stone[i]!];
        if (!s) continue;
        const f = face[i]!;
        const near = [at(x + 1, y), at(x, y + 1)];
        const foot = [...near, at(x - 1, y), at(x, y - 1)].some((j) => j < 0 || stone[j] === -1);
        // Stone on stone, and a seamed ridge between two faces of one stone.
        const join = near.some((j) => j >= 0 && stone[j] !== -1 && stone[j] !== stone[i]);
        const ridge = near.some((j) => j >= 0 && stone[j] === stone[i] && face[j] !== f && s.seam[Math.min(f, face[j]!)]);
        if (!join && !ridge) continue;
        p.mark(x, y, pal.stoneDark);
        if (!foot) p.lift(x, y, p.z(x, y) - R.seam);
      }
    }
    // A crack curling half round, as the old rock had.
    const [rx, ry, from] = [rng.range(3, 4), rng.range(1.8, 2.4), rng.range(0, Math.PI * 2)];
    if (curl) for (let a = 0; a < Math.PI * 1.3; a += 0.15) p.mark(Math.round(C + curl[0] + Math.cos(from + a) * rx), Math.round(C + curl[1] + Math.sin(from + a) * ry), pal.stoneDark);
    for (let i = 0; i < 4; i++) p.mark(rng.int(C - 7, C + 6), rng.int(C - 7, C + 6), pal.stoneHi);
    p.speckle(rng, C - 6, C - 6, 12, 12, 3, pal.grassDark);
  });
}

/** A boulder blown apart (`rock_rubble`): stones over dark earth, pale and grey, each with a dark chipped corner. */
function rubble(pal: Pal, seed: number): LitPicture {
  const rng = new Rng(seed);
  return paint(TILE, TILE, (p) => {
    p.rect(0, 0, TILE, TILE, pal.dirtDark, 0);
    p.speckle(rng, 0, 0, TILE, TILE, 10, pal.gravel);
    for (let i = 0; i < 9; i++) {
      const x = rng.int(1, 12);
      const y = rng.int(1, 12);
      const s = rng.int(2, 3);
      const top = rng.range(R.pebble, R.stone);
      p.rect(x, y, s, s, rng.chance(0.4) ? pal.stoneHi : pal.stone, (i, j) => top * ((i === x || i === x + s - 1) && (j === y || j === y + s - 1) ? 0.6 : 1));
      p.mark(x + rng.pick([0, s - 1]), y + rng.pick([0, s - 1]), pal.stoneDark);
    }
  });
}

// ── Buildings ────────────────────────────────────────────────────────────────────────────────

/**
 * A pitched roof (as the old `pitched`): a gable, its ridge along the longer side, or a hip, sloped
 * at the ends too. Its slopes are its heights, rising from the eaves to the ridge; its courses of
 * tiles are marked on both slopes alike, and its ridge is capped with a paler course standing just
 * proud. Where it meets a roof already there, the higher wins.
 */
function pitched(p: LitPainter, x: number, y: number, w: number, h: number, color: string, hip: boolean): void {
  const across = w >= h;
  const ridge = Math.floor(((across ? h : w) - 1) / 2);
  const rise = (B.ridge - B.eaves) / Math.max(1, ridge);
  const course = shadeOf(color, -14);
  const cap = shadeOf(color, 14);
  for (let j = 0; j < h; j++) {
    for (let i = 0; i < w; i++) {
      const dy = across ? Math.min(j, h - 1 - j) : Math.min(i, w - 1 - i);
      const dx = across ? Math.min(i, w - 1 - i) : Math.min(j, h - 1 - j);
      const z = B.eaves + rise * Math.min(ridge, hip ? Math.min(dx, dy) : dy);
      if (p.opaque(x + i, y + j) && p.z(x + i, y + j) > z) continue;
      const side = !(hip && dx < dy);
      const tiles = side && dy !== ridge && (across ? i : j) % 3 === 1 && (across ? j : i) % 2 === 0;
      if (side && dy === ridge) p.px(x + i, y + j, cap, z + B.cap);
      else p.px(x + i, y + j, tiles ? course : color, z);
    }
  }
}

function chimney(p: LitPainter, pal: Pal, x: number, y: number): void {
  p.rect(x, y, 2, 2, pal.wall, B.chimney);
  p.px(x, y, pal.hole, B.chimney - 1);
}

/** `n` pixels in a rect from a seeded stream (as the old `speckle`), each handed to `put`. */
function scatter(rng: Rng, x: number, y: number, w: number, h: number, n: number, put: (x: number, y: number) => void): void {
  for (let i = 0; i < n; i++) put(x + rng.int(0, w - 1), y + rng.int(0, h - 1));
}

/**
 * Blown-in roof, scorch, and debris over a damaged building's tile, from the same stream as the old
 * `damageTile`: the roof fallen in to the floor, holes through it, soot, and debris lying on what is
 * left (or on the ground beside it).
 */
function damage(p: LitPainter, rng: Rng, pal: Pal): void {
  const hx = rng.int(2, 9);
  const hy = rng.int(2, 9);
  const [w, h] = [rng.int(3, 5), rng.int(3, 4)];
  for (let j = hy; j < hy + h; j++) for (let i = hx; i < hx + w; i++) p.px(i, j, pal.rubbleDark, p.opaque(i, j) ? B.floor : 0);
  for (let j = hy - 1; j < hy + 1; j++) for (let i = hx - 1; i < hx + 1; i++) p.px(i, j, pal.rubbleDark, p.z(i, j) + B.debris);
  scatter(rng, 1, 1, 14, 14, 10, (i, j) => {
    if (p.opaque(i, j) && p.z(i, j) > B.floor) p.px(i, j, pal.hole, B.floor);
  });
  scatter(rng, 1, 1, 14, 14, 8, (i, j) => (p.opaque(i, j) ? p.mark(i, j, pal.ash) : p.px(i, j, pal.ash, 0)));
  scatter(rng, 1, 1, 14, 14, 4, (i, j) => p.px(i, j, pal.rubble, p.z(i, j) + B.debris));
}

/** A house (four styles) or a farmhouse (two), as the old `drawStructure` lays them out. */
function building(id: 'house' | 'farmhouse', style: number, pal: Pal, rng: Rng): (p: LitPainter) => void {
  return (p) => {
    if (id === 'house') {
      if (style === 0) {
        pitched(p, 1, 2, 13, 11, pal.roofA, false);
        chimney(p, pal, rng.int(3, 9), 3);
      } else if (style === 1) {
        pitched(p, 2, 1, 11, 13, pal.roofB, false);
        chimney(p, pal, 3, rng.int(3, 9));
      } else if (style === 2) {
        pitched(p, 2, 2, 12, 11, pal.roofA, true);
        p.rect(7, 13, 2, 3, pal.rubble, 0); // the path to the street
      } else {
        // An L: a main wing and a side wing.
        pitched(p, 1, 1, 13, 7, pal.roofB, false);
        pitched(p, 1, 7, 6, 7, pal.roofB, false);
        chimney(p, pal, 10, 2);
      }
    } else if (style === 0) {
      pitched(p, 1, 1, 13, 7, pal.roofA, false);
      pitched(p, 8, 1, 6, 13, pal.roofA, false);
      // The porch: a plank lean-to falling away from the wall.
      p.rect(2, 9, 5, 3, pal.plank, (_x, j) => B.porchHigh + ((B.porchLow - B.porchHigh) * (j - 9)) / 2);
      chimney(p, pal, 3, 2);
    } else {
      pitched(p, 2, 2, 12, 11, pal.roofB, true);
      chimney(p, pal, 9, 4);
      p.rect(1, 14, 4, 1, pal.trunk, B.fence);
    }
  };
}

export function terrainPictures(): Entry[] {
  const pal = lookPalette(LIT_TERRAIN.biome, LOOK);
  const tiles = new Map<string, LitPicture>();
  const clumps = new Map<string, LitPicture>();
  clumps.set('clump0', clump(false, pal, 3000));
  clumps.set('clump1', clump(false, pal, 3031));
  clumps.set('clump_damaged', clump(true, pal, 3062));
  const rocks = ROCKS.map((rock) => boulder(pal, rock));
  clumps.set('boulder0', rocks[0]!);
  clumps.set('boulder1', rocks[1]!);
  (['broadleaf', 'conifer', 'birch'] as const).forEach((species, si) => {
    for (let v = 0; v < 2; v++) clumps.set(frameName.tree(species, v), tree(species, v, pal, 3500 + si * 13 + v));
  });
  (['forest_flattened', 'forest_flattened1', 'forest_flattened2', 'forest_flattened3'] as const).forEach((name, i) => tiles.set(name, fallenTrees(pal, 1600 + i * 77)));
  tiles.set('rock_rubble', rubble(pal, 1700));
  // Seeded as the old sheet seeds each structure, so chimneys and damage fall where they did.
  const order = structuresOf(LIT_TERRAIN.biome);
  for (const id of ['house', 'farmhouse'] as const) {
    const def = STRUCTURES[id];
    if (def.cols !== 1 || def.rows !== 1) throw new Error(`${id} is no longer one tile`);
    for (let style = 0; style < def.styles; style++) {
      const seed = 7000 + order.indexOf(id) * 131 + style * 17;
      for (const d of [false, true]) {
        tiles.set(
          frameName.structure(id, style, 0, 0, d),
          paint(TILE, TILE, (p) => {
            building(id, style, pal, new Rng(seed))(p);
            if (d) damage(p, new Rng(seed + 1), pal);
          }),
        );
      }
    }
  }
  return [
    [LIT_SHEETS.tiles, tiles],
    [LIT_SHEETS.clumps, clumps],
    [LIT_ROCKS, rocks],
  ];
}
