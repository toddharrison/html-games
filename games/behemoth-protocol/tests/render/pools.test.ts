import { describe, expect, it } from 'vitest';
import { decodeLight, encodeLight, lightHeights, type OpenLight } from '@html-games/light/webgl';
import { LIGHT } from '../../src/content/tuning';
import { Pools, type Pool } from '../../src/render/light/pools';

/**
 * The cheap pools (docs/features/12-streetlights.md "Streetlights"; render/light/pools.ts): a steady small
 * light on the ground, worked once into a picture fixed to the world, that on level ground is the light
 * it stands for, follows the view working only the rows that come in, and changes one pool's share
 * without working the rest again.
 */

const S = LIGHT.street;
const pool = (x: number, y: number, over: Partial<Pool> = {}): Pool => ({ x, y, z: 10, reach: S.reach, color: [S.color[0]!, S.color[1]!, S.color[2]!], strength: S.strength, add: S.add, ...over });

/** The same light as the light package's CPU twin works it on level ground with no sun, sky, or least light: its light (encoded) and what it adds, per pixel of a `w` × `h` window at (x0, y0). */
function twin(lights: OpenLight[], x0: number, y0: number, w: number, h: number): Uint8ClampedArray {
  const data = new Uint8Array(w * h);
  return lightHeights({ w, h, data }, { area: { x: x0, y: y0, w, h }, top: LIGHT.top, sun: { bearing: 0, elevation: 0, color: [0, 0, 0], strength: 0, sky: [0, 0, 0] }, lights, casters: 0, least: 0, steps: LIGHT.steps, shadow: LIGHT.shadow, added: true }, 'soft');
}
const asLight = (p: Pool): OpenLight => ({ x: p.x, y: p.y, z: p.z, color: p.color, strength: p.strength, add: p.add, reach: p.reach, shadows: false });

/** The picture's bytes in the world's order (its ring undone), light then added, for (x0, y0) to (x0 + w, y0 + h). */
function picture(p: Pools): Uint8ClampedArray {
  const out = new Uint8ClampedArray(p.bytes.length);
  for (let y = 0; y < p.h; y++) {
    const r = (((p.y0 + y) % p.h) + p.h) % p.h;
    for (const half of [0, p.h]) out.set(p.bytes.subarray((half + r) * p.w * 4, (half + r + 1) * p.w * 4), (half + y) * p.w * 4);
  }
  return out;
}

describe('a pool on level ground is the light it stands for', () => {
  it('within a byte of the light package\'s CPU twin at every pixel, light and added, for a lamp, a sickly lamp, and two that overlap', () => {
    const [w, h] = [96, 80];
    for (const lights of [[pool(40.5, 30.5)], [pool(40.5, 30.5, { color: [S.sick.color[0]!, S.sick.color[1]!, S.sick.color[2]!], strength: S.sick.strength, add: S.sick.add })], [pool(30.5, 40.5), pool(62.5, 34.5, { z: 4 })]]) {
      const p = new Pools(w, h);
      p.view(0, 0);
      lights.forEach((l, i) => p.set(`p${i}`, l));
      const cpu = twin(lights.map(asLight), 0, 0, w, h);
      const mine = picture(p);
      let most = 0;
      for (let i = 0; i < cpu.length; i++) if (i % 4 !== 3) most = Math.max(most, Math.abs(cpu[i]! - mine[i]!));
      expect(most).toBeLessThanOrEqual(1);
      // And it is a light: brightest under it, nothing at its reach.
      expect(p.at(40.5, 30.5).light[0]).toBeGreaterThan(0);
    }
  });

  it('adds as a light does: laid into a light already there, the sum is within a byte of the two worked together', () => {
    const [w, h] = [96, 80];
    const a = pool(40.5, 30.5);
    const b = pool(50.5, 36.5);
    const p = new Pools(w, h);
    p.view(0, 0);
    p.set('b', b);
    const one = twin([asLight(a)], 0, 0, w, h);
    const both = twin([asLight(a), asLight(b)], 0, 0, w, h);
    const mine = picture(p);
    let most = 0;
    for (let i = 0; i < w * h * 4; i++) if (i % 4 !== 3) most = Math.max(most, Math.abs(Math.min(255, one[i]! + mine[i]!) - both[i]!));
    expect(most).toBeLessThanOrEqual(1);
  });
});

