import { describe, expect, it, vi } from 'vitest';
import { CARRIER } from '../../../src/content/hulls/carrier';
import { LIGHT } from '../../../src/content/tuning';
import { hullLampsOf, type LitPicture } from '../../../src/render/lit';
import { BASE_FRAME, matches } from '../../../src/render/lit/family';
import { HEIGHTS } from '../../../src/render/lit/heights';
import { FAMILY } from '../../../src/render/lit/hulls/carrier';
import { hashOf, oldArt, oldPicture } from '../../../src/render/lit/old';
import { TR } from '../../../src/render/oldPictures/placeholder';
import { ARMOR_STAGES } from '../../../src/render/effects/statusFx';
import { ENEMY_TONES, hexOf, opaque, top } from './support';

/** The Carrier as lit pictures (render/lit/hulls/carrier.ts): what is particular to them. */

vi.mock('phaser', () => ({ default: { Textures: { CanvasTexture: class {} }, BlendModes: { ADD: 1 }, TintModes: { FILL: 1, MULTIPLY: 0 }, Scene: class {} } }));

const C = HEIGHTS.carrier;
const S = HEIGHTS.behemoth;

const OWN = new Map(
  FAMILY.pictures!().flatMap(([key, pics]): [string, LitPicture][] =>
    pics instanceof Map ? [...pics].map(([f, p]) => [`${key}#${f}`, p]) : Array.isArray(pics) ? pics.map((p, f) => [`${key}#${f}`, p]) : [[key, pics as LitPicture]],
  ),
);
const pic = (name: string): LitPicture => {
  const p = OWN.get(name);
  if (!p) throw new Error(`no lit picture ${name}`);
  return p;
};
const OLD = [...oldArt()]
  .filter(([key]) => matches('cv_*', key))
  .flatMap(([key, tex]) => (tex.frames.size ? [...tex.frames.keys()].map((f) => ({ name: `${key}#${f}`, key, frame: f as string | undefined })) : [{ name: key, key, frame: undefined }]));

