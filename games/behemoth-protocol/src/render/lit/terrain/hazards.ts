import { Rng } from '../../../sim/rng';
import type { Pal } from '../../looks';
import { PAL } from '../../palette';
import { BEND_W, BENDS, CLUMP, CLUMP_FRAMES, CRATER_SIZES, CRATER_VARIANTS, frameName, TILE, TILE_FRAMES, type ClumpFrame, type TileFrame } from '../../tileFrames';
import type { LitFamily } from '../family';
import { HEIGHTS } from '../heights';
import { dome, paint, type LitPainter, type LitPicture } from '../picture';

/**
 * The rail line and the field's hazards as lit pictures (SPEC §11.5), in every biome and look: rail
 * whole and torn (along the field and across it), the armored line's track and ballast and their
 * bends, tunnel mouths and the cap, the swept mine and the dud, tank traps whole, chipped, and
 * down, the bunker tile in its four states, the wasteland's wrecks, craters (drawn whole and cut
 * into tiles, every size and variant), the tank and derrick pads, and on the overlay sheet the
 * storage tank and the derrick, whole and damaged. Each is the old picture (render/tileArt.ts
 * `drawTile`, `drawBend`, `crater`, `fuelTank`, `derrick`, `wreck`; render/placeholder.ts `mine_dud`)
 * at its seed, its rolls taken in the old order so every fleck, hole, and chip lies where the old
 * one's did, with the painted light taken out: no drop shadow, lit edge, shaded rim, or outline
 * drawn for a dark side. What a surface is of itself stays as colour (ballast stones, scorch, a hazard
 * band, a tunnel's lintel stripes); the shapes are heights.
 *
 * **Open air:** a derrick is an open lattice, drawn as the laser tower's mast is (legs with light
 * between them: the pixels between are not painted), its crown block said to stand on open air
 * (`LitPicture.under`). A storage tank is a solid drum; a tunnel's mouth is solid.
 *
 * **A crater is a bowl by its rim.** A picture cannot go below the ground it lies on, so the floor
 * lies at the ground's own level and the rim of thrown earth stands over it; the wall between falls
 * from the crest to the floor, and the light shades it.
 *
 * Salvage stands on the ground in no picture of this family (it is the motes in flight), and none of
 * the old pictures here is exempt.
 */

const R = HEIGHTS.railLine;
const U = HEIGHTS.tunnel;
const K = HEIGHTS.crater;
const M = HEIGHTS.mine;
const TT = HEIGHTS.tankTrap;
const B = HEIGHTS.bunker;
const W = HEIGHTS.wreck;
const PD = HEIGHTS.pad;
const S = HEIGHTS.storageTank;
const D = HEIGHTS.derrick;

const T = TILE;
const smooth = (t: number) => t * t * (3 - 2 * t);
const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));

/**
 * A ragged blot on the ground (as the old `scorch`): solid out to about `r`, wobbling by angle, then
 * flecks thinning to the tile's edge; see-through round it. Its core lies `z` over the ground, its
 * flecks level. (The woods' and the roads' own are not exported: this is a third copy.)
 */
function scorch(p: LitPainter, rng: Rng, r: number, core: readonly string[], flecks: readonly string[], z = 0): void {
  const c = T / 2;
  const [a, b] = [rng.range(0, Math.PI * 2), rng.range(0, Math.PI * 2)];
  for (let y = 0; y < T; y++) {
    for (let x = 0; x < T; x++) {
      const d = Math.hypot(x + 0.5 - c, y + 0.5 - c);
      const th = Math.atan2(y + 0.5 - c, x + 0.5 - c);
      const edge = r + 1.2 * Math.sin(3 * th + a) + 0.8 * Math.sin(5 * th + b);
      if (d < edge) p.px(x, y, rng.chance(0.6) ? core[0]! : rng.pick(core), z);
      else if (d < c && rng.chance(0.45 * (1 - (d - edge) / (c - edge)))) p.px(x, y, rng.pick(flecks), 0);
    }
  }
}

/**
 * `n` flecks of `color` in a rect from the old speckle's rolls: on what stands there the colour
 * alone, or lowered by `drop` (a chip, a pit); on bare ground a fleck lying at `off`.
 */
