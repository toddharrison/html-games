// The first job (SPEC 4.5, 7.1, 18.6; SPEC 20, user 2026-11-30): a set contract signed with the papers, to a
// port chosen for its work, and the shipper's slip that teaches the ship on the way. Numbers *(tuning)*.

export const FIRST_JOB = {
  /** Tons of the shipper's cargo (a third of a Dray's hold). */
  tons: 20,
  /** The set fee on top of the freight: with it the first job pays about half to two-thirds of the first bill. */
  fee: 1500,
  /** Days of slack on the deadline beyond a haul's own, for a captain still learning her. */
  slackDays: 3,
  /** Fuel units the trip must leave in the tank to count as in reach on the first tank. */
  fuelLeft: 10,
  /** The least port size with a job board (SPEC 6.6), and the most cruise days the tutorial trip should take. */
  boardSize: 2,
  nearDays: 2,
};

/** The slip's steps (SPEC 18.6), in the order the slip lists them. */
export const SLIP_STEPS = ['helm', 'plot', 'castOff', 'bill', 'fault', 'dock', 'customs', 'handOver', 'board', 'hire'] as const;
export type SlipStep = (typeof SLIP_STEPS)[number];

/**
 * Where each step's hint points (SPEC 18.6): a fixture kind on the deck (or the part at fault), and the control
 * it needs: a menu item, a button, or a tab, by name. The UI draws them; nothing here changes the sim.
 */
export const SLIP_HINTS: Record<SlipStep, { fixture?: string; fault?: boolean; control?: string }> = {
  helm: { fixture: 'helm', control: 'manHelm' },
  plot: { fixture: 'helm', control: 'plot' },
  castOff: { fixture: 'helm', control: 'depart' },
  bill: { control: 'fill' },
  fault: { fault: true, control: 'repair' },
  dock: { control: 'lapse' },
  customs: { control: 'declare' },
  handOver: { fixture: 'lock', control: 'ashore' },
  board: { fixture: 'lock', control: 'jobs' },
  hire: { fixture: 'lock', control: 'hall' },
};
