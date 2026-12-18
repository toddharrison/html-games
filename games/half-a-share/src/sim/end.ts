// How an expedition ends (SPEC 4.3, 10.5): up with the party, up alone, ran, or dead. Leaving is the hireling's own
// command, taken only on a tile of the mouth (the page gives it for a step out of the mouth: ui/hands.ts `createWayUp`),
// and which ending it is is judged then; death is judged in the turn it happens. Once ended, the turn changes nothing
// and every command is refused. The record says what the screen will word (SPEC 10.4): what killed the hireling and
// where, who was near, whether anyone came back for them, what became of each of the party, and how long it took.

import { END } from '../content/fight.ts';
import type { Who } from '../content/party.ts';
import type { Death } from './body.ts';
import { walkable } from './deep/level.ts';
import { hirelingBody } from './hireling.ts';
import { apart, type Member } from './party.ts';
import type { GameState } from './state.ts';

export type EndingKind = 'withParty' | 'alone' | 'ran' | 'dead';

/**
 * What became of one of the party, at the end: `up` (gone up before the hireling), `there` (alive at the mouth with
 * the party home: comes up with the hireling), `below` (alive and on their feet in the Deep), `down` (alive, down, in
 * the Deep), `dead`.
 */
export type Fate = 'up' | 'there' | 'below' | 'down' | 'dead';

export interface Ending {
  kind: EndingKind;
  /** Turns it took. */
  turns: number;
  /** How the hireling died (what struck and where on the body, where in the Deep, who was near), if they did. */
  death: Death | null;
  /** The bodies that bound a wound of the hireling's while they were down: who came back for them. */
  cameBack: number[];
  /** Each of the three, in the order of march: what became of them, and for the dead how they died. */
  party: { body: number; who: Who; fate: Fate; death: Death | null }[];
}

function fateOf(s: GameState, m: Member): Fate {
  const b = s.bodies[m.body]!;
  if (b.dead) return 'dead';
  if (m.up) return 'up';
  if (s.party.stage === 'home' && apart(b, s.level.mouth) <= END.there) return 'there';
  return b.down ? 'down' : 'below';
}

/**
 * Is (x, y) a tile of the adit's mouth: the level's named point or an open tile beside it on the hillside's edge, with
 * nothing but open ground between (the adit is dug two tiles wide, so the mouth is two, or one where the level's edge
 * cuts it)? Leaving is taken from either.
 */
export function atMouth(s: GameState, x: number, y: number): boolean {
  const l = s.level;
  if (x !== l.mouth.x) return false;
  for (let k = Math.min(y, l.mouth.y); k <= Math.max(y, l.mouth.y); k++) if (k < 0 || k >= l.h || !walkable(l, k * l.w + x)) return false;
  return true;
}

/**
 * What leaving now would be, and each of the three's fate by it: alone if none of them is alive below; with the party
 * if every one who is is there at the mouth; else it is running. The page says it before the step out (ui/hands.ts).
 */
export function leaving(s: GameState): { kind: 'withParty' | 'alone' | 'ran'; party: Ending['party'] } {
  const party = s.party.members.map((m) => ({ body: m.body, who: m.who, fate: fateOf(s, m), death: s.bodies[m.body]!.death }));
  const below = party.filter((p) => p.fate !== 'dead' && p.fate !== 'up');
  return { kind: below.length === 0 ? 'alone' : below.every((p) => p.fate === 'there') ? 'withParty' : 'ran', party };
}

/** The expedition ends now, this way (null: leaving, judged now): recorded, and told. */
function end(s: GameState, dead: 'dead' | null, turns: number): void {
  const h = hirelingBody(s);
  const judged = leaving(s);
  const kind = dead ?? judged.kind;
  s.end = { kind, turns, death: h.death, cameBack: [...h.tendedBy], party: judged.party };
  s.events.push({ kind: 'ended', ending: kind, why: `fight.end.${kind}` });
}

/** The hireling leaves by the mouth (the `leave` command, on a tile of the mouth): which ending it is is judged now. */
export function leave(s: GameState): void {
  end(s, null, s.turn);
}

/** The ending's part of the turn: the hireling dead is the end. */
export function tickEnd(s: GameState): void {
  if (!s.end && hirelingBody(s).dead) end(s, 'dead', s.turn + 1);
}
