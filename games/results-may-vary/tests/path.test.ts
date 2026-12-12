// The way to a place (SPEC 7.2, 8.3, 18.4): the shortest way over floors, steps, and ladders, ties to the lower cell
// index, none to a place that can't be reached, and never a ladder for a four-legged body.

import { describe, expect, it } from 'vitest';
import { CELL } from '../src/content/cells.ts';
import { applyCommand } from '../src/sim/commands.ts';
import { findPath, type Mover } from '../src/sim/path.ts';
import type { GameState } from '../src/sim/state.ts';
import { hashState } from '../src/sim/step.ts';
import { setCell } from '../src/sim/world.ts';
import { LOWER, testState, UPPER } from './helpers.ts';

const PERSON: Mover = { h: 2, climbs: true, speed: 4 };
const RAT: Mover = { h: 1, climbs: false, speed: 5 };

const cells = (s: GameState, path: number[]) => path.map((i) => ({ x: i % s.world.w, y: Math.floor(i / s.world.w) }));

describe('the path (SPEC 18.4)', () => {
  it('goes the shortest way along the floor and up the ladder', () => {
    const s = testState();
    const path = cells(s, findPath(s, { x: 5, y: LOWER }, { x: 5, y: UPPER }, PERSON)!);
    // Five cells east to the ladder, seven up it, five west.
    expect(path.length).toBe(5 + 7 + 5);
    expect(path.at(-1)).toEqual({ x: 5, y: UPPER });
    for (let y = UPPER; y <= LOWER; y++) expect(path.some((c) => c.x === 10 && c.y === y), `rung ${y}`).toBe(true);
    // Each step is to a neighbouring cell.
    let at = { x: 5, y: LOWER };
    for (const c of path) {
      expect(Math.abs(c.x - at.x) + Math.abs(c.y - at.y)).toBe(1);
      at = c;
    }
  });

  it('is empty to where the feet already are', () => {
    const s = testState();
    expect(findPath(s, { x: 5, y: LOWER }, { x: 5, y: LOWER }, PERSON)).toEqual([]);
  });

  it('breaks a tie toward the lower cell index, the same way every time', () => {
    const s = testState();
    // A second shaft and ladder at x 14: from x 12 the two ways up cost the same.
    for (let y = 5; y <= 8; y++) setCell(s.world, 14, y, CELL.air);
    s.fixtures.push({ id: s.fixtures.length, kind: 'ladder', x: 14, y: UPPER, w: 1, h: LOWER - UPPER + 1, room: null, use: null });
    const a = cells(s, findPath(s, { x: 12, y: LOWER }, { x: 12, y: UPPER }, PERSON)!);
    const b = cells(s, findPath(s, { x: 12, y: LOWER }, { x: 12, y: UPPER }, PERSON)!);
    expect(a).toEqual(b);
    expect(a.length).toBe(2 + 7 + 2);
    expect(a.some((c) => c.x === 10 && c.y === 7)).toBe(true);
    expect(a.some((c) => c.x === 14)).toBe(false);
  });

  it('finds none to rock, to the air, or to a pocket with no way in, and goto is refused', () => {
    const s = testState();
    // A closed pocket with a floor, east of everything.
    for (let x = 32; x <= 34; x++) for (let y = 5; y <= 6; y++) setCell(s.world, x, y, CELL.air);
    expect(findPath(s, { x: 5, y: LOWER }, { x: 33, y: 6 }, PERSON)).toBeNull();
    expect(findPath(s, { x: 5, y: LOWER }, { x: 5, y: LOWER + 1 }, PERSON)).toBeNull();
    expect(findPath(s, { x: 5, y: LOWER }, { x: 5, y: LOWER - 1 }, PERSON)).toBeNull();
    expect(findPath(s, { x: 5, y: LOWER }, { x: -1, y: LOWER }, PERSON)).toBeNull();
    const before = hashState(s);
    expect(applyCommand(s, { c: 'goto', x: 33, y: 6 })).toBe(false);
    expect(hashState(s)).toBe(before);
  });

  it('never takes a ladder, or walks over a shaft, for a four-legged body', () => {
    const s = testState();
    expect(findPath(s, { x: 5, y: LOWER }, { x: 5, y: UPPER }, RAT)).toBeNull();
    // The ladder's top on the upper floor is a hole to a body that can't hold it.
    expect(findPath(s, { x: 5, y: UPPER }, { x: 15, y: UPPER }, RAT)).toBeNull();
    expect(findPath(s, { x: 5, y: UPPER }, { x: 15, y: UPPER }, PERSON)).not.toBeNull();
    // Along the lower floor it walks past the ladder's foot.
    const along = cells(s, findPath(s, { x: 5, y: LOWER }, { x: 14, y: LOWER }, RAT)!);
    expect(along.length).toBe(9);
    expect(along.every((c) => c.y === LOWER)).toBe(true);
  });

  it('steps up and down a ledge one cell high for the scientist, none for a body one cell tall, never two', () => {
    const s = testState();
    setCell(s.world, 7, LOWER, CELL.basalt);
    const over = cells(s, findPath(s, { x: 5, y: LOWER }, { x: 9, y: LOWER }, PERSON)!);
    expect(over).toEqual([
      { x: 6, y: LOWER },
      { x: 7, y: LOWER - 1 },
      { x: 8, y: LOWER },
      { x: 9, y: LOWER },
    ]);
    expect(findPath(s, { x: 9, y: LOWER }, { x: 7, y: LOWER - 1 }, PERSON)).toHaveLength(2);
    expect(findPath(s, { x: 5, y: LOWER }, { x: 9, y: LOWER }, RAT)).toBeNull();
    // Two cells high: no way over, and no standing on top.
    setCell(s.world, 7, LOWER - 1, CELL.basalt);
    expect(findPath(s, { x: 5, y: LOWER }, { x: 9, y: LOWER }, PERSON)).toBeNull();
    expect(findPath(s, { x: 5, y: LOWER }, { x: 7, y: LOWER - 2 }, PERSON)).toBeNull();
  });

  it('an upright body crawls a gap one row lower than it; two rows lower, no way', () => {
    const s = testState();
    // Rows 9 and 10 closed at x 6-8 leave one row: the scientist (2 tall) crawls it, a rat walks it.
    for (let x = 6; x <= 8; x++) for (const y of [LOWER - 1, LOWER - 2]) setCell(s.world, x, y, CELL.basalt);
    expect(findPath(s, { x: 5, y: LOWER }, { x: 9, y: LOWER }, PERSON)).toBeNull();
    expect(findPath(s, { x: 5, y: LOWER }, { x: 9, y: LOWER }, { ...PERSON, crawls: true })).toHaveLength(4);
    const tall = { h: 3, climbs: false, speed: 4, crawls: true };
    expect(findPath(s, { x: 5, y: LOWER }, { x: 9, y: LOWER }, tall)).toBeNull();
    expect(findPath(s, { x: 5, y: LOWER }, { x: 9, y: LOWER }, RAT)).toHaveLength(4);
  });
});
