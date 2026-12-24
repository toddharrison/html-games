import { STRUCTURES, structuresOf, type StructureId } from '../../../content/structures';
import { Rng } from '../../../sim/rng';
import type { Pal } from '../../looks';
import { shadeOf } from '../../oldPictures/structureArt';
import { frameName, TILE } from '../../views/tileFrames';
import type { LitFamily } from '../family';
import { HEIGHTS } from '../heights';
import { paint, type LitPainter, type LitPicture } from '../picture';

/**
 * Houses and country buildings as lit pictures (SPEC §11.5): the low buildings of villages, towns,
 * farms, and each biome's own (house, flat, terrace, block, church, farmhouse, barn, silo, cabin,
 * quonset, radome, adobe, courtyard, domed hall, water tower), whole and damaged, in every style,
 * and the plain `building_*` tiles, under the old sheets' frame names (render/views/tileFrames.ts),
 * coloured from the look's palette, with no drop shadow and no lit or shaded slope: a roof is its
 * pitch, a wall stands to its eaves. Each keeps its own pattern (SPEC §11.5 "The rule"): tile
 * courses and a ridge capping, corrugation, a parapet's coping, a quonset's ribs, a dome's panels.
 * A building is drawn whole and cut into its tiles as the old sheets cut it.
 */

const B = HEIGHTS.building;
const F = HEIGHTS.flats;
const CH = HEIGHTS.church;
const FM = HEIGHTS.farm;
const CD = HEIGHTS.cold;
const D = HEIGHTS.dry;
const R = HEIGHTS.ruin;

/**
 * A pitched roof (as the old `pitched`): a gable, its ridge along the longer side, or a hip, sloped
 * at the ends too. Its slopes are its heights, rising from `eaves` to `top` at the ridge; its
 * courses of tiles are marked on both slopes alike, and its ridge is capped with a paler course
 * standing just proud. Where it meets a roof already there, the higher wins.
 */
function pitched(p: LitPainter, x: number, y: number, w: number, h: number, color: string, hip: boolean, eaves: number = B.eaves, top: number = B.ridge): void {
  const across = w >= h;
  const ridge = Math.floor(((across ? h : w) - 1) / 2);
  const rise = (top - eaves) / Math.max(1, ridge);
  const course = shadeOf(color, -14);
  const cap = shadeOf(color, 14);
  for (let j = 0; j < h; j++) {
    for (let i = 0; i < w; i++) {
      const dy = across ? Math.min(j, h - 1 - j) : Math.min(i, w - 1 - i);
      const dx = across ? Math.min(i, w - 1 - i) : Math.min(j, h - 1 - j);
      const z = eaves + rise * Math.min(ridge, hip ? Math.min(dx, dy) : dy);
      if (p.opaque(x + i, y + j) && p.z(x + i, y + j) > z) continue;
      const side = !(hip && dx < dy);
      const tiles = side && dy !== ridge && (across ? i : j) % 3 === 1 && (across ? j : i) % 2 === 0;
      if (side && dy === ridge) p.px(x + i, y + j, cap, z + B.cap);
      else p.px(x + i, y + j, tiles ? course : color, z);
    }
  }
}

function chimney(p: LitPainter, pal: Pal, x: number, y: number, top: number = B.chimney): void {
  p.rect(x, y, 2, 2, pal.wall, top);
  p.px(x, y, pal.hole, top - 1);
}

/** The distance from a pixel's centre to (cx, cy). */
export const away = (x: number, y: number, cx: number, cy: number) => Math.hypot(x + 0.5 - cx, y + 0.5 - cy);

/** A round roof's height: `base` at its edge, `base + rise` at its middle, as a sphere stands (a hemisphere when `rise` is its radius). */
export const sphere = (cx: number, cy: number, r: number, base: number, rise: number) => (x: number, y: number) => base + rise * Math.sqrt(Math.max(0, 1 - (away(x, y, cx, cy) / r) ** 2));

/** A flat roof behind a parapet: the roof, and its rim standing over it as a coping course. */
export function flatRoof(p: LitPainter, x: number, y: number, w: number, h: number, color: string, z: number, parapet: number = F.parapet): void {
  p.rect(x, y, w, h, color, z);
  const coping = shadeOf(color, 12);
  for (let i = 0; i < w; i++) for (const j of [0, h - 1]) p.px(x + i, y + j, coping, z + parapet);
  for (let j = 0; j < h; j++) for (const i of [0, w - 1]) p.px(x + i, y + j, coping, z + parapet);
}

