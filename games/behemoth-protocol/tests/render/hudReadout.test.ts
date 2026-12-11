import { describe, expect, it, vi } from 'vitest';
import { CHASSIS, type ChassisId } from '../../src/content/chassis';
import { boundsOf, hullArt, SCHEMATIC_MID, schematicBoxes, schematicScale } from '../../src/render/hulls';

/** The battle HUD's right panel (render/hud.ts): how big the machine is drawn. */

vi.mock('phaser', () => ({ default: { BlendModes: { ADD: 1 }, TintModes: { FILL: 1, MULTIPLY: 0 } } }));

describe("the HUD's schematic", () => {
  const HULLS = Object.keys(CHASSIS) as ChassisId[];
  /** The right panel's width and height at each resolution (config.ts `battleLayout`: a 16 px tile). */
  const PANELS = { 480: [96, 270], 576: [120, 324], 640: [128, 360] } as const;

  it('is drawn at twice its boxes on every hull at 576 and 640, with every add-on and a trailer inside the panel', () => {
    for (const res of [576, 640] as const) {
      const [w, h] = PANELS[res];
      for (const id of HULLS) {
        const s = hullArt(id).schematic;
        expect(schematicScale(s, w, h - 110), `${id} at ${res}`).toBe(2);
        const all = boundsOf(schematicBoxes(s));
        expect((SCHEMATIC_MID - all.x) * 2, `${id} at ${res}: left`).toBeLessThanOrEqual(w / 2 - 2);
        expect((all.x + all.w - SCHEMATIC_MID) * 2, `${id} at ${res}: right`).toBeLessThanOrEqual(w / 2 - 2);
      }
    }
  });

  it("stays at its boxes' own size where the hull's whole drawing would not fit doubled", () => {
    const [w, h] = PANELS[480];
    expect(schematicScale(hullArt('class2').schematic, w, h - 110)).toBe(1);
    expect(schematicScale(hullArt('strider').schematic, w, h - 110)).toBe(2);
    // Wide enough, but no height for it.
    expect(schematicScale(hullArt('class2').schematic, 120, 150)).toBe(1);
  });
});
