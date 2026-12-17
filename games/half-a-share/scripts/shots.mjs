// Screenshots of the game in headless Chromium through `openBrowser` (the start of SPEC 13.6's tour): the hireling
// walked to places worth seeing on a few seeds, by the commands a player gives; then the flames on one seed (each
// height, the lantern's hood, wick, and hook, a candle left behind, two torches, guttering, the draught, the crystal
// after the light, the rings in shallow water), each with a close-up round the hireling. Writes renders/shots/ (or
// the folder given); exits non-zero on a page error or where the drawing and the sim's light disagree.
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
  if (h.send({ c: 'goto', x: p.x, y: p.y })) h.advance(400, true);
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

/**
 * The page's helpers for the flame shots: `act` gives a command as a player does once the hireling is free and plays
 * its turns out (throwing if it is refused), `walk` walks to a tile, `item` finds the hireling's thing of a kind.
 */
const HELPERS = `(() => {
  const h = window.halfShare; const s = h.state(); const l = s.level; const me = () => s.bodies[s.hireling.body];
  const free = () => { if (me().rest > 0 && !me().order) h.advance(60, true); };
  window.sh = {
    s, l, me,
    act(cmd) {
      free();
      if (!h.send(cmd)) throw new Error('refused: ' + JSON.stringify(cmd));
      h.advance(60, true);
    },
    walk(x, y) { free(); if (h.send({ c: 'goto', x, y })) h.advance(400, true); },
    item(kind) { return s.items.find((it) => it.kind === kind && it.at.on !== 'floor' && it.at.body === me().id); },
    near(q) { let best = null; let bd = 1e9;
      for (let i = 0; i < l.kind.length; i++) { const x = i % l.w, y = Math.floor(i / l.w);
        if (![1, 2, 9].includes(l.kind[i]) || (l.detail[i] & 4)) continue;
        const d = (x - q.x) ** 2 + (y - q.y) ** 2; if (d < bd) { bd = d; best = { x, y }; } }
      return best; },
  };
  return true;
})()`;

