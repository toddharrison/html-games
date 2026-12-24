import type { BiomeId } from '../../content/biomes';
import type { MaterialId } from '../../content/terrain';
import { LIGHT, TERRAIN_GEN } from '../../content/tuning';
import { hitched, hullBox, trailerBox } from '../../sim/behemoth';
import { pointInBox, type Box } from '../../sim/math';
import { hashSeed } from '../../sim/rng';
import { legged, feet } from '../../sim/strider';
import { generateChunk, LINK, type Terrain, type Tile } from '../../sim/terrain';
import type { World } from '../../sim/world';
import { viewY } from '../../viewTransform';
import { underMonolith } from './lamps';
import { HEIGHTS } from '../lit/heights';
import { CW, fallenFrame, POST_REACH, uprightFrame, VEC, type Face, type PostLook } from '../lit/terrain/posts';

/**
 * The battle's lamp posts (SPEC §11.5 "The lights" *Streetlights*; docs/features/03-settlements-under-the-light.md
 * "Street lamps"): the picture's only. The sim knows nothing of them; the posts view
 * (render/views/postView.ts) draws them and the light reads them to light each one by night. Pure: no
 * Phaser, no clock, no randomness.
 */

/** One lamp post. */
export interface StreetLamp {
  /** Unique among the battle's posts and the same for the same post on every play of that battle, made from its place; starts `street:`. */
  readonly key: string;
  /** Sim x of the point on the ground straight under the lamp head: the middle of a game pixel (a whole number plus one half). */
  readonly x: number;
  /** Sim y of the point on the ground straight under the lamp head: the middle of a game pixel (a whole number plus one half). */
  readonly y: number;
  /** Game pixels over the ground at (`x`, `y`) where the light hangs: just under the lamp head's underside, in the open air under it, never inside the head or the arm. */
  readonly z: number;
  /** `steady`: a working lamp; `flicker`: one of the wasteland's few that still light; `dead`: one that never lights. */
  readonly alight: 'steady' | 'flicker' | 'dead';
  /** True until the step the post is felled; false from then for the rest of the battle. */
  readonly standing: boolean;
}

/** The posts the battle holds now. */
export interface StreetLamps {
  /** Every post held now, standing or felled, in no promised order. */
  readonly lamps: readonly StreetLamp[];
  /** Goes up whenever a post is added, dropped, or felled, and at no other time. */
  readonly version: number;
}

/** A post as the posts view draws it: its lamp, and its picture's facts. */
export interface Post extends StreetLamp {
  standing: boolean;
  /** The chunk of ground it was placed with (dropped with it). */
  readonly chunk: number;
  /** Sim coordinates of its foot: the middle of the pixel it stands on. */
  readonly fx: number;
  readonly fy: number;
  /** Which way on screen its arm reaches (over the road). */
  readonly face: Face;
  readonly look: PostLook;
  /** Once felled: which way on screen it lies from its foot, and which way its arm then points. */
  fell: Face | null;
  arm: Face | null;
}

/** The post's picture, as the view draws it now (render/lit/terrain/posts.ts names the frames). */
export function postFrame(p: Post): string {
  return p.standing || !p.fell ? uprightFrame(p.look, p.face) : fallenFrame(p.look, p.fell, p.arm!);
}

// ── Where posts stand ────────────────────────────────────────────────────────────────────────

/**
 * Where posts stand, by country (SPEC §11.5 *Streetlights*; the director, Dec 21). `roads`:
 * `streets`, only a settlement's or a city's own streets (`street`, `avenue`, `cross`), so a road
 * that runs on out of town has none past its edge; `paved`, those and every asphalt country road
 * and a works' roads. `lamps`: `working`, every one lit by night; `dead`, worn and rusted, with
 * `LIGHT.street.alight` of them still lighting, and flickering. The game has these five countries
 * and no other.
 */
