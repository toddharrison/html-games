// Renders the music offline (SPEC §11.4 "Music") to WAV and MIDI files for listening outside
// the game: starts a Vite dev server, loads src/audio/music/render.ts in Playwright's headless
// Chromium shell over the DevTools protocol, and writes what renderAll() returns.
//
//   npm run render:music [-- [--demos | --voices | --sounds | --tempo | --laststand] [--rate <Hz>] [--bake] <out dir>]
//
// Writes to renders/music (git-ignored) unless told otherwise. With no flag: the sounds and the voices
// below, each piece's demo, and each piece's battle (`<piece>-battle`, the effects and the music summed
// as a battle plays them), with its music alone and its effects alone from the same pass
// (`<piece>-battle-music`, `<piece>-battle-effects`: what a context of each one's own would make); then
// the busiest piece's last stand with a fight round the Immobilized hull, and its two parts
// (`<piece>-laststand-battle`, `-music`, `-effects`). --demos skips the slow battle
// renders; --voices renders only the instruments on their own (voices.wav); --sounds only the
// sound effects on their own (sounds.wav); --tempo renders something else: every piece at the tempos
// the Behemoth's speed gives it (slow, cruise, fast, a drive that changes speed); --laststand every
// piece's last stand (a limp, the charge blended in, the detonation, the finale). --rate renders at another
// sample rate than 44.1 kHz (`--rate 32000`: what the slow-machine tier sounds like), the effects too.
// --bake plays the voices a battle bakes (src/audio/music/bake.ts's `BAKE_DEFAULT`: the col legno) from
// takes rendered before each render starts, as a battle does once its takes are ready. --bake=<voices>
// names them (`--bake=legno,timpani`, or `--bake=all` the table allows), as `?bake=` does. Without it,
// every note is live.
//
// A piece's recordings (the wind in Whiteout, Mirage, and Ashes) play in its renders as in a battle: the
// page fetches the files from assets/music/ and the browser decodes them before bar 1 (Chromium decodes
// MP3 itself; no ffmpeg). A file that can't be had or decoded is a page error, and the script exits 1.
//
// Each render is seeded, so it comes out the same every time: to tell whether a change altered the
// sound, render before and after and `node ../../packages/sound/scripts/compare.mjs before/ after/`.
//
// Needs the headless shell (`npx playwright install chromium-headless-shell`), or set
// CHROME_HEADLESS to any Chromium binary (the browser is packages/sound/scripts/browser.mjs).

import { mkdirSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { openBrowser, serve } from '@html-games/sound/tools';

const root = resolve(import.meta.dirname, '..');
const args = process.argv.slice(2);
const only = ['sounds', 'voices', 'demos', 'tempo', 'laststand'].find((o) => args.includes(`--${o}`));
const at = args.indexOf('--rate');
const rate = at < 0 ? undefined : Number(args[at + 1]);
if (rate !== undefined && !(rate >= 8000 && rate <= 96000)) throw new Error(`--rate ${args[at + 1]}: give a sample rate in Hz, 8000 to 96000`);
// What `?bake=` would hold: nothing baked without the flag, the default voices (null) with it bare, or its list.
const baking = args.find((a) => a === '--bake' || a.startsWith('--bake='));
const bake = baking === undefined ? 'none' : baking === '--bake' ? null : baking.slice('--bake='.length);
const outDir = resolve(root, args.find((a, i) => !a.startsWith('--') && (at < 0 || i !== at + 1)) ?? 'renders/music');

const server = await serve(root);
const b = await openBrowser({ name: 'behemoth', args: ['--autoplay-policy=no-user-gesture-required'] });
try {
  // Any same-origin page will do; this one doesn't boot the game.
  await b.goto(`${server.url}src/audio/music/render.ts`);
  // Keep the renders in the page and fetch them one at a time: all at once is too big a message.
  const count = await b.evaluate(
    `Promise.all([import('/src/audio/music/render.ts'), import('/src/audio/music/bake.ts')]).then(async ([m, k]) => (window.renders = await m.renderAll(${JSON.stringify(only)}, ${rate ?? 'undefined'}, k.bakeVoices(${JSON.stringify(bake)}))).length)`,
  );
  mkdirSync(outDir, { recursive: true });
  for (let i = 0; i < count; i++) {
    const r = await b.evaluate(`window.renders[${i}]`);
    writeFileSync(join(outDir, `${r.name}.wav`), Buffer.from(r.wav, 'base64'));
    if (r.mid) writeFileSync(join(outDir, `${r.name}.mid`), Buffer.from(r.mid, 'base64'));
    writeFileSync(join(outDir, `${r.name}.txt`), `${r.log.join('\n')}\n`);
    console.log(`${join(outDir, r.name)}.{wav,${r.mid ? 'mid,' : ''}txt}`);
  }
  if (b.errors.length) {
    console.log(b.errors.join('\n'));
    process.exitCode = 1;
  }
} finally {
  await b.close();
  await server.close();
}
