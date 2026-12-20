// Putting a face together: a recipe and a game's parts in, the head at rest out (`headOf`), and from it the face in
// any state (`faceOf`) and its pixels (`pixelsOf`). Whole numbers throughout; the colours are only looked up.
//
// A head is made from the back forward. Every piece of every part's shape is laid down in the order of its layer
// (the furthest back first), and within a layer in the order of the set's kinds, so where pieces overlap the nearer
// shows (and where a nearer piece cuts, `!`, nothing of what lies under it is left, or, when the piece `pares`, nothing of its own layer; a piece laid `onto` lies only on what is there; a piece drawn for another shape of build, `seams`, is left out); then the one dark line is worked out from the whole: every empty pixel that touches a solid one by a side,
// but for those a part keeps clear. No part brings a line. What a face shows from moment to moment (a mouth, a lid,
// blood) is set onto the head's solid pixels only, so its outline never changes.

import { fits } from './fit.ts';
import type { FaceSet, Ink, Part, Piece, Recipe, RGB } from './parts.ts';

/** A pixel with nothing on it, and one of the dark line: every other value is an ink, by its place in `inks`. */
export const NOTHING = 0;
export const LINE = 1;

/** A person's head at rest, made once from their recipe. */
export interface Head {
  w: number;
  h: number;
  /** The inks this head uses; a pixel's value is its ink's place here (`inks[LINE]` is the line's). */
  inks: readonly Ink[];
  /** Each ink's colour on this person. */
  rgb: readonly RGB[];
  /** What each pixel is made of, row by row from the top left. */
  made: Uint8Array;
  /** Each pixel's swell, in steps. */
  swell: Int8Array;
  /** Where the build's features sit, as the recipe's measures moved them. */
  slots: Record<string, readonly [number, number]>;
  /** What can be shown, by kind and name: the pixels it sets and the ink at each. */
  shows: Record<string, Record<string, { at: number[]; ink: number[] }>>;
  /** What keeps it from being a whole face, each in a few plain words; empty when it is whole. */
  faults: string[];
}

/** A face as it stands in one state: what shows at each pixel (`top`) and what the head is made of under it (`made`). */
export interface Written {
  w: number;
  h: number;
  inks: readonly Ink[];
  rgb: readonly RGB[];
  made: Uint8Array;
  top: Uint8Array;
  swell: Int8Array;
}

/** A swell's character as steps: `1` to `9` up, `a` to `f` down. */
const stepsOf = (c: string) => (c >= 'a' ? 96 - c.charCodeAt(0) : Number(c));

/**
 * The head `recipe` names, made from `set`'s parts, its build's slots moved by the recipe's measures. It never throws:
 * a part, colour, or measure that isn't there is left out, a part with no place on the build is left off, and
 * `faults` says so; the head is drawn as it comes out. What the fit rule refuses (`refused`) is drawn too.
 */
