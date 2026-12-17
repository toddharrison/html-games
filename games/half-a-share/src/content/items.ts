// What can be carried (SPEC 6.3, 9.1): its weight in grams, whether it goes on the belt (drawn in a turn), and the
// flame it is if lit (content/light.ts FLAMES; its life and the rest in content/flames.ts). `oil` is a flask of it,
// one fill of a lantern. All tuning.

export interface ItemKind {
  weight: number;
  belt: boolean;
  flame?: 'torch' | 'lantern' | 'candle';
  /** Needs both hands. */
  twoHands?: boolean;
}

export const ITEMS = {
  torch: { weight: 700, belt: false, flame: 'torch' },
  lantern: { weight: 1000, belt: false, flame: 'lantern' },
  candle: { weight: 100, belt: true, flame: 'candle' },
  knife: { weight: 300, belt: true },
  chalk: { weight: 50, belt: true },
  flint: { weight: 150, belt: true },
  oil: { weight: 400, belt: true },
  rope: { weight: 3000, belt: false },
  bread: { weight: 400, belt: false },
  water: { weight: 800, belt: false },
  /** The party's things, in a sack in the hireling's pack. */
  sack: { weight: 3000, belt: false },
} as const satisfies Record<string, ItemKind>;

export type ItemName = keyof typeof ITEMS;

/** How many things the belt holds. */
export const BELT_HOLDS = 4;

/**
 * What a hireling goes down with (M0's placeholder kit, until the chandler: SPEC 15): a torch lit in hand; on the belt
 * what SPEC 6.3 puts there (knife, chalk, flint, one flask of oil); in the pack a spare torch, a candle, a lantern with
 * a fill of oil in it (unlit), and the rest. 10.6 kg, as before the lantern came: heavy only at strength 3 or less.
 */
export const KIT = {
  hand: 'torch',
  belt: ['knife', 'chalk', 'flint', 'oil'],
  pack: ['torch', 'candle', 'lantern', 'rope', 'bread', 'water', 'sack'],
} as const satisfies { hand: ItemName; belt: readonly ItemName[]; pack: readonly ItemName[] };
