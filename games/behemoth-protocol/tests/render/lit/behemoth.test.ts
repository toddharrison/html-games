import { describe, expect, it, vi } from 'vitest';
import { CHASSIS } from '../../../src/content/chassis';
import { litOverlays, litPicture, type LitPicture } from '../../../src/render/lit';
import { FAMILY } from '../../../src/render/lit/behemoth';
import { HEIGHTS } from '../../../src/render/lit/heights';
import { hashOf } from '../../../src/render/lit/old';
import { BH, MOUNT_ART, TURRET_BARREL } from '../../../src/render/placeholder';
import { ARMOR_STAGES } from '../../../src/render/statusFx';

/** The Class II and the shared hull parts as lit pictures (render/lit/behemoth.ts): what is particular to them. */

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
const held = (name: string) => litPicture(...(name.split('#') as [string, string?]));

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
    for (let f = 0; f < BH.tread.frames; f++) expect(litPicture('bh_tread', f), `bh_tread ${f}`).toBeDefined();
    const wear = ['bh_wear_side', 'bh_wear_frontLeft', 'bh_wear_frontRight', 'bh_wear_rear'];
    for (const key of wear) for (let f = 0; f < ARMOR_STAGES; f++) expect(litPicture(key, f), `${key} ${f}`).toBeDefined();
    expect([...FAMILY.overlays!].sort()).toEqual([...wear].sort());
    for (const key of wear) expect(litOverlays().has(key), key).toBe(true);
  });

  it("carries the main gun's barrel clear of the deck: open air under all of it, a pixel or more of tube over that, and under its stub too", () => {
    const H = HEIGHTS.behemoth;
    const barrel = litPicture('bh_barrel')!;
    const stub = litPicture('bh_barrel_stub')!;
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
});
