// `@html-games/faces/sheets`: contact sheets, pictures laid out to be looked over, Node-only (typechecked with Node's
// types by tsconfig.node.json). Pictures of any size, each at its own whole scale with hard pixels, in rows on a dark
// ground; each cell may carry a mark round it (a frame in a colour the caller gives), a short number over it, and a
// note for the sheet's list. Nothing is smoothed and nothing is read from a clock: the same cells give the same bytes.

export { pngOf } from './png.ts';

/** RGBA pixels, row by row from the top left. */
export interface Picture {
  w: number;
  h: number;
  rgba: Uint8Array | Uint8ClampedArray;
}

export type RGB = readonly [number, number, number];

/** One picture on a sheet. */
export interface Cell {
  picture: Picture;
  /** Screen pixels an art pixel, a whole number (default 1). */
  scale?: number;
  /** A frame round the cell, in this colour. */
  mark?: RGB;
  /** Digits drawn over the cell. */
  label?: string;
  /** What the cell is, for the list. */
  note?: string;
}

/** A cell where it landed: its number in reading order and its row and column (each from 1), and its picture's box on the sheet in screen pixels. */
export interface Placed {
  n: number;
  row: number;
  col: number;
  x: number;
  y: number;
  w: number;
  h: number;
  label: string;
  note: string;
}

export interface Sheet {
  picture: Picture;
  cells: Placed[];
}

/** The sheet's colours: its ground, a cell's ground (where its picture is clear), and the labels. */
export const INKS = { ground: [14, 14, 18], cell: [34, 34, 42], label: [190, 190, 196] } as const;

/** Screen pixels: round the sheet, between cells and rows, from a picture to its mark, a mark's width, a label's pixel. */
const MARGIN = 12;
const GAP = 14;
const OFF = 2;
const LINE = 2;
const DOT = 2;
/** Above each row's pictures: a label's five dots and room for the mark. */
const HEAD = 5 * DOT + OFF + LINE + 4;

/** Digits three dots wide and five high, a row a string. */
const DIGITS = ['111101101101111', '010110010010111', '111001111100111', '111001111001111', '101101111001001', '111100111001111', '111100111101111', '111001001001001', '111101111101111', '111101111001111'];

/**
 * `rows` of cells laid out top to bottom, each row left to right with its pictures' tops level. Each picture's art
 * pixel is a `scale` by `scale` block of its colour; a clear pixel shows the cell's ground, a part-clear one is mixed
 * with it. A label sits over its picture's left edge.
 */
export function layOut(rows: readonly (readonly Cell[])[]): Sheet {
  const cells: Placed[] = [];
  let y = MARGIN;
  let width = 0;
  rows.forEach((row, r) => {
    let x = MARGIN;
    let tall = 0;
    row.forEach((c, i) => {
      const k = c.scale ?? 1;
      if (!Number.isInteger(k) || k < 1) throw new Error(`a cell's scale must be a whole number, not ${k}`);
      if (c.label && !/^\d+$/.test(c.label)) throw new Error(`a label is digits, not "${c.label}"`);
      cells.push({ n: cells.length + 1, row: r + 1, col: i + 1, x, y: y + HEAD, w: c.picture.w * k, h: c.picture.h * k, label: c.label ?? '', note: c.note ?? '' });
      x += c.picture.w * k + GAP;
      tall = Math.max(tall, c.picture.h * k);
    });
    width = Math.max(width, x - GAP);
    y += HEAD + tall + GAP;
  });
  const w = width + MARGIN;
  const h = y - GAP + MARGIN;
  const rgba = new Uint8Array(w * h * 4);
  const put = (x: number, y: number, c: readonly number[]) => rgba.set([c[0]!, c[1]!, c[2]!, 255], (y * w + x) * 4);
  for (let i = 0; i < w * h; i++) rgba.set([...INKS.ground, 255], i * 4);

  rows.flat().forEach((c, i) => {
    const at = cells[i]!;
    const k = c.scale ?? 1;
    const { w: pw, rgba: src } = c.picture;
    for (let y = 0; y < at.h; y++) {
      for (let x = 0; x < at.w; x++) {
        const s = ((Math.floor(y / k) * pw) + Math.floor(x / k)) * 4;
        const a = src[s + 3]!;
        put(at.x + x, at.y + y, INKS.cell.map((g, j) => Math.floor((src[s + j]! * a + g * (255 - a) + 127) / 255)));
      }
    }
    if (c.mark) {
      const [x0, y0, x1, y1] = [at.x - OFF - LINE, at.y - OFF - LINE, at.x + at.w + OFF + LINE, at.y + at.h + OFF + LINE];
      for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) if (x < x0 + LINE || x >= x1 - LINE || y < y0 + LINE || y >= y1 - LINE) put(x, y, c.mark);
    }
    [...at.label].forEach((d, j) => {
      const glyph = DIGITS[Number(d)]!;
      for (let g = 0; g < 15; g++) {
        if (glyph[g] !== '1') continue;
        for (let dy = 0; dy < DOT; dy++) for (let dx = 0; dx < DOT; dx++) put(at.x + (j * 4 + (g % 3)) * DOT + dx, at.y - HEAD + Math.floor(g / 3) * DOT + dy, INKS.label);
      }
    });
  });
  return { picture: { w, h, rgba }, cells };
}

/** The sheet's cells for its list, a line each: "3. row 1, column 3: <note>" (and the label, where it isn't the number). */
export function listing(sheet: Sheet): string[] {
  return sheet.cells.map((c) => `${c.n}. row ${c.row}, column ${c.col}${c.label && c.label !== String(c.n) ? `, labelled ${c.label}` : ''}: ${c.note}`);
}
