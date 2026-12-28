import { describe, expect, it, vi } from 'vitest';
import type { BiomeId } from '../../src/content/biomes';
import { TERRAIN_GEN } from '../../src/content/tuning';
import { cutPieces } from '../../src/render/lit/terrain/cutting';
import { wrecksFor } from '../../src/render/lit/terrain/roads';
import { lookFor } from '../../src/render/looks';
import { cutLay, cuttingColumns } from '../../src/render/views/cuttingPieces';
import { tileFrame, type Around } from '../../src/render/views/tileFrames';
import type { SimEvent } from '../../src/sim/events';
import { Terrain, type Tile } from '../../src/sim/terrain';

/**
 * A city's rail cutting as the terrain view lays it (docs/features/03-city.md "Rail cuttings, drawn";
 * render/views/cuttingPieces.ts): every tile of it, every bridge over it, its crossing, and a span
 * fallen into it, on cities laid with their cuttings on, read from the tiles as the view reads them.
 */

// The lit pictures this reads draw some of theirs from the old pictures, which load Phaser.
vi.mock('phaser', () => ({ default: { Textures: { CanvasTexture: class {} }, BlendModes: { ADD: 1 }, TintModes: { FILL: 1, MULTIPLY: 0 }, Scene: class {} } }));

const ROWS = 21;
const CH = TERRAIN_GEN.chunkCols;
const CHUNKS = 12;

const ofCut = (t: Tile | undefined) => t?.mat === 'cutting' || t?.under === 'cutting';

/** A city made `CHUNKS` chunks long with its cuttings on, and the bands of its cuttings' columns. */
function city(seed: number, biome: BiomeId) {
  const terrain = new Terrain(seed, ROWS, { biome, approach: 'urban', cutting: 'on' });
  terrain.ensure(0, (CHUNKS + 1) * CH * terrain.tileSize - 1);
  const bands: number[][] = [];
  for (let c = 0; c < CHUNKS * CH; c++) {
    if (!Array.from({ length: ROWS }, (_, r) => r).some((r) => ofCut(terrain.tile(c, r)))) continue;
    const last = bands.at(-1);
    if (last && last.at(-1) === c - 1) last.push(c);
    else bands.push([c]);
  }
  const tile = (c: number, r: number) => terrain.tile(c, r);
  const column = cuttingColumns(tile, ROWS);
  const around = (col: number, row: number): Around => ({ seed: terrain.seed, col, row, tile });
  const lay = (col: number, row: number) => cutLay(terrain.tile(col, row)!, around(col, row), column);
  return { terrain, bands, column, around, lay, look: lookFor(biome, terrain.seed) };
}

const CITIES: [number, BiomeId][] = [
  // Battle seed 4's industrial city's terrain (its terrain seed, `hashSeed(4, 0x7e44)`): cuttings at a district's end, four columns with a track outermost.
  [1321456100, 'industrial'],
  [1, 'temperate'],
  [10, 'temperate'],
  [4, 'industrial'],
  [7, 'wasteland'],
  [2, 'desert'],
  [3, 'arctic'],
];

