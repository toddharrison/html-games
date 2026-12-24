import { TREE_IDS, type TreeId } from '../../../content/structures';
import { Rng } from '../../../sim/rng';
import type { Pal } from '../../looks';
import { cutCorner, softFrame } from '../../views/softEdges';
import { CLUMP, CLUMP_FRAMES, frameName, TILE, TILE_FRAMES, type ClumpFrame, type TileFrame } from '../../views/tileFrames';
import type { LitFamily } from '../family';
import { HEIGHTS } from '../heights';
import { derive, dome, paint, rgbaOf, type LitPainter, type LitPicture } from '../picture';

/**
 * Woods, hedges, crops, and lawns as lit pictures (SPEC §11.5), in every biome and look: the clump
 * frames, the six species, hedges, a burnt clump, and the floors (whole, rounded at their corners,
 * burnt, blown up, run over), fields, and lawns. Held under the old sheets' frame names
 * (render/views/tileFrames.ts), coloured from the look's palette, with no drop shadows, lit rims, or
 * shaded slopes: crowns are domes and cones.
 *
 * What a material looks like of itself is kept, in its own tones (SPEC §11.5 "The rule": a surface
 * keeps its own pattern), laid the same whichever way the light comes, with the heights following
 * it: a crown's pale top, leaf tufts, and the dark gaps between crowns.
 */

const T = HEIGHTS.trees;
const F = HEIGHTS.woodFloor;

/**
 * How thick snow lies on the arctic's crowns and limbs, by look: how wide a cap it makes on a
 * crown's top (render/oldPictures/tileArt.ts flecks every arctic look's trees alike; here deep snow loads them,
 * the wind strips them, and a thaw leaves a little).
 */
const SNOW: Readonly<Record<string, number>> = { deepSnow: 0.8, windswept: 0.45, thaw: 0.2 };

/** A crown: its middle, its radius, and its top. */
type Crown = readonly [x: number, y: number, r: number, top: number];

