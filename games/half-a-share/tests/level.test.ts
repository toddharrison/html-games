// The placeholder level (M0 item 6, SPEC 8.1, 8.7): what its rule guarantees, on many seeds.

import { describe, expect, it } from 'vitest';
import { DETAIL, KIND, KINDS, LEVEL } from '../src/content/deep.ts';
import { distances, type Level, walkable } from '../src/sim/deep/level.ts';
import { glowSources, lightGrid } from '../src/sim/deep/light.ts';
import { fieldOf, seen, sightOf } from '../src/sim/light.ts';
import { SEE } from '../src/content/light.ts';
import { newGame } from '../src/sim/newGame.ts';
import { hashState } from '../src/sim/step.ts';

const SEEDS = Array.from({ length: 60 }, (_, i) => `level-${i}`);
const levelOf = (seed: string): Level => newGame({ seed }).level;
const idx = (l: Level, p: { x: number; y: number }) => p.y * l.w + p.x;

describe('the placeholder level', () => {
  it('is the seed\'s: the same seed the same level, another seed another', () => {
    expect(hashState(newGame({ seed: 'a' }))).toBe(hashState(newGame({ seed: 'a' })));
    expect(JSON.stringify(levelOf('a').kind)).not.toBe(JSON.stringify(levelOf('b').kind));
  });

  for (const seed of SEEDS) {
    it(`holds on seed ${seed}`, () => {
      const l = levelOf(seed);
      expect(l.kind.length).toBe(LEVEL.w * LEVEL.h);
      // The edge is rock, but for the adit's mouth on the hillside (x = 0).
      for (let x = 0; x < l.w; x++) for (const y of [0, l.h - 1]) expect(KINDS[l.kind[y * l.w + x]!]!.opaque, `${x},${y}`).toBe(true);
      for (let y = 0; y < l.h; y++) {
        if (y !== l.mouth.y && y !== l.mouth.y + 1) expect(KINDS[l.kind[y * l.w]!]!.opaque, `0,${y}`).toBe(true);
        expect(KINDS[l.kind[y * l.w + l.w - 1]!]!.opaque).toBe(true);
      }
      expect(l.kind[idx(l, l.mouth)]).toBe(KIND.gallery);
      // From the mouth, the breakthrough, the crystal's front, and every walkable tile can be walked to.
      const d = distances(l, [l.mouth], (i) => walkable(l, i));
      expect(d[idx(l, l.breakthrough)]).toBeGreaterThan(0);
      expect(d[idx(l, l.crystalFront)]).toBeGreaterThan(0);
      for (let i = 0; i < l.kind.length; i++) if (walkable(l, i)) expect(d[i], `tile ${i % l.w},${Math.floor(i / l.w)}`).toBeGreaterThanOrEqual(0);
      // The chamber has a pool, rimstone, formations, and glow-worms; one crystal in the wall.
      const n = (k: number) => l.kind.filter((v) => v === k).length;
      expect(n(KIND.water)).toBeGreaterThan(5);
      expect(n(KIND.crystal)).toBe(1);
      expect(l.kind[idx(l, l.crystal)]).toBe(KIND.crystal);
      expect(n(KIND.column) + n(KIND.stalagmite)).toBeGreaterThan(0);
      expect(l.glow.some((g) => g > 0)).toBe(true);
      // Glow-worms are where the air is still, never by the breakthrough.
      const draught = distances(l, [l.breakthrough], (i) => !KINDS[l.kind[i]!]!.opaque);
      for (let i = 0; i < l.glow.length; i++) if (l.glow[i]! > 0) expect(draught[i]).toBeGreaterThanOrEqual(LEVEL.wormStill);
      // The mine: timber and rails along the dug way, a cart on the rails.
      const has = (bit: number) => l.detail.some((v) => (v & bit) !== 0);
      expect(has(DETAIL.timber) && has(DETAIL.rail)).toBe(true);
      for (let i = 0; i < l.detail.length; i++) if (l.detail[i]! & DETAIL.rail) expect(l.kind[i]).toBe(KIND.gallery);
    });
  }

  it('is seen by the light as its kinds say, with its glows as weak sources', () => {
    const l = levelOf('light');
    const g = lightGrid(l);
    expect(g.opaque[idx(l, l.crystal)]).toBe(1);
    expect(g.opaque[idx(l, l.mouth)]).toBe(0);
    const s = glowSources(l);
    expect(s.length).toBe(l.glow.filter((v) => v > 0).length + 2);
  });

  it('is known only where it is lit and in sight: no glow-worms through the rock', () => {
    for (const seed of SEEDS.slice(0, 20)) {
      const s = newGame({ seed });
      const l = s.level;
      const field = fieldOf(s);
      const sight = sightOf(s, 0);
      const b = s.bodies[0]!;
      expect(seen(field, sight, b.y * l.w + b.x)).toBe(true);
      // From the mouth the cave's glow-worms are lit, and out of sight behind the adit's rock.
      const worms = l.glow.flatMap((g, i) => (g > 0 ? [i] : []));
      expect(worms.every((i) => field.total[i]! > 0)).toBe(true);
      expect(worms.some((i) => field.total[i]! >= SEE)).toBe(true);
      expect(worms.filter((i) => seen(field, sight, i)).length).toBeLessThan(worms.length / 2);
    }
  });
});
