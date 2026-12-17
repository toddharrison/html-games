// What can be carried (SPEC 6.3, 9.1): its weight in grams, whether it goes on the belt (drawn in a turn), and the
// flame it is if lit (content/light.ts FLAMES). All tuning.

export interface ItemKind {
  weight: number;
  belt: boolean;
  flame?: 'torch' | 'lantern' | 'candle';
  /** Needs both hands. */
  twoHands?: boolean;
}

export const ITEMS = {
  torch: { weight: 700, belt: false, flame: 'torch' },
  lantern: { weight: 1500, belt: false, flame: 'lantern' },
  candle: { weight: 100, belt: true, flame: 'candle' },
  knife: { weight: 300, belt: true },
  chalk: { weight: 50, belt: true },
  flint: { weight: 150, belt: true },
  oil: { weight: 600, belt: true },
  rope: { weight: 3000, belt: false },
  bread: { weight: 400, belt: false },
  water: { weight: 1500, belt: false },
  /** The party's things, in a sack in the hireling's pack. */
  sack: { weight: 3000, belt: false },
} as const satisfies Record<string, ItemKind>;

export type ItemName = keyof typeof ITEMS;

/** How many things the belt holds. */
export const BELT_HOLDS = 4;

/** What a hireling goes down with (M0's placeholder kit): a torch lit in hand, the belt, the pack. */
export const KIT = {
  hand: 'torch',
  belt: ['knife', 'chalk', 'flint', 'candle'],
  pack: ['torch', 'torch', 'rope', 'bread', 'water', 'sack'],
} as const satisfies { hand: ItemName; belt: readonly ItemName[]; pack: readonly ItemName[] };