function fleck(p: LitPainter, rng: Rng, x: number, y: number, w: number, h: number, n: number, color: string, drop: number, off: number): void {
  for (let i = 0; i < n; i++) {
    const [fx, fy] = [x + rng.int(0, w - 1), y + rng.int(0, h - 1)];
    if (p.opaque(fx, fy)) {
      p.mark(fx, fy, color);
      if (drop > 0) p.lift(fx, fy, Math.max(off, p.z(fx, fy) - drop));
    } else p.px(fx, fy, color, off);
  }
}

/** A disc's height from its edge in: a steep rim (over `rim` px) up to a flat top. */
const drum = (cx: number, cy: number, r: number, rim: number, edge: number, top: number) => (x: number, y: number) =>
  edge + (top - edge) * dome(clamp((r - Math.hypot(x + 0.5 - cx, y + 0.5 - cy)) / rim, 0, 1));

// ── The line ─────────────────────────────────────────────────────────────────────────────────

/** A branch line's rails on sleepers over ballast (`rail*`), along the field or across it. Torn: bent rail ends lying askew, and flung earth. */
function rails(torn: boolean, across: boolean, pal: Pal, rng: Rng): LitPicture {
  return paint(T, T, (p) => {
    const bar = (a: number, b: number, la: number, lb: number, color: string, z: number) => (across ? p.rect(b, a, lb, la, color, z) : p.rect(a, b, la, lb, color, z));
    p.rect(0, 0, T, T, pal.gravel, R.gravel);
    p.speckle(rng, 0, 0, T, T, 14, pal.stoneDark);
    for (let y = 1; y < T; y += 4) bar(2, y, 12, 2, PAL.sleeper, R.sleeper);
    if (!torn) {
      bar(4, 0, 1, T, PAL.railSteel, R.rail);
      bar(11, 0, 1, T, PAL.railSteel, R.rail);
    } else {
      bar(4, 0, 1, 6, PAL.railSteel, R.rail);
      bar(5, 6, 1, 3, PAL.railSteel, R.bent);
      bar(11, 9, 1, 7, PAL.railSteel, R.rail);
      bar(10, 6, 1, 3, PAL.railSteel, R.bent);
      p.speckle(rng, 0, 0, T, T, 8, pal.dirtDark);
    }
  });
}

/** The main line's two heavy rails (the old `hardRails`, its dark side not painted): two pixels of steel. */
function hardRails(p: LitPainter, y: number, h: number): void {
  for (const x of [3, 11]) p.rect(x, y, 2, h, PAL.railSteel, R.rail);
}

/** The hardened main line (`track`): pale concrete sleepers close together on a deep ballast bed. */
function track(pal: Pal, rng: Rng): LitPicture {
  return paint(T, T, (p) => {
    p.rect(0, 0, T, T, pal.gravel, R.gravel);
    p.speckle(rng, 0, 0, T, T, 18, pal.stoneDark);
    for (let y = 0; y < T; y += 3) p.rect(1, y, 14, 2, pal.stone, R.sleeper);
    hardRails(p, 0, T);
  });
}

/** The gravel between the main line's two tracks (`ballast`): the same bed, raked level. */
function ballast(pal: Pal, rng: Rng): LitPicture {
  return paint(T, T, (p) => {
    p.rect(0, 0, T, T, pal.gravel, R.gravel);
    p.speckle(rng, 0, 0, T, T, 22, pal.stoneDark);
    p.speckle(rng, 0, 0, T, T, 9, pal.stone);
    p.speckle(rng, 0, 0, T, T, 2, pal.stone);
  });
}