/** The flame shots, each from a fresh page on this seed: a name and what to do before it is taken (page code). */
const FLAME_SEED = '42';
const FLAME_SHOTS = [
  ['torch-carried', `const p = sh.near(sh.l.chamber); sh.walk(p.x, p.y);`],
  ['torch-high', `const p = sh.near(sh.l.chamber); sh.walk(p.x, p.y); sh.act({ c: 'raise', item: sh.item('torch').id });`],
  ['torch-low', `const p = sh.near(sh.l.chamber); sh.walk(p.x, p.y); sh.act({ c: 'lower', item: sh.item('torch').id });`],
  // The lantern alone: lit from the torch, the torch put out and away.
  ...[['lantern-open', ''], ['lantern-slit', `sh.act({ c: 'hood', item: lan.id, hood: 'slit' });`], ['lantern-down', `sh.act({ c: 'wick', item: lan.id, wick: 'down' });`], ['lantern-hook', `sh.act({ c: 'hang', item: lan.id });`]].map(([name, then]) => [
    name,
    `const p = sh.near(sh.l.chamber); sh.walk(p.x, p.y); const torch = sh.item('torch'); const lan = sh.item('lantern');
     sh.act({ c: 'draw', item: lan.id }); sh.act({ c: 'lightFrom', item: lan.id, from: torch.id });
     sh.act({ c: 'putOut', item: torch.id }); sh.act({ c: 'stow', hand: torch.at.hand }); ${then}`,
  ]),
  // A candle set down in a still, dark tube with no glow-worms near, seen from five tiles straight back along it with
  // the torch put out.
  ['candle-left', `const l = sh.l; const open = (x, y) => [1, 2].includes(l.kind[y * l.w + x]); let c = null; let v = null; let far = -1;
     for (let i = 0; i < l.kind.length; i++) { const x = i % l.w, y = Math.floor(i / l.w);
       if (!open(x, y) || sh.s.draught.strength[i] > 0) continue;
       let worms = false; for (let dy = -6; dy <= 6; dy++) for (let dx = -6; dx <= 6; dx++) { const j = (y + dy) * l.w + x + dx; if (j >= 0 && j < l.glow.length && l.glow[j]) worms = true; }
       if (worms) continue;
       for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
         let k = 1; while (k <= 5 && open(x + dx * k, y + dy * k)) k++;
         const d = Math.abs(x - l.chamber.x) + Math.abs(y - l.chamber.y);
         if (k > 5 && d > far) { far = d; c = { x, y }; v = { x: x + dx * 5, y: y + dy * 5 }; } } }
     sh.walk(c.x, c.y); const candle = sh.item('candle'); sh.act({ c: 'draw', item: candle.id });
     sh.act({ c: 'lightFrom', item: candle.id, from: sh.item('torch').id }); sh.act({ c: 'drop', hand: candle.at.hand });
     sh.walk(v.x, v.y); sh.act({ c: 'putOut', item: sh.item('torch').id }); window.halfShare.advance(1);`],
  ['two-torches', `const p = sh.near(sh.l.chamber); sh.walk(p.x, p.y); sh.act({ c: 'light' });`],
  ['torch-guttering', `const p = sh.near(sh.l.chamber); sh.walk(p.x, p.y); const t = sh.item('torch');
     window.halfShare.advance(Math.max(0, Math.floor((t.life - 1200) / 100)));`],
  // Where the draught is strongest, away from the day at the mouth.
  ['torch-draught', `const l = sh.l; let best = 0; let at = null;
     for (let i = 0; i < l.kind.length; i++) if ([1, 2, 9].includes(l.kind[i]) && !(l.detail[i] & 4) && i % l.w > l.mouth.x + 8 && sh.s.draught.strength[i] > best) { best = sh.s.draught.strength[i]; at = { x: i % l.w, y: Math.floor(i / l.w) }; }
     sh.walk(at.x, at.y);`],
  ['crystal-after', `const f = sh.l.crystalFront; sh.walk(f.x, f.y); window.halfShare.advance(12);
     sh.act({ c: 'putOut', item: sh.item('torch').id }); window.halfShare.advance(2);`],
  // Standing in shallow water (rimstone), by a torch and by a candle.
  ...[['shallows-torch', ''], ['shallows-candle', `const candle = sh.item('candle'); sh.act({ c: 'draw', item: candle.id });
     sh.act({ c: 'lightFrom', item: candle.id, from: sh.item('torch').id }); sh.act({ c: 'putOut', item: sh.item('torch').id });`]].map(([name, then]) => [
    name,
    `const l = sh.l; let r = null; let bd = 1e9;
     for (let i = 0; i < l.kind.length; i++) { if (l.kind[i] !== 4) continue; const x = i % l.w, y = Math.floor(i / l.w);
       const d = (x - l.breakthrough.x) ** 2 + (y - l.breakthrough.y) ** 2; if (d < bd) { bd = d; r = { x, y }; } }
     sh.walk(r.x, r.y); ${then}`,
  ]),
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
  for (const [name, setUp] of FLAME_SHOTS) {
    await b.goto(`${url}?seed=${FLAME_SEED}`);
    await b.waitFor('window.halfShare && true');
    await b.evaluate(HELPERS);
    const where = await b.evaluate(`(() => { ${setUp}; window.halfShare.still(true); const m = sh.me(); return m.x + ' ' + m.y; })()`);
    await sleep(80);
    writeFileSync(resolve(out, `${FLAME_SEED}-${name}.png`), await b.screenshot());
    // A close-up round the hireling, who is at the view's middle.
    const box = await b.evaluate(`(() => { const r = document.querySelector('canvas.view').getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height / 2]; })()`);
    const { data } = await b.send('Page.captureScreenshot', { format: 'png', clip: { x: box[0] - 160, y: box[1] - 100, width: 320, height: 200, scale: 2 } });
    writeFileSync(resolve(out, `${FLAME_SEED}-${name}-close.png`), Buffer.from(data, 'base64'));
    const r = await b.evaluate('window.halfShare.check()');
    if (r.mismatches.length) failed = true;
    console.log(`${FLAME_SEED} ${name}: at ${where}; ${r.checked - r.mismatches.length}/${r.checked} tiles agree${r.mismatches.length ? ` (first: ${JSON.stringify(r.mismatches.slice(0, 5))})` : ''}`);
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
