import type { BiomeId } from '../../../content/biomes';
import { Rng } from '../../../sim/rng';
import { lookPalette, type Look, type Pal } from '../../looks';
import { offsetsOf, OV_WRECK, ovFrame, RAMP_ROWS, type OvOffsets, type OvRole, type OvSide } from '../../views/overpassPieces';
import { frameName, TILE } from '../../views/tileFrames';
import type { LitFamily } from '../family';
import { HEIGHTS } from '../heights';
import { rgbaOf, type LitPicture, type Rgba } from '../picture';
import { faceAt } from './cutting';
import { roadTile, wrecksFor } from './roads';

/**
 * A city's overpass across the boulevard as lit pictures (SPEC §4.6 "Bridges that fall in a city",
 * part 3, §11.5), in every biome and look, on a look's sheet of its own (`overpassSheet`; no old
 * picture stands behind any of them, and render/oldPictures/ takes nothing new): the deck by its
 * column, its ends over the abutments, the ramps row by row, a ramp knocked down, and a fallen span's
 * end. Which tile lays which is render/views/overpassPieces.ts `ovLay`.
 *
 * **One city, one stone.** The deck's road and the ramps' are the city's own crossing road, the roads'
 * own picture (`roadTile`, `cross` with every link, its markings across the field), at the deck's
 * height or the ramp's; the walls, the parapet's coping, and the abutments' piers are the cutting's
 * (render/lit/terrain/cutting.ts): pale concrete cap stones, a face of dressed stone in courses
 * (`faceAt`). Colour and height only: no lit edge, dark rim, or shade is painted.
 *
 * **The deck** stands `HEIGHTS.overpass.top` over the street with open air under it to `under`, a
 * parapet along both outer sides, the median a kerbed strip; at its end tile (its row at the curb) the
 * abutment under its pavement strip is solid to the ground, a pier cap at each corner where the ramp's
 * wall meets it. **A ramp** rises with no step from the street's road at its foot to the deck at its
 * top, smooth to the pixel, over its three rows; its wall along the overpass's outer side is seen from
 * above as the cutting's is, the coping then a battered face of stone down to the street, the face
 * wider as the ramp is higher, the coping a parapet that dies into the street at the foot. Where a
 * column's road stands over its neighbour's (their decks a row apart), a low wall along that edge.
 * **Damaged**, the deck is holed through (see-through: the boulevard's road under it shows, and the
 * light falls through), a ramp cracked and chipped; **knocked down**, a ramp is a heap of its
 * embankment, banked up against what stands beside it; **a fallen span** is section 1's dry panels
 * (render/lit/terrain/roads.ts `wrecksFor`) lying between the curbs, the abutment standing at the
 * deck's end with its broken edge.
 */

const O = HEIGHTS.overpass;
const T = TILE;
/** How far a ramp rises over, in pixels: its three rows. */
const RUN = RAMP_ROWS * T;
/** The abutment's width at the deck's end, in pixels in from the curb's side: the boulevard road's pavement and its kerb. */
export const ABUTMENT = 4;
/** How far in from the foot a ramp's wall's coping comes up to a full parapet, in pixels. */
const TAPER = 12;
/** A wall's battered face, across, in pixels a pixel of height: at the deck, four wide. */
const BATTER = 0.4;
/** Where a pier cap stands along the overpass's outer side, in pixels in from the edge: over the ramp's coping and face and the deck's parapet. */
const PIER = 6;

const smooth = (t: number) => (t <= 0 ? 0 : t >= 1 ? 1 : t * t * (3 - 2 * t));
/** A ramp's road surface `d` pixels in from its foot's outer edge: the street's at the foot, the deck's at its top. */
export const rise = (d: number) => Math.max(O.foot, O.top * smooth(d / RUN));

/** A biome and look's sheet of an overpass's pictures (`ovPieces`; the light pilot puts them on a texture of this key). */
export const overpassSheet = (sheet: string): string => `lit_overpass_${sheet}`;

const ROLES: readonly OvRole[] = ['lo', 'mid', 'hi'];
const SIDES: readonly OvSide[] = ['w', 'e'];

/** A seed from a frame's name, so each picture's rolls are its own and the same every time. */
function seedOf(name: string): Rng {
  let h = 0x811c9dc5;
  for (let i = 0; i < name.length; i++) h = Math.imul(h ^ name.charCodeAt(i), 0x01000193);
  return new Rng(h >>> 0);
}

