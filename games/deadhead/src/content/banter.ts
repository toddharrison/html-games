// Banter as data (SPEC 12.6): each line's situation, who may say it, and (for a cargo) the good. The words are
// in content/text/banter.ts as `banter.<situation>.<n>`. A line with no `who` is anyone's. 150 lines at M2.

import type { TraitId } from './crew.ts';
import type { Good } from './goods.ts';

const SITUATIONS = ['quiet', 'tired', 'fault', 'repaired', 'arrive', 'depart', 'deadhead', 'cargo', 'payday', 'unpaid', 'hired', 'meal'] as const;
export type Situation = (typeof SITUATIONS)[number];

export interface BanterWho {
  trait?: TraitId;
  trade?: string;
  moodBelow?: number;
  moodAbove?: number;
  tired?: boolean;
}

export interface BanterLine {
  id: string;
  when: Situation;
  who?: BanterWho;
  good?: Good;
}

type Row = BanterWho | Good | null;

/** Per situation, a row per line in order: who may say it (null for anyone), or the good it is about. */
const ROWS: Record<Situation, Row[]> = {
  quiet: [
    null, null, { trait: 'talkative' }, { trait: 'sentimental' }, { trait: 'talkative' }, { trait: 'cynical' }, { trait: 'steady' }, { trade: 'mechanic' },
    { trait: 'cynical' }, { trait: 'slovenly' }, { trait: 'dutiful' }, { trait: 'curious' }, { trait: 'superstitious' }, { trait: 'gambler' }, { trait: 'sullen' },
    { trait: 'neat' }, { moodAbove: 60 }, { trait: 'curious' }, { trait: 'talkative' }, { trait: 'steady' }, { trait: 'neat' }, { trait: 'tightFisted' },
    { trait: 'sullen' }, { trade: 'mechanic' }, { trait: 'homesick' }, { trait: 'devout' }, { trait: 'devout' }, { trait: 'superstitious' }, { trait: 'neat' },
    { trait: 'cautious' }, { trait: 'tightFisted' }, { trait: 'lazy' }, { trait: 'sentimental' }, { trait: 'sullen' }, { trait: 'dutiful' }, { trade: 'mechanic' },
    { trait: 'neat' }, { trait: 'homesick' }, { trait: 'gambler' }, { trait: 'cynical' },
  ],
  tired: [{ tired: true }, { tired: true }, { tired: true }, { tired: true }, { tired: true }, { tired: true }, { tired: true }, { tired: true }, { tired: true }, { tired: true }],
  fault: [null, null, null, { trade: 'cook' }, { trade: 'mechanic' }, { trait: 'sentimental' }, { trade: 'mechanic' }, { trait: 'superstitious' }, { trait: 'lazy' }, null, { trait: 'hotTempered' }, { trait: 'lazy' }],
  repaired: [null, { trait: 'cynical' }, null, null, null, { trade: 'mechanic' }, { trait: 'vain' }, null, { trait: 'curious' }, { trait: 'devout' }],
  arrive: [
    null, { trait: 'drinker' }, { trait: 'cautious' }, null, { trait: 'drinker' }, { trade: 'hand' }, { trait: 'sentimental' }, { trait: 'honest' }, null,
    { trait: 'homesick' }, { trait: 'cynical' }, null, { trait: 'devout' }, { trait: 'tightFisted' },
  ],
  depart: [null, { trait: 'sullen' }, { trait: 'dutiful' }, null, { trait: 'gambler' }, null, { trait: 'cautious' }, { trait: 'sentimental' }, { trait: 'neat' }, { trait: 'superstitious' }],
  deadhead: [{ trait: 'tightFisted' }, { trait: 'cynical' }, null, { trait: 'superstitious' }, null, { trait: 'hotTempered' }],
  cargo: [
    'livestock', 'livestock', 'grain', 'liquor', 'medicine', 'ore', 'machinery', 'fuel', 'luxuries', 'ice', 'textiles', 'arms', 'chemicals', 'rations',
  ],
  payday: [null, null, { trait: 'tightFisted' }, { moodAbove: 60 }, { trait: 'homesick' }, { trait: 'tightFisted' }, { trait: 'drinker' }, null],
  unpaid: [null, null, null, { trait: 'cynical' }, { trait: 'tightFisted' }, { trait: 'generous' }, { trait: 'drinker' }, { trait: 'hotTempered' }],
  hired: [null, { trait: 'honest' }, null, null, { trade: 'mechanic' }, null, null, null],
  meal: [null, null, null, { trait: 'sentimental' }, null, { trait: 'talkative' }, null, null, { trait: 'cynical' }, { trait: 'sentimental' }],
};

export const BANTER_LINES: BanterLine[] = SITUATIONS.flatMap((when) =>
  ROWS[when].map((r, i): BanterLine => {
    const id = `${when}.${i + 1}`;
    if (r === null) return { id, when };
    if (typeof r === 'string') return { id, when, good: r };
    return { id, when, who: r };
  }),
);
