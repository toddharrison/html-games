// The lit buildings (docs/features/12-lit-buildings.md "Lit buildings"), worked out in Node from the real battle's light
// (`BattleLight.light`, the heights not built, the layer stood in for), its real lamp posts and lit buildings
// (`StreetPosts` and `LitBuildings`, stepped beside the sim): for a night city (seed 5's temperate city, sections 7 and
// 8's), a night town (seed 1's temperate village), an industrial road by night (seed 1), a desert settlement by night
// (seed 2's village), and the wasteland by night (seed 5's country roads, and seed 2's ruined town), each played by the
// standard bot to the moment in its first minute with the most lit buildings' pools on the screen: the buildings on the
// field, how many could be lit, how many are, and the share; their pools on the field and on the screen by sort; the
// lights the layer is handed by kind, with the buildings' lever as the battle has it and off; how bright (0 to 1, the
// Rec. 709 luma of what is drawn, tests/render/nightMeasure.ts) the ground is at a lit wall's foot, 9 px out, and under
// the moon alone; the brightest road in the scene's streets with the streetlights and the buildings together; a roof
// under a roof light against the moonlit roof; the main thread's time a frame for the battle's light in the night city
// with the streetlights alone (section 8's figure), with the buildings, with the buildings' lever off, and with ten times
// their pools; and what placing the city's buildings adds to a battle's start and to a sim step. No browser.
//
//   npm run lit:buildings

import { resolve } from 'node:path';
import { performance } from 'node:perf_hooks';
import { createServer } from 'vite';

const root = resolve(import.meta.dirname, '..');