export const COUNTRY: Readonly<Record<BiomeId, { readonly roads: 'streets' | 'paved'; readonly lamps: 'working' | 'dead' }>> = {
  temperate: { roads: 'streets', lamps: 'working' },
  arctic: { roads: 'streets', lamps: 'working' },
  industrial: { roads: 'paved', lamps: 'working' },
  desert: { roads: 'streets', lamps: 'working' },
  wasteland: { roads: 'paved', lamps: 'dead' },
};

const TS = TERRAIN_GEN.tileSize;
const CHUNK = TERRAIN_GEN.chunkCols;
/** The widest carriageway lined, in tiles, from kerb to kerb (the boulevard at its narrowest is four); a run of road wider than this is no street. */
const WIDEST = 4;
/** How near (tiles, any way) a road tile with no art must be to a factory hall or a fuel tank to be a works' road (a factory's ring, a tank farm's paving). */
const WORKS_NEAR = 2;
/** What a post's foot has no room beside: a wall, water, a rail line, a bridge. */
const NO_ROOM: ReadonlySet<MaterialId> = new Set(['wall', 'water', 'shallows', 'ice', 'thinIce', 'rail', 'track', 'ballast', 'bridge', 'lightBridge', 'railBridge', 'footbridge', 'tunnel']);
/** A kerb: the tile it is the edge of, the way its post's arm reaches, and where the foot goes (null: no room). */
type Kerb = readonly [col: number, row: number, face: Face, where: 'in' | 'out' | null];
const SALT = { phase: 0x57e1, alight: 0x1a3b, wear: 0x9e0d } as const;

/** The pristine ground the posts are placed from: chunks as the terrain made them, before anything was knocked down. */
export type Ground = (col: number, row: number) => Tile | undefined;

/**
 * Chunks of a battle's ground as the terrain made them, before anything was knocked down, made again
 * as they are wanted (`generateChunk`, about 1 ms a chunk) and held while they are: what the posts
 * and the lit buildings (render/light/litBuildings.ts) are placed from, shared so a chunk is made once.
 */
export class MadeGround {
  private readonly chunks = new Map<number, Tile[][]>();

  constructor(readonly terrain: Terrain) {}

  /** Chunk `ci` and its two neighbours as made, a tile by (col, row) (undefined past them). */
  near(ci: number): Ground {
    const t = this.terrain;
    const chunk = (k: number) => {
      let c = this.chunks.get(k);
      if (!c) this.chunks.set(k, (c = generateChunk(t.seed, k, t.rows, t.recipe)));
      return c;
    };
    const near = [chunk(ci - 1), chunk(ci), chunk(ci + 1)];
    return (col, row) => near[Math.floor(col / CHUNK) - ci + 1]?.[col - Math.floor(col / CHUNK) * CHUNK]?.[row];
  }

  /** Lets go of every chunk outside [lo, hi]. */
  keep(lo: number, hi: number): void {
    for (const ci of this.chunks.keys()) if (ci < lo || ci > hi) this.chunks.delete(ci);
  }
}

/**
 * The posts of one chunk of ground (`ci`), from the ground as made (chunk `ci` and its two
 * neighbours, `ground`): the same posts in the same places whatever order the chunks come in.
 *
 * Along the field, posts stand at the columns of one lattice the whole battle long (every
 * `LIGHT.street.spacing` px, from a phase given by the seed); across it, at the rows of another.
 * At each such column every run of street there, kerb to kerb, takes one post, on its left kerb
 * and its right by turns down the lattice; where the side its turn names has no room, on the
 * other; where neither has, none (`crowded` counts those). A run is lined only where every tile
 * of it runs straight on (no junction, corner, or dead end in it), none meets a rail line ahead
 * or behind (a level crossing), and it is no wider than `WIDEST`.
 */
