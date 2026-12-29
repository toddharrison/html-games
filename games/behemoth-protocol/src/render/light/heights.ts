import { stackHeight } from '@html-games/light/webgl';

/**
 * The battlefield's picture of heights (SPEC §11.5), for the light: a game pixel a pixel, each holding
 * how high what stands there is, from 0 (the lowest the ground goes) to `LIGHT.top`, to a 256th of
 * a level (a level is a 255th of the top). Every standing thing's height picture is placed into it
 * where, and turned as, its colours are drawn.
 *
 * **A thing stands on what is under it.** The painted ground has heights of its own; a road, a
 * bridge's deck, or anything else a unit can be on lies on that and is ground too; and everything
 * else, still or moving, stands its own height over the ground where it is, the taller on top where
 * two things share a pixel. A thing with open air under it (the laser tower's head on its mast, a
 * deck over water) says how high its underside is, and the pixel keeps that and the top of what
 * stands beneath, so light passes between.
 *
 * **What never moves is worked once** (`Still`): the ground, what lies on it, and what the terrain
 * stands on it are kept between frames over a window of the world, and only what changed, or came
 * into the window, is worked again. A frame starts from a copy of that and places what moves.
 *
 * No Phaser and no canvas here, so all of it is tested in Node.
 */

/** A level in the field's own units: heights are held in 256ths of a level. */
export const LEVEL = 256;
/** The top, in those units: nothing stands taller. */
export const FULL = 255 * LEVEL;

/**
 * The picture of heights, row by row: a `Uint32Array` lying over an `ImageData`'s bytes, as the light
 * package reads its finer heights: the top of what stands there in the red (low) byte with its finer
 * part (256ths of a level) in the alpha (high) byte, the underside of that thing in the green, and
 * the top of what stands under it in the blue.
 */
export interface HeightField {
  w: number;
  h: number;
  data: Uint32Array;
}

/**
 * A picture's heights in 256ths of a level: 0 where nothing stands. `unders`: its undersides, where
 * it has open air beneath it. `mark`: two pictures of one size with the same mark have the same
 * heights (so a frame flipped for movement alone is known to change nothing).
 */
export interface HeightPicture {
  w: number;
  h: number;
  levels: Uint16Array;
  unders?: Uint16Array;
  mark?: number;
}

/** A transform, as Phaser's matrix holds one: x' = a·x + c·y + e, y' = b·x + d·y + f. */
export type Affine = readonly [a: number, b: number, c: number, d: number, e: number, f: number];

/** Heights in game pixels as 256ths of a level of `top`: whatever stands at all is at least 1, so it is never taken for nothing, and nothing is over the top. */
export function levelsOf(height: ArrayLike<number>, top: number): Uint16Array {
  const out = new Uint16Array(height.length);
  for (let i = 0; i < out.length; i++) {
    const h = height[i]!;
    if (h > 0) out[i] = Math.min(FULL, Math.max(1, Math.round((h / top) * FULL)));
  }
  return out;
}

/** A mark for a picture's heights (`HeightPicture.mark`): the same for the same heights. */
export function markOf(levels: Uint16Array, unders?: Uint16Array): number {
  let h = 0x811c9dc5;
  for (const list of [levels, unders]) {
    h = Math.imul(h ^ (list ? list.length : -1), 0x01000193);
    if (list) for (let i = 0; i < list.length; i++) h = Math.imul(h ^ list[i]!, 0x01000193);
  }
  return h >>> 0;
}

/** `parent` with a child's place in it applied: moved to (x, y), turned, and scaled (a negative scale mirrors it). */
export function within(parent: Affine, x: number, y: number, rotation: number, scaleX: number, scaleY: number): Affine {
  const cos = Math.cos(rotation);
  const sin = Math.sin(rotation);
  const [a, b, c, d, e, f] = parent;
  const [la, lb, lc, ld] = [cos * scaleX, sin * scaleX, -sin * scaleY, cos * scaleY];
  return [a * la + c * lb, b * la + d * lb, a * lc + c * ld, b * lc + d * ld, a * x + c * y + e, b * x + d * y + f];
}

/**
 * The ground under a field, for what is placed to stand on: a window of levels (256ths, row by row,
 * `w` × `h`) with the field's corner at (`x`, `y`) of it. `floor`, over the same window: the ground's
 * own columns as a field holds them, so that a thing standing on a deck keeps the open air under the
 * deck. `decks`: one a `BLOCK` square of the window (`w / BLOCK` a row), set where a bridge's deck lies
 * (`StillKind` 'deck'), for `deckUnder`. `decked`, over the same window: the level a thing on a
 * bridge's deck stands on in place of `level` (`Placing.deck`), which is `level` but that a deck's
 * plates are carried on level past its side edges, where `level` falls toward the floor beside it.
 */
export interface Footing {
  w: number;
  h: number;
  x: number;
  y: number;
  level: Uint16Array;
  floor?: Uint32Array;
  decks?: Uint8Array;
  decked?: Uint16Array;
  /**
   * Over the same window: where an overpass's deck stands (`StillKind` 'over'), its top and its
   * underside as a field holds them, else 0; left out where there is none in the window. What is
   * placed with `Placing.overpass` reads it.
   */
  over?: Uint32Array;
}

