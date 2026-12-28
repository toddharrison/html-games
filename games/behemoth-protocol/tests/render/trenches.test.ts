import { afterEach, describe, expect, it, vi } from 'vitest';
import { BIOME_IDS } from '../../src/content/biomes';
import type { EnemyId } from '../../src/content/enemies';
import { TERRAIN_GEN } from '../../src/content/tuning';
import { capturePose, Interp } from '../../src/render/interp';
import { startLight } from '../../src/render/light/lightSwitch';
import type { LightPilot } from '../../src/render/light/pilot';
import { litSheet, type LitPicture } from '../../src/render/lit';
import { FAMILIES } from '../../src/render/lit/families';
import { HEIGHTS } from '../../src/render/lit/heights';
import { hashOf, oldPicture, oldSheets } from '../../src/render/lit/old';
import { FAMILY } from '../../src/render/lit/terrain/trenches';
import { LOOKS, lookPalette } from '../../src/render/looks';
import { rgbaOf } from '../../src/render/lit/picture';
import { paints } from '../../src/render/views/softEdges';
import { frameName, sheetFrameNames, TILE, tileFrame, TRENCH_VARIANTS, trenchPart, type Around } from '../../src/render/views/tileFrames';
import { UnitViews } from '../../src/render/views/unitViews';
import { spawnEnemy } from '../../src/sim/enemies';
import type { Enemy } from '../../src/sim/entities';
import { LINK } from '../../src/sim/terrain';
import { digTrench, inTrench } from '../../src/sim/trenches';
import { createWorld, type World } from '../../src/sim/world';

/**
 * The trench and troops in it, drawn (SPEC §4.5 "Trenches"): each trench tile's piece worked out
 * from the trench tiles round it (render/views/tileFrames.ts `trenchLinks`, `trenchPart`), the old
 * pictures on every biome's and look's sheet (render/oldPictures/tileArt.ts `trench`), the lit ones
 * with their heights (render/lit/terrain/trenches.ts), and troops standing in one drawn lower than the
 * same troops beside it (render/views/unitViews.ts).
 */

vi.mock('phaser', () => ({
  default: {
    Textures: { CanvasTexture: class {} },
    BlendModes: { ADD: 1 },
    TintModes: { FILL: 1, MULTIPLY: 0 },
    Scene: class {},
    Math: { Clamp: (v: number, min: number, max: number) => Math.max(min, Math.min(max, v)) },
  },
}));

const ROWS = 21;
const T = TERRAIN_GEN.tileSize;
const EVERY = BIOME_IDS.flatMap((biome) => LOOKS[biome].map((look) => ({ biome, look })));
const K = HEIGHTS.trench;

/** A field of open ground with nothing on it from column `from` on, its units gone and the hull's guns quiet. */
function field(seed = 3): World {
  const w = createWorld({ seed, frameWidth: 324, fieldRows: ROWS });
  w.encounter.off = true;
  w.behemoth.autoEnabled.fill(false);
  w.enemies = [];
  w.terrain.ensure(0, 40 * T * TERRAIN_GEN.chunkCols);
  for (let c = 0; c < 4 * TERRAIN_GEN.chunkCols; c++) for (let r = 0; r < ROWS; r++) Object.assign(w.terrain.tile(c, r)!, { mat: 'ground', state: 'intact', hp: 1, art: undefined, links: undefined, under: undefined, sunk: undefined });
  return w;
}

const around = (w: World, col: number, row: number): Around => ({ seed: w.terrain.seed, col, row, tile: (c, r) => w.terrain.tile(c, r) });
const frameAt = (w: World, col: number, row: number) => tileFrame(w.terrain.tile(col, row)!, 0, around(w, col, row));
const linksOf = (frame: string) => Number(frame.split('.')[1]);

