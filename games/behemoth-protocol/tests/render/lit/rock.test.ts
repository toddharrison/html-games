import Phaser from 'phaser';
import { describe, expect, it, vi } from 'vitest';
import { BIOME_IDS } from '../../../src/content/biomes';
import { hashSeed } from '../../../src/sim/rng';
import { lightQuality, startLight } from '../../../src/render/light/lightSwitch';
import { LightPilot } from '../../../src/render/light/pilot';
import { LIT_ROCKS, litSheet, makeLitSet, makeLitSheet, MIDDLE, OUTCROP, rockChoice, rockFrame, rocksFor, rockSheet, type LitPicture } from '../../../src/render/lit';
import { HEIGHTS } from '../../../src/render/lit/heights';
import { hashOf } from '../../../src/render/lit/old';
import { FAMILY, SMALLEST_FACE, TONE_STEP } from '../../../src/render/lit/terrain/rock';
import { LOOKS, lookPalette, type Look } from '../../../src/render/looks';
import { GroundPainter } from '../../../src/render/views/ground';
import { levelTop } from '../../../src/render/views/rockHeights';
import { CLUMP, TILE } from '../../../src/render/views/tileFrames';

/** Rock as lit pictures (render/lit/terrain/rock.ts): the boulders an outcrop is laid from at every height, their rubble and gravel, and how the light pilot hands the boulders out. */

// The old art's measurements live beside its Phaser code; nothing here draws.
vi.mock('phaser', () => ({ default: { Textures: { CanvasTexture: class {} }, BlendModes: { ADD: 1 }, TintModes: { FILL: 1, MULTIPLY: 0 }, Scene: class {} } }));

const R = HEIGHTS.rock;
const LOOKED = BIOME_IDS.flatMap((biome) => LOOKS[biome].map((look) => ({ biome, look, sheet: `${biome}_${look.id}` })));
const rocks = makeLitSet().get(LIT_ROCKS)!;
const LEVELS = R.levels.map((_, level) => level);
/** A look's boulders at a height (the middle one's on `LIT_ROCKS`, the others made for a battle in the look), in order. */
function boulders(sheet: string, level = MIDDLE): LitPicture[] {
  const { biome, look } = LOOKED.find((l) => l.sheet === sheet)!;
  return Array.from({ length: OUTCROP }, (_, n) => (level === MIDDLE ? rocks.get(rockFrame(sheet, n)) : rocksFor(biome, look).get(`${level}.${n}`))!);
}
const hex = (pic: LitPicture, i: number) => `#${[0, 1, 2].map((c) => pic.rgba[i * 4 + c]!.toString(16).padStart(2, '0')).join('')}`;
const opaque = (pic: LitPicture, i: number) => pic.rgba[i * 4 + 3]! > 0;
/** Each look's boulders at each height, and the colours of its seams, its snow, and its moss. */
const EVERY = LOOKED.flatMap(({ biome, look, sheet }) => LEVELS.map((level) => ({ biome, look, sheet: `${sheet} at ${level}`, level, pal: lookPalette(biome, look), pics: boulders(sheet, level) })));
const bytes = (p: LitPicture) => hashOf(`${p.w}x${p.h}`, p.rgba, p.height, p.under);
const rgb = (c: string) => [1, 3, 5].map((k) => parseInt(c.slice(k, k + 2), 16));
/** The stone's own tone at a height: blended toward its light tone above the middle height, its dark one below. */
const stoneAt = (pal: ReturnType<typeof lookPalette>, level: number) => {
  const t = TONE_STEP * (level - MIDDLE);
  const [p, q] = [rgb(pal.stone), rgb(t > 0 ? pal.stoneHi : pal.stoneDark)];
  return `#${p.map((v, c) => Math.round(v + (q[c]! - v) * Math.abs(t)).toString(16).padStart(2, '0')).join('')}`;
};
/** How light a colour is (0 to 255). */
const lightness = (c: string) => rgb(c).reduce((a, v, k) => a + v * [0.299, 0.587, 0.114][k]!, 0);

