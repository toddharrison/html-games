// Tells a change in the sound from no change: compares two renders sample by sample (src/stats.ts).
// Seeded renders repeat, so after a change that should not alter the sound, render again and compare.
//
//   node packages/sound/scripts/compare.mjs before.wav after.wav
//   node packages/sound/scripts/compare.mjs before/ after/        every WAV the two folders share
//
// Exits 1 if any pair differs by more than a step or two of a 16-bit file (rounding inside the browser
// moves a few samples that far from one render to the next), or if a folder has no WAV the other has.

import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { difference, same } from '../src/stats.ts';
import { decodeWav } from '../src/wav.ts';

const base = process.env.INIT_CWD ?? process.cwd();
const [a, b] = process.argv.slice(2).map((p) => resolve(base, p));
if (!a || !b) {
  console.log('usage: node packages/sound/scripts/compare.mjs before.wav after.wav   (or two folders)');
  process.exit(1);
}
const folders = statSync(a).isDirectory();
const names = folders ? readdirSync(a).filter((f) => f.endsWith('.wav') && readdirSync(b).includes(f)) : [''];
if (!names.length) {
  console.log('no WAV in both folders');
  process.exit(1);
}
let changed = 0;
for (const name of names) {
  const d = difference(decodeWav(readFileSync(join(a, name))), decodeWav(readFileSync(join(b, name))));
  const ok = same(d);
  if (!ok) changed++;
  const what = d.shape
    ? `DIFFERENT: ${d.shape}`
    : d.differing === 0
      ? 'identical'
      : `${ok ? 'the same' : 'DIFFERENT'}: ${d.differing} of ${d.samples} samples differ, the first at ${d.first.toFixed(3)} s, by ${(d.largest * 32768).toFixed(0)} steps at most; the difference is ${d.level.toFixed(1)} dB beside ${d.of.toFixed(1)} dB`;
  console.log(`${name ? `${name}: ` : ''}${what}`);
}
process.exitCode = changed ? 1 : 0;
