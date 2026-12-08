import type { EcmAddon } from '../content/addons';
import { addonOf, hullBox, hullSide, hullToWorld, type BehemothState } from './behemoth';
import { distanceToBox } from './math';
import type { World } from './world';

/**
 * The ECM suite (SPEC §5.5, §15 "Combat drones and ECM (Dec 7)"): a radome on the deck that talks
 * enemy missiles out of their lock, as the convoy's haulers do the Behemoth's. While it's on, every
 * enemy missile (they all home on the hull) is tested once as it comes within `reach` of the hull:
 * `chance` of them lose the lock and fly on to a spot `scatter` from the hull's middle, off to the
 * side they came in on, and burst there (`projectiles.ts`). It draws `power` a second all the time
 * it's on; it's off with auto group 2 (the point defense's key), a dry capacitor, a wrecked radome,
 * or the reactor going. Its rolls come from `World.ecmRng`, so a battle without it draws nothing new.
 */

/** The auto group (key) that switches it, with the point defense. */
const GROUP = 2;

/** The ECM suite's definition, if one is fitted. */
function suite(b: BehemothState): EcmAddon | null {
  const def = b.addons.find((a) => a.def.kind === 'ecm')?.def;
  return def?.kind === 'ecm' ? def : null;
}

/** Fitted, intact, its key on, and the reactor stable (power is checked as it's drawn). */
export function ecmSwitchedOn(b: BehemothState): boolean {
  const def = suite(b);
  return def !== null && (addonOf(b, def.id)?.integrity?.hp ?? 0) > 0 && b.autoEnabled[GROUP - 1] === true && b.reactorFuse === null && !b.destroyed;
}

/** Where the radome sits in the world (the ECM's tell comes off it), or null without one. */
export function radome(b: BehemothState): { x: number; y: number } | null {
  const def = suite(b);
  const at = def && b.chassis.addonMounts[def.id]?.anchors[0];
  return at ? hullToWorld(b, at) : null;
}

export function stepEcm(w: World, dt: number): void {
  const b = w.behemoth;
  const def = suite(b);
  if (!def || !ecmSwitchedOn(b)) return;
  const cost = def.power * dt;
  if (b.power.stored < cost) return;
  b.power.stored -= cost;
  const box = hullBox(b);
  for (const p of w.projectiles) {
    if (!p.alive || p.owner !== 'enemy' || p.kind !== 'missile' || p.ecm || distanceToBox(box, p.x, p.y) > def.reach) continue;
    if (!w.ecmRng.chance(def.chance)) {
      p.ecm = 'held';
      continue;
    }
    // Off to the side it's coming in on, roughly abeam, so it runs on past the flank.
    const side = hullSide(b, p.x, p.y) >= 0 ? 1 : -1;
    const a = b.heading + side * (Math.PI / 2 + w.ecmRng.range(-Math.PI / 6, Math.PI / 6));
    const r = w.ecmRng.range(def.scatter.min, def.scatter.max);
    p.ecm = 'fooled';
    p.tx = b.x + Math.cos(a) * r;
    p.ty = b.y + Math.sin(a) * r;
    const from = radome(b)!;
    w.events.push({ type: 'jammed', x0: from.x, y0: from.y, x: p.x, y: p.y, own: true });
  }
}
