import { describe, expect, it, vi } from 'vitest';
import type { BiomeId } from '../../src/content/biomes';
import { TERRAIN_GEN } from '../../src/content/tuning';
import { ovPieces } from '../../src/render/lit/terrain/overpass';
import { wrecksFor } from '../../src/render/lit/terrain/roads';
import { lookFor } from '../../src/render/looks';
import { DECK_DEPTH, ovLay, overpassColumns, RAMP_ROWS } from '../../src/render/views/overpassPieces';
import { tileFrame, type Around } from '../../src/render/views/tileFrames';
import type { SimEvent } from '../../src/sim/events';
import { Terrain, type Tile } from '../../src/sim/terrain';

/**
 * A city's overpass as the terrain view lays it (docs/features/03-city.md "An overpass, drawn";
 * render/views/overpassPieces.ts): every tile of its deck and ramps, standing, shot up, and fallen, on
 * cities laid with their overpasses on, read from the tiles as the view reads them.
 */

// The lit pictures this reads draw some of theirs from the old pictures, which load Phaser.
vi.mock('phaser', () => ({ default: { Textures: { CanvasTexture: class {} }, BlendModes: { ADD: 1 }, TintModes: { FILL: 1, MULTIPLY: 0 }, Scene: class {} } }));

const ROWS = 21;
const CH = TERRAIN_GEN.chunkCols;
const CHUNKS = 10;

const isDeck = (t: Tile | undefined) => t?.mat === 'overpass' || t?.sunk === 'overpass';
const ofOv = (t: Tile | undefined) => isDeck(t) || t?.mat === 'overpassRamp';

/** A city made `CHUNKS` chunks long with its overpasses on, and the bands of its overpasses' columns. */
function city(seed: number, biome: BiomeId) {
  const terrain = new Terrain(seed, ROWS, { biome, approach: 'urban', overpass: 'on' });
  terrain.ensure(0, (CHUNKS + 1) * CH * terrain.tileSize - 1);
  const bands: number[][] = [];
  for (let c = 0; c < CHUNKS * CH; c++) {
    if (!Array.from({ length: ROWS }, (_, r) => r).some((r) => ofOv(terrain.tile(c, r)))) continue;
    const last = bands.at(-1);
    if (last && last.at(-1) === c - 1) last.push(c);
    else bands.push([c]);
  }
  const tile = (c: number, r: number) => terrain.tile(c, r);
  const column = overpassColumns(tile, ROWS);
  const around = (col: number, row: number): Around => ({ seed: terrain.seed, col, row, tile });
  const lay = (col: number, row: number) => ovLay(terrain.tile(col, row)!, around(col, row), column);
  const rows = (col: number, f: (t: Tile | undefined) => boolean) => Array.from({ length: ROWS }, (_, r) => r).filter((r) => f(terrain.tile(col, r)));
  return { terrain, bands, column, around, lay, rows, look: lookFor(biome, terrain.seed) };
}

const CITIES: [number, BiomeId][] = [
  [3, 'temperate'],
  [2, 'desert'],
  [5, 'arctic'],
  [6, 'industrial'],
  [4, 'wasteland'],
  [7, 'wasteland'],
];

/** The frame a road tile with this tile's art and links has on the tile sheet: the boulevard's own road. */
const asRoad = (t: Tile, a: Around) => tileFrame({ ...t, mat: 'road', state: 'intact' }, 0, a);

