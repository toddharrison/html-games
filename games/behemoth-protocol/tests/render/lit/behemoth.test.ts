import { describe, expect, it, vi } from 'vitest';
import { CHASSIS } from '../../../src/content/chassis';
import { litOverlays, type LitPicture } from '../../../src/render/lit';
import { FAMILY } from '../../../src/render/lit/behemoth';
import { BASE_FRAME, matches } from '../../../src/render/lit/family';
import { HEIGHTS } from '../../../src/render/lit/heights';
import { hashOf, oldArt, oldPicture } from '../../../src/render/lit/old';
import { BH, MOUNT_ART, TURRET_BARREL } from '../../../src/render/oldPictures/placeholder';
import { ARMOR_STAGES } from '../../../src/render/effects/statusFx';
import { ENEMY_TONES, hexOf, opaque, top } from './support';

/** The Class II and the shared hull parts as lit pictures (render/lit/behemoth.ts, mounts.ts): what is particular to them. */

// The old art's measurements live beside its Phaser code; nothing here draws.
vi.mock('phaser', () => ({ default: { Textures: { CanvasTexture: class {} }, BlendModes: { ADD: 1 }, TintModes: { FILL: 1, MULTIPLY: 0 }, Scene: class {} } }));

/**
 * Stage 1's pictures (the stock Class II), each pinned as it was when the families were cut apart:
 * the user passed them. Redraw one on purpose and its line here is recorded again (the failure
 * prints the new value). A sheet's frame is `key#frame`.
 */
const STAGE1: Record<string, string> = {
  bh_hull: 'f3cc7505',
  bh_plate_frontLeft: '8b2988f2',
  bh_plate_frontRight: 'e6106f7e',
  bh_plate_rear: 'b09f064d',
  'bh_wear_frontLeft#0': '2380403a',
  'bh_wear_frontLeft#1': 'c42d93ba',
  'bh_wear_frontLeft#2': 'cb988d58',
  'bh_wear_frontLeft#3': 'b70f6aa9',
  'bh_wear_frontRight#0': '68a9e3cf',
  'bh_wear_frontRight#1': '31856801',
  'bh_wear_frontRight#2': '31427273',
  'bh_wear_frontRight#3': '2a2fcd95',
  'bh_wear_rear#0': 'ed5cf846',
  'bh_wear_rear#1': '693f19ed',
  'bh_wear_rear#2': '3f6255e9',
  'bh_wear_rear#3': '2cc6fa0e',
  'bh_tread#0': '4eca40ff',
  'bh_tread#1': '4ff7bc6e',
  'bh_tread#2': '79cdcbbb',
  'bh_tread#3': 'c3fa10ae',
  bh_tread_wreck: 'a1cc3a83',
  'bh_wear_side#0': '546b534e',
  'bh_wear_side#1': 'a89e9e01',
  'bh_wear_side#2': '0abece78',
  'bh_wear_side#3': 'fdf14e7a',
  bh_turret: 'd057d939',
  bh_turret_stub: 'a61ecaa1',
  bh_barrel: 'aab14bc3',
  bh_barrel_stub: '2c97a3d3',
  bh_barrel_heat: '775e73fb',
  wpn_autocannon: '808f5ce4',
  wpn_autocannon_stub: '06d7b15c',
  wpn_autocannon_heat: 'cf4716bb',
  wpn_missileRack: '38cf2c32',
  wpn_missileRack_stub: 'cab6cbea',
  wpn_apGuns: '15aaf2e2',
  wpn_apGuns_stub: 'c086379d',
  wpn_apGuns_heat: 'cf390fb2',
  wpn_pdLaser: 'b15d676e',
  wpn_pdLaser_stub: '2827709a',
};

const pin = (p: LitPicture) => hashOf(`${p.w}x${p.h}`, p.rgba, p.height, p.under);

/** The family's pictures by name (`key`, or `key#frame` on a sheet), read from the family itself. */
const OWN = new Map(
  FAMILY.pictures!().flatMap(([key, pics]): [string, LitPicture][] =>
    pics instanceof Map ? [...pics].map(([f, p]) => [`${key}#${f}`, p]) : Array.isArray(pics) ? pics.map((p, f) => [`${key}#${f}`, p]) : [[key, pics as LitPicture]],
  ),
);
const held = (name: string) => OWN.get(name);
const pic = (name: string): LitPicture => {
  const p = held(name);
  if (!p) throw new Error(`no lit picture ${name}`);
  return p;
};

