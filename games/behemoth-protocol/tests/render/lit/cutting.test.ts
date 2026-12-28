import { describe, expect, it, vi } from 'vitest';
import { BIOME_IDS } from '../../../src/content/biomes';
import { Rng } from '../../../src/sim/rng';
import type { LitPicture } from '../../../src/render/lit';
import { HEIGHTS } from '../../../src/render/lit/heights';
import { hashOf } from '../../../src/render/lit/old';
import { cutPieces, cuttingSheet, FAMILY } from '../../../src/render/lit/terrain/cutting';
import { deck, wrecksFor } from '../../../src/render/lit/terrain/roads';
import { LOOKS, lookPalette } from '../../../src/render/looks';
import { CUT_WRECKS, cutFrame, type CutEdge, type CutKind } from '../../../src/render/views/cuttingPieces';
import { frameName, TILE } from '../../../src/render/views/tileFrames';

/** A city's rail cutting as lit pictures (render/lit/terrain/cutting.ts): what is particular to them. */

vi.mock('phaser', () => ({ default: { Textures: { CanvasTexture: class {} }, BlendModes: { ADD: 1 }, TintModes: { FILL: 1, MULTIPLY: 0 }, Scene: class {} } }));

const K = HEIGHTS.cutting;
const D = HEIGHTS.bridgeDeck;
const EVERY = BIOME_IDS.flatMap((biome) => LOOKS[biome].map((look) => ({ biome, look })));
const EDGES: readonly CutEdge[] = ['lo', 'hi'];
const opaque = (p: LitPicture, i: number) => p.rgba[i * 4 + 3]! > 0;
/** A pixel's colour as the palette writes one. */
const rgbaHex = (p: LitPicture, i: number) => `#${[0, 1, 2].map((c) => p.rgba[i * 4 + c]!.toString(16).padStart(2, '0')).join('')}`;
/** How far row `y` is in from a column's outer edge, to the pixel's middle. */
const inFrom = (edge: CutEdge, y: number) => (edge === 'lo' ? TILE - 1 - y : y) + 0.5;
/** Every pixel of a picture. */
const each = (f: (x: number, y: number, i: number) => void) => {
  for (let y = 0; y < TILE; y++) for (let x = 0; x < TILE; x++) f(x, y, y * TILE + x);
};
/** The wall's width across, by the kind of column it is in. */
const WALL = { shoulder: 6, track: 3 } as const;

/** Every frame a tile can lay from the cutting sheet (render/views/cuttingPieces.ts `cutLay`). */
function names(): string[] {
  const out: string[] = [];
  for (const kind of ['shoulder', 'track', 'gravel'] as CutKind[]) for (const v of [0, 1]) out.push(cutFrame.floor(kind, v));
  for (const kind of ['shoulder', 'track'] as const) {
    for (const edge of EDGES) {
      for (const abut of [false, true]) for (let sides = 0; sides < 4; sides++) for (const v of [0, 1]) out.push(cutFrame.wall(kind, edge, abut, sides, v));
      for (const w of CUT_WRECKS) for (let v = 0; v < 4; v++) out.push(cutFrame.wreck(kind, edge, frameName.dryWreck(w, v)));
    }
  }
  for (const edge of EDGES) for (const light of [false, true]) for (let e = 0; e < 4; e++) for (const d of [false, true]) out.push(cutFrame.end(edge, frameName.bridge(light, e, d)));
  return out.sort();
}
const SPRING = cutPieces('temperate', LOOKS.temperate[0]!);
const piece = (name: string) => SPRING.get(name)!;

