import { describe, expect, it, vi } from 'vitest';
import type { LitPicture } from '../../../src/render/lit';
import { BASE_FRAME, matches } from '../../../src/render/lit/family';
import { HEIGHTS } from '../../../src/render/lit/heights';
import { FAMILY } from '../../../src/render/lit/hulls/strider';
import { hashOf, oldArt, oldPicture } from '../../../src/render/lit/old';
import { ARMOR_STAGES } from '../../../src/render/effects/statusFx';
import { ENEMY_TONES, hexOf, opaque, top } from './support';

/** The Strider as lit pictures (render/lit/hulls/strider.ts): what is particular to it. */

vi.mock('phaser', () => ({ default: { Textures: { CanvasTexture: class {} }, BlendModes: { ADD: 1 }, TintModes: { FILL: 1, MULTIPLY: 0 }, Scene: class {} } }));

const H = HEIGHTS.strider;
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
  .filter(([key]) => matches('st_*', key))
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
  const hull = pic('st_hull');
  for (const arc of plates) {
    const plate = pic(`st_plate_${arc}`);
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

describe('the Strider as lit pictures', () => {
  it('redraws every old picture it owns, frame by frame, and nothing the old art lacks: its pending list is empty', () => inventory());

  it('draws each picture where the old one is (the legs’ sheet and the wear aside: a leg’s painted foot shadow is gone)', () => {
    sameSizeAndFootprint((key) => key.startsWith('st_wear_') || key === 'st_leg');
  });

  it('cuts every plate from the hull and lays each wear sheet on its own surface', () => {
    platesAndWear(['frontLeft', 'frontRight', 'rear'], {
      st_wear_frontLeft: 'st_hull',
      st_wear_frontRight: 'st_hull',
      st_wear_rear: 'st_hull',
      st_wear_flank: 'st_hull',
    });
  });

  it('slings the body high: open air under every pixel of it and its plates, down to its belly, over the legs’ feet and under its roof', () => {
    for (const key of ['st_hull', 'st_plate_frontLeft', 'st_plate_frontRight', 'st_plate_rear']) {
      const p = pic(key);
      expect(p.under, key).toBeDefined();
      for (const i of opaque(p)) {
        expect(p.under![i]!, `${key} ${i}`).toBeCloseTo(H.belly, 5);
        expect(p.height[i]! - p.under![i]!, `${key} ${i}`).toBeGreaterThanOrEqual(1 - 1e-5);
      }
    }
    expect(H.belly).toBeGreaterThan(H.foot + H.round);
    expect(top(pic('st_hull'))).toBeLessThanOrEqual(H.spine + H.knuckle + H.eye + 1e-5);
    expect(top(pic('st_hull'))).toBeGreaterThan(HEIGHTS.behemoth.deck + 1);
  });

  it('gives the body’s lifted leg air under its foot and the low part of its shin; a planted one, a wreck, the hatch, and the wear have none', () => {
    for (const [name, p] of OWN) {
      const frame = /^st_leg#(\d+)$/.exec(name);
      if (frame) {
        // Frames run sound planted (0-4), sound lifted (5-9), damaged planted (10-14), damaged lifted (15-19).
        const lifted = Math.floor(Number(frame[1]) / 5) % 2 === 1;
        expect(p.under !== undefined, name).toBe(lifted);
        if (p.under) for (const i of opaque(p)) if (p.under[i]! > 0) expect(p.height[i]! - p.under[i]!, name).toBeGreaterThanOrEqual(1 - 1e-5);
      } else if (!/^st_(hull|plate_)/.test(name)) expect(p.under, name).toBeUndefined();
    }
  });

  it('stands the legs: knee over the body, planted foot on the ground, lifted foot and knee higher, a wreck folded low', () => {
    const tops = (n: number) => top(pic(`st_leg#${n}`));
    for (let off = 0; off < 5; off++) {
      expect(tops(off + 5), `off ${off}`).toBeGreaterThan(tops(off));
      expect(tops(off), `off ${off}`).toBeGreaterThan(H.spine);
      expect(tops(off + 10), `damaged ${off}`).toBeCloseTo(tops(off), 5);
    }
    expect(top(pic('st_leg_wreck'))).toBeLessThan(H.edge);
    // No painted foot shadow: every pixel is the leg's own tone.
    for (let n = 0; n < 20; n++) for (const i of opaque(pic(`st_leg#${n}`))) expect(pic(`st_leg#${n}`).height[i]!).toBeGreaterThan(0);
    expect(mass(pic('st_leg_wreck'))).toBeGreaterThan(0);
  });

  it('holds the hatch in its three states, each standing on the roof', () => {
    for (let f = 0; f < 3; f++) {
      const p = pic(`st_hatch#${f}`);
      expect(opaque(p).length).toBe(49);
      expect(Math.min(...opaque(p).map((i) => p.height[i]!))).toBeGreaterThan(H.edge);
    }
    expect(top(pic('st_hatch#1'))).toBeGreaterThan(top(pic('st_hatch#0')));
  });

  it('puts the prow lamps on the head’s shoulders, over everything ahead of them', () => {
    const lamp = FAMILY.hullLamps!.strider!.prow!;
    const hull = pic('st_hull');
    const x0 = 27 - lamp.inset + 20;
    for (const i of opaque(hull)) if (i % hull.w >= x0 - 3) expect(hull.height[i]!, `${i}`).toBeLessThan(lamp.z);
    expect(lamp.z).toBeGreaterThan(H.spine);
  });

  it('exempts the footprint, a flat stain', () => {
    expect(Object.keys(FAMILY.exempt)).toEqual(['st_foot']);
  });

  it('is the player’s steel, with no enemy red', () => playersOwn());
  it('is the same bytes made twice', () => sameBytes());
});
