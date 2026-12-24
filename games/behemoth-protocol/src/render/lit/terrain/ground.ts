import { Rng } from '../../../sim/rng';
import { SHORE } from '../../views/ground';
import type { Pal } from '../../looks';
import { PAL } from '../../palette';
import { cutCorner, softFrame } from '../../views/softEdges';
import { TILE, TILE_FRAMES, type TileFrame } from '../../views/tileFrames';
import type { LitFamily } from '../family';
import { HEIGHTS } from '../heights';
import { derive, paint, type LitPicture } from '../picture';

/**
 * The tiles that are the ground's own surface, as lit pictures (SPEC §11.5), in every biome and look:
 * water's and the shallows' ripples, ice, thin ice whole and cracked, a dry wadi's bed, and glass,
 * with the rounded-corner frames of ice and thin ice. Each is the old frame (render/oldPictures/tileArt.ts
 * `drawTile`) at its seed, its pixels where they were, with its painted glints left out: ice's and
 * glass's long pale streaks, and the wadi's lit pebbles (the stone's own colour now). Ripples, foam,
 * bubbles, and cracks are the surface's own and stay, as colour.
 *
 * All of it lies level. The water, the ice, and a wadi's bed lie low between their banks, and that
 * level is the painted ground's under them (render/views/ground.ts with `lit`; render/lit/heights/ground.ts):
 * so these pictures stand 0 over it, but for thin ice, a sheet `groundLevel.thinIce` thick over the
 * water painted under it, with open water at 0 where it is holed.
 */

const L = HEIGHTS.groundLevel;

/** Water's or the shallows' ripples (`water0/1`, `shallows0/1`), kept `SHORE.max` in from the edges; the pair a tile flips between differ in colour only. */
function ripples(name: 'water0' | 'water1' | 'shallows0' | 'shallows1', pal: Pal, seed: number): LitPicture {
  const rng = new Rng(seed);
  const m = SHORE.max;
  const odd = name.endsWith('1') ? 1 : 0;
  return paint(TILE, TILE, (p) => {
    if (name.startsWith('water')) {
      for (let i = 0; i < 3; i++) {
        const w = rng.int(3, 4);
        const x = rng.int(m, TILE - m - w);
        const y = m + ((rng.int(0, 2) * 3 + odd) % (TILE - 2 * m));
        p.rect(x, y, w, 1, pal.waterLight, 0);
      }
      return;
    }
    for (let i = 0; i < 2; i++) {
      const x = rng.int(m, TILE - m - 3);
      const y = m + ((rng.int(0, 2) * 3 + odd) % (TILE - 2 * m));
      p.rect(x, y, 3, 1, pal.shallowLight, 0);
    }
    if (odd) p.px(rng.int(m, TILE - m - 1), rng.int(m, TILE - m - 1), pal.foam, 0);
  });
}

/** The old art's glint, a pale streak: its rolls are taken so everything after it falls where it did, and nothing is drawn. */
const glint = (rng: Rng, x: readonly [number, number], y: readonly [number, number], w: readonly [number, number]): void => void [rng.int(...x), rng.int(...y), rng.int(...w)];

/** Solid ice (`ice0/1`): pale blue with frozen-in bubbles. */
function ice(seed: number): LitPicture {
  const rng = new Rng(seed);
  return paint(TILE, TILE, (p) => {
    p.rect(0, 0, TILE, TILE, PAL.ice, 0);
    p.speckle(rng, 0, 0, TILE, TILE, 10, PAL.iceDark);
    glint(rng, [0, 6], [2, 6], [5, 9]);
  });
}

