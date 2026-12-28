import type { BiomeId } from '../../../content/biomes';
import { ROAD_STYLES, type RoadStyle } from '../../../content/structures';
import { Rng } from '../../../sim/rng';
import { lookPalette, type Look, type Pal } from '../../looks';
import { shadeOf } from '../../oldPictures/structureArt';
import { BEND_W, BENDS, CLUMP, frameName, TILE, TILE_FRAMES, WRECK_KINDS, type TileFrame, type WreckKind } from '../../views/tileFrames';
import type { LitFamily } from '../family';
import { HEIGHTS } from '../heights';
import { dome, paint, type LitPainter, type LitPicture } from '../picture';
import { scorch } from './woods';

/**
 * Roads and what stands along them, as lit pictures (SPEC §11.5), in every biome and look: every
 * road frame (seven styles, by their links, two ways each) and the plain road, a one-tile road's
 * bends, fortification walls by their links and the plain wall frames in every state, bridge decks
 * (girder and light, by span edge, whole and damaged), rail bridge decks, a bridge fallen into the
 * river, footbridges, and parked cars. Each is the old frame (render/oldPictures/structureArt.ts `drawRoad`,
 * `drawWall`, `drawFootbridge`, `drawCar`; render/oldPictures/tileArt.ts `drawBend`, `deck`, `sunkBridge`, and
 * `drawTile`'s road and wall frames) at its seed, its damage where the old one's is, with no drop
 * shadow, lit top, or shaded rim: a wall stands, a car stands, a kerb steps up.
 *
 * **Open air:** a bridge's deck, a rail bridge's, and a footbridge's stand over the water with air
 * under them (`LitPicture.under`), so a low sun throws the deck's shadow on the water beside it and
 * lights under it. A damaged deck's holes are open to the water (see-through: the painted river shows).
 * A fallen bridge lies in the water, solid; one fallen onto dry or frozen ground lies on it, the same
 * panels with no foam, on a look's sheet of its own (`wrecksFor`).
 */

const R = HEIGHTS.road;
const W = HEIGHTS.fortWall;
const D = HEIGHTS.bridgeDeck;
const FB = HEIGHTS.footbridge;
const S = HEIGHTS.sunkBridge;
const C = HEIGHTS.parkedCar;

/** Which way each `Tile.links` bit points on screen (ahead is up). */
const UP = 1;
const RIGHT = 2;
const DOWN = 4;
const LEFT = 8;
const bits = (n: number) => (n & 1) + ((n >> 1) & 1) + ((n >> 2) & 1) + ((n >> 3) & 1);

/**
 * A picture with open air under it: `draw` paints it and says each part's underside with `air`
 * (a rect of what is painted there, from its underside down open to the water). Every pixel that
 * stands must be given one.
 */
function open(w: number, h: number, draw: (p: LitPainter, air: (x: number, y: number, w: number, h: number, under: number) => void) => void): LitPicture {
  const under = new Float32Array(w * h);
  const pic = paint(w, h, (p) => draw(p, (x, y, rw, rh, u) => {
    for (let j = y; j < y + rh; j++) for (let i = x; i < x + rw; i++) if (i >= 0 && j >= 0 && i < w && j < h) under[j * w + i] = u;
  }));
  for (let i = 0; i < under.length; i++) if (pic.height[i] === 0) under[i] = 0;
  return { ...pic, under };
}

// ── Roads ────────────────────────────────────────────────────────────────────────────────────

/**
 * A road tile for one set of links (as the old `drawRoad`). Country roads (`track`, `paved`) are a
 * band down the middle that turns toward each neighbour it joins, the ground showing either side;
 * town surfaces fill the tile and put a pavement and kerb along each side that doesn't join. All
 * level at the road's surface but the pavement and kerb, which stand a kerbstone higher.
 */
