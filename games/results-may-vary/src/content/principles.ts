// The deck of principles (SPEC 10.4): what a core may carry. Fixed in every seed; which 8 a seed's cores carry is
// the deal's (sim/laws.ts). Method lists all 25 (SPEC 11.4). `built` marks the ones this build enacts on a body and
// whose sign the eye or the scale reads (SPEC 11.3); the deal draws only from those: 17 of the 25 (M0: the early
// look's 13, and mend, wither, spark, swap). The rest stay in the deck, flagged, for later milestones.
//
// On the base (SPEC 10.4's "On the base" column, sim/hook/ray.ts): growth, shrink, mend, wither, and set change
// cells; growth and freeze jam a door shut, and shrink, wither, and mend free one. The rest do nothing to a cell or
// a door yet: lighten and weigh need spans, haste and slow something a cell is doing (water, fire, a vat), heat
// and freeze water and fire, spark and drain circuits, hide a giveaway, duplicate and fuse are not built, and mind
// principles never act on cells.

export type PrincipleGroup = 'body' | 'matter' | 'mind';

export const PRINCIPLE_IDS = [
  'growth',
  'shrink',
  'lighten',
  'weigh',
  'haste',
  'slow',
  'mend',
  'wither',
  'duplicate',
  'fuse',
  'heat',
  'freeze',
  'phase',
  'set',
  'spark',
  'drain',
  'hide',
  'beacon',
  'enrage',
  'pacify',
  'sharpen',
  'dull',
  'devotion',
  'spite',
  'swap',
] as const;
export type PrincipleId = (typeof PRINCIPLE_IDS)[number];

export interface Principle {
  id: PrincipleId;
  group: PrincipleGroup;
  /** What invert gives (SPEC 10.4); swap is its own. */
  opposite: PrincipleId;
  /** Lasting stays until undone; passing undoes itself after `stepTicks` a step. */
  lasting: boolean;
  /** Ticks a step a passing effect lasts *(tuning)*: 2 game hours (600), or 20 minutes (100) for set and drain. */
  stepTicks: number;
  /** Enacted in this build (SPEC 20.0's deck). */
  built: boolean;
}

const P = (id: PrincipleId, group: PrincipleGroup, opposite: PrincipleId, lasting: boolean, built: boolean, stepTicks = 600): Principle => ({ id, group, opposite, lasting, stepTicks, built });

export const PRINCIPLES: Readonly<Record<PrincipleId, Principle>> = {
  growth: P('growth', 'body', 'shrink', true, true),
  shrink: P('shrink', 'body', 'growth', true, true),
  lighten: P('lighten', 'body', 'weigh', false, true),
  weigh: P('weigh', 'body', 'lighten', false, true),
  haste: P('haste', 'body', 'slow', false, true),
  slow: P('slow', 'body', 'haste', false, true),
  // Mend and wither change harm (sim/harm.ts), 15 a step. Not yet built: a body can't become two or join another.
  mend: P('mend', 'body', 'wither', true, true),
  wither: P('wither', 'body', 'mend', true, true),
  duplicate: P('duplicate', 'body', 'fuse', true, false),
  fuse: P('fuse', 'body', 'duplicate', true, false),
  // Heat and freeze move body heat (and freeze speed), and harm a body taken past its range when they land.
  heat: P('heat', 'matter', 'freeze', false, true),
  freeze: P('freeze', 'matter', 'heat', false, true),
  // Not yet built: nothing passes through rock in this build.
  phase: P('phase', 'matter', 'set', false, false),
  set: P('set', 'matter', 'phase', false, true, 100),
  // Spark: 5 harm a step when it lands, and the scientist drops what is in hand; nothing to undo when it passes.
  // No circuits yet, so it does nothing to a cell.
  spark: P('spark', 'matter', 'drain', false, true),
  drain: P('drain', 'matter', 'spark', false, true, 100),
  hide: P('hide', 'matter', 'beacon', false, true),
  // Not yet built: no body turns to another in this build.
  beacon: P('beacon', 'matter', 'hide', false, false),
  enrage: P('enrage', 'mind', 'pacify', false, true),
  pacify: P('pacify', 'mind', 'enrage', false, true),
  // Not yet built: wits need the puzzle box, loyalty the bell. Swap is: the target's mind and the nearest other's,
  // within 3 cells, change places while it lasts (sim/hook/effect.ts).
  sharpen: P('sharpen', 'mind', 'dull', true, false),
  dull: P('dull', 'mind', 'sharpen', true, false),
  devotion: P('devotion', 'mind', 'spite', false, false),
  spite: P('spite', 'mind', 'devotion', false, false),
  swap: P('swap', 'mind', 'swap', false, true),
};

/** How many of each group a seed deals (SPEC 10.3) *(tuning, Q29)*. */
export const DEAL_COUNTS: Readonly<Record<PrincipleGroup, number>> = { body: 3, matter: 3, mind: 2 };

/**
 * PLACEHOLDER (until plots exist, M5): the principles "the plot may be built on" (SPEC 10.3's fair deal, 17.1).
 * Growth stands in for them, so every seed's deal holds growth among its body principles. The deal reads this list;
 * the plot's own principles replace it at M5.
 */
export const PLOT_PRINCIPLES: readonly PrincipleId[] = ['growth'];