/** Phaser for the pilot in Node (as scripts/street-table.mjs). */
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
  const { LIGHT_MAX } = await server.ssrLoadModule('@html-games/light/webgl');
  const { BattleLight } = await server.ssrLoadModule('/src/render/light/pilot.ts');
  const { Pools } = await server.ssrLoadModule('/src/render/light/pools.ts');
  const { StreetPosts } = await server.ssrLoadModule('/src/render/streetLamps.ts');
  const { LitBuildings } = await server.ssrLoadModule('/src/render/litBuildings.ts');
  const { NOTHING_DRAWN } = await server.ssrLoadModule('/src/render/light/drawn.ts');
  const { startLight } = await server.ssrLoadModule('/src/render/lightSwitch.ts');
  const { battleLayout, RESOLUTION } = await server.ssrLoadModule('/src/config.ts');
  const { TILE } = await server.ssrLoadModule('/src/render/tileFrames.ts');
  const { LIGHT } = await server.ssrLoadModule('/src/content/tuning.ts');
  const { LOOKS, lookPalette } = await server.ssrLoadModule('/src/render/looks.ts');
  const { createWorld, stepWorld } = await server.ssrLoadModule('/src/sim/world.ts');
  const { newRun } = await server.ssrLoadModule('/src/sim/run.ts');
  const { spawnEnemy } = await server.ssrLoadModule('/src/sim/enemies.ts');
  const { demoCommand } = await server.ssrLoadModule('/src/input/demoBot.ts');
  const { viewX, viewY } = await server.ssrLoadModule('/src/viewTransform.ts');

  m.standInImageData();
  const layout = battleLayout(RESOLUTION, TILE);
  const pilot = { look: 'soft', layer: { render: () => {} } };
  const KINDS = { hull: /^lamp:/, enemy: /^head:/, traffic: /^car:/, street: /^street:/, building: /^building:/ };
  const f3 = (v) => v.toFixed(3);
  const table = (head, rows) => {
    console.log(`| ${head.join(' | ')} |`);
    console.log(`|${head.map(() => '---').join('|')}|`);
    for (const r of rows) console.log(`| ${r.join(' | ')} |`);
    console.log('');
  };
  const B = LIGHT.building;
  const S = LIGHT.street;
  const SORTS = ['wall', 'yard', 'roof'];
  const hex = (s) => [1, 3, 5].map((i) => parseInt(s.slice(i, i + 2), 16) / 255);
  /** A lit building's outlet as the light makes its pool (render/light/windows.ts). */
  const poolOf = (b, o) => {
    const P = b.lantern ? B.lantern : B[o.sort];
    return { x: o.x, y: o.y, z: P.z, reach: P.reach, color: P.color, strength: P.strength, add: P.add, clip: o.clip };
  };
  const streetPool = (l) => ({ x: viewX(l.x, l.y), y: viewY(l.x), z: l.z, reach: S.reach, color: S.color, strength: S.strength, add: S.add });

  /** A battle by night, the standard bot driving, its posts and buildings stepped beside it: played to `tick` (or, with none, to the moment in its first minute with the most lit buildings' pools on the screen). */
  const play = (seed, biome, approach, tick, opts = {}) => {
    const w = createWorld({ frameWidth: 480, fieldRows: 21, seed, behemoth: newRun(seed, 'class2').behemoth, recipe: { biome, approach }, condition: 'night' });
    w.encounter.off = true;
    w.behemoth.autoEnabled.fill(false);
    if (opts.tanks) for (let i = 0; i < 2; i++) spawnEnemy(w, 'lightTank', w.behemoth.x + 140, w.behemoth.y - 30 + 60 * i);
    const posts = new StreetPosts(w.terrain);
    const t0 = performance.now();
    const buildings = new LitBuildings(w.terrain, posts.ground);
    buildings.step(w);
    const start = performance.now() - t0;
    let best = { tick: 0, n: -1 };
    const times = [];
    while (tick === undefined ? w.tick < 60 * 60 : w.tick < tick) {
      stepWorld(w, demoCommand(w));
      posts.step(w);
      const t1 = performance.now();
      buildings.step(w);
      times.push(performance.now() - t1);
      w.events.length = 0;
      if (tick === undefined && w.tick % 30 === 0) {
        const n = onScreen(w, buildings).length;
        if (n > best.n) best = { tick: w.tick, n };
      }
    }
    times.sort((a, b) => a - b);
    return { w, posts, buildings, best, start, step: times[Math.floor(times.length / 2)], worst: times[times.length - 1] };
  };
  /** The screen's box in the view (the hull three quarters down it). */
  const screenOf = (w) => {
    const top = viewY(w.behemoth.x) - 0.75 * layout.height;
    return { x0: 0, x1: w.terrain.height, y0: top, y1: top + layout.height };
  };
  const inBox = (s, x, y) => x >= s.x0 && x < s.x1 && y >= s.y0 && y < s.y1;
  /** The lit buildings' outlets on the screen, with their building. */
  const onScreen = (w, buildings) => {
    const s = screenOf(w);
    return buildings.buildings.filter((b) => b.lit).flatMap((b) => b.outlets.filter((o) => inBox(s, o.x, o.y)).map((o) => ({ b, o })));
  };
  /** The battle's light over two seconds, the buildings' lever at `lever` (null: as the battle has it), the hull held still. */
  const lit = async (w, posts, buildings, lever) => {
    await startLight('full', async () => ({ makeLight: () => pilot }));
    const light = new BattleLight(pilot, { textures: { exists: () => false } }, layout, w);
    light.time = 'night';
    if (lever) light.lamps.levers.building = lever;
    const [x0, y0] = [-104, Math.floor(viewY(w.behemoth.x) - 0.75 * layout.height) - 104];
    for (let i = 0; i < 120; i++) {
      light.lights.step(1 / 60);
      light.light(x0, y0, w, 1 / 60, { ...NOTHING_DRAWN, street: posts, buildings });
    }
    return light;
  };
  const byKind = (light) => {
    const keys = light.lastKeys.lights;
    const lights = light.last.lights;
    const by = (test) => `${lights.filter((_, i) => test(keys[i])).length}`;
    const other = (k) => !Object.values(KINDS).some((r) => r.test(k));
    return [...Object.values(KINDS).map((r) => by((k) => r.test(k))), by(other), `${lights.length}`];
  };
  /** How bright `colour` is with the moon's light `moon` (lightOn) and the pools `pools` (each with its share) laid in, as nightMeasure's pooledGroundAt. */
  const bright = (colour, moon, pools, x, y) => {
    const p = pools.map(([q, share]) => q.at(x, y));
    const c = [0, 1, 2].map((k) => {
      const light = moon.light[k] + p.reduce((n, v, i) => n + v.light[k] * pools[i][1], 0);
      const added = moon.added[k] + p.reduce((n, v, i) => n + v.added[k] * pools[i][1], 0);
      return Math.min(1, colour[k] * Math.min(LIGHT_MAX, light) + Math.min(1, added));
    });
    return m.luma(c);
  };
  /** The way out of a wall from its outlet: into its box from the edge it stands on. */
  const outward = (o) => {
    const [px, py] = [Math.floor(o.x), Math.floor(o.y)];
    if (py === o.clip.y0) return [0, 1];
    if (py === o.clip.y1 - 1) return [0, -1];
    if (px === o.clip.x0) return [1, 0];
    return [-1, 0];
  };
  const tileAt = (w, x, y) => w.terrain.tile(Math.floor(-y / 16), Math.floor(x / 16));
  const paved = (t) => t && (t.mat === 'road' || t.mat === 'car');

  console.log(`LIGHT.building: ${JSON.stringify(B)}\n`);

  const scenes = [
    ['the night city (seed 5, temperate, a city)', 5, 'temperate', 'urban', true],
    ['a night town (seed 1, temperate, a village)', 1, 'temperate', null],
    ['an industrial road by night (seed 1)', 1, 'industrial', null],
    ['a desert settlement by night (seed 2, a village)', 2, 'desert', null],
    ['the wasteland by night, its country roads (seed 5)', 5, 'wasteland', null],
    ['the wasteland by night, a ruined town (seed 2)', 2, 'wasteland', 'urban'],
  ];
  const counts = [];
  const pooled = [];
  const handed = [];
  const brightness = [];
  for (const [name, seed, biome, approach, tanks] of scenes) {
    const { best } = play(seed, biome, approach, undefined, { tanks });
    const { w, posts, buildings } = play(seed, biome, approach, best.tick, { tanks });
    const all = [...buildings.found.values()].flat();
    const could = all.filter((b) => b.why === null);
    const litB = could.filter((b) => b.lit);
    counts.push([name, `${(best.tick / 60).toFixed(1)} s`, `${all.length}`, `${could.length}`, `${litB.length}`, could.length ? f3(litB.length / could.length) : '—', `${all.filter((b) => b.why === 'hurt').length}`]);
    const screen = onScreen(w, buildings);
    const field = litB.flatMap((b) => b.outlets.map((o) => ({ b, o })));
    const sorts = (list) => SORTS.map((s) => list.filter(({ o }) => o.sort === s).length).join(' / ');
    pooled.push([name, sorts(field), `${field.filter(({ b }) => b.lantern).length}`, sorts(screen), `${screen.filter(({ b }) => b.lantern).length}`]);

    const light = await lit(w, posts, buildings, null);
    const off = await lit(w, posts, buildings, 'off');
    const same = JSON.stringify([light.lastKeys, light.last.lights, light.last.lines]) === JSON.stringify([off.lastKeys, off.last.lights, off.last.lines]);
    handed.push([name, 'as battle', ...byKind(light), `${light.windows.pools?.size ?? 0}`, '—']);
    handed.push([name, 'buildings off', ...byKind(off), `${off.windows.pools?.size ?? 0}`, same ? 'the same' : 'DIFFERENT']);

    // The brightness at a lit wall's foot on the screen with 9 px of open ground straight out, under the moon, its pool alone; each point against the same ground under the moon alone.
    const { ground, road } = m.grounds(biome);
    const s = screenOf(w);
    const away = { x: s.x0 + 8, y: s.y0 + 8 };
    const moon = m.lightOn(away, m.MOON);
    const wall = screen.find(({ o }) => {
      if (o.sort !== 'wall') return false;
      const [dx, dy] = outward(o);
      return inBox(o.clip, o.x + 9 * dx, o.y + 9 * dy);
    });
    if (wall) {
      const { b, o } = wall;
      const [dx, dy] = outward(o);
      const alone = new Pools(96, 96);
      alone.view(Math.floor(o.x) - 48, Math.floor(o.y) - 48);
      alone.set(o.key, poolOf(b, o));
      const at = (x, y) => {
        const colour = paved(tileAt(w, x, y)) ? road : ground;
        return [bright(colour, moon, [[alone, 1]], x, y), m.groundAt(colour, away, m.MOON), paved(tileAt(w, x, y)) ? 'road' : 'ground'];
      };
      const [foot, footMoon, footOn] = at(o.x, o.y);
      const [out, outMoon, outOn] = at(o.x + 9 * dx, o.y + 9 * dy);
      brightness.push([name, `${b.lantern ? "a lantern's" : "a wall's"} pool, alone`, `${f3(foot)} (${footOn})`, `${f3(out)} (${outOn})`, `${f3(footMoon)} / ${f3(outMoon)}`, `${(foot / footMoon).toFixed(2)}× / ${(out / outMoon).toFixed(2)}×`]);
    } else brightness.push([name, '—', '—', '—', '—', 'no lit wall on the screen with 9 px of open ground']);

    // The brightest road in the scene's streets: every post's pool (a full lamp is the same on bare road, section 8) and every building's, together.
    const streets = new Pools(w.terrain.height + 64, layout.height + 64);
    streets.view(-32, Math.floor(s.y0) - 32);
    for (const l of posts.lamps) if (l.standing && l.alight === 'steady') streets.set(l.key, streetPool(l));
    let most = { v: 0, both: 0, alone: 0 };
    for (let y = Math.floor(s.y0); y < s.y1; y++) {
      for (let x = 0; x < s.x1; x++) {
        if (!paved(tileAt(w, x, y))) continue;
        const [a, b] = [streets.at(x + 0.5, y + 0.5).light[0], light.windows.pools ? light.windows.pools.at(x + 0.5, y + 0.5).light[0] : 0];
        if (b <= 0) continue;
        const v = bright(road, moon, [[streets, 1], ...(light.windows.pools ? [[light.windows.pools, 1]] : [])], x + 0.5, y + 0.5);
        if (v > most.v) most = { v, both: a > 0 ? 1 : 0, alone: bright(road, moon, [[streets, 1]], x + 0.5, y + 0.5) };
      }
    }
    if (most.v > 0) brightness.push([name, "the brightest road under a building's pool", f3(most.v), most.both ? f3(most.alone) : 'no streetlight there', f3(m.groundAt(road, away, m.MOON)), `${(most.v / m.groundAt(road, away, m.MOON)).toFixed(2)}×`]);
  }

  console.log('Each at the moment in its first minute (the standard bot driving) with the most lit buildings\' pools on the screen; the light worked 2 s there, the hull held:\n');
  table(['scene', 'at', 'buildings on the field', 'could be lit', 'lit', 'share', 'hurt (never lit)'], counts);
  console.log(`Their pools by sort (wall / yard / roof), and how many are a lantern's (the wasteland's):\n`);
  table(['scene', 'on the field', "lanterns'", 'on the screen', "lanterns'"], pooled);
  console.log(`The lights handed by kind (none is ever a building's), the buildings' lever as the battle has it and off, and the buildings' pools held:\n`);
  table(['scene', 'lever', "hull's", "enemy's", "traffic's", 'streetlights (full)', "buildings'", 'everything else', 'all', 'building pools', 'handed off against as battle'], handed);
  console.log("Brightness (0 to 1) under the moon: at a lit wall's foot and 9 px straight out from it, its pool alone, each against the same ground (open ground or road) under the moon alone; and the brightest paved road on the screen where a building's pool falls, with every building's pool and every steady streetlight's (as a pool: a full lamp is the same on bare road, section 8), against the moonlit road:\n");
  table(['scene', 'where', 'at the foot / the brightest', '9 px out / the streetlights alone there', 'the moonlit ground (foot / out)', 'against it'], brightness);

  // The big buildings and a roof light: the night city's first eight chunks of ground (2048 px), placed as the battle places them.
  {
    const w = createWorld({ frameWidth: 480, fieldRows: 21, seed: 5, behemoth: newRun(5, 'class2').behemoth, recipe: { biome: 'temperate', approach: 'urban' }, condition: 'night' });
    w.terrain.ensure(0, 8 * 16 * 16 - 1);
    const lb = new LitBuildings(w.terrain);
    lb.step(w);
    const all = [...lb.found.values()].flat();
    const big = all.filter((b) => b.big && b.lit);
    const has = (sort) => big.filter((b) => b.outlets.some((o) => o.sort === sort)).length;
    const walls = all.filter((b) => b.lit && !b.big && b.tiles.length > 1).map((b) => b.outlets.length);
    console.log(`The night city's first 8 chunks: ${all.length} buildings, ${all.filter((b) => b.why === null).length} could be lit, ${all.filter((b) => b.lit).length} lit; of the lit, ${big.length} big (${[...new Set(big.map((b) => b.kind))].join(', ')}): ${has('yard')} with a yard lamp, ${has('roof')} with a roof light (${((has('yard') + has('roof')) / Math.max(1, big.length)).toFixed(2)} of them; LIGHT.building.extra ${B.extra}). Lit buildings of more than one tile, not big: ${walls.length}, their pools ${walls.length ? (walls.reduce((x, y) => x + y, 0) / walls.length).toFixed(1) : '—'} on average, ${Math.max(0, ...walls)} at most.\n`);
    const pick = big.find((b) => b.outlets.some((o) => o.sort === 'roof'));
    if (pick) {
      const o = pick.outlets.find((q) => q.sort === 'roof');
      const biome = 'temperate';
      const colour = hex(lookPalette(biome, LOOKS[biome][0]).roofA);
      const p = new Pools(96, 96);
      p.view(Math.floor(o.x) - 48, Math.floor(o.y) - 48);
      p.set(o.key, poolOf(pick, o));
      const at = (dx) => m.pooledGroundAt(colour, { x: o.x + dx, y: o.y }, m.MOON, p);
      const moon = m.groundAt(colour, o, m.MOON);
      console.log(`A roof light (${pick.key}, ${pick.kind}), on temperate roofA ${lookPalette(biome, LOOKS[biome][0]).roofA}, as level ground:\n`);
      table(
        ['where', 'brightness', 'against the moonlit roof'],
        [
          ['at the light', f3(at(0)), `${(at(0) / moon).toFixed(2)}×`],
          ['4 px off', f3(at(4)), `${(at(4) / moon).toFixed(2)}×`],
          ['8 px off', f3(at(8)), `${(at(8) / moon).toFixed(2)}×`],
          ['the moonlit roof', f3(moon), '1×'],
        ],
      );
    }
  }

  // The frame's cost: the night city at sections 7 and 8's moment, the bot driving on so the view moves every frame.
  {
    const FRAMES = 600;
    const run = async (handBuildings, lever, ten) => {
      await startLight('full', async () => ({ makeLight: () => pilot }));
      const { w, posts, buildings } = play(5, 'temperate', 'urban', 552, { tanks: true });
      const b = w.behemoth;
      const light = new BattleLight(pilot, { textures: { exists: () => false } }, layout, w);
      light.time = 'night';
      if (lever) light.lamps.levers.building = lever;
      // Ten times the pools: each outlet nine more times beside it (a plain list, made again when the buildings change).
      const tenfold = { buildings: [], version: -1 };
      const follow = () => {
        if (!ten || tenfold.version === buildings.version) return;
        tenfold.buildings = buildings.buildings.map((h) => ({ ...h, outlets: h.outlets.flatMap((o) => Array.from({ length: 10 }, (_, k) => ({ ...o, key: `${o.key}#${k}`, x: o.x + (k % 5) - 2, y: o.y + Math.floor(k / 5) }))) }));
        tenfold.version = buildings.version;
      };
      const drawn = () => ({ ...NOTHING_DRAWN, street: posts, buildings: handBuildings ? (ten ? tenfold : buildings) : null });
      const times = [];
      for (let k = 0; k < 120 + FRAMES; k++) {
        stepWorld(w, demoCommand(w));
        posts.step(w);
        buildings.step(w);
        w.events.length = 0;
        follow();
        light.lights.step(1 / 60);
        const y0 = Math.floor(viewY(b.x) - 0.75 * layout.height) - 104;
        const t0 = performance.now();
        light.light(-104, y0, w, 1 / 60, drawn());
        if (k >= 120) times.push(performance.now() - t0);
      }
      times.sort((a, c) => a - c);
      return { ms: times[Math.floor(times.length / 2)], pools: light.windows.pools?.size ?? 0 };
    };
    const rows = [];
    for (const [what, hand, lever, ten] of [
      ['the streetlights alone, no buildings handed (section 8: 0.024 ms)', false, null, false],
      ['with the buildings', true, null, false],
      ["the buildings' lever off", true, 'off', false],
      ['ten times the buildings\' pools', true, null, true],
    ]) {
      const r = await run(hand, lever, ten);
      rows.push([what, `${r.pools}`, `${r.ms.toFixed(3)} ms`]);
    }
    console.log(`The battle's light a frame (\`BattleLight.light\`, the heights not built, the layer stood in for), the night city from 9.2 s in, the bot driving on, the median of ${FRAMES} frames at full, Node ${process.version}:\n`);
    table(['scene', 'building pools held (last frame)', 'light() a frame'], rows);
  }

  // What lighting a city's buildings adds to a battle's start and to a sim step.
  {
    const starts = [];
    let step = 0;
    let worst = 0;
    for (let k = 0; k < 9; k++) {
      const r = play(5, 'temperate', 'urban', k === 0 ? 60 * 60 : 0, { tanks: true });
      starts.push(r.start);
      if (k === 0) [step, worst] = [r.step, r.worst];
    }
    starts.sort((a, b) => a - b);
    console.log(`LitBuildings in the night city: its first step, placing the buildings of the ground the battle starts with, ${starts[4].toFixed(2)} ms (the median of 9 starts, ${starts[0].toFixed(2)} to ${starts[8].toFixed(2)}); after, ${step.toFixed(4)} ms a step (the median over the first minute), ${worst.toFixed(2)} ms at most (a chunk of ground placed).`);
  }
} finally {
  await server.close();
}
