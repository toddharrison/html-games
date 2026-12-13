// The save, checked in the browser (SPEC 4.6, 4.7; M0's Acceptance 5): a run started from the grant application
// as a player would, played a little, paused (the pause saves; the check waits until the slot holds that tick),
// the page reloaded, and the run back at the same tick and hash, paused (the tick doesn't move). Then, through the
// dev panel (backquote): components into the cabinet, the laws revealed (a screenshot of the panel over the run),
// and the scientist's harm set to 100; the ending's file copy shows, the slot and the closing copy are empty, and a
// reload opens the form. Then a second run from the form, withdrawn from the notebook's inside cover: the same.
// Copy replay is taken from the panel on the clean run and on the cheated one, for `npm run replay`.
//
// Everything by keys, clicks on the page's controls, and `window.rmv`'s hooks; never `setState`. A Vite dev server
// on a free port (no hot reload, no file watching), the browser through `openBrowser`. Writes renders/check/:
// run.txt (what is printed), panel.png, replay-clean.json, replay-cheated.json. Exits 1 if any check fails or the
// page threw.
//
//   npm run check:save -w results-may-vary
//   CHECK_SEED sets the reference number typed on the form (310577 by default).

import { mkdirSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { openBrowser, sleep } from '@html-games/sound/tools';
import { createServer } from 'vite';

const root = resolve(import.meta.dirname, '..');
const outDir = resolve(root, 'renders/check');
const SEED = process.env.CHECK_SEED ?? '310577';
mkdirSync(outDir, { recursive: true });

const printed = [];
const log = (line) => {
  console.log(line);
  printed.push(line);
};
const failed = [];
/** A check: said either way, and counted if it fails. */
const expect = (ok, what) => {
  log(`${ok ? 'ok  ' : 'FAIL'} ${what}`);
  if (!ok) failed.push(what);
};

const server = await createServer({ root, logLevel: 'error', server: { port: 0, hmr: false, watch: null } });
await server.listen();
const base = server.resolvedUrls.local[0];
const b = await openBrowser({ width: 1366, height: 768, name: 'rmv-check-save' });

const js = (v) => JSON.stringify(v);
const state = (expr) => b.evaluate(`(() => { const s = window.rmv.state(); return ${expr}; })()`);
const rmv = (call) => b.evaluate(`(window.rmv.${call}, true)`);
const hash = () => b.evaluate('window.rmv.hash()');
const click = (sel) => b.evaluate(`(document.querySelector(${js(sel)}).click(), true)`);
const text = (sel) => b.evaluate(`document.querySelector(${js(sel)})?.innerText ?? null`);
const has = (sel) => b.evaluate(`!!document.querySelector(${js(sel)})`);
/** Choose an option of one of the panel's selects, or type in its box, as a hand would. */
const choose = (dev, value) =>
  b.evaluate(`(() => { const e = document.querySelector('[data-dev-panel] [data-dev=${js(dev)}]'); e.value = ${js(String(value))}; e.dispatchEvent(new Event('change')); return e.value; })()`);
const panel = (dev) => click(`[data-dev-panel] [data-dev=${js(dev)}]`);
const panelOpen = () => b.evaluate(`!!document.querySelector('[data-dev-panel]') && !document.querySelector('[data-dev-panel]').hidden`);
const frames = (n) => b.evaluate(`new Promise((done) => { let k = ${n}; const f = () => (--k <= 0 ? done(true) : requestAnimationFrame(f)); requestAnimationFrame(f); })`);
/** The slot's save text, or null, read straight from IndexedDB; and the closing copy in localStorage. */
const slot = () =>
  b.evaluate(`new Promise((ok) => { const r = indexedDB.open('results-may-vary', 1); r.onupgradeneeded = () => r.result.createObjectStore('saves'); r.onsuccess = () => { const db = r.result; const g = db.transaction('saves').objectStore('saves').get('run'); g.onsuccess = () => { db.close(); ok(g.result ?? null); }; }; })`);
const closingCopy = () => b.evaluate(`localStorage.getItem('results-may-vary/closing')`);
const savedTick = async () => {
  const t = await slot();
  return t === null ? null : JSON.parse(t).state.tick;
};
const clock = (tick) => {
  const inDay = tick % 7200;
  return `day ${1 + Math.floor(tick / 7200)}, ${String((6 + Math.floor(inDay / 300)) % 24).padStart(2, '0')}:${String(Math.floor(((inDay % 300) * 60) / 300)).padStart(2, '0')}`;
};

/** The grant application filled in, submitted, and proceeded with; the opening camera move landed by a key. */
const fromTheForm = async () => {
  await b.waitFor(`!!document.querySelector('[data-paper="form"]')`, 30000);
  await b.evaluate(`(() => { const e = document.querySelector('[data-field="reference"]'); e.value = ${js(SEED)}; e.dispatchEvent(new Event('input', { bubbles: true })); return true; })()`);
  await click('[data-act="submit"]');
  await b.waitFor(`!!document.querySelector('[data-act="proceed"]')`, 10000);
  await click('[data-act="proceed"]');
  await b.waitFor('!!window.rmv', 30000);
  await sleep(300);
  await b.key('Escape');
  await sleep(200);
};
/** Walk to the workbench and work it, as a click on it would, and let the run go on a little. */
const play = async (ms) => {
  const wb = await state(`s.fixtures.find((f) => f.kind === 'workbench')`);
  await rmv(`send({ c: 'goto', x: ${wb.use.x}, y: ${wb.use.y}, use: ${wb.id} })`);
  await sleep(ms);
};
/** The ending: its file copy shown, the slot and the closing copy empty, and a reload opening the form. */
const ended = async (kind, stamp) => {
  const end = await state('s.ending');
  expect(end?.kind === kind, `the run ended ${kind}: ${js(end)}`);
  await b.waitFor(`!!document.querySelector('[data-paper="ending"]')`, 8000);
  const sheet = (await text('[data-paper="ending"]')) ?? '';
  log(`the sheet:\n${sheet.split('\n').filter((l) => l.trim()).map((l) => `    ${l.trim()}`).join('\n')}`);
  expect(sheet.includes(stamp), `the sheet is stamped ${stamp}`);
  const saved = await slot();
  const closing = await closingCopy();
  expect(saved === null && closing === null, `the save is gone: slot ${saved === null ? 'empty' : 'holds a run'}, closing copy ${closing === null ? 'none' : 'present'}`);
  await b.goto(base);
  await b.waitFor(`!!document.querySelector('[data-paper="form"]') || !!window.rmv`, 30000);
  expect((await has('[data-paper="form"]')) && !(await b.evaluate('!!window.rmv')), 'reloaded after the ending: the form, no run');
};
/** Copy replay from the panel (it is open), into a file. */
const copyReplay = async (name) => {
  await panel('copy');
  await b.waitFor(`document.querySelector('[data-dev-panel] [data-dev="replay"]').value.length > 0`, 5000);
  const textOf = await b.evaluate(`document.querySelector('[data-dev-panel] [data-dev="replay"]').value`);
  const file = resolve(outDir, name);
  writeFileSync(file, textOf);
  const r = JSON.parse(textOf);
  log(`Copy replay: ${file} (tick ${r.ticks}, hash ${r.hash}, ${r.record.length} commands, ${r.devTouched ? `dev-touched, ${r.cheats.length} cheats` : 'clean'})`);
};

try {
  // --- A run from the form, played, paused, reloaded ----------------------------------------------------------------
  await b.goto(base);
  await fromTheForm();
  const seed = await state('s.setup.seed');
  expect(seed === SEED, `the run started from the form on the reference number typed: ${seed}`);
  await play(2500);
  await b.key('Space');
  await sleep(200);
  const tick = await state('s.tick');
  await b.waitFor(`new Promise((ok) => { const r = indexedDB.open('results-may-vary', 1); r.onsuccess = () => { const g = r.result.transaction('saves').objectStore('saves').get('run'); g.onsuccess = () => { r.result.close(); ok(g.result ? JSON.parse(g.result).state.tick === ${tick} : false); }; }; })`, 5000);
  const before = { tick, hash: await hash(), at: await state('s.scientist.at') };
  log(`played and paused: ${clock(before.tick)} (tick ${before.tick}), hash ${before.hash}, the slot at tick ${await savedTick()}`);
  await b.key('Backquote');
  expect(await panelOpen(), 'backquote opens the dev panel');
  await copyReplay('replay-clean.json');
  await b.key('Backquote');

  await b.goto(base);
  await b.waitFor('!!window.rmv', 30000);
  await sleep(300);
  const after = { tick: await state('s.tick'), hash: await hash(), form: await has('[data-paper="form"]') };
  await sleep(600);
  const still = await state('s.tick');
  log(`reloaded: ${clock(after.tick)} (tick ${after.tick}), hash ${after.hash}; 600 ms later tick ${still}; the form shown: ${after.form}`);
  expect(after.tick === before.tick && after.hash === before.hash, 'the run is back at the same tick and hash');
  expect(still === after.tick && (await text('.strip'))?.includes('Paused'), 'it is paused (the tick holds; the strip says so)');
  expect(!after.form, 'no form over the run');

  // --- The dev panel's cheats, and the scientist killed --------------------------------------------------------------
  await b.key('Space');
  await sleep(800);
  await b.key('Backquote');
  // The last kind of piece offered (the glass vials and battery packs come after the kinds).
  const kind = (await b.evaluate(`[...document.querySelectorAll('[data-dev-panel] [data-dev="kind"] option')].map((o) => o.value)`)).filter((k) => k !== 'vial' && k !== 'pack').at(-1);
  await choose('kind', kind);
  await panel('add');
  await panel('reveal');
  log(`cheats: two of ${kind} into the cabinet, the laws revealed: "${await text('[data-dev-panel] [data-dev="status"]')}", ${await text('[data-dev-panel] [data-dev="touched"]')}`);
  expect(await state(`s.hook.pieces.some((p) => p.kind === ${js(kind)} && p.device === null && !p.ruined)`), 'the kind is in the cabinet');
  await frames(10);
  writeFileSync(resolve(outDir, 'panel.png'), await b.screenshot());
  log(`shot ${resolve(outDir, 'panel.png')}`);
  await choose('body', 0);
  await choose('stat', 'harm');
  await choose('value', 100);
  await panel('set');
  log(`harm set to 100 on the applicant: "${await text('[data-dev-panel] [data-dev="status"]')}"; harm ${await state('s.bodies[0].harm')}`);
  await copyReplay('replay-cheated.json');
  await b.key('Backquote');
  await ended('killed', 'TERMINATED');

  // --- A second run from the form, withdrawn ------------------------------------------------------------------------
  await fromTheForm();
  await play(1200);
  expect((await savedTick()) !== null, `the second run is in the slot (tick ${await savedTick()})`);
  // At the workbench the benchtop came out (it takes every key): put away, nothing built.
  await rmv('bench(false)');
  await b.key('KeyN');
  await rmv(`paper('notebook', 'cover')`);
  await click('[data-act="withdraw"]');
  await b.waitFor(`!!document.querySelector('[data-act="withdraw-yes"]')`, 3000);
  await click('[data-act="withdraw-yes"]');
  await sleep(300);
  await ended('fled', 'WITHDRAWN');

  expect(b.errors.length === 0, `page errors: ${b.errors.length ? b.errors.join('\n') : 'none'}`);
} catch (e) {
  failed.push(String(e));
  log(`FAIL ${e?.stack ?? e}`);
} finally {
  await b.close();
  await server.close();
}
log(failed.length ? `\n${failed.length} check(s) failed` : '\nevery check passed');
writeFileSync(resolve(outDir, 'run.txt'), `${printed.join('\n')}\n`);
process.exit(failed.length ? 1 : 0);
