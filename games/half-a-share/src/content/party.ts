// M0's party of three (SPEC 7.9, 10.5): who they are, how they walk by the light, the halts on their way, their orders,
// what they think of the hireling, how they fight, and how long they wait at the mouth. Names, callings, the route, the halts, and the four orders are the spec's; every
// number here is tuning. The words are in content/text/party.ts; `LINES` says which keys each spoken line may take.

import type { Attribute } from './body.ts';

export type Who = 'aldith' | 'bram' | 'ivaine';
export type Calling = 'blade' | 'shield' | 'wick';

/** The order of march, which is also their bodies' order: body 1 leads. */
export const FILE: readonly Who[] = ['aldith', 'bram', 'ivaine'];

/** Each of the three: their calling, their name's text key, and the attributes their rolls are made round. */
export const MEMBERS: Record<Who, { calling: Calling; name: string; attrs: Record<Attribute, number> }> = {
  // Strong, quick, brave.
  aldith: { calling: 'blade', name: 'party.name.aldith', attrs: { strength: 7, endurance: 6, agility: 7, wits: 5, nerve: 8 } },
  // Very strong, hardy, slow.
  bram: { calling: 'shield', name: 'party.name.bram', attrs: { strength: 9, endurance: 8, agility: 3, wits: 5, nerve: 6 } },
  // Sharp, slight, easily frightened.
  ivaine: { calling: 'wick', name: 'party.name.ivaine', attrs: { strength: 3, endurance: 4, agility: 5, wits: 8, nerve: 3 } },
};
/** Each attribute is rolled this much either side of its calling's (on the `party` stream), within 1 to 10. */
export const ROLL = 1;

/**
 * How well a body sees (sim/light.ts `seeing`): not at all when its own tile is under `SEE` (content/light.ts);
 * well when its own tile and the `ahead` tiles before it all have `well` or more; poorly otherwise. Set against the
 * flames' reach (content/light.ts `FLAMES`): a torch carried at the back of the file lights the whole file well, a
 * candle, a slit, or a torch held low doesn't (tests/party.test.ts).
 */
export const SEEING = { well: 500, ahead: 2 } as const;

/** Turns a step takes, times the body's own: seeing well, poorly, and feeling the way in the dark. */
export const PACE = { well: 1, poorly: 2, feel: 4 } as const;

/** Extra path cost of a tile another body stands on (they go round when they can), and of one off the wall when feeling the way. */
export const WAY = { body: 6, offWall: 4 } as const;

/**
 * The halts: at the breakthrough Aldith goes `ahead` steps on toward the crystal and looks for `turns`; at the crystal,
 * once the leader is within `near` of the tile before it, Ivaine studies it for `turns`. A halt counts down only on
 * turns its one (Aldith, Ivaine) can see where they stand.
 */
export const HALTS = { look: { turns: 12, ahead: 3 }, study: { turns: 20, near: 2 } } as const;

export type OrderKind = 'light' | 'closer' | 'follow' | 'wait';
export type Outcome = 'prompt' | 'slow' | 'letPass';
export type Tone = 'well' | 'plain' | 'sour';

export const ORDERS = {
  /**
   * Done within this many turns of being given is done promptly; later, slowly. A Wait: the light kept by then, turns
   * spent coming up with it not counted.
   */
  prompt: { light: 10, closer: 6, follow: 4, wait: 3 },
  /**
   * A Wait kept promptly may still have lost the light for this many of its turns after it was first kept (a moth at
   * the flame, a squeeze, a step to light it better): lapses that weren't the hireling letting it down.
   */
  lapses: 3,
  /** Not done after this many turns, it has been let pass. A Wait runs to the end of its halt. */
  lapse: { light: 30, closer: 20, follow: 15 },
  /** Turns a condition holds before its order is given. */
  notice: { light: 2, closer: 3, follow: 3 },
  /** After an order is settled, the same one isn't given again for this many turns unless things are worse. */
  quiet: 30,
  /** An open flame this near (tiles, either way) to one of them is light near the party. */
  near: 8,
  /** The hireling this far from the nearest of them has fallen far behind. */
  far: 7,
  /** A Follow done by hand: the hireling has moved and is this near the nearest of them. */
  file: 3,
  /** A Follow given again while quiet only if the hireling has fallen this much further behind. */
  worse: 4,
  /** The others hear an order and how it went within this many tiles of the speaker. */
  earshot: 12,
} as const;

/**
 * What they think of the hireling, 0 to 100: starting at `start` give or take `spread` (rolled), moved by how each
 * order went (the speaker by the whole step, the others who heard it by half), and by `dark` every `darkEvery` turns
 * a body is left in the dark. Heard as a tone: sour under `sour`, well from `well`.
 */
export const OPINION = {
  start: 50,
  spread: 3,
  most: 100,
  sour: 40,
  well: 60,
  step: { prompt: 6, slow: 1, letPass: -12 } as Record<Outcome, number>,
  dark: -1,
  darkEvery: 4,
} as const;

/** Turns in a row they will stand for want of light before giving up the goal, by the leader's tone. */
export const PATIENCE: Record<Tone, number> = { well: 55, plain: 40, sour: 28 };