/** A tile picture being made: colour, height, and open air under it. */
class Pic {
  readonly rgba = new Uint8ClampedArray(T * T * 4);
  readonly height = new Float32Array(T * T);
  readonly under = new Float32Array(T * T);
  set(x: number, y: number, c: Rgba | string, z: number, under = 0): void {
    if (x < 0 || y < 0 || x >= T || y >= T) return;
    const i = y * T + x;
    this.rgba.set(typeof c === 'string' ? rgbaOf(c) : c, i * 4);
    this.height[i] = Math.max(0.01, z);
    this.under[i] = under;
  }
  colour(x: number, y: number, c: string): void {
    if (x >= 0 && y >= 0 && x < T && y < T) this.rgba.set(rgbaOf(c), (y * T + x) * 4);
  }
  z(x: number, y: number): number {
    return this.height[y * T + x]!;
  }
  clear(x: number, y: number): void {
    const i = y * T + x;
    this.rgba.fill(0, i * 4, i * 4 + 4);
    this.height[i] = 0;
    this.under[i] = 0;
  }
  done(open: boolean): LitPicture {
    return { w: T, h: T, rgba: this.rgba, height: this.height, ...(open ? { under: this.under } : {}) };
  }
}

/** How far pixel (x, y) is in from the overpass's outer side (0 at the edge pixel), for a column that has one; `lo`'s is the tile's bottom, `hi`'s its top. */
const fromOuter = (role: OvRole, y: number) => (role === 'lo' ? T - 1 - y : y);
/** How far pixel x is along the rise from the tile's side toward the street: `w` rises toward higher x. */
const along = (side: OvSide, x: number) => (side === 'w' ? x : T - 1 - x) + 0.5;

/**
 * The road the overpass carries over the tile, every pixel at `z(x)`: a carriageway the city's own
 * crossing road; the median the same road with a kerbed strip down its middle, `O.median` over it.
 */
function road(p: Pic, role: OvRole, v: number, pal: Pal, z: (x: number) => number, under: number): void {
  const src = roadTile('cross', 15, v, pal);
  for (let y = 0; y < T; y++) {
    for (let x = 0; x < T; x++) {
      const i = y * T + x;
      p.set(x, y, [src.rgba[i * 4]!, src.rgba[i * 4 + 1]!, src.rgba[i * 4 + 2]!, 255], z(x), under);
    }
  }
  if (role !== 'mid') return;
  const rng = new Rng(9400 + v);
  for (let y = 5; y <= 10; y++) {
    for (let x = 0; x < T; x++) p.set(x, y, y === 5 || y === 10 ? pal.concreteHi : rng.chance(0.2) ? pal.rubble : pal.concrete, z(x) + O.median, under);
  }
}

/** A coping's pixel: a row of pale cap stones along the wall, a joint between two (as the cutting's). */
const coping = (run: number, pal: Pal) => (run % 4 === 3 ? pal.concrete : pal.concreteHi);

/**
 * A low wall along an inner edge where this column's road (`mine`) stands over its neighbour's
 * (`theirs`), both by `x`: a face of stone a pixel or two wide down to the neighbour's road, its
 * coping `O.step` over this road. `edge` the tile's row the edge is on (0 or 15).
 */
function step(p: Pic, edge: number, mine: (x: number) => number, theirs: (x: number) => number, pal: Pal, under: number, keep: (x: number) => boolean = () => true): void {
  const inward = edge === 0 ? 1 : -1;
  for (let x = 0; x < T; x++) {
    if (!keep(x)) continue;
    const [m, n] = [mine(x), theirs(x)];
    const diff = m - n;
    if (diff < 0.6) continue;
    const w = Math.max(1, Math.min(2, Math.round(diff * 0.35)));
    for (let j = 0; j < w; j++) p.set(x, edge + inward * j, faceAt(w - 1 - j, x, w, false, pal), n + (diff * (j + 1)) / (w + 1), under);
    p.set(x, edge + inward * w, coping(x, pal), m + O.step * smooth((diff - 0.6) / 1.5), under);
  }
}

/** A neighbour's road beside a tile `place` rows up its own rise (`k` rows ahead of it: '-', '0', '+'), at `x`. */
const theirs = (side: OvSide, place: number, k: string) => (x: number) => rise(place * T + along(side, x) + (k === '+' ? T : k === '-' ? -T : 0));

/** The inner edges a column has, as [the tile's row the edge is on, its offset]: the low edge (toward the column below) is the bottom row. */
function inner(k: OvOffsets): [number, string][] {
  return [[T - 1, k[0]!], [0, k[1]!]].filter(([, o]) => o !== 'x' && o !== '0') as [number, string][];
}

