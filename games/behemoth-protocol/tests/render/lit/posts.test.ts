import { describe, expect, it, vi } from 'vitest';
import type { LitPicture } from '../../../src/render/lit';
import { HEIGHTS } from '../../../src/render/lit/heights';
import { FACES, fallenFrame, FAMILY, FOOT, LIT_POSTS, POST_LOOKS, POST_REACH, SIZE, uprightFrame, VEC, type Face } from '../../../src/render/lit/terrain/posts';

/** Street lamps as lit pictures (render/lit/terrain/posts.ts): seen from straight above, upright each way, worn, and felled. */

// The heights read measurements that live beside the old art's Phaser code; nothing here draws.
vi.mock('phaser', () => ({ default: { Textures: { CanvasTexture: class {} }, BlendModes: { ADD: 1 }, TintModes: { FILL: 1, MULTIPLY: 0 }, Scene: class {} } }));

const ENTRIES = FAMILY.pictures!();
const FRAMES = ENTRIES[0]![1] as ReadonlyMap<string, LitPicture>;
const at = (p: LitPicture, x: number, y: number) => y * p.w + x;
const painted = (p: LitPicture, x: number, y: number) => x >= 0 && y >= 0 && x < p.w && y < p.h && p.rgba[at(p, x, y) * 4 + 3]! > 0;
const top = (p: LitPicture) => Math.max(...p.height);
const pixels = (p: LitPicture) => Array.from({ length: p.w * p.h }, (_, i) => i).filter((i) => p.rgba[i * 4 + 3]! > 0);
/** Where the head's middle is, from the foot, for a post facing `face`. */
const head = (face: Face) => [FOOT + VEC[face][0] * POST_REACH, FOOT + VEC[face][1] * POST_REACH] as const;

describe('street lamps, the lit pictures', () => {
  it('are one sheet of their own, LIT_POSTS, every frame the same size with the foot at its middle', () => {
    expect(ENTRIES.map(([key]) => key)).toEqual([LIT_POSTS]);
    expect(FAMILY.pending).toEqual([]);
    for (const [name, p] of FRAMES) {
      expect([p.w, p.h], name).toEqual([SIZE, SIZE]);
      expect(painted(p, FOOT, FOOT), `${name}: its foot`).toBe(true);
    }
  });

  it('holds a picture for every way a post faces, standing working and worn, and every way it lies felled, in each finish', () => {
    for (const look of POST_LOOKS) for (const face of FACES) expect(FRAMES.has(uprightFrame(look, face)), uprightFrame(look, face)).toBe(true);
    for (const look of POST_LOOKS) {
      for (const fell of FACES) {
        for (const arm of FACES) {
          if (arm === fell || VEC[arm][0] === -VEC[fell][0] && VEC[arm][1] === -VEC[fell][1]) continue;
          expect(FRAMES.has(fallenFrame(look, fell, arm)), fallenFrame(look, fell, arm)).toBe(true);
        }
      }
    }
    // Four looks four ways standing; three finishes (a bent one lies as any worn one) four ways, each its arm to either side.
    expect(FRAMES.size).toBe(4 * 4 + 3 * 4 * 2);
  });

  it('stands as tall as a two-storey house’s eaves or a little over: 8 to 12 game pixels', () => {
    for (const look of ['whole', 'worn'] as const) {
      for (const face of FACES) {
        const t = top(FRAMES.get(uprightFrame(look, face))!);
        expect(t).toBeGreaterThanOrEqual(HEIGHTS.building.eaves);
        expect(t).toBeLessThanOrEqual(12);
      }
    }
  });

  it('is a thin pole with open air under its arm and its head and none under the pole; its head over the road, the way the arm reaches', () => {
    for (const look of POST_LOOKS) {
      for (const face of FACES) {
        const p = FRAMES.get(uprightFrame(look, face))!;
        const name = uprightFrame(look, face);
        // The pole: one pixel standing on the ground, the tallest of the post.
        expect(p.under![at(p, FOOT, FOOT)], name).toBe(0);
        expect(p.height[at(p, FOOT, FOOT)], name).toBe(HEIGHTS.post.top);
        for (const i of pixels(p)) {
          if (i === at(p, FOOT, FOOT)) continue;
          expect(p.under![i]!, `${name} at ${i % p.w},${Math.floor(i / p.w)}`).toBeGreaterThan(0);
          expect(p.under![i]!, name).toBeLessThan(p.height[i]!);
        }
        // Everything but the pole lies out from it the way it faces.
        const [dx, dy] = VEC[face];
        for (const i of pixels(p)) {
          const [x, y] = [i % p.w, Math.floor(i / p.w)];
          expect((x - FOOT) * dx + (y - FOOT) * dy, name).toBeGreaterThanOrEqual(0);
        }
        if (look === 'whole' || look === 'worn') {
          const [hx, hy] = head(face);
          expect(painted(p, hx, hy), `${name}: its head`).toBe(true);
          // The light hangs in the open air under the head.
          expect(HEIGHTS.post.light).toBeLessThan(p.under![at(p, hx, hy)]!);
          expect(HEIGHTS.post.light).toBeGreaterThan(0);
        }
      }
    }
  });

  it('draws the wasteland’s dead ones worn, a few ways: the bent one hangs its head low, the headless one has none', () => {
    for (const face of FACES) {
      const [hx, hy] = head(face);
      const whole = FRAMES.get(uprightFrame('whole', face))!;
      const worn = FRAMES.get(uprightFrame('worn', face))!;
      const bent = FRAMES.get(uprightFrame('bent', face))!;
      const headless = FRAMES.get(uprightFrame('headless', face))!;
      expect(worn.rgba).not.toEqual(whole.rgba);
      expect(worn.height).toEqual(whole.height);
      expect(painted(headless, hx, hy)).toBe(false);
      expect(pixels(headless).length).toBeLessThan(pixels(worn).length);
      expect(painted(bent, hx, hy)).toBe(false);
      const low = Math.min(...pixels(bent).filter((i) => i !== at(bent, FOOT, FOOT)).map((i) => bent.height[i]!));
      expect(low).toBeLessThan(HEIGHTS.post.headUnder);
    }
  });

  it('lays a felled post flat on the ground the way it lies, its foot a stump, nothing held up', () => {
    for (const [name, p] of FRAMES) {
      if (!name.includes('.down.')) continue;
      expect(top(p), name).toBeLessThanOrEqual(2);
      expect(pixels(p).every((i) => p.under![i] === 0), name).toBe(true);
      const fell = name.split('.down.')[1]![0] as Face;
      const [dx, dy] = VEC[fell];
      expect(painted(p, FOOT + dx * 5, FOOT + dy * 5), `${name}: lies ${fell}`).toBe(true);
      expect(painted(p, FOOT - dx, FOOT - dy), `${name}: nothing behind its foot`).toBe(false);
    }
  });

  it('is made the same, byte for byte, every time', () => {
    const again = FAMILY.pictures!()[0]![1] as ReadonlyMap<string, LitPicture>;
    for (const [name, p] of FRAMES) {
      expect(again.get(name)!.rgba, name).toEqual(p.rgba);
      expect(again.get(name)!.height, name).toEqual(p.height);
    }
  });
});
