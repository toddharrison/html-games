import Phaser from 'phaser';
import { describe, expect, it, vi } from 'vitest';
import { BIOME_IDS, type BiomeId } from '../../src/content/biomes';
import type { ApproachId } from '../../src/content/approaches';
import type { SimEvent } from '../../src/sim/events';
import { newRun } from '../../src/sim/run';
import type { Terrain } from '../../src/sim/terrain';
import { createWorld } from '../../src/sim/world';
import { setLightQuality, startLight } from '../../src/render/light/lightSwitch';
import { LightPilot } from '../../src/render/light/pilot';
import { litSheet, MIDDLE, OUTCROP, rocksFor, stepSheet, stepsFor, type LitPicture } from '../../src/render/lit';
import { HEIGHTS } from '../../src/render/lit/heights';
import { pictureOnce } from '../../src/render/lit/once';
import { hashOf } from './boot';
import { rockSteps } from '../../src/render/lit/terrain/rock';
import { LOOKS, lookFor, lookPalette, type Look } from '../../src/render/looks';
import { levelTop, RockHeights } from '../../src/render/views/rockHeights';
import { TerrainView } from '../../src/render/views/terrainView';
import { TILE } from '../../src/render/views/tileFrames';

/**
 * The bands of the steps between rock tiles (render/lit/terrain/rock.ts `rockSteps`, `stepsFor`;
 * laid by render/views/terrainView.ts): where they are, what they are, and when they go. The
 * terrain view is stood up on a stand-in scene (its images and textures, nothing drawn) with the
 * page's real light pilot, over battles' real terrain.
 */

vi.mock('phaser', () => ({ default: { Textures: { CanvasTexture: class {} }, GameObjects: { Image: class {} }, BlendModes: { ADD: 1 }, TintModes: { FILL: 1, MULTIPLY: 0 }, Scenes: { Events: { SHUTDOWN: 'shutdown' } }, Scene: class {} } }));
// The painted ground under the tiles is not what is tested here, and painting it is slow: a painter that paints nothing.
vi.mock('../../src/render/views/ground', async (original) => ({
  ...(await original<typeof import('../../src/render/views/ground')>()),
  GroundPainter: class {
    readonly width = TILE * 16;
    readonly height = TILE * 16;
    readonly pixels = new Uint8ClampedArray(this.width * this.height * 4);
    readonly heights = new Float32Array(this.width * this.height);
    paintColumn() {}
  },
}));

const R = HEIGHTS.rock;
const ROWS = 21;
/** What a battle shows of the field along it: the internal resolution's height (render/views/terrainView.ts is handed it). */
const SCREEN = 324;
const CHUNK_PX = 16 * TILE;
const bytes = (p: LitPicture) => hashOf(`${p.w}x${p.h}`, p.rgba, p.height, p.under);
const hex = (pic: LitPicture, i: number) => `#${[0, 1, 2].map((c) => pic.rgba[i * 4 + c]!.toString(16).padStart(2, '0')).join('')}`;
const opaque = (pic: LitPicture, i: number) => pic.rgba[i * 4 + 3]! > 0;
/** How high the face of a step's band stands at the side, for the taller tile's height `upper`. */
const standOf = (upper: number) => R.levels[upper]!.foot + R.step.stand * (levelTop(upper) - R.levels[upper]!.foot);
const cleftOf = (lower: number) => Math.max(0.2, R.levels[lower]!.foot - R.seam);

/** Every pair of heights a band is drawn for: the lower tile's, and the taller one's two or more over it. */
const PAIRS = R.levels.flatMap((_, lower) => R.levels.map((__, upper) => [lower, upper] as const).filter(([, upper]) => upper - lower >= R.step.least));

// ── A stand-in scene: textures as the pilot and the view read them, and images that remember what was set ──────────

vi.stubGlobal(
  'ImageData',
  class {
    constructor(
      readonly data: Uint8ClampedArray,
      readonly width: number,
      readonly height: number,
    ) {}
  },
);

