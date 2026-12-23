// What the valley sounds like (docs/spec/12-sound.md): scenes from real valleys rendered offline in
// headless Chromium to WAV files, for the user to judge by ear (Claude, who builds it, can't hear it).
// Each scene sets the time, the weather, and the kid's place (and an animal or a fire where it needs one),
// then renders what the kid hears there, held still. Beside each WAV: what the simulation says is heard,
// and Listen's line. Numbers per scene are printed and kept in report.txt: loudness (RMS, peak), and per
// octave band how loud, how much it swells over seconds, and how much it's made of separate events
// (packages/sound/src/stats.ts: static is flat, steady, and smooth, and real water, wind, and rain are not).
// With ffmpeg installed, a spectrogram of each scene is drawn beside it, which Claude can look at.
//
//   node scripts/listen.mjs [--only name,name] [--seconds 16]   -> renders/listen/<scene>.wav, .png, report.txt
//   node scripts/listen.mjs --solo [--only name,name]            -> renders/listen/solo/: each sound on its own
//                                                                  (scripts/solo.mjs), and index.html to play them
//   --out dir   writes there instead of renders/listen (to compare with what's there, and leave it be)
//   --tune a=b,c=d   sets knobs in src/platform/tune.ts for every render (e.g. rest=false: no held sound rests)

import { mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describeWav, spectrogram } from '@html-games/sound/tools';
import { serve } from '@html-games/tools';
import { DAY, MIN, START_MINUTE } from '../src/content/balance.ts';
import { ALL } from '../src/sim/weather.ts';
import { openBrowser, sleep } from './browser.mjs';
import { SOLO, soloPage } from './solo.mjs';

const root = resolve(import.meta.dirname, '..');
const args = process.argv.slice(2);
const flag = (name, fallback) => {
  const i = args.indexOf(`--${name}`);
  return i < 0 ? fallback : args[i + 1];
};
const only = flag('only', '').split(',').filter(Boolean);
const seconds = Number(flag('seconds', '16'));
const tune = Object.fromEntries(flag('tune', '').split(',').filter(Boolean).map((kv) => kv.split('=')).map(([k, v]) => [k, v === 'true' ? true : v === 'false' ? false : Number(v)]));
const out = resolve(process.env.INIT_CWD ?? process.cwd(), flag('out', resolve(root, 'renders/listen')));
mkdirSync(out, { recursive: true });

const W = (id) => ALL.indexOf(id);
const at = (day, hh, mm = 0) => (day - 1) * DAY + (hh * 60 + mm - START_MINUTE) * MIN;

// Finders run in the page: `w` is the world, `s` the state. Each returns [x, y].
const FIND = {
  // The tile with the most aspens round it.
  aspens: `(() => { let best = [0, 0], n = -1; for (let y = 4; y < 252; y += 2) for (let x = 4; x < 252; x += 2) { let c = 0; for (let dy = -3; dy <= 3; dy++) for (let dx = -3; dx <= 3; dx++) if (w.feature[(y + dy) * 256 + x + dx] === 2) c++; if (c > n && w.terrain[y * 256 + x] !== 4) { n = c; best = [x, y]; } } return best; })()`,
  // Meadow far from water, for rain in the open.
  meadow: `(() => { for (let r = 0; r < 60; r++) for (let dy = -r; dy <= r; dy++) for (let dx = -r; dx <= r; dx++) { const x = s.player.x + dx, y = s.player.y + dy; let wet = false; for (let k = -6; k <= 6 && !wet; k++) for (let j = -6; j <= 6; j++) { const t = w.terrain[(y + k) * 256 + x + j]; if (t === 3 || t === 4 || t === 2 || t === 18) { wet = true; break; } } if (!wet && w.terrain[y * 256 + x] === 9 && w.feature[y * 256 + x] === 0) return [x, y]; } return [s.player.x, s.player.y]; })()`,
  // The shore nearest the start.
  shore: `(() => { for (let r = 0; r < 60; r++) for (let dy = -r; dy <= r; dy++) for (let dx = -r; dx <= r; dx++) { const x = s.player.x + dx, y = s.player.y + dy, i = y * 256 + x; if ((w.terrain[i] === 6 || w.terrain[i] === 9) && w.terrain[i - 256] === 3) return [x, y]; } return [s.player.x, s.player.y]; })()`,
  // Beside the steepest run of stream: the most drop between stream tiles within two tiles.
  steep: `(() => { let best = [0, 0], most = -1; for (let y = 3; y < 253; y++) for (let x = 3; x < 253; x++) { const i = y * 256 + x; if (w.terrain[i] !== 4) continue; let lo = 255, hi = 0; for (let dy = -2; dy <= 2; dy++) for (let dx = -2; dx <= 2; dx++) { const j = i + dy * 256 + dx; if (w.terrain[j] === 4) { lo = Math.min(lo, w.elev[j]); hi = Math.max(hi, w.elev[j]); } } if (hi - lo > most) { for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { const k = i + dy * 256 + dx; if (w.terrain[k] !== 4 && w.terrain[k] !== 5 && w.terrain[k] > 5 && w.terrain[k] !== 15 && w.feature[k] !== 4) { most = hi - lo; best = [x + dx, y + dy]; break; } } } } return best; })()`,
  overhang: `[w.overhang.shelter.x, w.overhang.shelter.y]`,
  crash: `[w.start.x, w.start.y]`,
};

