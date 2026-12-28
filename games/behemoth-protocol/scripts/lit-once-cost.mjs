// What the game's start costs with the pictures lit once (src/render/lit/once.ts; docs/features/12-pictures-lit-once.md
// "Pictures lit once"), timed in Node on this machine: every picture the boot makes today (the old art), the lit set,
// the lit set and its once-lit set together; each hull's armor in a kind (its plates and side pieces and their wear),
// lit and lit once (made when a battle first needs them), and every hull's in every kind; one terrain sheet of a biome and look, raw and lit once; one painted
// ground chunk, painted and lit once; and whether the CPU lighter makes a small night scene cheap (256 × 192, a moon and
// a handful of lamps). Each step is timed once, cold, as a page's start meets it (every module loaded afresh), and the
// median of a few such starts is printed. No browser.
//
//   npm run lit:cost [-- --biome <id>] [--look <id>] [--runs N]

import { resolve } from 'node:path';
import { performance } from 'node:perf_hooks';
import { loadGame } from '@html-games/tools';

const root = resolve(import.meta.dirname, '..');
const args = process.argv.slice(2);
const option = (name, fallback) => {
  const at = args.indexOf(name);
  return at < 0 ? fallback : args[at + 1];
};
const runs = Number(option('--runs', 5));

/** The time of `fn` in ms, and what it gave. */
function time(fn) {
  const t0 = performance.now();
  const last = fn();
  return { ms: performance.now() - t0, last };
}
const ms = (v) => `${v.toFixed(v < 10 ? 2 : 0)} ms`;

