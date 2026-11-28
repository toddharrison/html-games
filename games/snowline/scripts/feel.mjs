// What the kid is going through, on screen (render/feel.ts): a run on the default valley with each state
// set through the debug hook, screenshotted: insects at dusk by the water, sick, fever, a wound, cold,
// worn out, faint, soaked, hypothermic, frostbitten, and snow falling where it's freezing.
//
//   node scripts/feel.mjs   -> renders/feel/<state>.png

import { mkdirSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { createServer } from 'vite';
import { openBrowser, sleep } from './browser.mjs';
const root = resolve(import.meta.dirname, '..');
const out = resolve(root, 'renders/feel');
mkdirSync(out, { recursive: true });
const server = await createServer({ root, logLevel: 'error', server: { port: 0 } });
await server.listen();
const b = await openBrowser();
const cases = {
  insects: '',
  sick: "s.conditions.push({ id: 'food-poisoning', sev: 70, since: 0, until: s.tick + 1e7 })",
  fever: "s.conditions.push({ id: 'infection', sev: 60, since: 0, until: s.tick + 1e7 })",
  wound: "s.conditions.push({ id: 'wound', sev: 70, since: 0, until: s.tick + 1e7 })",
  cold: 's.vitals.warmth = 5',
  tired: "s.vitals.rest = 2; s.conditions.push({ id: 'exhaustion', sev: 80, since: 0, until: s.tick + 1e7 })",
  faint: 's.vitals.health = 10',
  wet: 's.player.wet = 90',
  hypothermia: "s.vitals.warmth = 2; s.conditions.push({ id: 'hypothermia', sev: 90, since: 0, until: 1e12 })",
  frostbite: "s.vitals.warmth = 30; s.conditions.push({ id: 'frostbite-hands', sev: 70, since: 0, until: 1e12 }, { id: 'frostbite-feet', sev: 40, since: 0, until: 1e12 }); s.memory['frost-bitten-hands'] = 1",
  // Rain high up on a cold morning, long before the snowline: it falls as snow.
  snowfall: "s.tick = 19 * 28800 + (8 * 60 - 11 * 60) * 20; s.weather.f = s.weather.f.map(() => 4); window.__snowline.queue({ c: 'debug-teleport', x: 234, y: 208 })",
};
try {
  for (const [name, js] of Object.entries(cases)) {
    await b.goto(`${server.resolvedUrls.local[0]}?seed=first-light&debug=1&ff=${name === 'insects' ? '19:40' : '13:00'}`);
    await b.waitFor("document.querySelector('.hud') && !document.querySelector('.hud').hidden && window.__snowline");
    await b.evaluate("document.querySelector('.debug').hidden = true");
    await b.clearNotes();
    await b.evaluate(`(() => { const s = window.__snowline.state; ${js} })()`);
    await sleep(name === 'tired' ? 2900 : 700);
    writeFileSync(resolve(out, `${name}.png`), await b.screenshot());
    console.log(resolve(out, `${name}.png`));
    if (b.errors.length) {
      console.log(b.errors.join('\n'));
      process.exitCode = 1;
    }
  }
} finally { await b.close(); await server.close(); }