/**
 * A boulder's flat faces, read from its heights alone: a plane is taken from every pixel whose
 * neighbours on either side, across and down, lie in line with it (a pixel inside a face, clear of
 * its edges), and every other pixel is put on a plane it lies on. Seam pixels (the stone's dark
 * tone, cut into the height) are left out. `left`: pixels on no plane (a sliver too thin to have a
 * pixel inside it).
 */
function facesOf(pic: LitPicture, seam: string): { sizes: number[]; left: number } {
  const W = pic.w;
  const z = (x: number, y: number) => pic.height[y * W + x]!;
  const stone = (x: number, y: number) => x >= 0 && y >= 0 && x < W && y < pic.h && opaque(pic, y * W + x) && hex(pic, y * W + x) !== seam;
  const planes: { gx: number; gy: number; c: number; n: number }[] = [];
  const near = 2e-3;
  for (let y = 1; y < pic.h - 1; y++) {
    for (let x = 1; x < W - 1; x++) {
      if (![stone(x, y), stone(x - 1, y), stone(x + 1, y), stone(x, y - 1), stone(x, y + 1)].every(Boolean)) continue;
      if (Math.abs(z(x - 1, y) + z(x + 1, y) - 2 * z(x, y)) > near || Math.abs(z(x, y - 1) + z(x, y + 1) - 2 * z(x, y)) > near) continue;
      const [gx, gy] = [z(x + 1, y) - z(x, y), z(x, y + 1) - z(x, y)];
      const c = z(x, y) - gx * x - gy * y;
      if (!planes.some((p) => Math.abs(p.gx - gx) < near && Math.abs(p.gy - gy) < near && Math.abs(p.c - c) < 0.05)) planes.push({ gx, gy, c, n: 0 });
    }
  }
  let left = 0;
  for (let y = 0; y < pic.h; y++) {
    for (let x = 0; x < W; x++) {
      if (!stone(x, y)) continue;
      const p = planes.find((q) => Math.abs(q.gx * x + q.gy * y + q.c - z(x, y)) < 5 * near);
      if (p) p.n++;
      else left++;
    }
  }
  return { sizes: planes.map((p) => p.n), left };
}