/** The track or the ballast through a tile where it steps sideways (`bend.track.*`, `bend.ballast.*`, as the old `drawBend`). */
function bend(kind: 'track' | 'ballast', into: number, out: number, pal: Pal, rng: Rng): LitPicture {
  return paint(BEND_W, T, (p) => {
    for (let y = 0; y < T; y++) {
      const t = (T - 0.5 - y) / T;
      const x0 = Math.round(BEND_W / 2 + (T / 2) * (into * (1 - t) ** 2 + out * t * t)) - T / 2;
      p.rect(x0, y, T, 1, pal.gravel, R.gravel);
      if (kind === 'ballast') {
        for (let k = 0; k < 2; k++) {
          const x = x0 + rng.int(0, 15);
          p.mark(x, y, rng.chance(0.3) ? pal.stone : pal.stoneDark);
        }
      } else {
        if (y % 3 < 2) p.rect(x0 + 1, y, 14, 1, pal.stone, R.sleeper);
        else if (rng.chance(0.6)) p.mark(x0 + rng.int(0, 15), y, pal.stoneDark);
        for (const x of [3, 11]) p.rect(x0 + x, y, 2, 1, PAL.railSteel, R.rail);
      }
    }
  });
}

/**
 * A tunnel's portal (`tunnel_in`, `tunnel_out`, `tunnel_cap`): a concrete headwall, solid, with
 * its way in cut down to the line at the tile's open end under a hazard-striped lintel. The cap's
 * joints are cut into it.
 */
function portal(name: 'tunnel_in' | 'tunnel_out' | 'tunnel_cap', pal: Pal, rng: Rng): LitPicture {
  return paint(T, T, (p) => {
    p.rect(0, 0, T, T, PAL.concreteDark, U.wall);
    p.speckle(rng, 0, 0, T, T, 14, PAL.concrete);
    if (name === 'tunnel_cap') {
      for (let i = 0; i < T; i++) {
        p.px(i, 7, PAL.outline, U.wall - U.joint);
        p.px(7, i, PAL.outline, U.wall - U.joint);
      }
      return;
    }
    const into = name === 'tunnel_in';
    p.rect(1, into ? 4 : 0, 14, 12, pal.hole, U.floor);
    for (const x of [3, 11]) p.rect(x, into ? T - 4 : 0, 2, 4, PAL.railSteel, U.rail);
    for (let x = 0; x < T; x += 2) p.rect(x, into ? 2 : 12, 2, 2, x % 4 === 0 ? PAL.warn : PAL.outline, U.wall);
    for (const x of [0, T - 1]) p.px(x, into ? 1 : 14, PAL.amberHot, U.wall);
  });
}

// ── Mines and traps ──────────────────────────────────────────────────────────────────────────

/** A mine's lid: a low disc, rounded over its edge. */
const lid = (cx: number, cy: number, r: number, top: number) => (x: number, y: number) => M.edge + (top - M.edge) * dome(clamp((r - Math.hypot(x + 0.5 - cx, y + 0.5 - cy)) / r, 0, 1));

/** A swept mine (`mine`): its lid showing through the ground, the firing button, and the warning ticks beside it (colour on the ground). */
function sweptMine(pal: Pal): LitPicture {
  return paint(T, T, (p) => {
    p.disc(8, 8, 3.5, PAL.mineBody, lid(8, 8, 3.5, M.lid));
    p.px(8, 8, PAL.mineHi, M.button);
    p.rect(2, 2, 2, 1, pal.warn, 0);
    p.rect(2, 2, 1, 2, pal.warn, 0);
    p.rect(12, 12, 2, 1, pal.warn, 0);
    p.rect(13, 11, 1, 2, pal.warn, 0);
  });
}

/** A mine an EMP pulse killed (`mine_dud`, 7 × 7): its lid dark and burnt out, no warning ticks. */
function deadMine(): LitPicture {
  return paint(7, 7, (p) => {
    p.disc(3.5, 3.5, 3.2, PAL.ash, lid(3.5, 3.5, 3.2, M.dud));
    p.px(3, 3, PAL.hole, M.edge);
  });
}

/** A tank trap's tooth, 5 px across: square rings stepping up to the peak. */
function tooth(p: LitPainter, x: number, y: number): void {
  for (let dy = -2; dy <= 2; dy++) for (let dx = -2; dx <= 2; dx++) p.px(x + dx, y + dy, PAL.concrete, TT.rings[2 - Math.max(Math.abs(dx), Math.abs(dy))]!);
}

