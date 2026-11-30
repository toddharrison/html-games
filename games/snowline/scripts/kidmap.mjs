// The kid's map (SPEC 6.4) screenshotted from the real game: at the start of a run and after a few days'
// exploring (teleports, a camp, some things learned); or, with --wet, the notebook after a few
// soakings (the diary and the map).
//
//   node scripts/kidmap.mjs [seed] [--wet]   -> renders/kidmap/1-start.png, 2-later.png (or wet-diary.png, wet-map.png)

import { mkdirSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { createServer } from 'vite';
import { DAY } from '../src/content/balance.ts';
import { openBrowser, sleep } from './browser.mjs';

const root = resolve(import.meta.dirname, '..');
const args = process.argv.slice(2);
const wetRun = args.includes('--wet');
const seed = args.find((a) => !a.startsWith('--')) ?? 'first-light';
mkdirSync(resolve(root, 'renders/kidmap'), { recursive: true });
const server = await createServer({ root, logLevel: 'error', server: { port: 0 } });
await server.listen();
const browser = await openBrowser({ width: 1000, height: 900 });
const key = (code) => browser.evaluate(`dispatchEvent(new KeyboardEvent('keydown', { code: '${code}' })); dispatchEvent(new KeyboardEvent('keyup', { code: '${code}' }))`);
const shot = async (name) => {
  // A thought or insight note stops the game and takes the keys: close any first.
  await browser.clearNotes();
  await key('KeyM');
  await sleep(300);
  await browser.evaluate("(() => { const b = document.querySelector('.map-switch'); if (b && !b.hidden && b.textContent.includes('kid')) b.click(); })()");
  await sleep(300);
  // The whole drawing (the page scrolls, so a screenshot shows only part of it).
  const url = await browser.evaluate("document.querySelector('.journal canvas.kid-map').toDataURL('image/png')");
  const out = resolve(root, `renders/kidmap/${name}.png`);
  writeFileSync(out, Buffer.from(String(url).split(',')[1], 'base64'));
  console.log(out);
  await browser.evaluate("dispatchEvent(new KeyboardEvent('keydown', { code: 'Escape' }))");
  await sleep(200);
};

/** The kid's map at the start, and a few days on. */
async function exploring() {
  await browser.goto(`${server.resolvedUrls.local[0]}?seed=${seed}&debug=1&ff=15:00`);
  await browser.waitFor("document.querySelector('.hud') && !document.querySelector('.hud').hidden && window.__snowline");
  await browser.evaluate("document.querySelector('.debug').hidden = true");
  await sleep(500);
  await shot('1-start');
  // A few days on: wander to the places the valley has, so they're seen and noticed.
  const spots = await browser.evaluate(`JSON.stringify((() => {
    const w = window.__snowline.world;
    const pts = [w.overhang.shelter, w.knoll, w.wreck, ...w.viewpoints, ...w.landmarks, ...w.patches.map((p) => p.center), w.sparkOutcrop];
    for (let i = 0; i < w.size * w.size; i++) if (w.feature[i] === 19) pts.push({ x: i % w.size, y: Math.floor(i / w.size) });
    return pts.map((p) => [p.x, p.y]);
  })())`);
  // Walked, not jumped: from place to place in short hops, so what's seen joins up as it would on foot.
  let [px, py] = JSON.parse(await browser.evaluate('JSON.stringify([window.__snowline.state.player.x, window.__snowline.state.player.y])'));
  for (const [x, y] of JSON.parse(spots)) {
    const hops = Math.max(1, Math.ceil(Math.hypot(x - px, y - py) / 5));
    for (let k = 1; k <= hops; k++) {
      await browser.evaluate(`window.__snowline.queue({ c: 'debug-teleport', x: ${Math.round(px + ((x - px) * k) / hops)}, y: ${Math.round(py + ((y - py) * k) / hops) + 2} })`);
      await sleep(40);
    }
    [px, py] = [x, y];
  }
  // Home: a camp by the overhang, a day count, and some of what tasting and looking taught.
  await browser.evaluate(`(() => {
    const s = window.__snowline.state, w = window.__snowline.world;
    s.builds.push({ kind: 'lean-to', x: w.overhang.shelter.x + 1, y: w.overhang.shelter.y + 1 });
    s.tick += ${DAY * 4};
    const safe = w.patches.find((p) => p.role === 'safe'), bad = w.patches.find((p) => p.role === 'lookalike');
    if (safe) s.known.facts.push({ key: 'plant:' + safe.thing, level: 'known', value: 'nourishing', how: 'eaten', tick: s.tick });
    if (bad) s.known.facts.push({ key: 'plant:' + bad.thing, level: 'known', value: 'sickening', how: 'tasted', tick: s.tick });
    s.memory['den-bear'] = 1;
    w.viewpoints.forEach((_, i) => (s.viewpoints[i] = true));
  })()`);
  const [hx, hy] = JSON.parse(await browser.evaluate('JSON.stringify([window.__snowline.world.overhang.shelter.x, window.__snowline.world.overhang.shelter.y + 2])'));
  await browser.evaluate(`window.__snowline.queue({ c: 'debug-teleport', x: ${hx}, y: ${hy} })`);
  await sleep(500);
  await shot('2-later');
}

/** The notebook after a few soakings: the diary, then the map. */
async function soaked() {
  await browser.goto(`${server.resolvedUrls.local[0]}?seed=${seed}&debug=1&ff=20:00`);
  await browser.waitFor("document.querySelector('.hud') && !document.querySelector('.hud').hidden && window.__snowline");
  await browser.evaluate("document.querySelector('.debug').hidden = true");
  await browser.evaluate(`(() => {
    const s = window.__snowline.state;
    Object.assign(s.memory, { 'notebook-damp': 70, 'notebook-soakings': 3, 'notebook-damage': 22, 'notebook-soaked-at': s.tick });
  })()`);
  await sleep(300);
  await browser.clearNotes();
  await key('KeyJ');
  await sleep(300);
  await browser.evaluate("[...document.querySelectorAll('.notebook .tabs button')].find((x) => x.textContent === 'Diary').click()");
  await sleep(300);
  const out = resolve(root, 'renders/kidmap/wet-diary.png');
  writeFileSync(out, await browser.screenshot());
  console.log(out);
  await key('Escape');
  await sleep(200);
  await shot('wet-map');
}

try {
  await (wetRun ? soaked() : exploring());
  if (browser.errors.length) {
    console.log(browser.errors.join('\n'));
    process.exitCode = 1;
  }
} finally {
  await browser.close();
  await server.close();
}
