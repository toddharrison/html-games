import { describe, expect, it, vi } from 'vitest';
import type { DeskEntry, DeskFamily } from '@html-games/light/desk';
import { LIGHT } from '../../../src/content/tuning';
import { sunOf } from '../../../src/render/light/lights';
import { BASE_FRAME, OUTCROP, rockSheet, type LitFamily, type LitPicture } from '../../../src/render/lit';
import { cutPieces } from '../../../src/render/lit/terrain/cutting';
import { ovPieces } from '../../../src/render/lit/terrain/overpass';
import { HEIGHTS } from '../../../src/render/lit/heights';
import { deskFamilies, pictureDesk } from '../../../src/render/lit/desk';
import { FAMILIES } from '../../../src/render/lit/families';
import { oldArt, oldPicture, oldSheets } from '../../../src/render/lit/old';
import { LOOKS, lookPalette } from '../../../src/render/looks';

/** What the game hands the picture desk (render/lit/desk.ts; FEATURES §1 "The picture desk"). */

// The old art (old.ts) is Phaser code; nothing here draws. `Textures.CanvasTexture` is for its `instanceof`.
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

  it('hands each picture over with the old picture old.ts has under its key and frame', () => {
    let checked = 0;
    for (const family of FAMILIES) {
      for (const [key, pictures] of family.pictures?.() ?? []) {
        const frames: [string, LitPicture][] = pictures instanceof Map ? [...pictures] : Array.isArray(pictures) ? pictures.map((p, i) => [String(i), p]) : [[BASE_FRAME, pictures as LitPicture]];
        for (const [frame, pic] of frames) {
          const e = named.get(frame === BASE_FRAME ? key : `${key}#${frame}`);
          const tex = oldArt().get(key);
          expect(e?.picture.w).toBe(pic.w);
          expect(e?.old).toEqual(tex && oldPicture(tex, frame === BASE_FRAME ? undefined : frame));
          checked++;
        }
      }
      const sheets = family.sheets?.('temperate', SPRING, lookPalette('temperate', SPRING)) ?? {};
      for (const part of ['tiles', 'clumps'] as const) {
        for (const name of sheets[part]?.keys() ?? []) {
          expect(named.get(`${part}#${name}`)?.old).toEqual(oldPicture(oldSheets('temperate', SPRING)[part], name));
          checked++;
        }
      }
    }
    expect(checked).toBeGreaterThan(0);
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
    expect(tower?.old).toBeDefined();
    expect(hull?.old).toBeDefined();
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

  it('leads the rock with its masses composed at their heights, then the look’s boulders at every height but the middle one, each with an old boulder', () => {
    const rock = desk.families.filter((d) => d.name.startsWith(FAMILIES.find((f) => f.id === 'rock')!.title));
    const first = entriesOf(rock[0]!);
    expect(first[0]?.name).toBe('rock at its heights (composed)');
    const masses = first[0]!;
    expect(masses.old).toBeDefined();
    // Laid as a battle lays them: rock as tall as the tallest height stands, and some as low as the lowest.
    const tops = Array.from(masses.picture.height).filter((z) => z > 1);
    expect(Math.max(...tops)).toBeGreaterThan(HEIGHTS.rock.levels.at(-1)!.foot + 4);
    const others = rock.flatMap(entriesOf).filter((e) => e.name.startsWith(`${rockSheet('temperate_spring')}#`));
    expect(others.length).toBe((HEIGHTS.rock.levels.length - 1) * OUTCROP);
    for (const e of others) expect(e.old, e.name).toBeDefined();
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
    expect(there!.name).toMatch(/^Only temperate: nothing lit .*\d+ pending/);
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