/** A ramp tile `place` rows up from the street, standing (`ovFrame.ramp`). */
function ramp(role: OvRole, side: OvSide, place: number, k: OvOffsets, damaged: boolean, pal: Pal, name: string): LitPicture {
  const p = new Pic();
  const d = (x: number) => place * T + along(side, x);
  const z = (x: number) => rise(d(x));
  road(p, role, 0, pal, z, 0);
  const rng = seedOf(name);
  if (role !== 'mid') {
    // The wall along the overpass's outer side: its battered face from the street up, then its coping, a parapet over the road.
    for (let x = 0; x < T; x++) {
      const h = z(x);
      const face = Math.min(4, Math.round(h * BATTER));
      const taper = smooth(d(x) / TAPER);
      for (let y = 0; y < T; y++) {
        const j = fromOuter(role, y);
        if (j < face) p.set(x, y, faceAt(face - 1 - j, x, face, rng.chance(0.25), pal), (h * (j + 1)) / (face + 1));
        else if (j === face) p.set(x, y, coping(x, pal), h + O.parapet * taper);
        else if (j === face + 1) p.set(x, y, coping(x, pal), h);
      }
    }
  }
  for (const [edge, o] of inner(k)) step(p, edge, z, theirs(side, place, o), pal, 0);
  if (damaged) {
    // Cracked across its road, a pothole, the coping chipped, stone fallen at the face's foot.
    const x0 = rng.int(2, 9);
    for (let i = 0; i < 6; i++) p.colour(x0 + i, rng.int(3, 12), pal.hole);
    const [hx, hy] = [rng.int(3, 10), rng.int(4, 9)];
    for (let j = hy; j < hy + 2; j++) for (let i = hx; i < hx + 3; i++) p.set(i, j, rng.chance(0.5) ? pal.rubbleDark : pal.hole, p.z(i, j) - 0.6);
    if (role !== 'mid') {
      for (let i = 0; i < 4; i++) {
        const x = rng.int(0, T - 1);
        const face = Math.min(4, Math.round(z(x) * BATTER));
        for (let y = 0; y < T; y++) if (fromOuter(role, y) === face || fromOuter(role, y) === face + 1) p.set(x, y, pal.rubbleDark, p.z(x, y) - 0.8);
      }
      for (let i = 0; i < 5; i++) p.colour(rng.int(0, T - 1), role === 'lo' ? T - 1 : 0, rng.chance(0.5) ? pal.rubble : pal.rubbleDark);
    }
  }
  return p.done(false);
}

/** The deck's road over a tile, its parapet on an outer side, `under` its open air (`under` 0 in the abutment's strip, `abut`). */
function deckBase(p: Pic, role: OvRole, v: number, pal: Pal, abut: (x: number) => boolean): void {
  road(p, role, v, pal, () => O.top, O.under);
  for (let y = 0; y < T; y++) for (let x = 0; x < T; x++) if (abut(x)) p.under[y * T + x] = 0;
  if (role === 'mid') return;
  for (let x = 0; x < T; x++) {
    for (let y = 0; y < T; y++) {
      const j = fromOuter(role, y);
      if (j === 0) p.set(x, y, coping(x, pal), O.top + O.parapet, abut(x) ? 0 : O.under);
      else if (j === 1) p.set(x, y, coping(x, pal), O.top, abut(x) ? 0 : O.under);
    }
  }
}

/** Holes through the deck to the boulevard's road (see-through, open), never at the abutment or the parapet; scorch round them, a bar of steel across one. */
function holes(p: Pic, role: OvRole, rng: Rng, pal: Pal, keep: (x: number) => boolean): void {
  const clear = (x0: number, y0: number, w: number, h: number) => {
    for (let y = y0; y < y0 + h; y++) for (let x = x0; x < x0 + w; x++) if (x >= 0 && x < T && keep(x) && (role === 'mid' || fromOuter(role, y) > 2)) p.clear(x, y);
  };
  const [ax, ay] = [rng.int(3, 8), rng.int(3, 7)];
  clear(ax, ay, rng.int(4, 6), rng.int(3, 5));
  clear(rng.int(2, 11), rng.int(9, 12), rng.int(2, 3), 2);
  for (let i = 0; i < 14; i++) {
    const [x, y] = [rng.int(0, T - 1), rng.int(0, T - 1)];
    if (p.z(x, y) > 0) p.colour(x, y, pal.hole);
  }
  // A reinforcing bar left across the larger hole.
  const by = ay + 1;
  for (let x = ax; x < ax + 4; x++) if (p.z(x, by) === 0 && keep(x) && (role === 'mid' || fromOuter(role, by) > 2)) p.set(x, by, pal.steelDark, O.top - 0.6, O.under);
}

