// A new run (SPEC 4.5): a setup form and the sector it makes. The run starts docked at the lender's port,
// alone, in the Dray the lender held, her parts as her past left them (SPEC 8.11). Everything after follows
// from the setup and the commands, so the same form always starts the same run.

import { openPost } from './mail.ts';
import { COMPARTMENT } from '../content/law.ts';
import { SKILLS, START, BACKGROUNDS } from '../content/start.ts';
import type { ComponentId } from '../content/ships/format.ts';
import { CONDITION_POINT, HOUR } from '../content/tuning.ts';
import { FUEL_UNIT, RATION_UNIT, START_MONEY, START_RATIONS } from '../content/economy.ts';
import { CLASSES } from '../content/ships/classes.ts';
import { openDebt, principalFor } from './debt.ts';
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
import { AIR_POINT } from './hazards.ts';
import { giveQuirks, leaveFinds } from './character.ts';
import { startFor } from './sector/present.ts';
import { rumourDay } from './rumours.ts';
import { RUMOUR } from '../content/living.ts';

/** The save schema: bump it when GameState's shape changes. */
export const SCHEMA = 17;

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
  const rng = makeStreams(setup.seed);
  // Another class starts from the sector's hull of that class in a lender's hands (SPEC 8.9, 4.5).
  // No hull of that class in a lender's hands: the lender offers the Dray (provisional).
  const asked = setup.applicant.shipClass;
  if (!startFor(sector, asked)) setup.applicant.shipClass = 'dray';
  const cls = setup.applicant.shipClass;
  const st = startFor(sector, cls);
  if (!st) throw new Error(`sector ${setup.seed} has no start`);
  sector.start = st;
  const note = arrive(sector, setup, rng.names, rng.history);
  const start = st;
  const plan = getPlan(cls);
  const components: ComponentState[] = [...st.parts]
    .sort((a, b) => (a.id < b.id ? -1 : 1))
    .map((p) => ({
      id: p.id as ComponentId, condition: p.condition * CONDITION_POINT, ceiling: p.ceiling * CONDITION_POINT, fault: null, tell: null, patches: 0,
      grade: 'used', jury: -1, juryKind: '', quirks: [],
    }));
  const skills = {} as Record<Skill, number>;
  const bg = BACKGROUNDS[setup.applicant.background] as Partial<Record<Skill, number>>;
  for (const k of SKILLS) skills[k] = bg[k] ?? 0;
  const ship = sector.ships[start.ship]!;
  const data = CLASSES[cls];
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
      plan: plan.id, name: nameOf(ship), note: ship.id, docked: start.port, dockedAt: START.hour * HOUR, spares: { new: 0, used: START.spares, salvaged: 0 }, mail: [], medical: START.medical,
      finds: [], compartments: setup.applicant.background === 'exSmuggler' ? [{ tons: COMPARTMENT.tons, grade: COMPARTMENT.edgeGrade }] : [], fuel: Math.floor(data.tank / 2) * FUEL_UNIT, rations: START_RATIONS * RATION_UNIT, cargo: [], components,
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
    debt: openDebt(start.lender, principalFor(setup, start.price)),
    credit: { loans: [], form: null, name: 0, burned: [] },
    post: [],
    receipts: [],
    deliveries: [],
    shoebox: [],
    ledgerAt: -1,
    news: [],
    event: null,
    seen: [],
    queued: [],
    flags: [],
    nextEvent: 0,
    ending: null,
    sheets: [],
    law: { held: -1, impounded: -1, notice: null, rooms: [], permits: [], registry: 0, tips: [], inspection: null, collector: null, escort: null },
    tally: emptyTally(),
    captain: { past: null, contact: -1, contactKind: '' },
    people: [{ id: CAPTAIN, role: 'captain', at: { ...plan.start }, path: [], along: 0, task: null, skills, xp: freshXp(), fatigue: 0, dozing: false, suit: false, hurt: 0, dying: -1, treated: false, note, crew: null, gear: [] }],
    bonds: [],
    hall: [],
    hallAt: -1,
    former: [],
    employer: 0,
    said: [],
    talking: null,
    stove: -1,
    alerts: [],
    doors: [],
    fires: [],
    air: plan.rooms.map(() => 100 * AIR_POINT),
    vents: [],
    adrift: null,
    hungry: -1,
    yardUntil: -1,
    log: [
      ...(asked !== cls ? [{ t: START.hour * HOUR, key: 'log.noClass', slots: { cls: `@class.${asked}` } }] : []),
      { t: START.hour * HOUR, key: 'log.start', slots: { ship: `#s${ship.id}`, place: `#l${start.port}` } },
    ],
    moments: [],
    deaths: [],
    scope: { contacts: [], slip: -1, next: 0 },
    boarding: null,
    fight: null,
    contacts: [],
    talk: [],
    rumours: [],
    stories: [],
    learned: [],
    salvage: { stripped: [], out: null },
    mail: [],
    mailContracts: [],
    postNames: [],
    lawSeen: [],
    saveMarks: 0,
    nextId: 1,
  };
  // The markets open as trade has left them, the first contract is signed with the papers, and the first
  // board is up (SPEC 4.5, 6.2, 7.1).
  giveQuirks(s);
  leaveFinds(s, plan);
  openMarkets(s);
  openPost(s);
  signFirstJob(s);
  remember(s);
  makeBoard(s);
  captainBackground(s);
  makeHall(s, true);
  // What was going round before she came (SPEC 14.2, M5a): RUMOUR.startDays of talk, dated back.
  for (let d = RUMOUR.startDays; d > 0; d--) rumourDay(s, d);
  return s;
}
