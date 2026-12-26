import type { BehaviorDef, BehaviorKind, ScreenDef } from '../../content/behaviors';
import type { Enemy } from '../entities';
import type { World } from '../world';
import { alongside } from './alongside';
import { ambusher } from './ambusher';
import { besiege } from './besiege';
import { blocker } from './blocker';
import { carrier } from './carrier';
import { charge } from './charge';
import { commander } from './command';
import { convoy } from './convoy';
import { dodge } from './dodge';
import { fixed } from './fixed';
import { getaway } from './getaway';
import { guard } from './guard';
import { holdAhead } from './holdAhead';
import { holdStretch } from './holdStretch';
import { navigate, type Goal, type Velocity } from './nav';
import { patrol } from './patrol';
import { raider } from './raider';
import { spotter } from './radar';
import { screen } from './screen';
import { fallBack } from './smarts';
import { skirmisher } from './skirmisher';
import { skirmishLine } from './skirmishLine';
import { stalker } from './stalker';
import { weave } from './weave';

/** A behavior's step: where the unit wants to be this tick, from its def (content/behaviors.ts); null = stay put. */
type Step<K extends BehaviorKind> = (e: Enemy, d: Extract<BehaviorDef, { kind: K }>, w: World, dt: number) => Goal | null;

const STEPS: { [K in BehaviorKind]: Step<K> } = {
  skirmisher,
  holdAhead,
  ambusher,
  skirmishLine,
  fixed,
  convoy,
  charge,
  stalker,
  screen,
  raider,
  guard,
  spotter,
  commander,
  carrier,
  getaway,
  patrol,
  holdStretch,
  blocker,
  alongside,
};

const step = (e: Enemy, d: BehaviorDef, w: World, dt: number) => (STEPS[d.kind] as (e: Enemy, d: BehaviorDef, w: World, dt: number) => Goal | null)(e, d, w, dt);

/**
 * Whether a screening unit is off on an attack of its own just now (`ScreenDef.peel`): spells of
 * screening and attacking take turns; each attack starts its own behavior afresh (a raid stages again).
 */
function peeled(e: Enemy, p: NonNullable<ScreenDef['peel']>, w: World, dt: number): boolean {
  const ai = e.ai;
  if (ai.peelT === undefined) ai.peelT = w.rng.range(0, p.screen[1]);
  ai.peelT -= dt;
  if (ai.peelT <= 0) {
    ai.peeled = !ai.peeled;
    ai.peelT = w.rng.range(...(ai.peeled ? p.attack : p.screen));
    if (ai.peeled) ai.raid = undefined;
  }
  return ai.peeled === true;
}

/**
 * What the unit wants this tick: the goal of its role if the battle gave it one (dropped once the
 * role has nothing left to do), else its own behavior's; or in the last stand its siege ring (unless
 * it has none: convoys and bomb trucks keep running). Reached by `navigate`, with the unit's weave
 * on top if it has one.
 */
export function behave(e: Enemy, w: World, dt: number): Velocity {
  const own = e.def.behavior;
  const sieging = w.lastStand !== null && own.siege !== null;
  let goal: Goal | null;
  if (sieging) goal = besiege(e, own.siege!, w, dt);
  else {
    goal = e.role ? step(e, e.role, w, dt) : null;
    if (!goal) {
      e.role = undefined;
      goal = step(e, own, w, dt);
    } else if (e.role?.kind === 'screen' && e.role.peel && !e.ai.joining && peeled(e, e.role.peel, w, dt)) goal = step(e, own, w, dt);
  }
  if (goal && !sieging) goal = fallBack(e, w, goal);
  let v = goal ? navigate(e, w, goal, dt) : { vx: 0, vy: 0 };
  // A unit that dodges the hull's fire (`Common.dodge`: hovercraft), in any role.
  if (!sieging && own.dodge) v = dodge(e, own.dodge, w, dt, v);
  return own.weave && !sieging ? weave(e, own.weave, w, dt, v) : v;
}