/** Tank traps: three teeth whole, two chipped (`tankTrap_damaged`), or knocked down into pieces (`tankTrap_down`). */
function trap(name: 'tankTrap_intact' | 'tankTrap_damaged' | 'tankTrap_down', rng: Rng): LitPicture {
  return paint(T, T, (p) => {
    if (name === 'tankTrap_down') {
      for (let i = 0; i < 7; i++) {
        const [x, y, w, h] = [rng.int(1, 13), rng.int(1, 13), rng.int(1, 2), rng.int(1, 2)];
        p.rect(x, y, w, h, rng.pick([PAL.concrete, PAL.concreteDark]), TT.rubble);
      }
      return;
    }
    const teeth: [number, number][] = name === 'tankTrap_intact' ? [[4, 4], [11, 6], [6, 11]] : [[4, 4], [10, 10]];
    for (const [x, y] of teeth) tooth(p, x, y);
    if (name === 'tankTrap_damaged') fleck(p, rng, 6, 2, 8, 8, 7, PAL.concreteDark, TT.chip, TT.rubble / 2);
  });
}

// ── Bunkers and wrecks ───────────────────────────────────────────────────────────────────────

/** A bunker (`bunker_*`): a domed pillbox with a firing slit forward, in a berm of dug earth; blown open or crushed it is a blot of earth and concrete. */
function bunker(name: 'bunker_intact' | 'bunker_damaged' | 'bunker_destroyed' | 'bunker_flattened', pal: Pal, rng: Rng): LitPicture {
  return paint(T, T, (p) => {
    if (name === 'bunker_destroyed') {
      scorch(p, rng, 6, [pal.dirtDark, pal.rubbleDark, pal.dirt], [pal.dirt, pal.rubbleDark]);
      p.disc(8, 8, 3, pal.hole, 0);
      for (let i = 0; i < 5; i++) {
        const a = rng.range(0, Math.PI * 2);
        const d = rng.range(3, 5.5);
        const [x, y] = [Math.round(8 + Math.cos(a) * d) - 1, Math.round(8 + Math.sin(a) * d) - 1];
        // Tipped: its inner end low, rising outward from the blast.
        p.rect(x, y, rng.int(2, 3), 2, rng.pick([PAL.concrete, PAL.concreteDark, PAL.concreteHi]), (zx, zy) => B.slab + (B.slabTip - B.slab) * clamp((Math.hypot(zx + 0.5 - 8, zy + 0.5 - 8) - 2) / 4, 0, 1));
      }
      return;
    }
    if (name === 'bunker_flattened') {
      scorch(p, rng, 5, [pal.dirt, pal.dirtDark], [pal.dirt, pal.rubbleDark]);
      fleck(p, rng, 4, 4, 8, 8, 8, PAL.concreteDark, 0, B.chip);
      fleck(p, rng, 4, 4, 8, 8, 4, PAL.concrete, 0, B.chip);
      return;
    }
    scorch(p, rng, 6.5, [pal.dirtDark, pal.dirt], [pal.dirt, pal.dirtDark], B.berm);
    p.disc(8, 8, 7, PAL.concrete, drum(8, 8, 7, 2.5, B.edge, B.top));
    p.disc(8, 8, 4, PAL.concreteDark, B.hatch);
    p.rect(4, 2, 8, 2, pal.hole, (x, y) => p.z(x, y) - B.slit);
    if (name === 'bunker_damaged') {
      fleck(p, rng, 3, 3, 10, 10, 10, pal.hole, B.pit, 0);
      p.rect(10, 9, 3, 3, pal.rubbleDark, (x, y) => Math.min(p.z(x, y), B.broken));
    }
  });
}

