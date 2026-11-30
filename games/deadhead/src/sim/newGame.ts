// A new run (SPEC 4.5): a setup form and the sector it makes. The run starts docked at the lender's port,
// alone, in the Dray the lender held, her parts as her past left them (SPEC 8.11). Everything after follows
// from the setup and the commands, so the same form always starts the same run.

import { SKILLS, START, BACKGROUNDS } from '../content/start.ts';
import type { ComponentId } from '../content/ships/format.ts';
import { CONDITION_POINT, HOUR } from '../content/tuning.ts';
import { getPlan } from './plans.ts';
import { makeStreams } from './rng.ts';
import { arrive } from './sector/arrival.ts';
import { generateSector } from './sector/generate.ts';
import type { Sector } from './sector/types.ts';
import { nameOf } from './sector/world.ts';
import { presetSetup, setupCode, type Setup } from './setup.ts';
import type { ComponentState, GameState, Skill } from './state.ts';

/** The save schema: bump it when GameState's shape changes. */
export const SCHEMA = 3;

export const CAPTAIN = 1;

/**
 * Sectors already made this session, by seed and form. Generation is a pure function, so a run
 * started twice from one form needn't make its sector twice. Each run gets its own copy. A lookup only.
 */
const made: Record<string, string> = {};

export function sectorFor(setup: Setup): Sector {
  const key = `${setup.seed}|${setupCode(setup)}`;
  if (!made[key]) made[key] = JSON.stringify(generateSector(setup.seed, setup.sector));
  return JSON.parse(made[key]) as Sector;
}

/** A run from a setup (or a seed, on the preset) and its sector (made if not given). */
export function newGame(from: Setup | string, given?: Sector): GameState {
  const setup: Setup = typeof from === 'string' ? presetSetup(from) : JSON.parse(JSON.stringify(from)) as Setup;
  const sector: Sector = given ? (JSON.parse(JSON.stringify(given)) as Sector) : sectorFor(setup);
  const start = sector.start;
  if (!start) throw new Error(`sector ${setup.seed} has no start`);
  const rng = makeStreams(setup.seed);
  const note = arrive(sector, setup, rng.names, rng.history);
  const plan = getPlan(START.plan);
  const components: ComponentState[] = [...start.parts]
    .sort((a, b) => (a.id < b.id ? -1 : 1))
    .map((p) => ({ id: p.id as ComponentId, condition: p.condition * CONDITION_POINT, ceiling: p.ceiling * CONDITION_POINT, fault: null, patches: 0 }));
  const skills = {} as Record<Skill, number>;
  const bg = BACKGROUNDS[setup.applicant.background] as Partial<Record<Skill, number>>;
  for (const k of SKILLS) skills[k] = bg[k] ?? 0;
  const ship = sector.ships[start.ship]!;
  return {
    schema: SCHEMA,
    seed: setup.seed,
    setup,
    sector,
    year: sector.year,
    tick: 0,
    time: START.hour * HOUR,
    clock: { pace: 'action', speed: 0, paused: false },
    rng,
    ship: { plan: plan.id, name: nameOf(ship), note: ship.id, docked: start.port, spares: START.spares, components },
    flight: null,
    flights: 0,
    people: [{ id: CAPTAIN, role: 'captain', at: { ...plan.start }, path: [], along: 0, task: null, skills, note }],
    alerts: [],
    log: [{ t: START.hour * HOUR, key: 'log.start', slots: { ship: `#s${ship.id}`, place: `#l${start.port}` } }],
    saveMarks: 0,
    nextId: 1,
  };
}
