// The picture desk's content (what a game hands it) and what of it is pure: a picture's heights turned into the open
// layer's heights picture, pictures stood on a stretch of plain ground, a family laid out at the game's scale a page
// at a time, and the sun set by hand. No DOM here, so it is tested in Node; the page itself is ui.ts.

import type { OpenLight, Sun } from '../webgl/open.ts';
import type { OpenLook } from '../webgl/open-layer.ts';

/**
 * A picture for the light: a colour and a height for each pixel. A game's own picture type with these fields is
 * handed over as it is.
 */
export interface DeskPicture {
  readonly w: number;
  readonly h: number;
  /** RGBA, row by row, as `getImageData` gives it. Alpha 0 is nothing there: the ground shows. */
  readonly rgba: ArrayLike<number>;
  /** Per pixel, how high it stands over the ground, in the game's pixels (its world units). */
  readonly height: ArrayLike<number>;
  /** Per pixel, the underside of what stands there where there is open air under it, in the game's pixels; 0 where it stands on the ground. Left out, solid. */
  readonly under?: ArrayLike<number>;
}

/** The old picture a new one replaces, for comparison: RGBA of any size. */
export interface OldPicture {
  readonly w: number;
  readonly h: number;
  readonly rgba: ArrayLike<number>;
}

/** One picture on the desk: its name, the picture, and the old one it replaces if there is one. */
export interface DeskEntry {
  readonly name: string;
  readonly picture: DeskPicture;
  readonly old?: OldPicture;
}

/** A family of pictures (a game's hulls, its trees): its name and its pictures, or a function that makes them the first time the family is opened. */
export interface DeskFamily {
  readonly name: string;
  readonly pictures: readonly DeskEntry[] | (() => readonly DeskEntry[]);
}

/** A lamp the user drags across the pictures: a placed light without its place (and without `spot`: it lights all round). */
export type DeskLamp = Omit<OpenLight, 'x' | 'y' | 'spot'>;

/** Everything a game hands the desk. */
export interface DeskContent {
  /** The page's title (the game's name, say). */
  readonly title: string;
  readonly families: readonly DeskFamily[];
  /** What the tallest height the light can tell stands for, in the game's pixels (the layer's `top`). */
  readonly top: number;
  /** The sun at each of the game's times of day, by name, in the order the desk offers them (the first is where it starts). */
  readonly times: Readonly<Record<string, Sun>>;
  /** The look's numbers, as the game hands them to the layer. */
  readonly least: number;
  readonly shadow: number;
  readonly steps: number;
  /** The game's look: where the desk starts (the user can switch). */
  readonly look: OpenLook;
  /** The lamp's numbers; its height (`z`) is where the desk starts, and the user can change it. */
  readonly lamp: DeskLamp;
  /** The ground the pictures stand on: its colour, 0 to 255 each. */
  readonly ground: readonly [number, number, number];
  /** Screen pixels a game pixel in the battle, a whole number: a whole family is shown at it. */
  readonly scale: number;
}

/** A picture stood at (x, y) on the ground, its top-left corner, in whole pixels. */
export interface Placed {
  readonly picture: DeskPicture;
  readonly x: number;
  readonly y: number;
}

/**
 * Whether any of these lists of entries (the families opened so far) hands an old picture. A game that hands none
 * gets no old figure on the desk: no canvas, no caption, no gap.
 */
export function handsOld(lists: Iterable<readonly DeskEntry[]>): boolean {
  for (const list of lists) if (list.some((e) => e.old)) return true;
  return false;
}

/** A height in game pixels as a level of the heights picture: 0 the ground, 255 `top`. */
export function levelOf(v: number, top: number): number {
  return Math.min(255, Math.max(0, Math.round((v / top) * 255)));
}

/**
 * A stretch of ground `w` × `h` with pictures stood on it, as the open layer takes it: the heights picture (red the
 * top, green the underside where there is open air beneath, blue the ground under it, so 0; alpha 255) and the
 * colours (each picture's over the ground's by its alpha). The ground is level 0 and `ground`'s colour. Pictures are
 * not meant to overlap; where they do, the later one is on top.
 */
export function sceneOf(
  placed: readonly Placed[],
  w: number,
  h: number,
  top: number,
  ground: readonly [number, number, number],
): { heights: Uint8ClampedArray<ArrayBuffer>; colors: Uint8ClampedArray<ArrayBuffer> } {
  const heights = new Uint8ClampedArray(w * h * 4);
  const colors = new Uint8ClampedArray(w * h * 4);
  for (let i = 0; i < w * h; i++) {
    heights[i * 4 + 3] = 255;
    colors.set([ground[0], ground[1], ground[2], 255], i * 4);
  }
  for (const { picture: p, x: px, y: py } of placed) {
    for (let j = 0; j < p.h; j++) {
      const y = py + j;
      if (y < 0 || y >= h) continue;
      for (let i = 0; i < p.w; i++) {
        const x = px + i;
        if (x < 0 || x >= w) continue;
        const k = j * p.w + i;
        const o = (y * w + x) * 4;
        const a = p.rgba[k * 4 + 3]! / 255;
        for (let c = 0; c < 3; c++) colors[o + c] = colors[o + c]! * (1 - a) + p.rgba[k * 4 + c]! * a;
        const t = levelOf(p.height[k]!, top);
        const u = p.under ? levelOf(p.under[k]!, top) : 0;
        heights[o] = t;
        // Open air only under the top: an underside at or over it says nothing.
        heights[o + 1] = u < t ? u : 0;
        heights[o + 2] = 0;
      }
    }
  }
  return { heights, colors };
}

/** One page of a family: where each picture stands (`i` its place in the family), and the page's size, in game pixels. */
export interface FamilyPage {
  readonly at: readonly { readonly i: number; readonly x: number; readonly y: number }[];
  readonly w: number;
  readonly h: number;
}

/**
 * A family laid out at the game's scale: in rows left to right, `gap` pixels of ground round and between them (room
 * for their shadows), a new row where the next would pass `width`, a new page where the next row would pass
 * `height`. Every picture is on exactly one page, in order, and none overlaps another or its gap. A picture too big
 * for the page is put alone on a row or a page, and that page is as big as it needs.
 */
export function layFamily(sizes: readonly { w: number; h: number }[], width: number, height: number, gap: number): FamilyPage[] {
  const pages: FamilyPage[] = [];
  let at: { i: number; x: number; y: number }[] = [];
  let x = gap;
  let y = gap;
  let row = 0;
  let w = width;
  const close = () => {
    pages.push({ at, w, h: Math.max(height, y + row + gap) });
    at = [];
    x = gap;
    y = gap;
    row = 0;
    w = width;
  };
  sizes.forEach((s, i) => {
    if (x > gap && x + s.w + gap > width) {
      x = gap;
      y += row + gap;
      row = 0;
    }
    if (at.length && y + s.h + gap > height) close();
    at.push({ i, x, y });
    x += s.w + gap;
    row = Math.max(row, s.h);
    w = Math.max(w, x);
  });
  if (at.length) close();
  return pages;
}

/** The sun set by hand: `bearing` degrees clockwise from up the picture (taken round to 0–360), `elevation` degrees up (0 to 90), the rest (its colour, strength, sky) from `base`. */
export function sunOf(base: Sun, bearing: number, elevation: number): Sun {
  const b = ((bearing % 360) + 360) % 360;
  const e = Math.min(90, Math.max(0, elevation));
  return { ...base, bearing: (b * Math.PI) / 180, elevation: (e * Math.PI) / 180 };
}
