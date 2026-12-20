// The contact sheets (`/sheets`), with small made-up pictures: the PNG holds the very pixels, an art pixel is a hard
// block, cells land where the sheet says, marks differ, and the same cells give the same bytes.

import { inflateSync } from 'node:zlib';
import { describe, expect, it } from 'vitest';
import { type Cell, INKS, layOut, listing, type Picture, pngOf, type RGB } from '../src/sheets/index.ts';

/** A PNG's size and pixels, read back (8-bit RGBA, unfiltered rows: what `pngOf` writes). */
function readPng(bytes: Uint8Array): Picture {
  const b = Buffer.from(bytes);
  expect([...b.subarray(0, 8)]).toEqual([137, 80, 78, 71, 13, 10, 26, 10]);
  let at = 8;
  let w = 0;
  let h = 0;
  const data: Buffer[] = [];
  while (at < b.length) {
    const n = b.readUInt32BE(at);
    const type = b.toString('latin1', at + 4, at + 8);
    const body = b.subarray(at + 8, at + 8 + n);
    if (type === 'IHDR') {
      [w, h] = [body.readUInt32BE(0), body.readUInt32BE(4)];
      expect([...body.subarray(8)]).toEqual([8, 6, 0, 0, 0]);
    }
    if (type === 'IDAT') data.push(body);
    at += 12 + n;
  }
  const raw = inflateSync(Buffer.concat(data));
  const rgba = new Uint8Array(w * h * 4);
  for (let y = 0; y < h; y++) {
    expect(raw[y * (w * 4 + 1)]).toBe(0);
    rgba.set(raw.subarray(y * (w * 4 + 1) + 1, (y + 1) * (w * 4 + 1)), y * w * 4);
  }
  return { w, h, rgba };
}

/** A `w` × `h` picture whose every pixel is its own colour, all opaque. */
function made(w: number, h: number): Picture {
  const rgba = new Uint8Array(w * h * 4);
  for (let i = 0; i < w * h; i++) rgba.set([(i * 37) % 256, (i * 91 + 13) % 256, (i * 53 + 101) % 256, 255], i * 4);
  return { w, h, rgba };
}

const px = (p: Picture, x: number, y: number) => [...p.rgba.subarray((y * p.w + x) * 4, (y * p.w + x) * 4 + 4)];

describe('a picture as a PNG', () => {
  it('reads back at its size with the very pixels put in, clear ones included', () => {
    const p = made(5, 3);
    p.rgba[7] = 0;
    p.rgba[11] = 128;
    const back = readPng(pngOf(p));
    expect([back.w, back.h]).toEqual([5, 3]);
    expect([...back.rgba]).toEqual([...p.rgba]);
  });

  it('is the same bytes each time', () => {
    expect(Buffer.from(pngOf(made(9, 4))).equals(Buffer.from(pngOf(made(9, 4))))).toBe(true);
  });
});

describe('a sheet', () => {
  const RED: RGB = [220, 40, 40];
  const GREEN: RGB = [40, 200, 60];
  const GOLD: RGB = [230, 200, 40];
  const rows: Cell[][] = [
    [
      { picture: made(4, 3), scale: 3, label: '1', note: 'first' },
      { picture: made(32, 32), scale: 2, mark: GREEN, label: '2', note: 'second' },
    ],
    [
      { picture: made(7, 5), mark: RED, note: 'third' },
      { picture: made(3, 9), scale: 5, mark: GOLD, label: '40', note: 'fourth' },
    ],
  ];
  const sheet = layOut(rows);
  const back = readPng(pngOf(sheet.picture));

  it('is written whole: the PNG is the sheet, pixel for pixel', () => {
    expect([back.w, back.h]).toEqual([sheet.picture.w, sheet.picture.h]);
    expect([...back.rgba]).toEqual([...sheet.picture.rgba]);
  });

  it('puts each picture where its cell says, each art pixel a scale-by-scale block of its own colour', () => {
    const cells = rows.flat();
    expect(sheet.cells.map((c) => [c.n, c.row, c.col])).toEqual([[1, 1, 1], [2, 1, 2], [3, 2, 1], [4, 2, 2]]);
    sheet.cells.forEach((at, i) => {
      const { picture: p, scale: k = 1 } = cells[i]!;
      expect([at.w, at.h]).toEqual([p.w * k, p.h * k]);
      for (let y = 0; y < at.h; y++) for (let x = 0; x < at.w; x++) expect(px(back, at.x + x, at.y + y)).toEqual(px(p, Math.floor(x / k), Math.floor(y / k)));
      // Just outside the box is not the picture.
      expect(px(back, at.x - 1, at.y)).not.toEqual(px(p, 0, 0));
    });
  });

  it('keeps its cells apart: no two boxes overlap, and later rows lie lower', () => {
    const [a, b, c, d] = sheet.cells;
    expect(a!.x + a!.w).toBeLessThan(b!.x);
    expect(c!.x + c!.w).toBeLessThan(d!.x);
    expect(Math.min(c!.y, d!.y)).toBeGreaterThan(Math.max(a!.y + a!.h, b!.y + b!.h));
  });

  it('marks a cell round its box in its own colour, so three marks differ; an unmarked cell has none', () => {
    const frame = (n: number) => {
      const at = sheet.cells[n]!;
      return px(back, at.x - 3, at.y + 1).slice(0, 3);
    };
    expect([frame(1), frame(2), frame(3)]).toEqual([[...GREEN], [...RED], [...GOLD]]);
    expect(frame(0)).toEqual([...INKS.ground]);
  });

  it('shows the cell ground through clear pixels, and mixes part-clear ones with it', () => {
    const p = made(2, 1);
    p.rgba.set([255, 255, 255, 0], 0);
    p.rgba.set([255, 255, 255, 128], 4);
    const s = layOut([[{ picture: p, scale: 2 }]]);
    const [at] = s.cells;
    expect(px(s.picture, at!.x, at!.y)).toEqual([...INKS.cell, 255]);
    expect(px(s.picture, at!.x + 2, at!.y)).toEqual([...INKS.cell.map((g) => Math.floor((255 * 128 + g * 127 + 127) / 255)), 255]);
  });

  it('draws a label over its cell, and its list names every cell by number, row, and column', () => {
    const at = sheet.cells[3]!;
    let lit = 0;
    for (let y = at.y - 18; y < at.y - 4; y++) for (let x = at.x; x < at.x + 16; x++) if (px(back, x, y).slice(0, 3).join() === INKS.label.join()) lit++;
    expect(lit).toBeGreaterThan(10);
    expect(listing(sheet)).toEqual(['1. row 1, column 1: first', '2. row 1, column 2: second', '3. row 2, column 1: third', '4. row 2, column 2, labelled 40: fourth']);
  });

  it('is the same bytes for the same cells', () => {
    expect(Buffer.from(pngOf(layOut(rows).picture)).equals(Buffer.from(pngOf(sheet.picture)))).toBe(true);
  });

  it('refuses a scale that is not whole, and a label that is not digits', () => {
    expect(() => layOut([[{ picture: made(2, 2), scale: 1.5 }]])).toThrow();
    expect(() => layOut([[{ picture: made(2, 2), label: 'a' }]])).toThrow();
  });
});