const scenes = [
  // Water.
  { name: 'falls-near', seed: 's-3', place: 'landmark-waterfall', dy: 4, t: at(5, 13), wx: 'clear' },
  { name: 'falls-far', seed: 's-3', place: 'landmark-waterfall', dy: 22, t: at(5, 13), wx: 'clear' },
  { name: 'falls-autumn', seed: 's-3', place: 'landmark-waterfall', dy: 4, t: at(48, 13), wx: 'clear' },
  { name: 'stream-steep', seed: 'first-light', find: 'steep', t: at(5, 13), wx: 'clear' },
  { name: 'stream-mouth', seed: 'first-light', place: 'stream-mouth', dy: 1, t: at(5, 13), wx: 'clear' },
  { name: 'lakeshore-calm', seed: 'first-light', find: 'shore', t: at(5, 13), wx: 'clear' },
  { name: 'lakeshore-wind', seed: 'first-light', find: 'shore', t: at(5, 13), wx: 'wind' },
  // Wind.
  { name: 'conifers-breeze', seed: 'first-light', place: 'old-growth', t: at(5, 13), wx: 'cloudy' },
  { name: 'conifers-gale', seed: 'first-light', place: 'old-growth', t: at(5, 13), wx: 'wind' },
  { name: 'aspens-summer', seed: 'first-light', find: 'aspens', t: at(5, 13), wx: 'cloudy' },
  { name: 'aspens-bare', seed: 'first-light', find: 'aspens', t: at(50, 13), wx: 'wind' },
  { name: 'ridge-gale', seed: 'first-light', place: 'talus', t: at(5, 13), wx: 'wind' },
  { name: 'meadow-still', seed: 'first-light', find: 'meadow', t: at(5, 13), wx: 'clear' },
  // Weather.
  { name: 'rain-open', seed: 'first-light', find: 'meadow', t: at(5, 13), wx: 'rain' },
  { name: 'rain-forest', seed: 'first-light', place: 'old-growth', t: at(5, 13), wx: 'rain' },
  { name: 'rain-shelter', seed: 'first-light', find: 'overhang', t: at(5, 13), wx: 'rain' },
  { name: 'rain-lake', seed: 'first-light', find: 'shore', t: at(5, 13), wx: 'drizzle' },
  { name: 'storm-coming', seed: 'first-light', find: 'meadow', t: at(5, 13, 30), wx: 'cloudy', ahead: 'thunderstorm' },
  { name: 'thunderstorm', seed: 'first-light', find: 'meadow', t: at(5, 13), wx: 'thunderstorm', events: [{ at: 2, e: { type: 'lightning' } }, { at: 10, e: { type: 'lightning' } }] },
  { name: 'snow-muffled', seed: 'first-light', find: 'crash', t: at(64, 13), wx: 'cloudy' },
  // Insects, birds, animals.
  { name: 'dusk-insects', seed: 'first-light', place: 'stream-mouth', dy: 1, t: at(5, 19, 40), wx: 'clear' },
  { name: 'night-crickets', seed: 'first-light', find: 'meadow', t: at(3, 22), wx: 'cloudy' },
  { name: 'dawn-chorus', seed: 'first-light', place: 'old-growth', t: at(4, 6), wx: 'clear' },
  { name: 'birds-hushed', seed: 'first-light', place: 'old-growth', t: at(4, 6), wx: 'clear', animal: { kind: 'cougar', dx: 8, dy: 3, mode: 'stalk' } },
  { name: 'elk-rut', seed: 'first-light', find: 'meadow', t: at(26, 18, 30), wx: 'clear', animal: { kind: 'elk', dx: -24, dy: -8, bull: true } },
  { name: 'jays-berries', seed: 'first-light', place: 'berries', t: at(3, 10), wx: 'clear', animal: { kind: 'jay', dx: 5, dy: 0, target: true } },
  { name: 'marmot-alarm', seed: 'first-light', place: 'talus', t: at(5, 11), wx: 'clear', animal: { kind: 'marmot', dx: -6, dy: 2, mode: 'flee' } },
  { name: 'bear-feeding', seed: 'first-light', place: 'berries', t: at(5, 10), wx: 'clear', animal: { kind: 'bear', dx: 7, dy: 0, bush: true } },
  { name: 'carcass-flies', seed: 'first-light', place: 'landmark-carcass', dy: 3, t: at(3, 13), wx: 'clear' },
  { name: 'fire-night', seed: 'first-light', find: 'crash', t: at(3, 23), wx: 'clear', fire: true },
  { name: 'porcupine-gnaw', seed: 'first-light', find: 'crash', t: at(3, 1), wx: 'clear', animal: { kind: 'porcupine', dx: 1, dy: 0 } },
].filter((s) => !only.length || only.includes(s.name));

