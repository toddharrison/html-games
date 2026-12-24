import type { BiomeId } from '../../content/biomes';
import type { StructureId } from '../../content/structures';
import type { MaterialId } from '../../content/terrain';
import { LIGHT, TERRAIN_GEN } from '../../content/tuning';
import { fireKey } from '../../sim/fire';
import { hashSeed } from '../../sim/rng';
import { settlementAt, type Terrain, type Tile } from '../../sim/terrain';
import type { World } from '../../sim/world';
import { viewY } from '../../viewTransform';
import { underMonolith } from './lamps';
import { MadeGround, type Ground } from './streetLamps';

/**
 * The battle's lit buildings (SPEC §11.5 "The lights" *Lit buildings*; docs/features/03-settlements-under-the-light.md
 * "Lit buildings", docs/features/12-lit-buildings.md "Lit buildings"): the picture's only. Which buildings
 * have their lights on by night, where the light gets out of each (a window's or a door's pool at the
 * foot of a wall, a yard lamp's, a roof light's), and what put a building's lights out, read from the
 * ground as the terrain made it and from what the sim does; the light (render/light/windows.ts) lights
 * them. The sim knows nothing of it. Pure: no Phaser, no clock, no randomness.
 */

/** Where a building's light gets out: under a window or at a door, a lamp over a door or a yard, a glow on the roof. */
export type OutletSort = 'wall' | 'yard' | 'roof';

/** A box of whole view pixels, [x0, x1) × [y0, y1). */
export interface PixelBox {
  readonly x0: number;
  readonly y0: number;
  readonly x1: number;
  readonly y1: number;
}

/** One place a building's light gets out: a pool on the ground (or its roof), view coordinates. */
export interface Outlet {
  /** Its building's key and its own number: `building:<col>:<row>:<n>`. */
  readonly key: string;
  readonly sort: OutletSort;
  /** The middle of the pool's own pixel (a whole number plus one half): at a wall's foot, the first pixel of ground outside the wall. */
  readonly x: number;
  readonly y: number;
  /** Where its light is kept: the open side of its wall over ground no building stands on, or its own roof. */
  readonly clip: PixelBox;
}

/** A building whose lights were on: its outlets, and whether they still are. */
export interface LitBuilding {
  /** `building:<col>:<row>`: the first column it stands on (its rearmost) and the first row there; the same on every play of the battle. */
  readonly key: string;
  /** The wasteland's one in thirty: its pools are a lantern's, not mains light. */
  readonly lantern: boolean;
  readonly outlets: readonly Outlet[];
  /** True until the step it is hurt, crushed, set alight, or covered by the Monolith; false from then for the rest of the battle. */
  readonly lit: boolean;
}

/** The lit buildings the battle holds now. */
export interface BuildingLamps {
  /** Every building held whose lights were on when it was placed, lit or put out since, in no promised order. */
  readonly buildings: readonly LitBuilding[];
  /** Goes up whenever a building is added, dropped, or put out, and at no other time. */
  readonly version: number;
}

/** What a building is: a structure's kind, a factory hall, or a station's plain building beside an armored train's line. */
export type BuildingKind = StructureId | 'hall' | 'station';

/** A building found on the ground as made, whether or not it can be lit. */
export interface Building {
  readonly key: string;
  readonly kind: BuildingKind;
  /** Its tiles, [col, row]. */
  readonly tiles: readonly (readonly [number, number])[];
  /** Why it cannot be lit, if it cannot: a kind the list leaves out, a ruin (not whole as made), a place its country does not light, no wall with ground at its foot for its light to get out by, or hurt or alight already when it came onto the field. */
  why: 'left out' | 'ruin' | 'country' | 'enclosed' | 'hurt' | null;
  /** One of the big kinds (a yard lamp or a roof light as well, on some). */
  readonly big: boolean;
  /** Its lights are on (from when it is placed); false for every building that cannot be lit. */
  lit: boolean;
  readonly lantern: boolean;
  /** Where its light gets out (none unless it is lit). */
  readonly outlets: Outlet[];
}

