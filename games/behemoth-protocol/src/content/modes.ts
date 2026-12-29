import { screen, type ScreenDef } from './behaviors';
import type { EnemyId } from './enemies';

/**
 * Battle modes (SPEC §4.4): what a battle asks of the Behemoth beyond reaching the extraction line.
 * Every mode ends at the extraction line; Breach and Chase add an objective, a set of target units
 * (`sim/objective.ts`). Destroying them pays the mode's bonus, a share per target; missing some never
 * stops the run, it just pays less. M3: Assault, Breach, Chase. Intercept (M4) sets an armored train
 * running the length of the field: its engines are the targets. Gauntlet (M4) has the same double
 * line and no armored train: short attack trains come up it from behind, one after another, and
 * their engines are the targets. Pursuit (M4, a first slice) sets the Monolith coming on behind
 * (`sim/monolith.ts`) and a command post late on the route that kills it: the post is the target. Its
 * `weight` is 0, so no ordinary map node draws it: a run meets one only as Decapitation's last
 * objective, the high command, on every difficulty but Easy (`DirectiveDef.finalMode`,
 * `DifficultyDef.finalMode`, `setObjectiveModes` in sim/sectorMap.ts). It's also fought from
 * `?mode=pursuit` and the mission builder.
 */

export type BattleModeId = 'assault' | 'breach' | 'chase' | 'intercept' | 'gauntlet' | 'pursuit';
export const MODE_IDS: readonly BattleModeId[] = ['assault', 'breach', 'chase', 'intercept', 'gauntlet', 'pursuit'];

/** Targets per node strength (normal, strong, objective). */
export type ByStrength = { normal: number; strong: number; objective: number };

