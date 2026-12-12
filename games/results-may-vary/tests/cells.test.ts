// What a device does to the base (SPEC 10.4's "On the base" column, 10.7 step 9; sim/hook/ray.ts): growth, shrink,
// wither, mend, and set on cells; a door jammed, frozen, and freed; changes that pass undone, never into a body; and
// what does nothing to a cell. Fired from the hand on the hand-built state (mend on a generated one, which knows the
// cells the island made); time through `tickHook` alone.

import { cloneRng, makeRng } from '@html-games/core';
import { describe, expect, it } from 'vitest';
import { CELL } from '../src/content/cells.ts';
import { HOOK } from '../src/content/hook.ts';
import { CORE_LOOKS, CORE_SMELLS, HUMS, MOD_LOOKS, MOD_SMELLS } from '../src/content/looks.ts';
import type { ModifierId } from '../src/content/modifiers.ts';
import { PRINCIPLES, type PrincipleId } from '../src/content/principles.ts';
import { TEXT } from '../src/content/text/index.ts';
import { feetCell } from '../src/sim/body.ts';
import { applyCommand, type Command } from '../src/sim/commands.ts';
import { rollSpread } from '../src/sim/hook/effect.ts';
import { meet, tickHook } from '../src/sim/hook/index.ts';
import { sayLine } from '../src/sim/hook/notebook.ts';
import { emptyHook, emptyKnown } from '../src/sim/hook/types.ts';
import { madeCells } from '../src/sim/made.ts';
import { newGame } from '../src/sim/newGame.ts';
import type { GameState } from '../src/sim/state.ts';
import { fixtureBy, isSolid, kindAt, setCell } from '../src/sim/world.ts';
import { IDS, LOWER, testState } from './helpers.ts';

const HEAD = LOWER - 1;

function deal(s: GameState, cores: PrincipleId[], mods: ModifierId[] = []): void {
  s.laws = {
    cores: cores.map((principle, i) => ({ look: CORE_LOOKS[i]!.id, principle, hum: HUMS[i]!, smell: CORE_SMELLS[PRINCIPLES[principle].group][0]! })),
    mods: mods.map((modifier, i) => ({ look: MOD_LOOKS[i]!.id, modifier, smell: MOD_SMELLS[i]! })),
    flaws: [],
  };
  s.hook = emptyHook();
  s.known = emptyKnown();
  s.hook.stock = [...s.laws.cores.map((c) => c.look), ...s.laws.mods.map((m) => m.look)].map((kind) => ({ kind, n: 2 }));
  for (const st of s.hook.stock) meet(s, st.kind);
}

function advance(s: GameState, ticks: number): void {
  for (let i = 0; i < ticks; i++) {
    tickHook(s);
    s.tick++;
  }
}

/** A ray of this principle (and modifiers) in hand at this dial; its flaw never shows. */
function holding(s: GameState, p: PrincipleId, dial: 1 | 2 | 3, mods: ModifierId[] = []): void {
  deal(s, [p], mods);
  const kinds = mods.map((m) => s.laws.mods.find((x) => x.modifier === m)!.look);
  s.hook.devices.push({ n: 1, core: s.laws.cores[0]!.look, mods: kinds, charges: HOOK.charges, where: 'hand', at: null, dial });
  s.known.devices.push({ n: 1, parts: [s.laws.cores[0]!.look, ...kinds], trials: [], flaws: [] });
  s.laws.flaws.push({ device: 1, flaw: 'misfire', odds: 1_000_000_000 });
  s.scientist.hand = { kind: 'device', n: 1 };
}

function stand(s: GameState, x: number, facing: -1 | 1, row = LOWER): void {
  const me = s.bodies[0]!;
  me.x = x * 1000 + 500;
  me.y = (row + 1) * 1000;
  me.facing = facing;
}

/** Fire at a cell with no spread; the note the line ends with. */
function fire(s: GameState, at: { x: number; y: number }): string {
  for (let i = 0; ; i++) {
    const r = makeRng(`cells-${i}`, 'trials');
    if (rollSpread(cloneRng(r)) === 0) {
      s.rng.trials = r;
      break;
    }
  }
  const lines = s.known.lines.length;
  expect(applyCommand(s, { c: 'fire', at } as Command)).toBe(true);
  advance(s, HOOK.fireTicks);
  return sayLine(s.known.lines[lines]!).replace(/^Trial \d+\. Device 1, dose \d, from the hand, at [^.]*\. /, '');
}

/** The hand-built lab, the scientist at (5, LOWER) facing the level's west wall (rock at x 1, 0). */
function atWall(p: PrincipleId, dial: 1 | 2 | 3 = 2, mods: ModifierId[] = []): GameState {
  const s = testState();
  holding(s, p, dial, mods);
  stand(s, 5, -1);
  return s;
}