/**
 * Which buildings may be lit, by country (SPEC §11.5 *Lit buildings*; the director, Dec 21): `where`,
 * `settlement` (only those a settlement, a town, or a city laid out: a farmstead, a station, or a works
 * out in the country is dark) or `anywhere`; `light`, `mains` (`LIGHT.building.share` of them lit) or
 * `lantern` (`LIGHT.building.lantern.share`, a lantern's light). The game has these five countries and
 * no other.
 */
export const LIT_COUNTRY: Readonly<Record<BiomeId, { readonly where: 'settlement' | 'anywhere'; readonly light: 'mains' | 'lantern' }>> = {
  temperate: { where: 'settlement', light: 'mains' },
  arctic: { where: 'settlement', light: 'mains' },
  industrial: { where: 'anywhere', light: 'mains' },
  desert: { where: 'settlement', light: 'mains' },
  wasteland: { where: 'anywhere', light: 'lantern' },
};

/**
 * The kinds never lit: a tank, a stack, or a tower on legs with no room to be in (silo, smokestack,
 * cooling tower, gas holder, water tower), a radar's dome, a stadium's open bowl, a parking deck, and a
 * filling station's canopy over its pumps.
 */
export const LEFT_OUT: ReadonlySet<BuildingKind> = new Set<BuildingKind>(['silo', 'smokestack', 'coolingTower', 'gasholder', 'waterTower', 'radome', 'stadium', 'garage', 'gasStation']);
/** The big kinds: some of them lit have a yard lamp or a roof light as well. */
export const BIG: ReadonlySet<BuildingKind> = new Set<BuildingKind>(['midrise', 'tower', 'capitol', 'office', 'warehouse', 'domed', 'hall']);

const TS = TERRAIN_GEN.tileSize;
const CHUNK = TERRAIN_GEN.chunkCols;
/** What no light falls on from a wall beside it: another building, a works' wall or bunker, rock, water and ice, a bridge, a wood. */
const BLOCKED: ReadonlySet<MaterialId> = new Set<MaterialId>(['building', 'factory', 'fuelStation', 'fuelTank', 'wall', 'bunker', 'rock', 'water', 'shallows', 'ice', 'thinIce', 'bridge', 'lightBridge', 'footbridge', 'railBridge', 'tunnel', 'forest', 'derrick']);
/** The most tiles out from a wall (and along it past where its light starts) the open ground its light is kept to may reach. */
const OUT = 3;
/** Rows of the view a bucket of buildings holds (for the Monolith's prow). */
const CELL = 64;
const SALT = { lit: 0xb17d, out: 0x0e75 } as const;

/** Where a roof light sits in a kind's whole picture (render/lit/terrain/city.ts, buildings.ts): its skylights or its lantern, px from the picture's front left corner; none, along the roof's middle. */
const ROOF_SPOT: Partial<Record<BuildingKind, (style: number) => readonly (readonly [number, number])[]>> = {
  capitol: () => [[32, 31]],
  domed: () => [[15, 15]],
  warehouse: () => [[8, 7], [18, 7], [28, 7], [38, 7]],
  office: (style) => (style === 1 ? [[15, 23]] : []),
};
/** A factory hall's roof light: its glazing (sawtooth, style 0: along the roof's middle) or a skylight (flat, style 2: in every tile at this place of the tile); a vaulted roof (style 1) has none, and takes a yard lamp. */
const HALL_SKYLIGHT = [7, 5] as const;

/** The four sides of a tile: the neighbour's (dc, dr), as on screen (n up the field). */
const SIDES = { n: [1, 0], s: [-1, 0], e: [0, 1], w: [0, -1] } as const;
type Side = keyof typeof SIDES;

/** A run of a building's wall with open ground at its foot: its side, the tile line its face is on, and the tiles along it. */
interface Run {
  side: Side;
  line: number;
  a: number;
  b: number;
  street: boolean;
}

/**
 * The buildings of one chunk of ground (`ci`), from the ground as made (chunk `ci` and its two
 * neighbours, `ground`; `settled`: whether a settlement laid out the building at a tile): the same
 * buildings, lit the same, with the same outlets, whatever order the chunks come in. A building is
 * one structure (its `uid`), one factory hall (its footprint), or one run of a station's plain
 * building tiles; it belongs to the chunk of its rearmost column.
 */
