// Walking (SPEC 9.1): the shortest path through doors and up and down ladders, eight ways, no corner
// cutting, at 1.5 m/s, a ladder taking 3 s; the captain walks where a click sends them.

import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { canStand, tileAt } from '../src/sim/deck.ts';
import { getPlan } from '../src/sim/plans.ts';
import { CAPTAIN, newGame } from '../src/sim/newGame.ts';
import { findPath, pathCost } from '../src/sim/path.ts';
import type { Node } from '../src/sim/state.ts';
import { replay, run } from '../src/sim/step.ts';
import { clickFor, targetAt } from '../src/ui/targets.ts';

const plan = getPlan('dray');

const walkable: Node[] = [];
for (let i = 0; i < plan.tiles.length; i++) {
  if (!plan.walkable[i]) continue;
  const deck = Math.floor(i / (plan.w * plan.h));
  const r = i - deck * plan.w * plan.h;
  walkable.push({ deck, x: r % plan.w, y: Math.floor(r / plan.w) });
}

describe('pathfinding', () => {
  it('goes straight along a corridor', () => {
    // Down the hold's port lane, between the bays.
    const p = findPath(plan, { deck: 1, x: 8, y: 14 }, { deck: 1, x: 8, y: 17 })!;
    expect(p).toEqual([15, 16, 17].map((y) => ({ deck: 1, x: 8, y })));
  });

  it('climbs a ladder to reach the other deck', () => {
    const p = findPath(plan, plan.start, { deck: 1, x: 15, y: 22 })!;
    const climbs = p.filter((n, i) => n.deck !== (i === 0 ? plan.start : p[i - 1]!).deck);
    expect(climbs).toHaveLength(1);
    expect(tileAt(plan, climbs[0]!)).toBe('ladder');
  });

  it('is [] to where you stand, and null to a wall', () => {
    expect(findPath(plan, plan.start, plan.start)).toEqual([]);
    expect(findPath(plan, plan.start, { deck: 0, x: 5, y: 7 })).toBeNull();
  });

  it('only ever steps to a neighbouring tile someone can stand on, never through a corner', () => {
    fc.assert(
      fc.property(fc.constantFrom(...walkable), fc.constantFrom(...walkable), (a, b) => {
        const p = findPath(plan, a, b);
        if (!p) return false;
        let at = a;
        for (const n of p) {
          if (!canStand(plan, n)) return false;
          if (n.deck !== at.deck) {
            if (n.x !== at.x || n.y !== at.y || tileAt(plan, n) !== 'ladder') return false;
          } else {
            const dx = n.x - at.x;
            const dy = n.y - at.y;
            if (Math.abs(dx) > 1 || Math.abs(dy) > 1 || (dx === 0 && dy === 0)) return false;
            if (dx !== 0 && dy !== 0 && (!canStand(plan, { ...at, x: n.x }) || !canStand(plan, { ...at, y: n.y }))) return false;
          }
          at = n;
        }
        return at.deck === b.deck && at.x === b.x && at.y === b.y;
      }),
      { numRuns: 200 },
    );
  });

  it('is no longer one way than the other', () => {
    fc.assert(
      fc.property(fc.constantFrom(...walkable), fc.constantFrom(...walkable), (a, b) => {
        return pathCost(a, findPath(plan, a, b)!) === pathCost(b, findPath(plan, b, a)!);
      }),
      { numRuns: 100 },
    );
  });
});

describe('the captain walks', () => {
  it('at 1.5 m/s: eight tiles of the hold in 5.4 s', () => {
    const to = { deck: 1, x: 16, y: 10 };
    const cmds = [{ at: 0, cmd: { c: 'walk' as const, who: CAPTAIN, to } }];
    const from = (ticks: number) => {
      const s = newGame('walk');
      s.people[0]!.at = { deck: 1, x: 8, y: 10 };
      return run(s, cmds, ticks);
    };
    // 8 m at 150 mm a step is 53.3 steps.
    expect(from(53).people[0]!.at).not.toEqual(to);
    expect(from(54).people[0]!.at).toEqual(to);
  });

  it('takes 3 s on a ladder', () => {
    const p = findPath(plan, { deck: 0, x: 11, y: 8 }, { deck: 1, x: 11, y: 8 })!;
    expect(p).toEqual([{ deck: 1, x: 11, y: 8 }]);
    expect(pathCost({ deck: 0, x: 11, y: 8 }, p) / 150).toBe(30);
  });

  it('goes where the player clicks, across decks', () => {
    const s = newGame('click');
    const to = { deck: 1, x: 8, y: 16 };
    const t = targetAt(s, plan, to)!;
    const what = clickFor(s, plan, t);
    expect(what).toEqual({ cmd: { c: 'walk', who: CAPTAIN, to } });
    const end = replay('click', [{ at: 0, cmd: (what as { cmd: never }).cmd }], 600);
    expect(end.people[0]!.at).toEqual(to);
    expect(end.people[0]!.path).toEqual([]);
  });

  it('finishes the step it is in when sent somewhere new', () => {
    const cmds = [
      { at: 0, cmd: { c: 'walk' as const, who: CAPTAIN, to: { deck: 0, x: 8, y: 6 } } },
      { at: 3, cmd: { c: 'walk' as const, who: CAPTAIN, to: { deck: 0, x: 8, y: 8 } } },
    ];
    const s = replay('turn', cmds, 3);
    const next = s.people[0]!.path[0]!;
    expect(s.people[0]!.along).toBeGreaterThan(0);
    expect(next).toEqual({ deck: 0, x: 8, y: 6 });
  });
});
