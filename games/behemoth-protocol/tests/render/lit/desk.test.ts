import { describe, expect, it, vi } from 'vitest';
import type { DeskEntry, DeskFamily } from '@html-games/light/desk';
import { LIGHT } from '../../../src/content/tuning';
import { sunOf } from '../../../src/render/light/lights';
import { BASE_FRAME, OUTCROP, rockSheet, stepSheet, stepsFor, type LitFamily, type LitPicture } from '../../../src/render/lit';
import { rockSteps } from '../../../src/render/lit/terrain/rock';
import { CLUMP, TILE } from '../../../src/render/views/tileFrames';
import { cutPieces } from '../../../src/render/lit/terrain/cutting';
import { ovPieces } from '../../../src/render/lit/terrain/overpass';
import { HEIGHTS } from '../../../src/render/lit/heights';
import { deskFamilies, MASSES, pictureDesk } from '../../../src/render/lit/desk';
import { FAMILIES } from '../../../src/render/lit/families';
import { LOOKS, lookPalette } from '../../../src/render/looks';

/** What the game hands the picture desk (render/lit/desk.ts; FEATURES §1 "The picture desk"). */

// The lit families' modules load Phaser's types; nothing here draws.
vi.mock('phaser', () => ({ default: { Textures: { CanvasTexture: class {} }, BlendModes: { ADD: 1 }, TintModes: { FILL: 1, MULTIPLY: 0 }, Scene: class {} } }));

const SPRING = LOOKS.temperate[0]!;
const entriesOf = (f: DeskFamily): readonly DeskEntry[] => (typeof f.pictures === 'function' ? f.pictures() : f.pictures);