export function placeBuildings(seed: number, rows: number, biome: BiomeId, ci: number, ground: Ground, settled: (col: number, row: number) => boolean): Building[] {
  const country = LIT_COUNTRY[biome];
  const B = LIGHT.building;
  const out: Building[] = [];
  const seen = new Set<number>();
  for (let col = ci * CHUNK; col < (ci + 1) * CHUNK; col++) {
    for (let row = 0; row < rows; row++) {
      const t = ground(col, row);
      if (!t || seen.has(fireKey(col, row)) || !isBuilding(t)) continue;
      const tiles = gather(ground, rows, col, row, t, seen);
      const c0 = Math.min(...tiles.map(([c]) => c));
      if (Math.floor(c0 / CHUNK) !== ci) continue;
      const r0 = Math.min(...tiles.filter(([c]) => c === c0).map(([, r]) => r));
      const art = t.art;
      const kind: BuildingKind = art?.kind === 'structure' ? art.id : art?.kind === 'hall' || t.mat === 'factory' ? 'hall' : 'station';
      const key = `building:${c0}:${r0}`;
      const h = hashSeed(seed, SALT.lit, c0, r0);
      const walls = wallsOf(tiles, ground, rows);
      const why = LEFT_OUT.has(kind)
        ? 'left out'
        : tiles.some(([c, r]) => ground(c, r)!.state !== 'intact')
          ? 'ruin'
          : country.where === 'settlement' && !settled(col, row)
            ? 'country'
            : walls.runs.length === 0
              ? 'enclosed'
              : null;
      const lantern = country.light === 'lantern';
      const lit = why === null && unit(h, 0) < (lantern ? B.lantern.share : B.share);
      const b: Building = { key, kind, tiles, why, big: BIG.has(kind), lit, lantern, outlets: [] };
      if (lit) b.outlets.push(...outletsOf(b, art?.kind === 'structure' || art?.kind === 'hall' ? art.style : 0, walls, h));
      out.push(b);
    }
  }
  return out;
}

/** A tile a building stands on: a house's, a hall's, a filling station's, a station's. */
const isBuilding = (t: Tile) => t.mat === 'building' || t.mat === 'factory' || t.mat === 'fuelStation';

/** 0 to 1 from a building's number and what it is asked. */
const unit = (h: number, ...k: number[]) => (hashSeed(h, SALT.out, ...k) & 0xffff) / 0x10000;

/** The tiles of the building at (col, row): the same structure, the same hall, or the same run of plain building, joined side by side. */
function gather(ground: Ground, rows: number, col: number, row: number, t: Tile, seen: Set<number>): [number, number][] {
  const a = t.art;
  const same = (u: Tile, c: number, r: number) => {
    if (u.mat !== t.mat) return false;
    if (a?.kind === 'structure') return u.art?.kind === 'structure' && u.art.uid === a.uid;
    if (a?.kind === 'hall') return u.art?.kind === 'hall' && c - u.art.dc === col - a.dc && r - u.art.dr === row - a.dr;
    return !u.art;
  };
  const tiles: [number, number][] = [];
  const queue: [number, number][] = [[col, row]];
  seen.add(fireKey(col, row));
  while (queue.length) {
    const [c, r] = queue.pop()!;
    tiles.push([c, r]);
    for (const [dc, dr] of Object.values(SIDES)) {
      const [nc, nr] = [c + dc, r + dr];
      if (nr < 0 || nr >= rows || seen.has(fireKey(nc, nr))) continue;
      const u = ground(nc, nr);
      if (!u || !same(u, nc, nr)) continue;
      seen.add(fireKey(nc, nr));
      queue.push([nc, nr]);
    }
  }
  return tiles;
}

/** A building's walls with open ground at their foot, in runs along each side, and what is open ground beside it. */
interface Walls {
  runs: Run[];
  open: (col: number, row: number) => boolean;
}

/**
 * A building's walls (the sides of its tiles that face no tile of its own) with open ground at their
 * foot: the tile beyond is in the field and nothing there stops light (`BLOCKED`); one faces a street
 * where that tile is a road. Joined into runs along each side.
 */