/** How a picture is placed (`place`). */
export interface Placing {
  /** What it stands on: its heights are over the ground's level at each pixel. Left out, over 0. */
  on?: Footing;
  /** It rides this much higher (lower, if under 0) than its picture says, in 256ths of a level: every height of it and every underside. */
  ride?: number;
  /**
   * It is an overlay lying on the part it belongs to (a wear sheet on its plate, whose dents are lower
   * than the plate): its height is the one kept, unless what is there stands more than this (256ths
   * of a level) over it (something else, taller, drawn there first).
   */
  sink?: number;
  /**
   * It is on a bridge's deck (`deckUnder`): it stands on the deck's level (`Footing.decked`) in place
   * of the ground's, so over the floor beside the deck too it is at the height of the deck's plates.
   * And nothing of the deck shades it: `top` is the tallest of the decks round it, and `fall` how
   * much lower than a part of a deck a pixel may stand for each pixel it is from that part and still
   * be clear of its shadow by the lowest sun (256ths of a level a pixel); a pixel that would stand
   * lower (a hull's rim beside a girder's beam) is raised to that.
   */
  deck?: { top: number; fall: number };
  /**
   * How it is drawn against an overpass's deck (`Footing.over`), where one stands: drawn under it (a
   * unit going under), it stands in the deck's open air, its top held under the deck's underside, so
   * nothing of it comes up through the deck; drawn over it (the hull, the trailer), it covers the
   * deck where it has a pixel, standing on its ground, so it is never beneath the deck nor merged
   * with it. Elsewhere, as ever.
   */
  overpass?: 'under' | 'over';
  /** Only the field's pixels from (x0, y0) up to, not including, (x1, y1). */
  clip?: readonly [x0: number, y0: number, x1: number, y1: number];
  /**
   * It covers what is there: where it has a pixel, the field's pixel is its alone (its top, and its
   * underside over nothing), whatever stood there before and however tall. What is placed after it
   * stacks on it as ever.
   */
  cover?: boolean;
  /**
   * It is tiled (a tile sprite): `m` places an area `w` × `h`, and each pixel of the area shows the
   * picture's pixel at `at` of it (the area's pixels to the picture's, as the tile sprite's
   * position, scale, and turn put it), wrapped round the picture's edges, so the picture repeats
   * across the area and moves as the tiling does.
   */
  tile?: { w: number; h: number; at: Affine };
  /**
   * It is drawn under another picture (a barrel under its turret): where that one (`m`: its pixels to
   * the field's) has a pixel, this one is not seen and stands nothing; past it, as ever.
   */
  behind?: { pic: HeightPicture; m: Affine };
}

/** A pixel's top, in 256ths of a level. */
const topOf = (v: number): number => ((v & 0xff) << 8) | (v >>> 24);

/**
 * Places a picture's heights in the field. `m` takes the picture's pixels (its corner at 0, 0) to the
 * field's; each pixel of the field whose middle falls in the picture takes the picture's pixel
 * there, as the colours are drawn (nearest, no blending), standing on the ground there (`how.on`).
 * The taller is on top, whichever is placed first, and where the picture has nothing the field is
 * left as it was. Gives back how many pixels it looked at (what the work is counted by).
 */
