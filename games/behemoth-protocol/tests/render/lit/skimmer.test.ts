import { describe, expect, it, vi } from 'vitest';
import type { LitPicture } from '../../../src/render/lit';
import { BASE_FRAME, matches } from '../../../src/render/lit/family';
import { HEIGHTS } from '../../../src/render/lit/heights';
import { FAMILY } from '../../../src/render/lit/hulls/skimmer';
import { hashOf, oldArt, oldPicture } from '../../../src/render/lit/old';
import { ARMOR_STAGES } from '../../../src/render/effects/statusFx';
import { ENEMY_TONES, hexOf, opaque, top } from './support';

/** The Skimmer as lit pictures (render/lit/hulls/skimmer.ts): what is particular to it. */

vi.mock('phaser', () => ({ default: { Textures: { CanvasTexture: class {} }, BlendModes: { ADD: 1 }, TintModes: { FILL: 1, MULTIPLY: 0 }, Scene: class {} } }));

const H = HEIGHTS.skimmer;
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
  .filter(([key]) => matches('sk_*', key))
  .flatMap(([key, tex]) => (tex.frames.size ? [...tex.frames.keys()].map((f) => ({ name: `${key}#${f}`, key, frame: f as string | undefined })) : [{ name: key, key, frame: undefined }]))
  .filter(({ key, frame }) => !Object.keys(FAMILY.exempt).some((pattern) => matches(pattern, key, frame)));
const mass = (q: LitPicture) => q.height.reduce((a, b) => a + b, 0);

function inventory() {
  expect(FAMILY.pending).toEqual([]);
  expect(OLD.filter(({ name }) => !OWN.has(name)).map(({ name }) => name)).toEqual([]);
  const names = new Set(OLD.map(({ name }) => name));
  expect([...OWN.keys()].filter((n) => !names.has(n))).toEqual([]);
  expect(BASE_FRAME).toBe('__BASE');
}

function sameSizeAndFootprint(skip: (key: string) => boolean) {
  const wrong: string[] = [];
  for (const { name, key, frame } of OLD) {
    if (skip(key)) continue;
    const [mine, old] = [pic(name), oldPicture(oldArt().get(key)!, frame)!];
    if (mine.w !== old.w || mine.h !== old.h) wrong.push(`${name}: size`);
    else if (opaque(mine).join() !== opaque(old).join()) wrong.push(name);
  }
  expect(wrong).toEqual([]);
}

function platesAndWear(plates: string[], wears: Record<string, string>) {
  const hull = pic('sk_hull');
  for (const arc of plates) {
    const plate = pic(`sk_plate_${arc}`);
    expect(opaque(plate).length, arc).toBeGreaterThan(20);
    for (const i of opaque(plate)) {
      expect([...plate.rgba.subarray(i * 4, i * 4 + 4)], `${arc} ${i}`).toEqual([...hull.rgba.subarray(i * 4, i * 4 + 4)]);
      expect(plate.height[i]).toBe(hull.height[i]);
      expect(plate.under?.[i]).toBe(hull.under?.[i]);
    }
  }
  for (const [key, on] of Object.entries(wears)) {
    const surface = pic(on);
    for (let f = 0; f < ARMOR_STAGES; f++) {
      const wear = pic(`${key}#${f}`);
      expect(opaque(wear).length, `${key} ${f}`).toBeGreaterThan(0);
      for (const i of opaque(wear)) {
        expect(surface.rgba[i * 4 + 3], `${key} ${f}`).toBeGreaterThan(0);
        expect(wear.height[i]!, `${key} ${f}`).toBeLessThanOrEqual(surface.height[i]! + 1e-5);
        expect(wear.height[i]!, `${key} ${f}`).toBeGreaterThanOrEqual(surface.height[i]! - HEIGHTS.behemoth.dent - 1e-5);
      }
    }
    expect(FAMILY.overlays, key).toContain(key);
  }
  expect([...FAMILY.overlays!].sort()).toEqual(Object.keys(wears).sort());
}

function playersOwn() {
  const red = new Set<string>(Object.values(ENEMY_TONES));
  for (const [name, p] of OWN) {
    expect(red.has(hexOf(p).dominant), name).toBe(false);
    for (const c of ['#8fa4b6', '#c9d6e0', '#4c5d6c']) expect(hexOf(p).colors.has(c), `${name} ${c}`).toBe(false);
  }
}

