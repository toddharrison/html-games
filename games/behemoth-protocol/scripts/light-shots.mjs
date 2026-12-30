// The light's pictures and checks (on by default; `?quality=off` is the game without it; docs/features/12-light-pilot.md
// "The light pilot"), from
// the game itself in a headless browser:
//
//   npm run light:shots [-- shots|same|cost ...]     (all three with none named)
//
//   shots  the pilot battle held at one sim step at morning, noon, late afternoon, and night, in the game's
//          look (soft); noon with the light off, and in the three looks side by side; the laser tower close,
//          as the game draws it today and under the light in the morning, at noon, and in the afternoon; a
//          wide outcrop of rock, as today and under the light at noon and in the morning; a light tank at a
//          slant and the hull's turret swung, close; the main gun swung square to the shadows, by morning, at
//          noon, and by night under its own lamp; the vehicles' headlights by night; the tower's beam, an explosion by day and by night, and a muzzle
//          flash as lights; two frames a few screen pixels of scroll apart, and whether still ground kept its
//          light between them (the shimmer check, in each look); that a page at `?quality=off` makes no light
//          layer and hands it nothing (it does fetch the pilot's files: off draws their pictures lit once);
//          the same battle in a browser with no WebGL2 (by itself at off); a night
//          battle with the hull's spotlights and with them out, whole and close on a squad and on the
//          command jeep in a beam; the jeep's rank mark among the units it commands, with the light off and
//          on; and every storm the game has, in its biome, between squalls and in one, the light off beside on.
//   same   the same seeded battle played by the standard bot for the same sim steps with the light off, in
//          each look, and by night with the lamps on: the serialised world's hash must be the same in all.
//   cost   a frame's work in the pilot battle, a median over some seconds: the light off; in each look the
//          sun alone, the sun with the eight test lights, the moon alone, and the moon with every lamp (the
//          hull's three spotlights and each vehicle's headlights); and what the copies between the two canvases cost.
//          On the machine's own GPU if the headless browser can be given it, else on the software one.
//          `battle=<practice params>` beside it measures that battle in place of the pilot's (no `quality`,
//          `sun`, `god`, or `bot` in it: each row adds its own), e.g.
//          npm run light:shots -- cost 'battle=seed=11&biome=desert&spawn=lightTank:2,infantry:3'
//
// Writes PNGs and cost.txt to renders/light/ and prints each path. Exits non-zero on a page error or a
// check that fails. A battle is played to a sim step by stepping the scene by hand, a
// sixtieth of a second a step for everything in it (the sim, the tweens, the particles, the light), so a
// picture is of the same step whatever the machine's speed.

import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { deflateSync, inflateSync } from 'node:zlib';
import { openBrowser, serve } from '@html-games/tools';

const root = resolve(import.meta.dirname, '..');
const out = resolve(root, 'renders/light');
const parts = process.argv.slice(2);
const wanted = (part) => parts.length === 0 || parts.includes(part);

/** The pilot battle: spring in the temperate biome (the ground the lit pictures are of), a laser tower and a command jeep at the start, with two light tanks and three squads of infantry. */
const PILOT = 'seed=11&biome=temperate&look=spring&laser=near&jeep=alone&spawn=lightTank:2,infantry:3';
/** The battle `cost` measures: the pilot's, or the one named by `battle=<practice params>`. */
const named = parts.find((p) => p.startsWith('battle='))?.slice('battle='.length);
const MEASURED = named ?? PILOT;
/** The same ground with a command jeep behind units for it to command (a gun emplacement, a light tank, an infantry squad). */
const JEEP = 'seed=11&biome=temperate&look=spring&jeep=guns';
/** Every storm the game has (content/conditions.ts: `storm` by its biome's name, and `thunderstorm`), each in its biome. There is no fog, and no dust storm but the desert's sandstorm. */
const WEATHER = [
  ['rainstorm', 'biome=temperate&look=spring&condition=storm'],
  ['rainstorm-industrial', 'biome=industrial&condition=storm'],
  ['blizzard', 'biome=arctic&condition=storm'],
  ['sandstorm', 'biome=desert&condition=storm'],
  ['ash-storm', 'biome=wasteland&condition=storm'],
  ['thunderstorm', 'biome=temperate&look=spring&condition=thunderstorm'],
];
/** The sim step the pilot's pictures are held at, and the early one the tower is looked at closely on. */
const HELD = 240;
const EARLY = 60;
/** The step the pointer is put where it stays. */
const POINTER = 30;
const SOFTWARE = ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--enable-webgl', '--ignore-gpu-blocklist', '--mute-audio'];
const REAL = ['--use-angle=metal', '--enable-gpu', '--ignore-gpu-blocklist', '--mute-audio'];
const TIMES = ['morning', 'noon', 'afternoon', 'night'];
/** The game's look first, then the two kept to compare it with. */
const LOOKS = ['soft', 'stepped', 'smooth'];

// ── Pictures side by side ────────────────────────────────────────────────────────────────────────

/** A screenshot's pixels (8 bits a channel, with or without alpha, not interlaced: what the browser writes), as RGBA. */
function readPng(file) {
  const d = readFileSync(file);
  let [w, h, channels] = [0, 0, 0];
  const data = [];
  for (let at = 8; at < d.length; ) {
    const n = d.readUInt32BE(at);
    const type = d.toString('ascii', at + 4, at + 8);
    if (type === 'IHDR') [w, h, channels] = [d.readUInt32BE(at + 8), d.readUInt32BE(at + 12), d[at + 17] === 6 ? 4 : 3];
    if (type === 'IDAT') data.push(d.subarray(at + 8, at + 8 + n));
    at += 12 + n;
  }
  const raw = inflateSync(Buffer.concat(data));
  const stride = w * channels;
  const rows = Buffer.alloc(stride * h);
  for (let y = 0; y < h; y++) {
    const filter = raw[y * (stride + 1)];
    for (let i = 0; i < stride; i++) {
      const left = i >= channels ? rows[y * stride + i - channels] : 0;
      const up = y > 0 ? rows[(y - 1) * stride + i] : 0;
      const corner = y > 0 && i >= channels ? rows[(y - 1) * stride + i - channels] : 0;
      const guess = left + up - corner;
      const [dl, du, dc] = [Math.abs(guess - left), Math.abs(guess - up), Math.abs(guess - corner)];
      const add = [0, left, up, (left + up) >> 1, dl <= du && dl <= dc ? left : du <= dc ? up : corner][filter];
      rows[y * stride + i] = (raw[y * (stride + 1) + 1 + i] + add) & 255;
    }
  }
  const rgba = new Uint8Array(w * h * 4).fill(255);
  for (let i = 0; i < w * h; i++) for (let c = 0; c < channels; c++) rgba[i * 4 + c] = rows[i * channels + c];
  return { w, h, rgba };
}