export function place(field: HeightField, pic: HeightPicture, m: Affine, how: Placing = {}): number {
  const [a, b, c, d, e, f] = m;
  const det = a * d - b * c;
  if (det === 0) return 0;
  const { on, sink, clip, cover, tile, behind, overpass, deck } = how;
  const overs = overpass && on?.over;
  // What it stands on: the ground's level, or on a deck the deck's.
  const stood = on && ((deck && on.decked) || on.level);
  const ride = how.ride ?? 0;
  // The area it covers: the picture, or the tiled area.
  const w = tile ? tile.w : pic.w;
  const h = tile ? tile.h : pic.h;
  const xs = [e, a * w + e, c * h + e, a * w + c * h + e];
  const ys = [f, b * w + f, d * h + f, b * w + d * h + f];
  const x0 = Math.max(clip ? clip[0] : 0, Math.floor(Math.min(...xs)));
  const x1 = Math.min((clip ? clip[2] : field.w) - 1, Math.ceil(Math.max(...xs)));
  const y0 = Math.max(clip ? clip[1] : 0, Math.floor(Math.min(...ys)));
  const y1 = Math.min((clip ? clip[3] : field.h) - 1, Math.ceil(Math.max(...ys)));
  if (x1 < x0 || y1 < y0) return 0;
  // The field's pixel back to the picture's: one step along a row of the field moves (ua, va) in the picture.
  const [ua, va, uc, vc] = [d / det, -b / det, -c / det, a / det];
  const hides = behind && inverse(behind.m);
  const { data } = field;
  for (let y = y0; y <= y1; y++) {
    const py = y + 0.5 - f;
    let u = ua * (x0 + 0.5 - e) + uc * py;
    let v = va * (x0 + 0.5 - e) + vc * py;
    let at = y * field.w + x0;
    const gy = on ? y + on.y : 0;
    for (let x = x0; x <= x1; x++, u += ua, v += va, at++) {
      if (u < 0 || v < 0 || u >= w || v >= h) continue;
      const i = tile ? tiled(pic, tile.at, u, v) : Math.floor(v) * pic.w + Math.floor(u);
      const level = pic.levels[i]!;
      if (level === 0) continue;
      if (hides && covered(behind.pic, hides, x + 0.5, y + 0.5)) continue;
      let top = level + ride;
      let under = pic.unders ? pic.unders[i]! : 0;
      if (under > 0) under = Math.max(1, under + ride);
      let ground = -1;
      if (on) {
        const gx = x + on.x;
        if (gx >= 0 && gy >= 0 && gx < on.w && gy < on.h) {
          ground = gy * on.w + gx;
          const g = stood![ground]!;
          top += g;
          if (under > 0) under += g;
          if (deck && top < deck.top) top = clear(on, gx, gy, top, deck);
        }
      }
      // Against an overpass's deck: under it, held in its open air; over it, covering it.
      const deckHere = overs && ground >= 0 ? overs[ground]! : 0;
      if (deckHere && overpass === 'under') {
        const air = (deckHere >>> 8) & 0xff;
        if (air > 0) top = Math.min(top, (air << 8) - 1);
      }
      top = top < 1 ? 1 : top > FULL ? FULL : top;
      // An underside is a whole level, and never over its own top.
      const u8 = under > 0 ? Math.min((under + LEVEL / 2) >> 8, top >> 8) : 0;
      // Over the deck, it covers the deck's own pixel; where another part of it is already there, it stacks on that as ever.
      if (cover || (deckHere && overpass === 'over' && topOf(data[at]!) === topOf(deckHere))) {
        // As `stackHeight` stands it on nothing: its top, its underside, and nothing beneath.
        data[at] = (((top & 0xff) << 24) | (u8 << 8) | (top >> 8)) >>> 0;
        continue;
      }
      const there = data[at]!;
      if (sink !== undefined) {
        // An overlay lies on something solid: its top replaces that thing's, and nothing else of the pixel.
        if (topOf(there) <= top + sink) data[at] = ((there & 0x00ffff00) | (top >> 8) | ((top & 0xff) << 24)) >>> 0;
        continue;
      }
      if (u8 === 0 && on?.floor && ground >= 0) {
        // Standing on a deck: the open air there is under the ground it stands on, and stays.
        const air = (there >>> 8) & 0xff;
        if (air > ((there >>> 16) & 0xff) && air << 8 <= topOf(on.floor[ground]!)) {
          if (top > topOf(there)) data[at] = ((there & 0x00ffff00) | (top >> 8) | ((top & 0xff) << 24)) >>> 0;
          continue;
        }
      }
      data[at] = stackHeight(there, top >> 8, u8, top & 0xff);
    }
  }
  return (x1 - x0 + 1) * (y1 - y0 + 1);
}

/** A pixel this near a part of a deck, in pixels, stands no lower than that part: the light reads between pixels, a pixel and a half either way. */
const BESIDE = 1.5;

/**
 * How high a pixel of a thing on a deck stands (`Placing.deck`), at (gx, gy) of the window where it
 * would stand `top`: `top`, or as much higher as keeps it clear of the shadow of every part of a
 * deck near it (what lies in a block where a deck lies: its plates, a beam, a kerb, a handrail and
 * its posts), each part letting it stand `fall` lower a pixel it is away.
 */
function clear(on: Footing, gx: number, gy: number, top: number, deck: { top: number; fall: number }): number {
  const { decks, floor } = on;
  if (!decks || !floor) return top;
  const r = Math.ceil((deck.top - top) / deck.fall + BESIDE);
  const bw = on.w / BLOCK;
  for (let y = Math.max(0, gy - r); y <= Math.min(on.h - 1, gy + r); y++) {
    const row = Math.floor(y / BLOCK) * bw;
    for (let x = Math.max(0, gx - r); x <= Math.min(on.w - 1, gx + r); x++) {
      if (!decks[row + Math.floor(x / BLOCK)]) continue;
      const part = topOf(floor[y * on.w + x]!);
      if (part > top) top = Math.max(top, Math.round(part - deck.fall * Math.max(0, Math.hypot(x - gx, y - gy) - BESIDE)));
    }
  }
  return top;
}

const grounds = new WeakMap<object, number>();

/**
 * A view says that `o` meets the ground only within `half` pixels either side of its middle, across
 * the screen (a hull, whose ground box, sim/behemoth.ts `groundFootprint`, is narrower than its
 * picture): only a pixel of it there puts it on a bridge's deck (`deckUnder`), so a hull the sim has
 * beside a deck, on the water, a dry bed, or a cutting's floor, stands there, whatever of its picture
 * reaches over the deck. Once, when it is made. (Kept here, not on the pilot: the hull views say it,
 * and every stand-in pilot a test builds them with would have to learn it.)
 */
