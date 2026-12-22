// What the page's JavaScript costs in a battle: a CPU profile of a battle the bot plays, summed by
// source file and by function, in milliseconds a frame (a frame at 60 a second has 16.7).
//
//   npm run profile [-- "<practice query>" [seconds]]
//   npm run profile -- "?seed=7&bot=aggressive&threat=40&god&mode=gauntlet" 30
//
// The default is a standard bot on seed 3 for 20 s. Give the query a `bot=` or nothing drives.
// It measures the main thread's JavaScript only (the sim, the views, Phaser's own code, the sound's
// scheduling): the headless browser draws with a software GPU, so what the picture costs a real
// graphics card isn't in it, and neither is the audio thread (`npm run bench:sound` has that).
// A Vite dev server on the game and the shared headless browser, which is killed however this ends.

import { resolve } from 'node:path';
import { openBrowser, serve, sleep } from '@html-games/sound/tools';

const root = resolve(import.meta.dirname, '..');
// In SwiftShader a page with no quality starts with the light off by itself (render/lightChoice.ts): full, as before, unless the query asks.
const given = process.argv[2] ?? '?seed=3&bot=standard';
const query = /[?&]quality=/.test(given) ? given : `${given}${given.includes('?') ? '&' : '?'}quality=full`;
const seconds = Number(process.argv[3] ?? 20);
const FLAGS = ['--autoplay-policy=no-user-gesture-required', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--enable-webgl', '--ignore-gpu-blocklist', '--mute-audio'];
const game = await serve(root);
const b = await openBrowser({ width: 1152, height: 648, args: FLAGS, name: 'behemoth-profile' });
try {
  await b.goto(game.url + query);
  await b.waitFor('!!window.__ui');
  await sleep(4000);
  const scenes = await b.evaluate('window.__ui.game.scene.getScenes(true).map((s) => s.scene.key).join(",")');
  console.log('scenes:', scenes);
  await b.send('Profiler.enable');
  await b.send('Profiler.setSamplingInterval', { interval: 200 });
  const frames0 = await b.evaluate('window.__ui.game.loop.frame');
  await b.send('Profiler.start');
  await sleep(seconds * 1000);
  const { profile } = await b.send('Profiler.stop');
  const frames = (await b.evaluate('window.__ui.game.loop.frame')) - frames0;
  const total = (profile.endTime - profile.startTime) / 1000;
  const dt = profile.timeDeltas;
  const self = new Map();
  profile.samples.forEach((id, i) => self.set(id, (self.get(id) ?? 0) + (dt[i] ?? 0) / 1000));
  const byFn = new Map();
  const byFile = new Map();
  for (const n of profile.nodes) {
    const ms = self.get(n.id) ?? 0;
    if (!ms) continue;
    const f = n.callFrame;
    const file = f.url.replace(/^.*\/(src|node_modules)\//, '$1/').replace(/\?.*$/, '') || `(${f.functionName})`;
    const key = `${f.functionName || '(anon)'} ${file}:${f.lineNumber + 1}`;
    byFn.set(key, (byFn.get(key) ?? 0) + ms);
    byFile.set(file, (byFile.get(file) ?? 0) + ms);
  }
  const top = (m, n) => [...m].sort((a, c) => c[1] - a[1]).slice(0, n);
  console.log(`\n${total.toFixed(0)} ms profiled, ${frames} frames (${(frames / (total / 1000)).toFixed(1)} fps); ms per frame of JS, by file:`);
  for (const [k, ms] of top(byFile, 28)) console.log(`${(ms / frames).toFixed(3).padStart(8)}  ${((ms / total) * 100).toFixed(1).padStart(5)}%  ${k}`);
  console.log('\nby function:');
  for (const [k, ms] of top(byFn, 45)) console.log(`${(ms / frames).toFixed(3).padStart(8)}  ${((ms / total) * 100).toFixed(1).padStart(5)}%  ${k}`);
  const state = await b.evaluate(`(() => { const s = window.__ui.game.scene.getScenes(true).find((s) => s.world); return s ? JSON.stringify({ t: s.world.time, enemies: s.world.enemies.length, shots: s.world.projectiles?.length, objects: s.children.list.length }) : 'no battle'; })()`);
  console.log('\nstate at end:', state, 'errors:', b.errors.length ? b.errors.slice(0, 3) : 'none');
} finally {
  await b.close();
  await game.close();
}
