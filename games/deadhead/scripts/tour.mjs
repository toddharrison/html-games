// A tour (SPEC 17.6): drives the real page in headless Chromium through the lender's application, the
// generation screen, the chart, the gazetteer, the logbook, and the first flight (walk, the helm's menu,
// casting off, lapse, the fault seen from a zoomed view, the repair, docking), then the ship builder on each
// ship, and saves a screenshot of each step to renders/tour/. Exits non-zero if the page threw. A smoke test
// as much as a picture book.
//
//   npm run tour [-- --out dir]      (TOUR_W and TOUR_H set the window, 1366x768 by default; TOUR_SEED the sector)

import { mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { createServer } from 'vite';
import { openBrowser, sleep } from '@html-games/sound/tools';

const root = resolve(import.meta.dirname, '..');
const args = process.argv.slice(2);
const outAt = args.indexOf('--out');
const outDir = resolve(root, outAt >= 0 ? args[outAt + 1] : 'renders/tour');
rmSync(outDir, { recursive: true, force: true });
mkdirSync(outDir, { recursive: true });

const server = await createServer({ root, logLevel: 'error', server: { port: 0 } });
await server.listen();
const base = server.resolvedUrls.local[0];
const width = Number(process.env.TOUR_W ?? 1366);
const height = Number(process.env.TOUR_H ?? 768);
const b = await openBrowser({ width, height, name: 'deadhead' });
let n = 0;
const shot = async (name) => {
  await sleep(250);
  const file = join(outDir, `${String(++n).padStart(2, '0')}-${name}.png`);
  writeFileSync(file, await b.screenshot());
  console.log(file);
};
const state = (expr) => b.evaluate(`(() => { const s = window.deadhead.state(); return ${expr}; })()`);
/** Move the mouse to a tile, and click it if asked. */
const at = async (deck, x, y, click = true) => {
  await b.evaluate(`(() => {
    const p = window.deadhead.tile(${deck}, ${x}, ${y});
    const c = document.querySelector('.centre canvas');
    c.dispatchEvent(new MouseEvent('mousemove', { clientX: p.x, clientY: p.y, bubbles: true }));
    if (${click}) c.dispatchEvent(new MouseEvent('click', { clientX: p.x, clientY: p.y, bubbles: true }));
  })()`);
};
const menu = (text) =>
  b.evaluate(`[...document.querySelectorAll('.menu button')].find((x) => x.textContent.startsWith(${JSON.stringify(text)})).click()`);
const button = (cls) => b.evaluate(`document.querySelector('.top button.${cls}').click()`);
/** Zoom the deck view at a tile by wheel notches (negative zooms in). */
const wheel = async (deck, x, y, notches) => {
  await b.evaluate(`(() => {
    const p = window.deadhead.tile(${deck}, ${x}, ${y});
    const c = document.querySelector('.centre canvas');
    for (let i = 0; i < ${Math.abs(notches)}; i++) c.dispatchEvent(new WheelEvent('wheel', { clientX: p.x, clientY: p.y, deltaY: ${notches < 0 ? -100 : 100}, deltaMode: 0, bubbles: true, cancelable: true }));
  })()`);
};
const key = (k) => b.evaluate(`window.dispatchEvent(new KeyboardEvent('keydown', { key: ${JSON.stringify(k)}, bubbles: true }))`);
const seed = process.env.TOUR_SEED ?? 'tour-1';
const SHIPS = ['dray', 'whippet', 'bullock'];

try {
  await b.goto(base);
  await b.waitFor('document.querySelector(".application") || window.deadhead');
  await b.evaluate("localStorage.removeItem('deadhead/run'); localStorage.removeItem('deadhead/settings')");
  await b.goto(base);
  // The lender's application (SPEC 4.5): a fixed reference so the tour sees the same sector each time.
  await b.waitFor('document.querySelector(".application")');
  await b.evaluate(`(() => { const i = document.querySelector('input.seed'); i.value = ${JSON.stringify(seed)}; i.dispatchEvent(new Event('input')); })()`);
  await shot('application');
  await b.evaluate("document.querySelector('.sign-here button.sign').click()");
  // The clerk looks it up (SPEC 5.2.8): part way, then skipped to the present.
  await b.waitFor('document.querySelector(".generating")');
  await sleep(3000);
  await shot('generating');
  await b.evaluate("[...document.querySelectorAll('.generating button')].find((x) => x.textContent.startsWith('Skip'))?.click()");
  await b.waitFor("!document.querySelector('.generating button.sign').hidden", 30000);
  await shot('present');
  await b.evaluate("document.querySelector('.generating button.sign').click()");
  await b.waitFor('window.deadhead && document.querySelector(".centre canvas")');
  await shot('start');
  // The camera (SPEC 18.2): in on the hold gallery, then Home fits every deck again.
  await wheel(0, 12, 17, -6);
  await shot('zoomed-gallery');
  await wheel(1, 15, 22, -4);
  await shot('zoomed-engine');
  await key('Home');
  // The chart, a system, the gazetteer, and the logbook at the desk (SPEC 5.8, 8.11).
  await button('map');
  await shot('map');
  await b.evaluate(`(() => {
    const s = window.deadhead.state().sector;
    const c = document.querySelector('.map-panel canvas');
    const r = c.getBoundingClientRect();
    const sc = Math.min(r.width / 1000, r.height / 700);
    const y = s.systems[s.places[s.start.port].system];
    const x = r.left + (r.width - 1000 * sc) / 2 + y.x * sc, yy = r.top + (r.height - 700 * sc) / 2 + y.y * sc;
    c.dispatchEvent(new MouseEvent('mousemove', { clientX: x, clientY: yy, bubbles: true }));
    c.dispatchEvent(new MouseEvent('click', { clientX: x, clientY: yy, bubbles: true }));
  })()`);
  await shot('map-system');
  await b.evaluate("document.querySelector('.map-panel button.close').click()");
  await button('almanac');
  await shot('gazetteer');
  await b.evaluate("[...document.querySelectorAll('.almanac .tab')][1].click()");
  await b.evaluate("document.querySelector('.almanac .index a')?.click()");
  await b.evaluate("document.querySelector('.almanac button.why')?.click()");
  await shot('government');
  await b.evaluate("document.querySelector('.almanac button.close').click()");
  await at(0, 9, 6);
  await menu('Read the logbook');
  await b.waitFor("!document.querySelector('.overlay.logbook').hidden", 30000);
  await shot('logbook');
  await b.evaluate("document.querySelector('.overlay.logbook button.close').click()");
  await at(0, 11, 3, false);
  await shot('hover-helm');
  await at(0, 11, 3);
  await shot('helm-menu');
  await menu('Cast off');
  await b.evaluate("document.querySelectorAll('.top button.speed')[2].click()");
  await sleep(1200);
  await shot('walking');
  await b.waitFor('window.deadhead.state().flight !== null', 30000);
  await shot('cast-off');
  await button('pace');
  await b.evaluate("document.querySelectorAll('.top button.speed')[2].click()");
  await b.waitFor('window.deadhead.state().alerts.length > 0', 120000);
  await shot('fault');
  // Zoomed in on the bridge, the trouble is off screen: marked at the edge; clicking the alert centres it.
  await wheel(0, 11, 3, -8);
  await shot('fault-offscreen');
  await b.evaluate("document.querySelector('.alerts .alert').click()");
  await shot('fault-centred');
  await key('Home');
  await at(1, 15, 24, false);
  await shot('hover-drive');
  await at(1, 15, 24);
  await shot('drive-menu');
  await menu('Repair');
  await button('pause');
  await b.waitFor("window.deadhead.state().people[0].task?.kind === 'repair' && window.deadhead.state().people[0].task.doing", 60000);
  await shot('repairing');
  await b.waitFor('window.deadhead.state().alerts.length === 0', 120000);
  await shot('repaired');
  await at(0, 11, 3);
  await menu('Take the helm');
  await b.waitFor("window.deadhead.state().people[0].task?.kind === 'man' && window.deadhead.state().people[0].task.doing", 60000);
  await button('pace');
  await b.waitFor('window.deadhead.state().flight === null', 120000);
  await shot('docked');
  // Docking autosaved: a reload resumes the run where it was.
  await b.goto(base);
  await b.waitFor('window.deadhead');
  await shot('resumed');
  const where = await state('s.ship.docked');
  console.log(`docked at ${where}; ${await state('s.log.length')} log lines; save: ${(await b.evaluate("localStorage.getItem('deadhead/run')?.length ?? 0"))} chars`);
  // The ship builder (SPEC 8.12), dev server only: each ship, with its checks.
  for (const ship of SHIPS) {
    await b.goto(`${base}builder.html?ship=${ship}`);
    await b.waitFor(`window.builder && window.builder.data().id === ${JSON.stringify(ship)}`, 30000);
    await shot(`builder-${ship}`);
    console.log(`builder ${ship}: ${await b.evaluate('window.builder.problems().length')} problems`);
  }
  await b.evaluate("[...document.querySelectorAll('.tools-row button')].find((x) => x.dataset.tool === 'fixtures').click()");
  await shot('builder-fixtures');
} finally {
  await b.close();
  await server.close();
}
if (b.errors.length > 0) {
  console.error('page errors:\n' + b.errors.join('\n'));
  process.exit(1);
}
