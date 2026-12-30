// The lamps by kind (docs/features/12-lamps.md "The lamps by kind"), worked out in Node from the real battle's light
// (`BattleLight.light`, the heights not built, the layer stood in for): a night town with traffic (seed 5's temperate
// city, the Class II driven by the standard bot to its busiest moment, its lamp posts and lit buildings placed and put
// out as a battle's are, a fire set ahead, three light tanks and a jeep near the hull), what the layer is handed by kind
// (every kind of `LAMP_KINDS`, each told by its lights' keys, and everything else) and the cheap pools laid beside it
// (the streetlights' and the lit buildings', never handed), with no lever touched and with each kind's lever off in
// turn; the same with twice the stated number of cars near the hull; and how bright (0 to 1, the Rec. 709 luma of what
// is drawn) the road is 20 px ahead of a lit car's nose against the road beside it out of any lamp, and against the
// same spot ahead of an enemy jeep's, under the moon (the light package's CPU twin, the soft look;
// tests/render/nightMeasure.ts). No browser.
//
//   npm run lit:lamps

import { resolve } from 'node:path';
import { loadGame, printTable } from '@html-games/tools';

const root = resolve(import.meta.dirname, '..');

const game = await loadGame(root, { phaser: '/scripts/phaser-stand-in.mjs' });
try {
  const m = await game.load('/tests/render/nightMeasure.ts');
  const { BattleLight } = await game.load('/src/render/light/pilot.ts');
  const { keyedHeadlights, trafficLights } = await game.load('/src/render/light/lights.ts');
  const { NOTHING_DRAWN } = await game.load('/src/render/light/drawn.ts');
  const { StreetPosts } = await game.load('/src/render/light/streetLamps.ts');
  const { LitBuildings } = await game.load('/src/render/light/litBuildings.ts');
  const { startLight } = await game.load('/src/render/light/lightSwitch.ts');
  const { battleLayout, RESOLUTION } = await game.load('/src/config.ts');
  const { LAMP_KINDS } = await game.load('/src/params.ts');
  const { TILE } = await game.load('/src/render/views/tileFrames.ts');
  const { LIGHT } = await game.load('/src/content/tuning.ts');
  const { ENEMIES } = await game.load('/src/content/enemies.ts');
  const { createWorld, stepWorld } = await game.load('/src/sim/world.ts');
  const { hush } = await game.load('/tests/sim/hush.ts');
  const { newRun } = await game.load('/src/sim/run.ts');
  const { spawnEnemy } = await game.load('/src/sim/enemies.ts');
  const { devFire } = await game.load('/src/sim/dev.ts');
  const { LINK } = await game.load('/src/sim/terrain.ts');
  const { demoCommand } = await game.load('/src/input/demoBot.ts');
  const { viewY } = await game.load('/src/viewTransform.ts');

  m.standInImageData();
  const layout = battleLayout(RESOLUTION, TILE);
  const pilot = { look: 'soft', layer: { render: () => {} } };
  await startLight('full', async () => ({ makeLight: () => pilot }));
  const KINDS = Object.keys(LAMP_KINDS);
  // Each kind's lights by their keys: the hull's `lamp:<i>`, a vehicle's `head:<id>:<side>`, a car's `car:<id>:<side>`, a post's
  // `street:<col>:<row>:<face>`, a building's `building:<col>:<row>` (only ever pools: none is handed), a searchlight's `search:mono:<i>` or `search:wall:<i>`.
  const KEY = { hull: /^lamp:/, enemy: /^head:/, traffic: /^car:/, street: /^street:/, building: /^building:/, search: /^search:/ };
  const unknown = KINDS.filter((kind) => !KEY[kind]);
  if (unknown.length) throw new Error(`no key pattern for the lamp kinds ${unknown.join(', ')}: add theirs to KEY`);
  const f3 = (v) => v.toFixed(3);

  /** The night town (as tests/render/lamps.test.ts): seed 5, a temperate city, the standard bot, played to `tick`, its posts and lit buildings stepped with it. */
  const town = (tick) => {
    const w = createWorld({ frameWidth: 480, fieldRows: 21, seed: 5, behemoth: newRun(5, 'class2').behemoth, recipe: { biome: 'temperate', approach: 'urban' }, condition: 'night' });
    w.encounter.off = true;
    hush(w);
    const b = w.behemoth;
    for (let i = 0; i < 2; i++) spawnEnemy(w, 'lightTank', b.x + 140, b.y - 30 + 60 * i);
    const posts = new StreetPosts(w.terrain);
    const buildings = new LitBuildings(w.terrain, posts.ground);
    posts.step(w);
    buildings.step(w);
    while (w.tick < tick) {
      stepWorld(w, demoCommand(w));
      posts.step(w);
      buildings.step(w);
      w.events.length = 0;
    }
    return { w, drawn: { ...NOTHING_DRAWN, street: posts, buildings } };
  };
  // Its busiest moment: the most cars under way within 200 px of the hull in its first 90 s.
  let busiest = { tick: 0, n: -1 };
  {
    const { w } = town(0);
    while (w.tick < 90 * 60) {
      stepWorld(w, demoCommand(w));
      w.events.length = 0;
      const b = w.behemoth;
      const n = w.civilians.filter((c) => Math.hypot(c.x - b.x, c.y - b.y) < 200).length;
      if (n > busiest.n) busiest = { tick: w.tick, n };
    }
  }
  /** The town at its busiest, held still; `fight`: a fire ahead and three light tanks and a jeep near the hull; and `extra` more cars on the hull's flanks. */
  const scene = (extra, fight) => {
    const { w, drawn } = town(busiest.tick);
    const b = w.behemoth;
    if (fight) {
      devFire(w);
      for (let i = 0; i < 3; i++) spawnEnemy(w, 'lightTank', b.x + 60 + 20 * i, b.y - 50 + 50 * i);
      spawnEnemy(w, 'commandJeep', b.x + 90, b.y + 40);
      for (const e of w.enemies) [e.stunned, e.hidden] = [99, false];
    }
    for (let i = 0; i < extra; i++) w.civilians.push({ id: w.nextId++, x: b.x + 10 + 8 * i, y: b.y + (i % 2 ? 35 : -35), heading: (i % 4) * (Math.PI / 2), speed: 30, dir: LINK.fwd, col: 0, row: 0, variant: 0 });
    return { w, drawn };
  };
  /** What the layer is handed, by kind, after two seconds with `off` put out; and the pools laid, the streetlights' / the lit buildings'. */
  const handed = ({ w, drawn }, off) => {
    const light = new BattleLight(pilot, { textures: { exists: () => false } }, layout, w);
    light.time = 'night';
    if (off) light.lamps.levers[off] = 'off';
    const [x0, y0] = [-104, Math.floor(viewY(w.behemoth.x) - 0.75 * layout.height) - 104];
    for (let i = 0; i < 120; i++) {
      light.lights.step(1 / 60);
      light.light(x0, y0, w, 1 / 60, drawn);
    }
    const keys = light.lastKeys.lights;
    const lights = light.last.lights;
    const by = (test) => {
      const ls = lights.filter((_, i) => test(keys[i]));
      return `${ls.length} (${ls.filter((l) => l.shadows).length})`;
    };
    const other = (k) => !KINDS.some((kind) => KEY[kind].test(k));
    return [...KINDS.map((kind) => by((k) => KEY[kind].test(k))), by(other), `${lights.length}`, `${light.streets.pools?.size ?? 0} / ${light.windows.pools?.size ?? 0}`];
  };

  console.log(`LIGHT.traffic: ${JSON.stringify(LIGHT.traffic)}`);
  console.log(`LIGHT.headlights (beside it): ${JSON.stringify({ ...LIGHT.headlights, kinds: undefined })}; the jeep's lamps ${JSON.stringify(LIGHT.headlights.kinds.commandJeep)}\n`);

  const plain = scene(0, false).w;
  const b = plain.behemoth;
  const near = plain.civilians.filter((c) => Math.hypot(c.x - b.x, c.y - b.y) < 200).length;
  const alive = plain.enemies.filter((e) => e.alive && LIGHT.headlights.kinds[e.def.id]).length;
  const head = [...KINDS.map((k) => LAMP_KINDS[k].toLowerCase()), 'everything else', 'all', 'pools (street / buildings)'];
  const twice = 2 * LIGHT.traffic.most;
  const levers = (extra, fight) => printTable(['levers', ...head], [['none touched', ...handed(scene(extra, fight))], ...KINDS.map((k) => [`${k} off`, ...handed(scene(extra, fight), k)])]);
  console.log(`The night town (seed 5, temperate city, the standard bot) at its busiest, ${(busiest.tick / 60).toFixed(1)} s in: ${plain.civilians.length} cars under way, ${near} within 200 px of the hull, ${alive} enemy vehicles alive. The lights handed by kind after 2 s, and in brackets how many throw shadows (LIGHT.casters ${LIGHT.casters}).\n`);
  console.log('Its streets as they are:\n');
  levers(0, false);
  console.log(`The same with ${twice} more cars on the hull's flanks (twice LIGHT.traffic.most, all nearer the hull than the town's own):\n`);
  levers(twice, false);
  console.log('In a fight: a fire set ahead (Fire ahead), three light tanks and a command jeep near the hull:\n');
  levers(0, true);
  console.log(`The fight with ${twice} more cars on the hull's flanks:\n`);
  levers(twice, true);

  // The brightness: a car and a jeep each heading up the field at the same place of open road, under the moon.
  const { road } = m.grounds('temperate');
  const hull = { x: -1000, y: 0 };
  const car = { id: 1, x: 300, y: 100, heading: 0, speed: 30, dir: LINK.fwd, col: 0, row: 0, variant: 0 };
  const jeep = { id: 2, x: car.x, y: car.y, heading: 0, alive: true, hidden: false, def: ENEMIES.commandJeep };
  const pairOf = (ks) => ks.map((k) => ({ ...k.light }));
  const carLamps = pairOf(trafficLights([car], hull));
  const jeepLamps = pairOf(keyedHeadlights([jeep], hull, null, 0));
  // 20 px ahead of each one's nose (its lamps' line), and the road beside it, 60 px to its side, out of any lamp.
  const nose = (lamps) => ({ x: (lamps[0].x + lamps[1].x) / 2, y: (lamps[0].y + lamps[1].y) / 2 });
  const ahead = (lamps) => ({ x: nose(lamps).x, y: nose(lamps).y - 20 });
  const moonWith = (lights) => ({ ...m.MOON, lights });
  const rows = [
    ['ahead of a lit car', f3(m.groundAt(road, ahead(carLamps), moonWith(carLamps)))],
    ['beside it, out of any lamp', f3(m.groundAt(road, { x: nose(carLamps).x + 60, y: nose(carLamps).y }, moonWith(carLamps)))],
    ['ahead of an enemy jeep', f3(m.groundAt(road, ahead(jeepLamps), moonWith(jeepLamps)))],
    ['the same road under the moon alone', f3(m.groundAt(road, ahead(carLamps), m.MOON))],
  ];
  console.log("Brightness (0 to 1) of temperate asphalt under the moon, 20 px ahead of the lamps' line (the car's nose 4.5 px ahead of its middle, the jeep's 6.5):\n");
  printTable(['where', 'road'], rows);
} finally {
  await game.close();
}
