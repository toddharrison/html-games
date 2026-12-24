import { describe, expect, it, vi } from 'vitest';
import { LIGHT } from '../../../src/content/tuning';
import { FAMILY } from '../../../src/render/lit/hulls/lance';
import { BASE_FRAME, matches } from '../../../src/render/lit/family';
import { HEIGHTS } from '../../../src/render/lit/heights';
import { hashOf, oldArt, oldPicture } from '../../../src/render/lit/old';
import type { LitPicture } from '../../../src/render/lit';
import { CASEMATE, HULL, PROW } from '../../../src/render/hulls/lance';
import { TURRET_BARREL } from '../../../src/render/oldPictures/placeholder';
import { ARMOR_STAGES } from '../../../src/render/effects/statusFx';
import { ENEMY_TONES, hexOf, opaque, top } from './support';

/** The Lance as lit pictures (render/lit/hulls/lance.ts): what is particular to it. */

vi.mock('phaser', () => ({ default: { Textures: { CanvasTexture: class {} }, BlendModes: { ADD: 1 }, TintModes: { FILL: 1, MULTIPLY: 0 }, Scene: class {} } }));

const L = HEIGHTS.lance;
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

/** Every old picture this family owns, by the name `OWN` holds it under, but what it exempts. */
const OLD = [...oldArt()]
  .filter(([key]) => ['ln_*', 'wpn_heavyCannon*', 'wpn_titanCannon*', 'wpn_siegeHowitzer*', 'wpn_heavyLaser*', 'wpn_railgun*', 'wpn_arcProjector*', 'wpn_ballisticMissile*'].some((pattern) => matches(pattern, key)))
  .flatMap(([key, tex]) => (tex.frames.size ? [...tex.frames.keys()].map((f) => ({ name: `${key}#${f}`, key, frame: f as string | undefined })) : [{ name: key, key, frame: undefined }]))
  .filter(({ key, frame }) => !Object.keys(FAMILY.exempt).some((pattern) => matches(pattern, key, frame)));