function road(style: RoadStyle, links: number, v: number, pal: Pal, rng: Rng): LitPicture {
  const T = TILE;
  return paint(T, T, (p) => {
    if (style === 'track' || style === 'paved') {
      const paved = style === 'paved';
      const bw = paved ? 10 : 8;
      const a = (T - bw) / 2;
      const fill = paved ? pal.asphalt : shadeOf(pal.dirt, 14);
      const edge = paved ? pal.paintDim : pal.dirtDark;
      const parts: [number, number, number, number][] = [[a, a, bw, bw]];
      if (links & UP) parts.push([a, 0, bw, a]);
      if (links & DOWN) parts.push([a, a + bw, bw, a]);
      if (links & LEFT) parts.push([0, a, a, bw]);
      if (links & RIGHT) parts.push([a + bw, a, a, bw]);
      if (bits(links) >= 3) {
        const x0 = links & LEFT ? 0 : a;
        const y0 = links & UP ? 0 : a;
        parts.push([x0, y0, (links & RIGHT ? T : a + bw) - x0, (links & DOWN ? T : a + bw) - y0]);
      }
      for (const [x, y, w, h] of parts) p.rect(x, y, w, h, fill, R.surface);
      // Its edge (paint, or dry dirt) along the sides that face the open ground: colour, level.
      if (!(links & LEFT)) p.markRect(a, links & UP ? 0 : a, 1, (links & DOWN ? T : a + bw) - (links & UP ? 0 : a), edge);
      if (!(links & RIGHT)) p.markRect(a + bw - 1, links & UP ? 0 : a, 1, (links & DOWN ? T : a + bw) - (links & UP ? 0 : a), edge);
      if (!(links & UP)) p.markRect(links & LEFT ? 0 : a, a, (links & RIGHT ? T : a + bw) - (links & LEFT ? 0 : a), 1, edge);
      if (!(links & DOWN)) p.markRect(links & LEFT ? 0 : a, a + bw - 1, (links & RIGHT ? T : a + bw) - (links & LEFT ? 0 : a), 1, edge);
      if (paved) {
        p.speckle(rng, a, a, bw, bw, 4, pal.asphaltHi);
        if (links === (UP | DOWN)) for (let y = 1; y < T; y += 8) p.markRect(7, y, 1, 4, pal.paint);
        if (links === (LEFT | RIGHT)) for (let x = 1; x < T; x += 8) p.markRect(x, 7, 4, 1, pal.paint);
      } else {
        // Worn: two wheel lines and a grassy crown on a straight run, in the dirt's own colours.
        p.speckle(rng, a, a, bw, bw, 6, pal.dirtDark);
        if (links === (UP | DOWN)) {
          p.markRect(a + 2, 0, 1, T, pal.dirtDark);
          p.markRect(a + bw - 3, 0, 1, T, pal.dirtDark);
          p.speckle(rng, 7, 0, 2, T, 4, pal.grassDark);
        } else if (links === (LEFT | RIGHT)) {
          p.markRect(0, a + 2, T, 1, pal.dirtDark);
          p.markRect(0, a + bw - 3, T, 1, pal.dirtDark);
          p.speckle(rng, 0, 7, T, 2, 4, pal.grassDark);
        }
      }
      return;
    }

    // Town surfaces fill the tile.
    p.rect(0, 0, T, T, style === 'plaza' ? pal.rubble : pal.asphalt, R.surface);
    if (style === 'plaza') {
      // Paving: its joints, and pale flecks.
      for (let k = 0; k < T; k += 4) {
        p.markRect(k, 0, 1, T, pal.rubbleDark);
        p.markRect(0, k, T, 1, pal.rubbleDark);
      }
      p.speckle(rng, 0, 0, T, T, 6, pal.concreteHi);
      if (v === 1) {
        // A planter: a concrete rim, its soil, and a shrub's round crown standing in it.
        p.rect(5, 5, 6, 6, pal.concrete, R.planter);
        p.rect(6, 6, 4, 4, pal.dirtDark, R.soil);
        p.disc(8, 8, 2.4, pal.canopy, (x, y) => R.soil + (R.shrub - R.soil) * dome(1 - Math.hypot(x + 0.5 - 8, y + 0.5 - 8) / 2.4));
      }
      return;
    }
    p.speckle(rng, 0, 0, T, T, 10, pal.asphaltHi);
    p.speckle(rng, 0, 0, T, T, 4, pal.hole);
    if (style === 'lot') {
      for (let x = 1; x < T; x += 5) {
        p.markRect(x, 0, 1, 5, pal.paintDim);
        p.markRect(x, T - 5, 1, 5, pal.paintDim);
      }
    } else if (style === 'avenue') {
      p.markRect(0, 0, 1, T, pal.asphaltHi);
      for (let y = 2; y < T; y += 8) p.markRect(8, y, 1, 4, pal.paint);
    } else if (style === 'cross') {
      p.markRect(0, 0, T, 1, pal.asphaltHi);
      for (let x = 2; x < T; x += 8) p.markRect(x, 8, 4, 1, pal.paint);
    } else {
      if (links === (UP | DOWN)) for (let y = 2; y < T; y += 8) p.markRect(7, y, 1, 3, pal.paintDim);
      if (links === (LEFT | RIGHT)) for (let x = 2; x < T; x += 8) p.markRect(x, 7, 3, 1, pal.paintDim);
      if (v === 1) {
        // A manhole's iron lid, level with the road, and a crack.
        p.disc(rng.int(5, 10) + 0.5, rng.int(5, 10) + 0.5, 1.6, pal.steelDark, R.surface);
        p.markRect(rng.int(1, 8), rng.int(1, 4), 5, 1, pal.hole);
      }
    }
    // Pavements and kerbs along the sides that don't join another road.
    const side = (x: number, y: number, w: number, h: number) => p.rect(x, y, w, h, pal.rubble, R.pavement);
    const kerb = (x: number, y: number, w: number, h: number) => p.rect(x, y, w, h, pal.concreteHi, R.pavement);
    if (!(links & UP)) {
      side(0, 0, T, 3);
      kerb(0, 3, T, 1);
    }
    if (!(links & DOWN)) {
      side(0, T - 3, T, 3);
      kerb(0, T - 4, T, 1);
    }
    if (!(links & LEFT)) {
      side(0, 0, 3, T);
      kerb(3, 0, 1, T);
    }
    if (!(links & RIGHT)) {
      side(T - 3, 0, 3, T);
      kerb(T - 4, 0, 1, T);
    }
  });
}

