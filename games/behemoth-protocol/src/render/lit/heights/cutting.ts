import { fringeRise, groundLevel } from './ground';
import { railLine } from './hazards';
import { road } from './roads';

/**
 * A city's rail cutting: how tall each part stands, in game pixels over the painted ground under it,
 * which under the cutting, its bridges, and its crossing's middle is 0, the lowest the ground goes
 * (render/views/ground.ts). Nothing goes below that, so the floor is as far under the street as the
 * street is over still water. Each group here joins the one `HEIGHTS` (render/lit/heights.ts).
 */

/** The street beside a cutting: a road on its apron over open ground (1.6). */
const street = groundLevel.open + fringeRise.apron + road.surface;

/**
 * The cutting: its floor's gravel, sleepers, and rails at the city line's own heights (so the track
 * meets the level crossing's rails at one height), a weed on a shoulder; its walls' coping a low
 * parapet `parapet` over the street (`street`), flush with it (`street`) where a span stood and
 * fell; their battered face coming down from the street's height to the floor. A deck's end comes
 * down to `street` at the coping.
 */
export const cutting = {
  street,
  parapet: 1.2,
  floor: railLine.gravel,
  sleeper: railLine.sleeper,
  rail: railLine.rail,
  weed: 0.2,
} as const;