export function meetsGround(o: object, half: number): void {
  grounds.set(o, half);
}

/** How far either side of its middle `o` meets the ground (`meetsGround`), if it said. */
export function meetsGroundOf(o: object): number | undefined {
  return grounds.get(o);
}

/**
 * Whether a picture placed by `m` on `on` (as `place` places it, with no tiling) is on a bridge's
 * deck, and if so the top of the tallest of the decks round it, in 256ths of a level (a girder's
 * beam, a light bridge's handrail; out to a block past it), for `Placing.deck`; else 0. It is on a
 * deck where any pixel of it is over one (a pixel with open air under it in a block where a deck
 * lies, `Footing.decks`), or within half a block of a deck's end along its road, on the road or on
 * the deck: there the deck's level and the ground's are still one (`Still`), so nothing of it moves
 * as it comes on or goes off. A deck's road runs up the screen, as every bridge's in the game does.
 * `band`: the field's columns (x, across the screen) the thing meets the ground within (`meetsGround`),
 * if it said: only a pixel of it there counts, so beside a deck, its ground on none, it is on none.
 */
export function deckUnder(pic: HeightPicture, m: Affine, on: Footing, band?: readonly [number, number]): number {
  const { decks, floor } = on;
  if (!decks || !floor) return 0;
  const [a, b, c, d, e, f] = m;
  const det = a * d - b * c;
  if (det === 0) return 0;
  const xs = [e, a * pic.w + e, c * pic.h + e, a * pic.w + c * pic.h + e];
  const ys = [f, b * pic.w + f, d * pic.h + f, b * pic.w + d * pic.h + f];
  // In the window's pixels, kept inside it.
  const x0 = Math.max(0, Math.floor(Math.min(...xs)) + on.x);
  const x1 = Math.min(on.w - 1, Math.ceil(Math.max(...xs)) + on.x);
  const y0 = Math.max(0, Math.floor(Math.min(...ys)) + on.y);
  const y1 = Math.min(on.h - 1, Math.ceil(Math.max(...ys)) + on.y);
  if (x1 < x0 || y1 < y0) return 0;
  const bw = on.w / BLOCK;
  const air = (v: number): boolean => ((v >>> 8) & 0xff) > ((v >>> 16) & 0xff);
  const [bx0, bx1, by0, by1] = [Math.floor(x0 / BLOCK), Math.floor(x1 / BLOCK), Math.floor(y0 / BLOCK), Math.floor(y1 / BLOCK)];
  const bh = on.h / BLOCK;
  let near = false;
  for (let by = Math.max(0, by0 - 1); by <= Math.min(bh - 1, by1 + 1) && !near; by++) for (let bx = bx0; bx <= bx1; bx++) if (decks[by * bw + bx]) near = true;
  if (!near) return 0;
  // Is any pixel of it over a deck, or within half a block of a deck's end along its road?
  const [ua, va, uc, vc] = [d / det, -b / det, -c / det, a / det];
  let over = false;
  for (let y = y0; y <= y1 && !over; y++) {
    const py = y - on.y + 0.5 - f;
    const by = Math.floor(y / BLOCK);
    // The block up or down the road from this row's, whichever is nearer.
    const next = y - by * BLOCK < BLOCK / 2 ? by - 1 : by + 1;
    for (let x = x0; x <= x1; x++) {
      if (band && (x - on.x + 0.5 < band[0] || x - on.x + 0.5 > band[1])) continue;
      const bx = Math.floor(x / BLOCK);
      const deck = decks[by * bw + bx]!;
      const end = next >= 0 && next < bh && decks[next * bw + bx] !== deck;
      if (!end && !(deck && air(floor[y * on.w + x]!))) continue;
      const px = x - on.x + 0.5 - e;
      const u = ua * px + uc * py;
      const v = va * px + vc * py;
      if (u >= 0 && v >= 0 && u < pic.w && v < pic.h && pic.levels[Math.floor(v) * pic.w + Math.floor(u)]! > 0) {
        over = true;
        break;
      }
    }
  }
  if (!over) return 0;
  // The tallest of the decks round it.
  let top = 0;
  for (let by = Math.max(0, by0 - 1); by <= Math.min(bh - 1, by1 + 1); by++) {
    for (let bx = Math.max(0, bx0 - 1); bx <= Math.min(bw - 1, bx1 + 1); bx++) {
      if (!decks[by * bw + bx]) continue;
      for (let y = by * BLOCK; y < (by + 1) * BLOCK; y++) {
        for (let k = y * on.w + bx * BLOCK; k < y * on.w + (bx + 1) * BLOCK; k++) if (air(floor[k]!)) top = Math.max(top, topOf(floor[k]!));
      }
    }
  }
  return top;
}

