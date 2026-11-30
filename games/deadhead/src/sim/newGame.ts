// A new run (SPEC 4.5): a setup form and the sector it makes. The run starts docked at the lender's port,
// alone, in the Dray the lender held, her parts as her past left them (SPEC 8.11). Everything after follows
// from the setup and the commands, so the same form always starts the same run.

import { SKILLS, START, BACKGROUNDS } from '../content/start.ts';
import type { ComponentId } from '../content/ships/format.ts';
import { CONDITION_POINT, HOUR } from '../content/tuning.ts';
import { FUEL_UNIT, RATION_UNIT, START_MONEY, START_RATIONS } from '../content/economy.ts';
import { CLASSES } from '../content/ships/classes.ts';
import { openDebt } from './debt.ts';
import { openMarkets, remember } from './market.ts';
import { emptyTally } from './money.ts';
import { makeBoard } from './jobs.ts';
import { freshXp } from './body.ts';
import { captainBackground, makeHall } from './crew.ts';
import { getPlan } from './plans.ts';
import { makeStreams } from './rng.ts';
import { arrive } from './sector/arrival.ts';
import { generateSector } from './sector/generate.ts';
import type { Sector } from './sector/types.ts';
import { nameOf } from './sector/world.ts';
import { presetSetup, setupCode, withHelp, type Setup } from './setup.ts';
import { signFirstJob } from './firstJob.ts';
import type { ComponentState, GameState, Skill } from './state.ts';

/** The save schema: bump it when GameState's shape changes. */
export const SCHEMA = 7;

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
  const setup: Setup = typeof from === 'string' ? presetSetup(from) : withHelp(JSON.parse(JSON.stringify(from)) as Setup);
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
  const cls = CLASSES[setup.applicant.shipClass];
  const s: GameState = {
    schema: SCHEMA,
    seed: setup.seed,
    setup,
    sector,
    year: sector.year,
    tick: 0,
    time: START.hour * HOUR,
    clock: { pace: 'action', speed: 0, paused: false },
    rng,
    ship: {
      plan: plan.id, name: nameOf(ship), note: ship.id, docked: start.port, dockedAt: START.hour * HOUR, spares: START.spares,
      fuel: Math.floor(cls.tank / 2) * FUEL_UNIT, rations: START_RATIONS * RATION_UNIT, cargo: [], components,
    },
    flight: null,
    flights: 0,
    money: START_MONEY,
    course: null,
    plan: null,
    wait: null,
    markets: [],
    output: [],
    strikes: [],
    known: [],
    board: [],
    contracts: [],
    first: null,
    debt: openDebt(start.lender, start.price),
    post: [],
    receipts: [],
    ledgerAt: -1,
    news: [],
    event: null,
    seen: [],
    queued: [],
    flags: [],
    nextEvent: 0,
    ending: null,
    sheets: [],
    law: { held: -1, notice: null, rooms: [] },
    tally: emptyTally(),
    captain: { past: null, contact: -1, contactKind: '' },
    people: [{ id: CAPTAIN, role: 'captain', at: { ...plan.start }, path: [], along: 0, task: null, skills, xp: freshXp(), fatigue: 0, dozing: false, note, crew: null }],
    bonds: [],
    hall: [],
    hallAt: -1,
    former: [],
    employer: 0,
    said: [],
    talking: null,
    stove: -1,
    alerts: [],
    log: [{ t: START.hour * HOUR, key: 'log.start', slots: { ship: `#s${ship.id}`, place: `#l${start.port}` } }],
    saveMarks: 0,
    nextId: 1,
  };
  // The markets open as trade has left them, the first contract is signed with the papers, and the first
  // board is up (SPEC 4.5, 6.2, 7.1).
  openMarkets(s);
  signFirstJob(s);
  remember(s);
  makeBoard(s);
  captainBackground(s);
  makeHall(s, true);
  return s;
}