/** Thin ice (`thinIce_intact`, `thinIce_damaged`): darker, the water showing through; once stressed, webbed with a crack and holed. */
function thinIce(damaged: boolean, pal: Pal, seed: number): LitPicture {
  const rng = new Rng(seed);
  return paint(TILE, TILE, (p) => {
    p.rect(0, 0, TILE, TILE, PAL.thinIce, L.thinIce);
    p.speckle(rng, 0, 0, TILE, TILE, 14, PAL.iceDark);
    glint(rng, [1, 8], [2, 12], [4, 6]);
    if (!damaged) return;
    let x = rng.int(2, 6);
    let y = rng.int(2, 6);
    for (let i = 0; i < 10; i++) {
      p.mark(x, y, PAL.iceCrack);
      x = Math.min(15, x + rng.int(0, 1));
      y = Math.min(15, y + rng.int(0, 2));
    }
    // Open water through the hole, at the water's own level.
    p.rect(rng.int(3, 11), rng.int(3, 11), 2, 2, pal.waterDeep, 0);
  });
}

/** A dry wadi's bed (`wadi0/1`): packed sand, pebbles, and cracks where water last stood. */
function wadi(two: boolean, pal: Pal, seed: number): LitPicture {
  const rng = new Rng(seed);
  return paint(TILE, TILE, (p) => {
    p.rect(0, 0, TILE, TILE, pal.dirt, 0);
    p.speckle(rng, 0, 0, TILE, TILE, 14, pal.dirtDark);
    p.speckle(rng, 0, 0, TILE, TILE, 8, pal.stone);
    // The old art's lit pebbles: pebbles of the same stone.
    p.speckle(rng, 0, 0, TILE, TILE, 3, pal.stone);
    if (!two) return;
    p.markRect(rng.int(1, 8), rng.int(2, 6), 5, 1, pal.dirtDark);
    p.markRect(rng.int(3, 10), rng.int(9, 13), 4, 1, pal.dirtDark);
  });
}

/** Fused glass (`glass0/1`): near-black green, flecked darker and with ash. */
function glass(two: boolean, pal: Pal, seed: number): LitPicture {
  const rng = new Rng(seed);
  return paint(TILE, TILE, (p) => {
    p.rect(0, 0, TILE, TILE, PAL.glass, 0);
    p.speckle(rng, 0, 0, TILE, TILE, 12, PAL.glassDark);
    glint(rng, [0, 6], [1, 6], [4, 8]);
    if (two) void [rng.int(2, 13), rng.int(8, 13)];
    p.speckle(rng, 0, 0, TILE, TILE, 3, pal.ash);
  });
}

/** A whole frame with its rounded corners (`mask`, render/views/softEdges.ts) cut away, as the old sheet cuts them. */
const rounded = (whole: LitPicture, mask: number) => derive(whole, (x, y, c, z) => (cutCorner(mask, x, y, TILE) >= 0 ? null : [c, z]));

export const FAMILY: LitFamily = {
  id: 'ground',
  title: 'Water, ice, wadi, and glass',
  sheets(_biome, _look, pal) {
    // The old sheet's seeds, by each frame's place in its list.
    const seed = (name: TileFrame) => 1000 + TILE_FRAMES.indexOf(name) * 77;
    const tiles = new Map<string, LitPicture>();
    for (const name of ['water0', 'water1', 'shallows0', 'shallows1'] as const) tiles.set(name, ripples(name, pal, seed(name)));
    const soft = (name: TileFrame, whole: LitPicture): void => {
      tiles.set(name, whole);
      for (let mask = 1; mask < 16; mask++) tiles.set(softFrame(name, mask), rounded(whole, mask));
    };
    soft('ice0', ice(seed('ice0')));
    soft('ice1', ice(seed('ice1')));
    soft('thinIce_intact', thinIce(false, pal, seed('thinIce_intact')));
    soft('thinIce_damaged', thinIce(true, pal, seed('thinIce_damaged')));
    for (const name of ['wadi0', 'wadi1'] as const) tiles.set(name, wadi(name === 'wadi1', pal, seed(name)));
    for (const name of ['glass0', 'glass1'] as const) tiles.set(name, glass(name === 'glass1', pal, seed(name)));
    return { tiles };
  },
  pending: [],
  exempt: {},
};