/** The transform that takes a field's point back to a picture's pixels (`m` turned round); null if `m` flattens it. */
function inverse(m: Affine): Affine | null {
  const [a, b, c, d, e, f] = m;
  const det = a * d - b * c;
  return det === 0 ? null : [d / det, -b / det, -c / det, a / det, (c * f - d * e) / det, (b * e - a * f) / det];
}

/** Whether a picture placed by the inverse of `back` has a pixel at the field's point (x, y). */
function covered(pic: HeightPicture, back: Affine, x: number, y: number): boolean {
  const u = back[0] * x + back[2] * y + back[4];
  const v = back[1] * x + back[3] * y + back[5];
  return u >= 0 && v >= 0 && u < pic.w && v < pic.h && pic.levels[Math.floor(v) * pic.w + Math.floor(u)]! > 0;
}

/** The picture's pixel a tiled area's point (u, v) shows: `at` of it, wrapped round the picture's edges. */
function tiled(pic: HeightPicture, at: Affine, u: number, v: number): number {
  const x = Math.floor(at[0] * u + at[2] * v + at[4]) % pic.w;
  const y = Math.floor(at[1] * u + at[3] * v + at[5]) % pic.h;
  return (y < 0 ? y + pic.h : y) * pic.w + (x < 0 ? x + pic.w : x);
}

/**
 * What kind of thing never moves: the painted `ground`; a `floor` lying on it, which things stand on;
 * a bridge's `deck`, a floor that a thing partly on it stands on at its plates' height, over what is beside it too (`deckUnder`); a thing
 * `standing` on it; or an overpass's deck (`over`), standing with open air under it and drawn over
 * the units that pass under it, which the movers are placed against (`Footing.over`, `Placing.overpass`).
 */
export type StillKind = 'ground' | 'floor' | 'deck' | 'standing' | 'over';

/** A picture that never moves, and where in the world it is (`m`: its pixels to the world's). */
export interface StillThing {
  pic: HeightPicture;
  m: Affine;
  kind: StillKind;
}

/** A square of the world the still heights are kept and brought up to date by, in game pixels: a terrain tile's size, so a tile's picture is one of them. */
export const BLOCK = 16;
/** Blocks of room round the field before the window must move again (so a shaking camera moves nothing). */
const SLACK = 2;
/** A block's ground, the level things stand on in it, what stands in it, or the level a thing on a deck stands on in it, is out of date. */
const FLOOR = 1;
const LEVELS = 2;
const STANDS = 4;
const DECKED = 8;
/** How many blocks past a deck's side edge its plates are carried on level for what is on it: further than any hull or trailer reaches over the edge. */
const REACH = 8;

interface Entry extends StillThing {
  /** The world blocks it lies in: from (bx0, by0) up to and including (bx1, by1). */
  box: readonly [bx0: number, by0: number, bx1: number, by1: number];
}

const same = (a: HeightPicture, b: HeightPicture): boolean => a === b || (a.mark !== undefined && a.mark === b.mark && a.w === b.w && a.h === b.h);

/**
 * What never moves, kept between frames: the ground's heights, what lies on the ground, and what the
 * terrain stands on it, over a window of the world a little larger than the field, in whole blocks.
 * Each frame the window follows the field; a block is worked again only when something in it was
 * set, changed, or taken away, or when it has just come into the window.
 *
 * **What a thing stands on is the ground's level smoothed** (each block's mean height, blended
 * between the blocks' middles), not the ground's own shape under each of its pixels: so a hull on
 * rippled sand keeps its own flat deck and stands at the sand's level, and a squad walking over a
 * dune rises and falls with it. Where the ground itself is higher than a thing standing there, the
 * ground shows.
 *
 * **What a thing on a bridge's deck stands on is that level with the deck carried on past its side
 * edges** (`Footing.decked`): each block of a deck counts as its plates' height (not its mean, which
 * a beam or a handrail raises), and each block beside a deck, out to `REACH` blocks to its left and
 * right, as that deck's plates too, where its own ground is lower. So across a side edge a thing is
 * at the plates' height, where the ground's level falls toward the floor; up and down the road the
 * two are the same blend of the road's level and the deck's, and the same level wherever no deck
 * is near. A deck's road runs up the screen, as every bridge's in the game does: its side edges are
 * to its left and right.
 */
export class Still {
  /** Pictures placed and pixels looked at since it was made: what a frame's work is counted by. */
  placed = 0;
  pixels = 0;

  /** The window: its corner in the world (whole blocks) and its size in blocks and pixels. */
  private x = 0;
  private y = 0;
  private readonly bw: number;
  private readonly bh: number;
  private readonly w: number;
  private readonly h: number;
  /** The painted ground's level; the ground's columns with what lies on it (its top is what things would touch); the level things stand on; and all that with everything standing. */
  private readonly ground: Uint16Array;
  private readonly floor: Uint32Array;
  private readonly level: Uint16Array;
  private readonly decked: Uint16Array;
  private readonly stands: Uint32Array;
  /** An overpass's decks alone, as they stand (`Footing.over`), and how many are held. */
  private readonly overs: Uint32Array;
  private overCount = 0;
  /** Each block's mean ground level, whether a bridge's deck lies in it and how high its plates are, and what of it is out of date. */
  private readonly means: Float32Array;
  private readonly decks: Uint8Array;
  private readonly plates: Float32Array;
  private readonly stale: Uint8Array;
  private dirty = true;

