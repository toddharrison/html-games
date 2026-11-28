// The seasons on screen: the same places on days through the run, so the aspens turning and the snowline
// coming down the valley (alpine from day 30, then a band every 10 days) can be judged side by side.
// The weather that has been is kept (it laid the snow), the sky from then on held clear, and the kid kept
// well, so only the season changes.
//
//   node scripts/seasons.mjs [--seed S] [--days 1,20,30,...] [--places treeline,old-growth,crash,stream-mouth,...]
//     -> renders/seasons/<place>-day<NN>.png

import { execFileSync } from 'node:child_process';
import { mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { createServer } from 'vite';
import { DAY, MIN, START_MINUTE } from '../src/content/balance.ts';
import { openBrowser, sleep } from './browser.mjs';

const root = resolve(import.meta.dirname, '..');
const args = process.argv.slice(2);
const flag = (name, fallback) => {
  const i = args.indexOf(`--${name}`);
  return i < 0 ? fallback : args[i + 1];
};
const seed = flag('seed', 'first-light');
const days = flag('days', '1,20,30,40,50,60,70').split(',').map(Number);
const want = flag('places', 'treeline,old-growth,crash,stream-mouth,glacier-toe,landmark-waterfall').split(',');
const all = JSON.parse(execFileSync('node', [join(root, 'scripts/places.ts'), seed], { encoding: 'utf8' }));
const places = want.map((n) => all.find((p) => p.name === n)).filter(Boolean);
const outDir = resolve(root, 'renders/seasons');
rmSync(outDir, { recursive: true, force: true });
mkdirSync(outDir, { recursive: true });

const server = await createServer({ root, logLevel: 'error', server: { port: 0 } });
await server.listen();
const b = await openBrowser();
try {
  await b.goto(`${server.resolvedUrls.local[0]}?seed=${seed}&debug=1&ff=12:00`);
  await b.waitFor("document.querySelector('.hud') && !document.querySelector('.hud').hidden && window.__snowline");
  await b.evaluate("document.querySelector('.debug').hidden = true");
  for (const p of places) {
    for (const d of days) {
      await b.clearNotes();
      // Midday on that day; clear skies; a kid who's fine, so nothing on screen but the place.
      await b.evaluate(`(() => {
        const s = window.__snowline.state;
        s.tick = ${(d - 1) * DAY + (13 * 60 - START_MINUTE) * MIN};
        // The weather that has been stays (it's what laid the snow); from now on, clear, to see by.
        const now = Math.floor((${START_MINUTE} * ${MIN} + s.tick) / ${3 * 60 * MIN});
        window.__forecast ??= [...s.weather.f];
        s.weather.f = window.__forecast.map((w, p) => (p >= now ? 0 : w));
        s.vitals = { health: 100, hydration: 100, nutrition: 100, rest: 100, warmth: 100, morale: 80 };
        s.conditions = [];
        s.player.wet = 0;
        window.__snowline.queue({ c: 'debug-teleport', x: ${p.x}, y: ${p.y + 2} });
      })()`);
      await sleep(1200);
      await b.clearNotes();
      await sleep(300);
      const file = resolve(outDir, `${p.name}-day${String(d).padStart(2, '0')}.png`);
      writeFileSync(file, await b.screenshot());
      console.log(file);
    }
  }
  if (b.errors.length) {
    console.log(b.errors.join('\n'));
    process.exitCode = 1;
  }
} finally {
  await b.close();
  await server.close();
}
