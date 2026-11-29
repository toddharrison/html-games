// Measures WAV files (src/stats.ts): a render, or a real recording to aim at.
//
//   node packages/sound/scripts/stats.mjs file.wav [file.wav ...] [--first 0.1] [--from 12.5]
//
// --first S measures only S seconds (a sound's start: its attack is not its whole), --from S starts there.
// 16-bit PCM only: convert anything else first (`ffmpeg -i x.mp3 x.wav`).

import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { slice, soundStats, statLines, summaryLine } from '../src/stats.ts';
import { decodeWav } from '../src/wav.ts';

const args = process.argv.slice(2);
const number = (name) => {
  const i = args.indexOf(`--${name}`);
  return i < 0 ? undefined : Number(args.splice(i, 2)[1]);
};
const first = number('first');
const from = number('from') ?? 0;
// Run through npm, the working directory is the package's: paths are from where the user stood.
const base = process.env.INIT_CWD ?? process.cwd();

if (!args.length) {
  console.log('usage: node packages/sound/scripts/stats.mjs file.wav [file.wav ...] [--first seconds] [--from seconds]');
  process.exitCode = 1;
}
for (const file of args) {
  let pcm = decodeWav(readFileSync(resolve(base, file)));
  if (first !== undefined || from > 0) pcm = slice(pcm, from, first === undefined ? Infinity : from + first);
  const st = soundStats(pcm);
  console.log(`${file}\n    ${summaryLine(st)}\n${statLines(st)}`);
}
