import { describe, expect, it } from 'vitest';
import type { Enemy } from '../../src/sim/entities';
import { AIR_DEPTH, JUMP_LOOK, jumpLook, markerAlpha } from '../../src/render/views/jumpView';
import { BOARDER_DEPTH } from '../../src/render/views/sapperView';

describe('a jump trooper as drawn (jumpLook)', () => {
  it('stands on its shadow on the ground, jets off, among the units', () => {
    const look = jumpLook(false, 0, 0);
    expect(look).toMatchObject({ key: 'jt_ground', scale: 1, depth: 3 });
    expect(look.shadow).toMatchObject(JUMP_LOOK.shadow.ground);
    // Its shadow under it, under the units.
    expect(look.shadow.depth).toBeLessThan(look.depth);
  });

  it('rises off its shadow and grows to the top of the leap, and comes back down the same way', () => {
    const at = (h: number) => jumpLook(true, h, 0);
    const gap = (h: number) => Math.hypot(at(h).shadow.x, at(h).shadow.y);
    expect(gap(0.5)).toBeGreaterThan(gap(0));
    expect(gap(1)).toBeGreaterThan(gap(0.5));
    expect(at(1).shadow).toMatchObject(JUMP_LOOK.shadow.top);
    expect(at(0.5).scale).toBeGreaterThan(1);
    expect(at(1).scale).toBeCloseTo(JUMP_LOOK.apexScale);
    // The shadow falls down and to the right of it, as every shadow on the field does, and shrinks.
    expect(at(1).shadow.x).toBeGreaterThan(0);
    expect(at(1).shadow.y).toBeGreaterThan(0);
    expect(at(1).shadow.scale).toBeLessThan(at(0).shadow.scale);
    // Out of range heights are held to the leap's.
    expect(at(2)).toEqual(at(1));
  });

  it('flares its jets in the air, flickering between two frames', () => {
    const keys = new Set([0, 0.03, 0.07, 0.1, 0.14].map((c) => jumpLook(true, 0.5, c).key));
    expect([...keys].sort()).toEqual(['jt_air_a', 'jt_air_b']);
  });

  it('is drawn in the air over the hull (5) and boarders, its shadow over the hull; under the night veil (5.8) and the drones (7)', () => {
    const look = jumpLook(true, 1, 0);
    expect(look.depth).toBe(AIR_DEPTH);
    expect(AIR_DEPTH).toBeGreaterThan(BOARDER_DEPTH);
    expect(AIR_DEPTH).toBeLessThan(5.8);
    expect(look.shadow.depth).toBeGreaterThan(5);
    expect(look.shadow.depth).toBeLessThan(AIR_DEPTH);
  });
});

describe('its markers while it is up (markerAlpha)', () => {
  it('dims them in the air, never to nothing, and leaves them as any unit’s on the ground', () => {
    const up = { air: 0.4 } as Enemy;
    const down = {} as Enemy;
    expect(markerAlpha(down)).toBe(1);
    expect(markerAlpha(up)).toBeGreaterThan(0);
    expect(markerAlpha(up)).toBeLessThan(0.5);
  });
});