const game = await loadGame(root, { phaser: '/scripts/phaser-stand-in.mjs' });
try {
  /** One page's start: every module loaded afresh, so each step is timed as a page meets it, once and cold. */
  async function start() {
    game.forget();
    const rows = [];
    const lit = await game.load('/src/render/lit/index.ts');
    const once = await game.load('/src/render/lit/once.ts');
    const old = await game.load('/src/render/lit/old.ts');
    const armor = await game.load('/src/render/lit/armor.ts');
    const { LOOKS, lookPalette } = await game.load('/src/render/looks.ts');
    const { GroundPainter } = await game.load('/src/render/views/ground.ts');
    const { TILE } = await game.load('/src/render/views/tileFrames.ts');
    const { TERRAIN_GEN, LIGHT } = await game.load('/src/content/tuning.ts');
    const { createWorld } = await game.load('/src/sim/world.ts');
    const { newRun } = await game.load('/src/sim/run.ts');
    const { lightHeights } = await game.load('@html-games/light/webgl');
    const { sunOf } = await game.load('/src/render/light/lights.ts');

    const biome = option('--biome', 'temperate');
    const look = LOOKS[biome].find((l) => l.id === option('--look', LOOKS[biome][0].id));
    const count = (set) => [...set.values()].reduce((n, f) => n + f.size, 0);

    // The boot: the old art (what the boot draws today, into the stand-in canvas), each made afresh.
    const oldArt = time(() => old.oldArt());
    rows.push(['the old art, every texture the boot makes (oldArt)', oldArt.ms, `${oldArt.last.size} textures`]);
    const set = time(() => lit.makeLitSet());
    rows.push(['the lit set (makeLitSet)', set.ms, `${count(set.last)} pictures`]);
    const both = time(() => once.setOnce(set.last, lit.litOverlays()));
    rows.push(['  and its once-lit set (setOnce)', both.ms, `${count(both.last)} pictures lit once`]);
    rows.push(['the lit set and its once-lit set together', set.ms + both.ms, '']);

    // A battle's start in a kind of armor: its hull's plates and side pieces (pods, legs, skirts, flank rows) and their wear in the kind, lit and lit once (makeArmorSet; the hull's body and side pieces made too).
    const pictures = (d) => [...d.lit.values()].reduce((n, f) => n + f.size, 0);
    const { CHASSIS } = await game.load('/src/content/chassis.ts');
    const { ARMOR_KINDS } = await game.load('/src/content/upgrades.ts');
    for (const c of Object.keys(CHASSIS)) {
      const one = time(() => armor.makeArmorSet(c, 'reactive'));
      rows.push([`${CHASSIS[c].name}'s armor in one kind, lit and lit once (makeArmorSet)`, one.ms, `${pictures(one.last)} pictures, and as many lit once`]);
    }
    const every = time(() => Object.keys(CHASSIS).flatMap((c) => ARMOR_KINDS.map((k) => armor.makeArmorSet(c, k))));
    rows.push([`every hull's armor in every kind (${every.last.length}), lit and lit once`, every.ms, `${every.last.reduce((n, d) => n + pictures(d), 0)} pictures, and as many lit once`]);

    // A battle's start in a biome and look: its two terrain sheets.
    const oldSheet = time(() => old.oldSheets(biome, look));
    rows.push([`the old terrain sheets, ${biome} ${look.id}`, oldSheet.ms, '']);
    const sheet = time(() => lit.makeLitSheet(biome, look));
    rows.push([`the lit terrain sheets, ${biome} ${look.id} (makeLitSheet)`, sheet.ms, `${sheet.last.tiles.size + sheet.last.clumps.size} frames`]);
    const sheetOnce = time(() => once.sheetOnce(sheet.last));
    rows.push([`  and lit once (sheetOnce)`, sheetOnce.ms, '']);

    // One painted ground chunk of the pilot battle's ground, painted with its heights, then lit once.
    const w = createWorld({ frameWidth: 324, fieldRows: 21, seed: 11, behemoth: newRun(11, 'class2').behemoth, recipe: { biome, approach: null } });
    const CHUNK = TERRAIN_GEN.chunkCols;
    const paint = () => {
      const p = new GroundPainter(w.terrain, look, lookPalette(biome, look), 2, CHUNK, TILE, { lit: true });
      for (let c = 0; c < CHUNK; c++) p.paintColumn(c);
      return p;
    };
    const painted = time(paint);
    const p = painted.last;
    rows.push([`a painted ground chunk, ${p.width} × ${p.height} (GroundPainter, lit)`, painted.ms, '']);
    const chunk = time(() => once.lightOnce(p.pixels, p.heights, p.width, p.height, 'repeat'));
    rows.push(['  and lit once (lightOnce)', chunk.ms, '']);

    // A small night scene, 256 × 192: the moon and a handful of lamps over what stands in a town (houses and trees from the sheet).
    const [SW, SH] = [256, 192];
    const data = new Uint8Array(SW * SH);
    const fine = new Uint8Array(SW * SH);
    const stand = [...sheet.last.tiles].filter(([n]) => n.startsWith('s.house')).map(([, pic]) => pic).concat([...sheet.last.clumps].filter(([n]) => n.startsWith('t.')).map(([, pic]) => pic));
    let k = 0;
    for (let y = 8; y < SH - 24; y += 26) {
      for (let x = 8; x < SW - 24; x += 30) {
        const pic = stand[k++ % stand.length];
        for (let j = 0; j < pic.h; j++) {
          for (let i = 0; i < pic.w; i++) {
            const v = (pic.height[j * pic.w + i] / LIGHT.top) * 255;
            const at = (y + j) * SW + x + i;
            if (v > data[at] + fine[at] / 256) [data[at], fine[at]] = [Math.floor(v), Math.round((v - Math.floor(v)) * 255)];
          }
        }
      }
    }
    const lamps = [[40, 40], [200, 30], [120, 100], [60, 160], [220, 150], [150, 60]].map(([x, y]) => ({ x, y, z: 14, color: [1, 0.84, 0.56], strength: 0.6, add: 0.2, reach: 60, shadows: true }));
    const scene = { area: { x: 0, y: 0, w: SW, h: SH }, top: LIGHT.top, sun: sunOf('night'), lights: lamps, casters: LIGHT.casters, least: LIGHT.nightLeast, steps: LIGHT.steps, shadow: LIGHT.shadow, added: true };
    const night = time(() => lightHeights({ w: SW, h: SH, data, fine }, scene, 'soft'));
    rows.push([`a night scene ${SW} × ${SH}: the moon and ${lamps.length} lamps, each throwing shadows (lightHeights, soft)`, night.ms, '']);
    return rows;
  }

  const all = [];
  for (let i = 0; i < runs; i++) all.push(await start());
  // The median of each step over the runs.
  const rows = all[0].map(([name, , note], r) => {
    const t = all.map((run) => run[r][1]).sort((a, b) => a - b);
    return [name, t[Math.floor(t.length / 2)], note];
  });
  const width = Math.max(...rows.map(([name]) => name.length));
  console.log(`Each step once, cold, as a page's start meets it; the median of ${runs} starts (every module loaded afresh for each), Node ${process.version}:`);
  for (const [name, v, note] of rows) console.log(`  ${name.padEnd(width)}  ${ms(v).padStart(9)}  ${note}`);
} finally {
  await game.close();
}