/** A road tile for one set of links as the roads' own sheet has it (`frameName.road`), from the same seed: what an overpass carries is this road (render/lit/terrain/overpass.ts). */
export function roadTile(style: RoadStyle, links: number, v: number, pal: Pal): LitPicture {
  return road(style, links, v, pal, new Rng(5000 + ROAD_STYLES.indexOf(style) * 101 + links * 7 + v));
}

/** The plain road (`road0`/`road1`): worn paving, level; `road1` with a patch and a crack. */
function plainRoad(name: 'road0' | 'road1', pal: Pal, rng: Rng): LitPicture {
  return paint(TILE, TILE, (p) => {
    p.rect(0, 0, TILE, TILE, pal.pavement, R.surface);
    p.speckle(rng, 0, 0, TILE, TILE, 10, pal.rubbleDark);
    p.speckle(rng, 0, 0, TILE, TILE, 4, pal.rubble);
    if (name === 'road1') {
      p.markRect(rng.int(3, 9), rng.int(3, 9), 3, 3, pal.rubbleDark);
      p.markRect(rng.int(1, 8), rng.int(10, 13), 5, 1, pal.hole);
    }
  });
}

/** A one-tile street where it steps sideways (`bend.road.*`, as the old `drawBend`): carriageway, pavement and kerb down each side, a dashed line. */
function bend(into: number, out: number, pal: Pal, rng: Rng): LitPicture {
  return paint(BEND_W, TILE, (p) => {
    for (let y = 0; y < TILE; y++) {
      const t = (TILE - 0.5 - y) / TILE;
      const x0 = Math.round(BEND_W / 2 + (TILE / 2) * (into * (1 - t) ** 2 + out * t * t)) - TILE / 2;
      p.rect(x0, y, TILE, 1, pal.asphalt, R.surface);
      if (rng.chance(0.5)) p.mark(x0 + rng.int(4, 11), y, rng.chance(0.7) ? pal.asphaltHi : pal.hole);
      p.rect(x0, y, 3, 1, pal.rubble, R.pavement);
      p.px(x0 + 3, y, pal.concreteHi, R.pavement);
      p.rect(x0 + TILE - 3, y, 3, 1, pal.rubble, R.pavement);
      p.px(x0 + TILE - 4, y, pal.concreteHi, R.pavement);
      if (y % 8 >= 2 && y % 8 < 5) p.mark(x0 + 7, y, pal.paintDim);
    }
  });
}

// ── Walls ────────────────────────────────────────────────────────────────────────────────────

/** Damage on a wall: a pixel on the wall takes `color` at `z` (lower than the top), one beside it is lying on the ground at `off`. */
function hurt(p: LitPainter, x: number, y: number, w: number, h: number, color: string, z: number | null, off: number): void {
  for (let j = y; j < y + h; j++) {
    for (let i = x; i < x + w; i++) {
      if (p.z(i, j) >= W.hole) p.px(i, j, color, z ?? p.z(i, j));
      else p.px(i, j, color, off);
    }
  }
}

/** A fortification wall for one set of links (as the old `drawWall`): a thick concrete run toward each wall it joins, flat-topped, its joints cut in. */
function wall(links: number, damaged: boolean, pal: Pal, rng: Rng): LitPicture {
  const a = 4;
  const bw = 8;
  return paint(TILE, TILE, (p) => {
    const parts: [number, number, number, number][] = [[a, a, bw, bw]];
    if (links & UP) parts.push([a, 0, bw, a]);
    if (links & DOWN) parts.push([a, a + bw, bw, a]);
    if (links & LEFT) parts.push([0, a, a, bw]);
    if (links & RIGHT) parts.push([a + bw, a, a, bw]);
    for (const [x, y, w, h] of parts) p.rect(x, y, w, h, pal.concrete, W.top);
    const joint = (x: number, y: number, w: number, h: number) => {
      for (let j = y; j < y + h; j++) for (let i = x; i < x + w; i++) if (p.opaque(i, j)) p.px(i, j, pal.concreteDark, W.top - W.joint);
    };
    if (links & (LEFT | RIGHT)) for (let x = 3; x < 16; x += 5) joint(x, a + 2, 1, bw - 3);
    if (links & (UP | DOWN)) for (let y = 3; y < 16; y += 5) joint(a + 2, y, bw - 3, 1);
    if (damaged) {
      hurt(p, rng.int(3, 8), rng.int(3, 8), 4, 4, pal.rubbleDark, W.broken, W.chip);
      for (let i = 0; i < 12; i++) hurt(p, 2 + rng.int(0, 11), 2 + rng.int(0, 11), 1, 1, pal.concreteDark, null, W.chip);
      hurt(p, rng.int(4, 10), rng.int(4, 10), 2, 2, pal.hole, W.hole, 0);
    }
  });
}

