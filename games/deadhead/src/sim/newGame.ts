// A new run from a seed (SPEC 4.5, M0 form: no setup yet). Everything else follows from the seed and the
// commands, so the same seed always starts the same run.

import { START } from '../content/start.ts';
import type { ComponentId } from '../content/ships/format.ts';
import { CONDITION_POINT, HOUR } from '../content/tuning.ts';
import { getPlan } from './deck.ts';
import { makeStreams } from './rng.ts';
import type { ComponentState, GameState } from './state.ts';

/** The save schema: bump it when GameState's shape changes. */
export const SCHEMA = 1;

export const CAPTAIN = 1;

export function newGame(seed: string): GameState {
  const plan = getPlan(START.plan);
  const ids = Object.keys(START.components).sort() as ComponentId[];
  const components: ComponentState[] = ids.map((id) => {
    const [condition, ceiling] = START.components[id];
    return { id, condition: condition * CONDITION_POINT, ceiling: ceiling * CONDITION_POINT, fault: null, patches: 0 };
  });
  return {
    schema: SCHEMA,
    seed,
    tick: 0,
    time: START.hour * HOUR,
    clock: { pace: 'action', speed: 0, paused: false },
    rng: makeStreams(seed),
    ship: { plan: plan.id, name: START.shipName, docked: START.place, spares: START.spares, components },
    flight: null,
    flights: 0,
    people: [
      {
        id: CAPTAIN,
        role: 'captain',
        at: { ...plan.start },
        path: [],
        along: 0,
        task: null,
        skills: { ...START.captain },
      },
    ],
    alerts: [],
    log: [{ t: START.hour * HOUR, key: 'log.start', slots: { ship: START.shipName, place: `@place.${START.place}` } }],
    saveMarks: 0,
    nextId: 1,
  };
}
