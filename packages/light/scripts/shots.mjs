// Screenshots of the light demo (demo/), and the agreement check, in headless Chromium through `openBrowser`:
// the gallery by torch, the figures' shadows, the bend (the glow round the corner), the chamber by torch, lantern,
// hooded lantern (the glow-worms), and bullseye, by the crystal, in fog, smoke, and gas, candles left behind, and no
// light at all. Each shot also checks
// that the drawing and the sim's field agree at every tile centre on screen. Writes renders/shots/; exits non-zero
// on a page error, no WebGL2, or a disagreement.
// Then the open layer's page (demo/open.html) into renders/shots/open/: the open country under the sun in the
// morning, at noon, and in the evening, under the moon, by a blast, by a beam, by more lights than throw shadows,
// stepped and smooth, moved a few pixels, and the light alone; then the soft look (smooth at the heights' own
// density), the lights adding their own colour (by day and by night, a beam, the light alone with the added picture
// below it), a head on legs with open air under it, against the same built solid, by a low sun and by a low blast,
// and a vehicle's spotlights by night (ahead, its turret's swung, adding).
// Then the picture desk's page (demo/desk.html) into renders/shots/desk/: a picture large by a low sun, a family at
// the game's scale, and the lamp dragged beside the head on legs by night.
// Each checks that no pixel of its light falls under the least light; stepped and soft, how far the shader's light and
// added light are from the CPU's (`lightHeights`), and how far the game's way of laying them over the colours (a 2×
// multiply, then an add) is from the layer's own scene lit; the moved shots check that every pixel the two light
// pictures (and added pictures) share is the same. Exits non-zero on a pixel under the least light, a shared pixel
// that changed, a stepped pixel more than a step from the CPU's or a soft one more than 3 off, or a composite more
// than 3 off.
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

  // The open layer.
  const openOut = resolve(out, 'open');
  mkdirSync(openOut, { recursive: true });
  await b.goto(new URL('open.html', url).href);
  await b.waitFor('window.openDemo && true');
  if (!(await b.evaluate('window.openDemo.ready'))) throw new Error('no WebGL2 in the headless browser (open page)');
  const start = { time: 'noon', lights: 'none', look: 'stepped', colors: true, add: false, legs: 'none', swing: 0, fine: false, x: 60, y: 40 };
  const moved = { x: 65, y: 43 };
  const openShots = [
    ['sun-morning', { time: 'morning' }],
    ['sun-noon', {}],
    ['sun-evening', { time: 'evening' }],
    ['moon', { time: 'night' }],
    ['blast', { time: 'night', lights: 'blast' }],
    ['beam', { time: 'night', lights: 'beam' }],
    ['many-lights', { time: 'night', lights: 'many' }],
    ['sun-evening-blast', { time: 'evening', lights: 'blast' }],
    ['sun-noon-smooth', { look: 'smooth' }],
    ['blast-smooth', { time: 'night', lights: 'blast', look: 'smooth' }],
    ['sun-noon-moved', moved],
    ['sun-morning-moved', { time: 'morning', ...moved }],
    ['beam-moved', { time: 'night', lights: 'beam', ...moved }],
    ['sun-noon-light-alone', { colors: false }],
    ['blast-light-alone', { time: 'night', lights: 'blast', colors: false }],
    // The soft look: smooth light, a value a texel.
    ['soft-sun-morning', { look: 'soft', time: 'morning' }],
    ['soft-sun-noon', { look: 'soft' }],
    ['soft-blast', { look: 'soft', time: 'night', lights: 'blast' }],
    ['soft-beam', { look: 'soft', time: 'night', lights: 'beam' }],
    // What the lights add, with and without.
    ['soft-blast-added', { look: 'soft', time: 'night', lights: 'blast', add: true }],
    ['soft-blast-day', { look: 'soft', lights: 'blast' }],
    ['soft-blast-day-added', { look: 'soft', lights: 'blast', add: true }],
    ['soft-beam-added', { look: 'soft', time: 'night', lights: 'beam', add: true }],
    ['blast-added', { time: 'night', lights: 'blast', add: true }],
    ['soft-blast-added-light-alone', { look: 'soft', time: 'night', lights: 'blast', add: true, colors: false }],
    // A head on legs, open under, against the same built solid.
    ['soft-legs-open-morning', { look: 'soft', time: 'morning', legs: 'open' }],
    ['soft-legs-solid-morning', { look: 'soft', time: 'morning', legs: 'solid' }],
    ['legs-open-morning', { time: 'morning', legs: 'open' }],
    ['soft-legs-open-blast', { look: 'soft', time: 'night', lights: 'under', legs: 'open' }],
    ['soft-legs-solid-blast', { look: 'soft', time: 'night', lights: 'under', legs: 'solid' }],
    ['soft-legs-open-light-alone', { look: 'soft', time: 'morning', legs: 'open', colors: false }],
    // A vehicle's spotlights by night: two at the prow ahead, the turret's swung, what they add.
    ['soft-spots', { look: 'soft', time: 'night', lights: 'spots' }],
    ['soft-spots-swung', { look: 'soft', time: 'night', lights: 'spots', swing: (300 * Math.PI) / 180 }],
    ['soft-spots-added', { look: 'soft', time: 'night', lights: 'spots', add: true }],
    ['spots', { time: 'night', lights: 'spots' }],
    ['spots-swung-added', { time: 'night', lights: 'spots', add: true, swing: (60 * Math.PI) / 180 }],
    // Finer heights (the tops to a 256th of a level): the hill's gentle slope without the bands a level makes.
    ['soft-sun-morning-fine', { look: 'soft', time: 'morning', fine: true }],
    ['sun-morning-fine', { time: 'morning', fine: true }],
    ['soft-legs-open-blast-fine', { look: 'soft', time: 'night', lights: 'under', legs: 'open', fine: true }],
  ];
  for (const [name, set] of openShots) {
    await b.evaluate(`window.openDemo.set(${JSON.stringify({ ...start, ...set })})`);
    await sleep(80);
    const file = resolve(openOut, `${name}.png`);
    writeFileSync(file, await b.screenshot());
    const r = await b.evaluate('window.openDemo.check()');
    const soft = name.startsWith('soft');
    const cpu = r.cpu ? `; light and added: ${r.cpu.differ} pixels differ from the CPU's by more than a byte, ${r.cpu.overStep} by more than a step (most ${r.cpu.most})` : '';
    const laid = r.composite ? `; laid over the colours as a game does: ${r.composite.differ}/${r.pixels} pixels more than 2 off the layer's own (most ${r.composite.most})` : '';
    const ok = r.below === 0 && (!r.cpu || (soft ? r.cpu.most <= 3 : r.cpu.overStep === 0)) && (!r.composite || r.composite.most <= 3);
    if (!ok) failed = true;
    console.log(`${ok ? 'ok  ' : 'FAIL'} open/${name}: ${r.below} channels under the least light${cpu}${laid}  ${file}`);
  }
  // The same frames moved by a few whole pixels: every pixel the two share is the same.
  for (const [name, set, dx, dy] of [
    ['sun-noon', {}, 5, 3],
    ['sun-morning', { time: 'morning' }, 5, 3],
    ['sun-evening', { time: 'evening' }, -4, 7],
    ['blast', { time: 'night', lights: 'blast' }, 5, 3],
    ['beam', { time: 'night', lights: 'beam' }, 5, 3],
    ['many-lights', { time: 'night', lights: 'many' }, -6, -2],
    ['soft-sun-morning', { look: 'soft', time: 'morning' }, 5, 3],
    ['soft-blast-added', { look: 'soft', time: 'night', lights: 'blast', add: true }, -4, 7],
    ['soft-beam-added', { look: 'soft', time: 'night', lights: 'beam', add: true }, 5, 3],
    ['soft-legs-open-morning', { look: 'soft', time: 'morning', legs: 'open' }, 3, -5],
    ['blast-added', { time: 'night', lights: 'blast', add: true }, 5, 3],
    ['soft-spots-added', { look: 'soft', time: 'night', lights: 'spots', add: true }, 4, -3],
    ['spots-swung-added', { time: 'night', lights: 'spots', add: true, swing: (60 * Math.PI) / 180 }, -5, 2],
    ['soft-sun-morning-fine', { look: 'soft', time: 'morning', fine: true }, 5, 3],
    ['sun-morning-fine', { time: 'morning', fine: true }, -4, 7],
  ]) {
    await b.evaluate(`window.openDemo.set(${JSON.stringify({ ...start, ...set })})`);
    const r = await b.evaluate(`window.openDemo.moved(${dx}, ${dy})`);
    const ok = r.differ === 0 && r.shared > 0;
    if (!ok) failed = true;
    console.log(`${ok ? 'ok  ' : 'FAIL'} open/${name} moved ${dx}, ${dy}: ${r.shared - r.differ}/${r.shared} shared pixels identical (the light and the added light)`);
  }

  // The picture desk (demo/desk.html): one picture large in its four views by a low sun, a whole family at the
  // game's scale, and the lamp dragged (by the mouse, as a hand would) close beside the head on legs by night.
  const deskOut = resolve(out, 'desk');
  mkdirSync(deskOut, { recursive: true });
  await b.goto(new URL('desk.html', url).href);
  await b.waitFor('window.lightDesk && true');
  if (!(await b.evaluate('window.lightDesk.ready'))) throw new Error('no WebGL2 in the headless browser (desk page)');
  const deskShot = async (name, set, drag) => {
    await b.evaluate(`window.lightDesk.set(${JSON.stringify({ lamp: null, look: 'soft', ...set })})`);
    let said = '';
    if (drag) {
      const [from, to] = [await b.evaluate(`window.lightDesk.where(${drag[0]})`), await b.evaluate(`window.lightDesk.where(${drag[1]})`)];
      const mouse = (type, [x, y], buttons) => b.send('Input.dispatchMouseEvent', { type, x, y, button: 'left', buttons, clickCount: 1 });
      await mouse('mousePressed', from, 1);
      for (let k = 1; k <= 4; k++) await mouse('mouseMoved', [from[0] + ((to[0] - from[0]) * k) / 4, from[1] + ((to[1] - from[1]) * k) / 4], 1);
      await mouse('mouseReleased', to, 0);
      const lamp = await b.evaluate('JSON.stringify(window.lightDesk.state.lamp)');
      const want = JSON.stringify({ x: Number(drag[1].split(',')[0]), y: Number(drag[1].split(',')[1]) });
      if (lamp !== want) {
        failed = true;
        said = ` FAIL: the lamp dragged to ${lamp}, not ${want}`;
      } else said = `; the lamp dragged to ${lamp}`;
    }
    await sleep(80);
    const file = resolve(deskOut, `${name}.png`);
    writeFileSync(file, await b.screenshot());
    console.log(`${said.includes('FAIL') ? 'FAIL' : 'ok  '} desk/${name}${said}  ${file}`);
  };
  await deskShot('picture-morning', { view: 'picture', family: 'buildings', picture: 'house', time: 'morning' });
  await deskShot('family-afternoon', { view: 'family', family: 'buildings', time: 'afternoon' });
  await deskShot('lamp-legs-night', { view: 'picture', family: 'machines', picture: 'head on legs', time: 'night', lampZ: 10 }, ['-14,6', '-4,6']);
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
