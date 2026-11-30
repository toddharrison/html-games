// A tour of M0 (SPEC 17.6): drives the real page in headless Chromium through the first flight (walk,
// the helm's menu, casting off, lapse, the fault, the repair, docking) and saves a screenshot of each step
// to renders/tour/. Exits non-zero if the page threw. A smoke test as much as a picture book.
//
//   npm run tour [-- --out dir]      (TOUR_W and TOUR_H set the window, 1366x768 by default)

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

try {
  await b.goto(base);
  await b.waitFor('window.deadhead && document.querySelector(".centre canvas")');
  await b.evaluate("localStorage.removeItem('deadhead/run')");
  await b.goto(base);
  await b.waitFor('window.deadhead');
  await shot('start');
  await at(0, 7, 3, false);
  await shot('hover-helm');
  await at(0, 7, 3);
  await shot('helm-menu');
  await menu('Cast off');
  await b.evaluate("document.querySelectorAll('.top button.speed')[2].click()");
  await sleep(1200);
  await shot('walking');
  await b.waitFor('window.deadhead.state().flight !== null', 30000);
  await shot('cast-off');
  await button('pace');
  await b.evaluate("document.querySelectorAll('.top button.speed')[2].click()");
  await b.waitFor('window.deadhead.state().alerts.length > 0', 30000);
  await shot('fault');
  await at(1, 6, 34, false);
  await shot('hover-drive');
  await at(1, 6, 34);
  await shot('drive-menu');
  await menu('Repair');
  await button('pause');
  await b.waitFor("window.deadhead.state().people[0].task?.kind === 'repair' && window.deadhead.state().people[0].task.doing", 60000);
  await shot('repairing');
  await b.waitFor('window.deadhead.state().alerts.length === 0', 120000);
  await shot('repaired');
  await at(0, 7, 3);
  await menu('Take the helm');
  await b.waitFor("window.deadhead.state().people[0].task?.kind === 'man' && window.deadhead.state().people[0].task.doing", 60000);
  await button('pace');
  await b.waitFor('window.deadhead.state().flight === null', 60000);
  await shot('docked');
  // Docking autosaved: a reload resumes the run where it was.
  await b.goto(base);
  await b.waitFor('window.deadhead');
  await shot('resumed');
  const where = await state('s.ship.docked');
  console.log(`docked at ${where}; ${await state('s.log.length')} log lines; save: ${(await b.evaluate("localStorage.getItem('deadhead/run')?.length ?? 0"))} chars`);
} finally {
  await b.close();
  await server.close();
}
if (b.errors.length > 0) {
  console.error('page errors:\n' + b.errors.join('\n'));
  process.exit(1);
}
