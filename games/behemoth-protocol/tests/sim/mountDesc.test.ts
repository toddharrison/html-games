import { describe, expect, it, vi } from 'vitest';
import { CHASSIS } from '../../src/content/chassis';
import { slot } from '../../src/content/hulls/class2';
import { mountDesc } from '../../src/scenes/DepotScene';

vi.mock('phaser', () => ({ default: { Scene: class {}, BlendModes: { ADD: 1 }, TintModes: { FILL: 1, MULTIPLY: 0 } } }));

/** The depot's words for where a mount fires (SPEC §5.2; the Lance's arcs, §5.5). */

/** A front mount with this arc. */
const front = (center: number, half: number) => slot('m', 'Mount', 'M', 'front', 40, {}, [0, 0], [center, half]);

describe('mountDesc', () => {
  it("the Lance's faces reach from across the centerline out to their own side", () => {
    expect(mountDesc(front(-24, 44))).toBe('fires ahead and out to the left (20 deg right to 68 deg left)');
    expect(mountDesc(front(24, 44))).toBe('fires ahead and out to the right (20 deg left to 68 deg right)');
  });

  it('its shoulders and bows, from dead ahead out to their own side', () => {
    expect(mountDesc(front(-45, 45))).toBe('fires ahead and out to the left (0 to 90 deg)');
    expect(mountDesc(front(45, 45))).toBe('fires ahead and out to the right (0 to 90 deg)');
    expect(mountDesc(front(-23, 23))).toBe('fires ahead and out to the left (0 to 46 deg)');
    expect(mountDesc(front(23, 23))).toBe('fires ahead and out to the right (0 to 46 deg)');
  });

  it('the rest as before: forward, a side, all round, a turret, a coax', () => {
    const c2 = CHASSIS.class2;
    const of = (id: string) => c2.hardpoints.find((s) => s.id === id) ?? c2.addonMounts[id as 'coax']!.hardpoint!;
    expect(mountDesc(of('prow'))).toBe('fires forward (+-70 deg)');
    expect(mountDesc(front(0, 15))).toBe('fires forward (+-15 deg)');
    expect(mountDesc(of('flankL'))).toBe('fires to the left');
    expect(mountDesc(of('spine'))).toBe('fires all round');
    expect(mountDesc(of('turret'))).toBe('turret, fires all round');
    expect(mountDesc(of('coax'))).toBe('coax, fires where the turret points');
    const dn = CHASSIS.dreadnought;
    expect(mountDesc(dn.hardpoints.find((s) => s.id === 'aftTurret')!)).toBe('turret, fires all round');
  });
});
