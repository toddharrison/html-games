// The one rule for every body's blows (SPEC 10.2, 10.5), and binding. A strike is reach, agility, and training
// against the target's agility, as well as the striker sees; one that lands is a graze, a wound, or a grave wound by
// the strength behind it and the weapon against the target's armour and shield, at a place that follows the striker
// and what the target is doing. A shield beside the target takes some blows; a pale lightens them (sim/cast.ts). The
// wound itself, going down, and dying are sim/body.ts. Binding stops one wound's bleeding: six turns and both hands.
// Rolled on the `fights` stream only. Numbers: content/fight.ts, content/creatures.ts.

import { nextInt } from '@html-games/core';
import type { LightField } from '@html-games/light';
import { GRADE, type Grade, type Place } from '../content/body.ts';
import { CREATURES } from '../content/creatures.ts';
import { AIMS, ARMS, BIND, FIGHT, HIRELING_ARMS, type Weapon, WEAPONS } from '../content/fight.ts';
import { SEE } from '../content/light.ts';
import { begin, bleedsUnbound, type Body, dropFromHand, handUsable, handWeak, hurt, inHand, worst, type Wound } from './body.ts';
import { creatureOf } from './creatures.ts';
import { skillOf } from './hireling.ts';
import { fieldOf, type Seeing, seeingFrom } from './light.ts';
import { apart, memberOf } from './party.ts';
import type { GameState } from './state.ts';

/** A blow that landed: where, and how hard. Null: it didn't. */
export type Struck = { place: Place; grade: Grade } | null;

/**
 * What a blow is, beyond its striker: `power`, on the strength scale (1 to 10, as an attribute; a strong arm with a
 * sword is 10), standing in for the striker's strength and weapon (a spill's light drawn); `aim`, the place the
 * striker goes for.
 */
export interface Blow {
  power?: number;
  aim?: Place;
}

/** What a body fights with now, by its wounds: its weapon, training, armour, and the shield it can still hold up. */
interface Arms {
  weapon: Weapon;
  training: number;
  /** Its training in the draw: what a blow with a `power` of its own goes by. */
  draw: number;
  armour: number;
  shield: number;
  /** The weapon is in the wrong hand (the right arm is weak). */
  offHand: boolean;
}

/** The hand a body holds a knife in that can strike with it (the right first), or null. */
function knifeHand(s: GameState, b: Body): 0 | 1 | null {
  for (const h of [1, 0] as const) if (inHand(s, b.id, h)?.kind === 'knife' && !handWeak(b, h)) return h;
  return null;
}

function armsOf(s: GameState, b: Body): Arms {
  const c = creatureOf(s, b.id);
  if (c) {
    const k = CREATURES[c.kind];
    return { weapon: k.blow, training: k.training, draw: 0, armour: k.armour, shield: 0, offHand: false };
  }
  const m = memberOf(s, b.id);
  if (!m) return { weapon: knifeHand(s, b) === null ? WEAPONS.bare : WEAPONS.knife, training: HIRELING_ARMS.training, draw: 0, armour: HIRELING_ARMS.armour, shield: 0, offHand: false };
  // One of the party: the weapon in the right hand, or the left if the right arm is weak; a shield only on a sound left arm that is free.
  const a = ARMS[m.who];
  const hand = !handWeak(b, 1) ? 1 : !handWeak(b, 0) ? 0 : null;
  const shield = hand === 1 && !handWeak(b, 0) && !b.down ? a.shield : 0;
  return { weapon: hand === null ? WEAPONS.bare : WEAPONS[a.weapon], training: a.training, draw: a.draw, armour: a.armour, shield, offHand: hand === 0 };
}

/** Can a body strike at all: on its feet, and not come round from being down (SPEC 10.5: it doesn't strike again). */
function canFight(b: Body): boolean {
  return !b.dead && !b.down && !b.cameRound;
}

/**
 * How well a striker sees what it strikes at (the measure of SPEC 7.9, looking the target's way): not at all when its
 * own tile or the target's is under `SEE`.
 */
function seesIt(s: GameState, field: LightField, a: Body, t: Body): Seeing {
  if (field.total[t.y * s.level.w + t.x]! < SEE) return 'none';
  return seeingFrom(s, field, a.x, a.y, Math.sign(t.x - a.x), Math.sign(t.y - a.y));
}

