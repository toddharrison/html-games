// Night and smoke made of light (docs/features/12-night-and-smoke.md "Night and smoke made of light"), measured in Node from
// the pictures' own colours and the light as the layer works it (the light package's CPU twin, `lightHeights`, the soft
// look; tests/render/nightMeasure.ts): how bright (0 to 1, the Rec. 709 luma of what is drawn) open ground is in each
// biome at noon, under the moon alone, in a moon shadow, under the hull's turret lamp, and beside a fire (seed 37's
// village set alight, by night); a player's unit (the hull) and an enemy's (a light tank) on it in each; and thick smoke
// over it by day, by night with no fire, and by night over a fire. Then what each unit is made out by against its ground
// by night (the mean of how far its pixels are from the ground's brightness), the slimmest pair, and the smoke's shade's
// cost on the main thread. No browser.
//
//   npm run lit:night

import { resolve } from 'node:path';
import { performance } from 'node:perf_hooks';
import { loadGame, printTable } from '@html-games/tools';

const root = resolve(import.meta.dirname, '..');

const game = await loadGame(root, { phaser: '/scripts/phaser-stand-in.mjs' });
try {
  const m = await game.load('/tests/render/nightMeasure.ts');
  const { BIOME_IDS } = await game.load('/src/content/biomes.ts');
  const { LIGHT } = await game.load('/src/content/tuning.ts');
  const { HeatField } = await game.load('/src/render/effects/flameField.ts');
  const { paintShade, shadeDepth } = await game.load('/src/render/effects/smokeShade.ts');
  const { sunOf } = await game.load('/src/render/light/lights.ts');

  const night = m.nightLights();
  const OPEN = { x: 100, y: -300 };
  const cases = [
    ['noon', OPEN, m.NOON],
    ['moon', OPEN, m.MOON],
    ['moon shadow', OPEN, { ...m.MOON, shadowed: true }],
    ['hull lamp', night.inLamp, { ...m.MOON, lights: night.lamps }],
    ['by a fire', night.byFire, { ...m.MOON, lights: night.fires }],
  ];
  const f = (v) => v.toFixed(3);

  console.log(`The moon (sun.night): strength ${LIGHT.sun.night.strength}, sky ${LIGHT.sun.night.sky.join(', ')}; nightLeast ${LIGHT.nightLeast}; smoke ${JSON.stringify(LIGHT.smoke)}.\n`);
  console.log('Brightness, 0 to 1 (ground / hull / light tank):\n');
  printTable(
    ['biome', ...cases.map(([name]) => name)],
    BIOME_IDS.map((biome) => {
      const g = m.grounds(biome).ground;
      return [biome, ...cases.map(([, at, how]) => `${f(m.groundAt(g, at, how))} / ${f(m.unitAt('bh_hull', g, at, how).unit)} / ${f(m.unitAt('lt_body', g, at, how).unit)}`)];
    }),
  );

  console.log('Under the moon alone, as a share of noon (ground / road / water):\n');
  printTable(
    ['biome', 'share of noon'],
    BIOME_IDS.map((biome) => {
      const g = m.grounds(biome);
      return [biome, [g.ground, g.road, g.water].map((c) => f(m.groundAt(c, OPEN, m.MOON) / m.groundAt(c, OPEN, m.NOON))).join(' / ')];
    }),
  );

  console.log('Thick smoke over the ground (by day at noon / by night, no fire / by night, over a fire):\n');
  printTable(
    ['biome', 'thick smoke'],
    BIOME_IDS.map((biome) => {
      const g = m.grounds(biome).ground;
      return [biome, `${f(m.smokeAt(g, OPEN, m.NOON, false).luma)} / ${f(m.smokeAt(g, OPEN, m.MOON, true).luma)} / ${f(m.smokeAt(g, night.byFire, { ...m.MOON, lights: night.fires }, true).luma)}`];
    }),
  );

  // What each unit is made out by against its ground by night, and the slimmest of them.
  let slimmest = { apart: Infinity };
  const units = [...m.UNITS.player, ...m.UNITS.enemy];
  const apartRows = [];
  for (const biome of BIOME_IDS) {
    const g = m.grounds(biome).ground;
    for (const how of [m.MOON, { ...m.MOON, shadowed: true }]) {
      const where = `${biome}${how.shadowed ? ', moon shadow' : ', moon'}`;
      const row = [where];
      for (const key of units) {
        const u = m.unitAt(key, g, OPEN, how);
        row.push(`${f(u.apart)} (${Math.round((100 * u.apart) / u.ground)}%)`);
        if (u.apart < slimmest.apart) slimmest = { apart: u.apart, key, where, share: u.apart / u.ground };
      }
      apartRows.push(row);
    }
  }
  console.log("By night, how far a unit's pixels are from the ground's brightness on average (and as a share of the ground's):\n");
  printTable(['where', ...units], apartRows);
  console.log(`The slimmest: ${slimmest.key} on ${slimmest.where}, ${f(slimmest.apart)} (${Math.round(100 * slimmest.share)}% of the ground).\n`);

  // The smoke's shade on the main thread: a burning town's smoke (500 smoky tiles' worth over the field), its thickness and picture, a redraw (13 a second).
  const [W, H] = [332, 252];
  const field = new HeatField(W, H, { cool: 1, coolNoise: 9, jitter: 0.4, seed: 0x5e0ce });
  let s = 1;
  const rnd = () => ((s = (Math.imul(s, 1664525) + 1013904223) >>> 0) / 2 ** 32);
  for (let step = 0; step < 40; step++) {
    for (let t = 0; t < 500; t++) field.add(4 + (t % 20) * 16 + rnd() * 16, 8 + Math.floor(t / 20) * 9 + rnd() * 9, 6 + rnd() * 5, 170 + rnd() * 85, true);
    field.step();
  }
  const [gw, gh] = [Math.floor(W / 4), Math.floor(H / 4)];
  const thick = new Uint8Array(gw * gh);
  const out = new Uint8ClampedArray(gw * gh * 4);
  const depth = shadeDepth({ time: 'noon', sun: sunOf('noon'), least: LIGHT.least });
  const times = [];
  for (let i = 0; i < 400; i++) {
    const t0 = performance.now();
    field.thickness(thick, 4);
    paintShade(thick, gw, gh, depth, out);
    times.push(performance.now() - t0);
  }
  times.sort((a, b) => a - b);
  const ms = times[times.length >> 1];
  console.log(`Smoke's shade over a burning town (the whole field smoky): ${ms.toFixed(3)} ms a redraw, the median of 400; 13 redraws a second, so about ${((ms * 13) / 60).toFixed(3)} ms a frame on the main thread (Node ${process.version}).`);
} finally {
  await game.close();
}