/** The plain wall (`wall_intact`, `wall_damaged`): a thick concrete wall along the tile, its joints cut in; damaged, a chunk broken off its top and a hole through it. */
function plainWall(damaged: boolean, pal: Pal, rng: Rng): LitPicture {
  return paint(TILE, TILE, (p) => {
    p.rect(0, 3, TILE, 10, pal.concrete, W.top);
    for (let x = 3; x < TILE; x += 5) p.rect(x, 5, 1, 8, pal.concreteDark, W.top - W.joint);
    if (damaged) {
      p.rect(rng.int(2, 9), 3, 5, 4, pal.rubbleDark, W.broken);
      p.speckle(rng, 0, 3, TILE, 10, 10, pal.concreteDark);
      p.rect(rng.int(1, 12), rng.int(7, 10), 2, 2, pal.hole, W.hole);
    }
  });
}

/** A wall blown open (`wall_destroyed`): churned earth with five slabs of concrete lying tipped in it, each rising outward from the blast. */
function breached(pal: Pal, rng: Rng): LitPicture {
  return paint(TILE, TILE, (p) => {
    scorch(p, rng, 6, [pal.dirtDark, pal.rubbleDark, pal.dirt], [pal.dirt, pal.rubbleDark]);
    for (let i = 0; i < 5; i++) {
      const a = rng.range(0, Math.PI * 2);
      const d = rng.range(3, 5.5);
      const [x, y] = [Math.round(8 + Math.cos(a) * d) - 1, Math.round(8 + Math.sin(a) * d) - 1];
      const w = rng.int(2, 3);
      rng.pick([0, 1, 2]); // the old slab's tone: one concrete now
      // Tipped: low on the side toward the blast, high on the side away from it.
      const [ux, uy] = [Math.cos(a), Math.sin(a)];
      const tilt = (i: number, j: number) => (W.slab + W.slabTip) / 2 + ((W.slabTip - W.slab) / 2) * ((i + 0.5 - x - w / 2) * ux + (j - y - 0.5) * uy);
      p.rect(x, y, w, 2, pal.concrete, (i, j) => Math.max(W.slab, Math.min(W.slabTip, tilt(i, j))));
    }
  });
}

/** A wall crushed into the ground (`wall_flattened`): a low blot of earth with concrete chips lying in it. */
function crushedWall(pal: Pal, rng: Rng): LitPicture {
  return paint(TILE, TILE, (p) => {
    scorch(p, rng, 5, [pal.dirt, pal.dirtDark], [pal.dirt, pal.rubbleDark]);
    for (let i = 0; i < 8; i++) p.px(4 + rng.int(0, 7), 4 + rng.int(0, 7), pal.concreteDark, W.crushed);
    for (let i = 0; i < 4; i++) p.px(4 + rng.int(0, 7), 4 + rng.int(0, 7), pal.concrete, W.crushed);
  });
}

// ── Bridges ──────────────────────────────────────────────────────────────────────────────────

/**
 * A bridge's deck (as the old `deck`): plates or planks across the span, over the water with air
 * under them. `edges` (1 left, 2 right) are the sides where the span ends over the water: a girder
 * standing over the deck and hanging under it on a road bridge, a kerb and a handrail on its posts
 * on a light one. A damaged deck is open to the water where the old one showed it. A rail bridge
 * (`rails`, on the tiles that carry them) has the line's sleepers and rails over its deck.
 */
