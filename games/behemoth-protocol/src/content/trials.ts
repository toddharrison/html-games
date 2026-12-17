import type { EnemyId } from './enemies';
import type { TargetClass, WeaponId } from './weapons';

/**
 * Field trials (SPEC §9.2): the weapons a new player's depots sell from the start, and the trial each
 * other one is opened by. A depot lends one of those at a time; carried and used until its goal is
 * met, it is authorized: depots sell it in every run from then on. A weapon's goal is meant to teach
 * what the weapon is for. `sim/trials.ts` reads a goal as data and knows no weapon by name.
 */

/** Sold from the start: what the Class II carries, and the plainest of each size. */
export const OPEN_WEAPONS: readonly WeaponId[] = [
  'heavyCannon',
  'titanCannon',
  'siegeHowitzer',
  'autocannon',
  'missileRack',
  'rotaryGun',
  'mortar',
  'flamethrower',
  'apGuns',
  'pdGuns',
  'pdLaser',
  'pulseLaser',
];

/** What a trial counts, with the weapon on trial alone. */
export type TrialGoal =
  /** Enemies destroyed: any, or those of these classes or kinds. */
  | { counts: 'kills'; classes?: readonly TargetClass[]; kinds?: readonly EnemyId[] }
  /** Shots that strike at least `units` enemies each (a slug's line, a bolt's leaps). */
  | { counts: 'multiHits'; units: number }
  /** Enemies set burning that weren't. */
  | { counts: 'lit' }
  /** Vehicles caught by a pulse (one pulse catching three counts three). */
  | { counts: 'stunned' };

export interface TrialDef {
  /** How soon it is offered: every weapon of a lower tier that fits the hull goes first. */
  tier: 1 | 2 | 3;
  need: number;
  goal: TrialGoal;
  /** What it asks, in the depot's and the banner's words. */
  ask: string;
  /** One line on getting the most out of the weapon. */
  advice: string;
}

/** Every weapon that isn't open from the start, in the order the record lists them. */
export const TRIALS: Partial<Record<WeaponId, TrialDef>> = {
  flakCannon: {
    tier: 1,
    need: 6,
    goal: { counts: 'kills', classes: ['infantry'], kinds: ['hovercraft'] },
    ask: 'Destroy 6 infantry or hovercraft',
    advice: 'Its shells burst at the cursor: aim at the middle of a group.',
  },
  beamLaser: {
    tier: 1,
    need: 8,
    goal: { counts: 'kills' },
    ask: 'Destroy 8 enemies',
    advice: 'Hold it on one target, and let go between targets: it drains power.',
  },
  swarmPod: {
    tier: 1,
    need: 10,
    goal: { counts: 'kills' },
    ask: 'Destroy 10 enemies',
    advice: 'Fire with a crowd in view: each missile picks a target of its own.',
  },
  teslaCoil: {
    tier: 1,
    need: 4,
    goal: { counts: 'kills' },
    ask: 'Destroy 4 enemies',
    advice: 'It fires by itself at short reach: drive close to the infantry.',
  },
  heavyLaser: {
    tier: 2,
    need: 12,
    goal: { counts: 'kills' },
    ask: 'Destroy 12 enemies',
    advice: 'It strikes at once, with no lead and no splash: pick off tanks at long range.',
  },
  arcProjector: {
    tier: 2,
    need: 3,
    goal: { counts: 'multiHits', units: 3 },
    ask: 'Strike 3 or more enemies with one bolt, 3 times',
    advice: 'The bolt leaps between enemies that stand close: aim at the nearest of a group.',
  },
  ballisticMissile: {
    tier: 2,
    need: 10,
    goal: { counts: 'kills' },
    ask: 'Destroy 10 enemies',
    advice: 'It lands two seconds after you fire: aim where they will be.',
  },
  rocketArtillery: {
    tier: 2,
    need: 6,
    goal: { counts: 'kills' },
    ask: 'Destroy 6 enemies',
    advice: 'It drops over cover and scatters: use it on a dug-in group that holds still.',
  },
  bunkerBuster: {
    tier: 2,
    need: 3,
    goal: { counts: 'kills', classes: ['light', 'heavy'] },
    ask: 'Destroy 3 vehicles or fortifications',
    advice: 'It is slow and cracks armor: save it for the heaviest thing in view.',
  },
  coilgun: {
    tier: 2,
    need: 3,
    goal: { counts: 'multiHits', units: 2 },
    ask: 'Hit 2 or more enemies with one slug, 3 times',
    advice: 'The slug goes through what it hits: fire when they line up.',
  },
  railgun: {
    tier: 3,
    need: 3,
    goal: { counts: 'multiHits', units: 2 },
    ask: 'Hit 2 or more enemies with one slug, 3 times',
    advice: 'It goes through every unit and wall in its line: wait for them to line up.',
  },
  thermobaric: {
    tier: 3,
    need: 8,
    goal: { counts: 'lit' },
    ask: 'Set 8 enemies burning',
    advice: 'Lob it into woods and houses: the fire finds what is hiding there.',
  },
  plasmaThrower: {
    tier: 3,
    need: 5,
    goal: { counts: 'kills' },
    ask: 'Destroy 5 enemies',
    advice: 'Its pools keep burning, and burn you too: never drive over one.',
  },
  empEmitter: {
    tier: 3,
    need: 6,
    goal: { counts: 'stunned' },
    ask: 'Disable 6 vehicles',
    advice: 'It kills nothing: pulse when vehicles close in, then shoot them as they sit.',
  },
};

/** The weapons with a trial, in the table's order. */
export const TRIAL_IDS = Object.keys(TRIALS) as WeaponId[];