/** A canvas texture as the pilot reads one: its frames by name, and what was put on it (by where). */
class Texture extends (Phaser.Textures.CanvasTexture as unknown as new () => object) {
  readonly frames = new Map<string, { name: string; cutX: number; cutY: number; cutWidth: number; cutHeight: number; texture: Texture }>();
  readonly put = new Map<string, Uint8ClampedArray>();
  constructor(readonly key: string) {
    super();
  }
  add(name: string | number, _source: number, x: number, y: number, w: number, h: number) {
    const frame = { name: String(name), cutX: x, cutY: y, cutWidth: w, cutHeight: h, texture: this };
    this.frames.set(String(name), frame);
    return frame;
  }
  has = (name: string | number) => this.frames.has(String(name));
  get = (name: string | number) => this.frames.get(String(name))!;
  getContext = () => ({ putImageData: (data: { data: Uint8ClampedArray }, x: number, y: number) => this.put.set(`${x},${y}`, data.data) });
  refresh = () => this;
}

/** An image as the terrain view makes one: where, which texture and frame, which ways up, at what depth, and whether it is still there. */
class Img {
  depth = 0;
  flipX = false;
  flipY = false;
  visible = true;
  constructor(
    private readonly live: Set<Img>,
    readonly x: number,
    readonly y: number,
    readonly key: string,
    public name: string | undefined,
  ) {
    live.add(this);
  }
  setOrigin = () => this;
  setDepth = (d: number) => ((this.depth = d), this);
  setVisible = (v: boolean) => ((this.visible = v), this);
  setFrame = (f: string) => ((this.name = f), this);
  setFlipX = (f: boolean) => ((this.flipX = f), this);
  setFlipY = (f: boolean) => ((this.flipY = f), this);
  setFlip = (x: boolean, y: boolean) => ((this.flipX = x), (this.flipY = y), this);
  destroy = () => this.live.delete(this);
  /** A band's size, by its frame: 5 across a tile's 16 along a side, turned for a top or bottom. */
  w = () => (this.name!.startsWith('s') ? 5 : TILE);
  h = () => (this.name!.startsWith('s') ? TILE : 5);
}

function stage() {
  const textures = new Map<string, Texture>();
  const live = new Set<Img>();
  const manager = {
    exists: (key: string) => textures.has(key),
    get: (key: string) => textures.get(key)!,
    remove: (key: string) => textures.delete(key),
    createCanvas: (key: string) => {
      const tex = new Texture(key);
      textures.set(key, tex);
      return tex;
    },
  } as unknown as Phaser.Textures.TextureManager;
  const scene = {
    textures: manager,
    add: { image: (x: number, y: number, key: string, frame?: string) => new Img(live, x, y, key, frame) },
    events: { once: () => {} },
  } as unknown as Phaser.Scene;
  /** A battle's two terrain sheets for a look, as `lookSheets` would have made them (their frames are not read here). */
  const sheets = (biome: BiomeId, look: Look) => {
    for (const part of ['tiles', 'clumps']) manager.createCanvas(`${part}_${biome}_${look.id}`, 1, 1);
  };
  return { textures, manager, live, scene, sheets };
}

/** The page's pilot (one for the file: it makes the whole lit set as it is made), with a light layer stood in for. */
const pilot = new LightPilot({} as HTMLCanvasElement, {} as never, 'soft');
const at = (quality: 'full' | 'off') => startLight(quality, async () => ({ makeLight: () => pilot }));

/** A battle's terrain as the world makes it. */
const field = (seed: number, biome: BiomeId, approach: ApproachId | null) => createWorld({ frameWidth: SCREEN, fieldRows: ROWS, seed, behemoth: newRun(seed, 'class2').behemoth, recipe: { biome, approach } }).terrain;

/** The terrain view on a battle's terrain, its look's sheets made and swapped as a battle's first frame has them. */
function battle(t: Terrain) {
  const s = stage();
  const look = lookFor(t.recipe.biome, t.seed);
  s.sheets(t.recipe.biome, look);
  pilot.swap(s.manager);
  const view = new TerrainView(s.scene, t);
  return { ...s, view, sheet: `${t.recipe.biome}_${look.id}` };
}

/** The view's columns for a frame whose trailing edge is at `left` (as TerrainView.update works them out). */
const viewCols = (left: number): [number, number] => [Math.floor(left / TILE) - 1, Math.floor((left + SCREEN) / TILE) + 1];

/** The world's frame at `left`: the chunks it holds (sim/world.ts `ensureTerrain`), then the view drawn. */
function frameAt(b: ReturnType<typeof battle>, t: Terrain, left: number, prune = true): void {
  t.ensure(left - 2 * TILE, left + SCREEN + CHUNK_PX);
  if (prune) t.prune(left - 4 * TILE - 200);
  b.view.update(left, SCREEN, 0);
}

