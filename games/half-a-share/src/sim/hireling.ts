// The hireling (SPEC 6.1, 6.5): who they are, made from the seed (M0: no town yet, so no choosing at the table),
// their trade skills, and the kit they go down with. Body 0 is always the hireling.

import { nextInt, type RngState } from '@html-games/core';
import { ATTRIBUTES, type Attribute, type Skill, SKILLS, TRAINING } from '../content/body.ts';
import { BACKGROUNDS, TOWNSFOLK } from '../content/hireling.ts';
import { KIT } from '../content/items.ts';
import { addItem, makeBody } from './body.ts';
import type { Level } from './deep/level.ts';
import type { GameState } from './state.ts';

export interface Hireling {
  /** Their body's id (0). */
  body: number;
  /** An index into BACKGROUNDS. */
  background: number;
  /** Training in each trade skill, 0–3. */
  skills: Record<Skill, number>;
}

/** The hireling's attributes and background, rolled on the `hireling` stream. */
export function rollHireling(r: RngState): { attrs: Record<Attribute, number>; background: number; skills: Record<Skill, number> } {
  const attrs = {} as Record<Attribute, number>;
  for (const a of ATTRIBUTES) attrs[a] = TOWNSFOLK.base + nextInt(r, TOWNSFOLK.spread);
  const background = nextInt(r, BACKGROUNDS.length);
  const bg = BACKGROUNDS[background]!;
  attrs[bg.tilts] = Math.min(10, attrs[bg.tilts] + bg.by);
  const skills = {} as Record<Skill, number>;
  for (const k of SKILLS) skills[k] = TRAINING.untrained;
  skills[bg.skill] = TRAINING.practised;
  return { attrs, background, skills };
}

/** Put the hireling in the state: a step in from the mouth, the torch lit in the left hand, the belt and pack full. */
export function placeHireling(s: GameState, l: Level): void {
  const h = rollHireling(s.rng.hireling);
  const body = makeBody(s.bodies.length, l.mouth.x + 1, l.mouth.y, h.attrs);
  s.bodies.push(body);
  s.hireling = { body: body.id, background: h.background, skills: h.skills };
  addItem(s, KIT.hand, { on: 'hand', body: body.id, hand: 0 }, false, true);
  for (const k of KIT.belt) addItem(s, k, { on: 'belt', body: body.id });
  for (const k of KIT.pack) addItem(s, k, { on: 'pack', body: body.id }, k === 'sack');
}

/** A body's training in a trade skill: the hireling's own; anyone else untrained, until the party has theirs. */
export function skillOf(s: GameState, body: number, skill: Skill): number {
  return body === s.hireling.body ? s.hireling.skills[skill] : 0;
}

/** The hireling's body. */
export function hirelingBody(s: GameState) {
  return s.bodies[s.hireling.body]!;
}