describe('rock as lit pictures', { timeout: 60_000 }, () => {
  it('has nothing left pending, and in every biome and look its boulders, the rubble, and the gravel, the old two rock frames being its first two boulders', () => {
    expect(FAMILY.pending).toEqual([]);
    for (const { look, biome, sheet, pics } of EVERY.filter(({ level }) => level === MIDDLE)) {
      const lit = litSheet(biome, look);
      expect(pics.every(Boolean), sheet).toBe(true);
      expect(bytes(lit.clumps.get('boulder0')!), sheet).toBe(bytes(pics[0]!));
      expect(bytes(lit.clumps.get('boulder1')!), sheet).toBe(bytes(pics[1]!));
      for (const name of ['rock_base', 'rock_rubble']) expect(lit.tiles.get(name), `${sheet} ${name}`).toBeDefined();
    }
    expect(rocks.size).toBe(LOOKED.length * OUTCROP);
    // Every other height, a look's own, made for a battle in it.
    for (const { biome, look, sheet } of LOOKED) expect([...rocksFor(biome, look).keys()], sheet).toEqual(LEVELS.filter((l) => l !== MIDDLE).flatMap((l) => Array.from({ length: OUTCROP }, (_, n) => `${l}.${n}`)));
  });

  it(`builds each boulder of a few big flat faces and no small one (a face is small under ${SMALLEST_FACE} pixels, seams not counted)`, () => {
    // The build is the same in every look; each biome's first look is enough, at every height.
    for (const { sheet, pal, pics } of EVERY.filter(({ biome, look }) => look === LOOKS[biome][0])) {
      for (const [n, pic] of pics.entries()) {
        const { sizes, left } = facesOf(pic, pal.stoneDark);
        // Every pixel lies on a face: no sliver too thin to have a pixel inside it.
        expect(left, `${sheet} ${n}: pixels on no face`).toBe(0);
        expect(Math.min(...sizes), `${sheet} ${n}: its smallest face`).toBeGreaterThanOrEqual(SMALLEST_FACE);
        // Big ones: half the stone or more lies on faces of 20 pixels or more (a sixth of a block or more).
        expect(sizes.filter((s) => s >= 20).reduce((a, s) => a + s, 0) / sizes.reduce((a, s) => a + s, 0), `${sheet} ${n}: share of the stone on faces of 20 px or more`).toBeGreaterThanOrEqual(0.5);
      }
    }
  });

  it('changes height evenly along a face, meets the next face with no step, and stands at its height, solid, and off the picture’s edge', () => {
    for (const level of LEVELS) {
    const { foot, rise } = R.levels[level]!;
    for (const [n, pic] of boulders('temperate_spring', level).entries()) {
      const z = (x: number, y: number) => pic.height[y * CLUMP + x]!;
      let [low, high] = [Infinity, 0];
      for (let y = 0; y < CLUMP; y++) {
        for (let x = 0; x < CLUMP; x++) {
          const i = y * CLUMP + x;
          if (!opaque(pic, i)) continue;
          [low, high] = [Math.min(low, z(x, y)), Math.max(high, z(x, y))];
          // Off the picture's edge, so tiles join along the blocks' own edges and never the square's.
          expect(x > 0 && y > 0 && x < CLUMP - 1 && y < CLUMP - 1, `boulder ${n} at ${x},${y}`).toBe(true);
          // Neighbours on the stone: never further apart than the steepest side and a seam's cut.
          for (const [dx, dy] of [
            [1, 0],
            [0, 1],
          ] as const)
            if (opaque(pic, i + dx + dy * CLUMP)) expect(Math.abs(z(x + dx, y + dy) - z(x, y)), `${level} boulder ${n} at ${x},${y}`).toBeLessThanOrEqual(rise * R.slope[1] + R.seam + 1e-4);
        }
      }
      // Massive at its height: its foot over the ground (a seam cut into it at the least), nowhere over its level's top; the middle one nowhere five pixels up.
      expect(low, `${level} boulder ${n}`).toBeGreaterThanOrEqual(foot - R.seam - 1e-4);
      expect(high, `${level} boulder ${n}`).toBeLessThanOrEqual(levelTop(level) + 1e-4);
      if (level === MIDDLE) expect(high, `boulder ${n}`).toBeLessThan(5);
      expect(pic.under, `boulder ${n}`).toBeUndefined();
      // It covers most of its tile and reaches past the tile's square on every side.
      const t0 = (CLUMP - TILE) / 2;
      const rows = [...Array(CLUMP).keys()];
      const covered = rows
        .slice(t0, t0 + TILE)
        .flatMap((y) => rows.slice(t0, t0 + TILE).map((x) => opaque(pic, y * CLUMP + x)))
        .filter(Boolean).length;
      expect(covered / (TILE * TILE), `boulder ${n}`).toBeGreaterThan(0.7);
      const reach = (x: number, y: number) => rows.some((k) => opaque(pic, y < 0 ? k * CLUMP + x : x < 0 ? y * CLUMP + k : -1));
      expect(
        [rows.slice(0, t0).some((x) => reach(x, -1)), rows.slice(t0 + TILE).some((x) => reach(x, -1)), rows.slice(0, t0).some((y) => reach(-1, y)), rows.slice(t0 + TILE).some((y) => reach(-1, y))],
        `boulder ${n}`,
      ).toEqual([true, true, true, true]);
    }
    }
  });

  it('keeps the lowest boulder a hard-edged rock: its whole outline stands up off the ground, and the scree is heaped round its tile', () => {
    for (const { sheet, pics } of EVERY.filter(({ level }) => level === 0)) {
      for (const [n, pic] of pics.entries()) {
        for (let i = 0; i < CLUMP * CLUMP; i++) {
          if (!opaque(pic, i)) continue;
          // Solid colour to its edge, not faded.
          expect(pic.rgba[i * 4 + 3], `${sheet} ${n}`).toBe(255);
          const [x, y] = [i % CLUMP, Math.floor(i / CLUMP)];
          const edge = [i + 1, i - 1, i + CLUMP, i - CLUMP].some((j) => !opaque(pic, j)) || x === 0 || y === 0;
          if (edge) expect(pic.height[i], `${sheet} ${n} at ${x},${y}`).toBeGreaterThanOrEqual(R.levels[0]!.foot - 1e-4);
        }
      }
    }
    // The ground painter heaps scree round every rock tile, whatever height it is drawn at (it reads none): open ground, and a tile of rock in it.
    const look = LOOKS.temperate[0]!;
    const src = { seed: 3, rows: 21, tile: (col: number, row: number) => (row < 0 || row >= 21 ? undefined : { mat: col === 8 && row === 10 ? ('rock' as const) : ('ground' as const), state: 'intact' as const, hp: 1, variant: 0 }) };
    const p = new GroundPainter(src, look, lookPalette('temperate', look), 0, 16, TILE, { lit: true });
    for (let c = 0; c < 16; c++) p.paintColumn(c);
    // Screen pixels: x across the field (sim rows), y down the screen (column 15 at the top).
    const z = (x: number, y: number) => p.heights![y * p.width + x]!;
    const [x0, y0] = [10 * TILE, (16 - 1 - 8) * TILE];
    const foot = [z(x0 - 1, y0 + 8), z(x0 + TILE, y0 + 8), z(x0 + 8, y0 - 1), z(x0 + 8, y0 + TILE)];
    const open = z(2 * TILE, 2 * TILE);
    for (const h of foot) expect(h - open).toBeGreaterThan(HEIGHTS.fringeRise.scree / 2);
  });

  it('shows a taller boulder its height in its colours too: more ledges along its sides', () => {
    for (const { biome, look, sheet } of LOOKED) {
      const pal = lookPalette(biome, look);
      const seams = (level: number) => boulders(sheet, level).reduce((a, pic) => a + [...Array(CLUMP * CLUMP).keys()].filter((i) => opaque(pic, i) && hex(pic, i) === pal.stoneDark).length, 0);
      const counts = LEVELS.map(seams);
      // No ledge up to the middle height (its beds lie higher); then more at each height up.
      expect(new Set(counts.slice(0, MIDDLE + 1)).size, sheet).toBe(1);
      for (let l = MIDDLE + 1; l < counts.length; l++) expect(counts[l]!, `${sheet} at ${l}`).toBeGreaterThan(counts[l - 1]!);
    }
  });

  it('draws the same stone lighter the higher it stands: its blocks lighter at each height up, the lowest and the tallest well apart', () => {
    for (const { biome, look, sheet } of LOOKED) {
      const pal = lookPalette(biome, look);
      // The blocks' mean lightness at each height: snow, moss, seams, and flecks left out.
      const mean = LEVELS.map((level) => {
        let [sum, n] = [0, 0];
        for (const pic of boulders(sheet, level)) {
          for (let i = 0; i < CLUMP * CLUMP; i++) {
            if (!opaque(pic, i) || [pal.stoneDark, pal.stoneHi, pal.grassLight, pal.grassDark].includes(hex(pic, i))) continue;
            [sum, n] = [sum + lightness(hex(pic, i)), n + 1];
          }
        }
        return sum / n;
      });
      for (let l = 1; l < mean.length; l++) expect(mean[l]!, `${sheet} at ${l}`).toBeGreaterThan(mean[l - 1]!);
      expect(mean.at(-1)! - mean[0]!, sheet).toBeGreaterThan(25);
    }
  });

  it('keeps its pattern in its colours, whatever the light: three or more blocks in the stone’s tones, its seams, and pale flecks', () => {
    for (const { sheet, pal, pics, level } of EVERY) {
      for (const [n, pic] of pics.entries()) {
        const count = new Map<string, number>();
        let all = 0;
        for (let i = 0; i < CLUMP * CLUMP; i++) {
          if (!opaque(pic, i)) continue;
          all++;
          count.set(hex(pic, i), (count.get(hex(pic, i)) ?? 0) + 1);
        }
        const share = (c: string) => (count.get(c) ?? 0) / all;
        // The blocks: the stone's own tone at its height and the others it is mixed to (no snow, moss, seam, or fleck), three of them, each a fair share.
        const blocks = [...count.keys()].filter((c) => ![pal.stoneDark, pal.stoneHi, pal.grassLight, pal.grassDark].includes(c) && share(c) > 0.08);
        expect(blocks.length, `${sheet} ${n}`).toBe(3);
        expect(blocks, `${sheet} ${n}`).toContain(stoneAt(pal, level));
        expect(share(pal.stoneDark), `${sheet} ${n}: seams`).toBeGreaterThan(0.08);
        expect(count.get(pal.stoneHi) ?? 0, `${sheet} ${n}: flecks`).toBeGreaterThanOrEqual(3);
      }
    }
  });

  it('lays snow on the arctic’s boulders, and moss in every other biome’s', () => {
    for (const { biome, sheet, pal, pics } of EVERY) {
      for (const [n, pic] of pics.entries()) {
        const has = (c: string) => [...Array(CLUMP * CLUMP).keys()].filter((i) => opaque(pic, i) && hex(pic, i) === c).length;
        if (biome === 'arctic') {
          expect(has(pal.grassLight), `${sheet} ${n}: snow`).toBeGreaterThanOrEqual(8);
          expect(has(pal.grassDark), `${sheet} ${n}: moss`).toBe(0);
        } else {
          expect(has(pal.grassDark), `${sheet} ${n}: moss`).toBeGreaterThanOrEqual(2);
          expect(has(pal.grassLight), `${sheet} ${n}: snow`).toBe(0);
        }
      }
    }
  });

  it('makes every boulder of a look unlike every other, and the rubble a heap of low chunks over level earth', () => {
    for (const { sheet, pics } of EVERY) {
      expect(new Set(pics.map((p) => hashOf('', p.height))).size, sheet).toBe(OUTCROP);
      expect(new Set(pics.map(bytes)).size, sheet).toBe(OUTCROP);
    }
    for (const { biome, look, sheet } of LOOKED) {
      const { tiles } = litSheet(biome, look);
      const rubble = tiles.get('rock_rubble')!;
      const chunks = [...rubble.height].filter((h) => h > 0);
      expect(chunks.length, sheet).toBeGreaterThan(30);
      expect(Math.max(...chunks), sheet).toBeLessThanOrEqual(R.chunk[1]);
      expect(rubble.height.filter((h) => h === 0).length, sheet).toBeGreaterThan(80);
      // The gravel between the boulders is level: a tile's square never shows as an edge under a low sun.
      expect(
        tiles.get('rock_base')!.height.every((h) => h === 0),
        sheet,
      ).toBe(true);
    }
  });

  it('is the same bytes made twice', async () => {
    const again = makeLitSet().get(LIT_ROCKS)!;
    expect([...again.keys()]).toEqual([...rocks.keys()]);
    for (const [frame, pic] of rocks) expect(bytes(again.get(frame)!), frame).toBe(bytes(pic));
    // A look's other heights, made afresh by a fresh copy of the family.
    vi.resetModules();
    const fresh = (await import('../../../src/render/lit/terrain/rock')).rocksFor;
    for (const { biome, look, sheet } of LOOKED.slice(0, 4)) for (const [frame, pic] of rocksFor(biome, look)) expect(bytes(fresh(biome, look).get(frame)!), `${sheet} ${frame}`).toBe(bytes(pic));
    for (const { biome, look } of LOOKED.slice(0, 4)) {
      const [first, second] = [litSheet(biome, look), makeLitSheet(biome, look as Look)];
      for (const part of ['tiles', 'clumps'] as const)
        for (const [name, pic] of first[part])
          if (FAMILY.sheets!(biome, look, lookPalette(biome, look))[part]?.has(name)) expect(bytes(second[part].get(name)!), `${biome} ${look.id} ${name}`).toBe(bytes(pic));
    }
  });

  /** A canvas texture as far as the pilot reads one: its frames by name, and what was put on it. */
  class Texture extends (Phaser.Textures.CanvasTexture as unknown as new () => object) {
    /** By name as Phaser keeps them: a numbered frame answers to its number and to its digits alike. */
    readonly frames = new Map<string, { name: string | number; cutX: number; cutY: number; cutWidth: number; cutHeight: number; texture: Texture }>();
    puts = 0;
    constructor(readonly key: string) {
      super();
    }
    add(name: string | number, _source: number, x: number, y: number, w: number, h: number) {
      const frame = { name, cutX: x, cutY: y, cutWidth: w, cutHeight: h, texture: this };
      this.frames.set(String(name), frame);
      return frame;
    }
    has = (name: string | number) => this.frames.has(String(name));
    get = (name: string | number) => this.frames.get(String(name))!;
    getContext = () => ({ putImageData: () => this.puts++ });
    refresh = () => this;
  }

  /** A battle's textures as the pilot finds them: the sheets made so far, and the pilot's own. */
  function scene() {
    vi.stubGlobal('ImageData', class {});
    const made = new Map<string, Texture>();
    const sheet = (key: string, frames: [name: string | number, w: number, h: number][]) => {
      const tex = new Texture(key);
      frames.forEach(([name, w, h], i) => tex.add(name, 0, i * 32, 0, w, h));
      made.set(key, tex);
      return tex;
    };
    const textures = { exists: (key: string) => made.has(key), get: (key: string) => made.get(key)!, createCanvas: (key: string) => sheet(key, []) } as unknown as Phaser.Textures.TextureManager;
    return { made, sheet, textures, pilot: new LightPilot({} as HTMLCanvasElement, {} as never, 'soft') };
  }

  /** A rock tile's overlay image where the terrain puts it (render/views/terrainView.ts `makeOverlay`: its jitter and flip), and what `vary` sets it to. */
  function tile(tex: Texture, name: string | number, col: number, row: number) {
    const h = hashSeed(col, row, 0xc1);
    const half = Math.floor(CLUMP / 2);
    const o = {
      type: 'Image',
      x: Math.round((row + 0.5) * TILE) - half + ((h & 3) - 2),
      y: Math.round(-(col + 0.5) * TILE) - half + (((h >> 2) & 3) - 2),
      rotation: 0,
      scaleX: 1,
      scaleY: 1,
      frame: tex.get(name) as unknown as Phaser.Textures.Frame,
      flipX: ((h >> 4) & 1) === 1,
      set: null as null | [string, string],
      flipY: false,
    };
    return Object.assign(o, { setTexture: (key: string, frame: string) => (o.set = [key, frame]), setFlipY: (flip: boolean) => (o.flipY = flip) });
  }

  it('the pilot lays the lit frames over whichever sheets a battle has made, in any biome and look, and the boulders on a sheet of their own', () => {
    const { made, sheet, textures, pilot } = scene();
    // A summer battle's overlay sheet (two rocks, a wood, a frame no family draws), a desert's, and a boot sheet with numbered frames.
    const summer = sheet('clumps_temperate_summer', [
      ['boulder0', 22, 22],
      ['boulder1', 22, 22],
      ['clump0', 22, 22],
      ['nobodys0', 22, 22],
    ]);
    const desert = sheet('clumps_desert_paleSand', [['boulder0', 22, 22]]);
    const tread = sheet('bh_tread', [
      [0, 64, 11],
      [1, 64, 11],
      [2, 64, 11],
      [3, 64, 11],
    ]);
    const stands = (tex: Texture, name: string | number) => pilot.heightsOf(tex.get(name) as unknown as Phaser.Textures.Frame);
    pilot.swap(textures);
    expect(summer.puts).toBe(3);
    expect(stands(summer, 'boulder0')?.pic).toBe(
      litSheet(
        'temperate',
        LOOKS.temperate.find((l) => l.id === 'summer')!,
      ).clumps.get('boulder0'),
    );
    expect(stands(summer, 'nobodys0')).toBeUndefined();
    expect(desert.puts).toBe(1);
    expect(stands(desert, 'boulder0')?.pic).toBe(litSheet('desert', LOOKS.desert[0]!).clumps.get('boulder0'));
    expect(tread.puts).toBe(4);
    // Done once: a second pass puts nothing more.
    pilot.swap(textures);
    expect(summer.puts + desert.puts + tread.puts).toBe(8);
    // The boulders' own sheet: every look's, one frame each, every one standing.
    const own = made.get(LIT_ROCKS)!;
    expect(own.frames.size).toBe(LOOKED.length * OUTCROP);
    for (const [name] of own.frames) expect(bytes(stands(own, name)!.pic), name).toBe(bytes(rocks.get(name)!));
    // The other heights: a sheet for each look whose terrain sheets a battle has made, and none for the rest.
    for (const [sheet, biome, look] of [
      ['temperate_summer', 'temperate', LOOKS.temperate.find((l) => l.id === 'summer')!],
      ['desert_paleSand', 'desert', LOOKS.desert[0]!],
    ] as const) {
      const theirs = made.get(rockSheet(sheet))!;
      expect(theirs.frames.size, sheet).toBe((R.levels.length - 1) * OUTCROP);
      for (const [name] of theirs.frames) expect(bytes(stands(theirs, name)!.pic), `${sheet} ${name}`).toBe(bytes(rocksFor(biome, look).get(name)!));
    }
    expect(made.has(rockSheet('arctic_thaw'))).toBe(false);
    vi.unstubAllGlobals();
  });

  /** A wide outcrop, its columns up the field and rows across it, the old two frames as the terrain hands them out, each given its picture at `level` of it: what each tile was set to, and which ways up. */
  function outcrop(pilot: LightPilot, tex: Texture, level: (col: number, row: number) => number) {
    const laid = new Map<string, [string, string]>();
    const turned = new Set<boolean>();
    for (let col = -3; col < 9; col++) {
      for (let row = 0; row < 12; row++) {
        const o = tile(tex, (col + row) % 2 ? 'boulder0' : 'boulder1', col, row);
        pilot.vary(o, level(col, row));
        laid.set(`${col},${row}`, o.set!);
        turned.add(o.flipY);
      }
    }
    return { laid, turned };
  }

  it('the pilot lays an outcrop at each height from every one of its look’s boulders there, no tile the same as any of its eight neighbours, and leaves what is no rock alone', () => {
    const { sheet, textures, pilot } = scene();
    const summer = sheet('clumps_temperate_summer', [
      ['boulder0', 22, 22],
      ['boulder1', 22, 22],
      ['clump0', 22, 22],
    ]);
    const arctic = sheet('clumps_arctic_thaw', [
      ['boulder0', 22, 22],
      ['boulder1', 22, 22],
    ]);
    const tread = sheet('bh_tread', [[2, 64, 11]]);
    pilot.swap(textures);
    for (const [tex, look] of [
      [summer, 'temperate_summer'],
      [arctic, 'arctic_thaw'],
    ] as const) {
      for (const level of LEVELS) {
        const { laid, turned } = outcrop(pilot, tex, () => level);
        const key = level === MIDDLE ? LIT_ROCKS : rockSheet(look);
        for (const [at, [k, frame]] of laid) {
          expect(k, `${look} at ${level}: ${at}`).toBe(key);
          expect(frame.startsWith(level === MIDDLE ? `${look}.` : `${level}.`), `${look} at ${level}: ${at}`).toBe(true);
          expect(textures.get(k).has(frame), `${look} at ${level}: ${at}`).toBe(true);
        }
        expect(new Set([...laid.values()].map(([, f]) => f)).size, `${look} at ${level}`).toBe(OUTCROP);
        for (const [at, [, frame]] of laid) {
          const [col, row] = at.split(',').map(Number) as [number, number];
          for (const [dc, dr] of [
            [1, 0],
            [0, 1],
            [1, 1],
            [1, -1],
          ]) {
            const next = laid.get(`${col + dc!},${row + dr!}`)?.[1];
            if (next) expect(next, `${look} at ${level}: ${at} and its neighbour ${col + dc!},${row + dr!}`).not.toBe(frame);
          }
        }
        // Its boulders lie both ways up.
        expect([...turned].sort(), `${look} at ${level}`).toEqual([false, true]);
      }
    }
    // The middle height is the boulders as they were handed out before there were heights, and the one a frame's build gives a boulder it finds still on the old frame.
    const before = tile(summer, 'boulder0', 4, 7);
    pilot.vary(before);
    const h = hashSeed(7, -5, 0x70c);
    expect(before.set).toEqual([LIT_ROCKS, rockFrame('temperate_summer', (((7 & 1) << 1) | (-5 & 1)) * 2 + (h % 2))]);
    // A wood, a numbered frame, and a rock already given its picture are left as they are.
    const varied = tile(summer, 'boulder0', 0, 0);
    pilot.vary(varied, 4);
    const again = Object.assign(varied, { frame: { name: varied.set![1], texture: { key: rockSheet('temperate_summer') } } as unknown as Phaser.Textures.Frame, set: null });
    for (const o of [tile(summer, 'clump0', 0, 0), tile(tread, 2, 0, 0), again]) {
      pilot.vary(o, 4);
      expect(o.set).toBeNull();
    }
    // Where the terrain's sheet still holds the old pictures (the pilot has not swapped them in yet), a rock keeps its old frame.
    const old = sheet('clumps_temperate_spring', [['boulder0', 22, 22]]);
    const unswapped = tile(old, 'boulder0', 0, 0);
    pilot.vary(unswapped, 4);
    expect(unswapped.set).toBeNull();
    vi.unstubAllGlobals();
  });

  it('gives a tile the same boulder at off as with the light worked', async () => {
    const level = (col: number, row: number) => (col * 3 + row * 5) % R.levels.length;
    // No page's pilot asked for the light: off, and the sheets hold the pictures lit once.
    const off = scene();
    const offSummer = off.sheet('clumps_temperate_summer', [
      ['boulder0', 22, 22],
      ['boulder1', 22, 22],
    ]);
    off.pilot.swap(off.textures);
    const atOff = outcrop(off.pilot, offSummer, level).laid;
    // The page's pilot, at full.
    const full = scene();
    const fullSummer = full.sheet('clumps_temperate_summer', [
      ['boulder0', 22, 22],
      ['boulder1', 22, 22],
    ]);
    await startLight('full', async () => ({ makeLight: () => full.pilot }));
    expect(lightQuality()).toBe('full');
    full.pilot.swap(full.textures);
    expect([...outcrop(full.pilot, fullSummer, level).laid]).toEqual([...atOff]);
    // The same choice as the family makes it, by the tile's place across and up the screen.
    for (const [at, chosen] of atOff) {
      const [col, row] = at.split(',').map(Number) as [number, number];
      const c = rockChoice('temperate_summer', row, -col - 1, level(col, row));
      expect(chosen, at).toEqual([c.key, c.frame]);
    }
    vi.unstubAllGlobals();
  });
});
