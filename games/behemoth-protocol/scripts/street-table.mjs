// The streetlights (docs/features/12-streetlights.md "Streetlights"), worked out in Node from the real battle's light
// (`BattleLight.light`, the heights not built, the layer stood in for) and the battle's real lamp posts
// (`StreetPosts`, render/streetLamps.ts, stepped beside the sim): for a night city (seed 5's temperate city, as section
// 7's table), a night town (a temperate village), an industrial battle by night, and the wasteland by night (a
// country road, and a ruined town), each played by the standard bot to the moment in its first minute with the most
// lit posts on the screen: the posts on the field and on the screen, how many are alight, how many are full lights and
// how many cheap pools; the lights the layer is handed by kind (in brackets, how many throw shadows) with the lever as
// the battle has it and the streetlights off, at full and at low; the traffic's lit cars with the streetlights and
// without them; how bright (0 to 1, the Rec. 709 luma of what is drawn) temperate asphalt is under a lamp, midway
// between two, and on the moonlit road away from any, for a full lamp and for a cheap pool (the light package's CPU
// twin, the soft look, with the pools laid in: tests/render/nightMeasure.ts); a light tank standing under a full lamp;
// and the time `StreetPosts.step` takes a sim step. No browser.
//
//   npm run lit:street

import { resolve } from 'node:path';
import { performance } from 'node:perf_hooks';
import { createServer } from 'vite';

const root = resolve(import.meta.dirname, '..');

