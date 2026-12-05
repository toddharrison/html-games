// The cargo drawn in the hold (SPEC 8.2, 18.1): each good takes the share of the bays its tons are of the hold,
// at least a quarter of a tile, the first aboard deepest; a hidden compartment's lots aren't drawn.

import { describe, expect, it } from 'vitest';
import { CLASSES } from '../src/content/ships/classes.ts';
import { baySlots, stowage, units } from '../src/render/cargo.ts';
import { shipLook } from '../src/render/deck.ts';
import { index } from '../src/sim/deck.ts';
import { newGame } from '../src/sim/newGame.ts';
import { getPlan } from '../src/sim/plans.ts';
import { say } from '../src/content/text/text.ts';
import { manifest } from '../src/ui/manifest.ts';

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

  it('stows big freight by the tile: machinery a tile each, beasts two tiles to a pen, small goods in quarters or now and then a pallet', () => {
    const m = stowage(plan, [{ good: 'machinery', tons: 20 }, { good: 'livestock', tons: 30 }, { good: 'grain', tons: 40 }], hold);
    const u = units(plan, m, 7);
    const kinds = (good: string) => [...m.entries()].filter(([, q]) => q.every((g) => g === good)).map(([i]) => u.get(i)!);
    expect(kinds('machinery').length).toBeGreaterThan(0);
    expect(kinds('machinery').every((x) => x.kind === 'whole')).toBe(true);
    const pens = kinds('livestock').filter((x) => x.kind === 'pair');
    expect(pens.length).toBeGreaterThan(0);
    expect(pens.filter((x) => x.kind === 'pair' && x.first).length * 2).toBe(pens.length);
    expect(kinds('grain').some((x) => x.kind === 'quarters')).toBe(true);
    expect(units(plan, m, 7)).toEqual(u);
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

describe('the manifest in the Aboard drawer', () => {
  it('lists the open hold lot by lot, whose and where for, and the mail', () => {
    const s = newGame('manifest');
    const job = s.contracts.find((j) => j.good !== null)!;
    s.ship.cargo = [
      { good: job.good!, tons: 6, job: job.id, cost: 0 },
      { good: job.good!, tons: 4, job: job.id, cost: 0 },
      { good: 'ore', tons: 3, job: -1, cost: 120 },
      { good: 'arms', tons: 2, job: -1, cost: 900, dark: true },
    ];
    s.ship.mail = [{ job: 99, from: job.from, to: job.to, n: 2, t: 0, heard: [], loaded: 0 }];
    s.ship.compartments = [];
    const rows = manifest(s);
    expect(rows[0]!.text).toBe(`Hold: 15 of ${CLASSES[s.setup.applicant.shipClass].hold} t`);
    const lines = rows.filter((r) => r.kind === 'line').map((r) => r.text);
    expect(lines).toHaveLength(4);
    expect(lines[0]).toMatch(new RegExp(`^10 t ${say(`good.${job.good}`)}: for .+, due in \\d+ days?$`));
    expect(lines[1]).toBe('3 t ore: yours, 120 a ton');
    expect(lines[2]).toBe('2 t arms: yours, from a back room, 900 a ton');
    expect(lines[3]).toMatch(/^2 sacks of mail for /);
    expect(rows.some((r) => r.hidden)).toBe(false);
  });

  it('lists every compartment, full or empty, and goods in the sacks, behind the panels', () => {
    const s = newGame('manifest');
    s.ship.cargo = [
      { good: 'grain', tons: 10, job: -1, cost: 50 },
      { good: 'arms', tons: 4, job: -1, cost: 800, hidden: 1, dark: true },
    ];
    s.ship.compartments = [
      { tons: 5, grade: 1 },
      { tons: 6, grade: 2 },
    ];
    s.ship.mail = [{ job: 99, from: 0, to: 1, n: 1, t: 0, heard: [], loaded: 0, hidden: { good: 'medicine', tons: 1, cost: 400 } }];
    const rows = manifest(s);
    expect(rows[0]!.text).toMatch(/^Hold: 10 of/);
    const hid = rows.filter((r) => r.hidden).map((r) => r.text);
    expect(hid).toEqual([
      'Behind the panels',
      'Compartment 1: 0 of 5 t',
      'nothing in it',
      'Compartment 2: 4 of 6 t',
      '4 t arms: yours, from a back room, 800 a ton',
      expect.stringMatching(/^1 t medicine in the mail for /),
    ]);
  });

  it('says the open hold is empty, and has no hidden part without compartments or anything in the sacks', () => {
    const s = newGame('manifest');
    s.ship.cargo = [];
    s.ship.mail = [];
    s.ship.compartments = [];
    expect(manifest(s).map((r) => r.kind)).toEqual(['head', 'note']);
  });
});
