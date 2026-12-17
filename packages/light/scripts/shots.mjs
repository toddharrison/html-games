// Screenshots of the light demo (demo/), and the agreement check, in headless Chromium through `openBrowser`:
// the gallery by torch, the figures' shadows, the bend (the glow round the corner), the chamber by torch, lantern,
// hooded lantern (the glow-worms), and bullseye, by the crystal, in fog, smoke, and gas, candles left behind, and no
// light at all. Each shot also checks
// that the drawing and the sim's field agree at every tile centre on screen. Writes renders/shots/; exits non-zero
// on a page error, no WebGL2, or a disagreement.
//
//   npm run shots -w @html-games/light

import { mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { createServer } from 'vite';
import { openBrowser, sleep } from '@html-games/sound/tools';

const root = resolve(import.meta.dirname, '..');
const out = resolve(root, 'renders/shots');
rmSync(out, { recursive: true, force: true });
mkdirSync(out, { recursive: true });

const server = await createServer({ root: resolve(root, 'demo'), logLevel: 'error', server: { port: 0, hmr: false, watch: null } });
await server.listen();
const url = server.resolvedUrls.local[0];
// SwiftShader gives the headless shell WebGL2 without a GPU.
const b = await openBrowser({ width: 1180, height: 800, name: 'light-shots', args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
let failed = false;
try {
  await b.goto(url);
  await b.waitFor('window.lightDemo && true');
  const ready = await b.evaluate('window.lightDemo.ready');
  if (!ready) throw new Error('no WebGL2 in the headless browser');
  console.log(`float target: ${await b.evaluate('window.lightDemo.float')}`);
  await b.evaluate('window.lightDemo.hold(true)');
  const shots = [
    ['gallery-torch', { hx: 4, hy: 8, mode: 'torch' }],
    ['gallery-shadows', { hx: 13, hy: 9, mode: 'torch' }],
    ['bend-glow', { hx: 24, hy: 8, mode: 'torch' }],
    ['bend-inside', { hx: 30, hy: 15, mode: 'lantern' }],
    ['chamber-torch', { hx: 42, hy: 21, mode: 'torch' }],
    ['chamber-hooded', { hx: 42, hy: 20, mode: 'hooded' }],
    ['chamber-bullseye', { hx: 36, hy: 21, mode: 'bullseye', mouse: [900, 420] }],
    ['pool-lantern', { hx: 44, hy: 23, mode: 'lantern' }],
    ['crystal', { hx: 52, hy: 21, mode: 'torch' }],
    ['fog-bullseye', { hx: 36, hy: 21, mode: 'bullseye', mouse: [900, 420], air: 'fog' }],
    ['smoke-torch', { hx: 39, hy: 22, mode: 'torch', air: 'smoke' }],
    ['gas-lantern', { hx: 39, hy: 22, mode: 'lantern', air: 'gas' }],
    ['candles', { hx: 30, hy: 20, mode: 'none', candles: [[15, 8], [29, 10], [33, 20]], air: 'clear' }],
    ['dark', { hx: 42, hy: 21, mode: 'none', candles: [] }],
  ];
  for (const [name, set] of shots) {
    await b.evaluate(`window.lightDemo.set(${JSON.stringify(set)})`);
    await sleep(80);
    writeFileSync(resolve(out, `${name}.png`), await b.screenshot());
    const r = await b.evaluate('window.lightDemo.check()');
    await b.evaluate(`window.lightDemo.set({})`);
    const ok = r.mismatches.length === 0;
    if (!ok) failed = true;
    console.log(`${ok ? 'ok  ' : 'FAIL'} ${name}: ${r.checked - r.mismatches.length}/${r.checked} tiles agree${ok ? '' : ` (first: ${JSON.stringify(r.mismatches.slice(0, 5))})`}`);
  }
  if (b.errors.length) {
    failed = true;
    console.log('page errors:\n' + b.errors.join('\n'));
  }
} finally {
  await b.close();
  await server.close();
}
console.log(`shots in ${out}`);
process.exit(failed ? 1 : 0);
