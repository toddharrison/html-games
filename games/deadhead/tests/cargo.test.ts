// The cargo drawn in the hold (SPEC 8.2, 18.1): each good takes the share of the bays its tons are of the hold,
// at least a quarter of a tile, the first aboard deepest; a hidden compartment's lots aren't drawn.

import { describe, expect, it } from 'vitest';
import { CLASSES } from '../src/content/ships/classes.ts';
import { baySlots, stowage } from '../src/render/cargo.ts';
import { shipLook } from '../src/render/deck.ts';
import { index } from '../src/sim/deck.ts';
import { newGame } from '../src/sim/newGame.ts';
import { getPlan } from '../src/sim/plans.ts';

const plan = getPlan('dray');
const hold = CLASSES.dray.hold;
const quarters = (m: Map<number, (string | null)[]>, good?: string) => [...m.values()].flat().filter((g) => g !== null && (!good || g === good)).length;

describe('the cargo in the hold', () => {
  it('fills every bay when she is full, half of them when half full, none when empty', () => {
    const all = baySlots(plan).length * 4;
    expect(quarters(stowage(plan, [{ good: 'grain', tons: hold }], hold))).toBe(all);
    expect(quarters(stowage(plan, [{ good: 'grain', tons: hold / 2 }], hold))).toBe(all / 2);
    expect(stowage(plan, [], hold).size).toBe(0);
  });

  it('gives each good its share, a small lot at least a quarter, and never more than the bays', () => {
    const m = stowage(plan, [{ good: 'ore', tons: 30 }, { good: 'medicine', tons: 0.1 }, { good: 'ore', tons: 15 }, { good: 'fuel', tons: 40 }], hold);
    const all = baySlots(plan).length * 4;
    expect(quarters(m, 'ore')).toBe(Math.round((45 * all) / hold));
    expect(quarters(m, 'medicine')).toBe(1);
    expect(quarters(m)).toBe(all);
  });

  it('stows the first good deepest, on the first slot', () => {
    const m = stowage(plan, [{ good: 'liquor', tons: 5 }, { good: 'arms', tons: 5 }], hold);
    expect(m.get(index(plan, baySlots(plan)[0]!))![0]).toBe('liquor');
  });

  it("draws the open hold, not a hidden compartment's lots", () => {
    const s = newGame('cargo');
    s.ship.cargo = [
      { good: 'grain', tons: 10, job: -1, cost: 0 },
      { good: 'narcotics', tons: 2, job: -1, cost: 0, hidden: 0 },
    ];
    expect(shipLook(s).cargo).toEqual([s.ship.cargo[0]]);
    expect(shipLook(s).hold).toBe(hold);
  });
});