/** Every old picture this family owns (its keys, frame by frame), by the name `held` takes, but what it exempts. A main gun drawn as a mount (`wpn_heavyCannon`, the Lance's spinal gun) is the Lance's. */
const OLD = [...oldArt()]
  .filter(([key]) => ['bh_*', ...Object.keys(MOUNT_ART).map((id) => `wpn_${id}*`)].some((pattern) => matches(pattern, key)))
  .flatMap(([key, tex]) => (tex.frames.size ? [...tex.frames.keys()].map((f) => ({ name: `${key}#${f}`, key, frame: f as string | undefined })) : [{ name: key, key, frame: undefined }]))
  .filter(({ key, frame }) => !Object.keys(FAMILY.exempt).some((pattern) => matches(pattern, key, frame)));
/** The add-ons' keys that start `bh_` are the addons family's. */
const ADDON_KEYS = ['bh_plow*', 'bh_hitch', 'bh_panel*', 'bh_radome*', 'bh_sponson'];
const MINE = OLD.filter(({ key }) => !ADDON_KEYS.some((pattern) => matches(pattern, key)));

const CHARRED = new Set(['#0c0a09', '#1d1916', '#2b2521', '#3d342e', '#d8662a']);

describe('the Class II as lit pictures', () => {
  it('holds stage 1’s pictures, each byte for byte what it was', () => {
    expect(Object.fromEntries(Object.keys(STAGE1).map((name) => [name, held(name) ? pin(held(name)!) : 'missing']))).toEqual(STAGE1);
  });

  it('holds the stock Class II: hull, plates, wear, treads, turret, and the stock loadout, with stubs and heat', () => {
    const want = ['bh_hull', 'bh_plate_frontLeft', 'bh_plate_frontRight', 'bh_plate_rear', 'bh_tread', 'bh_tread_wreck', 'bh_turret', 'bh_turret_stub'];
    const { turret, ...mounts } = CHASSIS.class2.loadout;
    const barrel = TURRET_BARREL[turret!]!.key;
    want.push(barrel, `${barrel}_stub`, `${barrel}_heat`);
    for (const id of Object.values(mounts)) {
      want.push(`wpn_${id}`, `wpn_${id}_stub`);
      if (MOUNT_ART[id]!.heatFrom !== undefined) want.push(`wpn_${id}_heat`);
    }
    const keys = new Set(FAMILY.pictures!().map(([key]) => key));
    for (const k of want) expect(keys.has(k), k).toBe(true);
  });

  it('keeps every frame of a sheet under its old frame name, and names the wear sheets as overlays', () => {
    for (let f = 0; f < BH.tread.frames; f++) expect(held(`bh_tread#${f}`), `bh_tread ${f}`).toBeDefined();
    const wear = ['bh_wear_side', 'bh_wear_frontLeft', 'bh_wear_frontRight', 'bh_wear_rear'];
    for (const key of wear) for (let f = 0; f < ARMOR_STAGES; f++) expect(held(`${key}#${f}`), `${key} ${f}`).toBeDefined();
    expect([...FAMILY.overlays!].sort()).toEqual([...wear].sort());
    for (const key of wear) expect(litOverlays().has(key), key).toBe(true);
  });

  it("carries the main gun's barrel clear of the deck: open air under all of it, a pixel or more of tube over that, and under its stub too", () => {
    const H = HEIGHTS.behemoth;
    const barrel = pic('bh_barrel');
    const stub = pic('bh_barrel_stub');
    expect(barrel.under).toBeDefined();
    expect(stub.under).toBeDefined();
    for (const pic of [barrel, stub]) {
      for (let i = 0; i < pic.w * pic.h; i++) {
        if (pic.height[i] === 0) continue;
        // The stub has slumped half a pixel: over the deck still, if no longer over its spine.
        expect(pic.under![i]!, `pixel ${i}`).toBeGreaterThan(pic === barrel ? H.spine : H.deck);
        expect(pic.under![i]!, `pixel ${i}`).toBeLessThanOrEqual(H.barrelUnder);
        expect(pic.height[i]! - pic.under![i]!, `pixel ${i}`).toBeGreaterThanOrEqual(1 - 1e-5);
      }
    }
    // Light passes under it wherever it stands out: over the spine, the deck's edge, the prow, and the ground.
    for (const below of [H.spine, H.deck, H.prow, 0]) expect(H.barrelUnder).toBeGreaterThan(below);
  });

  it('of what stage 1 drew, only the main gun (its barrel, stub, and heat mask) has open air under it', () => {
    for (const name of Object.keys(STAGE1)) expect(held(name)!.under !== undefined, name).toBe(name.startsWith('bh_barrel'));
  });

  it('stands as it did: the turret’s roof, the deck, the barrel', () => {
    expect(HEIGHTS.behemoth.turretTop).toBe(11.5);
    expect(HEIGHTS.behemoth.deck).toBe(8);
    expect(HEIGHTS.behemoth.barrel).toBe(13);
  });
  it('redraws every old picture it owns, frame by frame, and nothing the old art lacks: its pending list is empty', () => {
    expect(FAMILY.pending).toEqual([]);
    const missing = MINE.filter(({ name }) => !held(name)).map(({ name }) => name);
    expect(missing).toEqual([]);
    const names = new Set(MINE.map(({ name }) => name));
    expect([...OWN.keys()].filter((n) => !names.has(n))).toEqual([]);
    // The one it leaves: the missile's heat mask, empty in the old art too.
    const empty = oldArt().get('bh_barrel_ballistic_heat')!;
    expect(opaque(empty)).toEqual([]);
    expect(held('bh_barrel_ballistic_heat')).toBeUndefined();
    expect(BASE_FRAME).toBe('__BASE');
  });

  it('draws each picture where the old one is: every pixel it paints the old art paints, and every pixel the old art paints it paints', () => {
    const wrong: string[] = [];
    for (const { name, key, frame } of MINE) {
      const [mine, old] = [pic(name), oldPicture(oldArt().get(key)!, frame)!];
      if (mine.w !== old.w || mine.h !== old.h) wrong.push(`${name}: ${mine.w}x${mine.h}, old ${old.w}x${old.h}`);
      else if (opaque(mine).join() !== opaque(old).join()) wrong.push(name);
    }
    // The wear sheets set a dent's pixel where the old art set a dent and its lit rim beside it: stage 1's, passed.
    expect(wrong.filter((n) => !n.startsWith('bh_wear_'))).toEqual([]);
  });

  it('holds every mount in MOUNT_ART and every barrel in TURRET_BARREL, with a stub, and a heat mask where the old art has one', () => {
    for (const [id, art] of Object.entries(MOUNT_ART)) {
      expect(held(`wpn_${id}`), id).toBeDefined();
      expect(held(`wpn_${id}_stub`), id).toBeDefined();
      expect(held(`wpn_${id}_heat`) !== undefined, id).toBe(art.heatFrom !== undefined);
    }
    for (const art of Object.values(TURRET_BARREL)) {
      for (const k of [art!.key, `${art!.key}_stub`]) expect(held(k), k).toBeDefined();
      expect(held(`${art!.key}_heat`) !== undefined, art!.key).toBe(art!.heatFrom < art!.w);
    }
    for (const k of ['bh_turret', 'bh_turret_dorsal', 'bh_turret_twin']) for (const s of ['', '_stub']) expect(held(k + s), k + s).toBeDefined();
  });

  it('chars a stub and sets it lower than its part: every pixel of it burnt metal or an ember, and none higher than the part there', () => {
    const parts = [...Object.keys(MOUNT_ART).map((id) => `wpn_${id}`), ...Object.values(TURRET_BARREL).map((a) => a!.key), 'bh_turret', 'bh_turret_dorsal', 'bh_turret_twin'];
    for (const key of parts) {
      const [part, stub] = [pic(key), pic(`${key}_stub`)];
      expect([...hexOf(stub).colors.keys()].filter((c) => !CHARRED.has(c)), key).toEqual([]);
      for (const i of opaque(stub)) expect(stub.height[i]!, `${key} ${i}`).toBeLessThan(part.height[i]!);
      expect(top(stub), key).toBeLessThan(top(part));
    }
  });

  it("lays a heat mask in the part's own shape from where its glow starts, at its heights, white", () => {
    const masks: [string, number][] = [
      ...Object.entries(MOUNT_ART).flatMap(([id, a]): [string, number][] => (a.heatFrom === undefined ? [] : [[`wpn_${id}`, a.heatFrom]])),
      ...Object.values(TURRET_BARREL).flatMap((a): [string, number][] => (a!.heatFrom < a!.w ? [[a!.key, a!.heatFrom]] : [])),
    ];
    for (const [key, from] of masks) {
      const [part, heat] = [pic(key), pic(`${key}_heat`)];
      expect(opaque(heat), key).toEqual(opaque(part).filter((i) => i % part.w >= from));
      for (const i of opaque(heat)) {
        expect([heat.rgba[i * 4], heat.rgba[i * 4 + 1], heat.rgba[i * 4 + 2]], key).toEqual([255, 255, 255]);
        expect(heat.height[i], key).toBe(part.height[i]);
      }
    }
  });

  it('carries every main gun clear of the deck as the heavy cannon is: open air under all of each barrel and its stub, over the spine; and no mount’s gun has any', () => {
    const H = HEIGHTS.behemoth;
    for (const art of Object.values(TURRET_BARREL)) {
      for (const key of [art!.key, `${art!.key}_stub`]) {
        const p = pic(key);
        expect(p.under, key).toBeDefined();
        for (const i of opaque(p)) {
          expect(p.under![i]!, `${key} ${i}`).toBeGreaterThan(key.endsWith('_stub') ? H.deck : H.spine);
          expect(p.under![i]!, `${key} ${i}`).toBeLessThanOrEqual(H.barrelUnder);
          expect(p.height[i]! - p.under![i]!, `${key} ${i}`).toBeGreaterThanOrEqual(1 - 1e-5);
        }
      }
    }
    for (const id of Object.keys(MOUNT_ART)) for (const s of ['', '_stub', '_heat']) expect(held(`wpn_${id}${s}`)?.under, id + s).toBeUndefined();
    for (const k of ['bh_turret_dorsal', 'bh_turret_twin', 'bh_tread_outer#0', 'bh_track_laid']) expect(pic(k).under, k).toBeUndefined();
  });

  it('stands every mount on the deck as stage 1’s do, no taller than a raised muzzle and under the main gun’s underside', () => {
    const H = HEIGHTS.behemoth;
    for (const id of Object.keys(MOUNT_ART)) {
      const p = pic(`wpn_${id}`);
      expect(top(p), id).toBeLessThanOrEqual(H.muzzleUp + 1e-5);
      expect(top(p), id).toBeGreaterThan(H.deck);
      expect(top(p), id).toBeLessThan(H.barrelUnder);
    }
    // Every main gun's top stands over its turret's roof, and the dorsal ring's, raised, carries its gun over the main turret's guns.
    for (const art of Object.values(TURRET_BARREL)) expect(top(pic(art!.key)), art!.key).toBeGreaterThan(H.turretTop);
    expect(H.barrelUnder + H.dorsal).toBeGreaterThan(H.ring);
    expect(top(pic('bh_turret_dorsal'))).toBe(top(pic('bh_turret')));
  });

  it('runs the outboard pods’ track at the built-in pods’ height, and lays thrown and shed track low on the ground', () => {
    expect(top(pic('bh_tread_outer#0'))).toBeCloseTo(top(pic('bh_tread#0')), 5);
    for (const k of ['bh_track_trail_a', 'bh_track_trail_b', 'bh_track_curl_a', 'bh_track_curl_b', 'bh_track_laid']) {
      expect(top(pic(k)), k).toBeCloseTo(HEIGHTS.behemoth.thrown + HEIGHTS.behemoth.link, 5);
      expect(top(pic(k)), k).toBeLessThan(HEIGHTS.behemoth.track);
    }
  });

  it('is the player’s: no picture’s main tone is the enemy’s red, and the steel is one gunmetal', () => {
    const red = new Set<string>(Object.values(ENEMY_TONES));
    for (const [name, p] of OWN) {
      expect(red.has(hexOf(p).dominant), name).toBe(false);
      for (const c of ['#8fa4b6', '#c9d6e0', '#4c5d6c']) expect(hexOf(p).colors.has(c), `${name} ${c}`).toBe(false);
    }
  });
});
