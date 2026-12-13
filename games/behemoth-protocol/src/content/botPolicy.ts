import type { AddonId } from './addons';
import type { BotStyleId } from './botStyles';
import type { CoreComponent } from './chassis';
import type { TrackId } from './upgrades';

/**
 * How each play style plays the run between battles (SPEC §12 "Playtest bots"): at the sector map,
 * the depot, and events. Read by the run bot (`input/botRun.ts`), beside the styles themselves
 * (`content/botStyles.ts`). The numbers are mine, provisional; the leanings are the director's
 * (cautious repairs first and keeps a reserve, aggressive buys guns and upgrades first and repairs
 * only to a floor). Scores and values are in salvage, so the three parts weigh things alike.
 */

/**
 * A step of the depot's shopping list. The bot takes the first step, top down, that has something
 * it can do, does one action of it, and looks again from the top; it leaves when no step has.
 * - `repair`: every part under `below` of its integrity, in `REPAIR_ORDER`.
 * - `rearm`: everything spent (Rearm all in one action; one thing at a time if the sum is short).
 * - `bind`: a gun on RMB (which the battle bot fires only in close) onto Auto, while a fire-control
 *   channel is free and the slot allows it, so it fires at any range.
 * - `guns`: an empty hardpoint filled, then an empty bay, then a gun swapped for a better one (not
 *   one bought at this depot).
 * - `upgrades`: a core grade from the stock in `grades` order, then the `mods`, in order.
 * - `addons`: an add-on from the stock in `addons` order (a mount only with a gun for it in stock).
 *
 * A buy the hull is too heavy for (`maxLoad`) has room made for it first: a level of Load on the
 * drive, when the buy then fits and the bot can pay for both (`roomFor` in `input/botRun.ts`).
 */
export type DepotStep = { kind: 'repair'; below: number } | { kind: 'rearm' } | { kind: 'bind' } | { kind: 'guns' } | { kind: 'upgrades' } | { kind: 'addons' };
export type DepotStepKind = DepotStep['kind'];

export interface DepotPolicy {
  steps: readonly DepotStep[];
  /** Salvage no buy (guns, upgrades, add-ons) goes below. Repairs and rearming may spend it. */
  reserve: number;
  /** A gun for sale replaces a fitted one priced at least this many times less (by depot price). */
  betterBy: number;
  /**
   * The load (tons the drive feels over what it's rated for) a buy may take the hull to: past 1 it
   * slows steeply. A buy that leaves it no heavier is always allowed.
   */
  maxLoad: number;
  /** Core components it buys a higher grade of, in order. */
  grades: readonly CoreComponent[];
  /**
   * Mod levels it buys, in order, each up to the track's cap; one a hull has no part for is passed
   * over. The list runs through the whole hull, so a bot with salvage and actions left always has
   * something to spend them on (the user's playtest, Dec 12, 2026: it was leaving with salvage
   * unspent once a short list was done).
   */
  mods: readonly { part: string; track: TrackId }[];
  /** Add-ons it buys, in order. No trailers: a trailer slows the hull and wants modules bought for it. */
  addons: readonly AddonId[];
  /** Steps it trades actions in for (one at a time) when salvage alone falls short, keeping one to spend. */
  tradeFor: readonly DepotStepKind[];
}

/**
 * The route: each node it can reach next is scored, highest taken (ties: the map's own order).
 * "Hurt" is how far the hull's condition (the worse of its drive and its armor) is under `wornAt`.
 */
