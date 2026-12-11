import { describe, expect, it, vi } from 'vitest';
import { CHASSIS, type ChassisId } from '../../src/content/chassis';
import { damageReport, type ReportPart } from '../../src/render/hud';
import { boundsOf, hullArt, SCHEMATIC_MID, schematicBoxes, schematicScale } from '../../src/render/hulls';

/** The battle HUD's right panel (render/hud.ts): what the damage report names, and how big the machine is drawn. */

vi.mock('phaser', () => ({ default: { BlendModes: { ADD: 1 }, TintModes: { FILL: 1, MULTIPLY: 0 } } }));

const part = (name: string, health: number): ReportPart => ({ name, health, ids: [name] });
const names = (r: { rows: ReportPart[] }) => r.rows.map((p) => p.name);

describe("the HUD's damage report", () => {
  it('is empty while every part is green on the schematic', () => {
    expect(damageReport([part('Reactor', 1), part('Sensors', 0.61), part('Turret', 0.9)], 6)).toEqual({ rows: [], more: 0 });
  });

  it("names what's amber or worse, a part that's gone too, in the machine's order", () => {
    const parts = [part('Reactor', 1), part('Treads', 0.6), part('Sensors', 0), part('Turret', 0.9), part('Prow', 0.1), part('Spine', 0.3)];
    const report = damageReport(parts, 6);
    expect(names(report)).toEqual(['Treads', 'Sensors', 'Prow', 'Spine']);
    expect(report.more).toBe(0);
  });

  it('gives its rows to the worst of the parts still working when there are more than fit, still in order, and says how many are left out', () => {
    const parts = [part('Treads', 0.5), part('Sensors', 0.2), part('Turret', 0.55), part('Prow', 0), part('Spine', 0.3), part('Coax', 0.4)];
    // Four lines: three parts and the line that says how many more. The part that's gone gives way first.
    const report = damageReport(parts, 4);
    expect(names(report)).toEqual(['Sensors', 'Spine', 'Coax']);
    expect(report.more).toBe(3);
    // One that's gone keeps a row once the working ones have theirs.
    expect(names(damageReport(parts, 6))).toEqual(['Treads', 'Sensors', 'Turret', 'Prow', 'Spine', 'Coax']);
    expect(names(damageReport([part('Prow', 0), part('Spine', 0), part('Coax', 0.4)], 2))).toEqual(['Coax']);
    expect(damageReport(parts, 1)).toEqual({ rows: [], more: 6 });
  });
});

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