describe('the picture follows the view', () => {
  /** A street of pools down the field, `n` of them `gap` px apart, alternating sides. */
  const street = (n: number, gap: number, x = 60): Pool[] => Array.from({ length: n }, (_, i) => pool(x + (i % 2 ? 6 : -6) + 0.5, -i * gap + 0.5));

  it('moved up a row at a time, it is the same picture as one worked afresh where it stands, and works only the rows that come in', () => {
    const [w, h] = [128, 96];
    const lamps = street(30, 32);
    const moving = new Pools(w, h);
    moving.view(0, 0);
    lamps.forEach((l, i) => moving.set(`s${i}`, l));
    moving.take();
    for (let y = 0; y > -300; y -= 3) {
      moving.view(0, y);
      const { worked } = moving.take();
      // Three rows came in: at most each pool's three rows, never the picture.
      expect(worked).toBeLessThanOrEqual(3 * lamps.length * (2 * S.reach));
      if (y % 60 === 0) {
        const fresh = new Pools(w, h);
        fresh.view(0, y);
        lamps.forEach((l, i) => fresh.set(`s${i}`, l));
        const [a, b] = [picture(moving), picture(fresh)];
        let most = 0;
        for (let i = 0; i < a.length; i++) most = Math.max(most, Math.abs(a[i]! - b[i]!));
        expect(most, `at ${y}`).toBeLessThanOrEqual(1);
      }
    }
    // Standing still, nothing is worked.
    moving.view(0, -297);
    expect(moving.take().worked).toBe(0);
  });

  it("a pool's share changed works its own square and nothing else, and at 0 its light is gone", () => {
    const [w, h] = [128, 96];
    const p = new Pools(w, h);
    p.view(0, 0);
    const lamps = street(4, 32, 60).map((l) => ({ ...l, y: l.y + 80 }));
    lamps.forEach((l, i) => p.set(`s${i}`, l));
    const before = picture(p);
    p.take();
    p.set('s1', lamps[1]!, 0.5);
    const side = 2 * (Math.ceil(S.reach) - 1) + 1;
    expect(p.take().worked).toBeLessThanOrEqual(side * side);
    expect(p.at(lamps[1]!.x, lamps[1]!.y).light[0]).toBeLessThan(decodeLight(before[(Math.floor(lamps[1]!.y) * w + Math.floor(lamps[1]!.x)) * 4]!));
    p.set('s1', lamps[1]!, 0);
    // As if it had never been: the other three alone.
    const others = new Pools(w, h);
    others.view(0, 0);
    lamps.forEach((l, i) => i !== 1 && others.set(`s${i}`, l));
    const [a, b] = [picture(p), picture(others)];
    let most = 0;
    for (let i = 0; i < a.length; i++) most = Math.max(most, Math.abs(a[i]! - b[i]!));
    expect(most).toBeLessThanOrEqual(1);
    // Let go, the same.
    p.set('s1', null);
    expect(p.size).toBe(3);
  });

  it('a pool beyond the picture costs nothing until its rows come in; ten times the pools beyond it work nothing more', () => {
    const [w, h] = [128, 96];
    const work = (n: number) => {
      const p = new Pools(w, h);
      p.view(0, 0);
      // A street in view, and `n` streets' pools far up the field.
      street(4, 32).forEach((l, i) => p.set(`near${i}`, { ...l, y: l.y + 80 }));
      for (let k = 0; k < n; k++) street(40, 32, 20 + (k % 5) * 20).forEach((l, i) => p.set(`far${k}:${i}`, { ...l, y: l.y - 1000 - 40 * k }));
      p.take();
      let worked = 0;
      for (let y = 0; y > -30; y--) {
        p.view(0, y);
        worked += p.take().worked;
      }
      return worked;
    };
    expect(work(10)).toBe(work(1));
  });

  it('a pool kept to a box lights only inside it, the same there as without the box; with no box nothing changes', () => {
    const [w, h] = [96, 80];
    const l = pool(40.5, 30.5, { reach: 14, z: 3 });
    const box = { x0: 32, y0: 30, x1: 60, y1: 48 };
    const [open, kept] = [new Pools(w, h), new Pools(w, h)];
    for (const p of [open, kept]) p.view(0, 0);
    open.set('a', l);
    kept.set('a', { ...l, clip: box });
    const [a, b] = [picture(open), picture(kept)];
    let lit = 0;
    for (let y = 0; y < h; y++)
      for (let x = 0; x < w; x++) {
        const inside = x >= box.x0 && x < box.x1 && y >= box.y0 && y < box.y1;
        for (const half of [0, h]) {
          const i = ((half + y) * w + x) * 4;
          for (let c = 0; c < 3; c++) expect(b[i + c]).toBe(inside ? a[i + c] : 0);
          expect(b[i + 3]).toBe(a[i + 3]);
          if (inside && a[i]! > 0) lit++;
        }
      }
    expect(lit).toBeGreaterThan(50);
    // Without a box, the bytes as a pool with none (the streetlights' own).
    const none = new Pools(w, h);
    none.view(0, 0);
    none.set('a', { ...l, clip: undefined });
    expect(picture(none)).toEqual(a);
  });

  it('the same light, encoded as the light picture holds it', () => {
    const p = new Pools(64, 64);
    p.view(0, 0);
    const l = pool(20.5, 20.5);
    p.set('a', l);
    const { light } = p.at(20.5, 20.5);
    expect(Math.round((light[0] / 2) * 255)).toBe(encodeLight(l.color[0] * l.strength));
  });
});
