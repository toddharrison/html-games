import { stormy } from '../content/conditions';
import { LIGHT } from '../content/tuning';
import { beyondSight } from '../sim/conditions';
import type { Enemy } from '../sim/entities';
import type { LightningMark } from '../sim/lightning';
import type { World } from '../sim/world';

/**
 * What the dark hid fades in, and what a squall hid (SPEC §11.5 "Night"; docs/features/07-conditions-and-cover.md
 * "What the dark hid fades in"): how much of each unit is drawn, one number a unit that its
 * pictures, its marks, its flames and smoke, and its lights all read, so they come and go together.
 * From the step the sim shows a unit it rises toward 1, and from the step the sim hides it (or, by
 * night, a train's vehicle goes under the ground in a tunnel) it falls toward 0, by the frame's share
 * of `LIGHT.reveal.seconds`, never more. By night that is every unit. In a storm it is a unit whose
 * hiding or showing is the storm's: one past the squall's sight (whatever else hides it), given away
 * past it by firing or lining up a shot, or glimpsed in a lightning flash (whatever hid it). A unit
 * only cover hides inside the storm's sight (a wood, smoke, its own concealment) comes and goes as
 * by day. The picture's only: the sim is read, never written, and its sight, targets, and timing are
 * its own.
 *
 * Kept by the unit (a weak map, so a battle's units take theirs with them when they go), stepped
 * once a frame by the battle scene before anything is drawn (not while it is paused), at every
 * quality. In a clear battle, for a unit on cover's rule, and for a unit never stepped (one just
 * made, the tests that set `hidden` by hand), it is what the sim says: 0 while it hides the unit,
 * else 1, as everything drew it before. A unit is first counted as it is: one in plain sight when
 * the battle starts, or made in plain sight later (out of a carrier, a train, the dev console), is
 * drawn at once. No Phaser here, and no randomness.
 */
interface Reveal {
  share: number;
  /** Whether its share is the fade (by night, or the storm's hiding), not cover's by day. */
  fade: boolean;
  /** In a storm: it was last shown by a lightning flash, so it goes out on the fade whatever hides it then. */
  glimpse: boolean;
  /** Whether the sim hid it at the last step. */
  hidden: boolean;
  /**
   * How much of its own picture is drawn (`coveredShare`): its share, but while it is under an
   * overpass's deck it goes on as it went in (the deck's picture covers it, so the sim's hiding it
   * there is not faded), and `bodyHidden` is the hiding it went in with.
   */
  body: number;
  bodyHidden: boolean;
}
const kept = new WeakMap<Enemy, Reveal>();
/** Each storm battle's lightning marks waiting to land at the last step: one gone since has landed, and its flash shown what was in the frame. */
const marksSeen = new WeakMap<World, readonly LightningMark[]>();

/**
 * How a unit cover hid comes and goes (render/views/unitViews.ts, by day as ever): up over `in` seconds when it
 * is spotted, down over `out` when it is hidden again. In a storm such a unit's share keeps the same
 * time, so one passing from cover's rule to the storm's goes on from where its picture is.
 */
export const COVER_FADE = { in: 0.12, out: 0.5 };

/** Whether the dark hides units in this battle: a night battle (a clear one under `?sun=night` hides nothing by the dark). */
export function byNight(w: World): boolean {
  return w.condition?.id === 'night';
}

/** `dt` seconds on (0 while the battle is paused): each unit's share a frame's step toward what the sim shows. */
export function stepReveal(w: World, dt: number): void {
  const id = w.condition?.id;
  const night = id === 'night';
  const storm = !!id && stormy(id);
  const marks = w.condition?.lightning?.marks ?? [];
  const struck = storm && (marksSeen.get(w) ?? []).some((m) => !marks.includes(m));
  if (storm) marksSeen.set(w, [...marks]);
  for (const e of w.enemies) {
    if (!night && !storm) {
      kept.delete(e);
      continue;
    }
    // In a storm a train's vehicle under the ground is put out of sight by its views at once, as by day.
    const hidden = e.hidden || (night && !!e.ai.under);
    let r = kept.get(e);
    if (!r) kept.set(e, (r = { share: hidden ? 0 : 1, fade: false, glimpse: false, hidden, body: hidden ? 0 : 1, bodyHidden: hidden }));
    if (night) r.fade = true;
    else if (hidden && !r.hidden) r.fade = beyondSight(w, e) || r.glimpse;
    else if (hidden && r.share === 0) {
      // Out of sight and out of the picture: what hides it now decides how it comes back.
      r.fade = beyondSight(w, e);
      r.glimpse = false;
    } else if (!hidden && r.hidden) {
      r.glimpse = struck && e.exposed > 0;
      r.fade ||= r.glimpse;
    }
    r.hidden = hidden;
    const goal = hidden ? 0 : 1;
    const step = dt / (r.fade ? LIGHT.reveal.seconds : hidden ? COVER_FADE.out : COVER_FADE.in);
    r.share = goal > r.share ? Math.min(goal, r.share + step) : Math.max(goal, r.share - step);
    if (!e.ai.deck) r.bodyHidden = hidden;
    const body = r.bodyHidden ? 0 : 1;
    r.body = body > r.body ? Math.min(body, r.body + step) : Math.max(body, r.body - step);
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

/** How much of unit `e` is drawn, 0 to 1: on the fade (by night, what a squall hid) its share, else 0 while the sim hides it and 1 while it shows it (by day a vehicle in a tunnel is put out of sight by its views, as before). */
export function revealed(e: Enemy): number {
  const r = kept.get(e);
  return r?.fade ? r.share : e.hidden ? 0 : 1;
}

/**
 * How much of unit `e`'s own picture is drawn on the fade (by night, what a squall hid) while an
 * overpass's deck may cover it: its share, but under a standing deck (`e.ai.deck`) it goes on as it
 * went in, since the deck's picture covers it there (render/views/unitViews.ts), so it never fades out
 * at the deck's edge. Everything else of it (its marks, flames, smoke, and lights) is `revealed`'s.
 * Off the fade, as `revealed`.
 */
export function coveredShare(e: Enemy): number {
  const r = kept.get(e);
  return r?.fade ? r.body : revealed(e);
}

/** Whether unit `e` comes and goes on the fade (by night, or what a squall hid): its pictures are its share, and it gives no white flash when it is spotted. */
export function onFade(e: Enemy): boolean {
  return kept.get(e)?.fade ?? false;
}
