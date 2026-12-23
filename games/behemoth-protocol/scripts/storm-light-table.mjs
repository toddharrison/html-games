// Storms and lightning made of light (docs/features/12-storms-and-lightning.md "Storms and lightning made of light"), measured in
// Node from the pictures' own colours and the light as the layer works it (the light package's CPU twin, `lightHeights`,
// the soft look; tests/render/nightMeasure.ts): how bright (0 to 1, the Rec. 709 luma of what is drawn) open ground is
// in each biome's storm under a clear noon, between squalls, at a squall's height, and at a squall's height 60 px and
// 200 px from a lightning strike at its brightest; the same ground in a shadow (a tall wall's just toward the sun) in
// each; a mote's colour away from any light and beside a fire (seed 37's village set alight), by day in a squall and
// under `?sun=night`; and how far up a unit glimpsed only for a lightning flash gets, by stepping the sim and
// render/reveal.ts across a strike's flash (as reveal.ts is when this is run). No browser.
//
//   npm run lit:storm

import { resolve } from 'node:path';
import { performance } from 'node:perf_hooks';
import { createServer } from 'vite';

const root = resolve(import.meta.dirname, '..');

/** Phaser for the pilot in Node (as scripts/night-light-table.mjs). */
const phaserStub = {
  name: 'phaser-stub',
  enforce: 'pre',
  resolveId: (id) => (id === 'phaser' ? '\0phaser-stub' : null),
  load: (id) =>
    id === '\0phaser-stub'
      ? "export default { Textures: { CanvasTexture: class {}, FilterMode: { LINEAR: 1 } }, GameObjects: { Image: class {} }, BlendModes: { ADD: 1, NORMAL: 0, MULTIPLY: 2, SCREEN: 3 }, TintModes: { FILL: 1, MULTIPLY: 0 }, Scenes: { Events: { POST_UPDATE: 'postupdate', SHUTDOWN: 'shutdown' } }, Scene: class {} };"
      : null,
};