export interface ModeDef {
  id: BattleModeId;
  name: string;
  /** The map's intel line and the battle's opening call. */
  goal: string;
  /** Relative odds of a battle node (past the opening battle) being fought in this mode. */
  weight: number;
  /** Salvage for destroying every target, paid as a share per target destroyed. */
  bonus: number;
  /** Multiplier on the doctrine's post size: the objective brings its own fight. */
  posts: number;
  /** The battle is this many times the usual length (default 1). */
  length?: number;
  /** At most this many battles of the mode in a sector (default: no limit). */
  perSector?: number;
  /** What a target is called on the HUD and in the banners (singular, plural). */
  target?: [string, string];
  /**
   * Pursuit: the Monolith comes on behind the hull for the whole battle (`sim/monolith.ts`), and a
   * command post stands late on the route, the mode's one target: destroy it and the Monolith
   * destroys itself. Every number is `PURSUIT` in tuning.ts.
   */
  monolith?: boolean;
  /** Breach: the fortified line holding the objective (SPEC §4.4: walls, bunkers, emplacements). */
  fortress?: {
    /** Where its wall stands, as a share of the way from the start to the extraction line (range). */
    at: readonly [number, number];
    /** Armed positions set into the wall: the targets. */
    guns: ByStrength;
    /** What fills each position, in turn along the wall (between the two end positions, when `howitzer.ends`). */
    units: readonly EnemyId[];
    /**
     * The position that lobs its shells (the user, Dec 2026): a gun that fires straight can't fire
     * out of rock, so a position with rock on its rows within `shutIn` columns in front of it is
     * this unit instead. With `ends`, so is the outermost position at each end of a wall of three
     * or more, rock or no rock.
     */
    howitzer: { unit: EnemyId; shutIn: number; ends: boolean };
    /** Gates through the wall and their width in rows. */
    gates: number;
    gateWidth: readonly [number, number];
    /**
     * Field batteries dug in behind the wall near the sides (not targets): they shell the approach
     * and the breach. `batteryDepth` is how far behind the wall (world units).
     */
    batteries: ByStrength;
    batteryDepth: number;
    /**
     * A heavy laser tower (SPEC §7.11) in place of one of the wall's straight-firing guns (not an end
     * position, not one rock shuts in): the odds a wall has one, by strength, rolled on the battle
     * seed's own stream. It is one of the wall's guns, a target like the rest, put down as soon as its
     * reach touches the frame, ahead of the others (`sim/laser.ts`).
     */
    laser: { unit: EnemyId; chance: ByStrength };
  };
  /**
   * Intercept and Gauntlet: a double rail line the whole length of the field (SPEC §4.4), and what
   * runs on it. What a train is made of is content/trainCars.ts; how it runs is `TRAIN` in tuning.ts.
   */
  train?: {
    /** An armored train runs the line from its station, its engines the targets (Intercept). */
    armored: boolean;
    /** Hovercraft riding with the armored train from the start (escorts, not targets). */
    escorts: ByStrength;
    escort: EnemyId;
    /** What the alert clock's waves bring: only units that can keep up with a running fight. */
    waves: Partial<Record<EnemyId, number>>;
    /**
     * Attack trains (`TRAIN.raid`): the first comes `first` s in, then one every `every` s (a
     * range), on one of `tracks` (0 the armored train's, 1 the second). With `count`, that many
     * come and their engines are the mode's targets (Gauntlet); without it they keep coming while
     * the armored train runs, and aren't targets. `caboose`: the odds one has an armored caboose.
     */
    raids?: { first: number; every: readonly [number, number]; tracks: readonly (0 | 1)[]; count?: ByStrength; caboose: number };
  };
  /** Chase: a convoy fleeing up the field toward the far end (SPEC §4.4). */
  convoy?: {
    /** Haulers: the targets. */
    haulers: ByStrength;
    /** Mine layers at the convoy's tail (escorts, not targets). */
    layers: ByStrength;
    /**
     * Each hauler's own guard (escorts, not targets; user's playtest, Dec 6, 2026: "each convoy unit
     * should have it's own 2 rearfiring trucks with it"): `count` of `unit`, riding `behind` its
     * hauler, `across` to either side, keeping its pace and firing back at the hull. One whose hauler
     * is gone falls into the column.
     */
    guards: { unit: EnemyId; count: number; behind: number; across: number };
    /** The escorts screening the convoy at the start, spread along it on both sides of the lane. */
    start: Partial<Record<EnemyId, number>>;
    /**
     * More escorts while a hauler is still running: the first after `first` s, then one every
     * `every` s, up to `count` in a battle, each drawn from `escortMix`. Each comes in off screen,
     * `behind` the frame's trailing edge toward a side of the field, zooms up past the hull (a pass
     * up its side, `escort.join`), and races on up to join the screen (user's playtest, Dec 6, 2026:
     * "not in a big cluster to start with, coming in from the sides, zooming up to join the convoy";
     * then "do not spawn enemies on the screen, should be off screen then zoom up by the behemoth").
     */
    escortMix: Partial<Record<EnemyId, number>>;
    reinforce: { first: readonly [number, number]; every: readonly [number, number]; count: ByStrength; behind: number };
    /**
     * Its speed, as a multiple of the Behemoth's rated cruise: a little faster, so a cruising
     * Behemoth loses ground and has to surge (or shoot) to close.
     */
    speed: number;
    /** A damaged vehicle slows down: at 0 HP it would be down to this share of the convoy's speed. */
    hurt: number;
    /**
     * Gap between vehicles in the column (world units), and how far ahead of the frame's top the lead
     * starts; a column too long for that starts further out, so its tail is `tailClear` ahead of the frame.
     */
    spacing: number;
    lead: number;
    tailClear: number;
    /** Seconds between a mine layer's mines (while the hull is in its range), and how many it carries. */
    mineEvery: number;
    mines: number;
    /**
     * The column: a healthy vehicle closes up to `spacing` behind the nearest healthy one ahead of
     * it, at `cohesion.gain` units/s per unit of gap, at most `cohesion.max` × its pace (the lead
     * never waits).
     */
    cohesion: { gain: number; max: number };
    /**
     * The Behemoth within `range` of any convoy vehicle alarms the whole convoy until `hold` s after
     * it's out of range (the banner `call`, once a battle). Alarmed, healthy vehicles push their pace
     * by `sprint` and spread across the lane to `spread` off its center, so one ram can't take two.
     */
    alarm: { range: number; hold: number; call: string };
    sprint: number;
    spread: number;
    /**
     * Triage: a vehicle under `hurtAt` of its HP gives way, pulling `aside` off the lane's center and
     * out of the column, and the rest go on without it.
     */
    hurtAt: number;
    aside: number;
    /** The escorts' role: they screen the haulers (`ScreenDef`). */
    escort: ScreenDef;
  };
}

