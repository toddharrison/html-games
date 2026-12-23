// Renders every sound the game makes (SPEC 19.6) offline, seeded, so it can be listened to and measured: each to
// renders/sound/<name>.wav, with a spectrogram beside it if ffmpeg is about, and its numbers in
// renders/sound/report.txt: level (RMS and peak), length (to the last sample above -60 dB), and whether a second
// render of the same seed is the same. Rendered in headless Chromium by the game's own code
// (src/platform/audio.ts `renderSound`), so what is heard here is what the game plays. Each is as heard at its
// source (in hand for a hum and a fire), and the bang once more as heard from the far end of the base, through rock.
// Claude can't hear them: until the user listens, these numbers are all there is.
//
//   npm run sounds -w results-may-vary [-- <name...>] [--seed N]
//
// Exits non-zero if a render clips, holds a NaN, or two renders of the same seed differ, or the page throws.

import { mkdirSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { createServer } from 'vite';
import { decodeWav, difference, flaws, same, soundStats, summaryLine } from '@html-games/sound';
import { spectrogram } from '@html-games/sound/tools';
import { openBrowser } from '@html-games/tools';
import { HUMS } from '../src/content/looks.ts';
import { FIRE, SOUNDS } from '../src/content/sound.ts';

const root = resolve(import.meta.dirname, '..');
const args = process.argv.slice(2);
const at = args.indexOf('--seed');
const seed = at >= 0 ? Number(args.splice(at, 2)[1]) : 1;

/** A sound as heard: at the source, straight ahead, nothing between. */
const heard = (kind, level, o = {}) => ({ kind, key: kind, held: false, hum: null, dose: 0, x: 0, y: 0, level: Math.min(1000, level), pan: 0, muffle: 0, ...o });
/** Held sounds are heard for 3 s and let go; every render is 4 s. */
const ALL = [
  ...HUMS.map((hum) => ({ name: `hum-${hum}`, h: heard('hum', SOUNDS.hum.power, { held: true, hum }) })),
  ...[1, 2, 3].map((dose) => ({ name: `fire-${dose}`, h: heard('fire', FIRE[dose - 1].power, { hum: 'low', dose }) })),
  { name: 'bang', h: heard('bang', SOUNDS.bang.power) },
  // As the hearing test hears it: from the quarters, through rock, at the far end of the hand-built lab.
  { name: 'bang-through-rock', h: heard('bang', 119, { pan: 842, muffle: 990 }) },
  { name: 'relays', h: heard('relays', SOUNDS.relays.power, { held: true }) },
  { name: 'breakout', h: heard('breakout', SOUNDS.breakout.power) },
  { name: 'blow', h: heard('blow', SOUNDS.blow.power) },
];
const wanted = args.length ? ALL.filter((x) => args.includes(x.name)) : ALL;
if (!wanted.length) {
  console.error(`no such sound; there are: ${ALL.map((x) => x.name).join(', ')}`);
  process.exit(1);
}
const SECONDS = 4;
const HOLD = 3;

/** Seconds to the last sample above -60 dB (0.001 of full scale) on either side. */
function length(pcm) {
  let last = 0;
  for (const ch of pcm.channels) for (let i = ch.length - 1; i > last; i--) if (Math.abs(ch[i]) > 0.001) {
    last = i;
    break;
  }
  return last / pcm.rate;
}

const out = resolve(root, 'renders/sound');
mkdirSync(out, { recursive: true });
// No hot reload and no file watching: another hand's edit to the source mid-run must not reload the page.
const server = await createServer({ root, logLevel: 'error', server: { port: 0, hmr: false, watch: null } });
await server.listen();
const b = await openBrowser({ width: 800, height: 600, name: 'rmv-sounds' });
const lines = [`Results May Vary: every sound, rendered offline on seed ${seed}, ${SECONDS} s each (held sounds held ${HOLD} s). Nobody has heard these.`, ''];
let bad = false;
try {
  await b.goto(server.resolvedUrls.local[0]);
  await b.waitFor("document.readyState === 'complete'", 30000);
  await b.evaluate("import('/src/platform/audio.ts').then((m) => { window.__rmvSound = m; return true; })");
  const render = async (h) => Buffer.from(await b.evaluate(`window.__rmvSound.renderSound(${JSON.stringify(h)}, ${SECONDS}, ${HOLD}, ${seed})`), 'base64');
  for (const { name, h } of wanted) {
    const bytes = await render(h);
    const again = await render(h);
    const file = resolve(out, `${name}.wav`);
    writeFileSync(file, bytes);
    spectrogram(file);
    const pcm = decodeWav(bytes);
    const f = flaws(pcm.channels);
    const d = difference(pcm, decodeWav(again));
    const repeat = bytes.equals(again) ? 'identical' : same(d) ? `the same within a step (${d.differing} samples differ)` : `A SECOND RENDER DIFFERS (${d.differing} samples)`;
    const line = `${name.padEnd(18)} ${summaryLine(soundStats(pcm))}, length ${length(pcm).toFixed(2)} s; second render ${repeat}${f.clipped ? `; ${f.clipped} CLIPPED` : ''}${f.nan ? `; ${f.nan} NaN` : ''}`;
    console.log(line);
    lines.push(line);
    if (f.clipped || f.nan || !same(d)) bad = true;
  }
  if (b.errors.length) {
    console.error(`the page threw:\n${b.errors.join('\n')}`);
    lines.push('', `the page threw: ${b.errors.join(' | ')}`);
    bad = true;
  }
} finally {
  await b.close();
  await server.close();
}
writeFileSync(resolve(out, 'report.txt'), `${lines.join('\n')}\n`);
console.log(resolve(out, 'report.txt'));
process.exit(bad ? 1 : 0);