describe('the Carrier as lit pictures', () => {
  it('redraws every old picture it owns, frame by frame, and nothing the old art lacks: its pending list is empty', () => {
    expect(FAMILY.pending).toEqual([]);
    expect(OLD.filter(({ name }) => !OWN.has(name)).map((o) => o.name)).toEqual([]);
    const names = new Set(OLD.map((o) => o.name));
    expect([...OWN.keys()].filter((n) => !names.has(n))).toEqual([]);
    expect(BASE_FRAME).toBe('__BASE');
  });

  it('draws each picture where the old one is (wear aside), but for one stray pixel the old deck paints off its bow', () => {
    const wrong: string[] = [];
    // The old art lays the first bay's right landing tick at (54, 2), a pixel outside the deck's bow: not carried over.
    const stray = 2 * 62 + 54;
    for (const { name, key, frame } of OLD) {
      const [mine, old] = [pic(name), oldPicture(oldArt().get(key)!, frame)!];
      if (mine.w !== old.w || mine.h !== old.h) wrong.push(`${name}: ${mine.w}x${mine.h}, old ${old.w}x${old.h}`);
      else if (!key.startsWith('cv_wear_') && opaque(mine).join() !== opaque(old).filter((i) => i !== stray || !['cv_hull', 'cv_plate_frontLeft'].includes(key)).join()) wrong.push(name);
    }
    expect(wrong).toEqual([]);
  });

  it('cuts every plate from the deck, at its heights, and lays its wear on it, stage by stage', () => {
    const hull = pic('cv_hull');
    for (const k of ['cv_plate_frontLeft', 'cv_plate_frontRight', 'cv_plate_rear']) {
      const p = pic(k);
      expect(opaque(p).length, k).toBeGreaterThan(50);
      for (const i of opaque(p)) {
        expect(hull.rgba.slice(i * 4, i * 4 + 4), k).toEqual(p.rgba.slice(i * 4, i * 4 + 4));
        expect(p.height[i], k).toBe(hull.height[i]);
      }
    }
    for (const k of ['cv_wear_frontLeft', 'cv_wear_frontRight', 'cv_wear_rear']) {
      const plate = pic(k.replace('wear', 'plate'));
      let before = 0;
      for (let f = 0; f < ARMOR_STAGES; f++) {
        const marks = opaque(pic(`${k}#${f}`));
        expect(marks.length, `${k} ${f}`).toBeGreaterThanOrEqual(before);
        before = marks.length;
        for (const i of marks) {
          expect(plate.rgba[i * 4 + 3], `${k} ${f} ${i}`).toBeGreaterThan(0);
          expect(pic(`${k}#${f}`).height[i]!, `${k} ${f} ${i}`).toBeLessThanOrEqual(hull.height[i]! + 1e-5);
        }
      }
      expect(before, k).toBeGreaterThan(0);
    }
    expect([...FAMILY.overlays!].sort()).toEqual(['cv_wear_frontLeft', 'cv_wear_frontRight', 'cv_wear_rear']);
  });

  it('is a broad flat deck: level over its middle, sunk at every well, its bow falling away', () => {
    const hull = pic('cv_hull');
    const at = (x: number, y: number) => hull.height[y * hull.w + x]!;
    expect(at(25, 3)).toBeCloseTo(C.deck, 5);
    expect(at(40, 16)).toBeCloseTo(C.deck, 5);
    for (const b of CARRIER.deckBays!) {
      const [x, y] = [Math.round(b.at.x + hull.w / 2), Math.round(b.at.y + hull.h / 2)];
      expect(at(x, y), 'a well’s floor').toBeCloseTo(C.well, 5);
    }
    expect(C.well).toBeLessThan(C.deck);
    expect(at(hull.w - 3, 16)).toBeLessThan(C.deck);
    expect(top(hull)).toBeLessThan(S.spine);
  });

  it('stands the island over its deck, a tower in its view: its roof over the deck by more than the Class II’s turret', () => {
    const island = pic('cv_island');
    expect(top(island)).toBeGreaterThan(S.turretTop);
    // The Class II's turret roof over its deck, and the island's once its view has raised it.
    const over = top(island) + (C.deck - S.deck) + C.islandRise - C.deck;
    expect(over).toBeGreaterThan(S.turretTop - S.deck);
    expect(top(pic('cv_hull'))).toBeLessThan(top(island) + (C.deck - S.deck) + C.islandRise);
    for (const i of opaque(pic('cv_island_stub'))) expect(pic('cv_island_stub').height[i]!).toBeLessThan(island.height[i]!);
  });

  it('lays a hatch flush over its well, and a module in its well under it', () => {
    const hatch = pic('cv_hatch');
    expect(hatch.w).toBe(TR.module.w);
    expect(top(hatch)).toBeCloseTo(C.deck + C.hatch, 5);
    expect(top(hatch)).toBeGreaterThan(HEIGHTS.trailer.module + C.well);
    expect(C.door).toBeGreaterThan(0);
  });

  it('has no open air in any of its pieces', () => {
    for (const [k, p] of OWN) expect(p.under, k).toBeUndefined();
  });

  it('keeps nothing taller than the light allows, and the steel one gunmetal', () => {
    for (const [name, p] of OWN) {
      expect(top(p), name).toBeLessThanOrEqual(LIGHT.top);
      for (const c of ['#8fa4b6', '#c9d6e0', '#4c5d6c']) expect(hexOf(p).colors.has(c), `${name} ${c}`).toBe(false);
    }
  });

  it('puts the turret’s lamp over the island’s gun, which stands on its roof, beside it', () => {
    const lamp = hullLampsOf('carrier')!.turret!;
    const gunTop = top(pic('cv_island')) + (C.deck - S.deck) + C.islandRise + (S.mount - S.turretTop + S.turretTop - S.deck);
    expect(lamp.z).toBeGreaterThan(gunTop);
    expect(lamp.side).toBeGreaterThan(3);
    // The prow's pair is the table's: over the deck, bow pods and open doors beside it.
    expect(LIGHT.lamps.prow.z).toBeGreaterThan(C.deck + C.pod);
  });

  it('is the player’s: no picture’s main tone is the enemy’s red', () => {
    const red = new Set<string>(Object.values(ENEMY_TONES));
    for (const [name, p] of OWN) expect(red.has(hexOf(p).dominant), name).toBe(false);
  });

  it('makes the same bytes twice', () => {
    const h = (e: readonly (readonly [string, unknown])[]) => e.map(([k, v]) => [k, (Array.isArray(v) ? v : [v]).map((p: LitPicture) => hashOf(`${p.w}x${p.h}`, p.rgba, p.height, p.under))]);
    expect(h(FAMILY.pictures!())).toEqual(h(FAMILY.pictures!()));
  });
});