/** A burnt-out vehicle (`wreck_*`, the wasteland's): hull, tracks, a turret ring with an empty well, scorch round it; cut apart or crushed it is scrap in a blot of earth. */
function wreck(name: 'wreck_intact0' | 'wreck_intact1' | 'wreck_damaged' | 'wreck_destroyed' | 'wreck_flattened', pal: Pal, rng: Rng): LitPicture {
  return paint(T, T, (p) => {
    if (name === 'wreck_destroyed') {
      scorch(p, rng, 6, [pal.dirtDark, pal.ash], [pal.ash, pal.dirtDark]);
      for (let i = 0; i < 6; i++) {
        const [x, y, w, h] = [rng.int(3, 11), rng.int(3, 11), rng.int(2, 3), rng.int(1, 2)];
        // Tipped, one end on the ground.
        p.rect(x, y, w, h, rng.pick([PAL.wreck, PAL.wreckHi, PAL.rust]), (zx) => W.plate + (W.plateTip - W.plate) * ((zx - x) / w));
      }
      p.rect(3, 11, 9, 2, PAL.wreckDark, W.run);
      return;
    }
    if (name === 'wreck_flattened') {
      scorch(p, rng, 5, [pal.dirt, pal.dirtDark], [pal.dirt, pal.ash]);
      fleck(p, rng, 4, 4, 8, 8, 8, PAL.wreckDark, 0, W.crushed);
      fleck(p, rng, 4, 4, 8, 8, 4, PAL.rust, 0, W.crushed);
      return;
    }
    const kind = name === 'wreck_intact1' ? 1 : 0;
    scorch(p, rng, 6.5, [pal.ash, pal.hole, pal.ash], [pal.ash, pal.hole]);
    const [x, y, w, h] = kind === 0 ? [2, 3, 11, 9] : [3, 2, 9, 11];
    p.rect(x, y, w, h, PAL.wreck, W.hull);
    if (kind === 0) {
      p.rect(x, y, w, 2, PAL.wreckDark, W.track);
      p.rect(x, y + h - 2, w, 2, PAL.wreckDark, W.track);
    } else {
      p.rect(x, y, 2, h, PAL.wreckDark, W.track);
      p.rect(x + w - 2, y, 2, h, PAL.wreckDark, W.track);
    }
    p.disc(x + w / 2, y + h / 2, 2.5, PAL.wreckDark, W.ring);
    p.disc(x + w / 2, y + h / 2, 1.2, pal.hole, W.well);
    p.speckle(rng, x, y, w, h, 6, PAL.rust);
    if (name === 'wreck_damaged') {
      const [hx, hy] = [rng.int(x, x + w - 4), rng.int(y, y + h - 3)];
      p.rect(hx, hy, 4, 3, pal.hole, (zx, zy) => Math.max(W.crushed, p.z(zx, zy) - W.holed));
      fleck(p, rng, x, y, w, h, 6, pal.hole, W.holed, 0);
    }
  });
}

// ── Craters ──────────────────────────────────────────────────────────────────────────────────

/**
 * A round crater `size` tiles across, drawn whole (as the old `crater`: a ragged outline of a few
 * lobes, a lip of thrown earth, a wall, a scorched floor deepening to the middle). Its rim's crest
 * stands over the ground at the lip's inner edge; the earth falls away outward to the ground beyond
 * and inward down the wall to a floor at the ground's own level.
 */
function crater(size: 1 | 2 | 3, rng: Rng, pal: Pal): LitPicture {
  const w = size * T;
  const c = w / 2;
  const reach = size === 1 ? c - rng.range(1, 2.6) : c - 1;
  const lip = 1 + size * 0.5;
  const wall = lip + 1 + size * 0.5;
  const crest = K.crest[size];
  const [a3, a5] = [rng.range(0, 6.28), rng.range(0, 6.28)];
  return paint(w, w, (p) => {
    for (let y = 0; y < w; y++) {
      for (let x = 0; x < w; x++) {
        const dx = x + 0.5 - c;
        const dy = y + 0.5 - c;
        const angle = Math.atan2(dy, dx);
        const r = reach * (0.93 + 0.05 * Math.sin(3 * angle + a3) + 0.03 * Math.sin(5 * angle + a5));
        const d = r - Math.hypot(dx, dy);
        const roll = rng.next();
        if (d < 0) {
          // Outside: the ground, with dirt thrown out over it.
          if (d > -2.5 && roll < 0.3) p.px(x, y, pal.dirt, 0);
          continue;
        }
        if (d < lip) p.px(x, y, roll < 0.18 ? pal.rubble : pal.dirt, crest * smooth(d / lip));
        else if (d < wall) p.px(x, y, roll < 0.15 ? pal.rubble : pal.dirtDark, crest * (1 - smooth((d - lip) / (wall - lip))));
        else if (size > 1 && d > r * 0.62) p.px(x, y, roll < 0.06 ? pal.ash : pal.hole, 0);
        else p.px(x, y, roll < 0.05 ? pal.ash : (x + y) & 1 ? pal.hole : pal.dirtDark, 0);
      }
    }
  });
}