/** The deck away from its ends (`ovFrame.deck`): whole (`v`) or holed (`hole` the variant). */
function deck(role: OvRole, v: number, hole: number | null, pal: Pal): LitPicture {
  const p = new Pic();
  deckBase(p, role, v, pal, () => false);
  if (hole !== null) holes(p, role, new Rng(9500 + hole * 13 + ROLES.indexOf(role)), pal, () => true);
  return p.done(true);
}

/** Whether pixel x of a deck's end tile on `side` is over the abutment (the curb's side of it). */
const abutment = (side: OvSide) => (x: number) => (side === 'w' ? x < ABUTMENT : x >= T - ABUTMENT);

/** A pier cap at the abutment's corner on the overpass's outer side: dressed stone over the ramp's wall and the deck's parapet. */
function pier(p: Pic, role: OvRole, side: OvSide, pal: Pal, under: number): void {
  if (role === 'mid') return;
  const on = abutment(side);
  for (let y = 0; y < T; y++) {
    const j = fromOuter(role, y);
    if (j >= PIER) continue;
    for (let x = 0; x < T; x++) if (on(x)) p.set(x, y, j === 2 || (along(side, x) | 0) === 2 ? pal.stoneDark : pal.stone, O.top + O.pier, under);
  }
}

/** The deck's end at a curb (`ovFrame.end`): the abutment solid under its strip, the expansion joint at its edge, a pier at each outer corner; holed (`hole`) away from the abutment. */
function end(role: OvRole, side: OvSide, k: OvOffsets, hole: number | null, pal: Pal): LitPicture {
  const p = new Pic();
  const on = abutment(side);
  deckBase(p, role, 0, pal, on);
  // The deck's joint over the abutment's face.
  const jx = side === 'w' ? ABUTMENT : T - 1 - ABUTMENT;
  for (let y = 0; y < T; y++) if (role === 'mid' || fromOuter(role, y) > 1) p.colour(jx, y, pal.girder);
  for (const [edge, o] of inner(k)) step(p, edge, () => O.top, theirs(side, RAMP_ROWS, o), pal, O.under);
  for (let y = 0; y < T; y++) for (let x = 0; x < T; x++) if (on(x)) p.under[y * T + x] = 0;
  pier(p, role, side, pal, 0);
  if (hole !== null) holes(p, role, new Rng(9600 + hole * 13 + ROLES.indexOf(role) * 3 + SIDES.indexOf(side)), pal, (x) => !on(x) && x !== jx);
  return p.done(true);
}

/**
 * A ramp knocked down (`ovFrame.rubble`): shot down (`crushed` false), a heap of its embankment, its
 * coping in chunks along the outer side; plowed and crushed, low rubble. Either is banked up toward
 * what stands beside it along the row (`foot`, `deck`) to most of that one's height at the edge, so
 * the road there ends in a broken slope and not in the air.
 */
function rubble(role: OvRole, side: OvSide, place: number, crushed: boolean, foot: boolean, deckSide: boolean, pal: Pal, name: string): LitPicture {
  const p = new Pic();
  const rng = seedOf(name);
  const tones = [pal.rubble, pal.rubbleDark, pal.stone, pal.rubble, pal.dirt];
  const d = (x: number) => place * T + along(side, x);
  for (let y = 0; y < T; y++) {
    for (let x = 0; x < T; x++) {
      const base = crushed ? O.crushed + rng.range(-0.15, 0.2) : Math.max(O.rubble, rise(d(x)) * O.heap + rng.range(-0.5, 0.6));
      // Banked up toward a standing neighbour: within a few pixels of that edge, rising to most of its road's height there.
      const toFoot = foot ? Math.max(0, 1 - along(side, x) / 4) : 0;
      const toDeck = deckSide ? Math.max(0, 1 - (T - along(side, x)) / 4) : 0;
      const bank = Math.max(toFoot * rise(place * T) , toDeck * rise((place + 1) * T)) * (crushed ? 0.5 : 0.8);
      p.set(x, y, tones[rng.int(0, tones.length - 1)]!, Math.max(base, bank));
    }
  }
  // Chunks of the coping and the deck's road among it.
  for (let i = 0; i < (crushed ? 5 : 8); i++) {
    const [x, y] = [rng.int(0, T - 2), rng.int(0, T - 1)];
    const c = rng.chance(0.5) ? pal.concreteHi : pal.asphalt;
    for (const dx of [0, 1]) p.set(x + dx, y, c, p.z(x + dx, y) + (crushed ? 0.1 : 0.5));
  }
  if (!crushed && role !== 'mid') {
    // What is left of the wall along the outer side: broken stone, standing a little higher.
    for (let x = 0; x < T; x++) {
      const y = role === 'lo' ? T - 1 - rng.int(0, 1) : rng.int(0, 1);
      if (rng.chance(0.7)) p.set(x, y, rng.chance(0.5) ? pal.stone : pal.stoneDark, Math.max(p.z(x, y), rise(d(x)) * 0.55));
    }
  }
  return p.done(false);
}