export function deck(light: boolean, damaged: boolean, edges: number, rails: boolean, pal: Pal, rng: Rng): LitPicture {
  const K = light ? D.light : D.girder;
  return open(TILE, TILE, (p, air) => {
    p.rect(0, 0, TILE, TILE, light ? pal.plank : pal.deck, K.top);
    air(0, 0, TILE, TILE, K.under);
    for (let y = 1; y < TILE; y += light ? 3 : 4) p.markRect(0, y, TILE, 1, light ? pal.plankDark : pal.girder);
    if (!light) p.speckle(rng, 0, 0, TILE, TILE, 10, pal.girderHi);
    if (damaged) {
      // Holed through to the water, and scorched.
      const hole = (x: number, y: number, w: number, h: number) => {
        for (let j = y; j < y + h; j++) for (let i = x; i < x + w; i++) p.clear(i, j);
      };
      hole(rng.int(2, 7), rng.int(2, 7), 5, 4);
      p.speckle(rng, 0, 0, TILE, TILE, 10, pal.hole);
      hole(rng.int(8, 12), rng.int(9, 12), 3, 2);
    }
    if (rails) {
      // Concrete sleepers close together on the deck (not over its holes), and two heavy rails over them, as the armored train's line.
      for (let y = 0; y < TILE; y += 3) for (let j = y; j < y + 2; j++) for (let x = 3; x < 13; x++) if (p.opaque(x, j)) p.px(x, j, pal.stone, K.top + D.sleeper);
      for (const x of [3, 11]) {
        p.rect(x, 0, 2, TILE, pal.railSteel, K.top + D.rail);
        air(x, 0, 2, TILE, K.under);
      }
    }
    for (const bit of [1, 2] as const) {
      if (!(edges & bit)) continue;
      // Columns counted in from the edge: `at(0)` is the outermost.
      const at = (i: number) => (bit === 1 ? i : TILE - 1 - i);
      if (light) {
        // The handrail, outermost, on posts every four rows: open air under the rail between them.
        for (let y = 0; y < TILE; y++) {
          const post = y % 4 >= 2;
          p.px(at(0), y, pal.plankDark, D.light.rail);
          air(at(0), y, 1, 1, post ? K.under : D.light.railUnder);
        }
        p.rect(at(1), 0, 1, TILE, pal.trunk, D.light.kerb);
        air(at(1), 0, 1, TILE, K.under);
      } else {
        // The girder: its top flange, three wide, with stiffeners across it and a rivet between each pair.
        for (let i = 0; i < 3; i++) {
          p.rect(at(i), 0, 1, TILE, pal.girder, D.girder.beam);
          air(at(i), 0, 1, TILE, D.girder.beamUnder);
        }
        for (let y = 1; y < TILE; y += 4) {
          for (let i = 0; i < 3; i++) p.px(at(i), y, pal.steelDark, D.girder.beam + D.girder.stiffener);
          p.mark(at(1), y + 2, pal.girderHi);
        }
      }
    }
  });
}

/** A footbridge over water or shallows (as the old `drawFootbridge`): planks across the river on their own air, a handrail on posts either side. The water round it is the painted river's. */
function foot(overShallows: boolean, damaged: boolean, pal: Pal, rng: Rng): LitPicture {
  const T = TILE;
  // The old tile's water under it: its rolls taken, so the damage falls where the old one's does.
  for (let i = 0; i < (overShallows ? 12 : 14); i++) void [rng.int(0, T - 1), rng.int(0, T - 1)];
  if (!overShallows) void [rng.int(0, 3), rng.int(2, 6)];
  return open(T, T, (p, air) => {
    p.rect(5, 0, 6, T, pal.plank, FB.top);
    air(5, 0, 6, T, FB.under);
    for (let y = 1; y < T; y += 2) p.markRect(5, y, 6, 1, pal.plankDark);
    for (const x of [4, 11]) {
      for (let y = 0; y < T; y++) {
        p.px(x, y, pal.trunk, FB.rail);
        air(x, y, 1, 1, y % 4 === 0 ? FB.under : FB.railUnder);
      }
    }
    if (damaged) {
      const y0 = rng.int(3, 9);
      for (let j = y0; j < y0 + 3; j++) for (let i = 6; i < 10; i++) p.clear(i, j);
      p.speckle(rng, 4, 0, 8, T, 6, pal.hole);
    }
  });
}

/**
 * A bridge's wreckage in the river it fell into (as the old `sunkBridge`), lying in the water with
 * no air under it: a rail bridge leaves a slab of its deck tipped into the water and a bent girder
 * half under (`girder`); a footbridge, planks adrift and perhaps a post stub (`plank`); a girder
 * road bridge, great slabs of its deck tipped and jammed across the tile, girders bent over them
 * (`slab`); a light road bridge, lengths of its deck tipped and jammed, and its posts (`deck`).
 * Foam where each breaks the surface. `dry`: the same wreck lying on dry or frozen ground, from the
 * same rolls: where foam would be on the water, a chip of it (rubble, or a splinter of a wooden deck)
 * lies on the ground; where it would be on the wreck, nothing. The ground's own picture shows between.
 */
