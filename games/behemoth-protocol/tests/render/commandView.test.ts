import { describe, expect, it } from 'vitest';
import { Interp } from '../../src/render/interp';
import { CHEVRON, CommandView, RANK, ranked } from '../../src/render/views/commandView';
import { stun } from '../../src/sim/emp';
import { destroyEnemy, spawnEnemy } from '../../src/sim/enemies';
import { newRun } from '../../src/sim/run';
import { createWorld } from '../../src/sim/world';
import { viewX, viewY } from '../../src/viewTransform';

describe("the command jeep's rank (RANK)", () => {
  const keys = (pixels: readonly (readonly [number, number])[], down = 0) => pixels.map(([x, y]) => `${x},${y + down}`).sort();

  it("is two of the commanded units' chevrons, one under the other, under a pip", () => {
    expect(keys(RANK.filter(([, y]) => y >= 2))).toEqual([...keys(CHEVRON, 2), ...keys(CHEVRON, 5)].sort());
    // Each a whole chevron of its own: no row holds pixels of both.
    expect(Math.max(...CHEVRON.map(([, y]) => y)) + 2).toBeLessThan(5);
    // The pip: one pixel on the centerline, a clear row between it and the upper chevron's point.
    expect(RANK.filter(([, y]) => y < 2)).toEqual([[0, 0]]);
    expect(RANK.length).toBe(1 + 2 * CHEVRON.length);
    expect(new Set(RANK.map(([x, y]) => `${x},${y}`)).size).toBe(RANK.length);
  });

  it('is as wide as a chevron and plainly taller', () => {
    const xs = RANK.map(([x]) => x);
    const ys = RANK.map(([, y]) => y);
    expect([Math.min(...xs), Math.max(...xs)]).toEqual([-2, 2]);
    expect([Math.min(...ys), Math.max(...ys)]).toEqual([0, 7]);
  });
});

describe('which jeeps show their rank (ranked)', () => {
  const world = () => {
    const w = createWorld({ frameWidth: 324, fieldRows: 21, seed: 3, behemoth: newRun(3, 'class2').behemoth });
    w.encounter.off = true;
    return w;
  };

  it('every living jeep, stunned or not, and nothing else', () => {
    const w = world();
    const b = w.behemoth;
    const jeep = spawnEnemy(w, 'commandJeep', b.x + 120, b.y);
    const stunned = spawnEnemy(w, 'commandJeep', b.x + 140, b.y + 30);
    spawnEnemy(w, 'lightTank', b.x + 110, b.y + 10);
    stun(stunned, 5);
    expect(stunned.stunned).toBeGreaterThan(0);
    expect(ranked(w.enemies)).toEqual([jeep, stunned]);
  });

  it('none once it is killed, and none while the sim hides it', () => {
    const w = world();
    const b = w.behemoth;
    const jeep = spawnEnemy(w, 'commandJeep', b.x + 120, b.y);
    jeep.hidden = true;
    expect(ranked(w.enemies)).toEqual([]);
    jeep.hidden = false;
    expect(ranked(w.enemies)).toEqual([jeep]);
    destroyEnemy(w, jeep, 'shot');
    expect(ranked(w.enemies)).toEqual([]);
  });
});

describe('what the jeep draws (CommandView)', () => {
  it('no ring on the ground at its radius (the user, Dec 28, 2026): only the chevron over what it commands and its own rank, each over its unit', () => {
    const w = createWorld({ frameWidth: 324, fieldRows: 21, seed: 3, behemoth: newRun(3, 'class2').behemoth });
    w.encounter.off = true;
    w.enemies = [];
    const b = w.behemoth;
    const jeep = spawnEnemy(w, 'commandJeep', b.x + 120, b.y);
    const tank = spawnEnemy(w, 'lightTank', b.x + 110, b.y + 40);
    const px: { x: number; y: number; color: number }[] = [];
    let color = 0;
    const g = { setDepth: () => g, clear: () => ((px.length = 0), g), fillStyle: (c: number) => ((color = c), g), fillRect: (x: number, y: number) => (px.push({ x, y, color }), g) };
    const view = new CommandView({ add: { graphics: () => g } } as never);
    for (const _ of [0, 1]) {
      view.update(w, new Interp());
      const straw = px.filter((p) => p.color === 0xefe08a);
      expect(straw.length).toBe(CHEVRON.length + RANK.length);
      // Every pixel within a few of the tank's or the jeep's column, over it; none out at the radius (160).
      for (const p of px) {
        const near = [tank, jeep].some((e) => Math.abs(p.x - viewX(e.x, e.y)) <= 4 && p.y < viewY(e.x) && p.y > viewY(e.x) - e.def.radius - 16);
        expect(near, `${p.x},${p.y}`).toBe(true);
      }
    }
  });
});
