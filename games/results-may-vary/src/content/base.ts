// The starting base's layout numbers (SPEC 6.2, 6.8): how wide each part of the tube and the level under it is cut,
// in cells. The rule that places them is sim/base.ts's. All *(tuning)* except the chamber, whose 3 by 2 the test
// gone wrong is built on (a 100 kg boar fits; one grown to 350 kg does not).

import type { RoomKind } from './rooms.ts';

export const BASE = {
  /** The tube's rooms, in cells along it. */
  tube: {
    hatch: 2,
    quarters: { min: 4, max: 7 },
    /** One wider than SPEC 6.2's least (6), so each of its five floor fixtures has a cell. */
    lab: { min: 7, max: 10 },
    vestibule: 2,
  },
  /** The test chamber's open interior: exactly this. */
  chamber: { w: 3, h: 2 },
  /** The level cut under the tube: one row of rock under the tube's floor, then rooms this tall. */
  lower: {
    h: 3,
    pen: 5,
    stores: 4,
    vats: { min: 4, max: 5 },
    power: { min: 3, max: 4 },
    /** The room at the hall's outer end the passage to the dock goes down from. */
    shaft: 2,
  },
} as const;

/** The device rack on the lab's wall over the workbench (SPEC 6.3, 7.4): how many devices hang on it *(tuning)*. */
export const RACK = { pegs: 6 } as const;

/** SPEC 6.2's least sizes, w by h, for the rooms that have one. The pen's is by area: four times the boar's box. */
export const LEAST: Partial<Record<RoomKind, { w: number; h: number }>> = {
  lab: { w: 6, h: 2 },
  chamber: { w: 3, h: 2 },
  stores: { w: 3, h: 2 },
  power: { w: 3, h: 3 },
  quarters: { w: 4, h: 2 },
  hatch: { w: 2, h: 2 },
  passage: { w: 1, h: 2 },
};