function sunk(kind: WreckKind, v: number, pal: Pal, rng: Rng, dry = false): LitPicture {
  const chip = kind === 'slab' || kind === 'girder' ? [pal.rubble, pal.rubbleDark] : [pal.plank, pal.plankDark];
  return paint(TILE, TILE, (p) => {
    const slab = (x0: number, y0: number, w: number, h: number, skew: number) => {
      for (let y = 0; y < h; y++) {
        const x = x0 + Math.round(skew * y);
        p.rect(x, y0 + y, w, 1, y % 4 === 3 ? pal.girder : pal.deck, S.slabHigh - ((S.slabHigh - S.slabLow) * y) / Math.max(1, h - 1));
      }
      p.speckle(rng, x0, y0, w, h, 4, pal.girderHi);
    };
    // Foam on the water at its foot, or splashed on what stands there; on dry ground, chips at its foot.
    const foam = (x: number, y: number, n: number) => {
      for (let i = 0; i < n; i++) {
        const [fx, fy, light] = [x + rng.int(-2, 2), y + rng.int(-1, 1), rng.chance(0.6)];
        if (dry) {
          if (!p.opaque(fx, fy)) p.px(fx, fy, light ? chip[0]! : chip[1]!, S.chip);
          continue;
        }
        const color = light ? pal.foam : '#ffffff';
        if (p.opaque(fx, fy)) p.mark(fx, fy, color);
        else p.px(fx, fy, color, 0);
      }
    };
    const beam = (x0: number, y0: number, len: number, bend: number) => {
      for (let y = 0; y < len; y++) p.rect(x0 + Math.round(Math.sin(y * 0.35) * bend), y0 + y, 2, 1, pal.girder, S.beam - ((S.beam - S.beamLow) * y) / Math.max(1, len - 1));
      foam(x0 + 1, y0 + len, 3);
    };
    const plank = (x: number, y: number, len: number, along: boolean) => {
      const [w, h] = along ? [2, len] : [len, 2];
      p.rect(x, y, w, h, pal.plank, S.plank);
      p.mark(along ? x : x + w - 1, along ? y + h - 1 : y, pal.trunk);
      foam(along ? x + 1 : x + (rng.chance(0.5) ? 0 : w - 1), along ? y + h : y + 2, 2);
    };
    const raft = (x0: number, y0: number, w: number, h: number, skew: number) => {
      for (let y = 0; y < h; y++) {
        const x = x0 + Math.round(skew * y) + rng.int(0, 1);
        const len = w - rng.int(0, 2);
        p.rect(x, y0 + y, len, 1, y % 3 === 2 ? pal.plankDark : pal.plank, S.raftHigh - ((S.raftHigh - S.raftLow) * y) / Math.max(1, h - 1));
      }
      foam(x0 + rng.int(0, w - 1), y0 + h, 3);
      foam(x0 + Math.round(skew * h) + w, y0 + rng.int(1, h - 1), 2);
    };
    const post = (x: number, y: number) => {
      p.rect(x, y, 2, 2, pal.trunk, S.post);
      foam(x + 1, y + 2, 2);
    };
    if (kind === 'slab') {
      if (v === 0) {
        slab(0, 1, 15, 8, 0.15);
        slab(1, 9, 14, 7, -0.2);
        beam(12, 0, 15, 1.2);
      } else if (v === 1) {
        slab(0, 0, 9, 15, 0.1);
        slab(8, 2, 8, 13, -0.1);
        beam(6, 1, 14, 1);
      } else if (v === 2) {
        slab(1, 0, 14, 7, -0.15);
        slab(0, 7, 15, 9, 0.12);
        beam(2, 1, 13, 1.4);
      } else {
        slab(0, 1, 16, 12, 0.08);
        beam(3, 0, 15, -1);
        beam(11, 2, 13, 1);
      }
      foam(rng.int(2, 13), rng.int(6, 10), 5);
    } else if (kind === 'deck') {
      if (v === 0) {
        raft(0, 1, 14, 10, 0.2);
        plank(2, 12, 6, false);
        post(11, 12);
      } else if (v === 1) {
        raft(0, 1, 9, 9, -0.2);
        raft(7, 5, 9, 10, 0.25);
      } else if (v === 2) {
        raft(1, 0, 13, 7, 0.15);
        raft(2, 8, 12, 7, -0.15);
        post(13, 9);
      } else {
        raft(0, 1, 15, 8, 0.12);
        raft(4, 10, 11, 5, -0.3);
        post(1, 11);
      }
    } else if (kind === 'girder') {
      if (v === 0) {
        slab(3, 3, 7, 9, 0.35);
        beam(12, 1, 12, 1.2);
      } else if (v === 1) {
        slab(6, 2, 6, 8, -0.4);
        beam(1, 4, 10, 1);
      } else if (v === 2) {
        beam(3, 0, 14, 1.4);
        beam(10, 3, 9, -1);
      } else {
        slab(2, 7, 9, 6, 0.25);
        foam(9, 3, 4);
      }
      foam(rng.int(4, 10), rng.int(11, 14), 5);
    } else {
      const n = [3, 2, 2, 4][v]!;
      for (let i = 0; i < n; i++) {
        const along = rng.chance(0.3);
        const len = rng.int(4, 7);
        const x = along ? rng.int(1, TILE - 3) : rng.int(1, TILE - len - 1);
        const y = along ? rng.int(1, TILE - len - 2) : 1 + Math.round((i + rng.range(0, 0.7)) * ((TILE - 4) / n));
        plank(x, y, len, along);
      }
      if (v === 2) {
        p.rect(rng.int(3, 11), rng.int(3, 11), 2, 2, pal.trunk, S.post);
        foam(7, 9, 3);
      }
    }
  });
}

