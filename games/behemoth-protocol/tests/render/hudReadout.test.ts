import { describe, expect, it, vi } from 'vitest';
import { CHASSIS, type ChassisId } from '../../src/content/chassis';
import { boundsOf, hullArt, SCHEMATIC_MID, schematicBoxes, schematicScale } from '../../src/render/hulls';
import { endlessTally } from '../../src/render/hud/hud';
import { SCALE } from '../../src/content/tuning';
import { endlessWorldOptions, stepSupplyLine } from '../../src/sim/endless';
import { createWorld, START_X } from '../../src/sim/world';
import { charsIn } from '../../src/render/text/textLayout';

/** The battle HUD's right panel (render/hud/hud.ts): how big the machine is drawn. */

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

describe("an endless run's tally (render/hud/hud.ts)", () => {
  it('counts the salvage earned (what scores, not the kills), the distance covered, and down to the next supply line, where a battle counts to the exit', () => {
    const w = createWorld(endlessWorldOptions(5, 'class2', 324, 21));
    expect(endlessTally(w, 0)).toEqual(['Salvage 0', 'Distance 0m', 'Line 1 in 2500m']);
    w.behemoth.x = START_X + 432.1 * SCALE.unitsPerMetre;
    w.stats.kills = 57;
    w.stats.salvage = 1234;
    expect(endlessTally(w, 0)).toEqual(['Salvage 1,234', 'Distance 432m', 'Line 1 in 2068m']);
    // Salvage still flying to the hull is counted when it lands, as in a battle.
    expect(endlessTally(w, 34)[0]).toBe('Salvage 1,200');
    expect(endlessTally(w, 0).join(' ')).not.toMatch(/Kills/);
    // Over it: the next one, 2,500 m on.
    w.behemoth.x = w.endless!.nextX;
    stepSupplyLine(w);
    expect(endlessTally(w, 0)[2]).toBe('Line 2 in 2500m');
  });

  it('fits the narrowest right panel at the farthest a run will go', () => {
    const w = createWorld(endlessWorldOptions(5, 'class2', 324, 21, { startLine: 400 }));
    w.stats.salvage = 12345678;
    w.behemoth.x += 2499.9 * SCALE.unitsPerMetre;
    expect(endlessTally(w, 0)[1]).toBe('Distance 1,002,499m');
    expect(endlessTally(w, 0)[0]).toBe('Salvage 12,345,678');
    // The right panel at 480: 96 px less its margins.
    for (const line of endlessTally(w, 0)) expect(line.length, line).toBeLessThanOrEqual(charsIn(96 - 12));
  });
});
