// Bodies (SPEC 6.2–6.5, 10.2): the attributes every body has, the trade skills and training, the places a wound can
// be, and the numbers of breath, fear, blood, load, and what each action costs in turns. All numbers are tuning.

export const ATTRIBUTES = ['strength', 'endurance', 'agility', 'wits', 'nerve'] as const;
export type Attribute = (typeof ATTRIBUTES)[number];

/** The hireling's own training (SPEC 6.5). */
export const SKILLS = ['flame', 'rope', 'packing', 'stealth', 'binding', 'mapping'] as const;
export type Skill = (typeof SKILLS)[number];

/** Training's four steps, as numbers 0–3. */
export const TRAINING = { untrained: 0, practised: 1, trained: 2, expert: 3 } as const;

/** Where a wound can be (SPEC 10.2). Arms and legs are each side's; hand 0 is the left, hand 1 the right. */
export const PLACES = ['head', 'leftArm', 'rightArm', 'body', 'leftLeg', 'rightLeg'] as const;
/** The places of the creatures' own bodies (SPEC 8.5, 10.5), beside the `body` every body has: which a kind has is content/creatures.ts. */
export const CREATURE_PLACES = ['feelers', 'legs', 'wings'] as const;
export type Place = (typeof PLACES)[number] | (typeof CREATURE_PLACES)[number];

/** A graze bleeds a little; a wound slows and bleeds; a grave wound downs (SPEC 10.2). */
export const GRADE = { graze: 1, wound: 2, grave: 3 } as const;
export type Grade = (typeof GRADE)[keyof typeof GRADE];

export const BODY = {
  /** Blood at full; none is death. */
  blood: 100,
  /** Blood lost a turn while not bound: a graze for its first turns only, a wound, a grave wound. */
  bleed: { graze: 1, wound: 1, grave: 3 },
  grazeBleeds: 4,
  /** A wound to the body bleeds this many times as fast. */
  bodyBleeds: 2,
  /** Wounds (a wound or worse) before down; one more for a hardy body (endurance at or over `hardy`). */
  downAt: 2,
  hardy: 7,
  /** Breath: `breathBase + endurance × breathPer`. Winded at none, until back to half. */
  breathBase: 6,
  breathPer: 2,
  /** Breath back a turn that cost none. */
  breathBack: 1,
  /** Load in grams: `loadBase + strength × loadPer`; heavy at this percent of it, and none can walk over all of it. */
  loadBase: 3000,
  loadPer: 3000,
  heavyAt: 75,
  /** The pack's weight counts this percent less a step of packing training. */
  packingSaves: 10,
  /** A body down with every wound bound comes round this many turns after the last was (SPEC 10.5). */
  comesRound: 20,
  /** Steps within which a fall is seen (and frightens), and within which a body counts as near a death. */
  near: 4,
} as const;

export const FEAR = {
  /** Fear passes this much a turn with no new cause. */
  passes: 4,
  /** Shaking hands from here; terrified (every action a turn longer) from here. Out of 100. */
  shaking: 30,
  terrified: 70,
  /** Fear a wound gives, by grade, for a body of nerve 5; less with more nerve. */
  wound: { 1: 15, 2: 30, 3: 50 },
  /** Fear when someone falls within `BODY.near` (SPEC 6.5, 10.5): people at a person's fall, by their nerve. */
  fall: 25,
} as const;

/** Turns each action takes (SPEC 5.1). */
export const COST = {
  step: 1,
  /** A step heavily loaded. */
  stepHeavy: 2,
  /** A step on a leg that can't walk: a crawl. */
  crawl: 4,
  /** Added to every action: a leg wound to a step, a head wound (dazed), winded, terrified, come round from being down. */
  slow: 1,
  wait: 1,
  swap: 1,
  drop: 1,
  take: 1,
  stowBelt: 1,
  stowPack: 2,
  drawBelt: 1,
  /** Drawing from the pack: less a turn a step of packing training, never under one. */
  drawPack: 3,
} as const;

/**
 * After two bodies change places, one squeezing past the other (sim/walk.ts `step`): the turns a body moving by
 * itself (the party) won't step back into that trade, whichever did the passing, so whoever walks past gets past and
 * stays past and no two trade the same places back and forth; and the extra cost any way (the hireling's click-walks
 * and follows too) pays to go through the other's tile meanwhile, so it goes round if it can, and through if not.
 * The hireling's own steps are never refused for it (SPEC 7.9: nobody blocks a gallery). Tuning.
 */
export const SQUEEZED = { turns: 10, around: 40 } as const;

/** A body's hands: what each can hold heavy. A weak arm holds nothing over this. */
export const WEAK_HOLDS = 1000;