function sameBytes() {
  const h = (e: readonly (readonly [string, unknown])[]) => hashOf(...e.flatMap(([k, v]) => [k, ...(Array.isArray(v) ? v : [v]).flatMap((p: LitPicture) => [p.rgba, p.height, p.under])]));
  expect(h(FAMILY.pictures!())).toBe(h(FAMILY.pictures!()));
}

describe('the Skimmer as lit pictures', () => {
  it('redraws every old picture it owns, frame by frame, and nothing the old art lacks: its pending list is empty', () => inventory());

  it('draws each picture where the old one is (the wear sheets aside)', () => {
    sameSizeAndFootprint((key) => key.startsWith('sk_wear_'));
  });

  it('cuts every plate from the deck and lays each wear sheet on its own surface', () => {
    platesAndWear(['frontLeft', 'frontRight', 'rear'], { sk_wear_frontLeft: 'sk_hull', sk_wear_frontRight: 'sk_hull', sk_wear_rear: 'sk_hull', sk_wear_flank: 'sk_hull' });
  });

  it('rides on its skirts: the skirts reach the ground and are solid, the deck stands over them, nothing has air under it', () => {
    for (const [name, p] of OWN) expect(p.under, name).toBeUndefined();
    const hem = (n: number) => Math.min(...opaque(pic(`sk_skirt#${n}`)).map((i) => pic(`sk_skirt#${n}`).height[i]!));
    for (let n = 0; n < 9; n++) expect(hem(n), `skirt ${n}`).toBeLessThanOrEqual(H.gap + 1e-5);
    expect(top(pic('sk_skirt#0'))).toBeLessThan(H.edge);
    expect(top(pic('sk_hull'))).toBeGreaterThan(top(pic('sk_skirt#0')));
    expect(H.deck).toBeLessThan(HEIGHTS.behemoth.deck);
  });

  it('flutters a skirt’s fingers in its heights as in its tones; a torn one has low gaps and frayed strands; a gone one hangs lower than a whole one', () => {
    const [a, b] = [pic('sk_skirt#0'), pic('sk_skirt#1')];
    expect(a.height.join()).not.toBe(b.height.join());
    for (const state of [1, 2]) {
      const torn = pic(`sk_skirt#${state * 3}`);
      const gaps = opaque(torn).filter((i) => torn.height[i] === H.gap);
      expect(gaps.length, `state ${state}`).toBeGreaterThan(0);
      expect(opaque(torn).some((i) => torn.rgba[i * 4] === 0x4d && torn.rgba[i * 4 + 1] === 0x55), `state ${state}`).toBe(true);
    }
    expect(mass(pic('sk_skirt_wreck'))).toBeLessThan(mass(a));
    expect(top(pic('sk_skirt_wreck'))).toBeLessThan(top(a));
  });

  it('turns a fan as three blades and a hub standing in their duct, every frame alike and none blurred', () => {
    const frames = [0, 1, 2, 3].map((f) => pic(`sk_fan#${f}`));
    for (const f of frames) {
      expect(top(f)).toBeCloseTo(H.hub, 1);
      expect(Math.min(...opaque(f).map((i) => f.height[i]!))).toBeGreaterThan(H.blade - 1e-5);
      expect(Math.max(...opaque(f).map((i) => f.rgba[i * 4 + 3]!))).toBe(255);
    }
    expect(new Set(frames.map((f) => f.rgba.join())).size).toBe(4);
    expect(new Set(frames.map((f) => opaque(f).length)).size).toBeLessThanOrEqual(2);
    // The blades stand in the duct, over its floor and under the deck's rim.
    expect(H.blade).toBeGreaterThan(H.edge - H.duct);
    expect(top(frames[0]!)).toBeLessThan(H.top);
  });

  it('leaves the Class II’s lamp places alone: nothing of the deck or its pods stands as high as the prow lamps', () => {
    expect(FAMILY.hullLamps).toBeUndefined();
    expect(top(pic('sk_hull'))).toBeLessThan(10);
  });

  it('is the player’s steel, with no enemy red', () => playersOwn());
  it('is the same bytes made twice', () => sameBytes());
});