function wallsOf(tiles: readonly (readonly [number, number])[], ground: Ground, rows: number): Walls {
  const own = new Set(tiles.map(([c, r]) => fireKey(c, r)));
  const open = (c: number, r: number) => {
    if (r < 0 || r >= rows || own.has(fireKey(c, r))) return false;
    const t = ground(c, r);
    return !!t && !BLOCKED.has(t.mat);
  };
  // The runs of open wall, side by side.
  const segs: { side: Side; line: number; at: number; street: boolean }[] = [];
  for (const [c, r] of tiles) {
    for (const [side, [dc, dr]] of Object.entries(SIDES) as [Side, readonly [number, number]][]) {
      if (own.has(fireKey(c + dc, r + dr)) || !open(c + dc, r + dr)) continue;
      const m = ground(c + dc, r + dr)!.mat;
      segs.push({ side, line: dc ? c : r, at: dc ? r : c, street: m === 'road' || m === 'car' });
    }
  }
  segs.sort((p, q) => p.side.localeCompare(q.side) || p.line - q.line || p.at - q.at);
  const runs: Run[] = [];
  for (const s of segs) {
    const last = runs[runs.length - 1];
    if (last && last.side === s.side && last.line === s.line && last.b === s.at - 1) {
      last.b = s.at;
      last.street ||= s.street;
    } else runs.push({ side: s.side, line: s.line, a: s.at, b: s.at, street: s.street });
  }
  return { runs, open };
}

/**
 * Where a lit building's light gets out. Its runs of wall with open ground at their foot (`wallsOf`)
 * take its windows: a one-tile building (and every lantern) one pool, on a wall facing a
 * street by `door` where it has one, and by `second` another on another wall; a longer one a place
 * every `pace` px along each run, each lit by `lit`, at least one, never every one, `most` at most.
 * A big one, by `extra`, has a roof light where its picture has a skylight or a lantern (along its
 * roof's middle for a sawtooth hall), else a yard lamp at the middle of its longest run of open wall
 * (a roof light along its roof's middle if it has none). Each pool's light is kept to the open
 * ground at the foot of its run (`clipOf`), a roof light's to its own roof (its tiles' box).
 */
function outletsOf(b: Building, style: number, { runs, open }: Walls, h: number): Outlet[] {
  const B = LIGHT.building;
  const out: Outlet[] = [];
  const add = (sort: OutletSort, x: number, y: number, clip: PixelBox) => out.push({ key: `${b.key}:${out.length}`, sort, x, y, clip });
  /** A pool at the foot of a run, `along` px from the run's start (its first pixel of wall). */
  const at = (run: Run, along: number, sort: OutletSort, n: number) => {
    const len = (run.b - run.a + 1) * TS;
    const s = Math.min(len - 1, Math.max(0, Math.floor(along + (unit(h, 1, n) * 5 - 2.5))));
    const [x, y] = footOf(run, s);
    add(sort, x, y, clipOf(run, open));
  };
  const one = b.tiles.length === 1 || b.lantern;
  if (runs.length && one) {
    const pick = (from: Run[], n: number) => from[Math.floor(unit(h, 2, n) * from.length)]!;
    const streets = runs.filter((r) => r.street);
    const first = streets.length && unit(h, 3) < B.door ? pick(streets, 0) : pick(runs, 0);
    at(first, ((first.b - first.a + 1) * TS) / 2, 'wall', 0);
    const rest = runs.filter((r) => r !== first);
    const others = rest.filter((r) => r.side !== first.side);
    if (rest.length && unit(h, 4) < B.second) {
      const second = pick(others.length ? others : rest, 1);
      at(second, ((second.b - second.a + 1) * TS) / 2, 'wall', 1);
    }
  } else if (runs.length) {
    const places: { run: Run; along: number; u: number }[] = [];
    for (const run of runs) {
      const len = (run.b - run.a + 1) * TS;
      const n = Math.max(1, Math.round(len / B.pace));
      for (let k = 0; k < n; k++) places.push({ run, along: ((k + 0.5) * len) / n, u: unit(h, 5, places.length) });
    }
    const byU = [...places].sort((p, q) => p.u - q.u);
    // Each lit by `lit`; at least one, never every one (but where there is only the one), `most` at most.
    let lit = byU.filter((p) => p.u < B.lit);
    if (!lit.length) lit = byU.slice(0, 1);
    if (lit.length === places.length && places.length > 1) lit = lit.slice(0, -1);
    lit.slice(0, B.most).forEach((p, i) => at(p.run, p.along, 'wall', i + 2));
  }
  if (b.big && !b.lantern && unit(h, 6) < B.extra) {
    // Only on a whole roof: a building a river cut has no picture of its own to place one by.
    const { c0, c1, r0, r1 } = boundsOf(b);
    const whole = (c1 - c0 + 1) * (r1 - r0 + 1) === b.tiles.length;
    const spots = !whole ? [] : b.kind === 'hall' ? hallSpot(b, style) : (ROOF_SPOT[b.kind]?.(style) ?? []).map(([px, py]) => pictureToView(b, px, py));
    if (whole && (spots.length || !runs.length)) {
      const [x, y] = spots.length ? spots[Math.floor(unit(h, 7) * spots.length)]! : middleOf(b);
      add('roof', Math.floor(x) + 0.5, Math.floor(y) + 0.5, { x0: r0 * TS, y0: -(c1 + 1) * TS, x1: (r1 + 1) * TS, y1: -c0 * TS });
    } else if (runs.length) {
      const most = Math.max(...runs.map((r) => r.b - r.a));
      const long = runs.filter((r) => r.b - r.a === most);
      const run = long[Math.floor(unit(h, 8) * long.length)]!;
      at(run, ((run.b - run.a + 1) * TS) / 2, 'yard', 9);
    }
  }
  return out;
}

