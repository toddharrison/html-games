// The party's orders and opinion (SPEC 7.9, 7.4): one order stands at a time, said aloud by its speaker; what counts is
// what the hireling does, by key or by hand. It goes one of four ways: done promptly, done slowly, refused (N), or let
// pass (its time ran out; moving off or taking the light away during a Wait lets it down). Each moves what the
// speaker thinks of the hireling by a step, and the others who heard it by half. Settled, the same order isn't given
// again for a while unless things are worse. The commands that answer: `followParty` (F), `obey` (Enter), `refuse` (N).

import type { LightField } from '@html-games/light';
import { LINES, OPINION, ORDERS, type OrderKind, type Outcome, type Tone } from '../content/party.ts';
import { type Body, inHand } from './body.ts';
import { act } from './commands.ts';
import { hirelingBody } from './hireling.ts';
import { fieldOf, flames, seeing, type Seeing } from './light.ts';
import { apart, chief, memberOf, nudge, standing, standingMembers } from './party.ts';
import type { GameState } from './state.ts';

/** The order standing. */
export interface PartyOrder {
  kind: OrderKind;
  /** Who gave it (a body id). */
  by: number;
  /** The text key it was said with. */
  line: string;
  given: number;
  /** Where the hireling stood when it was given (a Follow), or at the last turn (a Wait). */
  x: number;
  y: number;
  /** A Wait: the turn the hireling was first in place (still, no step under way) with the light open by them, and where; -1 not yet. */
  ready: number;
  rx: number;
  ry: number;
  /**
   * A Closer that is Ivaine's call for the flame in a fight (SPEC 9.7): said in her own words, done by an open flame
   * burning within a step of her rather than by her seeing well.
   */
  call: boolean;
}

/** What an opinion sounds like. */
export function toneOf(opinion: number): Tone {
  return opinion < OPINION.sour ? 'sour' : opinion >= OPINION.well ? 'well' : 'plain';
}

/** Say a line of a group aloud (the group's next key, round and round); its key. */
export function speak(s: GameState, body: number, group: string, also: { order?: OrderKind; reply?: Outcome } = {}): string {
  const keys = LINES[group]!;
  const n = s.party.said[group] ?? 0;
  s.party.said[group] = n + 1;
  const why = keys[n % keys.length]!;
  s.events.push({ kind: 'said', body, why, ...also });
  return why;
}

/** Is the hireling following the party (F), or one of them? */
function following(s: GameState, h: Body): boolean {
  return h.order?.o === 'keep' || (h.order?.o === 'follow' && memberOf(s, h.order.body) !== null);
}

/** An open flame burning within `near` of a body (a slit or a shut lantern isn't open). */
export function openNear(s: GameState, b: Body, near: number = ORDERS.near): boolean {
  return flames(s).some((f) => f.power > 0 && f.trim.hood === 'open' && apart(f, b) <= near);
}

/** Steps from the hireling to the nearest of them standing (the level's size when none stands). */
function behind(s: GameState): number {
  const h = hirelingBody(s);
  let d = s.level.w + s.level.h;
  for (const b of standingMembers(s)) d = Math.min(d, apart(h, b));
  return d;
}

const RANK: Record<Seeing, number> = { none: 0, poorly: 1, well: 2 };

/** The one of them who sees worst (ties: the furthest from the hireling, then the first in the file), and how. */
function worstSeer(s: GameState, field: LightField): { b: Body; rank: number } | null {
  const h = hirelingBody(s);
  let out: { b: Body; rank: number } | null = null;
  for (const b of standingMembers(s)) {
    const rank = RANK[seeing(s, field, b)];
    if (!out || rank < out.rank || (rank === out.rank && apart(b, h) > apart(out.b, h))) out = { b, rank };
  }
  return out;
}

/** How many of them stand in the dark. */
function inDark(s: GameState, field: LightField): number {
  return standingMembers(s).filter((b) => RANK[seeing(s, field, b)] === 0).length;
}

/** How things stand for an order, to tell later whether they are worse. */
function markOf(s: GameState, kind: OrderKind): number {
  if (kind === 'follow') return behind(s);
  if (kind === 'light') return inDark(s, fieldOf(s));
  if (kind === 'closer') return worstSeer(s, fieldOf(s))?.rank ?? 2;
  return 0;
}

/** May this order be given now: not quiet after the last time, or things are worse than they were. */
function mayGive(s: GameState, kind: OrderKind, field: LightField): boolean {
  const q = s.party.quiet[kind];
  if (s.turn >= q.until) return true;
  if (kind === 'light') return inDark(s, field) > q.mark;
  if (kind === 'closer') return (worstSeer(s, field)?.rank ?? 2) < q.mark;
  if (kind === 'follow') return behind(s) >= q.mark + ORDERS.worse;
  return false;
}

