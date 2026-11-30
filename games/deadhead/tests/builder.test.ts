// The ship builder's model (SPEC 8.12): edits are pure functions of plan data, undo and redo step through
// them, and a plan written to its ship file reads back the same.

import { describe, expect, it } from 'vitest';
import type { DeckPlanData } from '../src/content/ships/format.ts';
import { addDeck, addFixture, apply, blankPlan, constName, cycleCell, cycleUse, history, moveDeck, planSource, redo, removeDeck, setTile, tileChar, trimDeck, undo } from '../src/sim/builder.ts';
import { compilePlan } from '../src/sim/deck.ts';
import { checkPlan } from '../src/sim/plan.ts';
import { PLANS } from '../src/sim/plans.ts';

/** Read a ship file's data back, as the game would. */
function readSource(src: string): DeckPlanData {
  const js = src
    .replace(/^import .*$/m, '')
    .replace(/^\/\/.*$/gm, '')
    .replace(/ \/\/ +\d+$/gm, '')
    .replace(/export const \w+: DeckPlanData = /, 'return ');
  return new Function(js)() as DeckPlanData;
}

describe('the ship file (SPEC 8.12)', () => {
  for (const [id, data] of Object.entries(PLANS)) {
    it(`writes ${id} so that it reads back the same`, () => {
      const back = readSource(planSource(data));
      expect(back).toEqual({ ...data, decks: data.decks.map((k) => ({ ...k, rows: k.rows.map((r) => r.padEnd(Math.max(...k.rows.map((x) => x.length)), ' ')) })) });
    });
  }

  it('names the constant from the id', () => {
    expect(constName('dray')).toBe('DRAY');
    expect(constName('oldTub')).toBe('OLD_TUB');
  });

  it('draws the plan with fixture glyphs in a comment', () => {
    const d = blankPlan('t');
    addFixture(d, 'stove', 0, 3, 3);
    expect(planSource(d)).toMatch(/\/\/ +3 #S\.\.#/);
  });
});

describe('edits', () => {
  it('paints tiles, growing the deck and shifting the frame when painting left of it', () => {
    const d = blankPlan('t');
    setTile(d, 0, 8, 3, '#');
    expect(tileChar(d, 0, 8, 3)).toBe('#');
    setTile(d, 0, -1, 3, '%');
    // Everything moved one to the right to make room.
    expect(tileChar(d, 0, 0, 3)).toBe('%');
    expect(tileChar(d, 0, 9, 3)).toBe('#');
    expect(d.start.x).toBe(5);
    trimDeck(d, 0);
    expect(d.decks[0]!.x).toBe(0);
  });

  it('adds and removes decks, keeping what is on the others', () => {
    const d = blankPlan('t');
    addFixture(d, 'stove', 0, 3, 3);
    addDeck(d, 'top', 0);
    expect(d.decks.map((k) => k.id)).toEqual(['top', 'main']);
    expect(d.fixtures[0]!.deck).toBe(1);
    expect(d.start.deck).toBe(1);
    removeDeck(d, 0);
    expect(d.fixtures[0]!.deck).toBe(0);
    moveDeck(d, 0, 2, 1);
    expect(d.fixtures[0]!.x).toBe(5);
  });

  it('shapes a fixture square by square, keeping its use spots where they are', () => {
    const d = blankPlan('t');
    const id = addFixture(d, 'drive', 0, 3, 3);
    cycleUse(d, id, 3, 4);
    cycleUse(d, id, 3, 4);
    const f = () => d.fixtures.find((x) => x.id === id)!;
    expect(f().use).toEqual([{ x: 0, y: 1, facing: 'e' }]);
    cycleCell(d, id, 2, 3); // a blocking square to the left: the origin moves, the spot doesn't
    expect(f().shape).toEqual(['XX']);
    expect(f().x).toBe(2);
    expect(f().use).toEqual([{ x: 1, y: 1, facing: 'e' }]);
    cycleCell(d, id, 2, 3);
    cycleCell(d, id, 2, 3); // X, o, then gone
    expect(f().shape).toEqual(['X']);
    expect(f().x).toBe(3);
    for (let i = 0; i < 3; i++) cycleUse(d, id, 3, 4);
    expect(f().use).toEqual([]);
  });

  it('undoes and redoes, and an edit that changes nothing is no step', () => {
    let h = history(blankPlan('t'));
    h = apply(h, (d) => setTile(d, 0, 4, 4, '~'));
    h = apply(h, (d) => setTile(d, 0, 4, 4, '~'));
    expect(h.past).toHaveLength(1);
    h = undo(h);
    expect(tileChar(h.now, 0, 4, 4)).toBe('.');
    h = redo(h);
    expect(tileChar(h.now, 0, 4, 4)).toBe('~');
  });

  it('a blank plan passes the checks', () => {
    expect(checkPlan(compilePlan(blankPlan('t')), [])).toEqual([]);
  });
});