/** The tiles' bounding box: columns and rows. */
function boundsOf(b: Building): { c0: number; c1: number; r0: number; r1: number } {
  const cs = b.tiles.map(([c]) => c);
  const rs = b.tiles.map(([, r]) => r);
  return { c0: Math.min(...cs), c1: Math.max(...cs), r0: Math.min(...rs), r1: Math.max(...rs) };
}

/** A point of a structure's whole picture (x across the field, y down the screen from its front edge) in the view. */
function pictureToView(b: Building, px: number, py: number): [number, number] {
  const { c1, r0 } = boundsOf(b);
  return [r0 * TS + px, -(c1 + 1) * TS + py];
}

/** The middle of a building's roof in the view. */
function middleOf(b: Building): [number, number] {
  const { c0, c1, r0, r1 } = boundsOf(b);
  return [((r0 + r1 + 1) * TS) / 2, (-(c1 + 1) * TS - c0 * TS) / 2];
}

/** A factory hall's roof light: along the middle of a sawtooth, at the skylight of the tile nearest its middle on a flat roof, none on a vault. */
function hallSpot(b: Building, style: number): [number, number][] {
  if (style === 1) return [];
  const mid = middleOf(b);
  if (style === 0) return [mid];
  const [c, r] = [Math.floor(-mid[1] / TS), Math.floor(mid[0] / TS)];
  return [[r * TS + HALL_SKYLIGHT[0], -(c + 1) * TS + HALL_SKYLIGHT[1]]];
}

/**
 * The tile line a run's face is on, in view pixels, and which way is out from it: `n` is the top
 * edge of its tiles (out is up), `s` the bottom (down), `e` the right, `w` the left.
 */
function faceOf(run: Run): { face: number; out: 1 | -1; across: boolean } {
  switch (run.side) {
    case 'n':
      return { face: -(run.line + 1) * TS, out: -1, across: false };
    case 's':
      return { face: -run.line * TS, out: 1, across: false };
    case 'e':
      return { face: (run.line + 1) * TS, out: 1, across: true };
    case 'w':
      return { face: run.line * TS, out: -1, across: true };
  }
}

/** The run's tiles along it, in view pixels: [from, to) along the view's x (a wall facing up or down) or y (facing left or right). */
function alongOf(run: Run): [number, number] {
  return run.side === 'n' || run.side === 's' ? [run.a * TS, (run.b + 1) * TS] : [-(run.b + 1) * TS, -run.a * TS];
}

/** The middle of the first pixel of ground outside a run's wall, `s` whole px along it. */
function footOf(run: Run, s: number): [number, number] {
  const { face, out, across } = faceOf(run);
  const [from] = alongOf(run);
  const foot = (out > 0 ? face : face - 1) + 0.5;
  return across ? [foot, from + s + 0.5] : [from + s + 0.5, foot];
}

