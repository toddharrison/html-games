// Who the hireling is (SPEC 6.1, 6.5): backgrounds, each tilting an attribute and starting a trade skill at
// practised. Knacks and burdens come with the town (M1). Numbers are tuning.

import type { Attribute, Skill } from './body.ts';

export interface Background {
  name: string;
  /** The attribute it tilts up, and by how much. */
  tilts: Attribute;
  by: number;
  /** The trade skill it starts at practised. */
  skill: Skill;
}

export const BACKGROUNDS: readonly Background[] = [
  { name: 'linkBoy', tilts: 'agility', by: 2, skill: 'flame' },
  { name: 'muleDriver', tilts: 'strength', by: 2, skill: 'packing' },
  { name: 'minersWidow', tilts: 'wits', by: 2, skill: 'flame' },
  { name: 'failedApprentice', tilts: 'wits', by: 2, skill: 'binding' },
  { name: 'deserter', tilts: 'endurance', by: 2, skill: 'stealth' },
  { name: 'debtorsChild', tilts: 'agility', by: 2, skill: 'stealth' },
];

/** A townsperson's attributes start here, plus 0 to `spread` - 1 (SPEC 6.5: most townsfolk 3–5). */
export const TOWNSFOLK = { base: 3, spread: 3 } as const;