describe('the Lance as lit pictures', () => {
  it('redraws every old picture it owns, frame by frame, and nothing the old art lacks: its pending list is empty', () => {
    expect(FAMILY.pending).toEqual([]);
    expect(OLD.filter(({ name }) => !OWN.has(name)).map(({ name }) => name)).toEqual([]);
    const names = new Set(OLD.map(({ name }) => name));
    expect([...OWN.keys()].filter((n) => !names.has(n))).toEqual([]);
    expect(opaque(oldArt().get('wpn_ballisticMissile_heat')!)).toEqual([]);
    expect(BASE_FRAME).toBe('__BASE');
  });

  it('draws each picture where the old one is (the wear sheets aside)', () => {
    const wrong: string[] = [];
    for (const { name, key, frame } of OLD) {
      if (key.startsWith('ln_wear_')) continue;
      const [mine, old] = [pic(name), oldPicture(oldArt().get(key)!, frame)!];
      if (mine.w !== old.w || mine.h !== old.h) wrong.push(`${name}: size`);
      // The pod's wreck and the torn skirt are shaped by the same marks; a scorched pixel is still painted.
      else if (opaque(mine).join() !== opaque(old).join() && !key.endsWith('_wreck') && !key.includes('_stub')) wrong.push(name);
    }
    expect(wrong).toEqual([]);
  });

  it('cuts every plate from the hull, and lays each plate’s wear on it, lower where it dents', () => {
    const hull = pic('ln_hull');
    for (const arc of ['frontLeft', 'frontRight', 'left', 'right', 'rear']) {
      const plate = pic(`ln_plate_${arc}`);
      expect(opaque(plate).length, arc).toBeGreaterThan(20);
      for (const i of opaque(plate)) {
        expect([...plate.rgba.subarray(i * 4, i * 4 + 4)], `${arc} ${i}`).toEqual([...hull.rgba.subarray(i * 4, i * 4 + 4)]);
        expect(plate.height[i]).toBe(hull.height[i]);
      }
      for (let f = 0; f < ARMOR_STAGES; f++) {
        const wear = pic(`ln_wear_${arc}#${f}`);
        expect(opaque(wear).length, `${arc} ${f}`).toBeGreaterThan(0);
        for (const i of opaque(wear)) {
          expect(hull.rgba[i * 4 + 3], `${arc} ${f}`).toBeGreaterThan(0);
          expect(wear.height[i]!, `${arc} ${f}`).toBeLessThanOrEqual(hull.height[i]! + 1e-5);
          expect(wear.height[i]!, `${arc} ${f}`).toBeGreaterThanOrEqual(hull.height[i]! - HEIGHTS.behemoth.dent - 1e-5);
        }
      }
      expect(FAMILY.overlays).toContain(`ln_wear_${arc}`);
    }
    expect([...FAMILY.overlays!].sort()).toEqual(['ln_wear_frontLeft', 'ln_wear_frontRight', 'ln_wear_left', 'ln_wear_rear', 'ln_wear_right']);
  });

  it('stands long and low: the faces fall from the ridge to their edges, under the Class II’s deck, and the prow and casemate stand over them', () => {
    const hull = pic('ln_hull');
    expect(top(hull)).toBeLessThanOrEqual(L.ridge + 1e-5);
    expect(L.ridge).toBeLessThan(HEIGHTS.behemoth.deck);
    const cy = HULL.h / 2;
    const at = (x: number, y: number) => hull.height[y * HULL.w + x]!;
    expect(at(40, cy - 1)).toBeGreaterThan(at(40, cy - 5));
    expect(at(40, cy - 5)).toBeGreaterThan(at(40, cy - 8));
    expect(top(pic('ln_prow'))).toBeGreaterThan(L.ridge);
    expect(top(pic('ln_casemate'))).toBeGreaterThan(top(pic('ln_prow')));
    expect(top(pic('ln_prow_stub'))).toBeLessThan(top(pic('ln_prow')));
    expect(opaque(pic('ln_casemate')).length).toBeGreaterThan(0);
    expect([PROW.w, CASEMATE.w].every((n) => n > 0)).toBe(true);
  });

  it('runs every drive frame alike, and its wreck lower, and has open air under none of it', () => {
    for (const key of ['ln_tread', 'ln_tread_outer']) {
      const frames = [0, 1, 2, 3].map((f) => pic(`${key}#${f}`));
      for (const f of frames) {
        expect(top(f), key).toBeCloseTo(top(frames[0]!), 5);
        expect(opaque(f), key).toEqual(opaque(frames[0]!));
        expect(f.under, key).toBeUndefined();
      }
      const mass = (q: LitPicture) => q.height.reduce((a, b) => a + b, 0);
      expect(mass(pic(`${key}_wreck`)), key).toBeLessThan(mass(frames[0]!));
      expect(pic(`${key}_wreck`).under).toBeUndefined();
      // Low, as the Class II's pods scaled: under the hull's edge where it covers them.
      expect(top(frames[0]!)).toBeCloseTo(HEIGHTS.behemoth.skirt * L.pods, 5);
    }
  });

  it('has open air under nothing but the guns on their mounts, carried clear of the casemate', () => {
    for (const [name, p] of OWN) expect(p.under !== undefined, name).toBe(name.startsWith('wpn_'));
    const mantlet = pic('wpn_heavyCannon');
    // The barrel's underside, ridden down to this deck, is over the casemate's roof.
    const under = Math.min(...opaque(mantlet).map((i) => mantlet.under![i]!));
    expect(under + L.deck - HEIGHTS.behemoth.deck).toBeGreaterThan(L.casemate);
    for (const art of Object.values(TURRET_BARREL)) {
      for (const s of ['', '_stub']) {
        const p = pic(`wpn_${Object.entries(TURRET_BARREL).find(([, a]) => a === art)![0]}${s}`);
        for (const i of opaque(p)) expect(p.height[i]! - p.under![i]!).toBeGreaterThanOrEqual(1 - 1e-5);
      }
    }
  });

  it('holds the stubs charred, and the heat masks white at the guns’ heights', () => {
    for (const id of Object.keys(TURRET_BARREL)) {
      const [gun, stub] = [pic(`wpn_${id}`), pic(`wpn_${id}_stub`)];
      for (const i of opaque(stub)) expect(stub.height[i]!).toBeLessThan(gun.height[i]!);
      if (id === 'ballisticMissile') continue;
      const heat = pic(`wpn_${id}_heat`);
      for (const i of opaque(heat)) {
        expect([...heat.rgba.subarray(i * 4, i * 4 + 3)]).toEqual([255, 255, 255]);
        expect(heat.height[i]).toBe(gun.height[i]);
      }
    }
  });

  it('puts the prow lamps where nothing shades them: over the blade’s top, with the hull lower than the lamp all the way ahead', () => {
    const lamp = FAMILY.hullLamps!.lance!.prow!;
    expect(lamp.z).toBeGreaterThan(Math.max(L.blade, L.ridge, L.casemate));
    // The Class II's places (7 back, 6 out) are off the faces' point; these are on the blade's shoulders.
    const hullX = 32 - lamp.inset;
    const prow = pic('ln_prow');
    
    expect(top(prow)).toBeLessThan(lamp.z);
    expect(lamp.inset).toBeGreaterThan(LIGHT.lamps.prow.inset);
    // The lamp is over the blade's band at its own x.
    const bx = Math.round(hullX - (26.5 - PROW.w / 2));
    const cy = PROW.h / 2;
    const row = [...Array(PROW.h).keys()].filter((y) => prow.height[y * PROW.w + bx]! > 0).map((y) => Math.abs(y + 0.5 - cy));
    expect(row.some((d) => Math.abs(d - lamp.side) < 1.5)).toBe(true);
  });

  it('is the player’s: no main tone the enemy’s red, one gunmetal, no cyan outside the lamps', () => {
    const red = new Set<string>(Object.values(ENEMY_TONES));
    for (const [name, p] of OWN) {
      expect(red.has(hexOf(p).dominant), name).toBe(false);
      for (const c of ['#8fa4b6', '#c9d6e0', '#4c5d6c']) expect(hexOf(p).colors.has(c), `${name} ${c}`).toBe(false);
    }
  });

  it('is the same bytes made twice', () => {
    const again = FAMILY.pictures!();
    const h = (e: readonly (readonly [string, unknown])[]) => hashOf(...e.flatMap(([k, v]) => [k, ...(Array.isArray(v) ? v : [v]).flatMap((p: LitPicture) => [p.rgba, p.height, p.under])]));
    expect(h(again)).toBe(h(FAMILY.pictures!()));
  });
});
