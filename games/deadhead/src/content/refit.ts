// A refit's numbers (SPEC 8.12), all *(tuning)* and provisional: what a yard charges and how long it takes to
// move her bulkheads, doors, rooms, and fittings, what it will fit new, and what the class keeps as drawn.

import type { OwnClass } from './ships/classes.ts';
import type { FixtureKind, RoomKind, UseSpot } from './ships/format.ts';

/** A line of work: marks, and the yard's hours. */
export interface Work {
  price: number;
  hours: number;
}

export const REFIT = {
  /** The yard's survey and its drawings: once a refit, whatever is done. */
  survey: { price: 200, hours: 8 } as Work,
  /** A tile of bulkhead put up, and one cut out. */
  wallUp: { price: 60, hours: 3 } as Work,
  wallDown: { price: 80, hours: 4 } as Work,
  /** A door hung (the bulkhead cut for it, or a frame stood on open floor), and one taken off its frame. */
  doorIn: { price: 140, hours: 4 } as Work,
  doorOut: { price: 40, hours: 2 } as Work,
  /** A room drawn, struck out, or changed: its vents, lights, and plates re-rated. */
  room: { price: 120, hours: 4 } as Work,
  /** A fitting moved, and one taken out, as percent of fitting it new (`FIT`): price and hours alike. */
  movePercent: 40,
  removePercent: 20,
  /** The most changes one refit's list may carry. */
  most: 400,
};

/**
 * How deep the hull's skin goes, in tiles from the outside: none of it is the yard's to move. One bulkhead, but a
 * Mastiff's armour is two (SPEC 8.9.1).
 */
export const SKIN: Partial<Record<OwnClass, number>> = { mastiff: 2 };

/** Fittings that go through the hull or drive something outside it: they stay where the class drew them. */
export const FIXED_KINDS: readonly FixtureKind[] = ['drive', 'lock', 'hatch', 'cargoHatch', 'gearWell'];

/** Rooms that go with the hull's own hatches: neither drawn, changed, nor struck out. */
export const FIXED_ROOMS: readonly RoomKind[] = ['airlock'];

/** The kinds of room a refit may draw (every kind but the fixed ones). */
export const ROOM_KINDS: readonly RoomKind[] = [
  'bridge', 'cabin', 'quarters', 'mess', 'galley', 'stateroom', 'gallery', 'mailRoom', 'brig', 'magazine', 'medbay', 'head', 'corridor', 'workshop', 'suitRoom',
  'sensorBay', 'hold', 'plant', 'engine', 'stores',
];

/**
 * What fitting each kind new costs. Every inside kind the yard will move has a row; moving and taking out are a
 * share of it (`REFIT.movePercent`, `removePercent`). Systems are dear to shift: their pipes and cables go too.
 */
export const FIT: Partial<Record<FixtureKind, Work>> = {
  // Furnishings.
  bed: { price: 120, hours: 3 },
  bunk: { price: 180, hours: 4 },
  desk: { price: 90, hours: 2 },
  locker: { price: 60, hours: 1 },
  shelf: { price: 60, hours: 1 },
  head: { price: 260, hours: 8 },
  cot: { price: 220, hours: 4 },
  medCabinet: { price: 150, hours: 2 },
  counter: { price: 120, hours: 3 },
  stove: { price: 320, hours: 6 },
  table: { price: 140, hours: 2 },
  coldStore: { price: 380, hours: 6 },
  bench: { price: 200, hours: 3 },
  racks: { price: 110, hours: 2 },
  toolChest: { price: 90, hours: 1 },
  suits: { price: 420, hours: 4 },
  tiedown: { price: 50, hours: 1 },
  // Systems: moved, never fitted new or taken out for good by this table's prices alone.
  helm: { price: 900, hours: 16 },
  console: { price: 600, hours: 10 },
  breakers: { price: 500, hours: 10 },
  board: { price: 700, hours: 12 },
  sensorRack: { price: 700, hours: 12 },
  scrubber: { price: 800, hours: 14 },
  waterTank: { price: 500, hours: 10 },
  airPlant: { price: 900, hours: 16 },
  reactor: { price: 2400, hours: 40 },
  crane: { price: 600, hours: 10 },
  pump: { price: 600, hours: 10 },
  winch: { price: 600, hours: 10 },
};

/**
 * The fittings a yard fits new, as it makes them: the shape and the use spots before any turn (`format.ts`).
 * Furnishings only (Q86): nothing in the sim yet makes a second scrubber or a second reactor worth its price.
 */
export const PATTERNS: Partial<Record<FixtureKind, { shape: string[]; use: UseSpot[] }>> = {
  bed: { shape: ['XX'], use: [{ x: 0, y: 0, facing: 'w' }] },
  bunk: { shape: ['XX'], use: [{ x: 0, y: 0, facing: 'w' }, { x: 1, y: 0, facing: 'e' }] },
  desk: { shape: ['o'], use: [{ x: 0, y: 0, facing: 'n' }] },
  locker: { shape: ['o'], use: [{ x: 0, y: 0, facing: 'n' }] },
  shelf: { shape: ['o'], use: [{ x: 0, y: 0, facing: 'n' }] },
  head: { shape: ['XX'], use: [{ x: 0, y: 1, facing: 'n' }] },
  cot: { shape: ['XX'], use: [{ x: 1, y: 1, facing: 'n' }, { x: 0, y: 0, facing: 'w' }] },
  medCabinet: { shape: ['o'], use: [{ x: 0, y: 0, facing: 'n' }] },
  counter: { shape: ['XX'], use: [{ x: 0, y: 1, facing: 'n' }] },
  stove: { shape: ['XX'], use: [{ x: 0, y: 1, facing: 'n' }] },
  table: { shape: ['XX'], use: [{ x: 0, y: -1, facing: 's' }, { x: 1, y: -1, facing: 's' }, { x: 0, y: 1, facing: 'n' }, { x: 1, y: 1, facing: 'n' }] },
  coldStore: { shape: ['XX'], use: [{ x: 0, y: 1, facing: 'n' }] },
  bench: { shape: ['oo'], use: [{ x: 0, y: 0, facing: 'n' }] },
  racks: { shape: ['XX'], use: [{ x: 0, y: 1, facing: 'n' }] },
  toolChest: { shape: ['o'], use: [{ x: 0, y: 0, facing: 'n' }] },
  suits: { shape: ['XXX'], use: [{ x: 1, y: 1, facing: 'n' }] },
  tiedown: { shape: ['o'], use: [{ x: 0, y: 0, facing: 'n' }] },
};