  private readonly things = new Map<object, Entry>();
  /** The things lying in each block of the world. */
  private readonly blocks = new Map<number, Set<Entry>>();

  /** @param fieldW, fieldH the size of the field each frame is copied into. */
  constructor(
    private readonly fieldW: number,
    private readonly fieldH: number,
  ) {
    // A ring of one block all round holds ground only: the level in a block is blended with its neighbours'.
    this.bw = Math.ceil(fieldW / BLOCK) + 2 * (1 + SLACK) + 1;
    this.bh = Math.ceil(fieldH / BLOCK) + 2 * (1 + SLACK) + 1;
    this.w = this.bw * BLOCK;
    this.h = this.bh * BLOCK;
    this.ground = new Uint16Array(this.w * this.h);
    this.floor = new Uint32Array(this.w * this.h);
    this.level = new Uint16Array(this.w * this.h);
    this.decked = new Uint16Array(this.w * this.h);
    this.stands = new Uint32Array(this.w * this.h);
    this.overs = new Uint32Array(this.w * this.h);
    this.means = new Float32Array(this.bw * this.bh);
    this.decks = new Uint8Array(this.bw * this.bh);
    this.plates = new Float32Array(this.bw * this.bh);
    this.stale = new Uint8Array(this.bw * this.bh).fill(FLOOR | LEVELS | STANDS);
  }

  /** How many things are held. */
  get size(): number {
    return this.things.size;
  }

  /**
   * Sets what `key` stands in the world, or takes it away (undefined). The same picture (or one with
   * the same heights: `HeightPicture.mark`) in the same place changes nothing and costs nothing.
   */
  set(key: object, thing: StillThing | undefined): void {
    const was = this.things.get(key);
    if (was && thing && was.kind === thing.kind && same(was.pic, thing.pic) && was.m.every((v, i) => v === thing.m[i])) return;
    if (was) {
      if (was.kind === 'over') this.overCount--;
      this.things.delete(key);
      this.each(was.box, (k) => this.blocks.get(k)?.delete(was));
      this.touch(was);
    }
    if (!thing) return;
    const [a, b, c, d, e, f] = thing.m;
    const { w, h } = thing.pic;
    const xs = [e, a * w + e, c * h + e, a * w + c * h + e];
    const ys = [f, b * w + f, d * h + f, b * w + d * h + f];
    // As `place` covers it: a pixel past each end.
    const box = [Math.floor(Math.floor(Math.min(...xs)) / BLOCK), Math.floor(Math.floor(Math.min(...ys)) / BLOCK), Math.floor(Math.ceil(Math.max(...xs)) / BLOCK), Math.floor(Math.ceil(Math.max(...ys)) / BLOCK)] as const;
    const entry: Entry = { ...thing, box };
    this.things.set(key, entry);
    if (entry.kind === 'over') this.overCount++;
    this.each(box, (k) => {
      let list = this.blocks.get(k);
      if (!list) this.blocks.set(k, (list = new Set()));
      list.add(entry);
    });
    this.touch(entry);
  }

  /** Takes everything away. */
  clear(): void {
    this.things.clear();
    this.blocks.clear();
    this.overCount = 0;
    this.stale.fill(FLOOR | LEVELS | STANDS);
    this.dirty = true;
  }

  /**
   * Brings the window up to date for a field with its corner at (x0, y0) of the world, and copies what
   * stands still there into the field. Gives back the ground under the field, for what moves to be
   * placed on (`Placing.on`).
   */
  frame(field: HeightField, x0: number, y0: number): Footing {
    this.follow(x0, y0);
    if (this.dirty) this.work();
    const dx = x0 - this.x;
    const dy = y0 - this.y;
    for (let y = 0; y < field.h; y++) {
      const from = (y + dy) * this.w + dx;
      field.data.set(this.stands.subarray(from, from + field.w), y * field.w);
    }
    return { w: this.w, h: this.h, x: dx, y: dy, level: this.level, floor: this.floor, decks: this.decks, decked: this.decked, ...(this.overCount > 0 ? { over: this.overs } : {}) };
  }

  /** A key for a block of the world. */
  private key(bx: number, by: number): number {
    return (by + 0x2000000) * 0x10000 + (bx + 0x8000);
  }

  private each(box: Entry['box'], f: (key: number) => void): void {
    for (let by = box[1]; by <= box[3]; by++) for (let bx = box[0]; bx <= box[2]; bx++) f(this.key(bx, by));
  }

