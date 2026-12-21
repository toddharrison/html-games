import { Rng } from '../../../sim/rng';
import { LOOKS, lookPalette, type Pal } from '../../looks';
import { shadeOf } from '../../structureArt';
import { CLUMP, TILE } from '../../tileFrames';
import type { LitFamily } from '../family';
import { HEIGHTS } from '../heights';
import { paint, type LitPicture } from '../picture';

/**
 * Rock as lit pictures (SPEC §11.5): boulders and their rubble, on temperate ground in each of its
 * looks, under the old sheets' frame names (render/tileFrames.ts), coloured from the look's palette,
 * with no drop shadow, lit rim, or shaded slope: a rock is stones cut from flat faces. Its faces
 * keep their own tones, the same whichever way the light comes, with a dark seam along a ridge
 * here and there (SPEC §11.5 "The rule": a surface keeps its own pattern).
 */

/**
 * A sheet no old picture stands behind: every stone picture an outcrop is laid from (`ROCKS`),
 * frames `0`, `1`, …, in the temperate spring's colours. The old sheet has two rock frames, and two
 * pictures over many tiles show as a repeat; the light pilot gives each rock tile one of these by
 * where it stands (render/light/pilot.ts).
 */
export const LIT_ROCKS = 'lit_rocks';

const R = HEIGHTS.rock;
const C = CLUMP / 2;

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

export const FAMILY: LitFamily = {
  id: 'rock',
  title: 'Rock',
  pictures() {
    const pal = lookPalette('temperate', LOOKS.temperate.find((l) => l.id === 'spring')!);
    return [[LIT_ROCKS, ROCKS.map((rock) => boulder(pal, rock))]];
  },
  sheets(biome, _look, pal) {
    if (biome !== 'temperate') return {};
    return {
      tiles: new Map([['rock_rubble', rubble(pal, 1700)]]),
      // The old sheet's two frames are the first two stones.
      clumps: new Map([
        ['boulder0', boulder(pal, ROCKS[0]!)],
        ['boulder1', boulder(pal, ROCKS[1]!)],
      ]),
    };
  },
  pending: ['clumps#boulder*', 'tiles#rock_base', 'tiles#rock_rubble'],
  exempt: {},
};