describe('a trench, piece by piece', () => {
  it('gives every tile of a dug trench the piece for its place in the run, from the trench tiles round it: straight, a corner at each kink, an end at each end', () => {
    for (const seed of [3, 4, 5, 6]) {
      const w = field(seed);
      const col = 2 * TERRAIN_GEN.chunkCols;
      const tiles = digTrench(w.terrain, col, 1, ROWS - 2);
      const frames = tiles.map(([c, r]) => frameAt(w, c, r));
      const names = sheetFrameNames('temperate').tiles;
      for (const f of frames) expect(names.has(f), f).toBe(true);
      tiles.forEach(([c, r], i) => {
        const links = linksOf(frames[i]!);
        // Each link is a trench tile beside it, and each trench tile beside it is a link.
        const dug = (cc: number, rr: number) => tiles.some(([a, b]) => a === cc && b === rr);
        expect(!!(links & LINK.fwd), `${c},${r} ahead`).toBe(dug(c + 1, r));
        expect(!!(links & LINK.back), `${c},${r} behind`).toBe(dug(c - 1, r));
        expect(!!(links & LINK.left), `${c},${r} left`).toBe(dug(c, r - 1));
        expect(!!(links & LINK.right), `${c},${r} right`).toBe(dug(c, r + 1));
      });
      // Its two ends: a run in from one side only.
      expect([LINK.right, LINK.left]).toContain(linksOf(frames[0]!));
      expect([LINK.right, LINK.left]).toContain(linksOf(frames.at(-1)!));
      // A kink is two tiles side by side in a row: each a corner, one turning ahead, the other in from behind.
      const kinkRows = [...new Set(tiles.map(([, r]) => r))].filter((r) => tiles.filter(([, b]) => b === r).length === 2);
      expect(kinkRows.length, `seed ${seed}`).toBeGreaterThan(0);
      for (const r of kinkRows) {
        const [low, high] = tiles.filter(([, b]) => b === r).map(([c]) => c).sort((x, y) => x - y).map((c) => frameAt(w, c, r));
        expect(linksOf(low!) & LINK.fwd, `${low} turns ahead`).toBeTruthy();
        expect(linksOf(high!) & LINK.back, `${high} comes in from behind`).toBeTruthy();
        expect([linksOf(low!), linksOf(high!)].every((l) => l !== (LINK.left | LINK.right))).toBe(true);
      }
      // The stretches between are straight across.
      expect(frames.filter((f) => linksOf(f) === (LINK.left | LINK.right)).length).toBeGreaterThan(tiles.length / 2);
      // The same tiles give the same pieces, and a trench dug again in the same place is drawn the same.
      expect(tiles.map(([c, r]) => frameAt(w, c, r))).toEqual(frames);
      const again = field(seed);
      expect(digTrench(again.terrain, col, 1, ROWS - 2).map(([c, r]) => frameAt(again, c, r))).toEqual(frames);
    }
  });

  it('shows the painted ground under it, and with no place given is a short ditch alone', () => {
    expect(paints({ mat: 'trench', state: 'intact', hp: 0, variant: 0 })).toBe('ground');
    expect(tileFrame({ mat: 'trench', state: 'intact', hp: 0, variant: 2 }, 0)).toBe(frameName.trench(0, 2));
  });

  it('meets the next piece where it left off: a run across the field at the sides, a kink at the top and bottom, the ditch and the bank within a pixel either side of the join', () => {
    /** Along one edge of a piece, where its ditch (floor and walls) and its bank begin and end. */
    const edge = (links: number, v: number, side: 'right' | 'left' | 'top' | 'bottom') => {
      const parts = Array.from({ length: TILE }, (_, k) => {
        const [x, y] = side === 'left' ? [0, k] : side === 'right' ? [TILE - 1, k] : side === 'top' ? [k, 0] : [k, TILE - 1];
        return trenchPart(links, v, x, y, 0)?.part;
      });
      const span = (inside: (p: string | undefined) => boolean) => [parts.findIndex(inside), TILE - 1 - [...parts].reverse().findIndex(inside)];
      return [...span((p) => p === 'floor' || p === 'board' || p === 'gap' || p === 'face' || p === 'shade'), ...span((p) => p === 'crest' || p === 'slope' || p === 'bag' || p === 'seam')];
    };
    const near = (a: number[], b: number[]) => a.every((n, i) => n >= 0 && Math.abs(n - b[i]!) <= 1);
    for (let a = 0; a < TRENCH_VARIANTS; a++) {
      for (let b = 0; b < TRENCH_VARIANTS; b++) {
        const [out, into] = [edge(LINK.left | LINK.right, a, 'right'), edge(LINK.left | LINK.right, b, 'left')];
        expect(near(out, into), `${a} into ${b}: ${out} against ${into}`).toBe(true);
        // A kink: the lower tile turns ahead into the one over it, which comes in from behind. Its walls run straight up, with no bank beside them.
        const [up, from] = [edge(LINK.left | LINK.fwd, a, 'top'), edge(LINK.back | LINK.right, b, 'bottom')];
        expect(up.slice(0, 2)).toEqual(from.slice(0, 2));
      }
    }
  });
});

