import { describe, expect, it, vi } from 'vitest';
import { hullLampsOf, type LitPicture } from '../../../src/render/lit';
import { BASE_FRAME, matches } from '../../../src/render/lit/family';
import { HEIGHTS } from '../../../src/render/lit/heights';
import { FAMILY } from '../../../src/render/lit/hulls/dreadnought';
import { hashOf, oldArt, oldPicture } from '../../../src/render/lit/old';
import { LIGHT } from '../../../src/content/tuning';
import { ARMOR_STAGES } from '../../../src/render/effects/statusFx';
import { ENEMY_TONES, hexOf, opaque, top } from './support';

/** The Dreadnought as lit pictures (render/lit/hulls/dreadnought.ts): what is particular to them. */

vi.mock('phaser', () => ({ default: { Textures: { CanvasTexture: class {} }, BlendModes: { ADD: 1 }, TintModes: { FILL: 1, MULTIPLY: 0 }, Scene: class {} } }));

const D = HEIGHTS.dreadnought;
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
  .filter(([key]) => matches('dn_*', key))
  .flatMap(([key, tex]) => (tex.frames.size ? [...tex.frames.keys()].map((f) => ({ name: `${key}#${f}`, key, frame: f as string | undefined })) : [{ name: key, key, frame: undefined }]));