/** Does this body hunt blind (SPEC 10.5: the tapper)? */
function blind(s: GameState, b: Body): boolean {
  const c = creatureOf(s, b.id);
  return c !== null && CREATURES[c.kind].blind;
}

/**
 * May this striker strike at this target at all? Not if it can't fight; and a body that can't see strikes only at
 * what has just landed a blow on it (SPEC 10.5). One that hunts blind always may.
 */
export function canStrike(s: GameState, field: LightField, attacker: Body, target: Body): boolean {
  if (!canFight(attacker) || target.dead || target.id === attacker.id) return false;
  if (blind(s, attacker) || seesIt(s, field, attacker, target) !== 'none') return true;
  return attacker.struckBy === target.id && s.turn - attacker.struckAt <= FIGHT.just;
}

/** The chance, percent, that a blow lands. */
function chance(s: GameState, field: LightField, a: Body, t: Body, arms: Arms, own: boolean): number {
  const L = FIGHT.land;
  let p = L.base + (a.attrs.agility - t.attrs.agility) * L.agility + L.training[own ? arms.draw : arms.training]!;
  if (!own) p += (arms.weapon.reach - 1) * L.reach - (arms.offHand ? L.offHand : 0);
  // A creature's own wounds: a place that makes it strike worse (the tapper's feelers).
  const ac = creatureOf(s, a.id);
  if (ac) for (const [place, cost] of Object.entries(CREATURES[ac.kind].places)) if (cost.strikes && worst(a, place as Place) >= GRADE.wound) p -= cost.strikes;
  // The target: easy when down, feeding, or busy with someone else; a creature free to dodge may be hard.
  const tc = creatureOf(s, t.id);
  const busy = t.foe >= 0 && t.foe !== a.id && s.turn - t.foeAt <= FIGHT.busy;
  if (t.down || busy || (tc !== null && tc.on >= 0)) p += L.open;
  else if (tc) p -= CREATURES[tc.kind].evades;
  p = Math.max(L.least, Math.min(L.most, p));
  // As well as it sees; one that hunts blind, the other way about.
  let sees = seesIt(s, field, a, t);
  if (blind(s, a)) sees = sees === 'none' ? 'well' : sees === 'well' ? 'none' : 'poorly';
  return Math.floor((p * FIGHT.seeing[sees]) / 100);
}

/** Is one of the party with a shield up standing within a step of the person a blow is meant for, to take it instead? */
function covered(s: GameState, attacker: Body, target: Body): boolean {
  if (creatureOf(s, target.id)) return false;
  return s.party.members.some((m) => {
    const o = s.bodies[m.body]!;
    return !m.up && o.id !== target.id && o.id !== attacker.id && canFight(o) && apart(o, target) <= 1 && armsOf(s, o).shield > 0;
  });
}

/** Where a blow lands: by the target's own places if it is a creature; on a person by the striker (a tapper low), a flame held high, and the aim. */
function placeOf(s: GameState, a: Body, t: Body, aim: Place | undefined): Place {
  const tc = creatureOf(s, t.id);
  const ac = creatureOf(s, a.id);
  const weights: [Place, number][] = tc
    ? Object.entries(CREATURES[tc.kind].places).map(([p, c]) => [p as Place, c.weight])
    : Object.entries(AIMS[ac && CREATURES[ac.kind].low ? 'low' : 'level']).map(([p, w]) => [p as Place, w]);
  const add = (place: Place, w: number) => {
    const at = weights.find((x) => x[0] === place);
    if (at) at[1] += w;
  };
  for (const h of [0, 1] as const) {
    const it = inHand(s, t.id, h);
    if (it?.lit && it.trim?.height === 'high') add(h === 0 ? 'leftArm' : 'rightArm', FIGHT.high);
  }
  if (aim) add(aim, FIGHT.aimed);
  let total = 0;
  for (const x of weights) total += x[1];
  let roll = nextInt(s.rng.fights, total);
  for (const [place, w] of weights) {
    if (roll < w) return place;
    roll -= w;
  }
  return weights[0]![0];
}

/**
 * One body strikes at another, by the one rule (the caller has put them in reach). It turns to face the target, and
 * the blow lands or not; one that lands wounds (sim/body.ts `hurt`: the place's cost, fear, down), and either way it
 * is told (a `struck` or `missed` event) and remembered (who each last struck at and was struck by). A shield beside
 * the target may take it, and a pale the target stands in turns it or lightens it by a grade. Nothing happens, and
 * nothing is rolled, when the striker may not strike (`canStrike`).
 */