describe('an overpass as the terrain view lays it (SPEC §4.6 "Bridges that fall in a city", part 3, section 5)', () => {
  it("lays a piece of the look's overpass sheet on every tile of it: the deck over the boulevard's own road, a ramp in its place, three columns lo, mid, hi", () => {
    let decks = 0;
    let ramps = 0;
    for (const [seed, biome] of CITIES) {
      const { terrain, bands, around, lay, column, rows, look } = city(seed, biome);
      expect(bands.length, `${biome} ${seed}`).toBeGreaterThan(0);
      const sheet = new Set(ovPieces(biome, look).keys());
      for (const band of bands) {
        expect(band.map((c) => column(c)!.role)).toEqual(['lo', 'mid', 'hi']);
        for (const col of band) {
          const deck = rows(col, isDeck);
          expect(column(col)!.deck).toEqual([deck[0], deck.at(-1)]);
          for (let r = 0; r < ROWS; r++) {
            const t = terrain.tile(col, r)!;
            const l = lay(col, r);
            if (!ofOv(t)) {
              expect(l).toBeNull();
              continue;
            }
            const at = `${biome} ${seed} ${col},${r} ${t.mat}`;
            expect(l, at).not.toBeNull();
            if (t.mat === 'overpass') {
              decks++;
              // Its own frame is the boulevard's road under it, its markings and all; the deck is drawn over it.
              expect(l!.tile, at).toBeNull();
              expect(tileFrame(t, 0, around(col, r)), at).toBe(asRoad(t, around(col, r)));
              expect(l!.over, at).toMatch(r === deck[0] || r === deck.at(-1) ? /^ov\.end\./ : /^ov\.deck\./);
              expect(sheet.has(l!.over!), l!.over!).toBe(true);
            } else {
              ramps++;
              expect(l!.over, at).toBeNull();
              expect(l!.tile, at).toMatch(/^ov\.ramp\./);
              expect(sheet.has(l!.tile!), l!.tile!).toBe(true);
              // Its place counted from the street: the foot at the ramp's outer row, the top beside the deck's end.
              const p = Number(l!.tile!.split('.')[4]);
              expect(p).toBe(r < deck[0]! ? r - (deck[0]! - RAMP_ROWS) : deck.at(-1)! + RAMP_ROWS - r);
            }
          }
        }
      }
    }
    expect(decks).toBeGreaterThan(40);
    expect(ramps).toBeGreaterThan(40);
  }, 60_000);

  it("never draws the stand-in: no deck or ramp shows the cross road's frame, worn paving, or a building's rubble", () => {
    for (const [seed, biome] of CITIES) {
      const { terrain, bands, around } = city(seed, biome);
      for (const band of bands) {
        for (const col of band) {
          for (let r = 0; r < ROWS; r++) {
            const t = terrain.tile(col, r)!;
            if (!ofOv(t)) continue;
            const f = tileFrame(t, 0, around(col, r));
            expect(f, `${col},${r}`).not.toMatch(/^road_cross_|^building_/);
            if (t.mat === 'overpassRamp') expect(f).toBe('clear');
            // Worn paving was the stand-in's damaged deck; the boulevard's road under a damaged deck is whole.
            if (t.mat === 'overpass') expect(f).toBe(asRoad(t, around(col, r)));
          }
        }
      }
    }
  }, 60_000);

  it('shows a ramp shot up and knocked down as its own pieces: damaged, then rubble heaped against what stands beside it, plowed flatter', () => {
    for (const [seed, biome] of CITIES.slice(0, 3)) {
      const { terrain, bands, lay, rows, look } = city(seed, biome);
      const sheet = new Set(ovPieces(biome, look).keys());
      const col = bands[0]![1]!;
      const ramp = rows(col, (t) => t?.mat === 'overpassRamp');
      const west = ramp.filter((r) => r < rows(col, isDeck)[0]!);
      expect(west.length).toBe(RAMP_ROWS);
      const events: SimEvent[] = [];
      // The middle of the west ramp damaged, then knocked down: the foot and the top still stand.
      const [foot, middle, top] = west as [number, number, number];
      const hp = terrain.tile(col, middle)!.hp;
      terrain.damage(col, middle, hp * 0.6, events);
      expect(terrain.tile(col, middle)!.state).toBe('damaged');
      expect(lay(col, middle)!.tile).toMatch(/^ov\.ramp\.mid\.w\.1\.\S\S\.d$/);
      terrain.damage(col, middle, Infinity, events);
      expect(terrain.tile(col, middle)!.state).toBe('destroyed');
      expect(lay(col, middle)!.tile).toBe('ov.rubble.mid.w.1.x.11');
      expect(sheet.has(lay(col, middle)!.tile!)).toBe(true);
      // The top plowed down: crushed, against the deck's abutment; the middle's rubble now has no ramp above it, but the deck's end.
      terrain.crush(col, top, events);
      expect(terrain.tile(col, top)!.state).toBe('flattened');
      expect(lay(col, top)!.tile).toBe('ov.rubble.mid.w.2.f.01');
      expect(lay(col, middle)!.tile).toBe('ov.rubble.mid.w.1.x.10');
      expect(lay(col, foot)!.tile).toMatch(/^ov\.ramp\.mid\.w\.0\./);
      for (const r of west) expect(sheet.has(lay(col, r)!.tile!), lay(col, r)!.tile!).toBe(true);
      // Its neighbours' ramps keep their pieces.
      for (const c of [bands[0]![0]!, bands[0]![2]!]) for (const r of rows(c, (t) => t?.mat === 'overpassRamp')) expect(lay(c, r)!.tile).toMatch(/^ov\.ramp\./);
    }
  }, 60_000);

  it('lays a span dropped there inside the curbs: its panels on the boulevard, the abutment standing with its broken end at each, the ramps as they were', () => {
    for (const [seed, biome] of CITIES.slice(0, 3)) {
      const { terrain, bands, lay, rows, look, around } = city(seed, biome);
      const wrecks = new Set(wrecksFor(biome, look).keys());
      const sheet = new Set(ovPieces(biome, look).keys());
      const band = bands[0]!;
      const ramps = band.map((c) => rows(c, (t) => t?.mat === 'overpassRamp').map((r) => lay(c, r)!.tile));
      const deckRows = band.map((c) => rows(c, isDeck));
      const events: SimEvent[] = [];
      terrain.damage(band[1]!, deckRows[1]![2]!, Infinity, events);
      expect(events.some((e) => e.type === 'bridgeCollapse')).toBe(true);
      band.forEach((col, i) => {
        const deck = deckRows[i]!;
        expect(rows(col, isDeck)).toEqual(deck);
        for (const r of deck) {
          const t = terrain.tile(col, r)!;
          expect(t).toMatchObject({ mat: 'road', sunk: 'overpass' });
          const l = lay(col, r)!;
          expect(l.over).toBeNull();
          if (r === deck[0] || r === deck.at(-1)) {
            expect(l.wreck).toMatch(new RegExp(`^ov\\.fall\\.${['lo', 'mid', 'hi'][i]}\\.${r === deck[0] ? 'w' : 'e'}\\.dry_slab\\d$`));
            expect(l.stands).toBe(true);
            expect(sheet.has(l.wreck!)).toBe(true);
          } else {
            expect(l.wreck).toMatch(/^dry_slab\d$/);
            expect(l.stands).toBe(false);
            expect(wrecks.has(l.wreck!)).toBe(true);
          }
          // The boulevard's road under the panels, as anywhere a span lies on a road.
          expect(l.tile).toBeNull();
          expect(tileFrame(t, 0, around(col, r))).toBe(tileFrame({ ...t, sunk: undefined }, 0, around(col, r)));
        }
        expect(rows(col, (t) => t?.mat === 'overpassRamp').map((r) => lay(col, r)!.tile)).toEqual(ramps[i]);
      });
      // Then crushed under the hull: the panels flattened, still inside the curbs.
      const col = band[1]!;
      const end = deckRows[1]![0]!;
      terrain.crush(col, end, events);
      terrain.crush(col, end + 1, events);
      expect(lay(col, end)!.wreck).toMatch(/^ov\.fall\.mid\.w\.dry_slab\d$/);
      expect(sheet.has(lay(col, end)!.wreck!)).toBe(true);
      expect(wrecks.has(lay(col, end + 1)!.wreck!)).toBe(true);
    }
  }, 60_000);

  it("draws the deck over every part of a ground unit (3 to 3.25) and the street posts (3.5), under a burning unit's smoke (4.19), the rail's wake (4.25), the trailer (4.5), and the hull (5)", () => {
    expect(DECK_DEPTH).toBeGreaterThan(3.5);
    expect(DECK_DEPTH).toBeLessThan(4.19);
  });
});