/** Paving round a building: its plot, as the old `apron`. */
export function apron(p: LitPainter, rng: Rng, pal: Pal, w: number, h: number): void {
  p.rect(0, 0, w, h, pal.rubble, 0);
  p.speckle(rng, 0, 0, w, h, (w * h) / 24, pal.rubbleDark);
}

/** An air-conditioning unit, a vent, and a tank on a roof of height `roof`. */
export function ac(p: LitPainter, pal: Pal, x: number, y: number, roof: number): void {
  p.rect(x, y, 3, 2, pal.concrete, roof + F.ac);
  p.px(x + 1, y, pal.steelDark, roof + F.ac);
}
export function vent(p: LitPainter, pal: Pal, x: number, y: number, roof: number): void {
  p.rect(x, y, 2, 2, pal.steelDark, roof + F.vent);
  p.px(x, y, pal.steelMid, roof + F.vent);
}
export function tank(p: LitPainter, pal: Pal, cx: number, cy: number, r: number, roof: number): void {
  p.disc(cx, cy, r, pal.steelMid, roof + F.tank);
  p.disc(cx, cy, r / 2, pal.steelDark, roof + F.tank + 0.4);
}

/** `n` pixels in a rect from a seeded stream (as the old `speckle`), each handed to `put`. */
export function scatter(rng: Rng, x: number, y: number, w: number, h: number, n: number, put: (x: number, y: number) => void): void {
  for (let i = 0; i < n; i++) put(x + rng.int(0, w - 1), y + rng.int(0, h - 1));
}

/**
 * Blown-in roof, scorch, and debris over a damaged building's tile at (`ox`, `oy`), from the same
 * stream as the old `damageTile` (the same dice in the same order, so a hole lies where the old one
 * did): the roof fallen in to `floor`, holes through it, soot, and debris lying on what is left (or
 * on the ground beside it). It stays off the tile's edge columns and rows, so the tiles still join
 * along their cuts. The city's buildings (terrain/city.ts) are damaged by it too.
 */
export function damage(p: LitPainter, rng: Rng, pal: Pal, floor: number, ox: number, oy: number): void {
  const low = (x: number, y: number) => Math.min(p.z(x, y), floor);
  const hx = ox + rng.int(2, 9);
  const hy = oy + rng.int(2, 9);
  const [w, h] = [rng.int(3, 5), rng.int(3, 4)];
  for (let j = hy; j < hy + h; j++) for (let i = hx; i < hx + w; i++) p.px(i, j, pal.rubbleDark, p.opaque(i, j) ? low(i, j) : 0);
  for (let j = hy - 1; j < hy + 1; j++) for (let i = hx - 1; i < hx + 1; i++) p.px(i, j, pal.rubbleDark, p.z(i, j) + B.debris);
  scatter(rng, ox + 1, oy + 1, 14, 14, 10, (i, j) => {
    if (p.opaque(i, j) && p.z(i, j) > floor) p.px(i, j, pal.hole, floor);
  });
  scatter(rng, ox + 1, oy + 1, 14, 14, 8, (i, j) => (p.opaque(i, j) ? p.mark(i, j, pal.ash) : p.px(i, j, pal.ash, 0)));
  scatter(rng, ox + 1, oy + 1, 14, 14, 4, (i, j) => p.px(i, j, pal.rubble, p.z(i, j) + B.debris));
}

/** What draws one kind whole: its style, its size in pixels, the palette, its seeded stream, and whether it is snowed on (the arctic). */
export type Draw = (p: LitPainter, style: number, w: number, h: number, pal: Pal, rng: Rng, snow: boolean) => void;

export const snowOn = (p: LitPainter, rng: Rng, pal: Pal, snow: boolean, x: number, y: number, w: number, h: number, n: number) => {
  if (snow) p.speckle(rng, x, y, w, h, n, pal.snowHi);
};