describe('a rail cutting as lit pictures', () => {
  it('has every piece a tile can lay, on its look’s own sheet, in every biome and look', () => {
    for (const { biome, look } of EVERY) {
      const sheets = FAMILY.own!(biome, look);
      expect(sheets.map((s) => [s.key, s.edges])).toEqual([[`lit_cutting_${biome}_${look.id}`, 'repeat']]);
      expect(cuttingSheet(`${biome}_${look.id}`)).toBe(`lit_cutting_${biome}_${look.id}`);
      expect([...sheets[0]!.frames.keys()].sort(), `${biome} ${look.id}`).toEqual(names());
      for (const [name, pic] of sheets[0]!.frames) expect([pic.w, pic.h], name).toEqual([TILE, TILE]);
    }
    expect(FAMILY.sheets).toBeUndefined();
    expect(FAMILY.pending).toEqual([]);
  });

  it('lays the floor well under the street: its rails’ tops at the city line’s, far under the street beside it', () => {
    expect(K.street).toBeCloseTo(HEIGHTS.groundLevel.open + HEIGHTS.fringeRise.apron + HEIGHTS.road.surface, 6);
    expect(K.rail).toBe(HEIGHTS.railLine.rail);
    for (const kind of ['shoulder', 'track', 'gravel'] as const) {
      for (const v of [0, 1]) {
        const pic = piece(cutFrame.floor(kind, v));
        expect(pic.under).toBeUndefined();
        expect(Math.max(...pic.height), kind).toBeLessThan(K.street - 0.8);
        expect(Math.min(...pic.height), kind).toBeGreaterThan(0);
      }
    }
    // The track's rails lie across the tile where the crossing's rails do (rail_across: rows 4 and 11).
    const track = piece(cutFrame.floor('track', 0));
    for (const y of [4, 11]) for (let x = 0; x < TILE; x++) expect(track.height[y * TILE + x]).toBeCloseTo(K.rail, 5);
  });

  it('stands the wall as a low parapet over the street at the tile line, at most 1.5 over it, its battered face falling to the floor; flush with the street where a span fell, and across no ramp', () => {
    for (const kind of ['shoulder', 'track'] as const) {
      for (const edge of EDGES) {
        for (const abut of [false, true]) {
          const pic = piece(cutFrame.wall(kind, edge, abut, 0, 0));
          const outer = edge === 'lo' ? TILE - 1 : 0;
          for (let x = 0; x < TILE; x++) {
            const z = pic.height[outer * TILE + x]!;
            if (abut) expect(Math.abs(z - K.street), `${kind} ${edge} flush`).toBeLessThan(0.25);
            else {
              expect(z, `${kind} ${edge}`).toBeGreaterThan(K.street + 0.5);
              expect(z, `${kind} ${edge}`).toBeLessThanOrEqual(K.street + 1.5);
            }
          }
          // Down the face to the floor, never rising; past the wall, the floor alone.
          for (let x = 0; x < TILE; x++) {
            let last = Infinity;
            for (let k = 0; k < TILE; k++) {
              const y = edge === 'lo' ? TILE - 1 - k : k;
              const z = pic.height[y * TILE + x]!;
              if (inFrom(edge, y) > WALL[kind]) {
                expect(z).toBeLessThan(K.street - 0.8);
                continue;
              }
              expect(z, `${kind} ${edge} ${x},${y}`).toBeLessThanOrEqual(last + 1e-6);
              last = z;
            }
          }
        }
      }
    }
    // Beside the crossing's ramp (on a shoulder, or a track at a district's end) a side wall falls from the street's height at the outer edge to the floor's at the inner.
    for (const kind of ['shoulder', 'track'] as const) {
      for (const edge of EDGES) {
        const pic = piece(cutFrame.wall(kind, edge, false, 1, 0));
        const [outer, inner] = edge === 'lo' ? [TILE - 1, 0] : [0, TILE - 1];
        expect(pic.height[outer * TILE], `${kind} ${edge}`).toBeCloseTo(K.street + K.parapet, 1);
        expect(pic.height[inner * TILE], `${kind} ${edge}`).toBeLessThan(HEIGHTS.road.surface + K.parapet + 0.2);
      }
    }
  });

  it("dresses the wall's face in courses along it, each a flat stone tone, a dark joint between, the upright joints staggered, grime only at its foot; the coping one line of pale caps apart from the pavement", () => {
    for (const { biome, look } of EVERY) {
      const pal = lookPalette(biome, look);
      const pieces = cutPieces(biome, look);
      for (const kind of ['shoulder', 'track'] as const) {
        const { coping, batter } = { shoulder: { coping: 2, batter: 4 }, track: { coping: 1, batter: 2 } }[kind];
        for (const edge of EDGES) {
          const pic = pieces.get(cutFrame.wall(kind, edge, false, 0, 0))!;
          const rowAt = (k: number) => (edge === 'lo' ? TILE - 1 - k : k);
          const hex = (y: number, x: number) => rgbaHex(pic, y * TILE + x);
          // The coping: every pixel along it a cap or the joint between two, the caps pale and apart from the pavement and its kerb's neighbour, the sidewalk.
          for (let k = 0; k < coping; k++) {
            const row = Array.from({ length: TILE }, (_, x) => hex(rowAt(k), x));
            expect(new Set(row), `${biome} ${look.id} ${kind} ${edge} coping`).toEqual(new Set([pal.concreteHi, pal.concrete]));
            expect(row.filter((c) => c === pal.concreteHi).length).toBeGreaterThanOrEqual(12);
          }
          expect(pal.concreteHi).not.toBe(pal.rubble);
          // The face: stone and its dark joints, and the look's dirt only on its foot row; a course's own run along the wall mostly one tone, never alternating pixel by pixel.
          for (let k = coping; k < coping + batter; k++) {
            const row = Array.from({ length: TILE }, (_, x) => hex(rowAt(k), x));
            const foot = k === coping + batter - 1;
            for (const c of row) expect([pal.stone, pal.stoneDark, ...(foot ? [pal.dirt] : [])], `${biome} ${look.id} ${kind} ${edge} face ${k}`).toContain(c);
            const joint = batter >= 4 && k === coping + 1;
            if (joint) expect(row.every((c) => c === pal.stoneDark), 'the joint between two courses').toBe(true);
            else {
              expect(row.filter((c) => c === pal.stone).length, `${kind} ${edge} course ${k}`).toBeGreaterThanOrEqual(foot ? 8 : 14);
              for (let x = 1; x + 1 < TILE; x++) if (row[x] === pal.stoneDark) expect([row[x - 1], row[x + 1]]).not.toContain(pal.stoneDark);
            }
          }
          if (batter >= 4) {
            // The upright joints of the two courses are set apart along the wall.
            const ups = (k: number) => Array.from({ length: TILE }, (_, x) => x).filter((x) => hex(rowAt(k), x) === pal.stoneDark);
            const [upper, lower] = [ups(coping), ups(coping + 2)];
            expect(upper.length).toBeGreaterThan(0);
            for (const x of upper) expect(lower).not.toContain(x);
          }
        }
      }
    }
  });

  it('lets nothing be seen through but where the river’s deck is: a floor, a wall, and a deck’s end are whole', () => {
    for (const [name, pic] of SPRING) {
      if (name.startsWith('cut.wreck')) continue;
      if (!name.startsWith('cut.end')) {
        each((x, y, i) => expect(pic.rgba[i * 4 + 3], `${name} ${x},${y}`).toBe(255));
        continue;
      }
      const [, , , ...rest] = name.split('.');
      const frame = rest.join('.');
      const src = deck(frame.startsWith('b.l'), frame.endsWith('.d'), Number(frame.split('.')[2]), false, lookPalette('temperate', LOOKS.temperate[0]!), new Rng(6900 + (frame.startsWith('b.l') ? 1 : 0)));
      each((x, y, i) => expect(opaque(pic, i), `${name} ${x},${y}`).toBe(opaque(src, i)));
    }
  });

  it('stands a deck’s end over the floor with open air under it past the wall, solid over the wall, its colours the river deck’s pixel for pixel, and its top within a quarter pixel of the street’s at the coping', () => {
    for (const edge of EDGES) {
      for (const light of [false, true]) {
        for (let e = 0; e < 4; e++) {
          for (const d of [false, true]) {
            const frame = frameName.bridge(light, e, d);
            const name = cutFrame.end(edge, frame);
            const pic = piece(name);
            const src = deck(light, d, e, false, lookPalette('temperate', LOOKS.temperate[0]!), new Rng(6900 + (light ? 1 : 0)));
            const top = light ? D.light.top : D.girder.top;
            expect(Array.from(pic.rgba), name).toEqual(Array.from(src.rgba));
            each((x, y, i) => {
              if (!opaque(pic, i)) return;
              const at = inFrom(edge, y);
              const z = pic.height[i]!;
              const u = pic.under![i]!;
              if (at >= 6) {
                expect(u, `${name} ${x},${y}`).toBeGreaterThan(K.rail + 0.5);
                expect(u, `${name} ${x},${y}`).toBeLessThan(z);
              } else expect(u, `${name} ${x},${y}: solid over the wall`).toBe(0);
              if (at > 8) expect(z, `${name} ${x},${y}: at the river's height`).toBeCloseTo(src.height[i]!, 5);
            });
            // The deck's plate at the coping (its girder and handrail stand over it there as at a river's bank).
            const outer = edge === 'lo' ? TILE - 1 : 0;
            const mid = outer * TILE + 8;
            if (opaque(pic, mid)) expect(Math.abs(pic.height[mid]! - (K.street + (src.height[mid]! - top))), name).toBeLessThan(0.25);
            if (!d) expect(Math.abs(pic.height[mid]! - K.street), name).toBeLessThan(0.25);
          }
        }
      }
    }
  });

  it('lays a fallen span low and solid, its panels where the wreck on dry ground has them, and none over the wall', () => {
    for (const { biome, look } of [EVERY[0]!, EVERY[7]!, EVERY[12]!]) {
      const pieces = cutPieces(biome, look);
      const wrecks = wrecksFor(biome, look);
      for (const kind of ['shoulder', 'track'] as const) {
        for (const edge of EDGES) {
          for (const w of CUT_WRECKS) {
            for (let v = 0; v < 4; v++) {
              const dry = frameName.dryWreck(w, v);
              const pic = pieces.get(cutFrame.wreck(kind, edge, dry))!;
              const src = wrecks.get(dry)!;
              expect(pic.under).toBeUndefined();
              expect(Math.max(...pic.height)).toBeLessThanOrEqual(HEIGHTS.sunkBridge.slabHigh + 1e-5);
              let lying = 0;
              each((x, y, i) => {
                if (inFrom(edge, y) < WALL[kind]) expect(opaque(pic, i), `${kind} ${edge} ${dry} ${x},${y} over the wall`).toBe(false);
                else {
                  expect(opaque(pic, i)).toBe(opaque(src, i));
                  expect(pic.height[i]).toBe(src.height[i]);
                  if (opaque(pic, i)) lying++;
                }
              });
              expect(lying, `${kind} ${edge} ${dry}`).toBeGreaterThan(20);
            }
          }
        }
      }
    }
  });

  it('takes each look’s own tones: no two biomes’ pieces alike, and the ground’s own colour on a shoulder', () => {
    const firsts = BIOME_IDS.map((biome) => cutPieces(biome, LOOKS[biome][0]!));
    for (const name of [cutFrame.floor('shoulder', 0), cutFrame.floor('track', 0), cutFrame.floor('gravel', 0), cutFrame.wall('shoulder', 'hi', false, 0, 0), cutFrame.wall('track', 'lo', false, 0, 1)]) {
      const pins = firsts.map((p) => hashOf('', p.get(name)!.rgba));
      expect(new Set(pins).size, name).toBe(BIOME_IDS.length);
    }
    for (const { biome, look } of EVERY) {
      const grass = lookPalette(biome, look).grass;
      const pic = cutPieces(biome, look).get(cutFrame.floor('shoulder', 0))!;
      const hex = (i: number) => `#${[0, 1, 2].map((c) => pic.rgba[i * 4 + c]!.toString(16).padStart(2, '0')).join('')}`;
      expect(Array.from({ length: TILE * TILE }, (_, i) => hex(i)), `${biome} ${look.id}`).toContain(grass);
    }
  });

  it('makes the same bytes twice', async () => {
    const pins = (m: ReadonlyMap<string, LitPicture>) => [...m].map(([name, p]) => `${name} ${hashOf(`${p.w}x${p.h}`, p.rgba, p.height, p.under)}`);
    const first = EVERY.map(({ biome, look }) => pins(cutPieces(biome, look)));
    vi.resetModules();
    const again = await import('../../../src/render/lit/terrain/cutting');
    expect(EVERY.map(({ biome, look }) => pins(again.cutPieces(biome, look)))).toEqual(first);
  });
});
