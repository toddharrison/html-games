// Renders the band's tunes (SPEC 18.5) so they can be listened to and measured: each tune, seeded, to
// renders/music/<id>.wav, with its numbers (level, peak, the bands), a spectrogram beside it if ffmpeg is
// about, and its notes as a MIDI file. Rendered in headless Chromium by the game's own code (the dev hook's
// `renderMusic`), so what is heard here is what the game plays.
//
//   npm run music [-- <tune...>] [--seed N]
//
// Exits non-zero if a render clips, holds a NaN, or two renders of the same seed differ.

import { mkdirSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { decodeWav, difference, flaws, same } from '@html-games/sound';
import { describeWav, spectrogram } from '@html-games/sound/tools';
import { openBrowser, serve } from '@html-games/tools';
import { TUNES } from '../src/content/music.ts';
import { tuneMidi, tuneSeconds } from '../src/platform/music.ts';

const root = resolve(import.meta.dirname, '..');
const args = process.argv.slice(2);
const at = args.indexOf('--seed');
const seed = at >= 0 ? Number(args.splice(at, 2)[1]) : 1;
const wanted = args.length ? TUNES.filter((t) => args.includes(t.id)) : TUNES;
if (!wanted.length) {
  console.error(`no such tune; there are: ${TUNES.map((t) => t.id).join(', ')}`);
  process.exit(1);
}

const out = resolve(root, 'renders/music');
mkdirSync(out, { recursive: true });
const game = await serve(root);
const b = await openBrowser({ width: 1366, height: 768, name: 'deadhead-music' });
let bad = false;
try {
  await b.goto(`${game.url}?scene=docked`);
  await b.waitFor('window.deadhead && window.deadhead.renderMusic', 60000);
  const render = async (id) => Buffer.from(await b.evaluate(`window.deadhead.renderMusic(${JSON.stringify(id)}, ${seed})`), 'base64');
  for (const t of wanted) {
    const bytes = await render(t.id);
    const file = resolve(out, `${t.id}.wav`);
    writeFileSync(file, bytes);
    writeFileSync(resolve(out, `${t.id}.mid`), tuneMidi(t));
    const pcm = decodeWav(bytes);
    const f = flaws(pcm.channels);
    const about = describeWav(bytes);
    const again = decodeWav(await render(t.id));
    const repeats = same(difference(pcm, again));
    console.log(`${t.id}: ${tuneSeconds(t).toFixed(0)} s at ${t.tempo} a minute, for ${t.moods.join(' and ')}\n    ${about.summary}${f.clipped ? `, ${f.clipped} CLIPPED` : ''}${f.nan ? `, ${f.nan} NaN` : ''}${repeats ? '' : ', A SECOND RENDER DIFFERS'}\n${about.bands}`);
    console.log(`    ${file}${spectrogram(file) ? ' (and .png, .mid)' : ' (and .mid)'}`);
    if (f.clipped || f.nan || !repeats) bad = true;
  }
  if (b.errors.length) {
    console.error(`the page threw:\n${b.errors.join('\n')}`);
    bad = true;
  }
} finally {
  await b.close();
  await game.close();
}
process.exit(bad ? 1 : 0);
