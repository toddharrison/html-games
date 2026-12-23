// The searchlights (docs/features/12-searchlights.md "Searchlights"), worked out in Node from the real battle's light
// (`BattleLight.light`, the heights not built, the layer stood in for) and the real searchlights (`Searchlights`,
// stepped beside the sim with the posts and the lit buildings): what each strength of Breach wall gets over many
// seeds; for a Pursuit by night on open ground, a Pursuit by night through a city, and a Breach by night at each
// strength, each driven by the standard bot: the searchlights in the battle, the share of the time the hull is held by
// none, one, two, and three beams, the time to the first hold, and the lights the layer is handed by kind (and how many
// throw shadows) at the moment the most searchlights are handed, with the searchlights' lever as the battle has it and
// off; what gives way in the heaviest moment (a Pursuit through a lit city by night with a fight on); how bright (0 to
// 1, the Rec. 709 luma of what is drawn, by the light package's CPU twin, the soft look, shadows thrown) the moonlit
// ground is, ground in a wandering beam, the hull's deck with no beam on it, held by one, and held by three with its own
// lamps lit; what a Monolith's beam does to its own glacis ahead of its lamp and its deck behind; and the main thread's
// time a frame with the searchlights and with their lever off. Then one picture: the hull on plain ground by night, its
// own lamps lit, with the searchlights out, held by one from behind and above, and held by three (path printed;
// renders/ is git-ignored). No browser.
//
//   npm run lit:search

import { mkdirSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { performance } from 'node:perf_hooks';
import { deflateSync } from 'node:zlib';
import { createServer } from 'vite';

const root = resolve(import.meta.dirname, '..');

/** Phaser for the pilot in Node (as scripts/buildings-table.mjs). */
const phaserStub = {
  name: 'phaser-stub',
  enforce: 'pre',
  resolveId: (id) => (id === 'phaser' ? '\0phaser-stub' : null),
  load: (id) =>
    id === '\0phaser-stub'
      ? "export default { Textures: { CanvasTexture: class {}, FilterMode: { LINEAR: 1 } }, GameObjects: { Image: class {} }, BlendModes: { ADD: 1, NORMAL: 0, MULTIPLY: 2, SCREEN: 3 }, TintModes: { FILL: 1, MULTIPLY: 0 }, Scenes: { Events: { POST_UPDATE: 'postupdate', SHUTDOWN: 'shutdown' } }, Scene: class {} };"
      : null,
};

/** A PNG of `w` × `h` RGBA bytes (as scripts/lit-pictures.mjs). */
const CRC = Array.from({ length: 256 }, (_, n) => {
  let c = n;
  for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  return c >>> 0;
});
function crc(buf) {
  let c = 0xffffffff;
  for (const b of buf) c = CRC[(c ^ b) & 255] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}
function png(w, h, rgba) {
  const chunk = (type, data) => {
    const b = Buffer.alloc(12 + data.length);
    b.writeUInt32BE(data.length, 0);
    b.write(type, 4, 'ascii');
    data.copy(b, 8);
    b.writeUInt32BE(crc(b.subarray(4, 8 + data.length)), 8 + data.length);
    return b;
  };
  const raw = Buffer.alloc((w * 4 + 1) * h);
  for (let y = 0; y < h; y++) Buffer.from(rgba.buffer, rgba.byteOffset + y * w * 4, w * 4).copy(raw, y * (w * 4 + 1) + 1);
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(w, 0);
  ihdr.writeUInt32BE(h, 4);
  ihdr.set([8, 6, 0, 0, 0], 8);
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', ihdr), chunk('IDAT', deflateSync(raw)), chunk('IEND', Buffer.alloc(0))]);
}

const server = await createServer({ root, logLevel: 'error', server: { middlewareMode: true, hmr: false }, appType: 'custom', plugins: [phaserStub], ssr: { noExternal: ['phaser'] } });
try {
  const m = await server.ssrLoadModule('/tests/render/nightMeasure.ts');
  const { decodeLight, lightHeights } = await server.ssrLoadModule('@html-games/light/webgl');
  const { BattleLight } = await server.ssrLoadModule('/src/render/light/pilot.ts');
  const { lampLights } = await server.ssrLoadModule('/src/render/light/lights.ts');
  const { StreetPosts } = await server.ssrLoadModule('/src/render/streetLamps.ts');
  const { LitBuildings } = await server.ssrLoadModule('/src/render/litBuildings.ts');
  const { Searchlights, wallSpots, lampSpots } = await server.ssrLoadModule('/src/render/searchlights.ts');
  const { NOTHING_DRAWN } = await server.ssrLoadModule('/src/render/light/drawn.ts');
  const { startLight } = await server.ssrLoadModule('/src/render/lightSwitch.ts');
  const { battleLayout, RESOLUTION } = await server.ssrLoadModule('/src/config.ts');
  const { TILE } = await server.ssrLoadModule('/src/render/tileFrames.ts');
  const { LIGHT } = await server.ssrLoadModule('/src/content/tuning.ts');
  const { createWorld, stepWorld } = await server.ssrLoadModule('/src/sim/world.ts');
  const { newRun } = await server.ssrLoadModule('/src/sim/run.ts');
  const { battleWorldOptions } = await server.ssrLoadModule('/src/sim/battleSetup.ts');
  const { spawnEnemy } = await server.ssrLoadModule('/src/sim/enemies.ts');
  const { devFire } = await server.ssrLoadModule('/src/sim/dev.ts');
  const { demoCommand } = await server.ssrLoadModule('/src/input/demoBot.ts');
  const { viewX, viewY } = await server.ssrLoadModule('/src/viewTransform.ts');

  m.standInImageData();
  const layout = battleLayout(RESOLUTION, TILE);
  const pilot = { look: 'soft', layer: { render: () => {} } };
  await startLight('full', async () => ({ makeLight: () => pilot }));
  const S = LIGHT.search;
  const DT = 1 / 60;
  const KINDS = { "hull's": /^lamp:/, searchlights: /^search:/, "enemy's": /^head:/, "traffic's": /^car:/, streetlights: /^street:/, fires: /^fire:/ };
  const f3 = (v) => v.toFixed(3);
  const pc = (v) => `${Math.round(v * 100)}%`;
  const table = (head, rows) => {
    console.log(`| ${head.join(' | ')} |`);
    console.log(`|${head.map(() => '---').join('|')}|`);
    for (const r of rows) console.log(`| ${r.join(' | ')} |`);
    console.log('');
  };
  /** The lights handed by kind, as `n (with shadows)`, and all. */
  const byKind = (light) => {
    const keys = light.lastKeys.lights;
    const lights = light.last.lights;
    const by = (test) => {
      const i = lights.map((_, j) => j).filter((j) => test(keys[j]));
      return `${i.length} (${i.filter((j) => lights[j].shadows).length})`;
    };
    const other = (k) => !Object.values(KINDS).some((r) => r.test(k));
    return [...Object.values(KINDS).map((r) => by((k) => r.test(k))), by(other), `${lights.length} (${lights.filter((l) => l.shadows).length})`];
  };
  const night = (seed, mode, over = {}) => createWorld(battleWorldOptions(newRun(seed, 'class2'), 324, 21, { recipe: { biome: 'temperate', approach: over.approach ?? null }, mode, condition: 'night', ...(over.strength ? { strength: over.strength } : {}) }));

  console.log(`LIGHT.search: ${JSON.stringify(S)}\n`);

  // What each strength of wall gets in play, over seeds 1 to 40 (a narrow field can drop guns).
  {
    const rows = [];
    for (const strength of ['normal', 'strong', 'objective']) {
      const got = new Map();
      for (let seed = 1; seed <= 40; seed++) {
        const w = night(seed, 'breach', { strength });
        const spots = wallSpots(w);
        const lamps = lampSpots(w.seed, spots.length);
        const at = `${spots.length} positions: lamps on ${lamps.map((i) => `${i + 1} (${spots[i].unit})`).join(', ')}`;
        const shape = `${spots.length} → ${lamps.length} on ${lamps.map((i) => i + 1).join(', ')}`;
        got.set(shape, [(got.get(shape)?.[0] ?? 0) + 1, at]);
      }
      for (const [shape, [n, example]] of got) rows.push([strength, shape, `${n} of 40`, example]);
    }
    console.log("A Breach wall's searchlights by its strength, over seeds 1 to 40 (temperate, the game's 21-tile field): how many positions it has in play, how many lamps, on which (along the wall, 1 the top of the screen's left), and one battle's, with what each lamp's position was planned to hold:\n");
    table(['strength', 'positions → lamps', 'battles', 'for example'], rows);
  }

  /**
   * A battle by night driven by the standard bot for up to `seconds`, its posts, lit buildings, and searchlights
   * stepped beside the sim, the light worked every frame twice, with the searchlights' lever as the battle has it and
   * off: the share of the time the hull is held by none, one, two, and three beams (of the lamps still lit), the time
   * to the first hold, the searchlights there are, and both lights at the moment the most searchlights are handed.
   */
  const play = (name, w, seconds) => {
    const posts = new StreetPosts(w.terrain);
    const buildings = new LitBuildings(w.terrain, posts.ground);
    const search = new Searchlights(w);
    const make = (lever) => {
      const light = new BattleLight(pilot, { textures: { exists: () => false } }, layout, w);
      light.time = 'night';
      if (lever) light.lamps.levers.search = lever;
      return light;
    };
    const [lit, off] = [make(null), make('off')];
    const held = [0, 0, 0, 0];
    let [first, best, steps, wall] = [null, { n: -1 }, 0, null];
    for (let i = 0; i < seconds * 60 && !w.behemoth.destroyed && w.extractedAt === null; i++) {
      stepWorld(w, demoCommand(w));
      posts.step(w);
      buildings.step(w);
      search.step(w);
      w.events.length = 0;
      steps++;
      const n = search.lamps.filter((l) => l.held && l.level > 0).length;
      held[Math.min(3, n)]++;
      if (n > 0 && first === null) first = w.time;
      if (wall === null && !w.objective.fortress && search.lamps.some((l) => l.on === 'wall')) wall = w.time;
      const [x0, y0] = [-104, Math.floor(viewY(w.behemoth.x) - 0.75 * layout.height) - 104];
      for (const light of [lit, off]) {
        light.lights.step(DT);
        light.light(x0, y0, w, DT, { ...NOTHING_DRAWN, street: posts, buildings, search });
      }
      // The most searchlights handed, and of those moments the one with the most lights handed in all.
      const handed = lit.lastKeys.lights.filter((k) => k.startsWith('search:')).length * 100 + lit.lastKeys.lights.length;
      if (handed > best.n) best = { n: handed, at: w.time, lit: byKind(lit), off: byKind(off) };
    }
    return { name, held: held.map((v) => v / steps), first, best, lamps: search.lamps.map((l) => l.key.slice(7)), seconds: w.time, wall };
  };

  const scenes = [
    play('a Pursuit by night on open ground (seed 4, temperate)', night(4, 'pursuit'), 120),
    play('a Pursuit by night through a city (seed 5, temperate, a city)', night(5, 'pursuit', { approach: 'urban' }), 120),
    ...['normal', 'strong', 'objective'].map((strength) => play(`a Breach by night, ${strength} (seed 4, temperate)`, night(4, 'breach', { strength }), 150)),
  ];
  console.log('Each driven by the standard bot (the Pursuits to 120 s or their end, the Breaches to 150 s), the light worked every frame:\n');
  table(
    ['scene', 'searchlights', 'played', 'held by none / one / two / three', 'first held'],
    scenes.map((s) => [s.name, s.lamps.join(', '), `${s.seconds.toFixed(0)} s${s.wall !== null ? ` (the wall placed at ${s.wall.toFixed(0)} s)` : ''}`, s.held.map(pc).join(' / '), s.first === null ? 'never' : `${s.first.toFixed(1)} s`]),
  );
  console.log('The lights the layer is handed by kind (in brackets, how many throw shadows) at the moment the most searchlights are handed (of those, the one with the most lights handed in all), the searchlights\' lever as the battle has it and off:\n');
  table(
    ['scene', 'at', 'lever', ...Object.keys(KINDS), 'everything else', 'all'],
    scenes.flatMap((s) => [
      [s.name, `${s.best.at.toFixed(1)} s`, 'as battle', ...s.best.lit],
      [s.name, '', 'off', ...s.best.off],
    ]),
  );

  // The heaviest moment: the city Pursuit 20 s in, three light tanks and a carrier near ahead, what burns round a house ahead set alight, the light worked 2 s there with the hull held.
  {
    const w = night(5, 'pursuit', { approach: 'urban' });
    const posts = new StreetPosts(w.terrain);
    const buildings = new LitBuildings(w.terrain, posts.ground);
    const search = new Searchlights(w);
    for (let i = 0; i < 20 * 60; i++) {
      stepWorld(w, demoCommand(w));
      posts.step(w);
      buildings.step(w);
      search.step(w);
      w.events.length = 0;
    }
    const b = w.behemoth;
    for (let i = 0; i < 3; i++) spawnEnemy(w, 'lightTank', b.x + 90 + 20 * i, b.y - 60 + 60 * i);
    spawnEnemy(w, 'apc', b.x + 130, b.y + 40);
    const fire = devFire(w);
    const make = (lever) => {
      const light = new BattleLight(pilot, { textures: { exists: () => false } }, layout, w);
      light.time = 'night';
      if (lever) light.lamps.levers.search = lever;
      return light;
    };
    const rows = [];
    for (const quality of ['full', 'low']) {
      await startLight(quality, async () => ({ makeLight: () => pilot }));
      const [lit, off] = [make(null), make('off')];
      const [x0, y0] = [-104, Math.floor(viewY(b.x) - 0.75 * layout.height) - 104];
      for (let i = 0; i < 120; i++) {
        search.step(w);
        w.time += DT;
        for (const light of [lit, off]) {
          light.lights.step(DT);
          light.light(x0, y0, w, DT, { ...NOTHING_DRAWN, street: posts, buildings, search });
        }
      }
      rows.push([quality, 'as battle', ...byKind(lit)], [quality, 'off', ...byKind(off)]);
    }
    await startLight('full', async () => ({ makeLight: () => pilot }));
    console.log(`The heaviest moment: the city Pursuit 20 s in, the Monolith ${Math.round(b.x - w.monolith.x)} px behind the hull, three light tanks and a carrier near ahead, a fire ahead (${fire}), the light worked 2 s with the hull held still:\n`);
    table(['quality', 'lever', ...Object.keys(KINDS), 'everything else', 'all'], rows);
  }

  // Brightness, and the picture: the hull on level temperate ground under the moon, its own three lamps lit, searchlights 150 px behind it and 59 up.
  const { ground } = m.grounds('temperate');
  // The hull's picture faces the sim's forward (+x, to the right); the battle turns it to face up the screen, and so does this.
  const facing = m.pictureOf('bh_hull');
  const hull = { w: facing.h, h: facing.w, rgba: new Uint8ClampedArray(facing.rgba.length), height: new Float32Array(facing.height.length) };
  for (let j = 0; j < facing.h; j++) {
    for (let i = 0; i < facing.w; i++) {
      const [k, t] = [j * facing.w + i, (facing.w - 1 - i) * hull.w + j];
      hull.height[t] = facing.height[k];
      for (let c = 0; c < 4; c++) hull.rgba[t * 4 + c] = facing.rgba[k * 4 + c];
    }
  }
  const [W, H] = [160, 220];
  const [cx, cy] = [W / 2, 90];
  /** The window lit by `lights` (shadows thrown), the hull standing at its middle if `withHull`: per pixel, the drawn colour (0 to 1), and whether the hull is drawn there. */
  const window = (lights, withHull = true) => {
    const top = LIGHT.top;
    const level = new Float32Array(W * H);
    const on = new Uint8Array(W * H);
    const colour = new Float32Array(W * H * 3);
    const [px, py] = [cx - Math.floor(hull.w / 2), cy - Math.floor(hull.h / 2)];
    for (let i = 0; i < W * H; i++) colour.set(ground, i * 3);
    if (withHull) {
      for (let j = 0; j < hull.h; j++) {
        for (let i = 0; i < hull.w; i++) {
          const k = j * hull.w + i;
          if (hull.rgba[k * 4 + 3] < 128) continue;
          const at = (py + j) * W + px + i;
          level[at] = hull.height[k];
          on[at] = 1;
          colour.set([hull.rgba[k * 4] / 255, hull.rgba[k * 4 + 1] / 255, hull.rgba[k * 4 + 2] / 255], at * 3);
        }
      }
    }
    const data = new Uint8Array(W * H);
    const fine = new Uint8Array(W * H);
    level.forEach((v, i) => {
      const l = (Math.min(v, top) / top) * 255;
      data[i] = Math.floor(l);
      fine[i] = Math.min(255, Math.round((l - Math.floor(l)) * 256));
    });
    const out = lightHeights({ w: W, h: H, data, fine }, { area: { x: 0, y: 0, w: W, h: H }, top, sun: m.MOON.sun, lights, casters: lights.length, least: LIGHT.nightLeast, steps: LIGHT.steps, shadow: LIGHT.shadow, added: true }, 'soft');
    const drawn = new Float32Array(W * H * 3);
    for (let i = 0; i < W * H; i++) for (let c = 0; c < 3; c++) drawn[i * 3 + c] = Math.min(1, colour[i * 3 + c] * decodeLight(out[i * 4 + c]) + out[W * H * 4 + i * 4 + c] / 255);
    return { drawn, on };
  };
  const lumaAt = (d, i) => m.luma([d[i * 3], d[i * 3 + 1], d[i * 3 + 2]]);
  /** The hull's deck: its mean and brightest; the ground in the 40 px round it: its brightest. */
  const measure = (lights) => {
    const { drawn, on } = window(lights);
    let [sum, n, most, groundMost] = [0, 0, 0, 0];
    for (let i = 0; i < W * H; i++) {
      const v = lumaAt(drawn, i);
      if (on[i]) [sum, n, most] = [sum + v, n + 1, Math.max(most, v)];
      else if (Math.hypot((i % W) - cx, Math.floor(i / W) - cy) < 40) groundMost = Math.max(groundMost, v);
    }
    return { mean: sum / n, most, groundMost };
  };
  const RAD = Math.PI / 180;
  /** A searchlight `back` px behind the window's middle and `side` px across, aimed at it (or `turn` degrees off), at its strength. */
  const mono = (side, back = 150, turn = 0, own = S.mono) => ({ x: cx + side, y: cy + back, z: own === S.mono ? S.mono.z : S.wall.z.gunEmplacement, color: [...S.color], strength: own.strength, add: S.add, reach: own.reach, shadows: true, spot: { bearing: Math.atan2(-side, back) + turn * RAD, spread: own.spread * RAD, edge: own.edge * RAD } });
  // The hull's own lamps, where the battle puts them on a Class II facing up the screen, moved to the window.
  const w0 = night(4, 'assault');
  const b0 = w0.behemoth;
  const own = lampLights(b0, null).map((l) => ({ ...l, x: l.x - viewX(b0.x, b0.y) + cx, y: l.y - viewY(b0.x) + cy }));
  const moonGround = m.groundAt(ground, { x: 0, y: 0 }, m.MOON);
  const beamGround = (d, kind) => m.groundAt(ground, { x: 0, y: -d }, { ...m.MOON, lights: [{ ...(kind === S.mono ? mono(0, 0) : mono(0, 0, 0, S.wall)), x: 0, y: 0, spot: { bearing: 0, spread: kind.spread * RAD, edge: kind.edge * RAD } }] });
  const deck = { none: measure([]), own: measure(own), one: measure([mono(0)]), alone: measure([mono(-S.mono.side), mono(0), mono(S.mono.side)]), three: measure([mono(-S.mono.side), mono(0), mono(S.mono.side), ...own]) };
  console.log('Brightness (0 to 1) on level temperate ground under the moon; the beams on their axis; the hull a Class II with its deck\'s own colours (its mean, and its brightest pixel), the Monolith\'s lamps 150 px behind its middle and 59 up:\n');
  table(
    ['what', 'brightness', 'against the moonlit ground'],
    [
      ['the moonlit ground', f3(moonGround), '1×'],
      ...[100, 200, 300].map((d) => [`ground in a Monolith's wandering beam, ${d} px out`, f3(beamGround(d, S.mono)), `${(beamGround(d, S.mono) / moonGround).toFixed(2)}×`]),
      ...[60, 120, 180].map((d) => [`ground in a wall's wandering beam, ${d} px out`, f3(beamGround(d, S.wall)), `${(beamGround(d, S.wall) / moonGround).toFixed(2)}×`]),
      ['the hull\'s deck, no beam on it, its own lamps out (mean / brightest)', `${f3(deck.none.mean)} / ${f3(deck.none.most)}`, '—'],
      ['the hull\'s deck, its own lamps lit (mean / brightest)', `${f3(deck.own.mean)} / ${f3(deck.own.most)}`, '—'],
      ['the hull\'s deck held by one beam, its own lamps out (mean / brightest)', `${f3(deck.one.mean)} / ${f3(deck.one.most)}`, `${(deck.one.mean / deck.none.mean).toFixed(2)}× the deck unlit`],
      ['the hull\'s deck held by three, its own lamps lit (mean / brightest)', `${f3(deck.three.mean)} / ${f3(deck.three.most)}`, `${(deck.three.mean / deck.none.mean).toFixed(2)}× the deck unlit`],
      ['the hull\'s deck held by three, its own lamps out (mean / brightest)', `${f3(deck.alone.mean)} / ${f3(deck.alone.most)}`, `${(deck.alone.mean / deck.none.mean).toFixed(2)}× the deck unlit`],
      ['the brightest ground within 40 px of the hull: its own lamps alone', f3(deck.own.groundMost), `${(deck.own.groundMost / moonGround).toFixed(2)}×`],
      ['the brightest ground within 40 px of the hull: held by three, its own lamps out', f3(deck.alone.groundMost), `${(deck.alone.groundMost / moonGround).toFixed(2)}×`],
      ['the brightest ground within 40 px of the hull: held by three, its own lamps lit', f3(deck.three.groundMost), `${(deck.three.groundMost / moonGround).toFixed(2)}×`],
    ],
  );

  // The Monolith's own glacis ahead of a lamp and its deck behind: its body as drawn, lit by the moon and one lamp aimed straight ahead and then at its widest.
  {
    const body = m.pictureOf('mono_body');
    const [bw, bh] = [body.w, 90];
    const top = LIGHT.top;
    const data = new Uint8Array(bw * bh);
    const fine = new Uint8Array(bw * bh);
    for (let j = 0; j < bh; j++) {
      for (let i = 0; i < bw; i++) {
        const l = (Math.min(body.height[j * bw + i] + 1.2, top) / top) * 255;
        data[j * bw + i] = Math.floor(l);
        fine[j * bw + i] = Math.min(255, Math.round((l - Math.floor(l)) * 256));
      }
    }
    // The lamp on the crest: the body's texture row `teeth + back` (its prow line is row 5).
    const [lx, ly] = [bw / 2, 5 + S.mono.back];
    const lit = (bearing) => {
      const lamp = { x: lx, y: ly, z: S.mono.z, color: [...S.color], strength: S.mono.strength, add: S.add, reach: S.mono.reach, shadows: true, spot: { bearing, spread: S.mono.spread * RAD, edge: S.mono.edge * RAD } };
      return lightHeights({ w: bw, h: bh, data, fine }, { area: { x: 0, y: 0, w: bw, h: bh }, top, sun: m.MOON.sun, lights: bearing === null ? [] : [lamp], casters: 1, least: LIGHT.nightLeast, steps: LIGHT.steps, shadow: LIGHT.shadow, added: true }, 'soft');
    };
    const bare = lit(null);
    const at = (pic, x, y) => {
      const k = y * bw + x;
      const c = [0, 1, 2].map((n) => Math.min(1, (body.rgba[k * 4 + n] / 255) * decodeLight(pic[k * 4 + n]) + pic[bw * bh * 4 + k * 4 + n] / 255));
      return m.luma(c);
    };
    const rows = [];
    for (const [what, bearing] of [['aimed straight ahead', 0], [`aimed its widest, ${S.mono.most}° off ahead`, S.mono.most * RAD]]) {
      const pic = lit(bearing);
      const glacis = [10, 20, 30].map((y) => `${f3(at(pic, lx, y))} (${f3(at(bare, lx, y))})`);
      let behind = 0;
      for (let y = Math.ceil(ly) + 1; y < bh; y++) for (let x = 0; x < bw; x++) behind = Math.max(behind, Math.abs(at(pic, x, y) - at(bare, x, y)));
      rows.push([what, ...glacis, f3(behind)]);
    }
    console.log(`The Monolith's own glacis ahead of its middle lamp (texture rows 10, 20, 30; the lamp is on row ${ly}, the crest; in brackets the moon alone) and the most a pixel of its body behind the lamp's row is changed by the lamp:\n`);
    table(['the lamp', 'glacis, row 10 (the bumper\'s top)', 'row 20', 'row 30', 'deck behind: the most a pixel changes'], rows);
  }

  // The main thread's time a frame: the city Pursuit, the bot driving on, with the searchlights and with their lever off.
  {
    const FRAMES = 600;
    const rows = [];
    let steps = [];
    for (const lever of [null, 'off']) {
      const w = night(5, 'pursuit', { approach: 'urban' });
      const posts = new StreetPosts(w.terrain);
      const buildings = new LitBuildings(w.terrain, posts.ground);
      const search = new Searchlights(w);
      const light = new BattleLight(pilot, { textures: { exists: () => false } }, layout, w);
      light.time = 'night';
      if (lever) light.lamps.levers.search = lever;
      const times = [];
      steps = [];
      for (let k = 0; k < 120 + FRAMES; k++) {
        stepWorld(w, demoCommand(w));
        posts.step(w);
        buildings.step(w);
        const t1 = performance.now();
        search.step(w);
        steps.push(performance.now() - t1);
        w.events.length = 0;
        light.lights.step(DT);
        const y0 = Math.floor(viewY(w.behemoth.x) - 0.75 * layout.height) - 104;
        const t0 = performance.now();
        light.light(-104, y0, w, DT, { ...NOTHING_DRAWN, street: posts, buildings, search });
        if (k >= 120) times.push(performance.now() - t0);
      }
      times.sort((a, c) => a - c);
      rows.push([lever ? 'the searchlights\' lever off' : 'with the searchlights', `${light.lastKeys.lights.filter((k) => k.startsWith('search:')).length}`, `${times[Math.floor(times.length / 2)].toFixed(3)} ms`]);
    }
    steps.sort((a, c) => a - c);
    console.log(`The battle's light a frame (\`BattleLight.light\`, the heights not built, the layer stood in for), the city Pursuit from 2 s in, the bot driving on, the median of ${FRAMES} frames at full, Node ${process.version}; \`Searchlights.step\` ${steps[Math.floor(steps.length / 2)].toFixed(4)} ms a step (the median), ${steps[steps.length - 1].toFixed(3)} ms at most:\n`);
    table(['scene', 'searchlights handed (last frame)', 'light() a frame'], rows);
  }

  // The picture: three panels, each the window at three times its size: the searchlights out, held by one, held by three; the hull's own lamps lit in each.
  {
    const panels = [own, [mono(0), ...own], [mono(-S.mono.side), mono(0), mono(S.mono.side), ...own]].map((lights) => window(lights).drawn);
    const Z = 3;
    const gap = 4;
    const [pw, ph] = [3 * W * Z + 2 * gap, H * Z];
    const rgba = new Uint8Array(pw * ph * 4).fill(255);
    panels.forEach((d, n) => {
      for (let y = 0; y < ph; y++) {
        for (let x = 0; x < W * Z; x++) {
          const i = Math.floor(y / Z) * W + Math.floor(x / Z);
          const o = (y * pw + n * (W * Z + gap) + x) * 4;
          for (let c = 0; c < 3; c++) rgba[o + c] = Math.round(d[i * 3 + c] * 255);
        }
      }
    });
    const dir = resolve(root, 'renders/searchlights');
    mkdirSync(dir, { recursive: true });
    const path = resolve(dir, 'hull-held.png');
    writeFileSync(path, png(pw, ph, rgba));
    console.log(`The picture (the hull on plain temperate ground by night, its own lamps lit: the searchlights out; held by the Monolith's middle beam from 150 px behind and 59 up; held by all three), ${pw} × ${ph}:\n  ${path}`);
  }
} finally {
  await server.close();
}