type Side = 'left' | 'right' | 'up' | 'down';
/** The tile beside (col, row) on each side as the screen shows it: a row runs across, a column up. */
const SIDES: [Side, number, number][] = [
  ['left', 0, -1],
  ['right', 0, 1],
  ['up', 1, 0],
  ['down', -1, 0],
];

/** A band laid, read back from its image alone: its tile, the side it lies along, its frame. */
function bandOf(img: Img): { col: number; row: number; side: Side; frame: string; img: Img } {
  const [row, col] = [Math.floor(img.x / TILE), -Math.floor(img.y / TILE) - 1];
  const across = img.name!.startsWith('s');
  const side: Side = across ? (img.flipX ? 'right' : 'left') : img.flipY ? 'down' : 'up';
  // Laid in its tile, against its side: a right or bottom band starts its width in from the tile's corner.
  const [dx, dy] = [img.x - row * TILE, img.y + (col + 1) * TILE];
  expect([dx, dy], `${img.name} at ${img.x},${img.y}`).toEqual([side === 'right' ? TILE - img.w() : 0, side === 'down' ? TILE - img.h() : 0]);
  expect(across ? !img.flipY : !img.flipX, `${img.name} turned both ways`).toBe(true);
  return { col, row, side, frame: img.name!, img };
}
const bandsOf = (live: Set<Img>) => [...live].filter((i) => i.key.startsWith('lit_steps_')).map(bandOf);
/** A band's place and what it shows, way and all: two views agree when these do. */
const said = (b: ReturnType<typeof bandOf>) => `${b.col},${b.row},${b.side},${b.frame}`;

/** Whether a tile is rock standing whole on the battle's grid. */
const standing = (t: Terrain, col: number, row: number) => {
  const tile = t.tile(col, row);
  return tile?.mat === 'rock' && (tile.state === 'intact' || tile.state === 'damaged');
};

/**
 * The bands the record says a frame at `left` has, worked out from the grid and the heights alone:
 * one for each side of a standing rock tile in view where the standing rock tile beside it is two
 * heights or more taller, along that side, the frame naming the two heights (the way left out).
 */
function owed(t: Terrain, left: number): string[] {
  const h = new RockHeights(t.seed, t.rows, t.recipe);
  const [c0, c1] = viewCols(left);
  const out: string[] = [];
  for (let col = c0; col <= c1; col++) {
    for (let row = 0; row < t.rows; row++) {
      if (!standing(t, col, row)) continue;
      for (const [side, dc, dr] of SIDES) {
        if (!standing(t, col + dc, row + dr)) continue;
        const [low, up] = [h.levelAt(col, row), h.levelAt(col + dc, row + dr)];
        if (up - low >= 2) out.push(`${col},${row},${side},${side === 'left' || side === 'right' ? 's' : 't'}${low}${up}`);
      }
    }
  }
  return out.sort();
}
const laid = (live: Set<Img>) => bandsOf(live).map((b) => said(b).replace(/\.\d+$/, '')).sort();