export function placeChunk(seed: number, rows: number, biome: BiomeId, ci: number, ground: Ground): { posts: Post[]; crowded: number } {
  const country = COUNTRY[biome];
  const step = Math.max(1, Math.round(LIGHT.street.spacing / TS));
  const phase = hashSeed(seed, SALT.phase) % step;
  const H = HEIGHTS.post;
  const works = (col: number, row: number) => {
    for (let c = col - WORKS_NEAR; c <= col + WORKS_NEAR; c++) {
      for (let r = row - WORKS_NEAR; r <= row + WORKS_NEAR; r++) {
        const m = ground(c, r)?.mat;
        if (m === 'factory' || m === 'fuelTank') return true;
      }
    }
    return false;
  };
  const lined = (col: number, row: number): Tile | null => {
    const t = ground(col, row);
    if (!t || (t.mat !== 'road' && t.mat !== 'car') || t.links === undefined) return null;
    const style = t.art?.kind === 'road' ? t.art.style : null;
    if (style === 'street' || style === 'avenue' || style === 'cross') return t;
    if (country.roads !== 'paved') return null;
    return style === 'paved' || (style === null && works(col, row)) ? t : null;
  };
  /** Where a kerb's post stands beside the neighbour (`col`, `row`) across it: on the road's own pavement or verge (`in`) where that is no road, on the paving of a square or car park beside it (`out`), or nowhere. */
  const room = (col: number, row: number): 'in' | 'out' | null => {
    if (row < 0 || row >= rows) return null;
    const t = ground(col, row);
    if (!t) return null;
    if (t.mat === 'road') return t.art?.kind === 'road' && (t.art.style === 'plaza' || t.art.style === 'lot') ? 'out' : null;
    if (t.mat === 'car' || NO_ROOM.has(t.mat)) return null;
    return 'in';
  };
  /** A run's kerb on the side `side` of its tile (`col`, `row`), beside (`nc`, `nr`): where its post's foot goes, if anywhere. A side joined to more road has a kerb only where that road is a square's or a car park's paving. */
  const kerb = (col: number, row: number, side: number, nc: number, nr: number) => {
    const r = room(nc, nr);
    return ground(col, row)!.links! & side ? (r === 'out' ? r : null) : r;
  };
  const out: Post[] = [];
  let crowded = 0;
  const add = (col: number, row: number, face: Face, where: 'in' | 'out') => {
    // The foot's pixel, a pixel inside the road's edge (or outside it, on the paving), and the head `POST_REACH` px over the road.
    const lo = (n: number) => n * TS + (where === 'in' ? 1.5 : -1.5);
    const hi = (n: number) => (n + 1) * TS + (where === 'in' ? -1.5 : 1.5);
    const mid = (n: number) => n * TS + TS / 2 + 0.5;
    const [fx, fy] = face === 'e' ? [mid(col), lo(row)] : face === 'w' ? [mid(col), hi(row)] : face === 's' ? [hi(col), mid(row)] : [lo(col), mid(row)];
    const [dx, dy] = face === 'e' ? [0, 1] : face === 'w' ? [0, -1] : face === 's' ? [-1, 0] : [1, 0];
    const h = hashSeed(seed, col, row, face.charCodeAt(0));
    const alight = country.lamps === 'working' ? 'steady' : (hashSeed(h, SALT.alight) % 4096) / 4096 < LIGHT.street.alight ? 'flicker' : 'dead';
    const look: PostLook = country.lamps === 'working' ? 'whole' : alight === 'flicker' ? 'worn' : (['worn', 'bent', 'headless'] as const)[hashSeed(h, SALT.wear) % 3]!;
    out.push({ key: `street:${col}:${row}:${face}`, x: fx + dx * POST_REACH, y: fy + dy * POST_REACH, z: H.light, alight, standing: true, chunk: ci, fx, fy, face, look, fell: null, arm: null });
  };
  /** One run's post at a lattice place: the kerb its turn names (0 the first, 1 the second), or the other where that one has no room; each kerb its tile, face, and room. Placed only if its tile is this chunk's. */
  const pick = (turn: number, kerbs: readonly Kerb[]) => {
    const [first, second] = turn === 0 ? kerbs : [kerbs[1]!, kerbs[0]!];
    const k = first![3] ? first! : second![3] ? second! : null;
    if (Math.floor((k ?? first!)[0] / CHUNK) !== ci) return;
    if (k) add(k[0], k[1], k[2], k[3]!);
    else crowded++;
  };
  const turnOf = (n: number) => ((((n - phase) / step) % 2) + 2) % 2;

  // Along the field: each lattice column of the chunk, its runs from row 0 across.
  for (let col = ci * CHUNK; col < (ci + 1) * CHUNK; col++) {
    if ((((col - phase) % step) + step) % step !== 0) continue;
    for (let row = 0; row < rows; ) {
      if (!lined(col, row)) {
        row++;
        continue;
      }
      let end = row;
      while (end + 1 < rows && ground(col, end)!.links! & LINK.right && lined(col, end + 1)) end++;
      const run = Array.from({ length: end - row + 1 }, (_, i) => ground(col, row + i)!);
      const straight = run.every((t, i) => t.links! & LINK.fwd && t.links! & LINK.back && !crossing(ground(col + 1, row + i)) && !crossing(ground(col - 1, row + i)));
      if (straight && run.length <= WIDEST) {
        pick(turnOf(col), [
          [col, row, 'e', kerb(col, row, LINK.left, col, row - 1)],
          [col, end, 'w', kerb(col, end, LINK.right, col, end + 1)],
        ]);
      }
      row = end + 1;
    }
  }

  // Across the field: each lattice row, its runs along the field that end in this chunk's columns (a run may start in the chunk behind).
  for (let row = 0; row < rows; row++) {
    if ((((row - phase) % step) + step) % step !== 0) continue;
    for (let col = ci * CHUNK - WIDEST; col < (ci + 1) * CHUNK; col++) {
      if (!lined(col, row) || (ground(col, row)!.links! & LINK.back && lined(col - 1, row))) continue;
      let end = col;
      while (ground(end, row)!.links! & LINK.fwd && lined(end + 1, row)) end++;
      const run = Array.from({ length: end - col + 1 }, (_, i) => ground(col + i, row)!);
      const straight = run.every((t, i) => t.links! & LINK.left && t.links! & LINK.right && !crossing(ground(col + i, row + 1)) && !crossing(ground(col + i, row - 1)));
      if (straight && run.length <= WIDEST) {
        pick(turnOf(row), [
          [end, row, 's', kerb(end, row, LINK.fwd, end + 1, row)],
          [col, row, 'n', kerb(col, row, LINK.back, col - 1, row)],
        ]);
      }
      col = end;
    }
  }
  return { posts: out, crowded };
}

