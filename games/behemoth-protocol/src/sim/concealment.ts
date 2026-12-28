import { CONCEALMENT } from '../content/tuning';
import { revealRadius } from './behemoth';
import { beyondSight } from './conditions';
import { aloft, onHull, type Enemy } from './entities';
import { smoky } from './fire';
import { inTrench } from './trenches';
import { firstHook, kindsOf } from './unitKinds';
import type { World } from './world';

/**
 * Concealment (SPEC §4.5): units that can hide are invisible to the player while they stand in
 * concealing terrain (forest; a trench, for troops on foot) outside the sensor reveal radius, and so is any unit standing in a
 * fire's smoke (SPEC §6 "Fire"). Clearing the trees, lining up a shot (the telegraph), firing, or
 * being hit gives them away. Any ground unit under an overpass's deck is out of sight while it is there.
 */

export function concealed(w: World, e: Enemy): boolean {
  // Under an overpass's deck it is out of sight whatever the sensors' reach (`stepConcealment` notes it).
  if (e.ai.deck) return true;
  // A kind may hide its units by a rule of its own, in place of everything below (`hides`,
  // sim/unitKinds.ts): a trapdoor team, by its lid until the hole is found (SPEC §7.4).
  const hides = firstHook(kindsOf(e.def), 'hides');
  if (hides) return hides(w, e);
  if (e.exposed > 0 || e.windup > 0 || e.salvoLeft > 0) return false;
  // Troops hide in the trees, and in a trench on foot (SPEC §4.5 "Trenches"); smoke hides anything
  // that isn't itself on fire (SPEC §6 "Fire").
  const inCover = e.def.canHide && (w.terrain.concealsAt(e.x, e.y) || inTrench(w, e));
  if (!inCover && (e.burn || !smoky(w, e.x, e.y))) return false;
  const b = w.behemoth;
  return Math.hypot(e.x - b.x, e.y - b.y) - e.def.radius > revealRadius(b);
}

/** Hidden from the player: concealed in cover, or lost in the dark or the storm (SPEC §4.6). */
export function hiddenNow(w: World, e: Enemy): boolean {
  return concealed(w, e) || beyondSight(w, e);
}

export function stepConcealment(w: World, dt: number): void {
  // Minefields show up as the sensors sweep them (SPEC §4.5), and stay marked.
  const b = w.behemoth;
  if (!b.destroyed) w.terrain.reveal(b.x, b.y, revealRadius(b) * CONCEALMENT.mineSweep);
  for (const e of w.enemies) {
    if (!e.alive) continue;
    // A ground unit under a standing overpass's deck: out of sight, out of reach, its guns quiet, until it comes out.
    if (!aloft(e) && !onHull(e) && w.terrain.underDeck(e.x, e.y)) e.ai.deck = true;
    else if (e.ai.deck) delete e.ai.deck;
    e.exposed = Math.max(0, e.exposed - dt);
    e.hidden = hiddenNow(w, e);
  }
}
