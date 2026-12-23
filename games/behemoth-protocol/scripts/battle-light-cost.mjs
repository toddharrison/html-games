// The battle's own lights and the fade (src/render/light/fade.ts, drawn.ts, lights.ts; docs/features/12-battle-lights.md
// "The battle's own lights, and no light that pops"), worked out in Node on this machine for three scripted scenes:
// section 3's own (500 burning tiles ahead of the hull, four plasma pools beside them) by day, the same by night (the
// hull's three spotlights lit), and a heavy scene: the same by night with seven vehicles' headlights near the hull, a
// dozen beams (the hull's lasers held), an EMP rolling out and the detonation going off again and again so both are
// always alight, and a blast every half second; and section 5's: a burning town by night (seed 37's temperate village,
// the console's *Fire ahead* and *Smoke ahead*) with three light tanks just given away by firing, each carrying its
// small light (the smoke's shade is not the light's: `npm run lit:night` times it); and section 6's: a thunderstorm by
// day at a squall's height (`?squall=now`) with three light tanks near, a lightning strike always alight (one more each
// flash, leaping on through two of the tanks) under the overcast; and section 7's: a night town with its traffic
// (seed 5's temperate city, the standard bot played to its busiest moment: eleven cars under way, the hull's lamps, the
// cars' headlights), and the same with a hundred cars under way round the hull; and section 8's: the same night city
// with its streetlights (its real posts, render/streetLamps.ts, stepped beside the sim, the standard bot driving on so the
// view moves every frame), the same with the streetlights' lever off, and the same with ten times its posts (each post
// nine more times along its street, a plain list); and section 10's: a Pursuit by night on open ground (seed 4, the
// Monolith behind, its three searchlights stepped beside the sim, render/searchlights.ts, the standard bot driving on, 20 s
// in), and the same with the searchlights' lever off. For each: how many lights and lines the layer is handed, how many throw
// shadows at full and at low, and the main thread's time a frame to work out the battle's whole list of lights
// (`BattleLight.light`, the heights not built, the layer stood in for), the median over many frames. No browser.
//
//   npm run lit:battle [-- --frames N]

import { resolve } from 'node:path';
import { performance } from 'node:perf_hooks';
import { createServer } from 'vite';

const root = resolve(import.meta.dirname, '..');
const args = process.argv.slice(2);
const at = args.indexOf('--frames');
const FRAMES = at < 0 ? 600 : Number(args[at + 1]);

/** Phaser for the pilot in Node (as scripts/fire-light-cost.mjs). */
const phaserStub = {
  name: 'phaser-stub',
  enforce: 'pre',
  resolveId: (id) => (id === 'phaser' ? '\0phaser-stub' : null),
  load: (id) =>
    id === '\0phaser-stub'
      ? 'export default { Textures: { CanvasTexture: class {} }, GameObjects: { Image: class {} }, BlendModes: { ADD: 1, NORMAL: 0, MULTIPLY: 2, SCREEN: 3 }, TintModes: { FILL: 1, MULTIPLY: 0 }, Scene: class {} };'
      : null,
};

/** Node has no ImageData: one that holds a size (the heights are not built here). */
globalThis.ImageData = class {
  constructor(width, height) {
    this.width = width;
    this.height = height;
    this.data = new Uint8ClampedArray(width * height * 4);
  }
};