describe("a rail cutting as the terrain view lays it (SPEC §4.6 \"Bridges that fall in a city\", part 2)", () => {
  it('lays a piece of the look\'s cutting sheet on every tile of it and every bridge over it, and never the stand-in', () => {
    let tiles = 0;
    let decks = 0;
    for (const [seed, biome] of CITIES) {
      const { terrain, bands, around, lay, look } = city(seed, biome);
      expect(bands.length, `${biome} ${seed}`).toBeGreaterThan(0);
      const sheet = new Set(cutPieces(biome, look).keys());
      for (const band of bands) {
        for (const col of band) {
          for (let r = 0; r < ROWS; r++) {
            const t = terrain.tile(col, r)!;
            const l = lay(col, r);
            if (!ofCut(t)) {
              // The level crossing: its road and rail keep their own pictures.
              expect(l, `${biome} ${seed} ${col},${r}`).toBeNull();
              expect(['road', 'rail']).toContain(t.mat);
              continue;
            }
            tiles++;
            expect(l, `${biome} ${seed} ${col},${r} ${t.mat}`).not.toBeNull();
            for (const name of [l!.tile, l!.under, l!.over]) if (name?.startsWith('cut.')) expect(sheet.has(name), name).toBe(true);
            if (t.mat === 'cutting') {
              expect(l!.tile).toMatch(/^cut\.(floor|wall)\./);
              // The stand-in (section 2's ballast and rail across the line) is gone from the tile sheet's frame too.
              expect(tileFrame(t, 0, around(col, r))).toBe('clear');
            } else {
              decks++;
              expect(l!.under).toMatch(/^cut\.floor\./);
              if (l!.tile) expect(l!.tile).toMatch(/^cut\.end\./);
              else expect(tileFrame(t, 0, around(col, r))).not.toMatch(/^(water|sunk_)/);
            }
            for (const name of [l!.tile, l!.under, l!.over]) expect(name ?? '').not.toMatch(/ballast|rail_across|water|sunk_/);
          }
        }
      }
    }
    expect(tiles).toBeGreaterThan(500);
    expect(decks).toBeGreaterThan(50);
  }, 60_000);

  it('has a wall along both sides for the whole length: a wall, a deck coming down to the street, or the crossing', () => {
    for (const [seed, biome] of CITIES) {
      const { terrain, bands, lay } = city(seed, biome);
      for (const band of bands) {
        for (const [col, edge] of [
          [band[0]!, 'lo'],
          [band.at(-1)!, 'hi'],
        ] as const) {
          for (let r = 0; r < ROWS; r++) {
            const l = lay(col, r);
            const what = `${biome} ${seed} ${col},${r} ${terrain.tile(col, r)!.mat}`;
            if (!l) expect(['road', 'rail'], what).toContain(terrain.tile(col, r)!.mat);
            else expect(l.tile, what).toMatch(new RegExp(`^cut\\.(wall\\.\\w+|end)\\.${edge}\\.`));
          }
        }
      }
    }
  }, 60_000);

  it('gives the middle of the band and its decks no wall, and walls the outer tiles beside the crossing\'s ramp, a track\'s at a district\'s end too', () => {
    let sided = 0;
    let trackSided = 0;
    for (const [seed, biome] of CITIES) {
      const { bands, column, lay } = city(seed, biome);
      for (const band of bands) {
        for (const col of band.slice(1, -1)) {
          expect(column(col)!.edge).toBeNull();
          for (let r = 0; r < ROWS; r++) expect(lay(col, r)?.tile ?? '').not.toMatch(/wall|end/);
        }
        for (const col of [band[0]!, band.at(-1)!]) {
          for (let r = 0; r < ROWS; r++) {
            const l = lay(col, r);
            if (!l?.tile?.startsWith('cut.wall.')) continue;
            const crossing = (row: number) => row >= 0 && row < ROWS && !lay(col, row);
            const sides = Number(l.tile.split('.')[5]);
            expect(sides, `${col},${r}`).toBe((crossing(r - 1) ? 1 : 0) | (crossing(r + 1) ? 2 : 0));
            if (sides) sided++;
            if (sides && l.tile.startsWith('cut.wall.track')) trackSided++;
          }
        }
      }
    }
    expect(sided).toBeGreaterThan(0);
    expect(trackSided, 'a crossing at a district\'s end').toBeGreaterThan(0);
  }, 60_000);

  it("lays a span dropped there as its panels on the floor between the walls, the walls flush with the street where it stood", () => {
    for (const [seed, biome] of CITIES.slice(0, 3)) {
      const { terrain, bands, lay, look } = city(seed, biome);
      const wrecks = new Set(wrecksFor(biome, look).keys());
      const sheet = new Set(cutPieces(biome, look).keys());
      for (const band of bands) {
        const decks = Array.from({ length: ROWS }, (_, r) => r).filter((r) => terrain.tile(band[0]!, r)!.under === 'cutting');
        expect(decks.length).toBeGreaterThan(0);
        const events: SimEvent[] = [];
        for (const r of decks) terrain.damage(band[0]!, r, Infinity, events);
        expect(events.some((e) => e.type === 'bridgeCollapse')).toBe(true);
        for (const col of band) {
          for (const r of decks) {
            const t = terrain.tile(col, r)!;
            expect(t).toMatchObject({ mat: 'cutting' });
            expect(t.sunk).toBeDefined();
            const l = lay(col, r)!;
            const edge = col === band[0] ? 'lo' : col === band.at(-1) ? 'hi' : null;
            if (edge) {
              // The panels kept off the wall, the wall's coping flush with the street (its abutment).
              expect(l.tile).toMatch(new RegExp(`^cut\\.wall\\.\\w+\\.${edge}\\.a\\.`));
              expect(l.over).toMatch(new RegExp(`^cut\\.wreck\\.\\w+\\.${edge}\\.dry_(deck|slab)\\d$`));
              expect(sheet.has(l.over!)).toBe(true);
            } else {
              expect(l.tile).toMatch(/^cut\.floor\./);
              expect(l.over).toMatch(/^dry_(deck|slab)\d$/);
              expect(wrecks.has(l.over!)).toBe(true);
            }
          }
        }
      }
    }
  }, 60_000);
});