/** A tile-sized piece of a picture: its pixels from (x, y). */
function cut(pic: LitPicture, x: number, y: number, size: number): LitPicture {
  return paint(size, size, (p) => {
    for (let j = 0; j < size; j++) {
      for (let i = 0; i < size; i++) {
        const k = (y + j) * pic.w + x + i;
        if (pic.rgba[k * 4 + 3] === 0) continue;
        p.px(i, j, '#000000', pic.height[k]!);
        p.rgba.set(pic.rgba.subarray(k * 4, k * 4 + 4), (j * size + i) * 4);
      }
    }
  });
}

// ── Pads, tanks, and derricks ────────────────────────────────────────────────────────────────

/** A storage tank's pad (`tank_pad`): poured concrete, stained. */
function tankPad(pal: Pal, rng: Rng): LitPicture {
  return paint(T, T, (p) => {
    p.rect(0, 0, T, T, PAL.concreteDark, PD.tank);
    p.speckle(rng, 0, 0, T, T, 12, PAL.concrete);
    p.speckle(rng, 0, 0, T, T, 6, pal.hole);
  });
}

/** A wellhead's pad (`derrick_pad`): packed earth round an oil stain. */
function derrickPad(pal: Pal, rng: Rng): LitPicture {
  return paint(T, T, (p) => {
    p.rect(0, 0, T, T, pal.dirtDark, PD.derrick);
    p.speckle(rng, 0, 0, T, T, 12, pal.dirt);
    p.disc(8, 9, 4, pal.hole, PD.oil);
    p.speckle(rng, 3, 4, 10, 10, 6, pal.ash);
  });
}

/** A storage tank from above (`tank0`, `tank_damaged`): a wide drum with a rolled rim, a hazard band, and a hatch; holed, its lid is open and sooty. */
function tank(holed: boolean, rng: Rng): LitPicture {
  const c = CLUMP / 2;
  return paint(CLUMP, CLUMP, (p) => {
    p.disc(c, c, 8.5, PAL.tankShade, (x, y) => (Math.hypot(x + 0.5 - c, y + 0.5 - c) > 7.5 ? S.edge : S.rim));
    p.disc(c, c, 6, PAL.tankWhite, S.lid);
    p.rect(c - 6, c - 1, 12, 2, PAL.rust, S.lid + S.band);
    p.disc(c - 2, c - 3, 1.5, PAL.tankShade, S.hatch);
    if (holed) {
      p.disc(c + 3, c + 2, 2.5, PAL.hole, S.holed);
      p.speckle(rng, c - 5, c - 5, 10, 10, 8, PAL.ash);
      p.px(c + 4, c + 1, PAL.ember, S.holed);
    }
  });
}

/**
 * An oil derrick from above (`derrick0`, `derrick_damaged`): a lattice tower, four legs rising on
 * the diagonals from the corners of its frame to the crown block at the middle, tied round by the
 * frame, with the pumpjack's beam and head beside it. **Open:** the pixels between the legs are not
 * painted, so light passes between them, and the crown block stands on open air.
 */
