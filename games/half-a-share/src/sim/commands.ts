// Commands (SPEC 13.4): the only way anything outside the sim changes the game. Plain data, applied between turns;
// one that can't be carried out is refused, changes nothing, and isn't recorded, and `refusal` says why (a text
// key) without changing anything. In running time a turn with no command given is a wait, so the two ways of
// playing are one sim (SPEC 5.2). Each is the hireling's: an action begins now and takes its turns (SPEC 5.1); while
// one is under way, anything but `stop` and `refuse` is refused. The light order (L) plays the same actions for any
// body. Down but awake, a body can still bind its own wound, crawl, and leave (SPEC 10.5); once the expedition has
// ended, nothing is taken.

import { BELT_HOLDS, ITEMS } from '../content/items.ts';
import { COST } from '../content/body.ts';
import type { Hood, Wick } from '../content/flames.ts';
import { begin, type Body, dropFromHand, freeHand, handUsable, inHand, inPack, onBelt } from './body.ts';
import { leave } from './end.ts';
import { bind, stab } from './fight.ts';
import { flameCommand, lightPlan } from './flames.ts';
import { hirelingBody, skillOf } from './hireling.ts';
import { partyCommand, type PartyCommand } from './orders.ts';
import type { GameState } from './state.ts';
import { canStep, step } from './walk.ts';

export type Command =
  /** Let a turn pass. */
  | { c: 'wait' }
  /** One step to a neighbouring tile. */
  | { c: 'step'; dx: number; dy: number }
  /** Walk to a tile, a step a turn, until there or stopped (a click: SPEC 5.2). */
  | { c: 'goto'; x: number; y: number }
  /** Follow a body until stopped (SPEC 5.2). */
  | { c: 'follow'; body: number }
  /** End the standing order, and break off a lighting, striking, or filling under way. */
  | { c: 'stop' }
  /** Change hands. */
  | { c: 'swap' }
  /** Set what is in a hand down on the floor (a flame too, burning: G). */
  | { c: 'drop'; hand: 0 | 1 }
  /** Take up an item from the floor here or a step away, into a free hand (a flame still burning: G). */
  | { c: 'take'; item: number }
  /** Put what is in a hand on the belt (if it goes there and there is room) or in the pack. Never a lit flame. */
  | { c: 'stow'; hand: 0 | 1 }
  /** Take an item from the belt or the pack into a free hand. */
  | { c: 'draw'; item: number }
  /** Hold a flame in hand higher (low, carried, high) or lower. */
  | { c: 'raise'; item: number }
  | { c: 'lower'; item: number }
  /** A lantern in hand or on the hook: its hood, its wick. */
  | { c: 'hood'; item: number; hood: Hood }
  | { c: 'wick'; item: number; wick: Wick }
  /** Light a flame in hand (or a lantern on the hook) from a burning one in the other hand, on the hook, or in reach on the floor. */
  | { c: 'lightFrom'; item: number; from: number }
  /** Strike flint and steel to light a flame in one hand, the other empty; works in the dark. */
  | { c: 'strike'; item: number }
  /** Put out a flame in hand, on the hook, or in reach on the floor, keeping what is left of it. */
  | { c: 'putOut'; item: number }
  /** Fill a lantern that is out, in hand or on the hook, from a flask carried. */
  | { c: 'fill'; item: number }
  /** Hang a lantern in hand on the belt's hook, or take it off into a free hand. */
  | { c: 'hang'; item: number }
  | { c: 'unhang' }
  /** L: get another light going, a step at a time, until one is lit or something stops it. */
  | { c: 'light' }
  /** Strike with the knife in hand at a creature a step away: `body`, or the one sim/fight.ts `stabTarget` picks. */
  | { c: 'stab'; body?: number }
  /** Bind a wound, six turns and both hands: `body` whose (someone down within a step, or their own id), or the one `bindTarget` picks. */
  | { c: 'bind'; body?: number }
  /** Down but awake: drag themselves one tile. */
  | { c: 'crawl'; dx: number; dy: number }
  /** Go up out of the Deep, on the mouth's tile: the expedition ends (sim/end.ts). */
  | { c: 'leave' }
  /** The party (sim/orders.ts): F follow them; Enter do the order standing; N refuse it. */
  | PartyCommand;

