// For a game's scripts that render its sound to listen to or measure (`@html-games/sound/tools`): a dev
// server on the game, a headless browser to render in, and the numbers and pictures for each render.
// (What needs no Node is in `@html-games/sound` itself, for scripts as for pages: `decodeWav`, `soundStats`...)
//
//   const game = await serve(root);            // the game's own source, served by Vite
//   const b = await openBrowser();
//   await b.goto(game.url);                    // then `b.evaluate(...)` runs the game's render code
//   const about = describeWav(bytes);          // level, peak, left/right, and the bands, as text
//   spectrogram(file);                         // and a picture of it beside the WAV

import { execFileSync } from 'node:child_process';
import { mkdirSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { createServer } from 'vite';
import { benchLines } from '../src/bench.ts';
import { soundStats, statLines, summaryLine } from '../src/stats.ts';
import { decodeWav } from '../src/wav.ts';

export { openBrowser, sleep } from './browser.mjs';
// The DAW plugin's releases, for a game's composer kit: the newest one's Windows build, and whether it is behind.
export { behindLines, fetchWindowsPlugin, newestRelease } from './bandstand.mjs';

/** A Vite dev server on a game's folder, on any free port. */
export async function serve(root) {
  const server = await createServer({ root, logLevel: 'error', server: { port: 0 } });
  await server.listen();
  return { url: server.resolvedUrls.local[0], close: () => server.close() };
}

/**
 * Draws a WAV's spectrogram beside it (`x.wav` → `x.png`), for looking at a sound that can't be heard.
 * Needs ffmpeg; without it nothing is drawn and the numbers have to do. True if it drew one.
 */
export function spectrogram(file) {
  try {
    execFileSync('ffmpeg', ['-loglevel', 'error', '-y', '-i', file, '-lavfi', 'showspectrumpic=s=900x360:legend=1:scale=log:fscale=log:drange=90:start=40:stop=16000', file.replace(/\.wav$/, '.png')]);
    return true;
  } catch {
    return false;
  }
}

/** A WAV's numbers as text: a line for the whole, then the bands. `bytes` as read from the file. */
export function describeWav(bytes) {
  const st = soundStats(decodeWav(bytes));
  return { stats: st, summary: summaryLine(st), bands: statLines(st) };
}

/**
 * Prints a benchmark's table (`benchLines`) under a line saying whose it is and when, and keeps it in the
 * game's `renders/bench-sound.txt` (or `file`). `after` is any lines to go under the table.
 */
export function reportBench(root, game, runs, results, after = [], file = 'bench-sound.txt') {
  const commit = execFileSync('git', ['describe', '--always', '--dirty', '--exclude', '*'], { cwd: root, encoding: 'utf8' }).trim();
  const head = `${game} sound, ${new Date().toISOString().slice(0, 10)}, at ${commit}, the middle of ${runs} runs each. Audio thread: its share of one core. Main thread: ms of it a second.`;
  const text = [head, ...benchLines(results), ...after].join('\n');
  console.log(text);
  mkdirSync(resolve(root, 'renders'), { recursive: true });
  writeFileSync(resolve(root, 'renders', file), `${text}\n`);
}