export interface MapPolicy {
  /** A battle's score before its reward and costs: what the bot expects to earn fighting it. */
  fight: number;
  /** Condition (0 to 1) under which the hull is hurt. */
  wornAt: number;
  /** A depot's score per share of hurt. */
  depotWhenHurt: number;
  /** Salvage at which a depot is worth a stop to spend it, and the score that adds. */
  flushAt: number;
  depotToSpend: number;
  /** Share of a depot's score a node gets for a depot one step past it. */
  depotAhead: number;
  /** An event node's score (no fight). */
  event: number;
  /** Score per salvage of a battle's reward on extraction (as the map shows it). */
  reward: number;
  /** Salvage assumed for a reward the map hides. */
  unknownReward: number;
  /** Score of a supply cache (+1 depot action). */
  cache: number;
  /** Cost of a battle by its strength, and of one the map hides the strength of. */
  strength: Record<'normal' | 'strong' | 'objective', number>;
  unknownStrength: number;
  /** Cost per threat an event has added to a battle (shown with its strength). */
  shift: number;
  /** Score of a battle with an objective of its own (any mode but an assault: its targets pay a bonus). */
  objective: number;
  /** Cost of a battle in a condition (night, a storm). */
  weather: number;
}

/**
 * The event rule: each option offered is valued in salvage by what its outcomes do, weighed by the
 * style; an option is judged by its worst outcome (`worst`), the average of its outcomes counted
 * alike (`mean`: the odds aren't shown), or its best (`best`). It takes the option worth the most
 * if that is worth more than driving on, else drives on; ties go to the earlier option.
 */
export interface EventPolicy {
  judge: 'worst' | 'mean' | 'best';
  /** Times what the depot would charge for the repair (its fee included). */
  repair: number;
  /** Times what the depot would charge to repair the damage. */
  damage: number;
  /** Times what the depot charges for the next level of the track. */
  upgrade: number;
  /** Times what the depot charges to rearm it. */
  rearm: number;
  /** Salvage an extra depot action is worth. */
  action: number;
  /** Salvage the sector's intel is worth. */
  reveal: number;
  /** Salvage a point of threat off the next battles is worth (twice that for the whole sector). */
  threat: number;
}

export interface BotPolicy {
  depot: DepotPolicy;
  map: MapPolicy;
  event: EventPolicy;
}

/** The order a repair step goes through the hull: the drive (and outboard treads) first, then what kills it. */
export type RepairPart = 'drive' | 'reactor' | 'armor' | 'fireControl' | 'guns' | 'sensors' | 'magazine' | 'addons' | 'bays';
export const REPAIR_ORDER: readonly RepairPart[] = ['drive', 'reactor', 'armor', 'fireControl', 'guns', 'sensors', 'magazine', 'addons', 'bays'];

/** A partial repair (short of salvage) is taken only if it puts back at least this share of the part. */
export const MIN_PATCH = 0.1;

