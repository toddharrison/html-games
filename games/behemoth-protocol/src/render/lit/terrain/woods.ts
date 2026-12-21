import type { TreeId } from '../../../content/structures';
import { Rng } from '../../../sim/rng';
import type { Pal } from '../../looks';
import { CLUMP, frameName, TILE } from '../../tileFrames';
import type { LitFamily } from '../family';
import { HEIGHTS } from '../heights';
import { dome, paint, type LitPainter, type LitPicture } from '../picture';

/**
 * Woods as lit pictures (SPEC §11.5): the clump frames, the three temperate species, a burnt clump,
 * and trees run over, on temperate ground in each of its looks. Held under the old sheets' frame
 * names (render/tileFrames.ts), coloured from the look's palette, with no drop shadows, lit rims,
 * or shaded slopes: crowns are domes and cones.
 *
 * What a material looks like of itself is kept, in its own tones (SPEC §11.5 "The rule": a surface
 * keeps its own pattern), laid the same whichever way the light comes, with the heights following
 * it: a crown's pale top, leaf tufts, and the dark gaps between crowns.
 */

const T = HEIGHTS.trees;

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

export const FAMILY: LitFamily = {
  id: 'woods',
  title: 'Woods, hedges, crops, and lawns',
  sheets(biome, _look, pal) {
    if (biome !== 'temperate') return {};
    const clumps = new Map<string, LitPicture>();
    clumps.set('clump0', clump(false, pal, 3000));
    clumps.set('clump1', clump(false, pal, 3031));
    clumps.set('clump_damaged', clump(true, pal, 3062));
    (['broadleaf', 'conifer', 'birch'] as const).forEach((species, si) => {
      for (let v = 0; v < 2; v++) clumps.set(frameName.tree(species, v), tree(species, v, pal, 3500 + si * 13 + v));
    });
    const tiles = new Map<string, LitPicture>();
    (['forest_flattened', 'forest_flattened1', 'forest_flattened2', 'forest_flattened3'] as const).forEach((name, i) => tiles.set(name, fallenTrees(pal, 1600 + i * 77)));
    return { tiles, clumps };
  },
  pending: ['clumps#clump*', 'clumps#hedge*', 'clumps#t.*', 'tiles#forest_*', 'tiles#hedge_floor*', 'tiles#lawn', 'tiles#farm*'],
  exempt: {},
};