const server = await createServer({ root, logLevel: 'error', server: { middlewareMode: true, hmr: false }, appType: 'custom', plugins: [phaserStub], ssr: { noExternal: ['phaser'] } });
try {
  const m = await server.ssrLoadModule('/tests/render/nightMeasure.ts');
  const { BIOME_IDS } = await server.ssrLoadModule('/src/content/biomes.ts');
  const { CONDITION, LIGHT } = await server.ssrLoadModule('/src/content/tuning.ts');
  const { overcast, sunOf } = await server.ssrLoadModule('/src/render/light/lights.ts');
  const { moteColor, STORM } = await server.ssrLoadModule('/src/render/weatherView.ts');
  const { revealed, stepReveal } = await server.ssrLoadModule('/src/render/reveal.ts');
  const { devSquall, devStrike } = await server.ssrLoadModule('/src/sim/dev.ts');
  const { spawnEnemy } = await server.ssrLoadModule('/src/sim/enemies.ts');
  const { IDLE_COMMAND } = await server.ssrLoadModule('/src/sim/behemoth.ts');
  const { newRun } = await server.ssrLoadModule('/src/sim/run.ts');
  const { createWorld, stepWorld } = await server.ssrLoadModule('/src/sim/world.ts');

  const OPEN = { x: 100, y: -300 };
  const f = (v) => v.toFixed(3);
  const table = (head, rows) => {
    console.log(`| ${head.join(' | ')} |`);
    console.log(`|${head.map(() => '---').join('|')}|`);
    for (const r of rows) console.log(`| ${r.join(' | ')} |`);
    console.log('');
  };
  const rgb = (c) => [((c >> 16) & 0xff) / 255, ((c >> 8) & 0xff) / 255, (c & 0xff) / 255];
  const hex = (c) => `#${c.toString(16).padStart(6, '0')}`;
  /** A storm's light in `biome` at `time`, `squall` 0 to 1, as the battle works it. */
  const storm = (biome, time, squall) => overcast(sunOf(time), time === 'night' ? LIGHT.nightLeast : LIGHT.least, 1, squall, rgb(STORM[biome].color));
  const S = LIGHT.strike;
  /** A strike at its brightest, `d` px from the point measured. */
  const strike = (d) => ({ x: OPEN.x + d, y: OPEN.y, z: S.z, color: S.color, strength: S.strength, add: S.add, reach: S.reach, shadows: false });

  console.log(`LIGHT.storm: ${JSON.stringify(LIGHT.storm)}`);
  console.log(`LIGHT.strike: ${JSON.stringify(LIGHT.strike)}\n`);
  console.log("Open ground (in a shadow, a tall wall's just toward the sun), brightness 0 to 1, by noon's sun:\n");
  table(
    ['biome', 'clear noon', 'between squalls', "a squall's height", 'squall, 60 px from a strike', 'squall, 200 px from a strike', "squall's share of clear"],
    BIOME_IDS.map((biome) => {
      const g = m.grounds(biome).ground;
      const cases = [{ sun: sunOf('noon'), least: LIGHT.least }, storm(biome, 'noon', 0), storm(biome, 'noon', 1), { ...storm(biome, 'noon', 1), lights: [strike(60)] }, { ...storm(biome, 'noon', 1), lights: [strike(200)] }];
      const cell = (how) => `${f(m.groundAt(g, OPEN, how))} (${f(m.groundAt(g, OPEN, { ...how, shadowed: true, wallAt: 3 }))})`;
      return [biome, ...cases.map(cell), f(m.groundAt(g, OPEN, cases[2]) / m.groundAt(g, OPEN, cases[0]))];
    }),
  );

  console.log("A squall's height at each time of day, temperate: open ground's share of the same time's clear light, and a shadow's share of the open ground beside it:\n");
  table(
    ['time', 'open / clear', 'shadow / open', 'shadow / open, clear'],
    ['morning', 'noon', 'afternoon', 'night'].map((time) => {
      const g = m.grounds('temperate').ground;
      const day = { sun: sunOf(time), least: time === 'night' ? LIGHT.nightLeast : LIGHT.least };
      const sq = storm('temperate', time, 1);
      const share = (how) => m.groundAt(g, OPEN, { ...how, shadowed: true, wallAt: 3 }) / m.groundAt(g, OPEN, how);
      return [time, f(m.groundAt(g, OPEN, sq) / m.groundAt(g, OPEN, day)), f(share(sq)), f(share(day))];
    }),
  );

  // A mote beside the biggest of seed 37's village fires (by night, as nightMeasure lights it; fires are the same by day).
  const night = m.nightLights();
  const fireAt = night.byFire;
  console.log("A mote's colour (its own, then in the light: luma in brackets), away from every light and beside a fire, in a squall by day (noon) and under ?sun=night:\n");
  table(
    ['biome', 'its own', 'squall by day, away', 'squall by day, by a fire', 'squall by night, away', 'squall by night, by a fire'],
    BIOME_IDS.map((biome) => {
      const p = STORM[biome].particle;
      const cell = (c) => `${hex(c)} (${f(m.luma(rgb(c)))})`;
      const sky = (time, lights) => ({ time, ...storm(biome, time, 1), storm: 1, lights });
      return [biome, cell(p), cell(moteColor(p, sky('noon', []), fireAt.x, fireAt.y)), cell(moteColor(p, sky('noon', night.fires), fireAt.x, fireAt.y)), cell(moteColor(p, sky('night', []), fireAt.x, fireAt.y)), cell(moteColor(p, sky('night', night.fires), fireAt.x, fireAt.y))];
    }),
  );

  // The motes' cost on the main thread: a squall's 260 motes coloured among the village's fires and a strike, each frame.
  {
    const lights = [...night.fires, strike(0)];
    const sky = { time: 'noon', ...storm('temperate', 'noon', 1), storm: 1, lights };
    const times = [];
    for (let k = 0; k < 400; k++) {
      const t0 = performance.now();
      for (let i = 0; i < 260; i++) moteColor(0x9fb4c8, sky, fireAt.x - 160 + (i * 37) % 324, fireAt.y - 120 + (i * 53) % 240);
      times.push(performance.now() - t0);
    }
    times.sort((a, b) => a - b);
    console.log(`The motes in the light: 260 motes among ${lights.length} lights, ${times[times.length >> 1].toFixed(3)} ms a frame on the main thread, the median of 400 (Node ${process.version}).\n`);
  }

  // The glimpse: a thunderstorm at a squall's height, a light tank in the frame past the squall's sight, hidden; a strike
  // thrown ahead; the sim and reveal.ts stepped across its flash, the tank's share drawn (revealed) at its most.
  const w = createWorld({ frameWidth: 324, fieldRows: 21, seed: 1, behemoth: newRun(1, 'class2').behemoth, recipe: { biome: 'temperate', approach: null }, condition: 'thunderstorm' });
  w.encounter.off = true;
  w.behemoth.autoEnabled.fill(false);
  devSquall(w, 'now');
  const e = spawnEnemy(w, 'lightTank', w.behemoth.x + 240, w.behemoth.y + 90);
  const dt = 1 / 60;
  const step = () => {
    stepWorld(w, IDLE_COMMAND);
    w.events.length = 0;
    stepReveal(w, dt);
  };
  for (let i = 0; i < 30; i++) step();
  const before = { hidden: e.hidden, shown: revealed(e) };
  devStrike(w, 'ahead');
  let most = 0;
  let shownFor = 0;
  // From the strike's mark through its flash and the fade after it (before the tank, driving in, comes inside sight by itself).
  for (let t = 0; t < CONDITION.lightning.warn + CONDITION.lightning.flash + LIGHT.reveal.seconds + 0.05; t += dt) {
    step();
    most = Math.max(most, revealed(e));
    if (!e.hidden) shownFor += dt;
  }
  console.log(`A unit glimpsed only for a lightning flash (a light tank ${Math.round(Math.hypot(e.x - w.behemoth.x, e.y - w.behemoth.y))} px from the hull in a squall, hidden before: ${before.hidden}, drawn ${f(before.shown)}): the sim shows it ${f(shownFor)} s; it is drawn at most ${f(most)} of the way up (render/reveal.ts \`revealed\` as it is now), and ${f(revealed(e))} a fade's length after the flash.`);
} finally {
  await server.close();
}