export const BOT_POLICY: Record<BotStyleId, BotPolicy> = {
  cautious: {
    depot: {
      steps: [{ kind: 'repair', below: 0.9 }, { kind: 'rearm' }, { kind: 'bind' }, { kind: 'addons' }, { kind: 'upgrades' }, { kind: 'guns' }],
      reserve: 120,
      betterBy: 1.3,
      maxLoad: 1,
      grades: ['treads', 'reactor', 'magazine', 'sensors', 'fireControl'],
      // Sturdiness all round, the drive and the front first, then what kills it, then the rest.
      mods: [
        { part: 'treads', track: 'harden' },
        { part: 'armor.front', track: 'plate' },
        { part: 'reactor', track: 'harden' },
        { part: 'armor.left', track: 'plate' },
        { part: 'armor.right', track: 'plate' },
        { part: 'magazine', track: 'harden' },
        { part: 'armor.rear', track: 'plate' },
        { part: 'fireControl', track: 'harden' },
        { part: 'sensors', track: 'harden' },
        { part: 'reactor', track: 'capacitor' },
      ],
      addons: ['blowoutPanels', 'outerTreads'],
      tradeFor: ['repair', 'rearm'],
    },
    map: {
      fight: 60,
      wornAt: 0.85,
      depotWhenHurt: 1000,
      flushAt: 450,
      depotToSpend: 100,
      depotAhead: 0.5,
      event: 80,
      reward: 0.5,
      unknownReward: 0,
      cache: 15,
      strength: { normal: 0, strong: 60, objective: 0 },
      unknownStrength: 60,
      shift: 20,
      objective: -15,
      weather: 15,
    },
    event: { judge: 'worst', repair: 2, damage: 1.5, upgrade: 0.8, rearm: 1, action: 50, reveal: 40, threat: 40 },
  },
  standard: {
    depot: {
      steps: [{ kind: 'repair', below: 0.6 }, { kind: 'rearm' }, { kind: 'bind' }, { kind: 'guns' }, { kind: 'upgrades' }, { kind: 'addons' }, { kind: 'repair', below: 0.85 }],
      reserve: 40,
      betterBy: 1.15,
      maxLoad: 1,
      grades: ['treads', 'reactor', 'fireControl', 'magazine', 'sensors'],
      // The drive and the front, the reactor, the flanks, then power and the rest.
      mods: [
        { part: 'treads', track: 'harden' },
        { part: 'armor.front', track: 'plate' },
        { part: 'reactor', track: 'harden' },
        { part: 'armor.left', track: 'plate' },
        { part: 'armor.right', track: 'plate' },
        { part: 'reactor', track: 'capacitor' },
        { part: 'fireControl', track: 'harden' },
        { part: 'armor.rear', track: 'plate' },
        { part: 'magazine', track: 'harden' },
        { part: 'sensors', track: 'harden' },
      ],
      addons: ['ramPlow', 'sponsonL', 'sponsonR', 'tailSponson', 'coax'],
      tradeFor: ['repair', 'rearm'],
    },
    map: {
      fight: 100,
      wornAt: 0.7,
      depotWhenHurt: 1000,
      flushAt: 350,
      depotToSpend: 150,
      depotAhead: 0.4,
      event: 90,
      reward: 1,
      unknownReward: 25,
      cache: 25,
      strength: { normal: 0, strong: 35, objective: 0 },
      unknownStrength: 15,
      shift: 12,
      objective: 10,
      weather: 5,
    },
    event: { judge: 'mean', repair: 1.5, damage: 1, upgrade: 1, rearm: 1, action: 50, reveal: 20, threat: 25 },
  },
  aggressive: {
    depot: {
      steps: [{ kind: 'repair', below: 0.5 }, { kind: 'rearm' }, { kind: 'guns' }, { kind: 'upgrades' }, { kind: 'addons' }, { kind: 'repair', below: 0.8 }],
      reserve: 0,
      betterBy: 1,
      maxLoad: 1.1,
      grades: ['fireControl', 'reactor', 'treads', 'sensors', 'magazine'],
      // Power for the guns and the front it leads with, then the drive, then the rest.
      mods: [
        { part: 'reactor', track: 'capacitor' },
        { part: 'armor.front', track: 'plate' },
        { part: 'treads', track: 'harden' },
        { part: 'reactor', track: 'harden' },
        { part: 'fireControl', track: 'harden' },
        { part: 'armor.left', track: 'plate' },
        { part: 'armor.right', track: 'plate' },
        { part: 'magazine', track: 'harden' },
        { part: 'armor.rear', track: 'plate' },
        { part: 'sensors', track: 'harden' },
      ],
      addons: ['ramPlow', 'sponsonL', 'sponsonR', 'tailSponson', 'coax', 'dorsalRing', 'twinTurret'],
      tradeFor: ['repair', 'guns'],
    },
    map: {
      fight: 150,
      wornAt: 0.5,
      depotWhenHurt: 1000,
      flushAt: 250,
      depotToSpend: 200,
      depotAhead: 0.3,
      event: 40,
      reward: 1.5,
      unknownReward: 40,
      cache: 30,
      strength: { normal: 0, strong: 10, objective: 0 },
      unknownStrength: 0,
      shift: 4,
      objective: 45,
      weather: 0,
    },
    event: { judge: 'best', repair: 1, damage: 0.6, upgrade: 1.5, rearm: 1, action: 50, reveal: 10, threat: 10 },
  },
};
