// What the scientist holds (SPEC 7.4): one device or one small body, in `ScientistState.hand`. A body in hand is
// `place: 'carried'` and is kept at the height of the hand of the body the player drives, facing as it faces; a
// device in hand is `where: 'hand'`. Letting go puts it down at the feet: a device on the floor, a body loose.
// Nothing here reads the laws (sim/hook/effect.ts, which the screens may import, uses it).

import { SPECIES } from '../../content/species.ts';
import { feetCell, type Body } from '../body.ts';
import { harmState } from '../harm.ts';
import type { GameState } from '../state.ts';

/** The body the player drives: the one holding the scientist's mind. */
export function driven(s: GameState): Body {
  return s.bodies[s.scientist.body]!;
}

/**
 * May the scientist's hands do anything: awake, the driven body neither down nor dead, and of a species with hands
 * (the upright plan)?
 */
export function canAct(s: GameState): boolean {
  const me = driven(s);
  const st = harmState(me);
  return !s.clock.asleep && st !== 'down' && st !== 'dead' && SPECIES[me.species].plan === 'upright';
}

/** The body in hand, or null. */
export function bodyInHand(s: GameState): Body | null {
  const h = s.scientist.hand;
  return h?.kind === 'body' ? (s.bodies.find((b) => b.id === h.id) ?? null) : null;
}

/** Keep the body in hand at the hand: over the feet of the driven body, a cell up, facing as it faces. */
export function carry(s: GameState): void {
  const b = bodyInHand(s);
  if (!b) return;
  const me = driven(s);
  b.x = me.x;
  b.y = me.y - 1000;
  b.facing = me.facing;
}

/** Set a body down on the floor at the driven body's feet, loose (or in another place given), still or lying. */
export function setDown(b: Body, place: Body['place'], x: number, y: number): void {
  b.place = place;
  b.x = x;
  b.y = y;
  const st = harmState(b);
  b.motion = st === 'down' || st === 'dead' ? 'down' : 'still';
}

/** Whatever is in hand drops at the feet (spark: "drops what it holds"), and what the hands were doing stops. */
export function letGo(s: GameState): void {
  const h = s.scientist.hand;
  s.hook.hand = null;
  if (!h) return;
  const me = driven(s);
  const feet = feetCell(me);
  s.scientist.hand = null;
  if (h.kind === 'device') {
    const d = s.hook.devices.find((x) => x.n === h.n);
    if (d) {
      d.where = 'floor';
      d.at = feet;
    }
    // Work at the bench lays its device on the bench first (sim/hook/bench.ts): one dropped from the hand has none under way.
    return;
  }
  const b = s.bodies.find((x) => x.id === h.id);
  if (b) setDown(b, 'loose', feet.x * 1000 + 500, me.y);
}