function writePng(file, { w, h, rgba }) {
  const table = Array.from({ length: 256 }, (_, n) => {
    for (let k = 0; k < 8; k++) n = n & 1 ? 0xedb88320 ^ (n >>> 1) : n >>> 1;
    return n >>> 0;
  });
  const chunk = (type, body) => {
    const b = Buffer.alloc(12 + body.length);
    b.writeUInt32BE(body.length, 0);
    b.write(type, 4, 'ascii');
    body.copy(b, 8);
    let c = 0xffffffff;
    for (const v of b.subarray(4, 8 + body.length)) c = table[(c ^ v) & 255] ^ (c >>> 8);
    b.writeUInt32BE((c ^ 0xffffffff) >>> 0, 8 + body.length);
    return b;
  };
  const raw = Buffer.alloc((w * 4 + 1) * h);
  for (let y = 0; y < h; y++) Buffer.from(rgba.buffer, rgba.byteOffset + y * w * 4, w * 4).copy(raw, y * (w * 4 + 1) + 1);
  const head = Buffer.alloc(13);
  head.writeUInt32BE(w, 0);
  head.writeUInt32BE(h, 4);
  head.set([8, 6, 0, 0, 0], 8);
  writeFileSync(file, Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', head), chunk('IDAT', deflateSync(raw)), chunk('IEND', Buffer.alloc(0))]));
}

/** Pictures already written to the output folder, laid in a row in the order given, a dark gap between, as one more. */
function beside(file, names) {
  const pics = names.map((name) => readPng(resolve(out, name)));
  const gap = 12;
  const w = pics.reduce((sum, p) => sum + p.w, 0) + gap * (pics.length - 1);
  const h = Math.max(...pics.map((p) => p.h));
  const rgba = new Uint8Array(w * h * 4);
  for (let i = 0; i < w * h; i++) rgba.set([16, 18, 24, 255], i * 4);
  let x = 0;
  for (const p of pics) {
    for (let y = 0; y < p.h; y++) rgba.set(p.rgba.subarray(y * p.w * 4, (y + 1) * p.w * 4), (y * w + x) * 4);
    x += p.w + gap;
  }
  writePng(resolve(out, file), { w, h, rgba });
  console.log(`${resolve(out, file)}   (left to right: ${names.join(', ')})`);
}

/** What the page is given to be driven by: `window.__pilot`. */
const PAGE = `window.__pilot = (() => {
  let held = null;
  const scene = () => held ?? window.__ui.game.scene.getScenes(true).find((s) => s.world);
  const frames = (n) => new Promise((done) => { const next = () => (n-- > 0 ? requestAnimationFrame(next) : done()); next(); });
  let clock = 0;
  const p = {
    scene,
    frames,
    /** Takes the battle out of the frame loop's hands: from here it moves only by step(). */
    hold() {
      const s = (held = scene());
      s.advance = () => 1;
      s.carry = 1;
      // Phaser's tweens keep their own time by the wall clock: here they are given the step's.
      s.tweens.getDelta = () => 1000 / 60;
      // The camera's shake rolls Math.random, and the pointer's aim is read through the camera: two runs of one battle
      // then differ for a step or two wherever something shakes it. Held battles don't shake.
      s.cameras.main.shake = function () { return this; };
      s.scene.pause();
      clock = s.game.loop.time;
    },
    /** One sim step, and a sixtieth of a second for everything else in the scene. */
    step() {
      const s = scene();
      s.sys.step((clock += 1000 / 60), 1000 / 60);
      // The camera's matrix is otherwise as of the last frame drawn, and the pointer's aim is read through it.
      s.cameras.main.preRender();
    },
    to(tick) { const s = scene(); while (s.world.tick < tick) p.step(); return s.world.tick; },
    /** Steps until test(scene) holds, or gives up at a sim step. */
    until(test, limit) { const s = scene(); while (!test(s) && s.world.tick < limit) p.step(); return test(s) ? s.world.tick : -1; },
    /** The light again, with nothing moved on (after a lever is pulled): the fade forgotten, so every light stands at once where it is wanted (with no time on, the fade would leave a newcomer dark), with what the views drew. */
    relight() { const s = scene(); s.light.fade.clear(); s.light.update(0, s.world, s.drawn()); },
    /** Every kind of lamp as the battle has it, or put out (the dev console's levers, one a kind: render/light/lamps.ts), and the light again. */
    lamps(on) { const s = scene(); for (const kind of ['hull', 'enemy', 'traffic']) s.light.lamps.levers[kind] = on ? 'battle' : 'off'; p.relight(); },
    /** The nearest infantry squad the sim shows within the turret lamp's reach of the hull by night, not behind it; or nothing. */
    squad() { const s = scene(); const b = s.world.behemoth; const far = (e) => Math.hypot(e.x - b.x, e.y - b.y); return s.world.enemies.filter((e) => e.def.id === 'infantry' && e.alive && !e.hidden && far(e) < 95 && e.x - b.x > 10).sort((a, c) => far(a) - far(c))[0]; },
    /** The command jeep, alive (hidden or not), how far it is from the hull's middle, and how far ahead of it; or nothing. */
    jeep() { const s = scene(); const b = s.world.behemoth; const j = s.world.enemies.find((e) => e.def.command && e.alive); return j && { x: j.x, y: j.y, hidden: j.hidden, far: Math.hypot(j.x - b.x, j.y - b.y), ahead: j.x - b.x }; },
    /** For a picture the battle didn't bring about: the first living enemy of a kind set down ahead of the hull and to its right, and held there. Where it is; or nothing. */
    stage(id, ahead, right) {
      const s = scene(); const h = s.world.behemoth;
      const e = s.world.enemies.find((e) => e.alive && e.def.id === id);
      if (!e) return null;
      Object.assign(e, { x: h.x + ahead, y: h.y + right, vx: 0, vy: 0, def: { ...e.def, maxSpeed: 0, accel: 0 } });
      p.step();
      return { x: e.x, y: e.y, hidden: e.hidden };
    },
    /** Every vehicle with headlights that is alive, shown, and on the field's part of the page. */
    drivers() { const s = scene(); return s.world.enemies.filter((e) => e.alive && !e.hidden && (e.def.id === 'lightTank' || e.def.command)).filter((e) => { const at = p.onPage(e.x, e.y); return at.x > 290 && at.x < 870 && at.y > 90 && at.y < 600; }).map((e) => e.def.id); },
    /** Where a point of the sim is on the page, in CSS pixels. */
    onPage(x, y) { const s = scene(); const cam = s.cameras.main; const r = s.game.canvas.getBoundingClientRect(); const k = r.width / s.game.canvas.width; return { x: r.left + (y - cam.scrollX) * cam.zoom * k, y: r.top + (-x - cam.scrollY) * cam.zoom * k }; },
    /** A light tank of the enemy's well off the screen's axes, in view, with nothing near it; or nothing. */
    slanted() {
      const s = scene();
      const far = (a, c, d) => Math.hypot(a.x - c.x, a.y - c.y) > d;
      return s.world.enemies.find((e) => {
        if (e.def.id !== 'lightTank' || !e.alive || e.hidden || Math.abs(Math.sin(2 * e.heading)) < 0.7) return false;
        const at = p.onPage(e.x, e.y);
        return at.x > 300 && at.x < 850 && at.y > 60 && at.y < 590 && far(e, s.world.behemoth, 70) && s.world.enemies.every((o) => o === e || !o.alive || far(e, o, 40));
      });
    },
    /** The middle of an outcrop of rock in view, clear of the hull and of every unit: a standing rock tile with rock on all four sides of it, and at least \`least\` standing rock tiles in the nine by five round it; or nothing. */
    rock(least) {
      const s = scene();
      const w = s.world;
      const rock = (x, y) => { const t = w.terrain.tileAt(x, y); return !!t && t.mat === 'rock' && t.state === 'intact'; };
      // Tiles are 16 across: the middles of those from a few ahead of the hull to the top of the view, across the field.
      for (let x = Math.floor(w.behemoth.x / 16) * 16 + 72; x < w.behemoth.x + 230; x += 16) {
        for (let y = 24; y < w.terrain.rows * 16 - 16; y += 16) {
          if (!rock(x, y) || !rock(x + 16, y) || !rock(x - 16, y) || !rock(x, y + 16) || !rock(x, y - 16)) continue;
          let n = 0;
          for (let i = -2; i <= 2; i++) for (let j = -4; j <= 4; j++) if (rock(x + i * 16, y + j * 16)) n++;
          if (n < least) continue;
          const at = p.onPage(x, y);
          // Clear of the panels either side of the field and of a banner at its top, by half the picture taken of it.
          if (at.x < 420 || at.x > 730 || at.y < 205 || at.y > 525) continue;
          if (Math.abs(y - w.behemoth.y) < 60 || w.enemies.some((e) => e.alive && Math.hypot(e.x - x, e.y - y) < 56)) continue;
          return { x, y };
        }
      }
    },
    /** The whole world as one string, and its FNV-1a hash: maps, sets, and typed arrays in their order, an object's fields sorted, a thing met twice by its number. */
    hash() {
      const seen = new Map();
      const enc = (v) => {
        if (typeof v === 'number') return Object.is(v, -0) ? '-0' : String(v);
        if (typeof v === 'function') return 'f';
        if (v === null || typeof v !== 'object') return String(JSON.stringify(v));
        if (seen.has(v)) return '#' + seen.get(v);
        seen.set(v, seen.size);
        if (v instanceof Map) return 'M[' + [...v].map(([k, x]) => enc(k) + '>' + enc(x)).join(',') + ']';
        if (v instanceof Set) return 'S[' + [...v].map(enc).join(',') + ']';
        if (ArrayBuffer.isView(v)) return 'T[' + Array.from(v).join(',') + ']';
        if (Array.isArray(v)) return '[' + v.map(enc).join(',') + ']';
        return '{' + Object.keys(v).sort().map((k) => k + ':' + enc(v[k])).join(',') + '}';
      };
      const text = enc(scene().world);
      let h = 0x811c9dc5;
      for (let i = 0; i < text.length; i++) h = Math.imul(h ^ text.charCodeAt(i), 0x01000193);
      return { hash: (h >>> 0).toString(16).padStart(8, '0'), length: text.length };
    },
  };
  return p;
})()`;

const game = await serve(root);
mkdirSync(out, { recursive: true });
let failed = false;
const fail = (line) => {
  failed = true;
  console.error(`FAILED: ${line}`);
};

/**
 * A query with a quality in it: as it is; without one, asking for full. In SwiftShader a page with no quality starts
 * with the light off by itself (render/light/lightChoice.ts), and these pictures and checks are of the light at full.
 * And at the light's rate every, the picture shown in the frame it was worked for, unless the query names a rate:
 * with none, the page may choose late by itself (render/light/rate.ts; SwiftShader's hand-over can read slow), and
 * `relight` and the shots judge the picture of the frame they are taken in.
 */
const atFull = (query) => {
  const full = /(^|&)quality=/.test(query) ? query : `${query}&quality=full`;
  return /(^|&)lightrate=/.test(full) ? full : `${full}&lightrate=every`;
};

/** A browser on the game, closed however `run` ends; a page error fails the script. */
async function withBrowser(name, args, run) {
  const b = await openBrowser({ width: 1152, height: 648, args, name });
  /** Opens a battle and holds it, to be stepped by hand. */
  const open = async (query) => {
    // Nothing kept from the battle before (a unit met for the first time is called out once, and remembered).
    await b.evaluate('localStorage.clear()').catch(() => {});
    await b.goto(`${game.url}?${atFull(query)}&dev`);
    await b.waitFor('!!window.__ui && !!window.__ui.game.scene.getScenes(true).find((s) => s.world)');
    await b.evaluate(PAGE);
    await b.evaluate('window.__pilot.hold()');
    // The pointer up and to the right of the hull, as a player's might be, from the same step every time: the turret swings to it.
    const at = await b.evaluate(`window.__pilot.to(${POINTER})`);
    if (at !== POINTER) fail(`the battle was at step ${at} when it was taken hold of, past step ${POINTER}: the runs are not of the same play`);
    await b.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: 830, y: 180 });
    await b.evaluate('window.__pilot.frames(2)');
  };
  /** The page as drawn after the next frames, or a part of it enlarged (hard pixels: the canvas is drawn so). */
  const shot = async (file, clip) => {
    await b.evaluate('window.__pilot.frames(3)');
    const { data } = await b.send('Page.captureScreenshot', { format: 'png', ...(clip ? { clip } : {}) });
    writeFileSync(resolve(out, file), Buffer.from(data, 'base64'));
    console.log(resolve(out, file));
  };
  /** A square of the page about a point of the sim, four times enlarged; or a box `w` × `h` with the point `left` and `up` from its corner, `scale` times enlarged. */
  const close = async (file, at, half = 48, box = { left: half, up: half, w: half * 2, h: half * 2, scale: 4 }) => {
    const c = await b.evaluate(`window.__pilot.onPage(${at.x}, ${at.y})`);
    // Kept on the page: a point near its edge is then off the middle of its picture.
    await shot(file, { x: Math.max(0, Math.min(1152 - box.w, Math.round(c.x) - box.left)), y: Math.max(0, Math.min(648 - box.h, Math.round(c.y) - box.up)), width: box.w, height: box.h, scale: box.scale });
  };
  /** The pointer put on a point of the sim, and the battle played on for the turret to swing to it. */
  const aim = async (at, steps = 60) => {
    const c = await b.evaluate(`window.__pilot.onPage(${at.x}, ${at.y})`);
    await b.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: Math.round(c.x), y: Math.round(c.y) });
    await b.evaluate('window.__pilot.frames(2)');
    await b.evaluate(`(() => { for (let i = 0; i < ${steps}; i++) window.__pilot.step(); })()`);
  };
  /** Every file the pages ask for, to see what a page without the param leaves alone. */
  const asked = [];
  await b.send('Network.enable');
  b.on((msg) => {
    if (msg.method === 'Network.requestWillBeSent') asked.push(msg.params.request.url);
  });
  try {
    await run({ b, open, shot, close, aim, asked });
  } finally {
    if (b.errors.length > 0) fail(`page errors in ${name}: ${b.errors.slice(0, 5).join(' | ')}`);
    await b.close();
  }
}

