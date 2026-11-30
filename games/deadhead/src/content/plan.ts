// The planner's menu (SPEC 10.3) for a captain alone: each choice and the station it is done at, by fixture
// kind. "Fill it for me" repeats a day of `FILL_DAY`. M1b's starting values.

import type { FixtureKind } from './ships/format.ts';

export const PLAN_ACTS = ['helm', 'engine', 'sensors', 'sleep', 'rest', 'accounts', 'charts'] as const;

export const PLAN_STATION: Record<(typeof PLAN_ACTS)[number], FixtureKind> = {
  helm: 'helm', engine: 'board', sensors: 'console', sleep: 'bed', rest: 'table', accounts: 'desk', charts: 'desk',
};

/** SPEC 10.3: the planner warns when less than this much sleep is planned in a day. */
export const SLEEP_HOURS = 8;

/** A day of "fill it for me": the helm, a meal, the helm again, sleep. The first day has the accounts in it. */
export const FILL_DAY = [
  { act: 'helm', hours: 7 }, { act: 'rest', hours: 1 }, { act: 'helm', hours: 8 }, { act: 'sleep', hours: 8 },
] as const;
export const FILL_FIRST_DAY = [
  { act: 'helm', hours: 6 }, { act: 'accounts', hours: 1 }, { act: 'rest', hours: 1 }, { act: 'helm', hours: 8 }, { act: 'sleep', hours: 8 },
] as const;

/** The longest plan, hours. */
export const PLAN_MOST_HOURS = 24 * 60;