  /** The window's blocks a thing lies in are out of date: the ground under it, or what stands there. */
  private touch(t: Entry): void {
    const [bx, by] = [this.x / BLOCK, this.y / BLOCK];
    const flag = t.kind === 'standing' || t.kind === 'over' ? STANDS : FLOOR;
    for (let j = Math.max(t.box[1] - by, 0); j <= Math.min(t.box[3] - by, this.bh - 1); j++) {
      for (let i = Math.max(t.box[0] - bx, 0); i <= Math.min(t.box[2] - bx, this.bw - 1); i++) {
        this.stale[j * this.bw + i]! |= flag;
        this.dirty = true;
      }
    }
  }

  /** Moves the window, by whole blocks, when the field has come within a block of its edge; what it still covers is kept. */
  private follow(x0: number, y0: number): void {
    const inside = x0 >= this.x + BLOCK && y0 >= this.y + BLOCK && x0 + this.fieldW <= this.x + this.w - BLOCK && y0 + this.fieldH <= this.y + this.h - BLOCK;
    if (inside) return;
    // The field in the window's middle.
    const x = Math.floor((x0 - (this.w - this.fieldW) / 2) / BLOCK) * BLOCK;
    const y = Math.floor((y0 - (this.h - this.fieldH) / 2) / BLOCK) * BLOCK;
    const [sx, sy] = [(this.x - x) / BLOCK, (this.y - y) / BLOCK];
    this.x = x;
    this.y = y;
    this.dirty = true;
    if (Math.abs(sx) >= this.bw || Math.abs(sy) >= this.bh) {
      this.stale.fill(FLOOR | LEVELS | STANDS);
      return;
    }
    // Everything moves over by (sx, sy) blocks; what wraps round an edge lands in blocks that are new, and worked again.
    const shift = (a: Uint8Array | Uint16Array | Uint32Array | Float32Array, by: number): void => {
      if (by > 0) a.copyWithin(by, 0, a.length - by);
      else if (by < 0) a.copyWithin(0, -by);
    };
    const px = (sy * this.w + sx) * BLOCK;
    for (const a of [this.ground, this.floor, this.level, this.decked, this.stands, this.overs]) shift(a, px);
    shift(this.means, sy * this.bw + sx);
    shift(this.decks, sy * this.bw + sx);
    shift(this.plates, sy * this.bw + sx);
    shift(this.stale, sy * this.bw + sx);
    for (let j = 0; j < this.bh; j++) {
      for (let i = 0; i < this.bw; i++) {
        if (i - sx < 0 || i - sx >= this.bw || j - sy < 0 || j - sy >= this.bh) this.stale[j * this.bw + i] = FLOOR | LEVELS | STANDS;
      }
    }
  }

  /** Works every block that is out of date: the ground first, then the level things stand on, then what stands. */
  private work(): void {
    const { bw, bh, w, stale } = this;
    const [wx, wy] = [this.x / BLOCK, this.y / BLOCK];
    const window: HeightField = { w, h: this.h, data: this.floor };
    const toWindow = (m: Affine): Affine => [m[0], m[1], m[2], m[3], m[4] - this.x, m[5] - this.y];
    const put = (field: HeightField, t: Entry, how: Placing): void => {
      this.placed++;
      this.pixels += place(field, t.pic, toWindow(t.m), how);
    };
    for (let j = 0; j < bh; j++) {
      for (let i = 0; i < bw; i++) {
        if (!(stale[j * bw + i]! & FLOOR)) continue;
        const clip = [i * BLOCK, j * BLOCK, (i + 1) * BLOCK, (j + 1) * BLOCK] as const;
        const here = this.blocks.get(this.key(wx + i, wy + j));
        // The painted ground, and its level alone for what lies on it.
        for (let y = clip[1]; y < clip[3]; y++) this.floor.fill(0, y * w + clip[0], y * w + clip[2]);
        if (here) for (const t of here) if (t.kind === 'ground') put(window, t, { clip });
        for (let y = clip[1]; y < clip[3]; y++) for (let k = y * w + clip[0]; k < y * w + clip[2]; k++) this.ground[k] = topOf(this.floor[k]!);
        // What lies on it, each over the painted ground where it is.
        const on: Footing = { w, h: this.h, x: 0, y: 0, level: this.ground };
        let decked = false;
        if (here) {
          for (const t of here) {
            if (t.kind !== 'floor' && t.kind !== 'deck') continue;
            put(window, t, { clip, on });
            if (t.kind === 'deck') decked = true;
          }
        }
        // A deck lies here if any of one does (a deck's picture is listed a block past each of its ends, as `place` covers it).
        const plate = decked ? this.plate(clip) : 0;
        const deck = plate > 0 ? 1 : 0;
        let sum = 0;
        for (let y = clip[1]; y < clip[3]; y++) for (let k = y * w + clip[0]; k < y * w + clip[2]; k++) sum += topOf(this.floor[k]!);
        this.means[j * bw + i] = sum / (BLOCK * BLOCK);
        // The level changes here and in the blocks round it, and with it what stands there.
        for (let n = Math.max(j - 1, 0); n <= Math.min(j + 1, bh - 1); n++) {
          for (let k = Math.max(i - 1, 0); k <= Math.min(i + 1, bw - 1); k++) stale[n * bw + k]! |= LEVELS | STANDS;
          // A deck here, or one gone, changes what a thing on a deck stands on as far to either side as its plates are carried.
          if (deck || this.decks[j * bw + i]) for (let k = Math.max(i - REACH - 1, 0); k <= Math.min(i + REACH + 1, bw - 1); k++) stale[n * bw + k]! |= DECKED;
        }
        this.decks[j * bw + i] = deck;
        this.plates[j * bw + i] = plate;
        stale[j * bw + i]! &= ~FLOOR;
      }
    }
    // The ring's blocks wait until the window has moved on and their neighbours are known.
    const on: Footing = { w, h: this.h, x: 0, y: 0, level: this.level, floor: this.floor };
    const stands: HeightField = { w, h: this.h, data: this.stands };
    const overs: HeightField = { w, h: this.h, data: this.overs };
    for (let j = 1; j < bh - 1; j++) {
      for (let i = 1; i < bw - 1; i++) {
        const flags = stale[j * bw + i]!;
        if (flags & (LEVELS | DECKED)) this.smooth(i, j);
        stale[j * bw + i] = 0;
        if (!(flags & (LEVELS | STANDS))) continue;
        const clip = [i * BLOCK, j * BLOCK, (i + 1) * BLOCK, (j + 1) * BLOCK] as const;
        for (let y = clip[1]; y < clip[3]; y++) {
          this.stands.set(this.floor.subarray(y * w + clip[0], y * w + clip[2]), y * w + clip[0]);
          this.overs.fill(0, y * w + clip[0], y * w + clip[2]);
        }
        const here = this.blocks.get(this.key(wx + i, wy + j));
        if (here) {
          for (const t of here) {
            if (t.kind !== 'standing' && t.kind !== 'over') continue;
            put(stands, t, { clip, on });
            if (t.kind === 'over') put(overs, t, { clip, on });
          }
        }
      }
    }
    this.dirty = false;
  }