/** A rail line's tile: a road meeting one is a level crossing. */
const crossing = (t: Tile | undefined): boolean => t?.mat === 'rail' || t?.mat === 'track' || t?.mat === 'ballast';

// ── The battle's posts ───────────────────────────────────────────────────────────────────────

/**
 * Which way a felled post lies, pushed (sim dx, dy) away from what felled it: the nearest of the
 * four ways on screen, but never out of the road (over the pavement into what stands beside it:
 * that part of the push is dropped, and with nothing left it falls across the road). Its arm then
 * points into the road where it lies along the kerb, and round to one side where it lies across.
 */
export function fallOf(face: Face, dx: number, dy: number): { fell: Face; arm: Face } {
  let [sx, sy] = [dy, -dx];
  const [ox, oy] = VEC[face];
  if (sx * -ox > 0) sx = 0;
  if (sy * -oy > 0) sy = 0;
  const fell: Face = sx === 0 && sy === 0 ? face : Math.abs(sx) >= Math.abs(sy) ? (sx > 0 ? 'e' : 'w') : sy > 0 ? 's' : 'n';
  return { fell, arm: fell === face ? CW[face] : face };
}

/**
 * The battle's posts, placed from the terrain as its ground comes in and felled by what the sim
 * does (docs/features/03-settlements-under-the-light.md "Street lamps"). Holds every post of the chunks the
 * terrain holds, standing or felled; a chunk's posts go when the terrain lets the chunk go.
 */
export class StreetPosts implements StreetLamps {
  lamps: Post[] = [];
  version = 0;
  /** The chunks whose posts are held. */
  private readonly placed = new Set<number>();
  /** How far into `World.events` has been read this frame, and the last event read (the list is emptied each frame). */
  private read = 0;
  private last: object | undefined;