export function headOf(set: FaceSet, recipe: Recipe): Head {
  const { w, h } = set;
  const [first, ...others] = set.kinds;
  const faults: string[] = [];
  const fault = (words: string) => {
    if (!faults.includes(words)) faults.push(words);
  };
  const made = new Uint8Array(w * h);
  const swell = new Int8Array(w * h);
  const left = new Uint8Array(w * h);
  const clear = new Uint8Array(w * h);
  const inks: Ink[] = [set.line, set.line];
  const rgb: RGB[] = [[0, 0, 0], set.line.rgb ?? [0, 0, 0]];

  const build = set.parts[first!]?.[recipe.parts[first!] ?? ''];
  if (!build) fault(`no such ${first}: ${recipe.parts[first!]}`);
  // Where the features sit, each moved by the recipe's measures.
  const slots: Record<string, readonly [number, number]> = { ...build?.slots };
  for (const [name, v] of Object.entries(recipe.measures ?? {})) {
    if (!build) break;
    const measure = build.measures?.[name];
    if (!measure) fault(`no such measure on this ${first}: ${name}`);
    else if (!Number.isInteger(v)) fault(`${name}: ${v} is not a whole number`);
    else {
      for (const [slot, [dx, dy]] of Object.entries(measure.moves)) {
        const from = slots[slot];
        if (from) slots[slot] = [from[0] + v * dx, from[1] + v * dy];
      }
    }
  }

  // The parts, in the order they go on.
  const on: { kind: string; part: Part }[] = build ? [{ kind: first!, part: build }] : [];
  for (const kind of others) {
    const ids = kind === set.marks ? recipe.marks : recipe.parts[kind] === undefined ? [] : [recipe.parts[kind]!];
    for (const id of ids) {
      const part = set.parts[kind]?.[id];
      if (part) on.push({ kind, part });
      else fault(`no such ${kind}: ${id}`);
    }
    const some = Object.keys(set.parts[kind] ?? {}).some((id) => fits(set, kind, id, recipe.parts[first!] ?? ''));
    if (kind !== set.marks && !ids.length && some && !set.without?.[kind]) fault(`no ${kind}`);
  }
  for (const mark of on.flatMap(({ part }) => part.needs ?? [])) if (!recipe.marks.includes(mark)) fault(`${set.marks}: without ${mark}, which a part of this face needs`);

  /** The place of a part's ink for `c` in `inks`, or -1 when this person has no colour for it. */
  const inkOf = (kind: string, part: Part, c: string): number => {
    const ink = part.inks?.[c] ?? set.inks[c];
    if (!ink) {
      fault(`${kind}: written in an ink that isn't there, ${c}`);
      return -1;
    }
    const known = inks.indexOf(ink, LINE + 1);
    if (known >= 0) return known;
    const colour = ink.rgb ?? set.ramps[ink.ramp ?? '']?.[recipe.colours[ink.ramp ?? ''] ?? '']?.[ink.step ?? ''];
    if (!colour) {
      fault(`${kind}: the ${ink.ramp} colour ${recipe.colours[ink.ramp ?? '']} has no step ${ink.step}`);
      return -1;
    }
    const { tint, toward } = ink;
    const to = toward && set.ramps[toward.ramp]?.[recipe.colours[toward.ramp] ?? '']?.[toward.step];
    if (toward && !to) {
      fault(`${kind}: the ${toward.ramp} colour ${recipe.colours[toward.ramp]} has no step ${toward.step}`);
      return -1;
    }
    const tinted = tint ? colour.map((v, k) => Math.min(255, v * tint[k]!)) : colour;
    rgb.push(to ? tinted.map((v, k) => v + (to[k]! - v) * toward.by) : tinted);
    return inks.push(ink) - 1;
  };

  /** Every character of a part's pieces that isn't `.`, with the pixel it lands on (-1 off the picture). */
  const each = (kind: string, pieces: readonly Piece[] | undefined, put: (c: string, i: number) => void) => {
    for (const piece of pieces ?? []) {
      // A piece drawn for another shape of build is left out.
      if (piece.seams && !Object.entries(piece.seams).every(([seam, values]) => values.includes(build?.seams?.[seam] ?? ''))) continue;
      const from = piece.slot === undefined ? ([0, 0] as const) : slots[piece.slot];
      if (!from) {
        fault(`${kind}: nowhere on this ${first} for it`);
        continue;
      }
      piece.rows.forEach((row, j) => {
        const y = from[1] + piece.at[1] + j;
        for (let k = 0; k < row.length; k++) {
          if (row[k] === '.') continue;
          const x = from[0] + piece.at[0] + k;
          put(row[k]!, x < 0 || y < 0 || x >= w || y >= h ? -1 : y * w + x);
        }
      });
    }
  };

  // The shapes, from the furthest layer back to the nearest; within a layer, in the order the parts go on.
  const pieces = on.flatMap(({ kind, part }) => (part.shape ?? []).map((piece) => ({ kind, part, piece })));
  pieces.sort((a, b) => (a.piece.layer ?? 0) - (b.piece.layer ?? 0));
  // What lay at each pixel when the layer now going down was begun: what a paring cut leaves.
  const under = { made: new Uint8Array(w * h), left: new Uint8Array(w * h), clear: new Uint8Array(w * h) };
  let layer: number | undefined;
  for (const { kind, part, piece } of pieces) {
    if ((piece.layer ?? 0) !== layer) {
      layer = piece.layer ?? 0;
      under.made.set(made);
      under.left.set(left);
      under.clear.set(clear);
    }
    each(kind, [piece], (c, i) => {
      if (i < 0) fault(`${kind}: runs off the picture`);
      else if (c === '_') left[i] = 1;
      else if (c === '~') clear[i] = 1;
      else if (c === '!' && piece.pares) [made[i], left[i], clear[i]] = [under.made[i]!, under.left[i]!, under.clear[i]!];
      else if (c === '!') made[i] = left[i] = clear[i] = under.made[i] = under.left[i] = under.clear[i] = NOTHING;
      else if (!piece.onto || made[i]) {
        const ink = inkOf(kind, part, c);
        if (ink >= 0) made[i] = ink;
      }
    });
  }
  // The swells, in the order the parts go on: each is written where its part is, whatever lies over it.
  for (const { kind, part } of on) {
    each(kind, part.swells, (c, i) => {
      if (i >= 0) swell[i] = stepsOf(c);
    });
  }

  // What was left for another part and never filled.
  const holes: number[] = [];
  for (let i = 0; i < w * h; i++) if (left[i] && !made[i]) holes.push(i);
  if (holes.length) fault(`a hole nothing fills: ${holes.length} ${holes.length > 1 ? 'pixels' : 'pixel'}, the first at (${holes[0]! % w}, ${Math.floor(holes[0]! / w)})`);

  // The line, last: every empty pixel that touches a solid one by a side.
  const line: number[] = [];
  for (let i = 0; i < w * h; i++) {
    if (made[i] || clear[i]) continue;
    const x = i % w;
    if ((x > 0 && made[i - 1]) || (x < w - 1 && made[i + 1]) || (i >= w && made[i - w]) || (i < w * (h - 1) && made[i + w])) line.push(i);
  }
  for (const i of line) made[i] = LINE;

  // What each part can show, on the head's solid pixels only.
  const shows: Head['shows'] = {};
  for (const { kind, part } of on) {
    for (const [name, pieces] of Object.entries(part.shows ?? {})) {
      const show = ((shows[kind] ??= {})[name] ??= { at: [], ink: [] });
      let off = 0;
      each(kind, pieces, (c, i) => {
        const under = i < 0 ? NOTHING : made[i]!;
        if (under <= LINE || !inks[under]!.flesh) off++;
        if (under <= LINE) return;
        // What it lands on may take it as another ink, or not at all.
        const as = inks[under]!.takes?.[c] ?? c;
        if (as === '.') return;
        const ink = inkOf(kind, part, as);
        if (ink < 0) return;
        show.at.push(i);
        show.ink.push(ink);
      });
      if (part.inFlesh && off) fault(`${kind}: off the flesh when ${name} (${off} ${off > 1 ? 'pixels' : 'pixel'})`);
    }
  }
  return { w, h, inks, rgb, made, swell, slots, shows, faults };
}

