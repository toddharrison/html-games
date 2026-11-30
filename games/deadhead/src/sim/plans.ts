// The ship classes' plans (SPEC 8.9), compiled once and checked: a plan that fails its checks (plan.ts)
// is never played, so a bad edit fails loudly in the tests. Apart from deck.ts so that the ship builder can
// compile a plan without pulling every ship file into its page.

import { NEEDS_FIXTURES } from '../content/ships/components.ts';
import { BULLOCK } from '../content/ships/bullock.ts';
import { DRAY } from '../content/ships/dray.ts';
import type { ComponentId, DeckPlanData } from '../content/ships/format.ts';
import { WHIPPET } from '../content/ships/whippet.ts';
import { compilePlan, type Plan } from './deck.ts';
import { checkPlan } from './plan.ts';

/** The components every class carries (SPEC 8.3): each needs its fixtures. */
export const CARRIED: ComponentId[] = NEEDS_FIXTURES;

/** Every class's plan. The run starts in a Dray; the Whippet and the Bullock are played from M3 (yards). */
export const PLANS: Record<string, DeckPlanData> = { dray: DRAY, whippet: WHIPPET, bullock: BULLOCK };
const compiled: Record<string, Plan> = {};

export function getPlan(id: string): Plan {
  const hit = compiled[id];
  if (hit) return hit;
  const data = PLANS[id];
  if (!data) throw new Error(`no deck plan "${id}"`);
  const plan = compilePlan(data);
  const problems = checkPlan(plan, CARRIED);
  if (problems.length > 0) {
    const list = problems.slice(0, 8).map((p) => `${p.rule} at deck ${p.deck} ${p.x},${p.y} ${JSON.stringify(p.slots ?? {})}`);
    throw new Error(`deck plan "${id}" fails its checks:\n${list.join('\n')}`);
  }
  return (compiled[id] = plan);
}