  /** How high the plates of the deck in the block `clip` are: the middle one of its pixels with open air under them (its beam, kerb, and rail are fewer and taller; at a cutting's wall its end comes down to the street over a few); 0 if it has none. */
  private plate(clip: readonly [number, number, number, number]): number {
    const tops: number[] = [];
    for (let y = clip[1]; y < clip[3]; y++) {
      for (let k = y * this.w + clip[0]; k < y * this.w + clip[2]; k++) {
        const v = this.floor[k]!;
        if (((v >>> 8) & 0xff) > ((v >>> 16) & 0xff)) tops.push(topOf(v));
      }
    }
    return tops.length ? tops.sort((a, b) => a - b)[tops.length >> 1]! : 0;
  }

  /** Block (i, j)'s height to a thing on a deck: a deck's plates; beside a deck (the nearest within `REACH` blocks to the left or right), that deck's plates where they are higher than its own ground; else its own mean. */
  private carried(i: number, j: number): number {
    const { bw, decks, plates } = this;
    const k = j * bw + i;
    if (decks[k]) return plates[k]!;
    for (let n = 1; n <= REACH; n++) {
      if (i - n >= 0 && decks[k - n]) return Math.max(this.means[k]!, plates[k - n]!);
      if (i + n < bw && decks[k + n]) return Math.max(this.means[k]!, plates[k + n]!);
    }
    return this.means[k]!;
  }

  /** The level things stand on in block (i, j): the blocks' means, blended between their middles; and the level a thing on a deck stands on there, the same blend of `carried`. */
  private smooth(i: number, j: number): void {
    const { bw, w, means } = this;
    // The nine blocks the blend reads, as a thing on a deck finds them, a row of three at a time from the block up and to the left.
    const on: number[] = [];
    for (let n = j - 1; n <= j + 1; n++) for (let k = i - 1; k <= i + 1; k++) on.push(this.carried(k, n));
    for (let yy = 0; yy < BLOCK; yy++) {
      // Above the block's middle the blend is with the block above; below it, with the one below.
      const v = (yy + 0.5) / BLOCK - 0.5;
      const j0 = v < 0 ? j - 1 : j;
      const fy = v < 0 ? v + 1 : v;
      for (let xx = 0; xx < BLOCK; xx++) {
        const u = (xx + 0.5) / BLOCK - 0.5;
        const i0 = u < 0 ? i - 1 : i;
        const fx = u < 0 ? u + 1 : u;
        const k = j0 * bw + i0;
        const top = means[k]! * (1 - fx) + means[k + 1]! * fx;
        const bottom = means[k + bw]! * (1 - fx) + means[k + bw + 1]! * fx;
        const at = (j * BLOCK + yy) * w + i * BLOCK + xx;
        this.level[at] = Math.round(top * (1 - fy) + bottom * fy);
        const c = (j0 - j + 1) * 3 + i0 - i + 1;
        this.decked[at] = Math.round((on[c]! * (1 - fx) + on[c + 1]! * fx) * (1 - fy) + (on[c + 3]! * (1 - fx) + on[c + 4]! * fx) * fy);
      }
    }
  }
}