/** Phaser for the pilot in Node (as scripts/lamps-table.mjs). */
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
  const { BattleLight } = await server.ssrLoadModule('/src/render/light/pilot.ts');
  const { Pools } = await server.ssrLoadModule('/src/render/light/pools.ts');
  const { StreetPosts } = await server.ssrLoadModule('/src/render/streetLamps.ts');
  const { NOTHING_DRAWN } = await server.ssrLoadModule('/src/render/light/drawn.ts');
  const { startLight } = await server.ssrLoadModule('/src/render/lightSwitch.ts');
  const { battleLayout, RESOLUTION } = await server.ssrLoadModule('/src/config.ts');
  const { TILE } = await server.ssrLoadModule('/src/render/tileFrames.ts');
  const { LIGHT } = await server.ssrLoadModule('/src/content/tuning.ts');
  const { createWorld, stepWorld } = await server.ssrLoadModule('/src/sim/world.ts');
  const { newRun } = await server.ssrLoadModule('/src/sim/run.ts');
  const { spawnEnemy } = await server.ssrLoadModule('/src/sim/enemies.ts');
  const { devFire } = await server.ssrLoadModule('/src/sim/dev.ts');
  const { demoCommand } = await server.ssrLoadModule('/src/input/demoBot.ts');
  const { viewX, viewY } = await server.ssrLoadModule('/src/viewTransform.ts');

  m.standInImageData();
  const layout = battleLayout(RESOLUTION, TILE);
  const pilot = { look: 'soft', layer: { render: () => {} } };
  const KINDS = { hull: /^lamp:/, enemy: /^head:/, traffic: /^car:/, street: /^street:/ };
  const f3 = (v) => v.toFixed(3);
  const table = (head, rows) => {
    console.log(`| ${head.join(' | ')} |`);
    console.log(`|${head.map(() => '---').join('|')}|`);
    for (const r of rows) console.log(`| ${r.join(' | ')} |`);
    console.log('');
  };
  const S = LIGHT.street;

  /** A battle by night, the standard bot driving, its posts stepped beside it: played to `tick` (or, with none, to the moment in its first minute with the most lit posts on the screen). */
  const play = (seed, biome, approach, tick) => {
    const w = createWorld({ frameWidth: 480, fieldRows: 21, seed, behemoth: newRun(seed, 'class2').behemoth, recipe: { biome, approach }, condition: 'night' });
    w.encounter.off = true;
    w.behemoth.autoEnabled.fill(false);
    const posts = new StreetPosts(w.terrain);
    let best = { tick: 0, n: -1 };
    const times = [];
    while (tick === undefined ? w.tick < 60 * 60 : w.tick < tick) {
      stepWorld(w, demoCommand(w));
      const t0 = performance.now();
      posts.step(w);
      times.push(performance.now() - t0);
      w.events.length = 0;
      if (tick === undefined && w.tick % 30 === 0) {
        const n = onScreen(w, posts).filter((l) => l.standing && l.alight !== 'dead').length;
        if (n > best.n) best = { tick: w.tick, n };
      }
    }
    times.sort((a, b) => a - b);
    return { w, posts, best, step: times[Math.floor(times.length / 2)], worst: times[times.length - 1] };
  };
  /** The posts whose lamp is on the screen (the view: the hull three quarters down it). */
  const onScreen = (w, posts) => {
    const top = viewY(w.behemoth.x) - 0.75 * layout.height;
    return posts.lamps.filter((l) => viewY(l.x) >= top && viewY(l.x) < top + layout.height && viewX(l.x, l.y) >= 0 && viewX(l.x, l.y) < w.terrain.height);
  };
  /** The battle's light over two seconds at `quality`, the streetlights' lever at `street` (null: as the battle has it), the hull held still. */
  const lit = async (w, posts, quality, street) => {
    await startLight(quality, async () => ({ makeLight: () => pilot }));
    const light = new BattleLight(pilot, { textures: { exists: () => false } }, layout, w);
    light.time = 'night';
    if (street) light.lamps.levers.street = street;
    const [x0, y0] = [-104, Math.floor(viewY(w.behemoth.x) - 0.75 * layout.height) - 104];
    for (let i = 0; i < 120; i++) {
      light.lights.step(1 / 60);
      light.light(x0, y0, w, 1 / 60, { ...NOTHING_DRAWN, street: posts });
    }
    return light;
  };
  const byKind = (light) => {
    const keys = light.lastKeys.lights;
    const lights = light.last.lights;
    const by = (test) => {
      const ls = lights.filter((_, i) => test(keys[i]));
      return `${ls.length} (${ls.filter((l) => l.shadows).length})`;
    };
    const other = (k) => !Object.values(KINDS).some((r) => r.test(k));
    return [...Object.values(KINDS).map((r) => by((k) => r.test(k))), by(other), `${lights.length}`];
  };

  console.log(`LIGHT.street: ${JSON.stringify(LIGHT.street)}\n`);

  const scenes = [
    ['the night city (seed 5, temperate, a city)', 5, 'temperate', 'urban'],
    ['a night town (seed 1, temperate, a village)', 1, 'temperate', null],
    ['an industrial battle by night (seed 7)', 7, 'industrial', null],
    ['the wasteland by night, its country roads (seed 7)', 7, 'wasteland', null],
    ['the wasteland by night, a ruined town (seed 2)', 2, 'wasteland', 'urban'],
  ];
  const counts = [];
  const handed = [];
  let city = null;
  for (const [name, seed, biome, approach] of scenes) {
    const { best } = play(seed, biome, approach);
    const { w, posts } = play(seed, biome, approach, best.tick);
    if (seed === 5) city = { w, posts, tick: best.tick };
    const screen = onScreen(w, posts);
    const light = await lit(w, posts, 'full', null);
    const full = light.lastKeys.lights.filter((k) => k.startsWith('street:')).length;
    const pools = light.streets.pools;
    const cheap = posts.lamps.filter((l) => (pools?.shareOf(l.key) ?? 0) > 0).length;
    counts.push([name, `${(best.tick / 60).toFixed(1)} s`, `${posts.lamps.length}`, `${screen.length}`, `${posts.lamps.filter((l) => l.standing && l.alight !== 'dead').length}`, `${screen.filter((l) => l.standing && l.alight !== 'dead').length}`, `${screen.filter((l) => l.alight === 'flicker').length}`, `${full}`, `${cheap}`]);
    for (const quality of ['full', 'low']) {
      for (const street of [null, 'off']) {
        const l = quality === 'full' && !street ? light : await lit(w, posts, quality, street);
        handed.push([name, quality, street ? 'streetlights off' : 'as battle', ...byKind(l)]);
      }
    }
  }
  console.log('Each at the moment in its first minute (the standard bot driving) with the most lit posts on the screen; the light worked 2 s there, the hull held:\n');
  table(['scene', 'at', 'posts on the field', 'on the screen', 'alight on the field', 'alight on the screen', 'flickering on the screen', 'full lights', 'cheap pools'], counts);
  console.log(`The lights handed by kind, and in brackets how many throw shadows (LIGHT.casters ${LIGHT.casters}, low ${LIGHT.lowCasters}):\n`);
  table(['scene', 'quality', 'lever', "hull's", "enemy's", "traffic's", 'streetlights (full)', 'everything else', 'all'], handed);

  // The traffic against section 7's: the city at its busiest (section 7's moment, 9.2 s in) on its own streets and in its fight.
  {
    const { w, posts } = play(5, 'temperate', 'urban', 552);
    const fight = () => {
      const f = play(5, 'temperate', 'urban', 552);
      const b = f.w.behemoth;
      devFire(f.w);
      for (let i = 0; i < 3; i++) spawnEnemy(f.w, 'lightTank', b.x + 60 + 20 * i, b.y - 50 + 50 * i);
      spawnEnemy(f.w, 'commandJeep', b.x + 90, b.y + 40);
      for (const e of f.w.enemies) [e.stunned, e.hidden] = [99, false];
      return f;
    };
    const cars = async (s, street) => (await lit(s.w, s.posts, 'full', street)).lastKeys.lights.filter((k) => k.startsWith('car:')).length / 2;
    const f = fight();
    const rows = [
      ['its streets as they are (section 7: 6 cars)', `${await cars({ w, posts }, 'off')}`, `${await cars({ w, posts }, null)}`],
      ['in a fight: a fire ahead, three light tanks and a jeep (section 7: 2 cars)', `${await cars(f, 'off')}`, `${await cars(fight(), null)}`],
    ];
    console.log("The traffic's lit cars in the night city at section 7's moment (9.2 s in), the streetlights off (as section 7 measured) and lit:\n");
    table(['scene', 'cars lit, streetlights off', 'cars lit, streetlights lit'], rows);
  }

  // The brightness: temperate asphalt under the moon, at two posts of one of the city's streets, the spacing apart.
  {
    const { posts } = city;
    const lamps = posts.lamps.filter((l) => l.alight === 'steady');
    let pair = null;
    for (const p of lamps) {
      const q = lamps.find((o) => o !== p && Math.abs(o.x - p.x - S.spacing) < 1 && Math.abs(o.y - p.y) < 24);
      if (q) {
        pair = [p, q];
        break;
      }
    }
    if (!pair) throw new Error('no two posts of one street the spacing apart');
    const { road } = m.grounds('temperate');
    const at = (l) => ({ x: viewX(l.x, l.y), y: viewY(l.x) });
    const lampOf = (l) => ({ ...at(l), z: l.z, color: S.color, strength: S.strength, add: S.add, reach: S.reach, shadows: false });
    const [a, b] = pair.map(at);
    const mid = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
    const away = { x: a.x, y: a.y + S.spacing * 4 };
    const pools = new Pools(256, 256);
    pools.view(Math.floor(a.x) - 128, Math.floor(mid.y) - 128);
    pair.forEach((l) => pools.set(l.key, { ...at(l), z: l.z, reach: S.reach, color: S.color, strength: S.strength, add: S.add }));
    const moonWith = (lights) => ({ ...m.MOON, lights });
    const fullUnder = m.groundAt(road, a, moonWith(pair.map(lampOf)));
    const fullMid = m.groundAt(road, mid, moonWith(pair.map(lampOf)));
    const cheapUnder = m.pooledGroundAt(road, a, m.MOON, pools);
    const cheapMid = m.pooledGroundAt(road, mid, m.MOON, pools);
    const moon = m.groundAt(road, away, m.MOON);
    console.log(`Brightness (0 to 1) of temperate asphalt under the moon, at two posts of one of the city's streets ${S.spacing} px apart along it, ${Math.abs(a.x - b.x)} px across (lamps ${pair[0].z} px up):\n`);
    table(
      ['where', 'full lamps', 'cheap pools', 'against the moonlit road'],
      [
        ['straight under a lamp', f3(fullUnder), f3(cheapUnder), `${(fullUnder / moon).toFixed(2)}× / ${(cheapUnder / moon).toFixed(2)}×`],
        ['midway between the two', f3(fullMid), f3(cheapMid), `${(fullMid / moon).toFixed(2)}× / ${(cheapMid / moon).toFixed(2)}×`],
        ['the moonlit road away from any', f3(moon), f3(moon), '1×'],
      ],
    );
    const lamp = { ...lampOf(pair[0]), shadows: true };
    const tank = m.unitAt('lt_body', road, a, moonWith([lamp]));
    const moonTank = m.unitAt('lt_body', road, away, m.MOON);
    const rows = [['under a full lamp, at its foot', f3(tank.unit), f3(moonTank.unit), '—']];
    for (const out of [8, 16, 24]) rows.push([`its middle ${out} px from the lamp's foot`, f3(m.unitAt('lt_body', road, { x: a.x + out, y: a.y }, moonWith([lamp])).unit), f3(moonTank.unit), `${m.shadowPast('lt_body', lamp, out, m.MOON)} px`]);
    console.log("A light tank standing on that road under the first lamp (its mean brightness; its shadow from the lamp past its far edge, straight out from the lamp's foot):\n");
    table(['where', 'the tank', 'the same tank under the moon alone', 'its shadow past it'], rows);
  }

  {
    const { step, worst } = play(5, 'temperate', 'urban', 60 * 60);
    console.log(`StreetPosts.step (the posts placed, dropped, and felled beside the sim), the night city's first minute: ${step.toFixed(4)} ms a step (the median), ${worst.toFixed(2)} ms at most (a chunk of ground placed).`);
  }
} finally {
  await server.close();
}
