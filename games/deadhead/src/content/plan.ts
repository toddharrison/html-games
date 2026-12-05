// The planner's menu (SPEC 10.3) for a captain alone: each choice and the station it is done at, by fixture
// kind. "Fill it for me" repeats a day of `FILL_DAY`. M1b's starting values.

import type { FixtureKind } from './ships/format.ts';

export const PLAN_ACTS = ['helm', 'engine', 'sensors', 'sleep', 'rest', 'cook', 'train', 'maintain', 'make', 'talk', 'accounts', 'charts', 'tend'] as const;

/** The station each is done at, by kind. Sleep is in the person's own berth; rest and a talk at the mess table. */
export const PLAN_STATION: Record<(typeof PLAN_ACTS)[number], FixtureKind> = {
  helm: 'helm', engine: 'board', sensors: 'console', sleep: 'bed', rest: 'table', cook: 'stove', train: 'bench', talk: 'table', accounts: 'desk', charts: 'desk',
  // Maintenance is done at the part's own fixture (SPEC 8.6): the tool chest only says where the tools are.
  maintain: 'toolChest', make: 'bench',
  // Beasts in the hold (SPEC 8.2): at the tie-downs, else the cargo hatch (sim/beasts.ts).
  tend: 'tiedown',
};

/** Choices only the captain makes (SPEC 10.3): the accounts, the charts, a talk. */
export const CAPTAIN_ONLY = ['accounts', 'charts', 'talk'] as const;

/** M2's watch bill with crew: mealtimes (hours into each day of the plan), a cook's hour before each, sleep 8 h. */
export const ROTA = { meals: [7, 19] as const, sleep: 8 };

/** SPEC 10.3: the planner warns when less than this much sleep is planned in a day. */
export const SLEEP_HOURS = 8;

/** With beasts aboard the fair rota feeds them once a day, from this hour, taken from whoever is least needed (SPEC 8.2). */
export const TEND_FROM = 9;
export const TEND_FROM_ACTS = ['sensors', 'rest', 'engine', 'helm'] as const;

/** A day of "fill it for me": the helm, a meal, the helm again, sleep. The first day has the accounts in it. */
export const FILL_DAY = [
  { act: 'helm', hours: 7 }, { act: 'rest', hours: 1 }, { act: 'helm', hours: 8 }, { act: 'sleep', hours: 8 },
] as const;
export const FILL_FIRST_DAY = [
  { act: 'helm', hours: 6 }, { act: 'accounts', hours: 1 }, { act: 'rest', hours: 1 }, { act: 'helm', hours: 8 }, { act: 'sleep', hours: 8 },
] as const;

/**
 * "Fill it for me" by a plan (SPEC 10.3): a fair rota for everyone, or one row's waking hours at one thing (the
 * helm, keeping up the ship, training, resting), its sleep, meals, cooking, and the accounts kept where the rota has them.
 */
export const PLAN_FILLS = ['rota', 'helm', 'maintain', 'train', 'rest'] as const;

/** Kept from the rota when a row is filled at one thing. */
export const FILL_KEEPS = ['sleep', 'cook', 'accounts', 'tend'] as const;

/** The longest plan, hours. */
export const PLAN_MOST_HOURS = 24 * 60;