describe('cells (SPEC 10.4)', () => {
  it('growth: the struck rock fills open cells back along the line toward the hand, one a step', () => {
    const s = atWall('growth');
    expect(fire(s, { x: 1, y: HEAD })).toBe('The basalt grew out into the open. Cells filled: 2.');
    expect([kindAt(s.world, 2, HEAD), kindAt(s.world, 3, HEAD), kindAt(s.world, 4, HEAD)]).toEqual([CELL.basalt, CELL.basalt, CELL.air]);
    expect(s.hook.changed.map((c) => [c.x, c.y])).toEqual([
      [2, HEAD],
      [3, HEAD],
    ]);
  });

  it('growth fills no cell a fixture stands in, nor one a body has come to stand in', () => {
    // From (6, LOWER) down to the floor row at the wall, the line crosses the workbench's cell (3, LOWER).
    const s = atWall('growth', 3);
    stand(s, 6, -1);
    expect(fire(s, { x: 1, y: LOWER })).toBe('The basalt grew out into the open. Cells filled: 1.');
    expect([kindAt(s.world, 2, LOWER), kindAt(s.world, 3, LOWER)]).toEqual([CELL.basalt, CELL.air]);
    // Delayed: a body that came into the first cell to fill in the meantime keeps it open.
    const t = atWall('growth', 3, ['delay']);
    fire(t, { x: 1, y: HEAD });
    const rat = t.bodies[IDS.rats[0]!]!;
    rat.place = 'loose';
    rat.x = 2500;
    rat.y = (HEAD + 1) * 1000;
    advance(t, HOOK.delayTicks);
    expect(kindAt(t.world, 2, HEAD)).toBe(CELL.air);
    expect(sayLine(t.known.lines.at(-1)!)).toBe('Trial 1, later. Nothing was seen to change.');
  });

  it('shrink: takes away rock a step along the line from the struck cell on, no spoil, until the open', () => {
    const s = atWall('shrink', 3);
    expect(fire(s, { x: 1, y: HEAD })).toBe('The basalt was taken away, leaving no spoil. Cells opened: 2.');
    // Columns 1 and 0; the grid ends there.
    expect([kindAt(s.world, 1, HEAD), kindAt(s.world, 0, HEAD)]).toEqual([CELL.air, CELL.air]);
    expect(s.world.cells.filter((k) => k === CELL.rubble)).toEqual([]);
  });

  it('wither: rock crumbles to spoil, a step a cell', () => {
    const s = atWall('wither', 1);
    expect(fire(s, { x: 1, y: HEAD })).toBe('The basalt crumbled to spoil. Cells crumbled: 1.');
    expect(kindAt(s.world, 1, HEAD)).toBe(CELL.rubble);
    expect(isSolid(s.world, 1, HEAD)).toBe(true);
  });

  it('set: the open air struck sets solid for 20 minutes a step, and can be stood on; then it is air again', () => {
    const s = atWall('set', 2);
    expect(fire(s, { x: 3, y: HEAD })).toBe('The open air there set solid.');
    // A kind of its own, never island rock: named for what it was.
    expect(kindAt(s.world, 3, HEAD)).toBe(CELL.heldAir);
    expect(TEXT['island.rock.heldAir']).toBe('air, held solid');
    expect(isSolid(s.world, 3, HEAD)).toBe(true);
    advance(s, 2 * PRINCIPLES.set.stepTicks - 1);
    expect(isSolid(s.world, 3, HEAD)).toBe(true);
    advance(s, 1);
    expect(kindAt(s.world, 3, HEAD)).toBe(CELL.air);
    expect(s.hook.cells).toEqual([]);
    expect(sayLine(s.known.lines.at(-1)!)).toBe('Trial 1, later. The change to the base wore off.');
  });

  it('set: water struck is held solid as its own kind, and is water again when it passes', () => {
    const s = atWall('set', 1);
    setCell(s.world, 3, HEAD, CELL.sea);
    expect(fire(s, { x: 3, y: HEAD })).toBe('The sea water there set solid.');
    expect(kindAt(s.world, 3, HEAD)).toBe(CELL.heldSea);
    expect(TEXT['island.rock.heldSea']).toBe('sea water, held solid');
    advance(s, PRINCIPLES.set.stepTicks);
    expect(kindAt(s.world, 3, HEAD)).toBe(CELL.sea);
  });

  it('a change that passes is never undone into a body standing there', () => {
    // Growth faded: the cells it filled go back to air when it passes.
    const s = atWall('growth', 2, ['fade']);
    fire(s, { x: 1, y: HEAD });
    expect([kindAt(s.world, 2, HEAD), kindAt(s.world, 3, HEAD)]).toEqual([CELL.basalt, CELL.basalt]);
    advance(s, 2 * HOOK.fadeStepTicks);
    expect([kindAt(s.world, 2, HEAD), kindAt(s.world, 3, HEAD)]).toEqual([CELL.air, CELL.air]);
    // Shrink faded: the rock comes back when it passes, but not into a cell a body stands in.
    const t = atWall('shrink', 2, ['fade']);
    fire(t, { x: 1, y: HEAD });
    const rat = t.bodies[IDS.rats[0]!]!;
    rat.place = 'loose';
    rat.x = 1500;
    rat.y = (HEAD + 1) * 1000;
    advance(t, 2 * HOOK.fadeStepTicks);
    expect([kindAt(t.world, 1, HEAD), kindAt(t.world, 0, HEAD)]).toEqual([CELL.air, CELL.basalt]);
  });

  it('delayed, it lands an hour later, written if the scientist sees the cell', () => {
    const s = atWall('wither', 1, ['delay']);
    expect(fire(s, { x: 1, y: HEAD })).toBe('Nothing was seen to change.');
    expect(kindAt(s.world, 1, HEAD)).toBe(CELL.basalt);
    advance(s, HOOK.delayTicks);
    expect(kindAt(s.world, 1, HEAD)).toBe(CELL.rubble);
    expect(sayLine(s.known.lines.at(-1)!)).toBe('Trial 1, later. The basalt crumbled to spoil. Cells crumbled: 1.');
  });

  it('mend: cells set back to what the island made them, a step a cell along the line', () => {
    const s = newGame({ seed: 'mend-cells', applicant: '' });
    holding(s, 'mend', 3);
    const feet = feetCell(s.bodies[0]!);
    // The floor's rock beside the feet dug out, and the cell past it on the line from the hand left as it is.
    const dug = { x: feet.x + 1, y: feet.y + 1 };
    const made = madeCells('mend-cells');
    expect(isSolid(s.world, dug.x, dug.y)).toBe(true);
    setCell(s.world, dug.x, dug.y, CELL.air);
    const before = s.world.cells.slice();
    expect(fire(s, dug)).toBe('The base was made good, as the island had made it. Cells restored: 1.');
    expect(kindAt(s.world, dug.x, dug.y)).toBe(made[dug.y * s.world.w + dug.x]);
    // Only that cell changed: the cells past it on the line are as the island made them already.
    expect(s.world.cells.filter((k, i) => k !== before[i])).toHaveLength(1);
    expect(s.world.cells).toEqual([...made]);
  });

  it('heat, freeze, haste, slow, lighten, weigh, spark, drain, hide, and the mind principles do nothing to a cell', () => {
    for (const p of ['heat', 'freeze', 'haste', 'slow', 'lighten', 'weigh', 'spark', 'drain', 'hide', 'enrage', 'pacify', 'swap'] as const) {
      const s = atWall(p, 3);
      const before = s.world.cells.slice();
      expect(fire(s, { x: 1, y: HEAD }), p).toBe('Nothing was seen to change.');
      expect(s.world.cells).toEqual(before);
    }
  });
});

