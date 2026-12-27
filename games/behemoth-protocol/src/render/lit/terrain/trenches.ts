import { Rng } from '../../../sim/rng';
import type { Pal } from '../../looks';
import { PAL } from '../../palette';
import { frameName, TILE, TRENCH_VARIANTS, trenchPart, type TrenchPart } from '../../views/tileFrames';
import type { LitFamily } from '../family';
import { HEIGHTS } from '../heights';
import { paint, type LitPicture } from '../picture';

/**
 * Trenches as lit pictures (SPEC §4.5 "Trenches", §11.5), in every biome and look: every piece of
 * the run (by the trench tiles beside it) in each of its variants. Each is the old picture
 * (render/oldPictures/tileArt.ts `trench`) at its seed, its rolls taken in the old order so every
 * pixel lies where the old one's does, with the painted light taken out: the ditch's far wall and
 * the bank's outer slope are the spoil's own colour, and a sandbag has no shaded half. The shapes are
 * heights. **A trench is a ditch by its bank**, as a crater is a bowl by its rim: a picture cannot go
 * below the ground it lies on, so the floor lies at the ground's own level, the bank of spoil on the
 * side the hull comes from stands over it, and the light shades the wall between.
 */

const K = HEIGHTS.trench;

/** One piece (`frameName.trench`), from the same shape as the old picture (`trenchPart`). */
function trench(links: number, v: number, rng: Rng, pal: Pal): LitPicture {
  const colour: Record<TrenchPart, (roll: number) => string> = {
    floor: (r) => (r < 0.3 ? pal.hole : pal.dirtDark),
    shade: (r) => (r < 0.25 ? pal.rubble : pal.dirt),
    face: (r) => (r < 0.2 ? pal.rubble : pal.dirt),
    crest: (r) => (r < 0.15 ? pal.rubble : pal.dirt),
    slope: (r) => (r < 0.2 ? pal.rubble : pal.dirt),
    lip: (r) => (r < 0.25 ? pal.rubble : pal.dirt),
    fleck: () => pal.dirt,
    board: () => PAL.plank,
    gap: () => PAL.plankDark,
    bag: () => PAL.sand,
    seam: () => PAL.sandDark,
  };
  return paint(TILE, TILE, (p) => {
    for (let y = 0; y < TILE; y++) {
      for (let x = 0; x < TILE; x++) {
        const [roll, dust] = [rng.next(), rng.next()];
        const at = trenchPart(links, v, x, y, roll);
        if (!at) continue;
        const spoil = at.part === 'crest' || at.part === 'slope' || at.part === 'lip';
        const z = at.part === 'board' ? K.boards : at.part === 'gap' ? 0 : at.part === 'bag' || at.part === 'seam' ? K.bags : at.up * (at.bank ? K.crest : K.parados);
        p.px(x, y, spoil && dust < 0.15 ? pal.grassLight : colour[at.part](roll), z);
      }
    }
  });
}

export const FAMILY: LitFamily = {
  id: 'trenches',
  title: 'Trenches',
  sheets(_biome, _look, pal) {
    const tiles = new Map<string, LitPicture>();
    // The old sheet's seeds (render/oldPictures/tileArt.ts `tilePieces`).
    for (let links = 0; links < 16; links++) for (let v = 0; v < TRENCH_VARIANTS; v++) tiles.set(frameName.trench(links, v), trench(links, v, new Rng(7700 + links * 7 + v), pal));
    return { tiles };
  },
  pending: [],
  exempt: {},
};
