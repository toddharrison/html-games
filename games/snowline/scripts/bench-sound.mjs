// What the valley's sound costs to play (packages/sound/src/bench.ts): a few hearings made up by hand, from
// nothing to hear at all to a thunderstorm beside a waterfall, each rendered offline in headless Chromium
// the way the app plays it (an update every frame) and timed. Per second of sound: the audio thread's work
// as a share of one core, and the main thread's in milliseconds; and what building the sound takes before
// the first of it plays (the noise, the textures, decoding every recording: the first click's hitch).
//
//   npm run bench:sound [-- --runs 3 --seconds 20 --only name,name]   -> prints a table; renders/bench-sound.txt
//
// Read the rows against each other, and against the last run's: it's one machine's numbers, not a promise.

import { resolve } from 'node:path';
import { reportBench, serve } from '@html-games/sound/tools';
import { openBrowser } from './browser.mjs';
import { BEDS } from './solo.mjs';

const root = resolve(import.meta.dirname, '..');
const args = process.argv.slice(2);
const flag = (name, fallback) => {
  const i = args.indexOf(`--${name}`);
  return i < 0 ? fallback : args[i + 1];
};
const runs = Number(flag('runs', '3'));
const seconds = Number(flag('seconds', '20'));
const only = flag('only', '').split(',').filter(Boolean);

/** A sound from somewhere: right here unless given a way (0 north, clockwise) and a distance in tiles. */
const from = (kind, level, o = {}) => ({ kind, dir: -1, x: 0, y: 0, dist: 1, level, muffle: 0, dull: 0, rough: 0.5, clear: true, ...o });
const hearing = (beds, sources = []) => ({ sources, beds: { ...BEDS, ...beds } });

const SCENES = [
  // A still winter night: nothing sounds. Whatever this costs, everything costs.
  { name: 'nothing to hear', h: hearing({}) },
  { name: 'a still meadow', h: hearing({ wind: 0.2, open: 0.9, conifer: 0.1, birds: 0.15 }, [from('stream', 0.21, { dir: 6, dist: 6 })]) },
  { name: 'forest in rain', h: hearing({ wind: 0.46, conifer: 0.5, open: 0.5, rain: 0.7, surface: 'canopy', drip: 0.7, temp: 11 }, [from('stream', 0.3, { dir: 2, dist: 4 })]) },
  {
    name: 'dusk by the water',
    h: hearing({ wind: 0.15, conifer: 0.3, open: 0.7, whine: 0.8, crickets: 0.7, temp: 18, birds: 0.6 }, [
      from('stream', 0.45),
      from('lake', 0.25, { dir: 0, dist: 3 }),
      from('swarm', 0.5, { dir: 2, dist: 3 }),
      from('flies', 0.4, { dir: 5, dist: 2 }),
      from('fire', 0.6, { dir: 4, dist: 1 }),
      from('jay', 0.4, { dir: 1, dist: 6 }),
    ]),
  },
  {
    name: 'thunderstorm by the falls',
    h: hearing({ wind: 1.1, conifer: 0.4, aspen: 0.2, open: 0.4, exposed: 0.3, rain: 1, drip: 1, thunder: 1, thunderNear: true, temp: 9 }, [
      from('falls', 0.5, { dir: 0, dist: 6 }),
      from('stream', 0.4, { dir: 2, dist: 2, rough: 0.9 }),
      from('stream', 0.3, { dir: 6, dist: 5 }),
      from('lake', 0.3, { dir: 4, dist: 4 }),
    ]),
    events: [{ at: 2, e: { type: 'lightning', near: true } }, { at: 9, e: { type: 'lightning' } }],
  },
].filter((s) => !only.length || only.includes(s.name));

const server = await serve(root);
const b = await openBrowser();
try {
  await b.goto(`${server.url}?seed=first-light&debug=1&ff=12:00`);
  await b.waitFor("document.querySelector('.hud') && !document.querySelector('.hud').hidden && window.__snowline && window.__snowlineSoundBench");
  const results = [];
  for (const sc of SCENES) {
    results.push(await b.evaluate(`window.__snowlineSoundBench(${JSON.stringify(sc.name)}, ${seconds}, ${JSON.stringify(sc.h)}, ${runs}, ${JSON.stringify(sc.events ?? [])})`));
  }
  reportBench(root, 'Snowline', runs, results);
  if (b.errors.length) {
    console.log(b.errors.join('\n'));
    process.exitCode = 1;
  }
} finally {
  await b.close();
  await server.close();
}