/** A fallen span at the deck's end (`ovFrame.fall`): the dry panels (`src`) kept inside the curb, the abutment standing to the deck's height with its broken edge. */
function fall(role: OvRole, side: OvSide, src: LitPicture, pal: Pal, name: string): LitPicture {
  const p = new Pic();
  const on = abutment(side);
  const rng = seedOf(name);
  for (let y = 0; y < T; y++) {
    for (let x = 0; x < T; x++) {
      const i = y * T + x;
      if (on(x)) {
        // In from the curb: the deck's road left on the abutment, broken off toward the boulevard.
        const q = side === 'w' ? ABUTMENT - 1 - x : x - (T - ABUTMENT);
        if (q >= 2) p.set(x, y, pal.asphalt, O.top);
        else p.set(x, y, rng.chance(0.3) ? pal.hole : rng.chance(0.5) ? pal.concrete : pal.rubbleDark, O.top - rng.range(0.3, O.broken) * (2 - q) / 2);
        continue;
      }
      if (src.rgba[i * 4 + 3]! > 0) p.set(x, y, [src.rgba[i * 4]!, src.rgba[i * 4 + 1]!, src.rgba[i * 4 + 2]!, src.rgba[i * 4 + 3]!], src.height[i]!);
    }
  }
  pier(p, role, side, pal, 0);
  return p.done(false);
}

const made = new Map<string, ReadonlyMap<string, LitPicture>>();

/** A biome and look's pictures of an overpass (`overpassSheet`), by their frames (`ovFrame`): made the first time they are asked for, and kept. */
export function ovPieces(biome: BiomeId, look: Look): ReadonlyMap<string, LitPicture> {
  const id = `${biome}_${look.id}`;
  const had = made.get(id);
  if (had) return had;
  const pal = lookPalette(biome, look);
  const wrecks = wrecksFor(biome, look);
  const frames = new Map<string, LitPicture>();
  for (const role of ROLES) {
    for (const v of [0, 1]) frames.set(ovFrame.deck(role, `${v}`), deck(role, v, null, pal));
    for (let h = 0; h < 4; h++) frames.set(ovFrame.deck(role, `d${h}`), deck(role, 0, h, pal));
    for (const side of SIDES) {
      for (const k of offsetsOf(role).filter((o) => !o.includes('+'))) {
        frames.set(ovFrame.end(role, side, k, 'i'), end(role, side, k, null, pal));
        for (const h of [0, 1]) frames.set(ovFrame.end(role, side, k, `d${h}`), end(role, side, k, h, pal));
      }
      for (let place = 0; place < RAMP_ROWS; place++) {
        for (const k of offsetsOf(role)) {
          for (const s of ['i', 'd'] as const) {
            const name = ovFrame.ramp(role, side, place, k, s);
            frames.set(name, ramp(role, side, place, k, s === 'd', pal, name));
          }
        }
        for (const s of ['x', 'f'] as const) {
          for (const foot of place > 0 ? [false, true] : [false]) {
            for (const deckSide of place === RAMP_ROWS - 1 ? [true] : [false, true]) {
              const name = ovFrame.rubble(role, side, place, s, foot, deckSide);
              frames.set(name, rubble(role, side, place, s === 'f', foot, deckSide, pal, name));
            }
          }
        }
      }
      for (let v = 0; v < 4; v++) {
        const dry = frameName.dryWreck(OV_WRECK, v);
        const name = ovFrame.fall(role, side, dry);
        frames.set(name, fall(role, side, wrecks.get(dry)!, pal, name));
      }
    }
  }
  made.set(id, frames);
  return frames;
}

export const FAMILY: LitFamily = {
  id: 'overpass',
  title: 'Overpasses',
  // Every piece is a tile that joins its neighbours.
  own: (biome, look) => [{ key: overpassSheet(`${biome}_${look.id}`), frames: ovPieces(biome, look), edges: 'repeat' }],
  pending: [],
  exempt: {},
};