  constructor(
    readonly terrain: Terrain,
    /** The ground as made that the posts are placed from (shared with the lit buildings). */
    readonly ground: MadeGround = new MadeGround(terrain),
  ) {}

  /** Called once after each sim step at every quality: places the posts of ground that has come in, drops those of ground let go, and fells what is felled. */
  step(world: World): void {
    this.follow(world);
    this.fell(world);
  }

  private has(ci: number): boolean {
    return this.terrain.tile(ci * CHUNK, 0) !== undefined;
  }

  /** Drops the posts of chunks the terrain has let go, and places those of the chunks it holds (a run of them, found from one already placed or from the frame) that have none yet. */
  private follow(world: World): void {
    for (const ci of this.placed) if (!this.has(ci)) this.drop(ci);
    const from = this.placed.size ? this.placed.values().next().value! : Math.floor(world.frame.left / (TS * CHUNK));
    if (!this.has(from)) return;
    let [lo, hi] = [from, from];
    while (this.has(lo - 1)) lo--;
    while (this.has(hi + 1)) hi++;
    for (let ci = lo; ci <= hi; ci++) if (!this.placed.has(ci)) this.place(ci);
    this.ground.keep(lo - 1, hi + 1);
  }

  private place(ci: number): void {
    const t = this.terrain;
    const { posts } = placeChunk(t.seed, t.rows, t.recipe.biome, ci, this.ground.near(ci));
    this.placed.add(ci);
    this.lamps.push(...posts);
    this.version += posts.length;
  }

  private drop(ci: number): void {
    this.placed.delete(ci);
    const before = this.lamps.length;
    this.lamps = this.lamps.filter((p) => p.chunk !== ci);
    this.version += before - this.lamps.length;
  }

  /**
   * Fells what the sim's state at this step lies over, and what its events reach: the hull's
   * turned box (on legs, a foot's), its trailer's in tow, the Monolith's body as drawn, and every
   * blast of the frame so far. A post is covered where its foot or its lamp head is.
   */
  private fell(world: World): void {
    const b = world.behemoth;
    const boxes: Box[] = [];
    if (!b.destroyed) {
      if (legged(b)) boxes.push(...feet(b).map((f) => f.box));
      else boxes.push(hullBox(b));
      const t = hitched(b);
      if (t) boxes.push(trailerBox(t));
    }
    const events = world.events;
    if (this.read > events.length || (this.read > 0 && events[this.read - 1] !== this.last)) this.read = 0;
    const blasts: { x: number; y: number; radius: number }[] = [];
    for (; this.read < events.length; this.read++) {
      const ev = events[this.read]!;
      if (ev.type === 'explosion' || ev.type === 'detonation') blasts.push(ev);
    }
    this.last = events[this.read - 1];
    const m = world.monolith;
    const W = this.terrain.height;
    for (const p of this.lamps) {
      if (!p.standing) continue;
      const box = boxes.find((bx) => pointInBox(bx, p.fx, p.fy) || pointInBox(bx, p.x, p.y));
      if (box) {
        this.down(p, p.fx - box.x, p.fy - box.y);
        continue;
      }
      if (m && (underMonolith(m, W, p.fy, viewY(p.fx)) || underMonolith(m, W, p.y, viewY(p.x)))) {
        this.down(p, 1, 0);
        continue;
      }
      // Reached as a blast reaches a tile (sim/trailer.ts `blast`): the middle of the tile the foot stands on within the radius.
      const [cx, cy] = [(Math.floor(p.fx / TS) + 0.5) * TS, (Math.floor(p.fy / TS) + 0.5) * TS];
      const hit = blasts.find((e) => Math.hypot(cx - e.x, cy - e.y) <= e.radius);
      if (hit) this.down(p, p.fx - hit.x, p.fy - hit.y);
    }
  }

  private down(p: Post, dx: number, dy: number): void {
    const { fell, arm } = fallOf(p.face, dx, dy);
    p.standing = false;
    p.fell = fell;
    p.arm = arm;
    this.version++;
  }
}