const placesOf = {};
const { execFileSync } = await import('node:child_process');
const places = (seed) => (placesOf[seed] ??= JSON.parse(execFileSync('node', [resolve(root, 'scripts/places.ts'), seed], { encoding: 'utf8' })));

const server = await serve(root);
const b = await openBrowser();
const report = [];
const solo = args.includes('--solo');
try {
  if (solo) {
    // Each sound on its own: one page, the hearings made up by hand.
    const dir = resolve(out, 'solo');
    if (!only.length) rmSync(dir, { recursive: true, force: true });
    mkdirSync(dir, { recursive: true });
    await b.goto(`${server.url}?seed=first-light&debug=1&ff=12:00`);
    await b.waitFor("document.querySelector('.hud') && !document.querySelector('.hud').hidden && window.__snowline && window.__snowlineListen");
    const rows = [];
    for (const [k, sc] of SOLO.entries()) {
      const n = String(k + 1).padStart(2, '0');
      const file = `${n}-${sc.name}.wav`;
      rows.push({ ...sc, n, file });
      if (only.length && !only.includes(sc.name)) continue;
      const r = await b.evaluate(`window.__snowlineListen(${sc.seconds ?? seconds}, ${JSON.stringify(sc.events ?? [])}, ${JSON.stringify(sc.h)}, ${JSON.stringify({ ...tune, ...sc.tune })})`);
      const buf = Buffer.from(r.wav, 'base64');
      writeFileSync(resolve(dir, file), buf);
      spectrogram(resolve(dir, file));
      const about = describeWav(buf);
      const line = `${n} ${sc.name.padEnd(22)} ${about.summary}\n${about.bands}`;
      console.log(line);
      report.push(line);
    }
    writeFileSync(resolve(dir, 'index.html'), soloPage(rows));
    if (!only.length) writeFileSync(resolve(dir, 'report.txt'), `${report.join('\n')}\n`);
  }
  for (const sc of solo ? [] : scenes) {
    await b.goto(`${server.url}?seed=${sc.seed}&debug=1&ff=12:00`);
    await b.waitFor("document.querySelector('.hud') && !document.querySelector('.hud').hidden && window.__snowline && window.__snowlineListen");
    await b.evaluate("document.querySelector('.debug').hidden = true");
    await b.clearNotes();
    const p = sc.place ? places(sc.seed).find((q) => q.name === sc.place) : null;
    const xy = p ? `[${p.x}, ${p.y + (sc.dy ?? 0)}]` : FIND[sc.find];
    const a = sc.animal;
    await b.evaluate(`(() => {
      const ss = window.__snowline, s = ss.state, w = ss.world;
      s.tick = ${sc.t};
      const now = Math.floor((${START_MINUTE} * ${MIN} + s.tick) / ${3 * 60 * MIN});
      s.weather.f = s.weather.f.map((v, k) => (k >= now - 1 ? ${W(sc.wx)} : v));
      ${sc.ahead ? `s.weather.f[now + 1] = ${W(sc.ahead)}; s.weather.f[now + 2] = ${W(sc.ahead)};` : ''}
      s.vitals = { health: 100, hydration: 100, nutrition: 100, rest: 100, warmth: 100, morale: 80 };
      s.conditions = [];
      const [x, y] = ${xy};
      ss.queue({ c: 'debug-teleport', x, y });
    })()`);
    await sleep(900);
    await b.clearNotes();
    // What the scene needs placed by hand, after the teleport (animals and fires near the kid).
    await b.evaluate(`(() => {
      const s = window.__snowline.state, w = window.__snowline.world, p = s.player;
      for (const an of s.animals) if (['bear', 'cougar', 'elk', 'jay', 'marmot', 'porcupine'].includes(an.kind) && Math.max(Math.abs(an.x - p.x), Math.abs(an.y - p.y)) < 40) { an.x = 0; an.y = 0; }
      ${
        a
          ? `const an = s.animals.find((q) => q.kind === '${a.kind}' && (${a.bull ? 'q.bull' : 'true'}));
      if (an) {
        an.x = p.x + ${a.dx}; an.y = p.y + ${a.dy}; an.gone = 0;
        an.mode = '${a.mode ?? 'wander'}';
        ${a.target ? 'an.tx = an.x; an.ty = an.y;' : ''}
        ${a.bush ? "for (let r = 0; r < 12; r++) { let done = false; for (let dy = -r; dy <= r && !done; dy++) for (let dx = -r; dx <= r; dx++) { const i = (an.y + dy) * 256 + an.x + dx; if (w.feature[i] === 5 || w.feature[i] === 7) { an.x += dx; an.y += dy; done = true; break; } } if (done) break; }" : ''}
        ${a.kind === 'porcupine' ? "s.builds.push({ kind: 'bed', x: an.x, y: an.y });" : ''}
      }`
          : ''
      }
      ${sc.fire ? 's.fires.push({ x: p.x + 1, y: p.y, fuel: 300, coals: 0, banked: false, smoke: 0, signal: false });' : ''}
    })()`);
    // Hold time still for the render: the loop keeps running, but the hearing is taken once.
    const r = await b.evaluate(`window.__snowlineListen(${seconds}, ${JSON.stringify(sc.events ?? [])}, undefined, ${JSON.stringify(tune)})`);
    const file = resolve(out, `${sc.name}.wav`);
    const buf = Buffer.from(r.wav, 'base64');
    writeFileSync(file, buf);
    const heard = r.heard.sources.slice(0, 5).map((h) => `${h.kind}${h.dir < 0 ? '@here' : `@${'N NE E SE S SW W NW'.split(' ')[h.dir]}`} ${h.level.toFixed(2)}${h.clear ? '' : '?'}`).join(', ');
    const beds = Object.entries(r.heard.beds).filter(([, v]) => v && typeof v === 'number' && v > 0.01).map(([k, v]) => `${k} ${v.toFixed(2)}`).join(', ');
    spectrogram(file);
    const about = describeWav(buf);
    const line = `${sc.name.padEnd(16)} ${about.summary}\n${about.bands}\n    heard: ${heard || '(nothing)'}\n    beds: ${beds} ${r.heard.beds.surface}${r.heard.beds.hushed ? ' HUSHED' : ''}\n    listen: ${r.lines.join(' | ')}`;
    console.log(line);
    report.push(line);
    if (b.errors.length) {
      console.log(b.errors.join('\n'));
      process.exitCode = 1;
      b.errors.length = 0;
    }
  }
  if (!solo) writeFileSync(resolve(out, 'report.txt'), `${report.join('\n')}\n`);
} finally {
  await b.close();
  await server.close();
}