/**
 * The open ground a run's light is kept to: from its wall's face outward, along the run and on past
 * its ends as far as the row of tiles at the wall's foot is open (`OUT` tiles at most each way), and
 * out as far as every tile across that is open (`OUT` at most). So no pool lights its own roof, the
 * far side of its wall, another building, water, or past the field's edge.
 */
function clipOf(run: Run, open: (col: number, row: number) => boolean): PixelBox {
  const { face, out, across } = faceOf(run);
  // The tile `k` out from the wall (1: the one at its foot) at `t` along the run.
  const tile = (k: number, t: number): [number, number] => {
    switch (run.side) {
      case 'n':
        return [run.line + k, t];
      case 's':
        return [run.line - k, t];
      case 'e':
        return [t, run.line + k];
      case 'w':
        return [t, run.line - k];
    }
  };
  let [lo, hi] = [run.a, run.b];
  while (lo > run.a - OUT && open(...tile(1, lo - 1))) lo--;
  while (hi < run.b + OUT && open(...tile(1, hi + 1))) hi++;
  let depth = 1;
  while (depth < OUT && Array.from({ length: hi - lo + 1 }, (_, i) => lo + i).every((t) => open(...tile(depth + 1, t)))) depth++;
  const [from, to] = alongOf({ ...run, a: lo, b: hi });
  const [a, z] = out > 0 ? [face, face + depth * TS] : [face - depth * TS, face];
  return across ? { x0: a, y0: from, x1: z, y1: to } : { x0: from, y0: a, x1: to, y1: z };
}

/** A building held (its lights were on when it was placed). */
interface Held extends LitBuilding {
  lit: boolean;
  readonly chunk: number;
  readonly tiles: readonly (readonly [number, number])[];
  /** Its tiles' materials as made: one turned into another has been knocked down. */
  readonly mats: readonly MaterialId[];
  /** Where the Monolith's body puts it out: its outlets and its rear corners, view coordinates. */
  readonly points: readonly (readonly [number, number])[];
}

/**
 * The battle's lit buildings, placed from the terrain as its ground comes in (`placeBuildings`) and
 * put out by what the sim does: a tile of one hurt (damaged, destroyed, flattened: the `tileChanged`
 * events of the frame), set alight (`World.fires`), or come under the Monolith's body
 * (`underMonolith`, at its outlets and its rear corners: those the prow line has come over since the
 * last step). Stepped once after every sim step at every
 * quality, so a building put out stays out whatever the quality was then and whatever the sim does
 * next (a fire put out early leaves its tile whole, and it stays dark). A building already hurt or
 * alight when its ground comes onto the field is never lit.
 */
export class LitBuildings implements BuildingLamps {
  buildings: Held[] = [];
  version = 0;
  /** Every building of the chunks held, lit or not, by chunk (the table's and the tests' count). */
  readonly found = new Map<number, Building[]>();
  private readonly index = new Map<number, Held>();
  private readonly cells = new Map<number, Held[]>();
  /** How far into `World.events` has been read this frame, and the last event read (the list is emptied each frame). */
  private read = 0;
  private last: object | undefined;
  /** Where the Monolith's prow line stood (view y) the last step it was looked at. */
  private prow = Infinity;

  constructor(
    readonly terrain: Terrain,
    /** The ground as made the buildings are placed from (the posts', shared). */
    readonly ground: MadeGround = new MadeGround(terrain),
  ) {}

  /** Called once after each sim step at every quality: places the buildings of ground come in, drops those of ground let go, and puts out what is hurt. */
  step(world: World): void {
    this.follow(world);
    this.hurt(world);
  }

  private has(ci: number): boolean {
    return this.terrain.tile(ci * CHUNK, 0) !== undefined;
  }

  /** As the posts follow the terrain (render/light/streetLamps.ts `StreetPosts`): drops what the terrain let go, places what it holds and has none yet. */
  private follow(world: World): void {
    for (const ci of this.found.keys()) if (!this.has(ci)) this.drop(ci);
    const from = this.found.size ? this.found.keys().next().value! : Math.floor(world.frame.left / (TS * CHUNK));
    if (!this.has(from)) return;
    let [lo, hi] = [from, from];
    while (this.has(lo - 1)) lo--;
    while (this.has(hi + 1)) hi++;
    for (let ci = lo; ci <= hi; ci++) if (!this.found.has(ci)) this.place(ci, world);
    this.ground.keep(lo - 1, hi + 1);
  }