export function strike(s: GameState, field: LightField, attacker: Body, target: Body, blow: Blow = {}): Struck {
  if (!canStrike(s, field, attacker, target)) return null;
  const arms = armsOf(s, attacker);
  const lands = chance(s, field, attacker, target, arms, blow.power !== undefined);
  if (target.x !== attacker.x || target.y !== attacker.y) {
    attacker.fx = Math.sign(target.x - attacker.x);
    attacker.fy = Math.sign(target.y - attacker.y);
  }
  attacker.foe = target.id;
  attacker.foeAt = s.turn;
  const r = s.rng.fights;
  const who = attacker.id === s.hireling.body ? 'yours' : target.id === s.hireling.body ? 'you' : 'them';
  const miss = (line: string, turned?: 'shield' | 'pale'): null => {
    s.events.push({ kind: 'missed', body: attacker.id, target: target.id, ...(turned ? { turned } : {}), why: line });
    return null;
  };
  if (nextInt(r, 100) >= lands) return miss(`fight.missed.${who}`);
  if (covered(s, attacker, target) && nextInt(r, 100) < FIGHT.shield) return miss(`fight.shield.${who === 'you' ? 'you' : 'them'}`, 'shield');
  const pale = s.cast.pale;
  const paled = pale !== null && s.turn < pale.until && apart(target, pale) <= 1;
  if (paled && nextInt(r, 100) < Math.min(FIGHT.pale.most, FIGHT.pale.per * pale.power)) return miss(`fight.paled.${who}`, 'pale');
  const place = placeOf(s, attacker, target, blow.aim);
  const guard = armsOf(s, target);
  const weight = (blow.power ?? attacker.attrs.strength + arms.weapon.weight) - guard.armour - guard.shield;
  const roll = nextInt(r, 100);
  let grade = roll < FIGHT.grave.base + FIGHT.grave.per * weight ? GRADE.grave : roll < FIGHT.wound.base + FIGHT.wound.per * weight ? GRADE.wound : GRADE.graze;
  if (paled) {
    if (grade === GRADE.graze) return miss(`fight.paled.${who}`, 'pale');
    grade = grade === GRADE.grave ? GRADE.wound : GRADE.graze;
  }
  target.struckBy = attacker.id;
  target.struckAt = s.turn;
  s.events.push({ kind: 'struck', body: attacker.id, target: target.id, place, grade, why: `fight.struck.${grade}.${who}` });
  hurt(s, target, place, grade, attacker.id);
  return { place, grade };
}

// ---- The hireling's strike ----

/**
 * What a body with a knife would strike at when it isn't told: a creature on its feet within a step that it may
 * strike at (seen, or one that has just struck it): the one that last struck it, if that is one of them, else the
 * first in id order. Null: none.
 */
export function stabTarget(s: GameState, field: LightField, b: Body): Body | null {
  const inReach = s.creatures.map((c) => s.bodies[c.body]!).filter((t) => !t.down && apart(b, t) <= 1 && canStrike(s, field, b, t));
  return inReach.find((t) => t.id === b.struckBy) ?? inReach[0] ?? null;
}

/**
 * Strike with the knife in hand at a creature a step away (SPEC 10.5): `target` its body, or the one `stabTarget`
 * picks. The reason it can't be done now (a text key), or null; and if `apply`, struck at once, the action taking
 * its turn. The body can act (sim/commands.ts checked).
 */
export function stab(s: GameState, b: Body, target: number | undefined, apply: boolean): string | null {
  if (b.cameRound) return 'fight.refuse.spent';
  if (knifeHand(s, b) === null) return [0, 1].some((h) => inHand(s, b.id, h as 0 | 1)?.kind === 'knife') ? 'fight.refuse.weakArm' : 'fight.refuse.noKnife';
  const field = fieldOf(s);
  const named = target === undefined ? null : s.bodies[target];
  const t = target === undefined ? stabTarget(s, field, b) : named && creatureOf(s, named.id) && !named.down && apart(b, named) <= 1 && canStrike(s, field, b, named) ? named : null;
  if (!t) return 'fight.refuse.noOne';
  if (apply) {
    strike(s, field, b, t);
    begin(b, FIGHT.stab);
  }
  return null;
}

// ---- Binding ----