// ── Cars ─────────────────────────────────────────────────────────────────────────────────────

/**
 * Parked cars on a tile (as the old `drawCar`, 22 px): one or two, nose up (`vertical`) or across.
 * `state` 0 whole, 1 dented and smoking, 2 burnt out (lower, sagged, dark), 3 crushed flat. A car
 * stands its bonnet and boot, rounded at its edge, with its windows sloping up to the roof; its
 * paint is one colour (the old lit roof and lit front edge are its heights now).
 */
function car(vertical: boolean, v: number, state: number, pal: Pal, rng: Rng): LitPicture {
  const colors = [pal.carA, pal.carB, pal.carC, pal.carD];
  return paint(CLUMP, CLUMP, (p) => {
    const cars = v === 3 && state === 0 ? 2 : 1;
    for (let k = 0; k < cars; k++) {
      const off = cars === 2 ? (k === 0 ? -3.5 : 3.5) : 0;
      const L = state === 3 ? 10 : 9;
      const Wd = state === 3 ? 6 : 5;
      const cx = 11 + (vertical ? off : 0);
      const cy = 11 + (vertical ? 0 : off);
      const x = Math.round(cx - (vertical ? Wd : L) / 2);
      const y = Math.round(cy - (vertical ? L : Wd) / 2);
      const w = vertical ? Wd : L;
      const h = vertical ? L : Wd;
      const burnt = state === 2;
      const body = burnt ? pal.wreck : state === 3 ? pal.wreckDark : colors[(v + k) % colors.length]!;
      if (state === 3) {
        p.rect(x, y, w, h, body, C.crushed);
        p.speckle(rng, x, y, w, h, 10, pal.wreck);
        p.speckle(rng, x, y, w, h, 4, pal.steel);
        continue;
      }
      const [top, shoulder, roof] = burnt ? [C.burntBody, C.burntBody - (C.body - C.shoulder), C.burntRoof] : [C.body, C.shoulder, C.roof];
      const glassZ = burnt ? (top + roof) / 2 : C.glass;
      p.rect(x, y, w, h, body, (i, j) => (i === x || j === y || i === x + w - 1 || j === y + h - 1 ? shoulder : top));
      // The cabin: windscreen toward the front (up or right), the roof, the rear window.
      const glass = burnt ? pal.hole : pal.carGlass;
      const cabin = burnt ? pal.ash : body;
      if (vertical) {
        p.rect(x + 1, y + 2, w - 2, 1, glass, glassZ);
        p.rect(x + 1, y + 3, w - 2, 3, cabin, roof);
        p.rect(x + 1, y + 6, w - 2, 1, glass, glassZ);
      } else {
        p.rect(x + w - 3, y + 1, 1, h - 2, glass, glassZ);
        p.rect(x + 3, y + 1, w - 6, h - 2, cabin, roof);
        p.rect(x + 2, y + 1, 1, h - 2, glass, glassZ);
      }
      if (state === 1) {
        // Dents, and an ember.
        for (let i = 0; i < 4; i++) {
          const [dx, dy] = [x + rng.int(0, w - 1), y + rng.int(0, h - 1)];
          p.px(dx, dy, pal.hole, p.z(dx, dy) - C.dent);
        }
        p.mark(x + 1, y + 1, pal.ember);
      }
      if (burnt) {
        // Ash on it and on the ground round it.
        for (let i = 0; i < 8; i++) {
          const [ax, ay] = [x - 1 + rng.int(0, w + 1), y - 1 + rng.int(0, h + 1)];
          if (p.opaque(ax, ay)) p.mark(ax, ay, pal.ash);
          else p.px(ax, ay, pal.ash, 0);
        }
      }
    }
  });
}

/** A biome and look's sheet of the wrecks of bridges fallen onto dry or frozen ground (`wrecksFor`; the light pilot puts them on a texture of this key). */
export const wreckSheet = (sheet: string): string => `lit_wrecks_${sheet}`;

const wreckLooks = new Map<string, ReadonlyMap<string, LitPicture>>();

