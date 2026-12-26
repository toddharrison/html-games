import { describe, expect, it, vi } from 'vitest';
import { CONDITION_IDS } from '../../src/content/conditions';
import { conditionBadge, MAP_ICON, modeBadge, riverMark, type FillRect } from '../../src/render/oldPictures/mapArt';
import { defendersLine, groundLine } from '../../src/render/text/mapIntel';
import { generateMap, hiddenIntel, INTEL_FIELDS, setRivers, type BattleIntel } from '../../src/sim/sectorMap';

vi.mock('phaser', () => ({ default: { Textures: { CanvasTexture: class {} }, Scene: class {} } }));

/** A river battle on the sector map, as the player is told of it (SPEC §W2): the intel's words and the icon's mark. */

describe("a river battle's intel", () => {
  it('the ground line ends "along a river" and the defenders line "with boats", near or far, in any fog, at any sensor grade', () => {
    let seen = 0;
    for (const seed of [3, 17, 404, 9001, 31337]) {
      const map = generateMap(seed, 'interdiction', 5);
      setRivers(map, 'all');
      for (const sector of map.sectors) {
        for (const n of sector.nodes) {
          const intel = n.battle;
          if (!intel) continue;
          for (const near of [true, false]) {
            for (const sensors of [1, 2, 3]) {
              const hidden = hiddenIntel(intel, near, sensors);
              const ground = groundLine(intel, sector.biome, hidden.includes('approach'));
              const defenders = defendersLine(intel, hidden.includes('doctrine'));
              expect(ground.endsWith(', along a river')).toBe(!!intel.river);
              expect(defenders.endsWith(', with boats')).toBe(!!intel.river);
              if (intel.river) seen++;
            }
          }
        }
      }
    }
    expect(seen).toBeGreaterThan(100);
  });

  it('each field hidden in turn: the rest reads as before, and the river is said either way', () => {
    const intel: BattleIntel = { seed: 1, approach: 'river', doctrine: 'longGuns', mode: 'assault', strength: 'normal', threat: 8, salvage: 60, cache: false, fog: [...INTEL_FIELDS], deep: [], condition: null, river: true };
    const { river: _r, ...plain } = intel;
    expect(groundLine(intel, 'temperate', false)).toBe('River crossing, along a river');
    expect(groundLine(intel, 'temperate', true)).toBe('?, along a river');
    expect(groundLine({ ...intel, approach: null }, 'desert', false)).toBe('Desert mix, along a river');
    expect(defendersLine(intel, false)).toBe('Long guns: missiles and artillery, with boats');
    expect(defendersLine(intel, true)).toBe('?, with boats');
    expect(groundLine(plain, 'temperate', false)).toBe('River crossing');
    expect(groundLine(plain, 'temperate', true)).toBe('?');
    expect(defendersLine(plain, false)).toBe('Long guns: missiles and artillery');
    expect(defendersLine(plain, true)).toBe('?');
  });
});

/** The pixels a badge fills, as `x,y` keys, each with its colour. */
function drawn(draw: (fill: FillRect) => void): Map<string, string> {
  const px = new Map<string, string>();
  draw((x, y, w, h, color) => {
    for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) px.set(`${x + i},${y + j}`, color);
  });
  return px;
}

describe("a river battle's mark on its icon", () => {
  const [x, y] = [100, 100];
  const mark = drawn((f) => riverMark(f, x, y));

  it('sits at the foot of the icon, clear of the condition badge and the mode letter, in blue with a light crest and an ink outline', () => {
    const xs = [...mark.keys()].map((k) => Number(k.split(',')[0]));
    const ys = [...mark.keys()].map((k) => Number(k.split(',')[1]));
    expect(Math.min(...xs)).toBeGreaterThanOrEqual(x - MAP_ICON / 2);
    expect(Math.max(...xs)).toBeLessThan(x + MAP_ICON / 2);
    expect(Math.min(...ys)).toBeGreaterThan(y);
    expect(Math.max(...ys)).toBeLessThanOrEqual(y + MAP_ICON / 2);
    const others = [...CONDITION_IDS.map((c) => drawn((f) => conditionBadge(f, x, y, c))), drawn((f) => modeBadge(f, x, y))];
    for (const badge of others) for (const k of badge.keys()) expect(mark.has(k)).toBe(false);
    const colors = new Set(mark.values());
    expect(colors).toEqual(new Set(['#1d1a16', '#d8f0ff', '#3f86bf', '#2a5d8c']));
  });

  it('the mode letter is written inside its box', () => {
    const box = drawn((f) => modeBadge(f, x, y));
    const at = modeBadge(() => {}, x, y);
    // The 3×5 letter's every pixel lies on the box.
    for (let j = 0; j < 5; j++) for (let i = 0; i < 3; i++) expect(box.has(`${at.x + i},${at.y + j}`)).toBe(true);
  });
});