/** The wound a binding would bind: the worst still unbound (a wound or worse; of equals, one to the body first), or null. */
function worstUnbound(body: Body): Wound | null {
  let pick: Wound | null = null;
  for (const w of body.wounds) {
    if (w.bound || w.grade < GRADE.wound) continue;
    if (!pick || w.grade > pick.grade || (w.grade === pick.grade && w.place === 'body' && pick.place !== 'body')) pick = w;
  }
  return pick;
}

/** Which line tells a binding: the hireling's own wound or someone's by them, theirs by someone, or between others. */
function bindLine(s: GameState, b: Body, t: Body): string {
  const mine = b.id === s.hireling.body;
  if (t.id === b.id) return mine ? 'self' : 'own';
  return mine ? 'yours' : t.id === s.hireling.body ? 'you' : 'them';
}

/**
 * Whom a body would bind when it isn't told (SPEC 10.5): the worst wound of someone down within a step (a person,
 * alive, not gone up; the gravest wound first, then in id order), else its own; null with no wound to bind. One that
 * is down itself can bind only its own.
 */
export function bindTarget(s: GameState, b: Body): Body | null {
  let pick: Body | null = null;
  for (const o of s.bodies) {
    if (b.down || o.id === b.id || o.dead || !o.down || apart(b, o) > 1 || creatureOf(s, o.id) || memberOf(s, o.id)?.up) continue;
    const w = worstUnbound(o);
    if (w && (!pick || w.grade > worstUnbound(pick)!.grade)) pick = o;
  }
  return pick ?? (bleedsUnbound(b) ? b : null);
}

/**
 * Bind a wound (SPEC 5.1, 10.5), for any body: `target` whose (its own id for its own), or the one `bindTarget`
 * picks. The reason it can't be done now (a text key), or null; and if `apply`, begun: both hands are emptied (a
 * lantern onto the hook if that is free, anything else set down where it stands, a flame still burning), and after
 * `BIND.turns` (fewer with the binding skill) that one's worst wound is bound (`finishBinding`). The body is alive,
 * awake, and free to act (the caller checked).
 */
export function bind(s: GameState, b: Body, target: number | undefined, apply: boolean): string | null {
  const t = target === undefined ? bindTarget(s, b) : s.bodies[target];
  if (!t || t.dead || creatureOf(s, t.id)) return 'fight.refuse.noWound';
  if (t.id !== b.id) {
    if (b.down || apart(b, t) > 1) return 'flames.refuse.outOfReach';
    if (!t.down) return 'fight.refuse.standing';
  }
  const w = worstUnbound(t);
  if (!w) return 'fight.refuse.noWound';
  if (!handUsable(b, 0) && !handUsable(b, 1)) return 'fight.refuse.noHands';
  if (apply) {
    for (const h of [0, 1] as const) {
      const it = inHand(s, b.id, h);
      if (it?.kind === 'lantern' && !s.items.some((i) => i.at.on === 'hook' && i.at.body === b.id)) it.at = { on: 'hook', body: b.id };
      else dropFromHand(s, b, h);
    }
    begin(b, Math.max(BIND.fastest, BIND.turns - BIND.skill * skillOf(s, b.id, 'binding')));
    b.task = { t: 'bind', body: t.id };
    s.events.push({ kind: 'binding', body: b.id, target: t.id, place: w.place, why: `fight.binding.${bindLine(s, b, t)}` });
  }
  return null;
}

/**
 * A body's binding done (its turns are up): the worst wound of the one it was binding is bound, if they are still
 * within a step and alive. Someone else's wound bound while they were down is remembered on them (who came back for
 * them); one down with no wound left to bind comes round from now (sim/body.ts `tickBody`).
 */
export function finishBinding(s: GameState, b: Body): void {
  const task = b.task;
  if (task?.t !== 'bind' || b.rest > 0) return;
  b.task = null;
  const t = s.bodies[task.body]!;
  const w = worstUnbound(t);
  if (b.dead || b.cold || t.dead || apart(b, t) > 1 || !w) return;
  w.bound = true;
  if (t.down) {
    if (t.id !== b.id && !t.tendedBy.includes(b.id)) t.tendedBy.push(b.id);
    if (!bleedsUnbound(t)) t.boundAt = s.turn;
  }
  s.events.push({ kind: 'bound', body: b.id, target: t.id, place: w.place, why: `fight.bound.${bindLine(s, b, t)}` });
}
