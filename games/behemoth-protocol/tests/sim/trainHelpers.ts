import { afterEach, beforeEach } from 'vitest';
import { TRAIN_CAR_IDS, TRAIN_CARS, type TrainCarId } from '../../src/content/trainCars';
import { FIRE, TRAIN } from '../../src/content/tuning';
import type { WeaponId } from '../../src/content/weapons';
import { IDLE_COMMAND, type PlayerCommand } from '../../src/sim/behemoth';
import type { Enemy } from '../../src/sim/entities';
import type { SimEvent } from '../../src/sim/events';
import type { TrainState } from '../../src/sim/train';
import { createWorld, stepWorld, type World, type WorldOptions } from '../../src/sim/world';
import { hush } from './hush';

/**
 * What the train test files share (train, trainCars, trainCloseQuarters, attackTrains): a battle
 * with nothing in it but the train, a way to step it with the hull held somewhere, and the tuning
 * they switch off so a test sees one thing at a time. Each file keeps its own short `world` and
 * `run` over these, with the arguments its tests pass.
 */

export const OPTS = { seed: 1, frameWidth: 324, fieldRows: 21 };

export interface QuietOptions {
  /** The Behemoth can't break (default: it can't). */
  invulnerable?: boolean;
  /** Leave the attack trains that come up behind the armored one (default: none come). */
  raids?: boolean;
}

/**
 * An Intercept or a Gauntlet on a quiet field: no posts, no waves, no escorts, the hull's auto
 * weapons off. With no `layout` the train is built as the battle would build it.
 */
export function quietBattle(mode: 'intercept' | 'gauntlet', layout?: TrainCarId[], opts: Partial<WorldOptions> = {}, { invulnerable = true, raids = false }: QuietOptions = {}): World {
  const w = createWorld({ ...OPTS, ...opts, objective: { mode, strength: 'normal', ...(layout ? { train: layout } : {}) } });
  w.encounter.posts = [];
  w.encounter.alert.next = 1e9;
  w.enemies = w.enemies.filter((e) => e.train);
  w.behemoth.invulnerable = invulnerable;
  hush(w);
  if (!raids) w.train!.raid = null;
  return w;
}

export interface StepOptions {
  cmd?: Partial<PlayerCommand>;
  /** Puts the hull where it should be before each step (default: in the lane, rock-free and clear of the line). */
  hold?: (w: World) => void;
  /** The list the steps' events are added to (default: a new one). */
  events?: SimEvent[];
  /** After each step, before its events are cleared. */
  each?: (w: World) => void;
}

/** Steps the battle for `seconds`, and returns the events of those steps. */
export function stepBattle(w: World, seconds: number, { cmd = {}, hold, events = [], each }: StepOptions = {}): SimEvent[] {
  for (let i = 0; i < Math.round(seconds * 60); i++) {
    const b = w.behemoth;
    if (hold) hold(w);
    else b.y = w.terrain.laneY(b.x);
    stepWorld(w, { ...IDLE_COMMAND, aimX: b.x + 200, aimY: b.y, ...cmd });
    each?.(w);
    events.push(...w.events);
    w.events.length = 0;
  }
  return events;
}

export const train = (w: World): TrainState => w.train!;
/** The unit of the train's vehicle `i`, while it lives. */
export const liveUnit = (w: World, i: number): Enemy | undefined => w.enemies.find((e) => e.id === train(w).vehicles[i]!.enemyId && e.alive);
/** The train's pieces as `first-last:state`. */
export const states = (w: World): string[] => train(w).pieces.map((p) => `${p.first}-${p.last}:${p.state}`);
/** The enemy's shots with any of `weapons` among `events`. */
export const fired = (events: SimEvent[], ...weapons: WeaponId[]) =>
  events.filter((e): e is Extract<SimEvent, { type: 'fire' }> => e.type === 'fire' && e.owner === 'enemy' && weapons.includes(e.weapon));

/**
 * A pile's fireworks (blasts, cook-offs, burning wrecks) finish off cars at random: off for every
 * test of the file that calls this, and put back after each. Returns what they were, for the tests
 * that are about them.
 */
export function noFireworks(): { blast: number; odds: number; burn: number; wreck: number } {
  const was = { blast: TRAIN.derail.blast.damage, odds: TRAIN.derail.cookOff.odds, burn: TRAIN.derail.burn, wreck: FIRE.fuel.wreck };
  beforeEach(() => {
    TRAIN.derail.blast.damage = 0;
    TRAIN.derail.cookOff.odds = 0;
    TRAIN.derail.burn = 0;
    FIRE.fuel.wreck = 0;
  });
  afterEach(() => {
    TRAIN.derail.blast.damage = was.blast;
    TRAIN.derail.cookOff.odds = was.odds;
    TRAIN.derail.burn = was.burn;
    FIRE.fuel.wreck = was.wreck;
  });
  return was;
}

/**
 * Who rides on which roof is drawn by odds: nobody for every test of the file that calls this, and
 * the odds put back after each. Returns the cars with roofs to ride and what their odds were.
 */
export function noRiders(): { roofs: TrainCarId[]; odds: Partial<Record<TrainCarId, number>> } {
  const roofs = TRAIN_CAR_IDS.filter((id) => TRAIN_CARS[id].riders);
  const odds: Partial<Record<TrainCarId, number>> = Object.fromEntries(roofs.map((id) => [id, TRAIN_CARS[id].riders!.odds]));
  beforeEach(() => {
    for (const id of roofs) TRAIN_CARS[id].riders!.odds = 0;
  });
  afterEach(() => {
    for (const id of roofs) TRAIN_CARS[id].riders!.odds = odds[id]!;
  });
  return { roofs, odds };
}
