import type { ChassisId } from '../../content/chassis';
import type { ArmorKind } from '../../content/upgrades';
import { behemothPlates } from './behemoth';
import { BASE_FRAME } from './family';
import { carrierPlates } from './hulls/carrier';
import { dreadnoughtPlates } from './hulls/dreadnought';
import { bodyWith, kindPlates, plateKeys, type HullPlates } from './hulls/kinds';
import { lancePlates } from './hulls/lance';
import { skimmerPlates } from './hulls/skimmer';
import { striderPlates } from './hulls/strider';
import { overlayOnce, pictureOnce } from './once';
import type { LitPicture } from './picture';
import type { LitSet } from './index';

/**
 * Each hull's plates in each kind of armor (SPEC §5.7 "Seen on the hull"; render/lit/hulls/kinds.ts),
 * under composite's keys and frames: the light pilot puts the fitted kind's into the battle hull's
 * plate and wear textures (render/light/pilot.ts `LightPilot.dress`). Composite's are the boot set's
 * own. A hull's kind is made the first time a battle (or the desk, or a test) asks for it, and kept,
 * with the same lit once: none of it is made at the page's start.
 */

/** Every hull's plates, by chassis: the typecheck wants all six. */
const PLATED: Record<ChassisId, () => HullPlates> = {
  class2: behemothPlates,
  lance: lancePlates,
  strider: striderPlates,
  skimmer: skimmerPlates,
  dreadnought: dreadnoughtPlates,
  carrier: carrierPlates,
};

const plates = new Map<ChassisId, HullPlates>();
/** A hull's plates as its family cuts them, made once. */
export function hullPlates(chassis: ChassisId): HullPlates {
  let p = plates.get(chassis);
  if (!p) plates.set(chassis, (p = PLATED[chassis]()));
  return p;
}

const keys = new Map<ChassisId, ReadonlySet<string>>();
/** The keys a hull's kind of armor changes: each plate's and its wear's. */
export function armorKeys(chassis: ChassisId): ReadonlySet<string> {
  let k = keys.get(chassis);
  if (!k) keys.set(chassis, (k = new Set(plateKeys(hullPlates(chassis)))));
  return k;
}

/** A hull's plates in a kind: the pictures, and the same lit once. */
interface Dressed {
  readonly lit: LitSet;
  readonly once: LitSet;
}

const made = new Map<string, Dressed>();

/** A hull's plates and wear in a kind, lit and lit once (each wear sheet over the hull's body with the kind's plates on it), made the first time they are asked for. */
export function armorSet(chassis: ChassisId, kind: ArmorKind): Dressed {
  const id = `${chassis}:${kind}`;
  let d = made.get(id);
  if (!d) made.set(id, (d = makeArmorSet(chassis, kind)));
  return d;
}

/** A hull's plates and wear in a kind, made afresh (the same bytes every time). */
export function makeArmorSet(chassis: ChassisId, kind: ArmorKind): Dressed {
  const h = hullPlates(chassis);
  const entries = kindPlates(h, kind);
  const lit = new Map<string, ReadonlyMap<string, LitPicture>>(entries.map(([key, pics]) => [key, Array.isArray(pics) ? new Map(pics.map((p, i) => [String(i), p])) : new Map([[BASE_FRAME, pics as LitPicture]])]));
  const body = bodyWith(h, h.plates.map((_, k) => entries[k]![1] as LitPicture));
  const once = new Map<string, ReadonlyMap<string, LitPicture>>();
  entries.forEach(([key], k) => {
    const frames = lit.get(key)!;
    once.set(key, new Map([...frames].map(([name, pic]) => [name, k < h.plates.length ? pictureOnce(pic) : overlayOnce(pic, body)])));
  });
  return { lit, once };
}
