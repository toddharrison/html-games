// What the strips' pictures show (SPEC 12.7), worked out from the state: the bearer (render/bearer.ts draws it) and the
// party's faces (render/faces.ts). Reading only: nothing here changes the state. The screen tells nothing new. The
// hireling's own body and hands are as they are, known in the dark by feel. Of each of the party, what the old foot
// line always told is as it is now (what they think, how well they see, down, out cold, dead, gone up); their wounds
// and bindings are as the hireling last saw them, kept here on the page's side and never in the state.

import type { LightField } from '@html-games/light';
import { BODY, type Grade } from '../content/body.ts';
import { FLAME_LOOK, STRIP_LOOK } from '../content/light.ts';
import type { Bearer, LifeStep, Marks, Thing } from '../render/bearer.ts';
import { breathOf } from '../render/bodies.ts';
import type { Face } from '../render/faces.ts';
import { bleeding, type Body, fearShown, handWeak, heavy, inHand, inPack, type Item, onBelt, type Wound } from '../sim/body.ts';
import { seenCreatures } from '../sim/creatures.ts';
import { fullOf } from '../sim/flames.ts';
import { hirelingBody, skillOf } from '../sim/hireling.ts';
import { fieldOf, flameOf, gutterOf, seen, sightOf } from '../sim/light.ts';
import { apart, partyNow } from '../sim/party.ts';
import type { GameState } from '../sim/state.ts';
import { lifeOf } from './hands.ts';

/** A thing as the picture shows it: a flame by how it is held and trimmed, how it burns, and how much is left of it (`lifeOf`'s step). */
function thingOf(s: GameState, it: Item): Thing {
  const kind = flameOf(it);
  const full = fullOf(it);
  const left = full === null ? null : Math.max(0, Math.min(1, (it.life ?? 0) / full));
  if (!kind || !it.trim) return { id: it.id, kind: it.kind, left, flame: null };
  // In shaking hands a flame gutters, as the Deep draws it (render/bodies.ts `flamesAt`).
  const shaken = it.at.on === 'hand' && fearShown(s.bodies[it.at.body]!) >= 2;
  return {
    id: it.id,
    kind: it.kind,
    left,
    flame: {
      lit: it.lit,
      step: lifeOf(it).words.slice('hands.life.'.length) as LifeStep,
      height: it.at.on === 'hand' ? it.trim.height : 'carried',
      hood: it.trim.hood,
      wick: it.trim.wick,
      gutter: it.lit ? Math.max(gutterOf(kind, it.life ?? 0), shaken ? FLAME_LOOK.shaking.gutter : 0) : 0,
      shrunk: it.lit ? (it.shrunk ?? 0) : 0,
    },
  };
}

/** Wounds by place: the worst still open and the worst bound in each, and whether any there bleeds this turn (the sim's `bleeding`). */
function marksOf(b: Body, wounds: readonly Wound[] = b.wounds): Marks {
  const none = () => ({ open: 0 as Grade | 0, bound: 0 as Grade | 0, bleeds: false });
  const out: Marks = { head: none(), leftArm: none(), rightArm: none(), body: none(), leftLeg: none(), rightLeg: none() };
  for (const w of wounds) {
    const m = out[w.place as keyof Marks];
    if (!m) continue;
    if (w.bound) m.bound = Math.max(m.bound, w.grade) as Grade;
    else m.open = Math.max(m.open, w.grade) as Grade;
    if (bleeding({ ...b, wounds: [w] }) > 0) m.bleeds = true;
  }
  return out;
}

/** What the bearer's picture shows now. */
export function bearerOf(s: GameState): Bearer {
  const b = hirelingBody(s);
  const hand = (h: 0 | 1) => {
    const it = inHand(s, b.id, h);
    return { thing: it && thingOf(s, it), weak: handWeak(b, h) };
  };
  const hooked = s.items.find((it) => it.at.on === 'hook' && it.at.body === b.id);
  return {
    id: b.id,
    hands: [hand(0), hand(1)],
    hook: hooked ? thingOf(s, hooked) : null,
    belt: onBelt(s, b.id).map((it) => thingOf(s, it)),
    spare: inPack(s, b.id).filter((it) => flameOf(it) || it.kind === 'oil').map((it) => thingOf(s, it)),
    marks: marksOf(b),
    breath: breathOf(b),
    winded: b.winded,
    fear: fearShown(b),
    blood: Math.max(0, b.blood) / BODY.blood,
    heavy: heavy(s, b, skillOf(s, b.id, 'packing')),
    down: b.down,
    cold: b.cold,
    dead: b.dead,
  };
}

/**
 * The party's faces, one a member in `s.party.members` order. `turned` is called after every change of state with the
 * field and the hireling's sight the view has just worked out. Each of them standing where the hireling sees (lit, and
 * no rock between) has their wounds and bindings looked at afresh, is counted struck if they have a wound more than
 * at the last look (`Face.struck`: the face flinches as it goes up), and is seen to be in a fight while a creature
 * they see themselves is within `STRIP_LOOK.foe` tiles of them. Anyone else keeps the wounds last seen; a wound taken
 * out of sight is never a flinch, and nobody out of sight is shown in a fight. Already looked once when made, by
 * `fieldOf` and `sightOf`. `faces()` gives the same array until the next `turned`.
 */
export function createFaces(s: GameState): { turned(field: LightField, sight: Uint8Array): void; faces(): Face[] } {
  const known: Marks[] = s.party.members.map((m) => marksOf(s.bodies[m.body]!, []));
  const wounds = s.party.members.map((m) => s.bodies[m.body]!.wounds.length);
  const struck = s.party.members.map(() => 0);
  let faces: Face[] = [];
  const turned = (field: LightField, sight: Uint8Array) => {
    const order = s.end ? null : s.party.order;
    faces = partyNow(s, field).map((m, i) => {
      const b = s.bodies[m.body]!;
      const inSight = !m.up && seen(field, sight, b.y * s.level.w + b.x);
      if (inSight) {
        known[i] = marksOf(b);
        if (b.wounds.length > wounds[i]!) struck[i]!++;
      }
      wounds[i] = b.wounds.length;
      const marks = known[i]!;
      const pain = Math.max(0, ...Object.values(marks).map((k) => Math.max(k.open, k.bound))) as Grade | 0;
      const fight = inSight && !m.down && seenCreatures(s, field, m.body).some((c) => apart(c, b) <= STRIP_LOOK.foe);
      return { id: m.body, who: m.who, up: m.up, mood: m.tone, seeing: m.seeing, marks, pain, fight, struck: struck[i]!, down: m.down, cold: b.cold, dead: m.dead, speaks: order?.by === m.body };
    });
  };
  turned(fieldOf(s), sightOf(s, s.hireling.body));
  return { turned, faces: () => faces };
}
