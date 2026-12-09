import { describe, expect, it, vi } from 'vitest';
import { STRIDER } from '../../src/content/hulls/strider';
import { CORNERS, knuckle, LEG_SHEET, legJoints, legPlace, OFFSETS } from '../../src/render/hulls/strider';

/** The Strider's legs line up with its body on every corner: one sheet drawn fore-left, placed and mirrored to the other three. */

// The hull's battle view uses Phaser's constants; nothing here draws.
vi.mock('phaser', () => ({ default: { BlendModes: { ADD: 1 }, TintModes: { FILL: 1, MULTIPLY: 0 } } }));

type Point = { x: number; y: number };

/** Where a point of the fore-left sheet (in hull units) is drawn on corner `c`'s sprite: its place, flipped about the sprite's center. */
function drawnAt(c: (typeof CORNERS)[number], p: Point): Point {
  const home = legPlace(CORNERS[0]);
  const at = legPlace(c);
  return { x: at.x + (at.flipX ? -1 : 1) * (p.x - home.x), y: at.y + (at.flipY ? -1 : 1) * (p.y - home.y) };
}

const FRAMES = [false, true].flatMap((lifted) => OFFSETS.map((off) => ({ lifted, off })));

describe('Strider legs', () => {
  it("draws every frame's hip on the body's knuckle, on all four corners", () => {
    for (const c of CORNERS) {
      for (const { lifted, off } of FRAMES) expect(drawnAt(c, legJoints(lifted, off).hip)).toEqual(knuckle(c));
    }
  });

  it('draws each leg on its own side and end of the hull, with its foot planted at the sim’s foot', () => {
    STRIDER.drive.sets.forEach((set, i) => {
      const c = CORNERS[i]!;
      const foot = drawnAt(c, legJoints(false, 0).foot);
      const anchor = set.anchors[0]!;
      // Within the pixel the sim's point is the corner of.
      expect(Math.abs(foot.x - anchor.x)).toBeLessThanOrEqual(0.5);
      expect(Math.abs(foot.y - anchor.y)).toBeLessThanOrEqual(0.5);
      const hip = knuckle(c);
      expect(Math.sign(hip.x)).toBe(Math.sign(anchor.x));
      expect(Math.sign(hip.y)).toBe(Math.sign(anchor.y));
    });
  });

  it('mirrors the fore-left place exactly: the sheet sits on whole pixels and its center on the mirror lines', () => {
    for (const c of CORNERS) {
      const at = legPlace(c);
      expect(Math.abs(at.x)).toBe(LEG_SHEET.x + LEG_SHEET.w / 2);
      expect(Math.abs(at.y)).toBe(-(LEG_SHEET.y + LEG_SHEET.h / 2));
      expect(Number.isInteger(at.x - LEG_SHEET.w / 2) && Number.isInteger(at.y - LEG_SHEET.h / 2)).toBe(true);
    }
  });

  it('keeps every joint, and the plating round it, inside the sheet', () => {
    const margin = 2.5;
    for (const { lifted, off } of FRAMES) {
      for (const p of Object.values(legJoints(lifted, off))) {
        expect(p.x - margin).toBeGreaterThanOrEqual(LEG_SHEET.x);
        expect(p.x + margin).toBeLessThanOrEqual(LEG_SHEET.x + LEG_SHEET.w);
        expect(p.y - margin).toBeGreaterThanOrEqual(LEG_SHEET.y);
        expect(p.y + margin).toBeLessThanOrEqual(LEG_SHEET.y + LEG_SHEET.h);
      }
    }
  });
});