/**
 * A biome and look's wrecks of bridges fallen onto ground that is not wet (`wreckSheet`), framed
 * `frameName.dryWreck(kind, v)`: each the wreck in the water from the same seed (`sunk`), dry. The
 * terrain view lays one over the tile's own frame (render/views/tileFrames.ts `dryWreck`). Made the
 * first time a battle in that look needs them, and kept.
 */
export function wrecksFor(biome: BiomeId, look: Look): ReadonlyMap<string, LitPicture> {
  const id = `${biome}_${look.id}`;
  let frames = wreckLooks.get(id);
  if (frames) return frames;
  const pal = lookPalette(biome, look);
  frames = new Map(WRECK_KINDS.flatMap((kind) => [0, 1, 2, 3].map((v) => [frameName.dryWreck(kind, v), sunk(kind, v, pal, wreckSeed(kind, v), true)] as const)));
  wreckLooks.set(id, frames);
  return frames;
}

/** The seed a wreck's picture is drawn from, in the water and dry alike: a rail bridge's and a footbridge's the old sheet's (`tilePieces`), a road bridge's their own. */
function wreckSeed(kind: WreckKind, v: number): Rng {
  if (kind === 'deck') return new Rng(6980 + v);
  if (kind === 'slab') return new Rng(6990 + v);
  return new Rng(1000 + TILE_FRAMES.indexOf(`sunk_${kind}${v}` as TileFrame) * 77);
}

export const FAMILY: LitFamily = {
  id: 'roads',
  title: 'Roads, walls, bridges, and cars',
  sheets(_biome, _look, pal) {
    // The old sheets' seeds (render/oldPictures/tileArt.ts `tilePieces`, `clumpPieces`, `drawTile`'s).
    const seed = (name: TileFrame) => new Rng(1000 + TILE_FRAMES.indexOf(name) * 77);
    const tiles = new Map<string, LitPicture>();
    for (const style of ROAD_STYLES) for (let links = 0; links < 16; links++) for (let v = 0; v < 2; v++) tiles.set(frameName.road(style, links, v), roadTile(style, links, v, pal));
    for (const name of ['road0', 'road1'] as const) tiles.set(name, plainRoad(name, pal, seed(name)));
    for (let links = 0; links < 16; links++) for (const d of [false, true]) tiles.set(frameName.wall(links, d), wall(links, d, pal, new Rng(6000 + links)));
    tiles.set('wall_intact', plainWall(false, pal, seed('wall_intact')));
    tiles.set('wall_damaged', plainWall(true, pal, seed('wall_damaged')));
    tiles.set('wall_destroyed', breached(pal, seed('wall_destroyed')));
    tiles.set('wall_flattened', crushedWall(pal, seed('wall_flattened')));
    for (const light of [false, true]) {
      for (let edges = 0; edges < 4; edges++) for (const d of [false, true]) tiles.set(frameName.bridge(light, edges, d), deck(light, d, edges, false, pal, new Rng(6900 + (light ? 1 : 0))));
    }
    for (let edges = 0; edges < 4; edges++) {
      for (const rails of [false, true]) for (const d of [false, true]) tiles.set(frameName.railBridge(edges, rails, d), deck(false, d, edges, rails, pal, new Rng(6950)));
    }
    for (const kind of ['girder', 'plank'] as const) for (let v = 0; v < 4; v++) tiles.set(`sunk_${kind}${v}`, sunk(kind, v, pal, wreckSeed(kind, v)));
    for (let v = 0; v < 4; v++) {
      tiles.set(frameName.sunkDeck(v), sunk('deck', v, pal, wreckSeed('deck', v)));
      tiles.set(frameName.sunkSlab(v), sunk('slab', v, pal, wreckSeed('slab', v)));
    }
    for (const s of [false, true]) for (const d of [false, true]) tiles.set(frameName.footbridge(s, d), foot(s, d, pal, new Rng(6500 + (s ? 1 : 0))));
    const clumps = new Map<string, LitPicture>();
    for (const vertical of [true, false]) {
      for (let v = 0; v < 4; v++) for (let state = 0; state < 4; state++) clumps.set(frameName.car(vertical, v, state), car(vertical, v, state, pal, new Rng(3900 + v * 5 + state)));
    }
    BENDS.forEach(([kind, into, out], i) => {
      if (kind === 'road') clumps.set(frameName.bend(kind, into, out), bend(into, out, pal, new Rng(4200 + i * 7)));
    });
    return { tiles, clumps };
  },
  // The wrecks of bridges fallen onto dry or frozen ground, each a tile that joins its neighbours.
  own: (biome, look) => [{ key: wreckSheet(`${biome}_${look.id}`), frames: wrecksFor(biome, look), edges: 'repeat' }],
  pending: [],
  exempt: {},
};