export const MODES: Record<BattleModeId, ModeDef> = {
  assault: {
    id: 'assault',
    name: 'Assault',
    goal: 'Reach the extraction line',
    weight: 2,
    bonus: 0,
    posts: 1,
  },
  breach: {
    id: 'breach',
    name: 'Breach',
    goal: 'Destroy the fortress guns, then exit',
    weight: 1,
    bonus: 60,
    posts: 0.8,
    target: ['gun', 'guns'],
    fortress: {
      at: [0.55, 0.7],
      guns: { normal: 3, strong: 4, objective: 5 },
      units: ['gunEmplacement', 'weaponTower', 'rocketBunker'],
      howitzer: { unit: 'howitzerPit', shutIn: 4, ends: true },
      gates: 2,
      gateWidth: [3, 4],
      batteries: { normal: 1, strong: 1, objective: 2 },
      batteryDepth: 150,
      laser: { unit: 'laserTower', chance: { normal: 0.25, strong: 0.35, objective: 0.5 } },
    },
  },
  chase: {
    id: 'chase',
    name: 'Chase',
    goal: 'Run down the convoy before it escapes',
    weight: 1,
    bonus: 60,
    posts: 0.6,
    target: ['hauler', 'haulers'],
    convoy: {
      haulers: { normal: 3, strong: 4, objective: 5 },
      // 1/1/2 → 2/2/3 (the user, Dec 6, 2026: "add additional minelayer").
      layers: { normal: 2, strong: 2, objective: 3 },
      // Dec 6, 2026 (the user: "too easy to catch, they should start a little further ahead of the
      // behemoth and have more escorts, maybe additional escorts fall in over time"; then "should
      // start with a few (4) escort hovercraft", and "a rear-firing truck that can keep up with the
      // convoy while shooting at the behemoth"): `lead` 170 → 280, 4 hovercraft at the start, gun
      // trucks, and `reinforce`.
      guards: { unit: 'gunTruck', count: 2, behind: 22, across: 18 },
      start: { hovercraft: 4 },
      // Mostly hovercraft, fast enough to keep the screen and peel off to raid the hull's rear (`escort.peel`).
      escortMix: { lightTank: 1, hovercraft: 3 },
      reinforce: { first: [8, 12], every: [14, 20], count: { normal: 3, strong: 4, objective: 5 }, behind: 12 },
      // 1.15 → 1.2 (the user, Dec 6, 2026: "increase convoy speed slightly").
      speed: 1.2,
      hurt: 0.5,
      // 34 → 48 → 64 → 84 → 104 (the user, Dec 6, 2026: "add a bit more distance between each of the convoy", then "a bit more", then "increase the distance between convoy units", then "bigger separation between the convoy units").
      spacing: 104,
      // 280 → 360 → 460 (the user, Dec 6, 2026: "start the convoy a little further ahead of the behemoth", then "further ahead").
      lead: 460,
      tailClear: 60,
      mineEvery: 2.4,
      mines: 6,
      cohesion: { gain: 0.8, max: 1.25 },
      alarm: { range: 200, hold: 4, call: 'The convoy scatters' },
      sprint: 1.1,
      spread: 40,
      hurtAt: 0.45,
      aside: 56,
      escort: screen({
        peel: { screen: [6, 12], attack: [8, 12] },
        join: { out: 60, ahead: 140, max: 10 },
        nimble: ['hovercraft'],
      }),
    },
  },
  intercept: {
    id: 'intercept',
    name: 'Intercept',
    goal: 'Stop the armored train: destroy its engines',
    weight: 0.6,
    bonus: 90,
    posts: 0.3,
    // Long, because the train runs faster than the Behemoth cruises: about four minutes at its full pace.
    length: 2.5,
    perSector: 1,
    target: ['engine', 'engines'],
    train: {
      armored: true,
      escorts: { normal: 2, strong: 3, objective: 3 },
      escort: 'hovercraft',
      waves: { hovercraft: 1 },
      // "Every minute or so" (user), on the second track.
      raids: { first: 45, every: [50, 70], tracks: [1], caboose: 0.35 },
    },
  },
  gauntlet: {
    id: 'gauntlet',
    name: 'Gauntlet',
    goal: 'Destroy the attack trains as they come up the line',
    weight: 0.6,
    bonus: 80,
    posts: 0.5,
    length: 1.6,
    perSector: 1,
    target: ['raider', 'raiders'],
    train: {
      armored: false,
      escorts: { normal: 0, strong: 0, objective: 0 },
      escort: 'hovercraft',
      waves: { hovercraft: 1 },
      raids: { first: 6, every: [13, 19], tracks: [0, 1], count: { normal: 7, strong: 9, objective: 11 }, caboose: 0.4 },
    },
  },
  pursuit: {
    id: 'pursuit',
    name: 'Pursuit',
    goal: 'Outrun the Monolith: destroy its command post',
    // No ordinary map node draws it: a run meets one only as Decapitation's last objective (not on
    // Easy; `finalMode`). Also fought from `?mode=pursuit` and the mission builder.
    weight: 0,
    bonus: 100,
    // The rest of the battle is an Assault's: the node's defenders and the alert clock as they come.
    posts: 1,
    target: ['command post', 'command posts'],
    monolith: true,
  },
};