/** A house (four styles) or a farmhouse (two), as the old `drawStructure` lays them out. */
function house(id: 'house' | 'farmhouse', style: number, pal: Pal, rng: Rng): (p: LitPainter) => void {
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

const DRAW: Partial<Record<StructureId, Draw>> = {
  house: (p, style, _w, _h, pal, rng, snow) => {
    house('house', style, pal, rng)(p);
    snowOn(p, rng, pal, snow, 2, 2, 11, 5, 10);
  },
  farmhouse: (p, style, _w, _h, pal, rng) => house('farmhouse', style, pal, rng)(p),

  flat: (p, style, w, h, pal, rng) => {
    apron(p, rng, pal, w, h);
    const roof = F.roof;
    flatRoof(p, 1, 1, 13, 13, style === 1 ? pal.roofA : pal.roofB, roof);
    if (style === 0) {
      ac(p, pal, 4, 4, roof);
      ac(p, pal, 8, 8, roof);
    } else if (style === 1) {
      tank(p, pal, 9, 6, 2.5, roof);
      vent(p, pal, 4, 9, roof);
    } else {
      p.rect(4, 4, 7, 2, pal.pane, roof + 0.4); // a skylight
      p.rect(4, 8, 4, 3, pal.roofB, roof + F.housing);
    }
  },

  terrace: (p, style, _w, _h, pal, rng, snow) => {
    // A row of narrow houses under one ridge, each its own shade, chimneys on the party walls.
    const color = style === 0 ? pal.roofA : pal.roofB;
    for (let k = 0; k < 4; k++) {
      const x = Math.round(1 + k * 7.5);
      pitched(p, x, 2, 8, 11, k % 2 ? color : shadeOf(color, -10), false);
      if (k > 0) chimney(p, pal, x - 1, 3);
    }
    for (let x = 2; x < 30; x += 2) p.px(x, 14, pal.trunk, B.fence); // back yards: a fence line
    snowOn(p, rng, pal, snow, 2, 2, 28, 5, 18);
  },

  block: (p, style, w, h, pal, rng, snow) => {
    apron(p, rng, pal, w, h);
    if (style === 2) {
      // A courtyard block: a U round a yard with a tree.
      const roof = F.blockRoof;
      flatRoof(p, 1, 1, 28, 9, pal.roofA, roof);
      flatRoof(p, 1, 9, 9, 20, pal.roofA, roof);
      flatRoof(p, 20, 9, 9, 20, pal.roofA, roof);
      p.rect(10, 10, 10, 18, pal.lawn, 0);
      p.disc(15, 18, 3.5, pal.canopy, sphere(15, 18, 3.5, 1.5, F.tree - 1.5));
      ac(p, pal, 4, 4, roof);
      ac(p, pal, 22, 3, roof);
      return;
    }
    const roof = F.blockRoof;
    flatRoof(p, 1, 1, 28, 28, style === 0 ? pal.roofB : pal.roofA, roof);
    p.rect(5, 5, 7, 6, pal.concrete, roof + F.housing); // stair and lift housing
    p.markRect(7, 7, 3, 2, pal.hole);
    ac(p, pal, 17, 5, roof);
    ac(p, pal, 22, 5, roof);
    ac(p, pal, 17, 9, roof);
    vent(p, pal, 7, 20, roof);
    vent(p, pal, 22, 21, roof);
    tank(p, pal, 19, 20, 3, roof);
    snowOn(p, rng, pal, snow, 3, 3, 24, 24, 40);
  },

  church: (p, _style, _w, _h, pal, rng, snow) => {
    // A nave under a steep roof, transepts, and a square tower at the front with its spire.
    pitched(p, 2, 10, 11, 21, pal.roofB, false, CH.naveEaves, CH.naveRidge);
    pitched(p, 0, 19, 16, 6, pal.roofB, false, CH.transeptEaves, CH.transeptRidge);
    p.rect(3, 1, 9, 9, pal.wall, CH.towerEaves);
    pitched(p, 4, 2, 7, 7, pal.roofB, true, CH.towerEaves, CH.spire);
    p.px(7, 5, pal.hole, CH.spire + CH.finial);
    snowOn(p, rng, pal, snow, 2, 10, 6, 20, 14);
  },

  barn: (p, style, _w, _h, pal) => {
    // A big barn: a gambrel roof (two pitches each side of the ridge) in painted sheet metal, or old timber, with a lean-to.
    const color = style === 0 ? pal.roofC : pal.plank;
    const rib = shadeOf(color, -14);
    for (let y = 2; y < 12; y++) p.rect(1, y, 29, 1, color, FM.barnProfile[Math.abs(y - 6)]!);
    p.rect(1, 6, 29, 1, shadeOf(color, 14), FM.barnProfile[0]! + B.cap); // the ridge
    for (let x = 2; x < 30; x += 3) p.markRect(x, 2, 1, 10, rib); // sheet or boards, running down the slope
    p.markRect(1, 6, 29, 1, shadeOf(color, 14));
    p.rect(4, 12, 14, 3, color, (_x, y) => FM.barnLeanTo + ((FM.leanToEdge - FM.barnLeanTo) * (y - 12)) / 2); // lean-to
    for (let x = 4; x < 18; x += 3) p.markRect(x, 12, 1, 3, rib);
  },

  silo: (p, _style, _w, _h, pal) => {
    p.disc(13.5, 13, 2.2, pal.steelDark, FM.hopper); // the auger hopper
    p.disc(7, 7, 6, pal.steelMid, sphere(7, 7, 6, FM.siloRim, FM.siloCrown - FM.siloRim));
    for (let y = 0; y < 16; y++) for (let x = 0; x < 16; x++) if (Math.abs(away(x, y, 7, 7) - 3.8) < 0.6 && p.opaque(x, y)) p.mark(x, y, shadeOf(pal.steelMid, -22)); // a roof seam
    p.disc(7, 7, 1, pal.steelDark, FM.siloCrown + 0.4); // the hatch
  },

  cabin: (p, style, _w, _h, pal) => {
    // A log cabin under a heavy snow load (the arctic's palette makes the snow).
    const roof = pal.grassLight;
    if (style === 0) {
      pitched(p, 2, 2, 12, 11, roof, false, CD.cabinEaves, CD.cabinRidge);
      p.markRect(2, 12, 12, 1, pal.trunk);
      chimney(p, pal, 10, 4, CD.cabinChimney);
    } else {
      pitched(p, 3, 3, 10, 9, roof, true, CD.cabinEaves, CD.cabinRidge);
      p.rect(4, 12, 8, 2, pal.plank, CD.cabinPorch);
      p.markRect(4, 13, 8, 1, pal.plankDark);
    }
  },

  quonset: (p, style, _w, _h, pal, rng, snow) => {
    // A half-cylinder hut, long along the field: its arch is its heights, ribs across it.
    const color = style === 0 ? pal.steelMid : pal.roofC;
    p.rect(2, 1, 11, 29, color, (x) => CD.quonset * Math.sqrt(1 - ((x + 0.5 - 7.5) / 5.5) ** 2));
    for (let y = 3; y < 30; y += 3) p.markRect(2, y, 11, 1, shadeOf(color, -18));
    p.rect(5, 29, 5, 2, pal.hole, CD.quonsetDoor);
    snowOn(p, rng, pal, snow, 3, 2, 6, 27, 30);
  },

  radome: (p, _style, w, h, pal, rng) => {
    apron(p, rng, pal, w, h);
    flatRoof(p, 2, 2, 26, 26, pal.concrete, CD.plinth, 0.6);
    p.disc(15, 15, 12, '#dfe5e8', sphere(15, 15, 12, CD.plinth, 12));
    // Geodesic panels: seams down it and a ring round it.
    for (let k = 0; k < 8; k++) {
      const a = (k / 8) * Math.PI * 2;
      for (let t = 2; t < 11.5; t += 0.7) p.mark(Math.floor(15 + Math.cos(a) * t), Math.floor(15 + Math.sin(a) * t), '#c2ccd2');
    }
    for (let y = 0; y < 32; y++) for (let x = 0; x < 32; x++) if (Math.abs(away(x, y, 15, 15) - 7) < 0.55 && away(x, y, 15, 15) < 12) p.mark(x, y, '#c2ccd2');
    p.rect(26, 4, 1, 6, pal.steelMid, CD.mast);
    p.rect(25, 4, 3, 1, pal.steelMid, CD.mast);
  },

  adobe: (p, style, _w, _h, pal) => {
    // Flat earth roofs behind thick parapets, flush with the lane.
    flatRoof(p, 1, 1, 14, 13, pal.roofA, D.roof, D.parapet);
    const earth = shadeOf(pal.roofA, -12);
    if (style === 0) p.rect(3, 9, 5, 3, earth, D.roof + D.stair); // stair well
    else if (style === 1) {
      p.rect(3, 4, 3, 3, pal.plank, D.roof + 0.2); // a mat
      p.disc(10, 5, 2, earth, sphere(10, 5, 2, D.roof + 0.4, D.jar)); // a water jar
    } else {
      p.rect(1, 1, 8, 7, shadeOf(pal.roofA, 10), D.roof + D.room); // a room on the roof
      p.markRect(4, 4, 2, 2, pal.hole);
    }
  },

  courtyard: (p, style, _w, _h, pal) => {
    flatRoof(p, 1, 1, 28, 28, pal.roofA, D.courtRoof, D.parapet);
    const earth = shadeOf(pal.roofA, -12);
    // The court: open to the sky, tiled, its walls a coping course round it, with a well or a palm.
    p.rect(9, 9, 12, 12, earth, D.courtRoof + D.parapet);
    p.rect(10, 10, 10, 10, pal.rubble, 0);
    for (let k = 10; k < 20; k += 3) p.markRect(k, 10, 1, 10, pal.rubbleDark);
    if (style === 0) {
      p.disc(15, 15, 2.5, pal.wall, D.curb);
      p.disc(15, 15, 1.2, pal.waterDeep, 0);
    } else {
      for (let k = 0; k < 7; k++) {
        const a = (k / 7) * Math.PI * 2 + 0.3;
        for (let t = 1; t < 6; t += 0.7) {
          const [x, y] = [Math.round(15 + Math.cos(a) * t), Math.round(15 + Math.sin(a) * t)];
          const z = D.palm * (1 - 0.5 * (t / 6) ** 1.5);
          if (p.z(x, y) < z) p.px(x, y, t < 3 ? pal.canopyLight : pal.canopy, z);
        }
      }
      p.disc(15, 15, 1.3, pal.trunk, D.palm);
    }
    p.rect(23, 4, 3, 3, earth, D.courtRoof + D.stair);
  },

  domed: (p, _style, w, h, pal, rng) => {
    // A domed hall: a square block with corner turrets round a big dome.
    apron(p, rng, pal, w, h);
    flatRoof(p, 2, 2, 26, 26, pal.roofB, D.hallRoof);
    for (const [x, y] of [[2, 2], [23, 2], [2, 23], [23, 23]] as const) p.rect(x, y, 5, 5, pal.roofA, D.turret);
    p.disc(15, 15, 9, pal.marble, sphere(15, 15, 9, D.hallRoof, 9));
    for (let k = 0; k < 8; k++) {
      const a = (k / 8) * Math.PI * 2;
      for (let t = 3.2; t < 8.5; t += 0.7) p.mark(Math.floor(15 + Math.cos(a) * t), Math.floor(15 + Math.sin(a) * t), pal.marbleDark);
    }
    p.disc(15, 15, 1.6, pal.dome, D.hallRoof + 9.8); // the lantern
  },

  waterTower: (p, _style, _w, _h, pal) => {
    // A tank on legs: the tank has open air under it, and the legs stand at its corners.
    p.disc(7.5, 7.5, 5.5, pal.steelMid, sphere(7.5, 7.5, 5.5, D.tankRim, D.tankCrown - D.tankRim));
    for (let y = 0; y < 16; y++) for (let x = 0; x < 16; x++) if (Math.abs(away(x, y, 7.5, 7.5) - 3.6) < 0.55 && p.opaque(x, y)) p.mark(x, y, shadeOf(pal.steelMid, -22));
    p.disc(7.5, 7.5, 1.6, pal.steelDark, D.tankCrown + 0.4); // the hatch
    p.hollow(D.tankUnder);
    for (const [x, y] of [[3, 3], [12, 3], [3, 12], [12, 12]] as const) if (!p.opaque(x, y)) p.px(x, y, pal.steelDark, D.tankUnder);
  },
};

/** One tile (at `x`, `y`) cut from a whole picture; open air under a pixel is never taller than the pixel allows. */
export function cut(src: LitPicture, x0: number, y0: number): LitPicture {
  const rgba = new Uint8ClampedArray(TILE * TILE * 4);
  const height = new Float32Array(TILE * TILE);
  const under = src.under && new Float32Array(TILE * TILE);
  for (let y = 0; y < TILE; y++) {
    for (let x = 0; x < TILE; x++) {
      const i = (y0 + y) * src.w + x0 + x;
      const o = y * TILE + x;
      rgba.set(src.rgba.subarray(i * 4, i * 4 + 4), o * 4);
      height[o] = src.height[i]!;
      if (under) under[o] = Math.max(0, Math.min(src.under![i]!, height[o]! - 1));
    }
  }
  return { w: TILE, h: TILE, rgba, height, ...(under ? { under } : {}) };
}

/** The plain `building_*` tiles: a roof or rubble on pavement, as the old `roof` and `rubble`. */
function plain(name: string, pal: Pal, rng: Rng): LitPicture {
  return paint(TILE, TILE, (p) => {
    if (name === 'building_destroyed') {
      p.rect(0, 0, TILE, TILE, pal.dirtDark, 0);
      p.speckle(rng, 0, 0, TILE, TILE, 10, pal.dirt);
      for (let i = 0; i < 14; i++) {
        const s = rng.int(1, 2);
        p.rect(rng.int(1, 13), rng.int(1, 13), s, s, rng.pick([pal.rubble, pal.rubbleDark, pal.roofADark, pal.wall]), s === 1 ? R.block : R.bigBlock);
      }
      p.rect(1, 1, 6, 1, pal.wall, R.stub); // a broken wall stub
      p.rect(1, 1, 1, 5, pal.wall, R.stub);
      return;
    }
    if (name === 'building_flattened') {
      p.rect(0, 0, TILE, TILE, pal.dirt, 0);
      p.speckle(rng, 0, 0, TILE, TILE, 16, pal.rubbleDark);
      scatter(rng, 0, 0, TILE, TILE, 8, (x, y) => p.px(x, y, pal.rubble, R.heap));
      p.speckle(rng, 0, 0, TILE, TILE, 8, pal.dirtDark);
      return;
    }
    const kind = name.endsWith('0') ? 0 : 1;
    p.rect(0, 0, TILE, TILE, pal.pavement, 0);
    if (kind === 0) {
      pitched(p, 2, 2, 11, 11, pal.roofA, false);
      chimney(p, pal, rng.int(3, 9), 3);
    } else {
      flatRoof(p, 2, 2, 11, 11, pal.roofB, F.roof);
      p.rect(rng.int(3, 8), rng.int(3, 4), 3, 2, pal.concrete, F.roof + F.ac);
      p.markRect(rng.int(4, 9), rng.int(9, 10), 2, 2, pal.hole);
    }
    if (name.startsWith('building_damaged')) {
      // A blown-out corner and shell holes, the roof fallen in to the floor.
      const low = (x: number, y: number) => Math.min(p.z(x, y), B.floor);
      p.rect(9, 1, 6, 5, pal.rubbleDark, low);
      scatter(rng, 9, 1, 6, 5, 6, (x, y) => p.px(x, y, pal.rubble, p.z(x, y) + B.debris));
      p.rect(4, 9, 3, 2, pal.hole, low);
      p.px(5, 8, pal.hole, low(5, 8));
      scatter(rng, 2, 2, 11, 11, 8, (x, y) => {
        if (p.z(x, y) > B.floor) p.px(x, y, pal.hole, B.floor);
      });
    }
  });
}

const PLAIN = ['building_intact0', 'building_intact1', 'building_damaged0', 'building_damaged1', 'building_destroyed', 'building_flattened'];

export const FAMILY: LitFamily = {
  id: 'buildings',
  title: 'Houses and country buildings',
  sheets(biome, _look, pal) {
    const tiles = new Map<string, LitPicture>();
    // Seeded as the old sheet seeds each structure, so chimneys and damage fall where they did.
    const order = structuresOf(biome);
    for (const id of order) {
      const draw = DRAW[id];
      if (!draw) continue;
      const def = STRUCTURES[id];
      const [w, h] = [def.rows * TILE, def.cols * TILE];
      for (let style = 0; style < def.styles; style++) {
        const seed = 7000 + order.indexOf(id) * 131 + style * 17;
        for (const d of [false, true]) {
          const whole = paint(w, h, (p) => {
            draw(p, style, w, h, pal, new Rng(seed), biome === 'arctic');
            if (!d) return;
            const rng = new Rng(seed + 1);
            for (let ty = 0; ty < h; ty += TILE) for (let tx = 0; tx < w; tx += TILE) damage(p, rng, pal, B.floor, tx, ty);
          });
          // Screen x is the row, y counts down from the front (as the old sheet cuts it).
          for (let dc = 0; dc < def.cols; dc++) for (let dr = 0; dr < def.rows; dr++) tiles.set(frameName.structure(id, style, dc, dr, d), cut(whole, dr * TILE, (def.cols - 1 - dc) * TILE));
        }
      }
    }
    PLAIN.forEach((name, i) => tiles.set(name, plain(name, pal, new Rng(8000 + i * 13))));
    return { tiles };
  },
  pending: [],
  exempt: {},
};
