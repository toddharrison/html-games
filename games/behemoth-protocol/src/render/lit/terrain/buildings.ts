import { STRUCTURES, structuresOf } from '../../../content/structures';
import { Rng } from '../../../sim/rng';
import type { Pal } from '../../looks';
import { shadeOf } from '../../structureArt';
import { frameName, TILE } from '../../tileFrames';
import type { LitFamily } from '../family';
import { HEIGHTS } from '../heights';
import { paint, type LitPainter, type LitPicture } from '../picture';

/**
 * Houses and country buildings as lit pictures (SPEC §11.5): the house and the farmhouse, whole and
 * damaged, on temperate ground in each of its looks, under the old sheets' frame names
 * (render/tileFrames.ts), coloured from the look's palette, with no drop shadow and no lit or
 * shaded slope: a roof is its pitch. It keeps its own pattern (SPEC §11.5 "The rule"): tile courses
 * on both slopes alike, and a ridge capping.
 */

const B = HEIGHTS.building;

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

export const FAMILY: LitFamily = {
  id: 'buildings',
  title: 'Houses and country buildings',
  sheets(biome, _look, pal) {
    if (biome !== 'temperate') return {};
    const tiles = new Map<string, LitPicture>();
    // Seeded as the old sheet seeds each structure, so chimneys and damage fall where they did.
    const order = structuresOf(biome);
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
    return { tiles };
  },
  pending: [
    'tiles#building_*',
    ...['house', 'flat', 'terrace', 'block', 'church', 'farmhouse', 'barn', 'silo', 'cabin', 'quonset', 'radome', 'adobe', 'courtyard', 'domed', 'waterTower'].map((id) => `tiles#s.${id}.*`),
  ],
  exempt: {},
};