describe('doors (SPEC 10.4)', () => {
  /** The scientist in the pen, facing the chamber's door (x 21, rows 10 and 11), three cells off. */
  function atDoor(p: PrincipleId, dial: 1 | 2 | 3 = 1, mods: ModifierId[] = []): GameState {
    const s = testState();
    holding(s, p, dial, mods);
    stand(s, 24, -1);
    return s;
  }
  const door = (s: GameState) => fixtureBy(s, IDS.fixture.door)!;

  it('growth swells a door shut, for good; it then stops the beam and every body', () => {
    const s = atDoor('growth');
    expect(fire(s, { x: 21, y: HEAD })).toBe('The door swelled in its frame and stuck shut.');
    expect(door(s).stuck).toBe(true);
    advance(s, 10 * HOOK.fadeStepTicks);
    expect(door(s).stuck).toBe(true);
    expect(fire(s, { x: 18, y: HEAD })).toBe('Nothing was seen to change.'); // jammed already
    expect(s.hook.beam!.to).toEqual({ x: 21, y: HEAD });
  });

  it('freeze freezes it shut while it lasts, 2 hours a step', () => {
    const s = atDoor('freeze', 1);
    expect(fire(s, { x: 21, y: HEAD })).toBe('The door froze shut.');
    advance(s, PRINCIPLES.freeze.stepTicks - 1);
    expect(door(s).stuck).toBe(true);
    advance(s, 1);
    expect(door(s).stuck).toBeUndefined();
  });

  it('shrink, wither, and mend free a jammed door; on a free one they change nothing', () => {
    const lines: Record<string, string> = {
      shrink: 'The door shrank in its frame and swung free.',
      wither: 'The door rotted and fell open.',
      mend: 'The door was made whole and swung free.',
    };
    for (const p of ['shrink', 'wither', 'mend'] as const) {
      const s = atDoor(p);
      expect(fire(s, { x: 21, y: HEAD }), p).toBe('Nothing was seen to change.');
      door(s).stuck = true;
      expect(fire(s, { x: 21, y: HEAD }), p).toBe(lines[p]);
      expect(door(s).stuck, p).toBeUndefined();
    }
  });

  it('set does nothing to a door', () => {
    const s = atDoor('set', 3);
    expect(fire(s, { x: 21, y: HEAD })).toBe('Nothing was seen to change.');
    expect(door(s).stuck).toBeUndefined();
    expect(kindAt(s.world, 21, HEAD)).toBe(CELL.air);
  });
});