/**
 * The face in one state: `showing` is what shows, each a kind and a name of one of its part's `shows`, set on in the
 * order given (a later one over an earlier); a name the part hasn't is passed over. `dx`, `dy` move the whole face
 * that many pixels right and down, what leaves the picture lost.
 */
export function faceOf(head: Head, showing: readonly (readonly [string, string])[], dx = 0, dy = 0): Written {
  const { w, h, inks, rgb } = head;
  const top = head.made.slice();
  for (const [kind, name] of showing) {
    const show = head.shows[kind]?.[name];
    if (show) for (let k = 0; k < show.at.length; k++) top[show.at[k]!] = show.ink[k]!;
  }
  if (!dx && !dy) return { w, h, inks, rgb, made: head.made, top, swell: head.swell };
  const moved = { made: new Uint8Array(w * h), top: new Uint8Array(w * h), swell: new Int8Array(w * h) };
  for (let y = Math.max(0, dy); y < Math.min(h, h + dy); y++) {
    for (let x = Math.max(0, dx); x < Math.min(w, w + dx); x++) {
      const [to, from] = [y * w + x, (y - dy) * w + x - dx];
      moved.made[to] = head.made[from]!;
      moved.top[to] = top[from]!;
      moved.swell[to] = head.swell[from]!;
    }
  }
  return { w, h, inks, rgb, ...moved };
}

/**
 * A face's pixels: RGBA, row by row from the top left, every pixel of the face solid and every other clear. Painted
 * flat, as under an even light from the front. `palette` is a colour for each of the face's inks, in their order,
 * in place of the person's own (a game's pallor, its dead).
 */
export function pixelsOf(face: Written, palette: readonly RGB[] = face.rgb): Uint8ClampedArray {
  const rgba = new Uint8ClampedArray(face.w * face.h * 4);
  for (let i = 0; i < face.top.length; i++) {
    const ink = face.top[i]!;
    if (ink === NOTHING) continue;
    const c = palette[ink]!;
    rgba[i * 4] = c[0]!;
    rgba[i * 4 + 1] = c[1]!;
    rgba[i * 4 + 2] = c[2]!;
    rgba[i * 4 + 3] = 255;
  }
  return rgba;
}