const server = await createServer({ root, logLevel: 'error', server: { middlewareMode: true, hmr: false }, appType: 'custom', plugins: [phaserStub], ssr: { noExternal: ['phaser'] } });
try {
  const { BattleLight } = await server.ssrLoadModule('/src/render/light/pilot.ts');
  const { NOTHING_DRAWN } = await server.ssrLoadModule('/src/render/light/drawn.ts');
  const { startLight } = await server.ssrLoadModule('/src/render/lightSwitch.ts');
  const { battleLayout, RESOLUTION } = await server.ssrLoadModule('/src/config.ts');
  const { TILE } = await server.ssrLoadModule('/src/render/tileFrames.ts');
  const { LIGHT } = await server.ssrLoadModule('/src/content/tuning.ts');
  const { WEAPONS } = await server.ssrLoadModule('/src/content/weapons.ts');
  const { createWorld } = await server.ssrLoadModule('/src/sim/world.ts');
  const { newRun } = await server.ssrLoadModule('/src/sim/run.ts');
  const { fireKey } = await server.ssrLoadModule('/src/sim/fire.ts');
  const { spawnPool } = await server.ssrLoadModule('/src/sim/pools.ts');
  const { spawnEnemy } = await server.ssrLoadModule('/src/sim/enemies.ts');
  const { viewY } = await server.ssrLoadModule('/src/viewTransform.ts');
  const { battleWorldOptions } = await server.ssrLoadModule('/src/sim/battleSetup.ts');
  const { devFire, devSmoke, devSquall } = await server.ssrLoadModule('/src/sim/dev.ts');
  const { demoCommand } = await server.ssrLoadModule('/src/input/demoBot.ts');
  const { stepWorld } = await server.ssrLoadModule('/src/sim/world.ts');
  const { LINK } = await server.ssrLoadModule('/src/sim/terrain.ts');
  const { CONCEALMENT, CONDITION } = await server.ssrLoadModule('/src/content/tuning.ts');
  const { StreetPosts } = await server.ssrLoadModule('/src/render/streetLamps.ts');
  const { Searchlights } = await server.ssrLoadModule('/src/render/searchlights.ts');

  /** Section 8's and 10's scenes: each world's posts or searchlights, how it is driven, and the kind's lever. */
  const streets = new WeakMap();

  const layout = battleLayout(RESOLUTION, TILE);
  const pilot = { look: 'soft', layer: { render: () => {} } };
  const scene = { textures: { exists: () => false } };

  /** Section 3's scene: 500 burning tiles ahead of the hull, twenty across, and four plasma pools beside them; with `heavy`, seven vehicles near the hull. */
  function world(night, heavy) {
    if (heavy === 'search' || heavy === 'search off') {
      // A Pursuit by night on open ground, its searchlights stepped beside the sim from the start.
      const t = createWorld(battleWorldOptions(newRun(4, 'class2'), 324, 21, { recipe: { biome: 'temperate', approach: null }, mode: 'pursuit', condition: 'night' }));
      const search = new Searchlights(t);
      const step = () => {
        stepWorld(t, demoCommand(t));
        search.step(t);
        t.events.length = 0;
      };
      while (t.tick < 1200) step();
      streets.set(t, { search, step, off: heavy === 'search off', kind: 'search' });
      return t;
    }
    if (heavy === 'street' || heavy === 'street off' || heavy === 'street ten') {
      // The night city at section 7's moment, its posts placed beside the sim from the start.
      const t = createWorld({ frameWidth: 480, fieldRows: 21, seed: 5, behemoth: newRun(5, 'class2').behemoth, recipe: { biome: 'temperate', approach: 'urban' }, condition: 'night' });
      t.encounter.off = true;
      t.behemoth.autoEnabled.fill(false);
      for (let i = 0; i < 2; i++) spawnEnemy(t, 'lightTank', t.behemoth.x + 140, t.behemoth.y - 30 + 60 * i);
      const posts = new StreetPosts(t.terrain);
      // Ten times the posts: each nine more times along its own street, 6 px apart (a plain list, made again when the posts change).
      const ten = { lamps: [], version: -1 };
      const follow = () => {
        if (heavy !== 'street ten' || ten.version === posts.version) return;
        ten.lamps = posts.lamps.flatMap((p) => Array.from({ length: 10 }, (_, k) => ({ ...p, key: `${p.key}#${k}`, x: p.x + 6 * k })));
        ten.version = posts.version;
      };
      const step = () => {
        stepWorld(t, demoCommand(t));
        posts.step(t);
        t.events.length = 0;
        follow();
      };
      while (t.tick < 552) step();
      streets.set(t, { street: heavy === 'street ten' ? ten : posts, step, off: heavy === 'street off', kind: 'street' });
      return t;
    }
    if (heavy === 'traffic' || heavy === 'cars') {
      // The night town of tests/render/lamps.test.ts at its busiest (9.2 s in: `npm run lit:lamps`).
      const t = createWorld({ frameWidth: 480, fieldRows: 21, seed: 5, behemoth: newRun(5, 'class2').behemoth, recipe: { biome: 'temperate', approach: 'urban' }, condition: 'night' });
      t.encounter.off = true;
      t.behemoth.autoEnabled.fill(false);
      for (let i = 0; i < 2; i++) spawnEnemy(t, 'lightTank', t.behemoth.x + 140, t.behemoth.y - 30 + 60 * i);
      while (t.tick < 552) {
        stepWorld(t, demoCommand(t));
        t.events.length = 0;
      }
      const b = t.behemoth;
      if (heavy === 'cars') for (let i = 0; i < 100; i++) t.civilians.push({ id: t.nextId++, x: b.x - 40 + 3 * i, y: b.y + ((i * 37) % 160) - 80, heading: (i % 4) * (Math.PI / 2), speed: 30, dir: LINK.fwd, col: 0, row: 0, variant: 0 });
      return t;
    }
    if (heavy === 'storm') {
      const t = createWorld({ frameWidth: 324, fieldRows: 21, seed: 1, behemoth: newRun(1, 'class2').behemoth, condition: 'thunderstorm' });
      t.encounter.off = true;
      devSquall(t, 'now');
      for (let i = 0; i < 3; i++) spawnEnemy(t, 'lightTank', t.behemoth.x + 90 + 25 * i, t.behemoth.y - 40 + 40 * i);
      return t;
    }
    if (heavy === 'town') {
      const t = createWorld(battleWorldOptions(newRun(37, 'class2'), 324, 21, { recipe: { biome: 'temperate', approach: null }, condition: 'night' }));
      t.encounter.off = true;
      devFire(t);
      devSmoke(t);
      for (let i = 0; i < 3; i++) {
        const e = spawnEnemy(t, 'lightTank', t.behemoth.x + 90 + 30 * i, t.behemoth.y - 50 + 50 * i);
        e.hidden = false;
        e.exposed = 1e6 * CONCEALMENT.afterFire;
      }
      return t;
    }
    const w = createWorld({ frameWidth: 324, fieldRows: 21, seed: 1, behemoth: newRun(1, 'class2').behemoth, ...(night ? { condition: 'night' } : {}) });
    const b = w.behemoth;
    const [col, row] = [Math.floor(b.x / 16) + 2, 0];
    for (let i = 0; i < 500; i++) {
      const [c, r] = [col + Math.floor(i / 20), row + (i % 20)];
      w.fires.set(fireKey(c, r), { col: c, row: r, age: 0 });
    }
    const spec = WEAPONS.plasmaThrower.projectile;
    for (let i = 0; i < 4; i++) spawnPool(w, b.x + 60 + 30 * i, b.y + 60, spec, { ...spec.pool, duration: 1e6 });
    if (heavy) for (let i = 0; i < 7; i++) spawnEnemy(w, 'lightTank', b.x + 50 + 12 * i, b.y - 60 + 20 * i);
    return w;
  }

  /** A dozen beams of the hull's, held (a beam laser's steady beam), fanned out ahead. */
  const beams = (b) => Array.from({ length: 12 }, (_, i) => ({ key: `laser:${i}`, kind: ['pulse', 'beam', 'heavy'][i % 3], x0: b.x + 20, y0: b.y, x1: b.x + 220, y1: b.y - 110 + 20 * i, strength: 1 }));

  /** The battle's light over `frames` frames at a quality: the last frame handed, and each frame's time. */
  async function play(quality, night, heavy, frames) {
    await startLight(quality, async () => ({ makeLight: () => pilot }));
    const w = world(night, heavy);
    const b = w.behemoth;
    const light = new BattleLight(pilot, scene, layout, w);
    light.time = night ? 'night' : 'noon';
    const lit = streets.get(w);
    if (lit?.off) light.lamps.levers[lit.kind] = 'off';
    let [x0, y0] = [-104, Math.floor(viewY(b.x) - 0.75 * layout.height) - 104];
    const drawn = heavy === true ? { ...NOTHING_DRAWN, beams: beams(b), reactor: { x: b.x - 15, y: b.y } } : lit?.search ? { ...NOTHING_DRAWN, search: lit.search } : lit ? { ...NOTHING_DRAWN, street: lit.street } : NOTHING_DRAWN;
    let i = 0;
    const step = () => {
      // Section 8's and 10's: the battle goes on and the view with it.
      if (lit) {
        lit.step();
        y0 = Math.floor(viewY(b.x) - 0.75 * layout.height) - 104;
      }
      if (heavy === 'storm' && i % Math.round(60 * CONDITION.lightning.flash) === 0) {
        const [e0, e1] = w.enemies;
        light.lights.strike([{ x: b.x + 80, y: b.y - 50 }, { x: e0.x, y: e0.y }, { x: e1.x, y: e1.y }]);
      }
      if (heavy === true) {
        if (i % 60 === 0) light.lights.emp(b.x, b.y, 130, 0.42, 0.836);
        if (i % 90 === 0) light.lights.detonation(b.x, b.y - 30);
        if (i % 30 === 0) light.lights.blast(b.x + 90, b.y + 20, 14, 0.3);
      }
      i++;
      light.lights.step(1 / 60);
    };
    // Two seconds first: everything up to its full strength.
    for (let k = 0; k < 120; k++) {
      step();
      light.light(x0, y0, w, 1 / 60, drawn);
    }
    const times = [];
    let most = { lights: 0, lines: 0, shadows: 0 };
    for (let k = 0; k < frames; k++) {
      step();
      const t0 = performance.now();
      light.light(x0, y0, w, 1 / 60, drawn);
      times.push(performance.now() - t0);
      const f = light.last;
      most = { lights: Math.max(most.lights, f.lights.length), lines: Math.max(most.lines, f.lines.length), shadows: Math.max(most.shadows, [...f.lights, ...f.lines].filter((l) => l.shadows).length) };
    }
    times.sort((a, c) => a - c);
    return { most, ms: times[Math.floor(times.length / 2)] };
  }

  const rows = [];
  for (const [name, night, heavy] of [
    ['fires alone (500 tiles), by day', false, false],
    ['fires alone (500 tiles), by night', true, false],
    ['heavy: fires by night, 7 vehicles, 12 beams, EMP, detonation, blasts', true, true],
    ['a burning town by night (seed 37) with its smoke, 3 units given away by firing', true, 'town'],
    ['a thunderstorm squall by day, 3 tanks, a strike always alight', false, 'storm'],
    ['a night town with its traffic (seed 5 at its busiest, 11 cars under way)', true, 'traffic'],
    ['the same with 100 more cars under way round the hull', true, 'cars'],
    ['the night city with its streetlights (seed 5, its posts, the bot driving on)', true, 'street'],
    ['the same, the streetlights off', true, 'street off'],
    ['the same with ten times the posts', true, 'street ten'],
    ['a Pursuit by night (seed 4, 20 s in) with its searchlights, the bot driving on', true, 'search'],
    ['the same, the searchlights off', true, 'search off'],
  ]) {
    const full = await play('full', night, heavy, FRAMES);
    const low = await play('low', night, heavy, 120);
    rows.push([name, `${full.most.lights}`, `${full.most.lines}`, `${full.most.shadows} / ${low.most.shadows}`, `${full.ms.toFixed(3)} ms`]);
  }
  const head = ['scene', 'lights handed (most)', 'lines handed (most)', 'shadows full / low (most)', 'light() a frame'];
  const width = head.map((h, i) => Math.max(h.length, ...rows.map((r) => String(r[i]).length)));
  console.log(`LIGHT.casters ${LIGHT.casters}, LIGHT.lowCasters ${LIGHT.lowCasters}, LIGHT.fade.flashes ${LIGHT.fade.flashes}; the median of ${FRAMES} frames at full, Node ${process.version}:`);
  console.log('  ' + head.map((h, i) => h.padEnd(width[i])).join('  '));
  for (const r of rows) console.log('  ' + r.map((v, i) => String(v).padEnd(width[i])).join('  '));
} finally {
  await server.close();
}
