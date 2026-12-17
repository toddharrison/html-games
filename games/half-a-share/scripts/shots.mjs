// Screenshots of the game in headless Chromium through `openBrowser` (the start of SPEC 13.6's tour): the hireling
// walked to places worth seeing on a few seeds, by the commands a player gives. Writes renders/shots/ (or the folder
// given); exits non-zero on a page error or where the drawing and the sim's light disagree.
//
//   npm run shots -w half-a-share [-- <folder>]

import { mkdirSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { createServer } from 'vite';
import { openBrowser, sleep } from '@html-games/sound/tools';

const root = resolve(import.meta.dirname, '..');
const out = resolve(process.argv[2] ?? resolve(root, 'renders/shots'));
mkdirSync(out, { recursive: true });

const server = await createServer({ root, logLevel: 'error', server: { port: 0, hmr: false, watch: null } });
await server.listen();
const url = server.resolvedUrls.local[0];
// SwiftShader gives the headless shell WebGL2 without a GPU.
const b = await openBrowser({ width: 1280, height: 800, name: 'half-a-share-shots', args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
let failed = false;

/** Walk the hireling to a tile (or as near as they can get) and settle the picture. */
const walkTo = (expr) => `(() => {
  const h = window.halfShare; const s = h.state(); const l = s.level; const p = ${expr};
  if (h.send({ c: 'goto', x: p.x, y: p.y })) h.advance(400);
  h.still(true);
  const b = s.bodies[s.hireling.body];
  return [b.x, b.y, p.x, p.y].join(' ');
})()`;
/** The walkable tile nearest a wanted one. */
const near = (want) => `(() => { const q = ${want}; let best = null; let bd = 1e9;
  for (let i = 0; i < l.kind.length; i++) { const x = i % l.w, y = Math.floor(i / l.w);
    if (![1, 2, 4, 9].includes(l.kind[i]) || (l.detail[i] & 4)) continue;
    const d = (x - q.x) ** 2 + (y - q.y) ** 2; if (d < bd) { bd = d; best = { x, y }; } }
  return best; })()`;

const PLACES = [
  ['mouth', '({ x: l.mouth.x + 3, y: l.mouth.y })'],
  ['gallery', near('({ x: Math.floor(l.breakthrough.x / 2), y: l.mouth.y })')],
  ['breakthrough', near('({ x: l.breakthrough.x - 1, y: l.breakthrough.y })')],
  ['pool', near('l.chamber')],
  ['crystal', 'l.crystalFront'],
];

try {
  for (const seed of ['7', '42', '1234']) {
    await b.goto(`${url}?seed=${seed}`);
    await b.waitFor('window.halfShare && true');
    for (const [name, at] of PLACES) {
      const where = await b.evaluate(walkTo(at));
      await sleep(80);
      writeFileSync(resolve(out, `${seed}-${name}.png`), await b.screenshot());
      const r = await b.evaluate('window.halfShare.check()');
      if (r.mismatches.length) failed = true;
      console.log(`${seed} ${name}: at ${where}; ${r.checked - r.mismatches.length}/${r.checked} tiles agree${r.mismatches.length ? ` (first: ${JSON.stringify(r.mismatches.slice(0, 5))})` : ''}`);
    }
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