const js = (b, body) => b.evaluate(`(() => { const p = window.__pilot; const s = p.scene(); ${body} })()`);

// ── The pictures ─────────────────────────────────────────────────────────────────────────────────

if (wanted('shots')) {
  await withBrowser('behemoth-light-shots', SOFTWARE, async ({ b, open, shot, close, aim, asked }) => {
    /** How many of the pilot's own files (its code, the lit pictures, the light package) have been asked for. */
    const pilotFiles = () => asked.filter((url) => /render\/light\/|render\/lit\/|packages\/light\//.test(url)).length;
    const tower = () => js(b, `const t = s.world.enemies.find((e) => e.def.id === 'laserTower'); return t && { x: t.x, y: t.y };`);
    const hull = () => js(b, `const h = s.world.behemoth; return { x: h.x, y: h.y };`);
    /** The tower with the ground its shadow falls on, to either side and down the screen. */
    const TOWER = { left: 170, up: 70, w: 340, h: 230, scale: 3 };
    /** An outcrop: eleven tiles by seven and a half. */
    const ROCK = { left: 176, up: 120, w: 352, h: 240, scale: 3 };
    const light = (time, look = 'soft') => js(b, `s.light.time = '${time}'; s.light.look = '${look}'; p.relight();`);

    // The old game at the same steps (`?quality=off`): the tower stood up the screen, and the held frame with the light off.
    await open(`${PILOT}&god&quality=off`);
    await js(b, `p.to(${EARLY});`);
    await close('tower-old.png', await tower(), 0, TOWER);
    const off = await js(b, `p.to(${HELD}); return p.hash().hash;`);
    await shot('noon-off.png');
    // Since stage 3's second section a page at off fetches the pilot's files (off draws the lit pictures, lit once by a
    // fixed light) and makes no light layer: no light is worked a frame, so the layer is handed nothing.
    const offFiles = pilotFiles();
    const offLight = await js(b, `return { layer: !!s.light && !!s.light.pilot.layer, handed: !!s.light && !!s.light.last };`);
    console.log(`at ?quality=off the page fetched ${offFiles} of the pilot's files (its code, the lit pictures, the light package), made ${offLight.layer ? 'a' : 'no'} light layer, and handed it ${offLight.handed ? 'a frame' : 'nothing'}; noon-off.png is the battle at off: the pictures lit once, no light worked a frame`);
    if (offFiles === 0) fail("a page at ?quality=off fetched none of the pilot's files, which off draws its pictures from");
    if (offLight.layer) fail('a page at ?quality=off made a light layer');
    if (offLight.handed) fail('a page at ?quality=off handed the light layer a frame');
    // On until an outcrop of rock is in view, for the old rock.
    // The widest first: an outcrop of twenty tiles or more in the nine by five round its middle, else of twelve, else any.
    let rock = null;
    for (const least of [20, 12, 5]) {
      rock = await js(b, `const at = p.until(() => !!p.rock(${least}), ${HELD} + 6000); return at < 0 ? null : { at, least: ${least}, ...p.rock(${least}), world: p.hash().hash };`);
      if (rock) break;
      await open(`${PILOT}&god`);
    }
    if (!rock) fail('no outcrop of rock came into view for its close picture');
    else {
      console.log(`the outcrop: at least ${rock.least} standing rock tiles in the nine by five round its middle, in view at step ${rock.at}`);
      await close('rock-old.png', rock, 0, ROCK);
    }

    // The pilot, with nobody at the controls (the turret swung by the pointer, as a player's would be). At full (`atFull`), in the game's look.
    await open(`${PILOT}&god&sun=noon`);
    if (!(await js(b, `return !!s.light.pilot.layer;`))) fail('the page at full made no light layer, so the check that a page at ?quality=off makes none proves nothing');
    const look = await js(b, `return s.light.look;`);
    console.log(`the page with no light param gives the ${look} look`);
    if (look !== 'soft') fail('the page with no light param did not give the soft look');
    await js(b, `p.to(${EARLY});`);
    for (const time of ['morning', 'noon', 'afternoon']) {
      await light(time);
      await close(`tower-${time}.png`, await tower(), 0, TOWER);
    }
    beside('tower-times.png', ['tower-old.png', 'tower-morning.png', 'tower-noon.png', 'tower-afternoon.png']);
    // The tower's beam: on until it fires, then on a little so it has run out along its lane.
    const beam = await js(b, `const at = p.until((s) => s.world.lanes.some((l) => l.phase === 'beam' && !l.done), ${HELD}); if (at >= 0) p.to(at + 12); return at;`);
    if (beam < 0) fail('the laser tower had not fired its beam by the held step');
    else {
      for (const time of ['noon', 'night']) {
        await light(time);
        await shot(`beam-${time}.png`);
        await close(`close-beam-${time}.png`, await tower(), 0, { left: 260, up: 60, w: 400, h: 300, scale: 3 });
      }
    }
    await js(b, `p.to(${HELD});`);
    const on = await js(b, `return p.hash().hash;`);
    console.log(`the held step (${HELD}): the world with the light off ${off}, with it on ${on}`);
    if (on !== off) fail('the held frames with the light off and on are not of the same world');
    for (const time of TIMES) {
      await light(time);
      await shot(`${time}.png`);
    }
    // Noon in the three looks: whole, and the same part of each close, side by side.
    for (const l of LOOKS) {
      await light('noon', l);
      if (l !== 'soft') await shot(`noon-${l}.png`);
      await close(`noon-${l}-close.png`, await tower(), 0, { left: 200, up: 40, w: 300, h: 250, scale: 3 });
    }
    beside('noon-looks.png', LOOKS.map((l) => `noon-${l}-close.png`));

    // The shimmer check: the battle still, the camera moved on three screen pixels (a game pixel and a
    // half), and both halves of the layer's canvas (the light, and what the lights add) read back at
    // every value the two frames share. Rows come top first; a point of the ground is `rows` further
    // down the later frame. With the shift left out the same count must find differences, or it proves nothing.
    for (const l of LOOKS) {
      await light('morning', l);
      const read = `(() => { const f = s.light.last; const c = s.light.pilot.canvas; return { y: f.area.y, fine: c.width / (f.area.w - 2 * f.margin), w: c.width, h: c.height, px: s.light.pilot.layer.read() }; })()`;
      await shot(`shimmer-${l}-a.png`);
      const d = await js(
        b,
        `const a = ${read}; const cam = s.cameras.main; cam.scrollY -= 3 / cam.zoom; p.relight(); const c = ${read};
         const moved = a.y - c.y; const rows = moved * a.fine; const half = a.h / 2;
         const count = (shift) => { let n = 0, seen = 0; for (const top of [0, half]) for (let y = 0; y < half - rows; y++) for (let i = 0; i < a.w * 4; i++) { seen++; if (a.px[(top + y) * a.w * 4 + i] !== c.px[(top + y + shift) * c.w * 4 + i]) n++; } return { n, seen }; };
         return { moved, rows, whole: Number.isInteger(rows) && Number.isInteger(half) && a.w === c.w && a.h === c.h && a.px.length === a.w * a.h * 4, ...count(rows), unshifted: count(0).n };`,
      );
      await shot(`shimmer-${l}-b.png`);
      await js(b, `const cam = s.cameras.main; cam.scrollY += 3 / cam.zoom; p.relight();`);
      const sound = d.whole && d.moved > 0 && d.seen > 100000 && d.unshifted > 0;
      const kept = sound && d.n === 0;
      console.log(`shimmer check, ${l}: the camera moved 3 screen pixels, the light picture ${d.moved} game pixel(s) (${d.rows} of its rows); ${d.n} of ${d.seen} values on the shared ground changed (${d.unshifted} with the move not allowed for): still ground ${kept ? 'kept its light' : 'DID NOT keep its light'}`);
      if (!sound) fail(`the shimmer check compared nothing it could trust (${l})`);
      // The game's look and the stepped one must hold still; the finer smooth look is only reported.
      else if (!kept && l !== 'smooth') fail(`still ground did not keep its light (${l})`);
    }

    // The vehicles' headlights by night: played on until both light tanks and the jeep are well on the field, then the
    // lamps lit and (the console's lever) out.
    await light('night');
    const driving = await js(b, `const all = () => { const d = p.drivers(); return d.filter((id) => id === 'lightTank').length >= 2 && d.includes('commandJeep'); }; const at = p.until(all, ${HELD} + 900); p.relight(); return at;`);
    const lamps = await js(b, `const spots = s.light.last.lights.filter((l) => l.spot); return { n: spots.length, shadows: spots.filter((l) => l.shadows).length, all: s.light.last.lights.length, on: p.drivers() };`);
    console.log(`the lamps by night at step ${driving}: on the field ${lamps.on.join(', ') || 'no vehicle'}; ${lamps.n} lamps alight (the hull's three spotlights, the rest headlights, a pair a vehicle), ${lamps.shadows} of them throwing shadows, of ${lamps.all} lights in all`);
    if (driving < 0) fail('both light tanks and the jeep were never on the field together for the headlights picture');
    await shot('night-headlights.png');
    await js(b, `p.lamps(false);`);
    await shot('night-headlights-out.png');
    await js(b, `p.lamps(true);`);
    beside('headlights.png', ['night-headlights.png', 'night-headlights-out.png']);

    // Close, in the game's look: the hull with its turret swung, and (played on until there is one) a light tank at a slant, clear of the rest.
    const tank = await js(b, `p.until(() => !!p.slanted(), ${HELD} + 1200); const t = p.slanted(); return t && { x: t.x, y: t.y };`);
    if (!tank) fail('no light tank at a slant came clear of the rest for its close picture');
    for (const time of ['morning', 'noon', 'night']) {
      await light(time);
      if (tank) await close(`close-tank-${time}.png`, tank);
      await close(`close-hull-${time}.png`, await hull(), 72);
    }

    // The rock, at the step and place the old one was looked at.
    if (rock) {
      await open(`${PILOT}&god&sun=noon`);
      const there = await js(b, `p.to(${rock.at}); return p.hash().hash;`);
      if (there !== rock.world) fail('the rock under the light is not looked at in the same world as the old rock');
      for (const time of ['noon', 'morning']) {
        await light(time);
        await close(`rock-${time}.png`, rock, 0, ROCK);
      }
      beside('rock.png', ['rock-old.png', 'rock-noon.png', 'rock-morning.png']);
    }

    // The bot at the controls, for the hull's own gun and a kill: a muzzle flash, then an explosion.
    await open(`${PILOT}&god&sun=noon&bot=standard`);
    const flash = await js(b, `const at = p.until((s) => s.light.lights.lit.some((l) => l.fade === 0 && l.light.reach > 60), 2400); return at;`);
    if (flash < 0) console.log('no muzzle flash of a main gun was caught');
    else {
      await shot('flash.png');
      await close('close-flash.png', await hull(), 72);
    }
    // A few steps on from its start, so the fireball is drawn at some size. Where it is, in the sim's own axes (the light's are the view's).
    const blast = await js(b, `const big = (l) => l.fade > 0 && l.light.reach > 50 && l.age < l.hold; const at = p.until((s) => s.light.lights.lit.some(big), 3600); if (at < 0) return null; p.to(at + 4); const l = s.light.lights.lit.find(big) ?? s.light.lights.lit.find((l) => l.fade > 0); return l ? { x: -l.light.y, y: l.light.x } : null;`);
    if (!blast) fail('no explosion was caught');
    else {
      for (const [time, name] of [['noon', 'day'], ['night', 'night']]) {
        await light(time);
        await shot(`explosion-${name}.png`);
        await close(`close-explosion-${name}.png`, blast, 90, { left: 90, up: 90, w: 180, h: 180, scale: 3 });
      }
      beside('explosion.png', ['close-explosion-day.png', 'close-explosion-night.png']);
    }

    // The main gun swung, for the open air under it, on the same ground before anything comes at the hull, each
    // time across the way shadows fall: by morning ahead and to the left (the sun low on the right); at noon out to
    // the left (the sun ahead); by night out to the right, under the turret's own lamp, and the whole frame so.
    await open(`seed=11&biome=temperate&look=spring&god&sun=noon`);
    for (const [time, ahead, right, steps] of [['morning', 150, -150, 90], ['noon', 10, -160, 110], ['night', 15, 160, 200]]) {
      const at = await hull();
      await aim({ x: at.x + ahead, y: at.y + right }, steps);
      await light(time);
      await close(`close-gun-${time}.png`, await hull(), 72);
    }
    await shot('night-turret-swung.png');
    beside('gun.png', ['close-gun-morning.png', 'close-gun-noon.png', 'close-gun-night.png']);

    // A night battle (the sim's night: sight closed in), the hull's spotlights and the vehicles' headlights lit and
    // put out. The hull's own guns are held quiet from the start (the tests' `hush`, and no trigger pulled),
    // so what comes into the beams lives to be looked at.
    await open(`${JEEP}&spawn=lightTank:2,infantry:3&condition=night&god`);
    await b.evaluate(`import('/tests/sim/hush.ts').then((m) => m.hush(window.__pilot.scene().world))`);
    // The hull's three come first among the lamps; the rest are headlights.
    const night = await js(b, `p.to(${HELD}); const spots = s.light.last.lights.filter((l) => l.spot); return { time: s.light.time, reach: spots.map((l) => Math.round(l.reach)), condition: s.world.condition && s.world.condition.id };`);
    console.log(`the night battle (${night.condition}): the light's time is ${night.time}; the hull's three spotlights reach ${night.reach.slice(0, 3).join(', ')} px (the sim's sight by night is 140 from the hull's middle), and ${night.reach.length - 3} headlights are lit on the vehicles in sight`);
    if (night.time !== 'night' || night.reach.length < 3 || night.reach.slice(0, 3).some((r) => r > 140)) fail('a night battle did not light the three spotlights within its sight');
    await shot('night-battle.png');
    await js(b, `p.lamps(false);`);
    const out = await js(b, `return s.light.last.lights.filter((l) => l.spot).length;`);
    if (out !== 0) fail('the lever did not put the lamps out');
    await shot('night-battle-lamps-out.png');
    await js(b, `p.lamps(true);`);
    beside('night-battle-lamps.png', ['night-battle.png', 'night-battle-lamps-out.png']);
    /** A unit and the ground round it, the lamps lit and then out. */
    const BEAM = { left: 130, up: 130, w: 260, h: 260, scale: 3 };
    const inBeam = async (name, unit) => {
      await close(`close-${name}-lamps.png`, unit, 0, BEAM);
      await js(b, `p.lamps(false);`);
      await close(`close-${name}-lamps-out.png`, unit, 0, BEAM);
      await js(b, `p.lamps(true);`);
      beside(`${name}-lamps.png`, [`close-${name}-lamps.png`, `close-${name}-lamps-out.png`]);
    };
    // A squad, with the turret's lamp swung onto it: the nearest the battle has brought within the lamp's reach, or
    // else one set ahead of the hull for the picture, and said so.
    let squad = await js(b, `p.until(() => !!p.squad(), ${HELD} + 600); const e = p.squad(); return e && { x: e.x, y: e.y };`);
    const set = !squad;
    if (squad) console.log(`a squad stood within the turret lamp's reach of its own accord, at step ${await js(b, `return s.world.tick;`)}`);
    else {
      squad = await js(b, `return p.stage('infantry', 62, -22);`);
      console.log(`no squad stood within the turret lamp's reach of its own accord: for the picture one was set 62 ahead of the hull and 22 to its left and held there${squad ? '' : ' (there was none left alive)'}`);
    }
    if (squad) {
      await aim(squad, 45);
      if (set) await js(b, `p.stage('infantry', 62, -22);`);
      // The hull has driven on while the turret swung: the pointer once more, on where the squad is now.
      const there = (await js(b, `const e = p.squad(); return e && { x: e.x, y: e.y };`)) ?? squad;
      await aim(there, 10);
      await inBeam('squad', there);
    }
    // The jeep, with the turret's lamp swung onto it. It keeps 170 from the hull and runs at 110, and the night lets the
    // hull see 140: if the battle doesn't bring it into reach ahead, it is set there for the picture, and said so.
    let jeep = await js(b, `const near = () => { const j = p.jeep(); return !!j && !j.hidden && j.far < 100 && j.ahead > 30; }; p.until(near, s.world.tick + 900); return near() ? p.jeep() : null;`);
    const staged = !jeep;
    if (jeep) console.log(`the jeep came within ${Math.round(jeep.far)} px ahead of the hull of its own accord`);
    else {
      jeep = await js(b, `return p.stage('commandJeep', 80, 34);`);
      console.log(`the jeep did not come into reach ahead of the hull of its own accord: for the picture it was set 80 ahead of the hull and 34 to its right and held there${jeep ? '' : ' (there was none left alive)'}`);
    }
    if (jeep) {
      await aim(jeep, 90);
      // The hull has driven on while the turret swung: the jeep is set ahead of it again, and the pointer put on it
      // once more.
      const again = async () => (staged ? await js(b, `return p.stage('commandJeep', 80, 34);`) : await js(b, `return p.jeep();`)) ?? jeep;
      await aim(await again(), 15);
      const there = await again();
      const spot = await js(b, `const l = s.light.last.lights.filter((l) => l.spot)[2]; const h = s.world.behemoth; return l ? Math.round((l.spot.bearing - Math.atan2(${there.y} - h.y, ${there.x} - h.x)) * 180 / Math.PI) : null;`);
      console.log(`the turret's lamp points ${spot === null ? 'nowhere (it is out)' : `${((spot % 360) + 540) % 360 - 180} degrees off the line from the hull to the jeep`}`);
      await inBeam('jeep', there);
    }

    // The weather under the light (stage 3's section 6: the overcast, the motes in the light, the haze at LIGHT.storm.haze),
    // and at off as before the light. Each storm in its biome, between squalls and in one, the light off and on at the same sim step.
    for (const [name, query] of WEATHER) {
      await open(`seed=11&${query}&spawn=lightTank:2,infantry:3&god&quality=off`);
      const calm = await js(b, `p.to(${HELD}); return { world: p.hash().hash, squall: s.world.condition.squall };`);
      await shot(`weather-${name}-calm-off.png`);
      const squall = await js(b, `const at = p.until((s) => s.world.condition.squall >= 1, 3000); if (at < 0) return null; p.to(at + 45); return { at: s.world.tick, world: p.hash().hash };`);
      if (squall) await shot(`weather-${name}-squall-off.png`);
      else fail(`no squall blew in the ${name}`);
      await open(`seed=11&${query}&spawn=lightTank:2,infantry:3&god`);
      const lit = await js(b, `p.to(${HELD}); return { world: p.hash().hash, time: s.light.time };`);
      await shot(`weather-${name}-calm-on.png`);
      beside(`weather-${name}-calm.png`, [`weather-${name}-calm-off.png`, `weather-${name}-calm-on.png`]);
      let same = lit.world === calm.world;
      if (squall) {
        const there = await js(b, `p.to(${squall.at}); return p.hash().hash;`);
        same &&= there === squall.world;
        await shot(`weather-${name}-squall-on.png`);
        beside(`weather-${name}-squall.png`, [`weather-${name}-squall-off.png`, `weather-${name}-squall-on.png`]);
      }
      console.log(`weather, ${name}: between squalls at step ${HELD} (squall ${calm.squall})${squall ? `, in a squall at step ${squall.at}` : ''}; the light's time for this battle is ${lit.time} (the game's own draw); the worlds with the light off and on are ${same ? 'the same' : 'NOT the same'}`);
      if (!same) fail(`the ${name}'s pictures with the light off and on are not of the same world`);
    }

    // A browser with no WebGL2, asked for full (`atFull`): at off by itself, the game as it is without the light, old pictures and all.
    await b.send('Page.addScriptToEvaluateOnNewDocument', {
      source: `{ const real = HTMLCanvasElement.prototype.getContext; HTMLCanvasElement.prototype.getContext = function (kind, ...rest) { return kind === 'webgl2' ? null : real.call(this, kind, ...rest); }; }`,
    });
    await open(`${PILOT}&god&sun=noon`);
    const bare = await js(b, `p.to(${HELD}); return { lit: !!s.light, hash: p.hash().hash };`);
    await shot('no-webgl2.png');
    const asToday = !bare.lit && bare.hash === off;
    console.log(`without WebGL2, asked for full: ${bare.lit ? 'THE LIGHT IS ON' : 'no light'}, the world at the held step ${bare.hash}: ${asToday ? 'the game as it is today (compare no-webgl2.png with noon-off.png)' : 'NOT the game as it is today'}`);
    if (!asToday) fail('with no WebGL2 the game did not fall back to what it is today');
  });
  await withBrowser('behemoth-light-rank', REAL, async ({ b, open, close }) => {
    // The command jeep's rank mark among the units it commands, the light off and on: a feature of the game itself.
    // Drawn by the machine's own GPU where it has one: at this step the software one leaves out the back third of the
    // jeep (a quad whose texture comes late among the sixteen of one of Phaser's batches; the game's own GPU draws
    // it whole, and so does the software one with one texture fewer on screen), which would pass for the light's fault.
    const RANK = { left: 250, up: 70, w: 500, h: 300, scale: 2 };
    const marks = [];
    for (const [name, query] of [['off', '&quality=off'], ['on', '&sun=noon']]) {
      await open(`${JEEP}&god${query}`);
      const j = await js(b, `p.to(150); const j = p.jeep(); return j && { ...j, world: p.hash().hash, lit: !!s.light };`);
      if (name === 'off') console.log(`the jeep's rank mark is drawn by ${await b.evaluate(`(() => { const gl = window.__ui.game.renderer.gl; const e = gl.getExtension('WEBGL_debug_renderer_info'); return e ? gl.getParameter(e.UNMASKED_RENDERER_WEBGL) : 'an unnamed GPU'; })()`)}`);
      if (!j) {
        fail(`no command jeep stood in the battle for its rank mark (light ${name})`);
        continue;
      }
      marks.push(j.world);
      await close(`jeep-rank-${name}.png`, j, 0, RANK);
      await close(`jeep-rank-close-${name}.png`, j, 40);
    }
    if (marks.length === 2) {
      console.log(`the jeep's rank mark at step 150: the world with the light off ${marks[0]}, with it on ${marks[1]}`);
      if (marks[0] !== marks[1]) fail("the jeep's two pictures are not of the same world");
      beside('jeep-rank.png', ['jeep-rank-off.png', 'jeep-rank-on.png']);
      beside('jeep-rank-close.png', ['jeep-rank-close-off.png', 'jeep-rank-close-on.png']);
    }
  });
}

// ── Determinism ──────────────────────────────────────────────────────────────────────────────────

if (wanted('same')) {
  const STEPS = 1500;
  await withBrowser('behemoth-light-same', SOFTWARE, async ({ b, open }) => {
    const ends = [];
    // The looks have no URL param: each is set as the battle is taken hold of, as the dev console's lever sets it.
    for (const [name, query, look] of [['light off', '&quality=off'], ...LOOKS.map((l) => [l, '', l]), ['by night', '&sun=night']]) {
      await open(`${PILOT}&bot=standard${query}`);
      if (look) await js(b, `s.light.look = '${look}';`);
      const half = await js(b, `p.to(${STEPS / 2}); return p.hash();`);
      const end = await js(b, `p.to(${STEPS}); return { ...p.hash(), tick: s.world.tick, lit: !!s.light, spots: s.light ? s.light.last.lights.filter((l) => l.spot).length : 0, kills: s.world.stats.kills, alive: !s.world.behemoth.destroyed };`);
      console.log(`same battle, ${name.padEnd(9)} (light ${end.lit ? `on, ${end.spots} lamps at the end` : 'off'}): step ${STEPS / 2} world ${half.hash}; step ${end.tick} world ${end.hash} (${end.length} characters), ${end.kills} kills, hull ${end.alive ? 'alive' : 'destroyed'}`);
      ends.push(`${half.hash} ${end.hash} ${end.length}`);
    }
    const same = ends.every((e) => e === ends[0]);
    console.log(`determinism: the serialised world after ${STEPS} sim steps of the standard bot's play is ${same ? `the same with the light off, in each look (${LOOKS.join(', ')}), and by night with the spotlights and headlights on` : 'NOT the same'}`);
    if (!same) fail('the light changed the sim');
  });
}

// ── Cost ─────────────────────────────────────────────────────────────────────────────────────────

if (wanted('cost')) {
  const lines = [];
  const say = (line) => {
    console.log(line);
    lines.push(line);
  };
  const SECONDS = 8;
  const BATCH = 300;
  /**
   * Times a whole frame's work (the sim, the views, the light, Phaser's drawing) for some seconds, each frame
   * ending with a pixel read back from the game's canvas, which waits for the GPU to have done what was asked
   * of it (`gl.finish` does not wait in this browser). Inside it, the main thread's time in each part of the light.
   */
  const frames = (b) =>
    b.evaluate(`(async () => {
      const game = window.__ui.game; const s = window.__pilot.scene(); const gl = game.renderer.gl; const px = new Uint8Array(4);
      const frame = [], parts = { build: [], light: [], show: [] };
      const step = game.loop.callback;
      game.loop.callback = (t, d) => { const t0 = performance.now(); step(t, d); gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px); frame.push(performance.now() - t0); };
      if (s.light) for (const name of ['build', 'light', 'show']) {
        const real = s.light[name];
        s.light[name] = function (...a) { const t0 = performance.now(); const r = real.apply(this, a); parts[name].push(performance.now() - t0); return r; };
      }
      await new Promise((r) => setTimeout(r, ${SECONDS * 1000}));
      game.loop.callback = step;
      if (s.light) for (const name of ['build', 'light', 'show']) delete s.light[name];
      const median = (a) => a.length ? a.slice().sort((x, y) => x - y)[a.length >> 1] : 0;
      const mean = (a) => a.length ? a.reduce((x, y) => x + y, 0) / a.length : 0;
      return { frames: frame.length, frame: median(frame), build: mean(parts.build), light: mean(parts.light), show: mean(parts.show), tick: s.world.tick };
    })()`);
  /**
   * The light's GPU work on the frame the battle is at, the battle held: each a batch of the same thing over,
   * then one read back that waits for all of it, divided by the batch. The light worked (heights in, the
   * shader, as the layer does it); the heights into the layer's context alone; the layer's canvas into a
   * texture of Phaser's alone. `on` lets the battle go on afterwards.
   */
  const batches = (b, on = false) =>
    b.evaluate(`(() => {
      const s = window.__pilot.scene(); const game = window.__ui.game; const gl = game.renderer.gl;
      s.scene.pause();
      const { canvas, layer } = s.light.pilot; const own = canvas.getContext('webgl2'); const f = s.light.last; const px = new Uint8Array(4);
      const timed = (wait, work) => { work(); wait(); const t0 = performance.now(); for (let i = 0; i < ${BATCH}; i++) work(); wait(); return (performance.now() - t0) / ${BATCH}; };
      const light = timed(() => layer.read(), () => layer.render(f));
      const bound = own.getParameter(own.TEXTURE_BINDING_2D); const tex = own.createTexture(); own.bindTexture(own.TEXTURE_2D, tex);
      const into = timed(() => own.readPixels(0, 0, 1, 1, own.RGBA, own.UNSIGNED_BYTE, px), () => own.texImage2D(own.TEXTURE_2D, 0, own.RGBA, own.RGBA, own.UNSIGNED_BYTE, f.heights));
      own.bindTexture(own.TEXTURE_2D, bound); own.deleteTexture(tex);
      layer.render(f);
      const was = gl.getParameter(gl.TEXTURE_BINDING_2D); const mine = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, mine);
      const back = timed(() => gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px), () => gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, canvas));
      gl.bindTexture(gl.TEXTURE_2D, was); gl.deleteTexture(mine);
      if (${on}) s.scene.resume();
      return { light, into, back, lights: f.lights.length, lamps: f.lights.filter((l) => l.spot).length, heights: f.heights.width + ' x ' + f.heights.height, picture: canvas.width + ' x ' + canvas.height };
    })()`);
  const ms = (n) => n.toFixed(2).padStart(7);
  const run = async (args, wantReal) => {
    let real = false;
    await withBrowser('behemoth-light-cost', args, async ({ b }) => {
      /** The same battle from its start each time, three seconds in before the clock starts, so every row is of the same stretch of it. */
      const start = async (query, tests, dark = false, look = null) => {
        await b.evaluate('localStorage.clear()').catch(() => {});
        await b.goto(`${game.url}?${atFull(`${MEASURED}&god&bot=standard${query}`)}&dev`);
        await b.waitFor('!!window.__ui && !!window.__ui.game.scene.getScenes(true).find((s) => s.world)');
        await b.evaluate(PAGE);
        // The looks have no URL param: set as the dev console's lever sets it.
        if (look) await b.evaluate(`window.__pilot.scene().light.look = '${look}'`);
        if (tests) await b.evaluate('window.__pilot.scene().light.tests = true');
        if (dark) await b.evaluate(`Object.assign(window.__pilot.scene().light.lamps.levers, { hull: 'off', enemy: 'off', traffic: 'off' })`);
        await b.evaluate('new Promise((r) => setTimeout(r, 3000))');
      };
      await start('&quality=off', false);
      const gpu = await b.evaluate(`(() => { const gl = window.__ui.game.renderer.gl; const e = gl.getExtension('WEBGL_debug_renderer_info'); return e ? gl.getParameter(e.UNMASKED_RENDERER_WEBGL) : 'unknown'; })()`);
      real = !/swiftshader|llvmpipe|software/i.test(gpu);
      if (wantReal && !real) return;
      say(`GPU: ${gpu}${real ? '' : " (software: the drawing is done on the CPU, so these are not a graphics card's figures)"}`);
      say(`${named ? `The battle ?${named}` : 'The pilot battle'} played by the standard bot at 1152 x 648, the same ${SECONDS} s of it each row. Milliseconds (a frame at 60 a second has 16.67).`);
      say(`frame: all of a frame's work (sim, views, light, Phaser's drawing) and the GPU's, the median.`);
      say(`in the frame, the main thread's time (means; the page's clock ticks in tenths of a millisecond): heights = building the height picture; light = handing it to the layer and asking for the light; back = copying the layer's canvas (the light, and under it what the lights add) into Phaser's texture and placing its two halves.`);
      say(`on the GPU, the battle held, each a mean of ${BATCH} done at once and waited for: worked = the layer's whole frame (heights in, the light); in = the heights into the layer's context alone; back = the layer's canvas into a texture of Phaser's alone.\n`);
      say(`${'run'.padEnd(38)}   frame | heights   light    back |  worked      in    back`);
      const off = await frames(b);
      say(`${'light off'.padEnd(38)} ${ms(off.frame)} |       -       -       - |       -       -       -   (${off.frames} frames, to sim step ${off.tick})`);
      for (const look of LOOKS) {
        const rows = [
          ['the sun alone', '&sun=noon', false, false],
          ['the sun and eight lights', '&sun=noon', true, false],
          ['the moon alone', '&sun=night', false, true],
          ['the moon and every lamp', '&sun=night', false, false],
        ];
        for (const [name, sun, tests, dark] of rows) {
          await start(sun, tests, dark, look);
          // The bot has wrecked the vehicles by the end of the stretch, and their headlights with them: the lamps'
          // row is also measured at its start, with every vehicle still driving.
          if (name === 'the moon and every lamp') {
            const g = await batches(b, true);
            say(`${`${look}, moon and lamps, at the start`.padEnd(38)}       - |       -       -       - | ${ms(g.light)} ${ms(g.into)} ${ms(g.back)}   (the hull's three spotlights and ${g.lamps - 3} headlights, ${g.lights} lights in all)`);
          }
          const f = await frames(b);
          const g = await batches(b);
          say(`${`${look}, ${name}`.padEnd(38)} ${ms(f.frame)} | ${ms(f.build)} ${ms(f.light)} ${ms(f.show)} | ${ms(g.light)} ${ms(g.into)} ${ms(g.back)}   (${f.frames} frames, to sim step ${f.tick}; ${g.lights} lights at the end; heights ${g.heights}, light picture ${g.picture})`);
        }
      }
    });
    return real;
  };
  if (!(await run(REAL, true))) {
    say("The headless browser could not be given the machine's own GPU: the figures below are the software one's.");
    await run(SOFTWARE, false);
  }
  writeFileSync(resolve(out, 'cost.txt'), lines.join('\n') + '\n');
  console.log(resolve(out, 'cost.txt'));
}

await game.close();
if (failed) process.exit(1);