/**
 * Give an order aloud. Any order standing is withdrawn first (a halt's Wait, a move off's Follow). It stops the
 * hireling's walk, follow, or standing (saying `why`), never an action under way or the light order; a Follow given
 * while they follow the party changes nothing and is done at once. `call`: a Closer that is Ivaine's call for the
 * flame, in her words (sim/cast.ts).
 */
export function giveOrder(s: GameState, kind: OrderKind, by: Body, why: string, call = false): void {
  const p = s.party;
  if (p.order) withdraw(s);
  const h = hirelingBody(s);
  const line = speak(s, by.id, `${call ? 'call' : kind}.${toneOf(memberOf(s, by.id)!.opinion)}`, { order: kind });
  p.order = { kind, by: by.id, line, given: s.turn, x: h.x, y: h.y, ready: -1, rx: 0, ry: 0, call };
  if (kind === 'follow' && following(s, h)) return settle(s, 'prompt');
  const o = h.order?.o;
  if (o === 'goto' || o === 'follow' || o === 'keep' || o === 'stand') {
    h.order = null;
    s.events.push({ kind: 'stopped', body: h.id, why });
  }
}

/** The hireling's standing for a Wait ends, if it stands. */
function endStand(s: GameState): void {
  const h = hirelingBody(s);
  if (h.order?.o !== 'stand') return;
  h.order = null;
  s.events.push({ kind: 'stopped', body: h.id, why: 'party.stop.done' });
}

/** The order standing is dropped without an answer (a new one over it, its speaker down, the party given up or out). */
export function withdraw(s: GameState): void {
  const o = s.party.order;
  s.party.order = null;
  if (o?.kind === 'wait') endStand(s);
}

/** How the order standing went: opinion moves, the speaker says so, and it is quiet for a while. */
function settle(s: GameState, outcome: Outcome): void {
  const p = s.party;
  const o = p.order!;
  p.order = null;
  const by = s.bodies[o.by]!;
  const step = OPINION.step[outcome];
  for (const m of p.members) {
    const b = s.bodies[m.body]!;
    if (b.dead || m.up) continue;
    if (b.id === by.id) nudge(m, step);
    else if (apart(b, by) <= ORDERS.earshot) nudge(m, Math.trunc(step / 2));
  }
  p.quiet[o.kind] = { until: s.turn + ORDERS.quiet, mark: markOf(s, o.kind) };
  speak(s, by.id, outcome, { reply: outcome });
  if (o.kind === 'wait') endStand(s);
}

/** Done, promptly or slowly by how long it took. */
function done(s: GameState): void {
  const o = s.party.order!;
  settle(s, s.turn - o.given <= ORDERS.prompt[o.kind] ? 'prompt' : 'slow');
}

/** A halt is over: its Wait is settled by how the hireling stood. */
export function endHalt(s: GameState): void {
  const o = s.party.order;
  if (o?.kind !== 'wait') return;
  if (o.ready < 0) settle(s, 'letPass');
  else settle(s, o.ready - o.given <= ORDERS.prompt.wait ? 'prompt' : 'slow');
}

/** Has the order standing been done, let down, or let pass? */
function resolve(s: GameState, field: LightField): void {
  const o = s.party.order;
  if (!o) return;
  const by = s.bodies[o.by]!;
  if (!standing(by)) return withdraw(s);
  const h = hirelingBody(s);
  switch (o.kind) {
    case 'light':
      if (openNear(s, by)) return done(s);
      break;
    case 'closer':
      if (o.call ? openNear(s, by, 1) : seeing(s, field, by) === 'well') return done(s);
      break;
    case 'follow':
      if (following(s, h) || ((h.x !== o.x || h.y !== o.y) && behind(s) <= ORDERS.file)) return done(s);
      break;
    case 'wait': {
      // The light stays put with them: an open flame burning in their hands, on their hook, or at their feet.
      const lit = flames(s).some((f) => f.power > 0 && f.trim.hood === 'open' && apart(f, h) <= 1);
      if (o.ready < 0) {
        // In place: not stepped since last turn, and no step under way.
        if (h.x === o.x && h.y === o.y && h.rest === 0 && lit) {
          o.ready = s.turn;
          o.rx = h.x;
          o.ry = h.y;
        }
      } else if (!lit || apart(h, { x: o.rx, y: o.ry }) > 1) {
        // Moved off, or took the light away.
        return settle(s, 'letPass');
      }
      o.x = h.x;
      o.y = h.y;
      return;
    }
  }
  if (s.turn - o.given > ORDERS.lapse[o.kind]) settle(s, 'letPass');
}

/** Is the hireling coming toward this body already: walking an order, or a step nearer it just now? */
function coming(s: GameState, b: Body): boolean {
  const h = hirelingBody(s);
  const o = h.order?.o;
  if (o === 'keep' || o === 'follow' || o === 'goto') return true;
  return h.moved >= s.turn - 1 && apart({ x: h.px, y: h.py }, b) > apart(h, b);
}

/** May Ivaine call the flame over now: no order stands, and a Closer hasn't been settled too lately. */
export function mayCall(s: GameState): boolean {
  return !s.party.order && s.turn >= s.party.quiet.closer.until;
}