/** Can the hireling, on their feet, begin an action now? */
export function canAct(s: GameState): boolean {
  const b = hirelingBody(s);
  return !s.end && !b.dead && !b.down && b.rest === 0;
}

/** Can the hireling, down but awake, begin what is left to them now: binding their own wound, a crawl, leaving? */
export function canStir(s: GameState): boolean {
  const b = hirelingBody(s);
  return !s.end && !b.dead && b.down && !b.cold && b.rest === 0;
}

/**
 * Is the hireling in something that wants turns to pass: an action under way (down but awake, a binding or a crawl
 * too), an order, or out cold (the turns pass until they come round or don't)?
 */
export function hirelingBusy(s: GameState): boolean {
  const b = hirelingBody(s);
  return !s.end && !b.dead && (b.cold || b.rest > 0 || b.order !== null);
}

/**
 * A command for body `b`: the reason it can't be done now (a text key), or null; and if `apply`, done. Nothing
 * changes when it is refused or when `apply` is false.
 */
export function act(s: GameState, b: Body, cmd: Command, apply: boolean): string | null {
  if (s.end) return 'fight.refuse.ended';
  const packing = skillOf(s, b.id, 'packing');
  if (cmd.c === 'stop') {
    if (!b.order && !b.task) return 'flames.refuse.noOrder';
    if (apply) {
      b.order = null;
      if (b.task) {
        b.task = null;
        b.rest = 0;
      }
    }
    return null;
  }
  // Saying no takes no hands: it can be said while busy, or down.
  if (cmd.c === 'refuse') return b.dead ? 'flames.refuse.down' : partyCommand(s, b, cmd, apply);
  // Down, only what a body can do lying there, and that only awake.
  if (b.dead || (b.down && cmd.c !== 'bind' && cmd.c !== 'crawl' && cmd.c !== 'leave')) return 'flames.refuse.down';
  if (b.cold) return 'fight.refuse.cold';
  if (b.rest > 0) return 'flames.refuse.busy';
  switch (cmd.c) {
    case 'wait':
      if (apply) begin(b, COST.wait);
      return null;
    case 'step':
      if (!canStep(s, b.x, b.y, cmd.dx, cmd.dy)) return 'flames.refuse.blocked';
      if (apply) {
        step(s, b, cmd.dx, cmd.dy, packing);
        b.order = null;
      }
      return null;
    case 'goto': {
      const l = s.level;
      if (cmd.x < 0 || cmd.y < 0 || cmd.x >= l.w || cmd.y >= l.h || (cmd.x === b.x && cmd.y === b.y)) return 'flames.refuse.nowhere';
      if (apply) b.order = { o: 'goto', x: cmd.x, y: cmd.y };
      return null;
    }
    case 'follow': {
      const t = s.bodies[cmd.body];
      if (!t || t.dead || t.id === b.id) return 'flames.refuse.nobody';
      if (apply) b.order = { o: 'follow', body: t.id };
      return null;
    }
    case 'swap': {
      const l = inHand(s, b.id, 0);
      const r = inHand(s, b.id, 1);
      if (!l && !r) return 'flames.refuse.emptyHands';
      if ((l && !handUsable(b, 1)) || (r && !handUsable(b, 0))) return 'flames.refuse.noFreeHand';
      if (apply) {
        if (l) l.at = { on: 'hand', body: b.id, hand: 1 };
        if (r) r.at = { on: 'hand', body: b.id, hand: 0 };
        begin(b, COST.swap);
      }
      return null;
    }
    case 'drop': {
      if (!inHand(s, b.id, cmd.hand)) return 'flames.refuse.emptyHand';
      if (apply) {
        dropFromHand(s, b, cmd.hand);
        begin(b, COST.drop);
      }
      return null;
    }
    case 'take': {
      const it = s.items[cmd.item];
      if (!it || it.at.on !== 'floor' || Math.abs(it.at.x - b.x) > 1 || Math.abs(it.at.y - b.y) > 1) return 'flames.refuse.outOfReach';
      const h = freeHand(s, b, ITEMS[it.kind].weight);
      if (h === null) return 'flames.refuse.noFreeHand';
      if (apply) {
        it.at = { on: 'hand', body: b.id, hand: h };
        begin(b, COST.take);
      }
      return null;
    }
    case 'stow': {
      const it = inHand(s, b.id, cmd.hand);
      if (!it) return 'flames.refuse.emptyHand';
      if (it.lit) return 'flames.refuse.stowLit';
      if (apply) {
        if (ITEMS[it.kind].belt && onBelt(s, b.id).length < BELT_HOLDS) {
          it.at = { on: 'belt', body: b.id };
          begin(b, COST.stowBelt);
        } else {
          it.at = { on: 'pack', body: b.id };
          begin(b, COST.stowPack);
        }
      }
      return null;
    }
    case 'draw': {
      const it = s.items[cmd.item];
      if (!it || (it.at.on !== 'belt' && it.at.on !== 'pack') || it.at.body !== b.id) return 'flames.refuse.notCarried';
      const h = freeHand(s, b, ITEMS[it.kind].weight);
      if (h === null) return 'flames.refuse.noFreeHand';
      if (apply) {
        const fromPack = it.at.on === 'pack';
        it.at = { on: 'hand', body: b.id, hand: h };
        begin(b, fromPack ? Math.max(1, COST.drawPack - packing) : COST.drawBelt);
      }
      return null;
    }
    case 'light': {
      const next = lightPlan(s, b);
      if (typeof next === 'string') return next;
      const why = act(s, b, next, false);
      if (why) return why;
      if (apply) {
        b.order = { o: 'light' };
        act(s, b, next, true);
      }
      return null;
    }
    case 'stab':
      return stab(s, b, cmd.body, apply);
    case 'bind':
      return bind(s, b, cmd.body, apply);
    case 'crawl':
      if (!b.down) return 'fight.refuse.notDown';
      if (!canStep(s, b.x, b.y, cmd.dx, cmd.dy)) return 'flames.refuse.blocked';
      if (apply) {
        // As a step is taken (sim/walk.ts `step`), but lying down: over anyone, changing places with no one.
        b.px = b.x;
        b.py = b.y;
        b.x += cmd.dx;
        b.y += cmd.dy;
        b.fx = cmd.dx;
        b.fy = cmd.dy;
        begin(b, COST.crawl);
        b.moved = s.turn;
        b.stride = b.rest;
      }
      return null;
    case 'leave':
      if (b.x !== s.level.mouth.x || b.y !== s.level.mouth.y) return 'fight.refuse.notMouth';
      if (apply) leave(s);
      return null;
    case 'followParty':
    case 'obey':
      return partyCommand(s, b, cmd, apply);
    default:
      return flameCommand(s, b, cmd, apply);
  }
}

/** Apply a command between turns. False: refused, nothing changed. */
export function applyCommand(s: GameState, cmd: Command): boolean {
  return act(s, hirelingBody(s), cmd, true) === null;
}

/** Would the hireling take this command now? Null if so; else the text key of why not. Changes nothing. */
export function refusal(s: GameState, cmd: Command): string | null {
  return act(s, hirelingBody(s), cmd, false);
}

/** Play a body's light order on by its next step, or end it, saying why, when that step can't be taken. */
export function playLight(s: GameState, b: Body): void {
  if (b.order?.o !== 'light' || b.rest > 0 || b.down || b.dead) return;
  const next = lightPlan(s, b);
  const why = typeof next === 'string' ? next : act(s, b, next, true);
  if (why === null) return;
  b.order = null;
  s.events.push({ kind: 'stopped', body: b.id, why });
}

/** The items in the pack and on the belt, for the screens (in id order). */
export function carried(s: GameState): { belt: number[]; pack: number[] } {
  const b = hirelingBody(s);
  return { belt: onBelt(s, b.id).map((i) => i.id), pack: inPack(s, b.id).map((i) => i.id) };
}
