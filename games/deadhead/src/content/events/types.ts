// The event engine's vocabulary (SPEC 14.1): conditions and effects are small tagged records, never
// functions. A new kind is added here and in sim/events.ts once, then used as data.

import type { Good } from '../goods.ts';
import type { ComponentId } from '../ships/format.ts';
import type { SKILLS } from '../start.ts';

export type Where = 'transit' | 'arrival' | 'port' | 'chain';

export type Cond =
  | { k: 'money'; min?: number; max?: number }
  | { k: 'cargoTons'; min?: number; max?: number }
  | { k: 'carrying'; good: Good }
  | { k: 'fuelBelow'; units: number }
  | { k: 'fuelAbove'; units: number }
  | { k: 'rationsBelow'; days: number }
  | { k: 'conditionBelow'; part: ComponentId; points: number }
  | { k: 'spares'; min: number }
  | { k: 'flag'; flag: string }
  | { k: 'noFlag'; flag: string }
  | { k: 'missed'; min: number }
  | { k: 'portSize'; min: number }
  | { k: 'fares'; min: number }
  | { k: 'deadhead' }
  | { k: 'trips'; min: number };

export type Effect =
  | { k: 'money'; n: number }
  | { k: 'cargo'; good: Good | 'aboard'; tons: number }
  | { k: 'fuel'; units: number }
  | { k: 'rations'; days: number }
  | { k: 'spares'; n: number }
  | { k: 'condition'; part: ComponentId; points: number }
  | { k: 'hours'; n: number }
  | { k: 'flag'; flag: string }
  | { k: 'unflag'; flag: string }
  | { k: 'log'; key: string }
  | { k: 'chain'; id: string; at: 'now' | 'arrival' | 'transit' }
  | { k: 'fault'; part: ComponentId };

/** Who a role is (SPEC 14.1): the captain, a fare aboard, an official of the port, or the lender. */
export type CastFrom = 'captain' | 'fare' | 'official' | 'lender';

export interface Check {
  skill: (typeof SKILLS)[number];
  /** 0-5 (SPEC 11.2). */
  difficulty: number;
  /** Who rolls: the captain, or the best aboard. */
  who: 'captain' | 'best';
}

export interface EventChoice {
  label: string;
  /** The choice is shown but can't be taken unless these hold. */
  needs?: Cond[];
  check?: Check;
  pass: Effect[];
  /** With a check, what a failure does. */
  fail?: Effect[];
}

export interface EventData {
  id: string;
  where: Where;
  when: Cond[];
  cast: { role: string; from: CastFrom }[];
  weight: number;
  /** Days before it can come again. */
  cooldown: number;
  once: boolean;
  /** A key into the text table; its slots are the cast's roles and `place`, `good`, `tons`, and the effects' sums. */
  text: string;
  choices: EventChoice[];
}