describe('the bands of the steps between rock tiles', { timeout: 60_000 }, () => {
  // ── Where a band is ──────────────────────────────────────────────────────────────────────────────────────────────

  it('lays one band for each side where the standing rock beside a tile is two heights or more taller; none for a step of one, none for open ground', () => {
    const steps = (level: number, beside: Partial<Record<Side, number>>) => rockSteps('temperate_spring', 4, 7, level, (dc, dr) => beside[SIDES.find(([, c, r]) => c === dc && r === dr)![0]] ?? -1);
    const sides = (bands: ReturnType<typeof steps>) => bands.map((b) => (b.frame[0] === 's' ? (b.flipX ? 'right' : 'left') : b.flipY ? 'down' : 'up')).sort();
    // A low tile between two tall ones: two bands, one along each.
    expect(sides(steps(1, { left: 4, right: 3 }))).toEqual(['left', 'right']);
    expect(sides(steps(0, { left: 2, right: 5, up: 3, down: 4 }))).toEqual(['down', 'left', 'right', 'up']);
    for (const [lower, upper] of PAIRS) expect(steps(lower, { up: upper }).map((b) => b.frame.replace(/\.\d$/, '')), `${lower} under ${upper}`).toEqual([`t${lower}${upper}`]);
    // A step of one, the same height, a taller tile (its band is the lower one's), and open ground (or rock not standing) beside it: none.
    for (let level = 0; level < R.levels.length; level++) {
      expect(steps(level, { left: level + 1, right: level, up: level - 1, down: level - 3 }), `at ${level}`).toEqual([]);
      expect(steps(level, {}), `at ${level}, open ground all round`).toEqual([]);
    }
  });

  it('lays a band against the side the taller tile is on: its face at that side and its cleft inward, the same picture turned for each side', () => {
    const frames = stepsFor('temperate', LOOKS.temperate[0]!);
    for (const [side, dc, dr] of SIDES) {
      const [band] = rockSteps('temperate_spring', 4, 7, 0, (c, r) => (c === dc && r === dr ? 3 : -1));
      const pic = frames.get(band!.frame)!;
      // The band laid in its tile as Phaser draws it (turned by its flips): the highest pixels are its face, the dark ones its cleft.
      const tile = new Float32Array(TILE * TILE);
      const dark = new Uint8Array(TILE * TILE);
      for (let y = 0; y < pic.h; y++) {
        for (let x = 0; x < pic.w; x++) {
          const i = y * pic.w + x;
          if (!opaque(pic, i)) continue;
          const [tx, ty] = [band!.x + (band!.flipX ? pic.w - 1 - x : x), band!.y + (band!.flipY ? pic.h - 1 - y : y)];
          tile[ty * TILE + tx] = pic.height[i]!;
          dark[ty * TILE + tx] = hex(pic, i) === lookPalette('temperate', LOOKS.temperate[0]!).stoneDark ? 1 : 0;
        }
      }
      // How far each painted pixel lies from the side toward the taller tile.
      const from = (i: number) => ({ left: i % TILE, right: TILE - 1 - (i % TILE), up: Math.floor(i / TILE), down: TILE - 1 - Math.floor(i / TILE) })[side];
      const painted = [...tile.keys()].filter((i) => tile[i]! > 0);
      const top = Math.max(...painted.map((i) => tile[i]!));
      expect(painted.filter((i) => tile[i] === top).every((i) => from(i) === 0), `${side}: the face's top against the side`).toBe(true);
      expect(Math.max(...painted.filter((i) => dark[i]).map(from)), `${side}: the cleft inward`).toBeLessThan(5);
      expect(Math.min(...painted.filter((i) => dark[i]).map(from)), `${side}: the cleft inward of the face`).toBeGreaterThan(0);
    }
    // A top band is a side band turned (across for down), pixel for pixel, never a picture of its own.
    for (const [name, pic] of frames) {
      if (!name.startsWith('s')) continue;
      const turned = frames.get(`t${name.slice(1)}`)!;
      expect([turned.w, turned.h], name).toEqual([pic.h, pic.w]);
      for (let y = 0; y < pic.h; y++) {
        for (let x = 0; x < pic.w; x++) {
          const [i, j] = [y * pic.w + x, x * turned.w + y];
          expect([hex(turned, j), turned.rgba[j * 4 + 3], turned.height[j]], `${name} at ${x},${y}`).toEqual([hex(pic, i), pic.rgba[i * 4 + 3], pic.height[i]]);
        }
      }
    }
  });

  it('lays, over real battlefields (a pass in every biome, two open fields), a band at every step of two or more between standing rock and none anywhere else, every frame of the drive', async () => {
    await at('full');
    let [checked, bands] = [0, 0];
    const sizes = new Map<number, number>();
    for (const [biome, approach, seed] of [...BIOME_IDS.map((biome, k) => [biome, 'pass', 3 + k] as const), ['temperate', null, 5] as const, ['desert', null, 2] as const]) {
      const t = field(seed, biome, approach);
      const b = battle(t);
      for (let left = 0; left <= 6 * CHUNK_PX; left += 3 * TILE) {
        frameAt(b, t, left);
        const want = owed(t, left);
        expect(laid(b.live), `${biome} ${approach ?? 'its own mix'} ${seed} at ${left}`).toEqual(want);
        checked++;
        bands = Math.max(bands, want.length);
        for (const w of want) {
          const [l, u] = w.slice(-2).split('').map(Number) as [number, number];
          sizes.set(u - l, (sizes.get(u - l) ?? 0) + 1);
        }
      }
    }
    // The fields have steps to check, of more than one size.
    expect(checked).toBeGreaterThan(100);
    expect(bands).toBeGreaterThan(20);
    expect(sizes.size).toBeGreaterThanOrEqual(3);
  });

  it('lays the same bands for the same seed twice over, others for another seed, and the same whatever order the field came into view and whatever chunks are held', async () => {
    await at('full');
    const P = 30 * TILE * 16;
    const bandsAt = (b: ReturnType<typeof battle>) => bandsOf(b.live).map(said).sort();
    // Driven up the field from its start, a frame at a time.
    const driven = () => {
      const t = field(7, 'arctic', 'pass');
      const b = battle(t);
      for (let left = 0; left <= P; left += 2 * TILE) frameAt(b, t, left);
      return bandsAt(b);
    };
    const first = driven();
    expect(first.length).toBeGreaterThan(20);
    expect(driven()).toEqual(first);
    // Another seed: other bands.
    const other = field(8, 'arctic', 'pass');
    const ob = battle(other);
    frameAt(ob, other, P);
    expect(bandsAt(ob)).not.toEqual(first);
    // Dropped straight there, only the chunks round it held.
    const t = field(7, 'arctic', 'pass');
    const straight = battle(t);
    frameAt(straight, t, P);
    expect(bandsAt(straight)).toEqual(first);
    // Come down to it from far ahead, every chunk from the start on held and none dropped.
    const all = field(7, 'arctic', 'pass');
    all.ensure(0, P + 40 * TILE * 16);
    const down = battle(all);
    for (let left = P + 30 * TILE; left >= P; left -= 3 * TILE) frameAt(down, all, left, false);
    frameAt(down, all, P, false);
    expect(bandsAt(down)).toEqual(first);
  });

  it('lays the same bands at quality off as with the light worked', async () => {
    const bandsAt = async (quality: 'full' | 'off') => {
      await at(quality);
      const t = field(4, 'desert', 'pass');
      const b = battle(t);
      const out: string[][] = [];
      for (let left = 0; left <= 16 * TILE * 16; left += 4 * TILE) {
        frameAt(b, t, left);
        out.push(bandsOf(b.live).map(said).sort());
      }
      expect(b.manager.exists(stepSheet(b.sheet)), quality).toBe(true);
      return out;
    };
    const off = await bandsAt('off');
    expect(off.flat().length).toBeGreaterThan(100);
    expect(await bandsAt('full')).toEqual(off);
  });

  it('lays them in the terrain preview as a battle at off lays them: the preview makes its view, then puts the page at off', async () => {
    const drive = (b: { view: TerrainView; live: Set<Img> }, t: Terrain) => {
      const out: string[][] = [];
      for (let left = 0; left <= 8 * TILE * 16; left += 4 * TILE) {
        frameAt(b as ReturnType<typeof battle>, t, left);
        out.push(bandsOf(b.live).map(said).sort());
      }
      return out;
    };
    await at('off');
    const fought = field(3, 'temperate', 'pass');
    const inBattle = drive(battle(fought), fought);
    // The preview (scenes/TerrainPreviewScene.ts): the page's pilot swapped its pictures in at boot, at full; the
    // preview makes its look's sheets and its view, then puts the page at off, which makes the look's bands.
    await at('full');
    const t = field(3, 'temperate', 'pass');
    const s = stage();
    pilot.swap(s.manager);
    const look = lookFor('temperate', t.seed);
    s.sheets('temperate', look);
    const view = new TerrainView(s.scene, t);
    setLightQuality('off', s.manager);
    const preview = drive({ view, live: s.live }, t);
    expect(s.manager.exists(stepSheet(`temperate_${look.id}`))).toBe(true);
    expect(preview.flat().length, 'bands in view').toBeGreaterThan(10);
    expect(preview).toEqual(inBattle);
  });

  // ── What a band is ───────────────────────────────────────────────────────────────────────────────────────────────

  it('draws a band as the taller tile’s face standing at the side, from its foot half way to its top, falling a pixel in, to a dark cleft at its foot in the seam’s colour', () => {
    for (const biome of BIOME_IDS) {
      const look = LOOKS[biome][0]!;
      const pal = lookPalette(biome, look);
      const frames = stepsFor(biome, look);
      for (const [lower, upper] of PAIRS) {
        // The taller tile's own stone: the colours of its look's boulders at its height.
        const boulders = upper === MIDDLE ? [...litSheet(biome, look).clumps].filter(([n]) => n.startsWith('boulder')).map(([, p]) => p) : Array.from({ length: OUTCROP }, (_, n) => rocksFor(biome, look).get(`${upper}.${n}`)!);
        const stone = new Set(boulders.flatMap((p) => [...Array(p.w * p.h).keys()].filter((i) => opaque(p, i)).map((i) => hex(p, i))));
        for (let way = 0; way < 3; way++) {
          const name = `s${lower}${upper}.${way}`;
          const pic = frames.get(name)!;
          const rows: number[] = [];
          for (let y = 0; y < pic.h; y++) {
            const row = [...Array(pic.w).keys()].filter((x) => opaque(pic, y * pic.w + x));
            if (!row.length) continue;
            rows.push(y);
            // Solid from the side in: the face, then the cleft, nothing after.
            expect(row, `${biome} ${name} row ${y}`).toEqual([...row.keys()]);
            const face = row.filter((x) => hex(pic, y * pic.w + x) !== pal.stoneDark);
            const cleft = row.filter((x) => hex(pic, y * pic.w + x) === pal.stoneDark);
            expect(face, `${biome} ${name} row ${y}: the face against the side`).toEqual([...face.keys()]);
            expect(cleft.length, `${biome} ${name} row ${y}: the cleft`).toBe(upper - lower >= 3 ? 2 : 1);
            for (const x of face) {
              expect(pic.height[y * pic.w + x], `${biome} ${name} at ${x},${y}`).toBeCloseTo(standOf(upper) - R.step.fall * x, 5);
              expect(stone.has(hex(pic, y * pic.w + x)), `${biome} ${name} at ${x},${y}: the taller tile's stone`).toBe(true);
            }
            for (const x of cleft) expect(pic.height[y * pic.w + x], `${biome} ${name} at ${x},${y}`).toBeCloseTo(cleftOf(lower), 5);
          }
          // One run along the side, clear of its corners.
          expect(rows, `${biome} ${name}`).toEqual(rows.map((_, k) => rows[0]! + k));
          expect(rows[0]!, `${biome} ${name}`).toBeGreaterThanOrEqual(2);
          expect(rows.at(-1)!, `${biome} ${name}`).toBeLessThanOrEqual(TILE - 3);
          expect(rows.length, `${biome} ${name}`).toBeGreaterThanOrEqual(6);
        }
      }
    }
  });

  it('gives the face heights the light can shadow, and the cleft its dark in the picture’s own colour, so lit once (at off) it is still a dark line under the face', () => {
    const light = (p: LitPicture, i: number) => p.rgba[i * 4]! * 0.299 + p.rgba[i * 4 + 1]! * 0.587 + p.rgba[i * 4 + 2]! * 0.114;
    for (const biome of BIOME_IDS) {
      const look = LOOKS[biome][0]!;
      const pal = lookPalette(biome, look);
      for (const [name, pic] of stepsFor(biome, look)) {
        if (!name.startsWith('s')) continue;
        const once = pictureOnce(pic);
        let clefts = 0;
        for (let y = 0; y < pic.h; y++) {
          const row = [...Array(pic.w).keys()].map((x) => y * pic.w + x).filter((i) => opaque(pic, i));
          if (!row.length) continue;
          const face = row.filter((i) => hex(pic, i) !== pal.stoneDark);
          const cleft = row.filter((i) => hex(pic, i) === pal.stoneDark);
          expect(face.every((i) => pic.height[i]! > cleftOf(0)), `${biome} ${name} row ${y}: the face stands`).toBe(true);
          clefts += cleft.length;
          // Lit once by the fixed light, the cleft is darker than the face's top at the side.
          for (const i of cleft) {
            expect(light(once, i), `${biome} ${name} row ${y}`).toBeLessThan(light(once, row[0]!));
          }
        }
        expect(clefts, `${biome} ${name}`).toBeGreaterThan(5);
      }
    }
  });

  it('stands a band for a bigger step taller over the same lower tile, its face wider from three heights, and a band by its taller tile’s height alone', () => {
    const frames = stepsFor('temperate', LOOKS.temperate[0]!);
    const top = (name: string) => Math.max(...frames.get(name)!.height);
    const widest = (lower: number, upper: number) => Math.max(...[0, 1, 2].map((way) => {
      const pic = frames.get(`s${lower}${upper}.${way}`)!;
      return Math.max(...[...Array(pic.h).keys()].map((y) => [...Array(pic.w).keys()].filter((x) => opaque(pic, y * pic.w + x) && pic.height[y * pic.w + x]! > cleftOf(lower) + 1e-4).length));
    }));
    for (let lower = 0; lower < R.levels.length; lower++) {
      for (let upper = lower + R.step.least + 1; upper < R.levels.length; upper++) {
        for (const way of [0, 1, 2]) expect(top(`s${lower}${upper}.${way}`), `${lower} under ${upper} against ${upper - 1}`).toBeGreaterThan(top(`s${lower}${upper - 1}.${way}`));
      }
    }
    for (const [lower, upper] of PAIRS) {
      expect(top(`s${lower}${upper}.0`), `${lower} under ${upper}`).toBeCloseTo(standOf(upper), 5);
      expect(widest(lower, upper), `${lower} under ${upper}`).toBe(upper - lower >= 3 ? 3 : 2);
    }
  });

  it('keeps a look’s bands on a sheet of their own, every look’s whole and none empty, the same bytes made twice, made by the pilot with the look’s other rock when a battle first needs it, lit once at off', async () => {
    const names = PAIRS.flatMap(([l, u]) => [0, 1, 2].flatMap((w) => [`s${l}${u}.${w}`, `t${l}${u}.${w}`])).sort();
    vi.resetModules();
    const fresh = (await import('../../src/render/lit/terrain/rock')).stepsFor;
    for (const biome of BIOME_IDS) {
      for (const look of LOOKS[biome]) {
        const frames = stepsFor(biome, look);
        expect([...frames.keys()].sort(), `${biome} ${look.id}`).toEqual(names);
        for (const [name, pic] of frames) {
          expect([...pic.rgba].some((v, i) => i % 4 === 3 && v > 0), `${biome} ${look.id} ${name}`).toBe(true);
          expect(bytes(fresh(biome, look).get(name)!), `${biome} ${look.id} ${name}`).toBe(bytes(pic));
        }
      }
    }
    // The pilot: a sheet for each look whose terrain sheets a battle has made, beside its other boulders; none for the rest.
    for (const quality of ['full', 'off'] as const) {
      await at(quality);
      const s = stage();
      const [summer, sand] = [LOOKS.temperate.find((l) => l.id === 'summer')!, LOOKS.desert[0]!];
      s.sheets('temperate', summer);
      s.sheets('desert', sand);
      pilot.swap(s.manager);
      for (const [biome, look] of [
        ['temperate', summer],
        ['desert', sand],
      ] as const) {
        const tex = s.textures.get(stepSheet(`${biome}_${look.id}`))!;
        expect(s.textures.has(`lit_rocks_${biome}_${look.id}`), `${quality} ${biome}`).toBe(true);
        expect([...tex.frames.keys()].sort(), `${quality} ${biome}`).toEqual(names);
        for (const [name, frame] of tex.frames) {
          const pic = stepsFor(biome, look).get(name)!;
          // What stands there is the band's heights; what is shown, the band itself with the light worked, lit once at off.
          expect(bytes(pilot.heightsOf(frame as unknown as Phaser.Textures.Frame)!.pic), `${quality} ${name}`).toBe(bytes(pic));
          expect([...tex.put.get(`${frame.cutX},${frame.cutY}`)!], `${quality} ${name}`).toEqual([...(quality === 'off' ? pictureOnce(pic) : pic).rgba]);
        }
      }
      expect([...s.textures.keys()].filter((k) => k.startsWith('lit_steps_')).sort(), quality).toEqual([stepSheet('desert_' + sand.id), stepSheet('temperate_summer')].sort());
    }
  });

  it('lays a band a little over the boulders: over the rock tiles’ pictures, under what the boulders were already under', async () => {
    await at('full');
    const t = field(6, 'arctic', 'pass');
    const b = battle(t);
    frameAt(b, t, 5 * TILE * 16);
    const bands = bandsOf(b.live);
    const boulders = [...b.live].filter((i) => i.name?.startsWith('boulder'));
    expect(bands.length).toBeGreaterThan(10);
    expect(boulders.length).toBeGreaterThan(50);
    const boulder = Math.max(...boulders.map((i) => i.depth), ...[...b.live].filter((i) => i.key.startsWith('tiles_')).map((i) => i.depth));
    for (const { img } of bands) {
      expect(img.depth).toBe(0.55);
      expect(img.depth).toBeGreaterThan(boulder);
      // The lowest thing over the boulders: the traffic under way (render/views/civilianView.ts, 0.6); units and the hull stand higher still.
      expect(img.depth).toBeLessThan(0.6);
    }
  });

  // ── When a band goes ─────────────────────────────────────────────────────────────────────────────────────────────

  it('lets a band go when either tile of its pair is crumbled or flattened, with the destroyed tile’s other bands, and no other band', async () => {
    await at('full');
    const t = field(5, 'temperate', 'pass');
    const b = battle(t);
    const left = 12 * TILE * 16;
    frameAt(b, t, left);
    const [c0, c1] = viewCols(left);
    /** The bands a tile is one of the pair of: its own (it is the lower), and those of the tiles beside it it stands two over. */
    const pairOf = (col: number, row: number) => bandsOf(b.live).filter((x) => (x.col === col && x.row === row) || SIDES.some(([side, dc, dr]) => x.col + dc === col && x.row + dr === row && x.side === side));
    // Well inside the view: a tile that is the taller of a band beside it, and another, clear of it, with bands of its own (two, where one has).
    const inside = (x: { col: number }) => x.col >= c0 + 3 && x.col <= c1 - 3;
    const bands = bandsOf(b.live).filter(inside);
    const taller = bands.map((x) => SIDES.find(([side]) => side === x.side)!).map(([, dc, dr], k) => [bands[k]!.col + dc, bands[k]!.row + dr] as const);
    const a = taller.find(([col, row]) => standing(t, col, row) && col >= c0 + 3 && col <= c1 - 3)!;
    expect(a, 'a tile a band lies at the foot of').toBeDefined();
    const own = (x: { col: number; row: number }) => bands.filter((y) => y.col === x.col && y.row === x.row).length;
    const clear = bands.filter((x) => Math.abs(x.col - a[0]) + Math.abs(x.row - a[1]) > 2).sort((x, y) => own(y) - own(x));
    const c = clear[0]!;
    expect(c, 'a second tile with a band of its own').toBeDefined();
    const events: SimEvent[] = [];
    const destroyAndCheck = (col: number, row: number, how: 'crumble' | 'smash') => {
      const gone = new Set(pairOf(col, row).map((x) => x.img));
      expect(gone.size, `${col},${row}`).toBeGreaterThan(0);
      const kept = bandsOf(b.live).filter((x) => !gone.has(x.img)).map(said).sort();
      if (how === 'crumble') t.crumble(col, row, events);
      else t.smash(col, row, events);
      expect(t.tile(col, row)!.state, `${col},${row}`).toBe(how === 'crumble' ? 'destroyed' : 'flattened');
      frameAt(b, t, left);
      for (const img of gone) expect(b.live.has(img), `${how} ${col},${row}: ${img.name} gone`).toBe(false);
      // Every other band is laid as it was: the same place, side, and picture.
      expect(bandsOf(b.live).map(said).sort(), `${how} ${col},${row}`).toEqual(kept);
      expect(laid(b.live)).toEqual(owed(t, left));
    };
    destroyAndCheck(a[0], a[1], 'crumble');
    destroyAndCheck(c.col, c.row, 'smash');
    expect(own(c), 'the flattened tile had two bands of its own').toBeGreaterThanOrEqual(2);
    // Rubble driven flat stays without bands.
    const before = bandsOf(b.live).map(said).sort();
    t.crush(a[0], a[1], events);
    expect(t.tile(a[0], a[1])!.state).toBe('flattened');
    frameAt(b, t, left);
    expect(bandsOf(b.live).map(said).sort()).toEqual(before);
  });

  it('lets a band go with its column as the field passes: over a long drive every band held is in view, so their number stays bounded', async () => {
    await at('full');
    const t = field(9, 'desert', 'pass');
    const b = battle(t);
    let [most, frames] = [0, 0];
    const half: number[] = [0, 0];
    const END = 60 * TILE * 16;
    for (let left = 0; left <= END; left += 4 * TILE) {
      frameAt(b, t, left);
      const [c0, c1] = viewCols(left);
      const bands = bandsOf(b.live);
      for (const x of bands) expect(x.col >= c0 && x.col <= c1, `at ${left}: a band at column ${x.col}, the view ${c0} to ${c1}`).toBe(true);
      most = Math.max(most, bands.length);
      half[left < END / 2 ? 0 : 1] = Math.max(half[left < END / 2 ? 0 : 1]!, bands.length);
      frames++;
    }
    expect(frames).toBeGreaterThan(200);
    expect(most).toBeGreaterThan(10);
    // No more held far up the field than near its start.
    expect(half[1]!).toBeLessThanOrEqual(2 * half[0]!);
    // And none of the bands of a frame left behind is still drawn: every image of the view is in its columns.
    const [c0] = viewCols(END);
    expect([...b.live].filter((i) => !i.key.startsWith('ground_') && -Math.floor(i.y / TILE) - 1 < c0).length).toBe(0);
  });
});
