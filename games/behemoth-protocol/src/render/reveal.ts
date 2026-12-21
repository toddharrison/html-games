import { LIGHT } from '../content/tuning';
import type { Enemy } from '../sim/entities';
import type { World } from '../sim/world';

/**
 * What the dark hid fades in (SPEC §11.5 "Night"; docs/features/07-conditions-and-cover.md "What
 * the dark hid fades in"): by night, how much of each unit is drawn, one number a unit that its
 * pictures, its marks, its flames and smoke, and its lights all read, so they come and go together.
 * From the step the sim shows a unit it rises toward 1, and from the step the sim hides it (or a
 * train's vehicle goes under the ground in a tunnel) it falls toward 0, by the frame's share of
 * `LIGHT.reveal.seconds`, never more. The picture's only: the sim is read, never written, and its
 * sight, targets, and timing are its own.
 *
 * Kept by the unit (a weak map, so a battle's units take theirs with them when they go), stepped
 * once a frame by the battle scene before anything is drawn (not while it is paused), at every
 * quality. By day, and for a unit never stepped (one just made, the tests that set `hidden` by
 * hand), it is what the sim says: 0 while it hides the unit, else 1, as everything drew it before.
 * A unit is first counted as it is: one in plain sight when the battle starts, or made in plain
 * sight later (out of a carrier, a train, the dev console), is drawn at once. No Phaser here, and no
 * randomness.
 */
const shares = new WeakMap<Enemy, number>();

/** Whether the dark hides units in this battle: a night battle (a clear one under `?sun=night` hides nothing by the dark). */
export function byNight(w: World): boolean {
  return w.condition?.id === 'night';
}

/** `dt` seconds on (0 while the battle is paused): each unit's share a frame's step toward what the sim shows. */
export function stepReveal(w: World, dt: number): void {
  const night = byNight(w);
  const step = dt / LIGHT.reveal.seconds;
  for (const e of w.enemies) {
    if (!night) {
      shares.delete(e);
      continue;
    }
    const goal = e.hidden || e.ai.under ? 0 : 1;
    const was = shares.get(e) ?? goal;
    shares.set(e, goal > was ? Math.min(goal, was + step) : Math.max(goal, was - step));
  }
}

/**
 * Whether something a unit gives off at a steady beat (a train engine's stack smoke) is given off
 * this beat, by night: that share of the beats, evenly, with no dice. `carry` keeps each unit's
 * part of a beat (by `key`) from one to the next; at a share of 1 every beat gives, at 0 none.
 */
export function onBeat(carry: Map<number, number>, key: number, share: number): boolean {
  const c = (carry.get(key) ?? 0) + share;
  carry.set(key, c >= 1 ? c - 1 : c);
  return c >= 1;
}

/** How much of unit `e` is drawn, 0 to 1: by night its share, else 0 while the sim hides it and 1 while it shows it (by day a vehicle in a tunnel is put out of sight by its views, as before). */
export function revealed(e: Enemy): number {
  return shares.get(e) ?? (e.hidden ? 0 : 1);
}