describe('the trench’s pictures', () => {
  it('are on every biome’s and look’s sheet, old and lit, packed after every frame there was', () => {
    for (const { biome, look } of EVERY) {
      const old = oldSheets(biome, look).tiles;
      const lit = litSheet(biome, look).tiles;
      const others = [...old.frames].filter(([name]) => !name.startsWith('tr.'));
      const lastOther = Math.max(...others.map(([, f]) => f.y * 10000 + f.x));
      for (let links = 0; links < 16; links++) {
        for (let v = 0; v < TRENCH_VARIANTS; v++) {
          const name = frameName.trench(links, v);
          const f = old.frames.get(name);
          expect(f, `${biome} ${look.id} ${name}`).toBeDefined();
          expect(f!.y * 10000 + f!.x, name).toBeGreaterThan(lastOther);
          expect(lit.get(name), `${biome} ${look.id} ${name}`).toBeDefined();
        }
      }
    }
    // One family draws them, and shows on the picture desk by itself as one of the families.
    expect(FAMILIES).toContain(FAMILY);
  });

  it('take their colours from the biome’s ground and the look: the spoil is its dirt, and no two biomes’ trenches are the same picture', () => {
    const name = frameName.trench(LINK.left | LINK.right, 0);
    const old = new Set<string>();
    const lit = new Set<string>();
    for (const biome of BIOME_IDS) {
      const look = LOOKS[biome][0]!;
      const pal = lookPalette(biome, look);
      const o = oldPicture(oldSheets(biome, look).tiles, name)!;
      const l = litSheet(biome, look).tiles.get(name)!;
      old.add(hashOf(o.rgba));
      lit.add(hashOf(l.rgba));
      const dirt = rgbaOf(pal.dirt);
      const has = (rgba: Uint8ClampedArray) => Array.from({ length: rgba.length / 4 }, (_, i) => i).some((i) => rgba[i * 4] === dirt[0] && rgba[i * 4 + 1] === dirt[1] && rgba[i * 4 + 2] === dirt[2]);
      expect(has(o.rgba), `${biome} old`).toBe(true);
      expect(has(l.rgba), `${biome} lit`).toBe(true);
    }
    expect(old.size).toBe(BIOME_IDS.length);
    expect(lit.size).toBe(BIOME_IDS.length);
  });

  it('the lit picture and the old one have the same pixels', () => {
    const look = LOOKS.desert[0]!;
    for (let links = 0; links < 16; links++) {
      for (let v = 0; v < TRENCH_VARIANTS; v++) {
        const name = frameName.trench(links, v);
        const [o, l] = [oldPicture(oldSheets('desert', look).tiles, name)!, litSheet('desert', look).tiles.get(name)!];
        for (let i = 0; i < TILE * TILE; i++) expect(o.rgba[i * 4 + 3]! > 0, `${name} ${i}`).toBe(l.rgba[i * 4 + 3]! > 0);
      }
    }
  });

  it('stand the bank over the ground on the side toward lower columns (down the screen), the ditch’s floor at the ground’s own level, nothing below it', () => {
    const tiles = FAMILY.sheets!('temperate', LOOKS.temperate[0]!, lookPalette('temperate', LOOKS.temperate[0]!)).tiles!;
    const z = (pic: LitPicture, x: number, y: number) => pic.height[y * TILE + x]!;
    for (let v = 0; v < TRENCH_VARIANTS; v++) {
      const pic = tiles.get(frameName.trench(LINK.left | LINK.right, v))!;
      expect(Math.min(...pic.height)).toBeGreaterThanOrEqual(0);
      expect(Math.max(...pic.height)).toBeCloseTo(v === 3 ? K.bags : K.crest, 1);
      for (let x = 0; x < TILE; x++) {
        // Down each column of pixels: the floor (dark, at 0, or a duckboard a hair over it), the crest below it on the screen, the parados lower above it.
        const parts = Array.from({ length: TILE }, (_, y) => trenchPart(LINK.left | LINK.right, v, x, y, 0)?.part);
        const floor = parts.indexOf('floor') >= 0 ? parts.indexOf('floor') : parts.indexOf('board') >= 0 ? parts.indexOf('board') : parts.indexOf('gap');
        expect(floor, `${v} column ${x} has a floor`).toBeGreaterThanOrEqual(0);
        const ys = Array.from({ length: TILE }, (_, y) => y);
        const high = ys.reduce((a, y) => (z(pic, x, y) > z(pic, x, a) ? y : a), 0);
        expect(high, `${v} column ${x}: the bank's crest lies behind the ditch`).toBeGreaterThan(floor);
        for (const y of ys) {
          const part = parts[y];
          if (part === 'floor') expect(z(pic, x, y)).toBe(0);
          if (y < floor) expect(z(pic, x, y), `${v} ${x},${y} ahead of the ditch`).toBeLessThanOrEqual(K.parados + 1e-6);
        }
      }
    }
  });
});

