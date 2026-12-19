// The recorder of the three faces: takes every case in cases.ts from the code as it is and writes fixture.json.gz
// beside it, which tests/three-faces.test.ts holds the code to.
//
// It refuses to write when the fixture is already there. To record again, someone must delete fixture.json.gz by
// hand first, and only the user's word that one of the three faces may change allows that: the fixture holds them as
// they were last recorded, so a pixel of theirs that moves without that word fails the test. There is no other way to
// record (no npm script, flag, or switch), on purpose.
//
//   cd games/half-a-share && node tests/fixtures/three-faces/record.ts
//
// The fixture (JSON, gzipped): every distinct picture taken, once, in tables by plane; and for each case in order,
// the index of what it gave in each table (-1 where the case takes no relief).
// - `palette`: the colours of the paint, RGBA as 8 hex digits; `paint`: each picture, 1024 bytes of palette index,
//   in base64.
// - `height`, `gloss`, `metal`: each plane's 32-bit floats as they are, little-endian, in base64; `glint`: bytes.
// - `catches`: each distinct [left, middle, right] of catchlights (pixel indices).
// - `taken`: per plane, one index a case. `cases` and `key` say which case list it was taken over.

import { createHash } from 'node:crypto';
import { existsSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { gzipSync } from 'node:zlib';
import { CASES, COMMIT, take } from './cases.ts';

const out = join(import.meta.dirname, 'fixture.json.gz');
if (existsSync(out)) {
  console.error(`${out} is already there: the three faces are recorded. Delete it by hand only on the user's word that a face may change.`);
  process.exit(1);
}

const bytes = (a: ArrayBufferView) => Buffer.from(a.buffer, a.byteOffset, a.byteLength);

/** A table of distinct values by key, and the index of each case's. */
function table<T>() {
  const at: Record<string, number> = {};
  const values: T[] = [];
  return {
    values,
    put(key: string, value: () => T): number {
      if (!(key in at)) at[key] = values.push(value()) - 1;
      return at[key]!;
    },
  };
}

const palette = table<string>();
const tables = { paint: table<string>(), height: table<string>(), gloss: table<string>(), glint: table<string>(), metal: table<string>(), catches: table<number[][]>() };
const taken: Record<keyof typeof tables, number[]> = { paint: [], height: [], gloss: [], glint: [], metal: [], catches: [] };

for (const c of CASES) {
  const got = take(c);
  const index = new Uint8Array(got.paint.length / 4);
  for (let i = 0; i < index.length; i++) {
    const hex = bytes(got.paint.subarray(i * 4, i * 4 + 4)).toString('hex');
    index[i] = palette.put(hex, () => hex);
  }
  if (palette.values.length > 256) throw new Error('more than 256 colours: the paint needs wider indices');
  const p = bytes(index).toString('base64');
  taken.paint.push(tables.paint.put(p, () => p));
  const k = JSON.stringify(got.catches);
  taken.catches.push(tables.catches.put(k, () => got.catches));
  for (const plane of ['height', 'gloss', 'glint', 'metal'] as const) {
    const a = got.relief?.[plane];
    const v = a ? bytes(a).toString('base64') : '';
    taken[plane].push(a ? tables[plane].put(v, () => v) : -1);
  }
}

const fixture = {
  commit: COMMIT,
  note: 'Aldith, Bram, and Ivaine as render/faces.ts drew them at this commit (tests/three-faces.test.ts). Written by record.ts; never by hand.',
  cases: CASES.length,
  key: createHash('sha256').update(JSON.stringify(CASES)).digest('hex'),
  palette: palette.values,
  paint: tables.paint.values,
  height: tables.height.values,
  gloss: tables.gloss.values,
  glint: tables.glint.values,
  metal: tables.metal.values,
  catches: tables.catches.values,
  taken,
};
writeFileSync(out, gzipSync(JSON.stringify(fixture), { level: 9 }));
console.log(`${CASES.length} cases; ${palette.values.length} colours; distinct: ${Object.entries(tables).map(([k, t]) => `${t.values.length} ${k}`).join(', ')}; wrote ${out}`);