/**
 * The orders' turn: the one standing resolved, then, if none stands, the first whose reason has held long enough and
 * that isn't quiet: Light! (no open flame near any of them), Closer (a flame burns near, but one of them sees poorly or
 * not at all, and the hireling isn't coming), Follow (the hireling far behind). In a fight only Light! is given this
 * way (in the dark they call for light): the fight's Closer is Ivaine's call (sim/cast.ts). Wait and the Follow of
 * moving off are given by the halts (sim/party.ts). None once they have given up or are out.
 */
export function tickOrders(s: GameState, field: LightField): void {
  const p = s.party;
  if (p.stage === 'lost' || p.stage === 'home') return;
  resolve(s, field);
  const near = standingMembers(s).some((b) => openNear(s, b));
  const worst = worstSeer(s, field);
  p.want.light = near ? 0 : p.want.light + 1;
  p.want.closer = near && worst && worst.rank < 2 && !coming(s, worst.b) ? p.want.closer + 1 : 0;
  p.want.follow = behind(s) > ORDERS.far ? p.want.follow + 1 : 0;
  if (p.order || p.stage === 'start') return;
  if (p.want.light >= ORDERS.notice.light && mayGive(s, 'light', field)) giveOrder(s, 'light', chief(s)!, 'party.stop.order');
  else if (p.fight) return;
  else if (worst && p.want.closer >= ORDERS.notice.closer && mayGive(s, 'closer', field)) giveOrder(s, 'closer', worst.b, 'party.stop.order');
  else if (p.want.follow >= ORDERS.notice.follow && mayGive(s, 'follow', field)) giveOrder(s, 'follow', chief(s)!, 'party.stop.order');
  else return;
  p.want = { light: 0, closer: 0, follow: 0 };
}

// ---- The commands ----

export type PartyCommand = { c: 'followParty' } | { c: 'obey' } | { c: 'refuse' };

/**
 * A party command for the hireling's body `b`: the reason it can't be done now (a text key), or null; and if `apply`,
 * done. `followParty` starts following them (F). `obey` does the standing order (Enter): Light! gets a flame burning
 * and open by them (opens a shut lantern, else follows them with the light, else the light order); Closer follows the
 * speaker, keeping at their side (or, beside them already, raises a flame held low; for Ivaine's call, opens a lantern
 * or gets a light going); Follow follows them; Wait comes up to them if far behind and stands until they are done.
 * `refuse` says no (N). Nothing changes when it is refused or when `apply` is false.
 */
export function partyCommand(s: GameState, b: Body, cmd: PartyCommand, apply: boolean): string | null {
  const p = s.party;
  if (cmd.c === 'refuse') {
    if (!p.order) return 'party.refuse.noOrder';
    if (apply) settle(s, 'refused');
    return null;
  }
  if (cmd.c === 'followParty') {
    if (!standingMembers(s).length || p.stage === 'home') return 'party.refuse.noParty';
    if (b.order?.o === 'keep') return 'party.refuse.already';
    if (apply) b.order = { o: 'keep' };
    return null;
  }
  const o = p.order;
  if (!o) return 'party.refuse.noOrder';
  switch (o.kind) {
    case 'light': {
      const mine = flames(s).filter((f) => f.at.on !== 'floor' && f.at.body === b.id);
      const shut = mine.find((f) => f.kind === 'lantern' && f.trim.hood !== 'open');
      if (shut) return act(s, b, { c: 'hood', item: shut.item, hood: 'open' }, apply);
      if (mine.length > 0) return partyCommand(s, b, { c: 'followParty' }, apply);
      return act(s, b, { c: 'light' }, apply);
    }
    case 'closer': {
      const by = s.bodies[o.by]!;
      if (o.call && apart(b, by) <= 1) {
        // Beside her already, with no open flame burning: open a lantern of theirs, else get a light going.
        const shut = flames(s).find((f) => f.kind === 'lantern' && f.trim.hood !== 'open' && f.at.on !== 'floor' && f.at.body === b.id);
        return shut ? act(s, b, { c: 'hood', item: shut.item, hood: 'open' }, apply) : act(s, b, { c: 'light' }, apply);
      }
      if (apart(b, by) <= 1) {
        const low = [inHand(s, b.id, 0), inHand(s, b.id, 1)].find((it) => it?.lit && it.trim?.height === 'low');
        return low ? act(s, b, { c: 'raise', item: low.id }, apply) : 'party.refuse.closest';
      }
      if (b.order?.o === 'follow' && b.order.body === by.id) return 'party.refuse.already';
      return act(s, b, { c: 'follow', body: by.id }, apply);
    }
    case 'follow':
      return partyCommand(s, b, { c: 'followParty' }, apply);
    case 'wait':
      if (b.order?.o === 'stand') return 'party.refuse.already';
      if (apply) b.order = { o: 'stand' };
      return null;
  }
}