describe('the picture desk’s content', { timeout: 30_000 }, () => {
  const desk = pictureDesk('temperate', SPRING, 'spotlight', 3);
  const all = desk.families.flatMap(entriesOf);
  const named = new Map(all.map((e) => [e.name, e]));

  it('names every family in the registry, in its order', () => {
    const at = FAMILIES.map((f) => desk.families.findIndex((d) => d.name.startsWith(f.title)));
    expect(at.every((i) => i >= 0)).toBe(true);
    expect([...at].sort((a, b) => a - b)).toEqual(at);
    expect(new Set(desk.families.map((d) => d.name)).size).toBe(desk.families.length);
  });

  it('hands each picture over under its key and frame, and no entry with an old picture', () => {
    let checked = 0;
    for (const family of FAMILIES) {
      for (const [key, pictures] of family.pictures?.() ?? []) {
        const frames: [string, LitPicture][] = pictures instanceof Map ? [...pictures] : Array.isArray(pictures) ? pictures.map((p, i) => [String(i), p]) : [[BASE_FRAME, pictures as LitPicture]];
        for (const [frame, pic] of frames) {
          const e = named.get(frame === BASE_FRAME ? key : `${key}#${frame}`);
          expect(e?.picture.w).toBe(pic.w);
          checked++;
        }
      }
      const sheets = family.sheets?.('temperate', SPRING, lookPalette('temperate', SPRING)) ?? {};
      for (const part of ['tiles', 'clumps'] as const) {
        for (const name of sheets[part]?.keys() ?? []) {
          expect(named.has(`${part}#${name}`), `${part}#${name}`).toBe(true);
          checked++;
        }
      }
    }
    expect(checked).toBeGreaterThan(0);
    expect(all.filter((e) => e.old !== undefined).map((e) => e.name)).toEqual([]);
  });

  it('takes the light’s numbers from LIGHT, its four times by their names', () => {
    expect(Object.keys(desk.times)).toEqual(Object.keys(LIGHT.sun));
    expect(desk.times.noon).toEqual(sunOf('noon'));
    expect([desk.top, desk.least, desk.shadow, desk.steps]).toEqual([LIGHT.top, LIGHT.least, LIGHT.shadow, LIGHT.steps]);
    expect(desk.lamp.reach).toBe(LIGHT.lamps.prow.reach);
    expect(pictureDesk('temperate', SPRING, 'headlight', 3).lamp.reach).toBe(LIGHT.headlights.reach);
    expect(desk.look).toBe('soft');
  });

  it('composes the laser tower and the stock hull, with open air under the tower’s head only where nothing stands beneath it', () => {
    const tower = all.find((e) => e.name.startsWith('the laser tower'));
    const hull = all.find((e) => e.name.startsWith('the stock Class II'));
    expect(tower).toBeDefined();
    expect(hull).toBeDefined();
    const p = tower!.picture;
    const under = p.under!;
    let open = 0;
    let solid = 0;
    for (let i = 0; i < p.w * p.h; i++) {
      if (p.height[i]! < 25) continue;
      if (under[i]! > 0) open++;
      else solid++;
    }
    // The head is open over the pad, and stands on the legs where it meets them.
    expect(open).toBeGreaterThan(0);
    expect(solid).toBeGreaterThan(0);
  });

  it('leads the rock with its masses composed at their heights, then the look’s boulders at every height but the middle one', () => {
    const rock = desk.families.filter((d) => d.name.startsWith(FAMILIES.find((f) => f.id === 'rock')!.title));
    const first = entriesOf(rock[0]!);
    expect(first[0]?.name).toBe('rock at its heights (composed)');
    const masses = first[0]!;
    // Laid as a battle lays them: rock as tall as the tallest height stands, and some as low as the lowest.
    const tops = Array.from(masses.picture.height).filter((z) => z > 1);
    expect(Math.max(...tops)).toBeGreaterThan(HEIGHTS.rock.levels.at(-1)!.foot + 4);
    const others = rock.flatMap(entriesOf).filter((e) => e.name.startsWith(`${rockSheet('temperate_spring')}#`));
    expect(others.length).toBe((HEIGHTS.rock.levels.length - 1) * OUTCROP);
    // Then the look's steps' bands, a part of their own after the boulders.
    expect(rock.map((d) => d.name).slice(1, 3)).toEqual([`${rock[0]!.name.split(':')[0]}: ${rockSheet('temperate_spring')}`, `${rock[0]!.name.split(':')[0]}: ${stepSheet('temperate_spring')}`]);
    const bands = stepsFor('temperate', SPRING);
    expect(entriesOf(rock[2]!).map((e) => [e.name, e.picture])).toEqual([...bands].map(([frame, pic]) => [`${stepSheet('temperate_spring')}#${frame}`, pic]));
  });

  it('lays the bands of the steps on the composed rock as the terrain view lays them, and none where no step is two heights or more', () => {
    const masses = named.get('rock at its heights (composed)')!.picture;
    const sheet = 'temperate_spring';
    const bands = stepsFor('temperate', SPRING);
    const level = (x: number, y: number) => (MASSES[y]?.[x] ?? '.') === '.' ? -1 : Number(MASSES[y]![x]);
    // A band's pixels at (x, y) in the stretch's frame, flipped as it is laid: where, and in what colour.
    const pixels = (pic: LitPicture, x: number, y: number, flipX: boolean, flipY: boolean) => {
      const out: [number, number, string][] = [];
      for (let j = 0; j < pic.h; j++) {
        for (let i = 0; i < pic.w; i++) {
          const src = (flipY ? pic.h - 1 - j : j) * pic.w + (flipX ? pic.w - 1 - i : i);
          if (pic.rgba[src * 4 + 3]) out.push([x + i, y + j, Array.from(pic.rgba.subarray(src * 4, src * 4 + 4)).join()]);
        }
      }
      return out;
    };
    // Every tile's bands from `rockSteps`, as the terrain view asks it (the tile at (col, row) is (−y − 1, x)), laid in turn: the last laid shows.
    const want = new Map<string, string>();
    let laid = 0;
    MASSES.forEach((line, y) =>
      [...line].forEach((c, x) => {
        if (c === '.') return;
        for (const b of rockSteps(sheet, -y - 1, x, Number(c), (dc, dr) => level(x + dr, y - dc))) {
          laid++;
          for (const [px, py, rgba] of pixels(bands.get(b.frame)!, x * TILE + b.x, y * TILE + b.y, b.flipX, b.flipY)) want.set(`${px},${py}`, rgba);
        }
      }),
    );
    expect(laid).toBeGreaterThan(10);
    // The composed picture's corner in the stretch's frame: the boulders, jittered, reach past the tiles' up to a clump's overhang.
    const at = (x0: number, y0: number) => (px: number, py: number) => {
      const i = ((py - y0) * masses.w + px - x0) * 4;
      return [0, 1, 2, 3].map((c) => masses.rgba[i + c]).join();
    };
    const corners = Array.from({ length: CLUMP + 1 }, (_, i) => -i).flatMap((x0) => Array.from({ length: CLUMP + 1 }, (_, j) => [x0, -j] as const));
    const corner = corners.find(([x0, y0]) => [...want].every(([k, rgba]) => at(x0, y0)(...(k.split(',').map(Number) as [number, number])) === rgba));
    expect(corner).toBeDefined();
    const colourAt = at(...corner!);
    // No band of any pair of heights lies along a side whose rock beside it is not two heights or more over the tile.
    MASSES.forEach((line, y) =>
      [...line].forEach((c, x) => {
        if (c === '.') return;
        const sides: [number, number][] = [[0, -1], [0, 1], [1, 0], [-1, 0]];
        for (const [dc, dr] of sides) {
          if (level(x + dr, y - dc) - Number(c) >= HEIGHTS.rock.step.least) continue;
          // Where a band would lie along that side, were the rock beside it tall.
          const [b] = rockSteps(sheet, -y - 1, x, 0, (dc2, dr2) => (dc2 === dc && dr2 === dr ? 5 : -1));
          for (const [frame, pic] of bands) {
            if (frame[0] !== b!.frame[0]) continue;
            const px = pixels(pic, x * TILE + b!.x, y * TILE + b!.y, b!.flipX, b!.flipY);
            expect(px.every(([qx, qy, rgba]) => colourAt(qx, qy) === rgba), `a band ${frame} along a side of (${x}, ${y}) with no step`).toBe(false);
          }
        }
      }),
    );
  });

  it('gives a terrain family its frames for a biome and look that has them, and an empty list for one that has none', () => {
    const woods = desk.families.find((d) => d.name.startsWith(FAMILIES.find((f) => f.id === 'woods')!.title))!;
    expect(entriesOf(woods).length).toBeGreaterThan(0);
    // A family drawn for the temperate biome alone.
    const only: LitFamily = {
      id: 'only-temperate',
      title: 'Only temperate',
      sheets: (biome, look, pal) => (biome === 'temperate' ? FAMILIES.find((f) => f.id === 'woods')!.sheets!(biome, look, pal) : {}),
      pending: ['clumps#t.palm.*'],
      exempt: {},
    };
    const [here] = deskFamilies([only], 'temperate', SPRING);
    const [there] = deskFamilies([only], 'desert', LOOKS.desert[0]!);
    expect(entriesOf(here!).length).toBeGreaterThan(0);
    expect(entriesOf(there!)).toEqual([]);
    expect(there!.name).toBe('Only temperate: nothing lit in desert paleSand');
  });

  it("lists a family's own sheets for the biome and look by their keys and frames, a cutting's pieces in parts by what they are", () => {
    // The wrecks on dry ground (the roads' own sheet) and every piece of the cutting.
    expect(named.has('lit_wrecks_temperate_spring#dry_slab0')).toBe(true);
    expect(named.get('lit_wrecks_temperate_spring#dry_slab0')!.old).toBeUndefined();
    const cutting = desk.families.filter((d) => d.name.startsWith(`${FAMILIES.find((f) => f.id === 'cutting')!.title}: `));
    expect(cutting.map((d) => d.name)).toEqual(['Rail cuttings: cut.floor', 'Rail cuttings: cut.wall', 'Rail cuttings: cut.end', 'Rail cuttings: cut.wreck']);
    const pieces = cutting.flatMap(entriesOf);
    expect(pieces.length).toBe(cutPieces('temperate', SPRING).size);
    for (const e of pieces) expect(e.name).toMatch(/^lit_cutting_temperate_spring#cut\./);
    expect(named.get('lit_cutting_temperate_spring#cut.floor.track.0')!.picture).toBe(cutPieces('temperate', SPRING).get('cut.floor.track.0'));
  });

  it("lists an overpass's pieces in parts by what they are: the deck, its ends, the ramps, a ramp knocked down, a fallen span's end", () => {
    const overpass = desk.families.filter((d) => d.name.startsWith(`${FAMILIES.find((f) => f.id === 'overpass')!.title}: `));
    expect(overpass.map((d) => d.name)).toEqual(['Overpasses: ov.deck', 'Overpasses: ov.end', 'Overpasses: ov.ramp', 'Overpasses: ov.rubble', 'Overpasses: ov.fall']);
    const pieces = overpass.flatMap(entriesOf);
    expect(pieces.length).toBe(ovPieces('temperate', SPRING).size);
    for (const e of pieces) expect(e.name).toMatch(/^lit_overpass_temperate_spring#ov\./);
    expect(named.get('lit_overpass_temperate_spring#ov.deck.lo.0')!.picture).toBe(ovPieces('temperate', SPRING).get('ov.deck.lo.0'));
  });

  it('splits a family of hundreds of pictures by what they are, each part still under the family’s name', () => {
    const pic: LitPicture = { w: 1, h: 1, rgba: new Uint8ClampedArray(4), height: new Float32Array(1) };
    const big: LitFamily = {
      id: 'big',
      title: 'Big',
      pictures: () => [
        ['a_thing', Array.from({ length: 50 }, () => pic)],
        ['b_thing', Array.from({ length: 50 }, () => pic)],
      ],
      pending: [],
      exempt: {},
    };
    const parts = deskFamilies([big], 'temperate', SPRING);
    expect(parts.map((d) => d.name)).toEqual(['Big: a_thing', 'Big: b_thing']);
    expect(parts.map((d) => entriesOf(d).length)).toEqual([50, 50]);
  });
});