function derrick(bent: boolean, rng: Rng): LitPicture {
  const c = CLUMP / 2;
  const s = 7;
  const top = bent ? D.bentTop : D.top;
  return paint(CLUMP, CLUMP, (p) => {
    // The crown block first, over open air: nothing painted after it is.
    p.rect(c - 1, c - 1, 2, 2, PAL.steelDark, bent ? D.bentCrown : D.crown);
    p.hollow(D.under);
    const leg = (x: number, y: number) => {
      if (p.opaque(x, y)) return;
      const r = Math.max(Math.abs(x + 0.5 - c), Math.abs(y + 0.5 - c));
      p.px(x, y, PAL.girder, D.foot + (top - D.foot) * (1 - clamp((r - 1) / 5.5, 0, 1)));
    };
    for (let i = -s + 1; i < s - 1; i++) {
      leg(c + i, c + i);
      leg(c + i, c - i - 1);
    }
    p.rect(c - s, c - s, 2 * s, 1, PAL.girder, D.tie);
    p.rect(c - s, c - s, 1, 2 * s, PAL.girder, D.tie);
    p.rect(c - s, c + s - 1, 2 * s, 1, PAL.girder, D.tie);
    p.rect(c + s - 1, c - s, 1, 2 * s, PAL.girder, D.tie);
    p.rect(c + s, c + 1, 3, 2, PAL.rust, D.beam);
    p.rect(c + s + 2, c, 2, 4, PAL.rustHi, D.head);
    if (bent) {
      fleck(p, rng, c - 6, c - 6, 12, 12, 10, PAL.ash, 0, 0);
      // A member gone at the left of the frame: scorched ground.
      p.rect(c - s, c - 2, 4, 1, PAL.hole, 0);
      p.px(c + 2, c + 3, PAL.ember, 0.2);
    }
  });
}

export const FAMILY: LitFamily = {
  id: 'hazards',
  title: 'The rail line and hazards',
  sheets(_biome, _look, pal) {
    // The old sheets' seeds (render/tileArt.ts `tilePieces`, `clumpPieces`, `drawTile`'s).
    const seed = (name: TileFrame) => new Rng(1000 + TILE_FRAMES.indexOf(name) * 77);
    const tiles = new Map<string, LitPicture>();
    for (const name of ['rail', 'rail_torn', 'rail_across', 'rail_across_torn'] as const) tiles.set(name, rails(name.endsWith('torn'), name.includes('across'), pal, seed(name)));
    tiles.set('track', track(pal, seed('track')));
    tiles.set('ballast', ballast(pal, seed('ballast')));
    for (const name of ['tunnel_in', 'tunnel_out', 'tunnel_cap'] as const) tiles.set(name, portal(name, pal, seed(name)));
    tiles.set('mine', sweptMine(pal));
    for (const name of ['tankTrap_intact', 'tankTrap_damaged', 'tankTrap_down'] as const) tiles.set(name, trap(name, seed(name)));
    for (const name of ['bunker_intact', 'bunker_damaged', 'bunker_destroyed', 'bunker_flattened'] as const) tiles.set(name, bunker(name, pal, seed(name)));
    for (const name of ['wreck_intact0', 'wreck_intact1', 'wreck_damaged', 'wreck_destroyed', 'wreck_flattened'] as const) tiles.set(name, wreck(name, pal, seed(name)));
    tiles.set('tank_pad', tankPad(pal, seed('tank_pad')));
    tiles.set('derrick_pad', derrickPad(pal, seed('derrick_pad')));
    for (const size of CRATER_SIZES) {
      for (let v = 0; v < CRATER_VARIANTS[size]; v++) {
        const whole = crater(size, new Rng(6600 + size * 11 + v), pal);
        for (let dc = 0; dc < size; dc++) for (let dr = 0; dr < size; dr++) tiles.set(frameName.crater(size, v, dc, dr), cut(whole, dr * T, (size - 1 - dc) * T, T));
      }
    }
    const clumps = new Map<string, LitPicture>();
    const clumpSeed = (name: ClumpFrame) => new Rng(3000 + CLUMP_FRAMES.indexOf(name) * 31);
    clumps.set('tank0', tank(false, clumpSeed('tank0')));
    clumps.set('tank_damaged', tank(true, clumpSeed('tank_damaged')));
    clumps.set('derrick0', derrick(false, clumpSeed('derrick0')));
    clumps.set('derrick_damaged', derrick(true, clumpSeed('derrick_damaged')));
    BENDS.forEach(([kind, into, out], i) => {
      if (kind !== 'road') clumps.set(frameName.bend(kind, into, out), bend(kind, into, out, pal, new Rng(4200 + i * 7)));
    });
    return { tiles, clumps };
  },
  pictures: () => [['mine_dud', deadMine()]],
  pending: [],
  exempt: {},
};
