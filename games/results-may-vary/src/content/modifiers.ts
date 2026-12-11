// The deck of modifiers (SPEC 10.5): what a modifier component may carry. Each changes how its core acts, the same
// way whatever the core. A seed deals 6 of the 10: amplify and invert always, and 4 of the others that are built.
// Method lists all 10 (SPEC 11.4); `built` marks the ones this build enacts.

export const MODIFIER_IDS = ['amplify', 'damp', 'invert', 'delay', 'widen', 'kin', 'livingOnly', 'matterOnly', 'fix', 'fade'] as const;
export type ModifierId = (typeof MODIFIER_IDS)[number];

export interface Modifier {
  id: ModifierId;
  /** Dealt on every seed. */
  always: boolean;
  /** Enacted in this build. Not yet: widen, living only, and matter only need the test wall and tank (SPEC 11.2). */
  built: boolean;
}

const M = (id: ModifierId, always: boolean, built: boolean): Modifier => ({ id, always, built });

export const MODIFIERS: Readonly<Record<ModifierId, Modifier>> = {
  amplify: M('amplify', true, true),
  damp: M('damp', false, true),
  invert: M('invert', true, true),
  delay: M('delay', false, true),
  widen: M('widen', false, false),
  kin: M('kin', false, true),
  livingOnly: M('livingOnly', false, false),
  matterOnly: M('matterOnly', false, false),
  fix: M('fix', false, true),
  fade: M('fade', false, true),
};

/** How many modifiers a seed deals in all, the two always dealt among them (SPEC 10.3). */
export const MODIFIERS_DEALT = 6;
