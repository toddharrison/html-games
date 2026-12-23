// What burns, as light (src/render/light/fires.ts; docs/features/12-fire-and-plasma-lights.md "Fire and plasma as lights"),
// worked out in Node on this machine for a scripted scene: 0, 1, 10, 100, and 500 burning tiles in a block ahead of
// the hull (the sim never burns more than 160 at once: `FIRE.maxTiles`), with four plasma pools beside them, by day.
// For each: how many fire and plasma lights the layer is handed, their strengths (least, most), how many throw shadows
// at full and at low (by day, and by night under the hull's three spotlights), and the main thread's time a frame to
// work out the battle's whole list of lights (`BattleLight.light`, the heights not built, the layer stood in for),
// the median over many frames. No browser.
//
//   npm run lit:fires [-- --frames N]

import { resolve } from 'node:path';
import { performance } from 'node:perf_hooks';
import { createServer } from 'vite';

const root = resolve(import.meta.dirname, '..');
const args = process.argv.slice(2);
const at = args.indexOf('--frames');
const FRAMES = at < 0 ? 600 : Number(args[at + 1]);

/** Phaser for the pilot in Node (as scripts/lit-once-cost.mjs). */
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
  const { startLight } = await server.ssrLoadModule('/src/render/lightSwitch.ts');
  const { battleLayout, RESOLUTION } = await server.ssrLoadModule('/src/config.ts');
  const { TILE } = await server.ssrLoadModule('/src/render/tileFrames.ts');
  const { LIGHT } = await server.ssrLoadModule('/src/content/tuning.ts');
  const { WEAPONS } = await server.ssrLoadModule('/src/content/weapons.ts');
  const { createWorld } = await server.ssrLoadModule('/src/sim/world.ts');
  const { newRun } = await server.ssrLoadModule('/src/sim/run.ts');
  const { fireKey } = await server.ssrLoadModule('/src/sim/fire.ts');
  const { spawnPool } = await server.ssrLoadModule('/src/sim/pools.ts');
  const { shadowCasters } = await server.ssrLoadModule('@html-games/light/webgl');
  const { viewY } = await server.ssrLoadModule('/src/viewTransform.ts');

  const layout = battleLayout(RESOLUTION, TILE);
  const pilot = { look: 'soft', layer: { render: () => {} } };
  const scene = { textures: { exists: () => false } };

  /** The scene: `n` burning tiles ahead of the hull, twenty across, and four plasma pools beside them. */
  function world(n, night) {
    const w = createWorld({ frameWidth: 324, fieldRows: 21, seed: 1, behemoth: newRun(1, 'class2').behemoth, ...(night ? { condition: 'night' } : {}) });
    const b = w.behemoth;
    const [col, row] = [Math.floor(b.x / 16) + 2, 0];
    for (let i = 0; i < n; i++) {
      const [c, r] = [col + Math.floor(i / 20), row + (i % 20)];
      w.fires.set(fireKey(c, r), { col: c, row: r, age: 0 });
    }
    const spec = WEAPONS.plasmaThrower.projectile;
    for (let i = 0; i < 4; i++) spawnPool(w, b.x + 60 + 30 * i, b.y + 60, spec, { ...spec.pool, duration: 1e6 });
    return w;
  }

  /** The battle's light over `frames` frames at a quality: the last frame handed, and each frame's time. */
  async function play(n, quality, night, frames) {
    await startLight(quality, async () => ({ makeLight: () => pilot }));
    const w = world(n, night);
    const light = new BattleLight(pilot, scene, layout, w);
    light.time = night ? 'night' : 'noon';
    const [x0, y0] = [-104, Math.floor(viewY(w.behemoth.x) - 0.75 * layout.height) - 104];
    // Two seconds first: everything up to its full strength.
    for (let i = 0; i < 120; i++) light.light(x0, y0, w, 1 / 60);
    const times = [];
    for (let i = 0; i < frames; i++) {
      const t0 = performance.now();
      light.light(x0, y0, w, 1 / 60);
      times.push(performance.now() - t0);
    }
    times.sort((a, b) => a - b);
    return { f: light.last, ms: times[Math.floor(times.length / 2)] };
  }

  const fires = (f) => f.lights.filter((l) => 'key' in l);
  const shadows = (f) => {
    const t = shadowCasters([...f.lights, ...f.lines], f.casters);
    return f.lights.filter((l, i) => 'key' in l && t[i]).length;
  };
  const rows = [];
  for (const n of [0, 1, 10, 100, 500]) {
    const full = await play(n, 'full', false, FRAMES);
    const low = await play(n, 'low', false, 60);
    const nightFull = await play(n, 'full', true, 60);
    const nightLow = await play(n, 'low', true, 60);
    const lit = fires(full.f);
    const s = lit.map((l) => l.strength);
    const plasma = lit.filter((l) => l.color[2] === 1).length;
    rows.push([
      n,
      `${lit.length} (${lit.length - plasma} fire, ${plasma} plasma)`,
      s.length ? `${Math.min(...s).toFixed(3)} to ${Math.max(...s).toFixed(3)}` : '-',
      `${shadows(full.f)} / ${shadows(low.f)}`,
      `${shadows(nightFull.f)} / ${shadows(nightLow.f)}`,
      `${full.ms.toFixed(3)} ms`,
    ]);
  }
  const head = ['tiles burning', 'fire and plasma lights handed', 'strength', 'shadows full / low (day)', 'shadows full / low (night)', 'light() a frame'];
  const width = head.map((h, i) => Math.max(h.length, ...rows.map((r) => String(r[i]).length)));
  console.log(`Four plasma pools beside the tiles; LIGHT.fire.most ${LIGHT.fire.most}, LIGHT.casters ${LIGHT.casters}, LIGHT.lowCasters ${LIGHT.lowCasters}; the median of ${FRAMES} frames at full by day, Node ${process.version}:`);
  console.log('  ' + head.map((h, i) => h.padEnd(width[i])).join('  '));
  for (const r of rows) console.log('  ' + r.map((v, i) => String(v).padEnd(width[i])).join('  '));
} finally {
  await server.close();
}
