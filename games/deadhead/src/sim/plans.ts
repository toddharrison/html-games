// The ship classes' plans (SPEC 8.9), compiled once and checked: a plan that fails its checks (plan.ts)
// is never played, so a bad edit fails loudly in the tests. Apart from deck.ts so that the ship builder can
// compile a plan without pulling every ship file into its page.

import { CLASSES, type ClassData } from '../content/ships/classes.ts';
import { NEEDS_FIXTURES } from '../content/ships/components.ts';
import { BULLOCK } from '../content/ships/bullock.ts';
import { CUTTER } from '../content/ships/cutter.ts';
import { DRAY } from '../content/ships/dray.ts';
import { HACKNEY } from '../content/ships/hackney.ts';
import { MASTIFF } from '../content/ships/mastiff.ts';
import { PALFREY } from '../content/ships/palfrey.ts';
import { MULE } from '../content/ships/mule.ts';
import { SUMPTER } from '../content/ships/sumpter.ts';
import { TUN } from '../content/ships/tun.ts';
import type { ComponentId, DeckPlanData } from '../content/ships/format.ts';
import { WHIPPET } from '../content/ships/whippet.ts';
import { compilePlan, type Plan } from './deck.ts';
import { hashValue } from './hash.ts';
import { checkPlan } from './plan.ts';
import type { GameState } from './state.ts';

/** The components every class carries (SPEC 8.3): each needs its fixtures. */
export const CARRIED: ComponentId[] = NEEDS_FIXTURES;

/** Every class's plan. The run starts in a Dray; the Whippet and the Bullock are played from M3 (yards). */
export const PLANS: Record<string, DeckPlanData> = { dray: DRAY, whippet: WHIPPET, bullock: BULLOCK, sumpter: SUMPTER, hackney: HACKNEY, tun: TUN, mule: MULE, cutter: CUTTER, mastiff: MASTIFF, palfrey: PALFREY };
const compiled: Record<string, Plan> = {};

/** A plan's data compiled and checked: one that fails is never played. */
function checked(data: DeckPlanData): Plan {
  const plan = compilePlan(data);
  const problems = checkPlan(plan, CARRIED);
  if (problems.length > 0) {
    const list = problems.slice(0, 8).map((p) => `${p.rule} at deck ${p.deck} ${p.x},${p.y} ${JSON.stringify(p.slots ?? {})}`);
    throw new Error(`deck plan "${data.id}" fails its checks:\n${list.join('\n')}`);
  }
  return plan;
}

/** A class's plan as it is drawn. A hull's own is `planOf` (she may have been refitted). */
export function getPlan(id: string): Plan {
  const hit = compiled[id];
  if (hit) return hit;
  const data = PLANS[id];
  if (!data) throw new Error(`no deck plan "${id}"`);
  return (compiled[id] = checked(data));
}

/**
 * The key of a hull's own plan (SPEC 8.12): it names the data (the class and a hash of all of it), so what is
 * worked out from a plan and kept is kept by what it came from (SPEC 17.3).
 */
export function planKey(cls: string, data: DeckPlanData): string {
  return `${cls}:${hashValue(data)}`;
}

/** A class's plan as a hull's own: a copy of the drawing, and its key. */
export function ownPlan(cls: string): { decks: DeckPlanData; decksKey: string } {
  const data = PLANS[cls];
  if (!data) throw new Error(`no deck plan "${cls}"`);
  const decks = JSON.parse(JSON.stringify(data)) as DeckPlanData;
  return { decks, decksKey: planKey(cls, decks) };
}

const own: Record<string, Plan> = {};

/** Her plan, compiled and checked. Its `id` is its key, so no two plans share one. */
export function planOf(s: GameState): Plan {
  const key = s.ship.decksKey;
  return (own[key] ??= checked({ ...s.ship.decks, id: key }));
}

/** Give her a changed plan (a refit): it must pass its checks, or nothing changes and this throws. */
export function setPlan(s: GameState, decks: DeckPlanData): void {
  const key = planKey(s.ship.plan, decks);
  own[key] ??= checked({ ...decks, id: key });
  s.ship.decks = decks;
  s.ship.decksKey = key;
}

/** What a plan has of the things a hull's numbers come from (SPEC 8.12). */
export interface Measures {
  /** Cargo floor: the hold's bay tiles. */
  bays: number;
  /** Places to sleep: the use spots of her beds and bunks. */
  berths: number;
  /** Tiles of fuel tank. */
  tank: number;
  /** Tiles of racks, shelves, and cold store. */
  stores: number;
}

export function measure(plan: Plan): Measures {
  const cells = (kinds: string[]) => plan.fixtures.filter((f) => kinds.includes(f.kind)).reduce((n, f) => n + f.shape.join('').replace(/\./g, '').length, 0);
  return {
    bays: plan.bay.filter(Boolean).length,
    berths: plan.fixtures.filter((f) => f.kind === 'bed' || f.kind === 'bunk').reduce((n, f) => n + f.use.length, 0),
    tank: cells(['fuelTank']),
    stores: cells(['racks', 'shelf', 'coldStore']),
  };
}

const measures: Record<string, Measures> = {};
const stats: Record<string, { base: ClassData; out: ClassData }> = {};
const FIELDS = ['berths', 'hold', 'speed', 'fuelPerDay', 'tank', 'stores', 'upkeep', 'price'] as const;

/**
 * The numbers of a hull of a class with this plan (SPEC 8.9, 8.12): her class's as it is drawn, with the hold, the
 * berths, the tank, and the stores in proportion to what the plan has of bays, berths, tank, and racks. A plan's
 * measures are kept by its id, which names its data (a class's drawing, or a hull's own key).
 */
export function statsFor(cls: string, plan: Plan): ClassData {
  const base = CLASSES[cls as keyof typeof CLASSES];
  const drawn = (measures[cls] ??= measure(getPlan(cls)));
  const hers = (measures[plan.id] ??= measure(plan));
  const scale = (n: number, has: number, had: number) => (had > 0 ? Math.round((n * has) / had) : n);
  return {
    ...base,
    hold: scale(base.hold, hers.bays, drawn.bays),
    berths: scale(base.berths, hers.berths, drawn.berths),
    tank: scale(base.tank, hers.tank, drawn.tank),
    stores: scale(base.stores, hers.stores, drawn.stores),
  };
}

/**
 * A hull's numbers (SPEC 8.9, 8.12): `statsFor` her class and her own plan, so a hull as drawn has her class's
 * numbers exactly. Kept by the plan's key and by the class's numbers as they stood (tuning changes them).
 */
export function statsOf(s: GameState): ClassData {
  const key = s.ship.decksKey;
  const base = CLASSES[s.ship.plan as keyof typeof CLASSES];
  const hit = stats[key];
  if (hit && FIELDS.every((f) => hit.base[f] === base[f])) return hit.out;
  const out = statsFor(s.ship.plan, planOf(s));
  stats[key] = { base: { ...base }, out };
  return out;
}