describe('the Dreadnought as lit pictures', () => {
  it('redraws every old picture it owns, frame by frame, and nothing the old art lacks: its pending list is empty', () => {
    expect(FAMILY.pending).toEqual([]);
    expect(OLD.filter(({ name }) => !OWN.has(name)).map((o) => o.name)).toEqual([]);
    const names = new Set(OLD.map((o) => o.name));
    expect([...OWN.keys()].filter((n) => !names.has(n))).toEqual([]);
    expect(BASE_FRAME).toBe('__BASE');
  });

  it('draws each picture where the old one is (wear aside, which lays a dent where the old art laid it and its rim)', () => {
    const wrong: string[] = [];
    for (const { name, key, frame } of OLD) {
      const [mine, old] = [pic(name), oldPicture(oldArt().get(key)!, frame)!];
      if (mine.w !== old.w || mine.h !== old.h) wrong.push(`${name}: ${mine.w}x${mine.h}, old ${old.w}x${old.h}`);
      else if (!key.startsWith('dn_wear_') && opaque(mine).join() !== opaque(old).join()) wrong.push(name);
    }
    expect(wrong).toEqual([]);
  });

  it('cuts every plate from the hull, at its heights, and lays its wear on it, stage by stage', () => {
    const hull = pic('dn_hull');
    const covered = new Set<number>();
    for (const k of ['dn_plate_frontLeft', 'dn_plate_frontRight', 'dn_plate_rear']) {
      const p = pic(k);
      expect(opaque(p).length, k).toBeGreaterThan(50);
      for (const i of opaque(p)) {
        expect(hull.rgba.slice(i * 4, i * 4 + 4), k).toEqual(p.rgba.slice(i * 4, i * 4 + 4));
        expect(p.height[i], k).toBe(hull.height[i]);
        expect(covered.has(i), `${k} ${i} in two plates`).toBe(false);
        covered.add(i);
      }
    }
    for (const k of ['dn_wear_frontLeft', 'dn_wear_frontRight', 'dn_wear_rear']) {
      const plate = pic(k.replace('wear', 'plate'));
      let before = 0;
      for (let f = 0; f < ARMOR_STAGES; f++) {
        const w = pic(`${k}#${f}`);
        const marks = opaque(w);
        expect(marks.length, `${k} ${f}`).toBeGreaterThanOrEqual(before);
        before = marks.length;
        // It lies on the hull, in the plate's region, never higher than the hull there.
        for (const i of marks) {
          expect(hull.rgba[i * 4 + 3], `${k} ${f} ${i}`).toBeGreaterThan(0);
          expect(w.height[i]!, `${k} ${f} ${i}`).toBeLessThanOrEqual(hull.height[i]! + 1e-5);
          expect(plate.rgba[i * 4 + 3], `${k} ${f} ${i}`).toBeGreaterThan(0);
        }
      }
      expect(before, k).toBeGreaterThan(0);
    }
    expect([...FAMILY.overlays!].sort()).toEqual(['dn_wear_frontLeft', 'dn_wear_frontRight', 'dn_wear_rear', 'dn_wear_side']);
  });

  it('stands the four pods alike frame for frame, their outboard pair at the same track, and a wreck lower than a whole pod', () => {
    for (let f = 0; f < 4; f++) {
      expect(top(pic(`dn_tread#${f}`)), `${f}`).toBeCloseTo(D.skirt, 5);
      expect(top(pic(`dn_tread_outer#${f}`)), `${f}`).toBeCloseTo(D.skirt, 5);
    }
    for (const k of ['dn_tread', 'dn_tread_outer']) {
      const [whole, wreck] = [pic(`${k}#0`), pic(`${k}_wreck`)];
      const sum = (p: LitPicture) => p.height.reduce((a, b) => a + b, 0);
      expect(sum(wreck), k).toBeLessThan(sum(whole));
      // The track's top run stands at its height on every whole frame.
      expect(Math.max(...whole.height.filter((_, i) => i % whole.w === 10)), k).toBeGreaterThan(D.track - 1e-5);
    }
    // Over the Class II's: the tallest and heaviest of the six.
    expect(D.deck).toBeGreaterThan(S.deck);
    expect(D.track).toBeGreaterThan(S.track);
    expect(D.skirt).toBeGreaterThan(S.skirt);
  });

  it('lets a pod’s deck stand over its skirt, and the hull stand over every pod', () => {
    const hull = pic('dn_hull');
    expect(Math.min(...[...hull.height].filter((v) => v > 0))).toBeGreaterThan(D.skirt - 1e-5 - 0.5);
    expect(D.prow).toBeGreaterThan(D.skirt);
    expect(top(hull)).toBeLessThanOrEqual(D.spine + D.casemate + 1e-5);
  });

  it('sets the turret’s stub lower than the turret, charred, and the plow’s too', () => {
    for (const k of ['dn_turret', 'dn_plow']) {
      const [part, stub] = [pic(k), pic(`${k}_stub`)];
      for (const i of opaque(stub)) expect(stub.height[i]!, `${k} ${i}`).toBeLessThan(part.height[i]!);
      expect(top(stub), k).toBeLessThan(top(part));
    }
  });

  it('stacks the aft turret over the dorsal ring, which stands over the fore one', () => {
    // The gun rig raises the dorsal ring by `dorsal`; the view raises the aft over that.
    expect(S.dorsal).toBeGreaterThan(0);
    expect(D.aftOver).toBeGreaterThan(0);
    // The turret is the Class II's on its deck's terms: over the Dreadnought's deck once ridden.
    expect(top(pic('dn_turret')) + (D.deck - S.deck)).toBeGreaterThan(D.spine);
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

  it('puts every lamp over what would shade it: over its own deck and turret, and the main one over the barrels', () => {
    const lamps = hullLampsOf('dreadnought')!;
    const ride = D.deck - S.deck;
    // The prow's pair is over the fore turret's roof, and the guns the shared barrels carry (the tallest rides at `collar`).
    expect(lamps.prow!.z).toBeGreaterThan(top(pic('dn_turret')) + ride);
    expect(lamps.prow!.z).toBeGreaterThan(S.collar + ride);
    expect(lamps.turret!.z).toBeGreaterThan(S.collar + ride);
    expect(lamps.prow!.z).toBeGreaterThan(D.spine + D.casemate);
    // Both stand inside the hull's outline: on the deck beside the barrels' line, not under the aft stack.
    expect(lamps.prow!.inset).toBeLessThan(45 - 28);
    expect(Math.abs(lamps.turret!.side)).toBeGreaterThan(3);
  });

  it('is the player’s: no picture’s main tone is the enemy’s red', () => {
    const red = new Set<string>(Object.values(ENEMY_TONES));
    for (const [name, p] of OWN) expect(red.has(hexOf(p).dominant), name).toBe(false);
  });

  it('makes the same bytes twice', () => {
    const again = FAMILY.pictures!();
    const h = (e: readonly (readonly [string, unknown])[]) => e.map(([k, v]) => [k, (Array.isArray(v) ? v : [v]).map((p: LitPicture) => hashOf(`${p.w}x${p.h}`, p.rgba, p.height, p.under))]);
    expect(h(again)).toEqual(h(FAMILY.pictures!()));
  });
});