/** How a crown rises: a cone or a dome, its edge at `edge` of its top, the dark where it meets the next `gap` under its leaves. */
type Form = { readonly cone?: true; readonly edge: number; readonly gap: number };
const DOME: Form = { edge: T.edge, gap: T.gap };
const CONE: Form = { cone: true, edge: T.coneEdge, gap: T.gap };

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
function crowns(p: LitPainter, list: readonly Crown[], [base, pale, dark]: Leaves, { cone, edge, gap }: Form, rng: Rng): void {
  // Which crown stands highest over each pixel (-1: none), and how high.
  const who = new Int8Array(p.w * p.h).fill(-1);
  const z = new Float32Array(p.w * p.h);
  for (let y = 0; y < p.h; y++) {
    for (let x = 0; x < p.w; x++) {
      list.forEach(([cx, cy, r, top], k) => {
        const t = 1 - Math.hypot(x + 0.5 - cx, y + 0.5 - cy) / r;
        const h = t < 0 ? 0 : top * (edge + (1 - edge) * (cone ? t : dome(t)));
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
      if (joins(who, p.w, x, y)) p.px(x, y, dark, h - gap);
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

/**
 * Snow lying on crowns or limbs (the arctic, `cover` by its look, `SNOW`): a ragged cap on each
 * crown's top, wider the deeper the snow, and a few flecks lower down; never in the dark between
 * crowns (`dark`), a little proud of what it lies on; the same whichever way the light comes. Its
 * own stream, so a crown is the same shape under it as in any other biome.
 */
function snow(p: LitPainter, list: readonly Crown[], cover: number, color: string, dark: string | undefined, rng: Rng): void {
  const gap = dark && rgbaOf(dark);
  for (let y = 0; y < p.h; y++) {
    for (let x = 0; x < p.w; x++) {
      const i = (y * p.w + x) * 4;
      if (!p.opaque(x, y) || (gap && p.rgba[i] === gap[0] && p.rgba[i + 1] === gap[1] && p.rgba[i + 2] === gap[2])) continue;
      const t = Math.max(0, ...list.map(([cx, cy, r]) => 1 - Math.hypot(x + 0.5 - cx, y + 0.5 - cy) / r));
      const cap = t > 1 - cover * 0.6 + rng.range(-0.15, 0.15);
      if (cap || rng.chance(cover * 0.08)) p.px(x, y, color, p.z(x, y) + T.snow);
    }
  }
}

/**
 * A palm from above (as the old `palm`, less its drop shadow and the droop it drew as a lean down
 * the screen): seven fronds straight out from its heart, pale toward it, arching down to their tips
 * in their heights; its heart, where they meet, at `top`. Where fronds cross, the higher is kept.
 */
function palm(p: LitPainter, pal: Pal, cx: number, cy: number, r: number, top: number): void {
  for (let k = 0; k < 7; k++) {
    const a = (k / 7) * Math.PI * 2 + 0.3;
    for (let t = 1; t < r; t += 0.7) {
      const x = Math.round(cx + Math.cos(a) * t);
      const y = Math.round(cy + Math.sin(a) * t);
      const z = top * (1 - (1 - T.palmTip) * (t / r) ** 1.5);
      if (p.z(x, y) < z) p.px(x, y, t < r * 0.5 ? pal.canopyLight : pal.canopy, z);
    }
  }
  p.disc(cx, cy, 1.3, pal.trunk, top);
}

/** A scrub bush: low and round, dense as a hedge where two meet. */
const SCRUB: Form = { edge: T.scrubEdge, gap: HEIGHTS.hedges.gap };

/**
 * A species' overlay (`t.<species>.<v>`), two ways each, as the old `drawTree` lays them out. In the
 * arctic (`cover` over 0) snow lies on every kind but palms and scrub, as it did on the old.
 */
function tree(species: TreeId, v: number, pal: Pal, seed: number, cover: number): LitPicture {
  const rng = new Rng(seed);
  const c = 11;
  return paint(CLUMP, CLUMP, (p) => {
    // The crowns snow caps, and the dark it keeps out of.
    let list: readonly Crown[] = [];
    let dark: string | undefined;
    if (species === 'broadleaf') {
      list = jitter(v === 1 ? BROADLEAF.slice(0, 4) : BROADLEAF, T.broadleaf, rng);
      crowns(p, list, leaves(pal), DOME, rng);
      dark = pal.canopyShadow;
    } else if (species === 'conifer') {
      // Pines: cones, with a ring of dark needle tips round each.
      const spots =
        v === 0
          ? ([[c - 4, c - 3, 4.5], [c + 4, c - 2, 4], [c - 1, c + 4, 4.5], [c + 5, c + 5, 3.5]] as const)
          : ([[c - 3, c - 4, 4], [c + 3, c + 1, 5], [c - 4, c + 4, 3.5]] as const);
      list = spots.map(([x, y, r]) => [x, y, r, T.conifer + rng.range(-T.vary, T.vary)] as const);
      for (const [x, y, r, top] of list) {
        for (let k = 0; k < 8; k++) {
          const a = (k / 8) * Math.PI * 2;
          p.px(Math.round(x + Math.cos(a) * (r + 0.6)), Math.round(y + Math.sin(a) * (r + 0.6)), pal.pineDark, top * T.coneEdge);
        }
      }
      crowns(p, list, [pal.pine, pal.pineHi, pal.pineDark], CONE, rng);
      dark = pal.pineDark;
    } else if (species === 'birch') {
      // Birch: small, light, airy crowns, their pale trunks showing between them.
      const spots =
        v === 0
          ? ([[c - 4, c - 3, 3.5], [c + 3, c - 4, 3], [c + 4, c + 3, 3.5], [c - 3, c + 4, 3]] as const)
          : ([[c - 2, c - 4, 3.5], [c + 4, c, 3.5], [c - 4, c + 3, 3.5]] as const);
      for (const [x, y] of spots) p.rect(Math.round(x + 1), Math.round(y + 2), 1, 3, pal.bark, T.birch * T.edge);
      list = spots.map(([x, y, r]) => [x, y, r, T.birch + rng.range(-T.vary, T.vary)] as const);
      crowns(p, list, [pal.birch, pal.birchHi, pal.canopy], DOME, rng);
      dark = pal.canopy;
    } else if (species === 'palm') {
      // One big palm, or two smaller and lower.
      if (v === 0) palm(p, pal, c, c, 8, T.palm);
      else {
        palm(p, pal, c - 3, c - 2, 6.5, T.palm - 1.5);
        palm(p, pal, c + 4, c + 4, 5.5, T.palm - 2.5);
      }
      return;
    } else if (species === 'scrub') {
      // Three or four low bushes where the old ones lie, each its own height.
      const spots = Array.from({ length: v === 0 ? 4 : 3 }, () => [c + rng.range(-6, 6), c + rng.range(-6, 6), rng.range(1.6, 2.6)] as const);
      crowns(p, spots.map(([x, y, r]) => [x, y, r, T.scrub + rng.range(-T.scrubVary, T.scrubVary)] as const), [pal.scrub, pal.scrubHi, pal.canopyShadow], SCRUB, rng);
      return;
    } else {
      // Dead trees: a bare trunk, and limbs out from it falling to their tips, bark near the trunk
      // and pale twigs beyond (the longest limb reaches 7 px). Where limbs cross, the higher is kept.
      // Snow lies on it in flecks, with no crown to cap (`list` stays empty), so its dark trunk shows.
      const trunks = v === 0 ? [[c, c]] : [[c - 4, c - 3], [c + 4, c + 4]];
      for (const [x, y] of trunks as [number, number][]) {
        for (let k = 0; k < 6; k++) {
          const a = rng.range(0, Math.PI * 2);
          const len = rng.range(3, 7);
          for (let t = 0; t < len; t += 0.8) {
            const [px, py] = [Math.round(x + Math.cos(a) * t), Math.round(y + Math.sin(a) * t)];
            const z = T.dead * (1 - ((1 - T.limbTip) * t) / 7);
            if (p.z(px, py) < z) p.px(px, py, t < 3 ? pal.trunk : pal.canopyHi, z);
          }
        }
        p.disc(x, y, 1.4, pal.trunk, T.dead);
      }
    }
    if (cover > 0) snow(p, list, cover, pal.grassLight, dark, new Rng(seed + 1));
  });
}

/** A broadleaf crown's tones in a look. */
const leaves = (pal: Pal): Leaves => [pal.canopy, pal.canopyLight, pal.canopyShadow];

/** A wood with no species (`clump0`/`clump1`), as broadleaf, snow on it in the arctic; `clump_damaged`: two burnt crowns, low, flecked with ash. */
function clump(damaged: boolean, pal: Pal, seed: number, cover: number): LitPicture {
  const rng = new Rng(seed);
  return paint(CLUMP, CLUMP, (p) => {
    if (!damaged) {
      const list = jitter(BROADLEAF, T.broadleaf, rng);
      crowns(p, list, leaves(pal), DOME, rng);
      if (cover > 0) snow(p, list, cover, pal.grassLight, pal.canopyShadow, new Rng(seed + 1));
      return;
    }
    const spots = [
      [C - 3, C - 2, 4],
      [C + 4, C + 3, 3.5],
    ] as const;
    crowns(p, jitter(spots, T.broadleaf * T.burnt, rng), leaves(pal), DOME, rng);
    p.speckle(rng, 4, 4, 14, 14, 6, pal.ash);
  });
}

/** A hedge's bushes, packed edge to edge in a low bank (the old `drawClump`'s). */
const HEDGE: readonly (readonly [number, number, number])[] = [
  [C - 5, C - 3, 3.5],
  [C, C - 4, 3.5],
  [C + 5, C - 3, 3.5],
  [C - 5, C + 3, 3.5],
  [C, C + 2, 4],
  [C + 5, C + 3, 3.5],
];

/** A hedge (`hedge0`/`hedge1`): a low, dense, steep-sided bank of bushes in the paler leaves, each pale on top and dark where it meets the next; snow on it in the arctic. */
function hedge(pal: Pal, seed: number, cover: number): LitPicture {
  const rng = new Rng(seed);
  const H = HEIGHTS.hedges;
  return paint(CLUMP, CLUMP, (p) => {
    const list = HEDGE.map(([x, y, r]) => [x + rng.range(-1, 1), y + rng.range(-1, 1), r, H.top] as const);
    crowns(p, list, [pal.canopyLight, pal.canopyHi, pal.canopyShadow], H, rng);
    if (cover > 0) snow(p, list, cover, pal.grassLight, pal.canopyShadow, new Rng(seed + 1));
  });
}

/** A floor (`forest_floor`, `hedge_floor`): the look's dark ground, flecked with earth, a wood's with roots standing a little. No shade: what stands over it throws its own. */
function floor(wood: boolean, pal: Pal, seed: number): LitPicture {
  const rng = new Rng(seed);
  return paint(TILE, TILE, (p) => {
    p.rect(0, 0, TILE, TILE, pal.grassDark, 0);
    for (let i = 0; i < (wood ? 8 : 6); i++) p.px(rng.int(0, TILE - 1), rng.int(0, TILE - 1), pal.dirt, 0);
    if (wood) for (let i = 0; i < 6; i++) p.px(rng.int(0, TILE - 1), rng.int(0, TILE - 1), pal.trunk, F.root);
  });
}

/** A whole floor with its rounded corners (`mask`, render/views/softEdges.ts) cut away, as the old sheet cuts them. */
const rounded = (whole: LitPicture, mask: number) => derive(whole, (x, y, c, z) => (cutCorner(mask, x, y, TILE) >= 0 ? null : [c, z]));

/**
 * A ragged blot on the ground (as the old `scorch`): solid out to about `r`, wobbling by angle, then
 * flecks thinning to the tile's edge; see-through round it. Its core lies `z` over the ground, its
 * flecks level. The roads' and the hazards' scorched frames are painted by it too.
 */
export function scorch(p: LitPainter, rng: Rng, r: number, core: readonly string[], flecks: readonly string[], z = 0): void {
  const c = TILE / 2;
  const [a, b] = [rng.range(0, Math.PI * 2), rng.range(0, Math.PI * 2)];
  for (let y = 0; y < TILE; y++) {
    for (let x = 0; x < TILE; x++) {
      const d = Math.hypot(x + 0.5 - c, y + 0.5 - c);
      const th = Math.atan2(y + 0.5 - c, x + 0.5 - c);
      const edge = r + 1.2 * Math.sin(3 * th + a) + 0.8 * Math.sin(5 * th + b);
      if (d < edge) p.px(x, y, rng.chance(0.6) ? core[0]! : rng.pick(core), z);
      else if (d < c && rng.chance(0.45 * (1 - (d - edge) / (c - edge)))) p.px(x, y, rng.pick(flecks), 0);
    }
  }
}

/** A burning wood's floor (`forest_floor_burnt…`): a scorch under the burning crowns, with two fallen logs. */
function burnt(pal: Pal, seed: number): LitPicture {
  const rng = new Rng(seed);
  return paint(TILE, TILE, (p) => {
    scorch(p, rng, 6.5, [pal.canopyShadow, pal.grassDark, pal.ash], [pal.ash, pal.canopyShadow]);
    p.rect(9, 3, 4, 1, pal.trunk, T.log);
    p.rect(3, 12, 1, 3, pal.trunk, T.log);
  });
}

/** A blown-up wood (`forest_destroyed…`): ash and charred earth, three broken stumps each with its charred heart, and an ember or two. */
function blown(pal: Pal, seed: number): LitPicture {
  const rng = new Rng(seed);
  return paint(TILE, TILE, (p) => {
    scorch(p, rng, 5.5, [pal.ash, pal.ashLight, pal.dirtDark], [pal.ash, pal.dirtDark]);
    for (let i = 0; i < 3; i++) {
      const [x, y] = [rng.int(4, 10), rng.int(4, 10)];
      p.px(x, y, pal.hole, F.charred);
      p.px(x + 1, y, pal.trunk, F.stump);
    }
    p.px(rng.int(5, 10), rng.int(5, 10), pal.ember, F.ember);
    if (rng.chance(0.5)) p.px(rng.int(5, 10), rng.int(5, 10), pal.ember, F.ember);
  });
}

/**
 * A field (`farm0` wheat, `farm1` greens): crops in rows two pixels deep across the tile, each plant
 * its own height, with darker plants among them and a clod of earth here and there; bare furrows
 * between. Coloured from the look's crops. Run over (`farm_flattened`): crushed crop lying on the earth.
 */
function field(name: 'farm0' | 'farm1' | 'farm_flattened', pal: Pal, seed: number): LitPicture {
  const rng = new Rng(seed);
  const K = HEIGHTS.crops;
  return paint(TILE, TILE, (p) => {
    p.rect(0, 0, TILE, TILE, pal.dirt, 0);
    if (name === 'farm_flattened') {
      for (let i = 0; i < 18; i++) p.px(rng.int(0, TILE - 1), rng.int(0, TILE - 1), pal.cropDark, K.crushed);
      for (let i = 0; i < 10; i++) p.px(rng.int(0, TILE - 1), rng.int(0, TILE - 1), pal.dirtDark, 0);
      return;
    }
    const [crop, z] = name === 'farm0' ? [pal.cropA, K.wheat] : [pal.cropB, K.greens];
    for (let y = 0; y < TILE; y += 4) {
      p.rect(0, y, TILE, 2, crop, () => z + rng.range(-K.vary, K.vary));
      p.speckle(rng, 0, y, TILE, 2, 4, pal.cropDark);
    }
    for (let i = 0; i < 4; i++) p.px(rng.int(0, TILE - 1), rng.int(0, TILE - 1), pal.dirtDark, 0);
  });
}

/** Mown grass (`lawn`): the biome's lawn in its mowing stripes, level. */
function lawn(pal: Pal, seed: number): LitPicture {
  const rng = new Rng(seed);
  return paint(TILE, TILE, (p) => {
    p.rect(0, 0, TILE, TILE, pal.lawn, 0);
    for (let x = 0; x < TILE; x += 8) p.rect(x, 0, 4, TILE, pal.lawnHi, 0);
    p.speckle(rng, 0, 0, TILE, TILE, 10, pal.lawnDark);
    p.speckle(rng, 0, 0, TILE, TILE, 6, pal.lawn);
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
  sheets(biome, look, pal) {
    const cover = biome === 'arctic' ? (SNOW[look.id] ?? 0) : 0;
    // The old sheets' seeds, by each frame's place in its list.
    const at = (name: ClumpFrame) => 3000 + CLUMP_FRAMES.indexOf(name) * 31;
    const seed = (name: TileFrame) => 1000 + TILE_FRAMES.indexOf(name) * 77;
    const clumps = new Map<string, LitPicture>();
    clumps.set('clump0', clump(false, pal, at('clump0'), cover));
    clumps.set('clump1', clump(false, pal, at('clump1'), cover));
    clumps.set('clump_damaged', clump(true, pal, at('clump_damaged'), 0));
    clumps.set('hedge0', hedge(pal, at('hedge0'), cover));
    clumps.set('hedge1', hedge(pal, at('hedge1'), cover));
    TREE_IDS.forEach((species, si) => {
      for (let v = 0; v < 2; v++) clumps.set(frameName.tree(species, v), tree(species, v, pal, 3500 + si * 13 + v, cover));
    });
    const tiles = new Map<string, LitPicture>();
    for (const name of ['forest_floor', 'hedge_floor'] as const) {
      const whole = floor(name === 'forest_floor', pal, seed(name));
      tiles.set(name, whole);
      for (let mask = 1; mask < 16; mask++) tiles.set(softFrame(name, mask), rounded(whole, mask));
    }
    for (const name of ['forest_floor_burnt', 'forest_floor_burnt1'] as const) tiles.set(name, burnt(pal, seed(name)));
    for (const name of ['forest_destroyed', 'forest_destroyed1'] as const) tiles.set(name, blown(pal, seed(name)));
    (['forest_flattened', 'forest_flattened1', 'forest_flattened2', 'forest_flattened3'] as const).forEach((name, i) => tiles.set(name, fallenTrees(pal, 1600 + i * 77)));
    for (const name of ['farm0', 'farm1', 'farm_flattened'] as const) tiles.set(name, field(name, pal, seed(name)));
    tiles.set('lawn', lawn(pal, seed('lawn')));
    return { tiles, clumps };
  },
  pending: [],
  exempt: {},
};
