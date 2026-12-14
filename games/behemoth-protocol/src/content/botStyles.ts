/**
 * The playtest bots' play styles (SPEC §12 "Playtest bots"; §15 "Playtest bots (Dec 9)"). A bot is
 * a hull, a loadout, and one of these. A style is data, not code: the weights and thresholds the
 * battle autopilot (`input/demoBot.ts`) and the run bot (`input/botRun.ts`) read, beside its name
 * and a line saying what it leans on (shown in the dev console's Bot control and the on-screen tag).
 * The styles and their leanings are the director's, provisional for the user.
 */

export type BotStyleId = 'cautious' | 'standard' | 'aggressive';
/** Most careful first, as the dev console lists them. */
export const BOT_STYLE_IDS: readonly BotStyleId[] = ['cautious', 'standard', 'aggressive'];

export interface BotStyleDef {
  id: BotStyleId;
  name: string;
  /** What the style leans on, in one short line (a dev-console select, a small tag). */
  line: string;
  /** How it drives (the battle autopilot's planner, `input/bot/drive.ts`). */
  drive: BotDriving;
  /** How it fights (the battle autopilot, `input/demoBot.ts`). */
  fight: BotFighting;
}

/**
 * A style's driving. Costs are in the planner's units: about a Class II's tread damage from meeting
 * an obstacle at cruise, scaled to what the hull driven has (`input/bot/drive.ts` `driveFacts`).
 */
export interface BotDriving {
  /** Weight on what the ground ahead costs the hull, against the pull of the lane and the cost of moving over. */
  ground: number;
  /** Share of the cost it counts for an obstacle its hull flattens cheaply (`DRIVE.cheap` a tile or less): under 1, it rams them. */
  crush: number;
  /** Brakes for an obstacle on its line in the near stretch that costs it this much or more (one tile, as the hull pays). */
  brakeAt: number;
  /** Surges while its line ahead costs under this, and only with nothing in sight unless `surgeInSight`. */
  surgeBelow: number;
  surgeInSight: boolean;
  /** Multiplier on how much better a new line must be before it leaves the one it holds. */
  hold: number;
  /**
   * A Pursuit's lead (SPEC §4.4: the Monolith behind, the lead on the HUD), in seconds of the hull's
   * rated cruise, so every hull keeps the same margin by its own clock (the Monolith comes on at 1.3×
   * that cruise; the lead's ceiling is 8.5 s of it). Under `surge` it surges for the lead over
   * whatever it would only pay for, holds cruise into it, and brakes only for what it can't crush;
   * under `press` (the prow close, or on it) it surges whatever is ahead. Above `surge` it drives as
   * in any other battle.
   */
  lead: { surge: number; press: number };
}

/**
 * A style's fighting, in the planner's units (as `BotDriving`'s): what the guns it would drive past
 * cost a line, what running a unit down is worth, and what a hull that aims by steering turns for.
 */
export interface BotFighting {
  /**
   * The incoming fire a line takes it into (`input/demoBot.ts` `exposure`): for each armed unit, its
   * threat by the share of the next stretch it would spend inside that unit's reach on each side.
   * `fire` weighs a side by how much thinner than its front it is (keeping its weak side away);
   * `reach` weighs any side (keeping out of reach).
   */
  fire: number;
  reach: number;
  /**
   * Taken off the cost of a line for each threat point of a unit on it the hull can crush (no wall to
   * it, not too big to crush, no bomb), against what running it down costs the hull: above 0, it goes
   * out of its way for the ones worth it.
   */
  ram: number;
  /** Holds back (brakes) while an armed unit ahead is no more than this outside its own reach and a gun on the cursor reaches it: fighting from reach. 0: never. */
  standOff: number;
  /** A hull that aims by steering turns onto a unit this threatening or more (or a battle mode's target); the rest its guns take as they bear. */
  turnFor: number;
}

export const BOT_STYLES: Record<BotStyleId, BotStyleDef> = {
  cautious: {
    id: 'cautious',
    name: 'Cautious',
    line: 'Picks safe ground, fights from reach, repairs first',
    // Ground costs half again, everything it meets at full price, brakes for a light obstacle (a car to a
    // Class II), surges only over clear ground with nothing in sight. In a Pursuit it keeps the widest
    // margin: it surges for the lead under 6 s of cruise and whatever is ahead under 2 s.
    drive: { ground: 1.5, crush: 1, brakeAt: 0.8, surgeBelow: 0.3, surgeInSight: false, hold: 1, lead: { surge: 6, press: 2 } },
    // Keeps its weak side away twice as hard as the standard, and keeps out of reach; holds back from a
    // gun it outreaches just outside that gun's reach; runs nothing down on purpose; turns only for the heaviest guns.
    fight: { fire: 2, reach: 0.5, ram: 0, standOff: 40, turnFor: 3 },
  },
  standard: {
    id: 'standard',
    name: 'Standard',
    line: 'The middle way: the preview and the default',
    // Cheap obstacles at half price (it holds its line through scattered cars), brakes for a medium one
    // (a house to a Class II), surges while its line ahead costs under a car or two, enemies in sight or not.
    // In a Pursuit it surges for the lead under 4 s of cruise (13 s from caught at cruise), whatever is ahead under 1 s.
    drive: { ground: 1, crush: 0.5, brakeAt: 2.5, surgeBelow: 1, surgeInSight: true, hold: 1, lead: { surge: 4, press: 1 } },
    // Holds its line whatever the fire (moving off a line to keep a thin side away measured worse on the
    // bench: the units it passed wider hit the flanks and rear longer); runs nothing down on purpose;
    // turns for a heavy tank and up.
    fight: { fire: 0, reach: 0, ram: 0, standOff: 0, turnFor: 2 },
  },
  aggressive: {
    id: 'aggressive',
    name: 'Aggressive',
    line: 'Straight lines, rams, buys guns before repairs',
    // Ground at three quarters, cheap obstacles at a fifth (it rams a row of cars), brakes only for a heavy
    // obstacle (a wall or a bunker to a Class II), surges over a line strewn with cars, and holds its line
    // half again as hard. In a Pursuit it runs the thinnest margin, trusting its armor: it surges for the
    // lead under 2.5 s of cruise, whatever is ahead under half a second.
    drive: { ground: 0.75, crush: 0.2, brakeAt: 6, surgeBelow: 3, surgeInSight: true, hold: 1.5, lead: { surge: 2.5, press: 0.5 } },
    // Pays no heed to the fire, goes out of its way to run down what it can crush, turns for anything but the lightest.
    fight: { fire: 0, reach: 0, ram: 3, standOff: 0, turnFor: 1.5 },
  },
};

/** The title's preview and every bot not told otherwise. */
export const DEFAULT_BOT_STYLE: BotStyleId = 'standard';
