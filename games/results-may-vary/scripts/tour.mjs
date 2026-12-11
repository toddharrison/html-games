// The tour (SPEC 18.10): drives the real page in headless Chromium at 1366x768 and saves a screenshot of each
// thing the early look shows to renders/tour/: the grant application and its rejection, the whole island by day
// and by night, each room zoomed in, the scientist on a ladder, the workbench and console sheets, a trial's result,
// the test gone wrong, and the notebook's pages. Every shot after the form starts from a jump-to scene
// (src/tools/scenes.ts, the dev server's `?scene=`), reached by real commands; the tour itself only moves the
// view, opens papers, and holds the animations (`window.rmv`), never writing state. Exits non-zero on any page
// error. A smoke test as much as a picture book.
//
//   npm run tour -w results-may-vary
//   TOUR_SEED sets the reference number every scene is played on (1001 by default).

import { mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { createServer } from 'vite';
import { openBrowser, sleep } from '@html-games/sound/tools';

const root = resolve(import.meta.dirname, '..');
const outDir = resolve(root, 'renders/tour');
const SEED = process.env.TOUR_SEED ?? '1001';
const t0 = Date.now();

rmSync(outDir, { recursive: true, force: true });
mkdirSync(outDir, { recursive: true });

// No hot reload and no file watching: another hand's edit to the source mid-run must not reload the page.
const server = await createServer({ root, logLevel: 'error', server: { port: 0, hmr: false, watch: null } });
await server.listen();
const base = server.resolvedUrls.local[0];
const b = await openBrowser({ width: 1366, height: 768, name: 'rmv-tour' });

let n = 0;
const shots = [];
/** What the tour found missing (a paper not drawn yet): said at the end, not an error. */
const missing = [];
const pad = (x) => String(x).padStart(2, '0');

/** Wait for this many animation frames: a frame drawn after the last change, and the zoomed tiles painted. */
const frames = (count) => b.evaluate(`new Promise((done) => { let k = ${count}; const f = () => (--k <= 0 ? done(true) : requestAnimationFrame(f)); requestAnimationFrame(f); })`);
const shot = async (name) => {
  await frames(20);
  const file = join(outDir, `${pad(++n)}-${name}.png`);
  writeFileSync(file, await b.screenshot());
  shots.push(file);
  console.log(file);
};
const state = (expr) => b.evaluate(`(() => { const s = window.rmv.state(); return ${expr}; })()`);
const rmv = (call) => b.evaluate(`(window.rmv.${call}, true)`);
/** Is this element on the page within a few seconds? Notes it as missing if not. */
const present = async (selector, what) => {
  const ok = await b.waitFor(`!!document.querySelector(${JSON.stringify(selector)})`, 3000).catch(() => false);
  if (!ok) missing.push(`${what}: no ${selector}`);
  return ok;
};
const click = (selector) => b.evaluate(`(document.querySelector(${JSON.stringify(selector)}).click(), true)`);
/** Open a jump-to scene on the tour's seed, animations held, and wait for the run. */
const scene = async (name) => {
  await b.goto(`${base}?scene=${name}&seed=${encodeURIComponent(SEED)}&still=1`);
  await b.waitFor('!!window.rmv', 30000);
  const seed = await state('s.setup.seed');
  if (seed !== SEED) console.log(`scene ${name}: played on ${seed}, the first seed from ${SEED} that suits it`);
};

try {
  // --- The grant application -------------------------------------------------------------------------------------
  await b.goto(base);
  await b.waitFor(`!!document.querySelector('[data-paper="form"]') || !!window.rmv`, 30000);
  if (await present('[data-paper="form"]', 'the form')) {
    // The reference number typed as a player would (the applicant left blank: a name is generated).
    await b.evaluate(`(() => { const e = document.querySelector('[data-field="reference"]'); e.value = ${JSON.stringify(SEED)}; e.dispatchEvent(new Event('input', { bubbles: true })); return true; })()`);
    await shot('form');
    await click('[data-act="submit"]');
    if (await present('[data-paper="rejected"]', 'the rejected form')) {
      await shot('rejected');
      await click('[data-act="proceed"]');
      await b.waitFor('!!window.rmv', 30000);
      const seed = await state('s.setup.seed');
      if (seed !== SEED) throw new Error(`the form started a run on ${seed}, not the reference number typed (${SEED})`);
    }
  }

  // --- The island, and each room zoomed in ------------------------------------------------------------------------
  await scene('start');
  await rmv(`view('fit')`);
  await shot('island-day');
  const rooms = await state('s.rooms.map((r) => ({ kind: r.kind, x: r.x, y: r.y, w: r.w, h: r.h }))');
  const seen = {};
  for (const r of rooms) {
    seen[r.kind] = (seen[r.kind] ?? 0) + 1;
    await rmv(`view({ cx: ${r.x + r.w / 2}, cy: ${r.y + r.h / 2}, ppc: 32 })`);
    await shot(`room-${r.kind}${seen[r.kind] > 1 ? seen[r.kind] : ''}`);
  }

  await scene('night');
  await shot('island-night');

  await scene('ladder');
  await shot('ladder');

  // --- The hook: the sheets, a trial, the test gone wrong ---------------------------------------------------------
  await scene('bench');
  await present('[data-paper="workbench"]', 'the workbench sheet');
  await shot('workbench-sheet');

  await scene('ready');
  await present('[data-paper="console"]', 'the console sheet');
  await shot('console-ready');

  await scene('result');
  await present('[data-paper="console"]', 'the console sheet');
  await shot('result-sheet');
  await rmv('paper(null)');
  await shot('result-chamber');

  await scene('wrong');
  await shot('wrong');

  // --- The notebook: Method, a page with tallies, an inked page, a device part legible -----------------------------
  await scene('notebook');
  const pages = await state(`(() => {
    const k = s.known.kinds;
    const inked = k.filter((p) => p.ink).map((p) => p.kind);
    const tallied = k.find((p) => !p.ink && p.tallies.length > 0);
    const device = s.known.devices.find((d) => d.parts.some((x) => inked.includes(x)) && !d.parts.every((x) => inked.includes(x)));
    return { tallied: tallied && tallied.kind, inked: inked[0], device: device && device.n };
  })()`);
  for (const [name, page] of [
    ['notebook-method', 'method'],
    ['notebook-tallies', `kind:${pages.tallied}`],
    ['notebook-inked', `kind:${pages.inked}`],
    ['notebook-device', `device:${pages.device}`],
  ]) {
    await rmv(`paper('notebook', ${JSON.stringify(page)})`);
    await present(`[data-paper="notebook"] [data-page="${page}"]`, `the notebook's ${page} page`);
    await shot(name);
  }
} catch (e) {
  b.errors.push(`the tour: ${e instanceof Error ? e.message : e}`);
} finally {
  await b.close();
  await server.close();
}

console.log(`${shots.length} shots in ${((Date.now() - t0) / 1000).toFixed(1)} s, seed ${SEED}, in ${outDir}`);
for (const m of missing) console.log(`not drawn yet: ${m}`);
if (b.errors.length > 0) {
  console.error(`page errors:\n${b.errors.join('\n')}`);
  process.exit(1);
}
