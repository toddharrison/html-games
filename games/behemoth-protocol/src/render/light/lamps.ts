import type { LampKind, LampLever, TimeOfDay } from '../../config';
import type { MonolithState } from '../../sim/monolith';
import { viewY } from '../../viewTransform';
import { MONO, MONO_BAY } from '../oldPictures/monolithArt';

/**
 * The lamps (SPEC §11.5 "The lights", "Stage 3's calls"; docs/features/12-lamps.md "The lamps
 * by kind"): one answer to "are this kind's lamps on?", asked by every kind of lamp by its name
 * (`LAMP_KINDS`, params.ts: the hull's spotlights, the enemy's headlights, the traffic's), and the
 * battle's lever for each. Nothing that makes or hands a lamp asks the time, the weather, or a
 * lever itself: it asks `on`. The light on a unit given away by firing, the muzzle flashes, the
 * fires, and the beams are not lamps and never ask. No Phaser here but the Monolith's measures.
 */

/** What the battle's light knows of the sky when a lamp asks: its time of day, how far it is lit as a storm (0 to 1, eased), and the squall (0 to 1). */
export interface LampSky {
  time: TimeOfDay;
  storm: number;
  squall: number;
}

/** The battle's lamps: a lever for each kind (left out: as the battle has it), set from `?lamps=` and by the dev console, live. */
export class Lamps {
  constructor(readonly levers: Partial<Record<LampKind, LampLever>> = {}) {}

  /** The one question: are `kind`'s lamps on under `sky`? On or off as its lever says; as the battle has it, the battle's own answer. */
  on(kind: LampKind, sky: LampSky): boolean {
    const lever = this.levers[kind] ?? 'battle';
    return lever === 'battle' ? this.byBattle(sky) : lever === 'on';
  }

  /**
   * The battle's own answer, for every kind alike: by night only (a night battle, `?sun=night`, or
   * the console's time of day set to night), so a storm by day has none and a storm under the moon
   * has them. A storm is given lamps by changing this and nothing else.
   */
  byBattle(sky: LampSky): boolean {
    return sky.time === 'night';
  }
}

/**
 * Whether the Monolith's body, as drawn from above (its measurements in render/oldPictures/monolithArt.ts, drawn by render/views/monolithView.ts), covers
 * a lamp at the view's (x, y), for a field `fieldW` across: everything behind its prow line, across
 * the whole field (its hull is wider than the widest field and its treads stand at the edges), and
 * `MONO.teeth` ahead of the line where the body reaches that far whole (the bay mouths' frames,
 * which run through the teeth, and the treads' fronts); between the teeth a lamp shows. Its wreck
 * covers as it does alive: the body still stands. At the sim's prow line, as the lamps are at the
 * sim's places.
 */
export function underMonolith(m: MonolithState | null, fieldW: number, x: number, y: number): boolean {
  if (!m) return false;
  const line = viewY(m.x);
  if (y > line) return true;
  if (y <= line - MONO.teeth) return false;
  const tread = x < MONO.tread.w || x > fieldW - MONO.tread.w;
  const bay = MONO_BAY.at.some((at) => Math.abs(x - (fieldW / 2 + at)) <= MONO_BAY.w / 2 + 1);
  return tread || bay;
}