  private place(ci: number, world: World): void {
    const t = this.terrain;
    const ground = this.ground.near(ci);
    const all = placeBuildings(t.seed, t.rows, t.recipe.biome, ci, ground, (c, r) => settlementAt(t.seed, c, r, t.rows, t.recipe) !== null);
    this.found.set(ci, all);
    for (const b of all) {
      if (!b.lit) continue;
      const mats = b.tiles.map(([c, r]) => ground(c, r)!.mat);
      const { c0, r0, r1 } = boundsOf(b);
      const rear = -c0 * TS - 0.5;
      const points = [...b.outlets.map((o) => [o.x, o.y] as const), [r0 * TS + 0.5, rear] as const, [(r1 + 1) * TS - 0.5, rear] as const];
      const held: Held = { key: b.key, lantern: b.lantern, outlets: b.outlets, lit: true, chunk: ci, tiles: b.tiles, mats, points };
      // Hurt or alight already as it comes onto the field: never lit, and not counted.
      if (this.hurtNow(held, world) || this.covered(held, world)) {
        b.lit = false;
        b.why = 'hurt';
        continue;
      }
      this.buildings.push(held);
      for (const [c, r] of held.tiles) this.index.set(fireKey(c, r), held);
      const cell = Math.floor(Math.max(...points.map(([, y]) => y)) / CELL);
      let list = this.cells.get(cell);
      if (!list) this.cells.set(cell, (list = []));
      list.push(held);
      this.version++;
    }
  }

  private drop(ci: number): void {
    this.found.delete(ci);
    const gone = this.buildings.filter((b) => b.chunk === ci);
    if (!gone.length) return;
    this.buildings = this.buildings.filter((b) => b.chunk !== ci);
    for (const b of gone) this.forget(b);
    for (const [c, list] of this.cells) {
      const kept = list.filter((b) => b.chunk !== ci);
      if (kept.length) this.cells.set(c, kept);
      else this.cells.delete(c);
    }
    this.version += gone.length;
  }

  /** A tile of it not as made: hurt, knocked down, turned into another material, or alight. */
  private hurtNow(b: Held, world: World): boolean {
    return b.tiles.some(([c, r], i) => {
      const t = this.terrain.tile(c, r);
      return (t !== undefined && (t.state !== 'intact' || t.mat !== b.mats[i])) || world.fires.has(fireKey(c, r));
    });
  }

  private covered(b: Held, world: World): boolean {
    const m = world.monolith;
    return !!m && b.points.some(([x, y]) => underMonolith(m, this.terrain.height, x, y));
  }

  /** Puts out what this step hurt: a tile of it changed (the frame's events so far), alight, or under the Monolith's body (only those by its prow line are looked at). */
  private hurt(world: World): void {
    const events = world.events;
    if (this.read > events.length || (this.read > 0 && events[this.read - 1] !== this.last)) this.read = 0;
    for (; this.read < events.length; this.read++) {
      const ev = events[this.read]!;
      if (ev.type === 'tileChanged') this.out(this.index.get(fireKey(ev.col, ev.row)));
    }
    this.last = events[this.read - 1];
    for (const key of world.fires.keys()) this.out(this.index.get(key));
    const m = world.monolith;
    if (!m) return;
    // From just ahead of its prow line back to where the line stood last step (all of it the first time): what it has come over since.
    const line = viewY(m.x);
    const [lo, hi] = [Math.floor((line - 8) / CELL), Math.floor((Math.max(line, this.prow) + CELL) / CELL)];
    this.prow = line;
    for (const [c, list] of this.cells) if (c >= lo && c <= hi) for (const b of list) if (b.lit && this.covered(b, world)) this.out(b);
  }

  private out(b: Held | undefined): void {
    if (!b?.lit) return;
    b.lit = false;
    this.forget(b);
    this.version++;
  }

  private forget(b: Held): void {
    for (const [c, r] of b.tiles) if (this.index.get(fireKey(c, r)) === b) this.index.delete(fireKey(c, r));
  }
}