/** A picture in the scene that notes every call made on it. */
interface Noted {
  calls: string[];
  [method: string]: unknown;
}
function sceneOf(): { add: { image(): Noted } } {
  return {
    add: {
      image: () => {
        const o: Noted = { calls: [] };
        for (const name of ['setDepth', 'setOrigin', 'setRotation', 'setTexture', 'setPosition', 'setScale', 'setTint', 'setTintMode', 'clearTint', 'setAlpha', 'setVisible', 'setBlendMode', 'destroy']) {
          o[name] = (...args: unknown[]) => {
            o.calls.push(`${name}(${args.join(', ')})`);
            return o;
          };
        }
        return o;
      },
    },
  };
}

describe('troops in a trench, drawn', () => {
  const rides = new Map<object, number>();
  afterEach(() => rides.clear());
  async function at(quality: 'full' | 'off'): Promise<void> {
    const pilot = { layer: quality === 'off' ? null : { render: () => {} }, rides: (o: object, px: number) => rides.set(o, px), still: () => {} } as unknown as LightPilot;
    await startLight(quality, async () => ({ makeLight: () => pilot }));
  }

  /**
   * The squad, the heavy weapons team, and a rifleman, each once on a trench tile and once two tiles
   * behind it (open ground), drawn one frame; and the same with no trench dug. With `mat` the tiles
   * are a rail cutting's floor instead (docs/features/03-city.md "Rail cuttings, drawn").
   */
  function drawn(dig: boolean, mat: 'trench' | 'cutting' = 'trench'): { units: Enemy[]; bodies: Noted[]; w: World } {
    const w = field();
    const col = Math.floor(w.behemoth.x / T) + 12;
    if (dig) for (let r = 0; r < ROWS; r++) w.terrain.tile(col, r)!.mat = mat;
    const ids: EnemyId[] = ['infantry', 'weaponsTeam', 'infantryRegiment'];
    const units = ids.flatMap((id, i) => [spawnEnemy(w, id, (col + 0.5) * T, (4 + 5 * i + 0.5) * T), spawnEnemy(w, id, (col - 2 + 0.5) * T, (4 + 5 * i + 0.5) * T)]);
    const views = new UnitViews(sceneOf() as never);
    const ip = new Interp();
    for (const e of units) capturePose(ip, e, e.turret);
    views.update(w, ip, 1 / 60, w.frame.left - 64);
    const bodies = units.map((e) => (views as unknown as { enemies: Map<number, { body: Noted }> }).enemies.get(e.id)!.body);
    return { units, bodies, w };
  }

  it('under the light, lowers troops standing in a trench by the trench’s ride, and leaves those beside it on the ground', async () => {
    await at('full');
    const { units, bodies, w } = drawn(true);
    units.forEach((e, i) => {
      const inIt = i % 2 === 0;
      expect(inTrench(w, e), e.def.id).toBe(inIt);
      expect(rides.get(bodies[i]!) ?? 0, `${e.def.id} ${inIt ? 'in' : 'beside'}`).toBe(inIt ? K.troops : 0);
    });
    expect(K.troops).toBeLessThan(0);
    // Shoulders under the bank's crest, helmets and weapons over it.
    expect(HEIGHTS.infantry.shoulders + K.troops).toBeLessThan(K.crest);
    for (const top of [HEIGHTS.infantry.helmet, HEIGHTS.infantry.tube, HEIGHTS.weaponsTeam.tube, HEIGHTS.weaponsTeam.sight, HEIGHTS.rifleman.helmet, HEIGHTS.rifleman.rifle]) expect(top + K.troops).toBeGreaterThan(K.crest);
  });

  it('with the light off, draws troops standing in a trench in the ditch’s shade, and those beside it as ever', async () => {
    await at('off');
    const { units, bodies } = drawn(true);
    const tinted = (b: Noted) => b.calls.some((c) => c.startsWith('setTint(') && c !== `setTint(${0xffffff})`);
    units.forEach((e, i) => expect(tinted(bodies[i]!), `${e.def.id} ${i % 2 === 0 ? 'in' : 'beside'}`).toBe(i % 2 === 0));
  });

  it("with the light off, draws troops standing on a rail cutting's floor in the same shade, and those beside it as ever; under the light, neither is lowered (the floor is low of itself)", async () => {
    await at('off');
    const { units, bodies } = drawn(true, 'cutting');
    const tinted = (b: Noted) => b.calls.some((c) => c.startsWith('setTint(') && c !== `setTint(${0xffffff})`);
    units.forEach((e, i) => expect(tinted(bodies[i]!), `${e.def.id} ${i % 2 === 0 ? 'on' : 'beside'}`).toBe(i % 2 === 0));
    await at('full');
    const lit = drawn(true, 'cutting');
    lit.bodies.forEach((b, i) => {
      expect(rides.get(b) ?? 0, lit.units[i]!.def.id).toBe(0);
      expect(tinted(b)).toBe(false);
    });
  });

  it('draws troops off the trench exactly as with no trench dug, at either quality', async () => {
    for (const quality of ['full', 'off'] as const) {
      await at(quality);
      const [withIt, without] = [drawn(true), drawn(false)];
      for (let i = 1; i < withIt.bodies.length; i += 2) {
        expect(withIt.bodies[i]!.calls, `${quality} ${withIt.units[i]!.def.id}`).toEqual(without.bodies[i]!.calls);
        expect(rides.get(withIt.bodies[i]!) ?? 0).toBe(rides.get(without.bodies[i]!) ?? 0);
      }
    }
  });
});