/**
 * How the three fight (SPEC 10.5). A fight begins when one of them sees a creature that is a danger to them (awake, and
 * coming at them, or within `near` steps of one of them or the hireling), or one strikes them, and ends when none has
 * been seen, and none has struck, for `calm` turns; or, a creature keeping its distance, when no blow has passed for
 * `standoff` turns. A creature they have had a fight with is a danger again only `beside` one of them or the
 * hireling, or striking. Aldith keeps within `leash` steps of Ivaine; a blow takes
 * `blow` turns. Ivaine sets a pale when a creature is within `close` steps of her or someone within a step of her was
 * struck by one within `hurt` turns.
 */
export const FIGHTING = { calm: 6, standoff: 12, near: 2, beside: 1, leash: 3, blow: 1, close: 2, hurt: 1 } as const;

/**
 * With one of them come round from being down (who walks slowly), the leader steps on only while every one of them
 * standing is within this many steps: the file keeps together.
 */
export const TOGETHER = 2;

/**
 * Home (SPEC 10.5): at the mouth they wait for the hireling this many turns, by the tone of what they think of them
 * together (the mean of the living), counting only turns the hireling isn't there with them; then they go up.
 */
export const HOME: { wait: Record<Tone, number> } = { wait: { well: 40, plain: 20, sour: 6 } };

/**
 * The spoken lines: each group's keys in the text table (content/text/party.ts). When a group is said again the next
 * key is taken, round and round, so a line repeats only after its fellows.
 */
export const LINES: Record<string, readonly string[]> = {
  'light.well': ['party.light.well.1'],
  'light.plain': ['party.light.plain.1'],
  'light.sour': ['party.light.sour.1'],
  'closer.well': ['party.closer.well.1'],
  'closer.plain': ['party.closer.plain.1'],
  'closer.sour': ['party.closer.sour.1'],
  'follow.well': ['party.follow.well.1', 'party.follow.well.2'],
  'follow.plain': ['party.follow.plain.1', 'party.follow.plain.2'],
  'follow.sour': ['party.follow.sour.1', 'party.follow.sour.2'],
  'wait.well': ['party.wait.well.1'],
  'wait.plain': ['party.wait.plain.1'],
  'wait.sour': ['party.wait.sour.1'],
  // A Wait with the light still behind them: bring it and hold it (Ivaine at the crystal, Aldith at the breakthrough).
  'bring.ivaine.well': ['party.bring.ivaine.well.1', 'party.bring.ivaine.well.2'],
  'bring.ivaine.plain': ['party.bring.ivaine.plain.1', 'party.bring.ivaine.plain.2'],
  'bring.ivaine.sour': ['party.bring.ivaine.sour.1', 'party.bring.ivaine.sour.2'],
  'bring.aldith.well': ['party.bring.aldith.well.1', 'party.bring.aldith.well.2'],
  'bring.aldith.plain': ['party.bring.aldith.plain.1', 'party.bring.aldith.plain.2'],
  'bring.aldith.sour': ['party.bring.aldith.sour.1', 'party.bring.aldith.sour.2'],
  slow: ['party.reply.slow.1', 'party.reply.slow.2'],
  letPass: ['party.reply.letPass.1', 'party.reply.letPass.2'],
  crystal: ['party.say.crystal'],
  home: ['party.say.home'],
  giveUp: ['party.say.giveUp'],
  mouth: ['party.say.mouth'],
  // The fight: the leader calls what is seen (or what strikes in the dark), and calls it over, or stood off.
  'sight.tapper': ['party.sight.tapper.1', 'party.sight.tapper.2'],
  'sight.moth': ['party.sight.moth.1', 'party.sight.moth.2'],
  'sight.dark': ['party.sight.dark.1'],
  clear: ['party.say.clear.1', 'party.say.clear.2'],
  watch: ['party.say.watch.1', 'party.say.watch.2'],
  // Ivaine: her call for the flame (the Closer order in her words, by tone), the spells' words, nothing to draw, a spill
  // with no mark left, and only a spark from the flame beside her.
  'call.well': ['party.call.well.1'],
  'call.plain': ['party.call.plain.1'],
  'call.sour': ['party.call.sour.1'],
  spill: ['party.cast.spill.1', 'party.cast.spill.2'],
  pale: ['party.cast.pale.1', 'party.cast.pale.2'],
  nothing: ['party.say.nothing.1', 'party.say.nothing.2'],
  lost: ['party.say.lost'],
  spark: ['party.say.spark.1', 'party.say.spark.2'],
  // Binding one of theirs, and the hireling (only by one who thinks plainly or well of them).
  bind: ['party.bind.1', 'party.bind.2'],
  'bindYou.well': ['party.bindYou.well.1'],
  'bindYou.plain': ['party.bindYou.plain.1'],
  // A word for the dead, by who it was; turning for the mouth with two of three down; going up without the hireling.
  'dead.aldith': ['party.dead.aldith'],
  'dead.bram': ['party.dead.bram'],
  'dead.ivaine': ['party.dead.ivaine'],
  turnHome: ['party.say.turnHome'],
  'up.well': ['party.up.well.1'],
  'up.plain': ['party.up.plain.1'],
  'up.sour': ['party.up.sour.1'],
};
