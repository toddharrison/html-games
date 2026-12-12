// The tour (SPEC 18.10): drives the real page in headless Chromium at 1366x768 and saves a screenshot of each
// thing the build shows to renders/tour/: the grant application and its rejection, the whole island by day and by
// night, each room zoomed in, the scientist on a ladder; the bench: the benchtop open and empty, a ray arranged and
// flowing, the case closed (the lid on), a device of two cores in hand and its pairing's page, the workbench's paper,
// an emitter set down and on, two barrels fired; the console sheet, the device mounted in the chamber, a trial's
// result, the test gone wrong, the notebook's pages (a device's with a feed line); the device in hand and its tag, a
// cell changed by a ray, a cage tag, a fight, the applicant hurt and down, the ending and its file copy, the player as
// a rat, the applicant stooped at the bench, and the dev panel. Every shot after the form starts from a jump-to scene (src/tools/scenes.ts, the dev
// server's `?scene=`), reached by real commands; the tour itself only moves the view, opens papers and tags, holds
// the animations, and presses the dev panel's key (`window.rmv` and the page's DOM hooks), never writing state.
// Exits non-zero on any page error. A smoke test as much as a picture book.
//
//   npm run tour -w results-may-vary
//   TOUR_SEED sets the reference number typed on the form and the seed of every scene that needs nothing of a seed
//   (1001 by default); a pinned scene plays on its pin.

import { mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { createServer } from 'vite';
import { openBrowser, sleep } from '@html-games/sound/tools';
import { SCENES } from '../src/tools/scenes.ts';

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
/** The scenes that play on their pin, whatever seed the tour was given. */
const pinned = new Set(SCENES.filter((x) => x.pin).map((x) => x.name));
/** Open a jump-to scene (on the tour's seed, or its pin), animations held, and wait for the run. */
const scene = async (name) => {
  const seed = pinned.has(name) ? '' : `&seed=${encodeURIComponent(SEED)}`;
  await b.goto(`${base}?scene=${name}${seed}&still=1`);
  await b.waitFor('!!window.rmv', 30000);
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

  // --- The bench: open and empty, a ray arranged, the lid on, two cores, an emitter, two barrels -----------------------
  await scene('bench');
  await present('.benchtop', 'the benchtop');
  await shot('bench-open');

  await scene('arranged');
  await present('.benchtop', 'the benchtop');
  await shot('bench-arranged');
  // C closes the case: the lid comes down (380 ms) and rests (900 ms) before the bench goes away.
  await b.evaluate(`(window.dispatchEvent(new KeyboardEvent('keydown', { code: 'KeyC', key: 'c', bubbles: true })), true)`);
  await sleep(150);
  await shot('bench-closed');

  await scene('two');
  await present('[data-tag="hand"]', "the hand's tag");
  await shot('two-cores');
  await rmv(`paper('workbench')`);
  await present('[data-paper="workbench"]', "the workbench's paper");
  await shot('workbench-sheet');
  const pairing = await state(`s.known.kinds.find((k) => k.role === 'pairing').kind`);
  await rmv(`paper('notebook', ${JSON.stringify(`kind:${pairing}`)})`);
  await present(`[data-paper="notebook"] [data-page="kind:${pairing}"]`, "the pairing's page");
  await shot('notebook-pairing');

  await scene('emitter');
  // A few ticks on (paused, the clock run by hand), so the pulse's rings have swelled out from the dish.
  await rmv('advance(8)');
  await shot('emitter-on');

  await scene('beams');
  await shot('beams');

  // --- The hook: the console, a trial, the test gone wrong ---------------------------------------------------------
  await scene('ready');
  await present('[data-paper="console"]', 'the console sheet');
  await shot('console-ready');
  await rmv('paper(null)');
  await shot('mounted');

  await scene('result');
  await present('[data-paper="console"]', 'the console sheet');
  await shot('result-sheet');
  await rmv('paper(null)');
  await shot('result-chamber');

  await scene('wrong');
  await shot('wrong');

  // --- The notebook: Method, a page with tallies (the fed inlet's), an inked page, a device part legible (its feed line) ---
  await scene('notebook');
  const pages = await state(`(() => {
    const k = s.known.kinds;
    const inked = k.filter((p) => p.ink).map((p) => p.kind);
    const tallied = k.find((p) => !p.ink && p.tallies.length > 0);
    const device = s.known.devices.find((d) => d.parts.some((x) => inked.includes(x)) && !d.parts.every((x) => inked.includes(x)));
    // A feed's tallies are on its core kind's page (feed:<kind>:<energy>).
    const page = tallied && (tallied.role === 'feed' ? tallied.kind.split(':')[1] : tallied.kind);
    return { tallied: page, inked: inked[0], device: device && device.n };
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

  // --- The hand, cells, and cage tags ----------------------------------------------------------------------------
  await scene('hand');
  await present('[data-tag="hand"]', "the hand's tag");
  await shot('hand-tag');

  await scene('cells');
  await shot('cell-changed');

  await scene('tags');
  const tried = await state(`s.bodies.find((b) => b.place === 'rack' && b.mass > 300).id`);
  await rmv(`tag(${tried})`);
  await present('[data-tag="cage"]', 'the cage tag');
  await shot('cage-tag');

  // --- Harm: a fight (the applicant hurt by its first blow), the applicant down, the ending -----------------------
  await scene('fight');
  await shot('fight');

  await scene('down');
  await shot('scientist-down');

  await scene('ending');
  await shot('ending-hold');
  // The file copy drops after the page's 3-second hold.
  if (await b.waitFor(`!!document.querySelector('[data-paper="ending"]')`, 10000).catch(() => false)) await shot('ending-sheet');
  else missing.push('the ending\'s file copy: no [data-paper="ending"]');

  // --- Minds and size: the player as a rat, the applicant grown and stooped at the bench ---------------------------
  await scene('rat');
  await shot('rat');

  await scene('stoop');
  await shot('stooped');

  // --- The dev panel, on backquote ---------------------------------------------------------------------------------
  await scene('start');
  await b.evaluate(`(document.body.dispatchEvent(new KeyboardEvent('keydown', { code: 'Backquote', key: '\`', bubbles: true })), true)`);
  if (await present('[data-dev-panel]', 'the dev panel')) await shot('dev-panel');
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
