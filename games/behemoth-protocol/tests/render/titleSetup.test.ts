import { describe, expect, it, vi } from 'vitest';
import { CHASSIS } from '../../src/content/chassis';
import { DIFFICULTIES, DIFFICULTY_IDS } from '../../src/content/difficulties';
import { SECTOR_MAP } from '../../src/content/tuning';
import { HULL_CHOICES, setupSummary } from '../../src/scenes/TitleScene';

/** The title's run setup (SPEC §10, §5.5): what of the hull choice is text and order, not drawing. */

vi.mock('phaser', () => ({ default: { Scene: class {}, BlendModes: { ADD: 1 }, TintModes: { FILL: 1, MULTIPLY: 0 } } }));

describe('the run setup’s hull choice', () => {
  it('lists all six hulls, the Class II first (the one it opens on)', () => {
    expect(HULL_CHOICES).toEqual(['class2', 'lance', 'strider', 'skimmer', 'dreadnought', 'carrier']);
    expect(HULL_CHOICES[0]).toBe('class2');
  });

  it('gives every hull a line of its own, a line or two long on the narrowest screen', () => {
    const lines = HULL_CHOICES.map((id) => CHASSIS[id].blurb);
    expect(new Set(lines).size).toBe(HULL_CHOICES.length);
    // 480 wide less the margins, at 4 px a character: two lines' worth.
    for (const line of lines) expect(line.length).toBeLessThanOrEqual(2 * 116);
  });

  it('names the hull chosen in the summary, with the difficulty and the length', () => {
    for (const id of HULL_CHOICES) {
      for (const d of DIFFICULTY_IDS) {
        for (const n of SECTOR_MAP.sectorChoices) {
          const s = setupSummary(id, d, n);
          expect(s.startsWith(`${CHASSIS[id].name}.  ${DIFFICULTIES[d].name}: `)).toBe(true);
          expect(s).toContain(`${n} sector`);
        }
      }
    }
    expect(setupSummary('dreadnought', 'normal', 3)).toMatch(/^Dreadnought\. {2}Normal: .*\. {2}3 sectors: the standard run\.$/);
  });
});
