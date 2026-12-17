// Commands (SPEC 13.4): the only way anything outside the sim changes the game. Plain data, applied between turns;
// one that can't be carried out is refused, changes nothing, and isn't recorded. In running time a turn with no
// command given is a wait, so the two ways of playing are one sim (SPEC 5.2). Each is the hireling's: an action
// begins now and takes its turns (SPEC 5.1); while one is under way, anything but `stop` is refused.

import { BELT_HOLDS, ITEMS } from '../content/items.ts';
import { COST, WEAK_HOLDS } from '../content/body.ts';
import { begin, type Body, handUsable, handWeak, inHand, inPack, onBelt } from './body.ts';
import { hirelingBody } from './hireling.ts';
import type { GameState } from './state.ts';
import { step } from './walk.ts';

export type Command =
  /** Let a turn pass. */
  | { c: 'wait' }
  /** One step to a neighbouring tile. */
  | { c: 'step'; dx: number; dy: number }
  /** Walk to a tile, a step a turn, until there or stopped (a click: SPEC 5.2). */
  | { c: 'goto'; x: number; y: number }
  /** Follow a body until stopped (SPEC 5.2). */
  | { c: 'follow'; body: number }
  /** End the standing order. */
  | { c: 'stop' }
  /** Change hands. */
  | { c: 'swap' }
  /** Set what is in a hand down on the floor. */
  | { c: 'drop'; hand: 0 | 1 }
  /** Take up an item from the floor here or a step away, into a free hand. */
  | { c: 'take'; item: number }
  /** Put what is in a hand on the belt (if it goes there and there is room) or in the pack. Never a lit flame. */
  | { c: 'stow'; hand: 0 | 1 }
  /** Take an item from the belt or the pack into a free hand. */
  | { c: 'draw'; item: number };

/** Can the hireling begin an action now? */
export function canAct(s: GameState): boolean {
  const b = hirelingBody(s);
  return !b.dead && !b.down && b.rest === 0;
}

/** Is the hireling doing something that wants turns to pass: an action under way, or an order? */
export function hirelingBusy(s: GameState): boolean {
  const b = hirelingBody(s);
  return !b.dead && !b.down && (b.rest > 0 || b.order !== null);
}

/** A free hand that can hold `weight` grams: the right first (the left holds the light), or null. */
function freeHand(s: GameState, b: Body, weight: number): 0 | 1 | null {
  for (const h of [1, 0] as const) {
    if (inHand(s, b.id, h) || !handUsable(b, h) || (handWeak(b, h) && weight > WEAK_HOLDS)) continue;
    return h;
  }
  return null;
}

/** Apply a command between turns. False: refused, nothing changed. */
export function applyCommand(s: GameState, cmd: Command): boolean {
  const b = hirelingBody(s);
  const packing = s.hireling.skills.packing;
  if (cmd.c === 'stop') {
    if (!b.order) return false;
    b.order = null;
    return true;
  }
  if (!canAct(s)) return false;
  switch (cmd.c) {
    case 'wait':
      begin(b, COST.wait);
      return true;
    case 'step':
      if (!step(s, b, cmd.dx, cmd.dy, packing)) return false;
      b.order = null;
      return true;
    case 'goto': {
      const l = s.level;
      if (cmd.x < 0 || cmd.y < 0 || cmd.x >= l.w || cmd.y >= l.h || (cmd.x === b.x && cmd.y === b.y)) return false;
      b.order = { o: 'goto', x: cmd.x, y: cmd.y };
      return true;
    }
    case 'follow': {
      const t = s.bodies[cmd.body];
      if (!t || t.dead || t.id === b.id) return false;
      b.order = { o: 'follow', body: t.id };
      return true;
    }
    case 'swap': {
      const l = inHand(s, b.id, 0);
      const r = inHand(s, b.id, 1);
      if (!l && !r) return false;
      if ((l && !handUsable(b, 1)) || (r && !handUsable(b, 0))) return false;
      if (l) l.at = { on: 'hand', body: b.id, hand: 1 };
      if (r) r.at = { on: 'hand', body: b.id, hand: 0 };
      begin(b, COST.swap);
      return true;
    }
    case 'drop': {
      const it = inHand(s, b.id, cmd.hand);
      if (!it) return false;
      it.at = { on: 'floor', x: b.x, y: b.y };
      begin(b, COST.drop);
      return true;
    }
    case 'take': {
      const it = s.items[cmd.item];
      if (!it || it.at.on !== 'floor' || Math.abs(it.at.x - b.x) > 1 || Math.abs(it.at.y - b.y) > 1) return false;
      const h = freeHand(s, b, ITEMS[it.kind].weight);
      if (h === null) return false;
      it.at = { on: 'hand', body: b.id, hand: h };
      begin(b, COST.take);
      return true;
    }
    case 'stow': {
      const it = inHand(s, b.id, cmd.hand);
      if (!it || it.lit) return false;
      if (ITEMS[it.kind].belt && onBelt(s, b.id).length < BELT_HOLDS) {
        it.at = { on: 'belt', body: b.id };
        begin(b, COST.stowBelt);
      } else {
        it.at = { on: 'pack', body: b.id };
        begin(b, COST.stowPack);
      }
      return true;
    }
    case 'draw': {
      const it = s.items[cmd.item];
      if (!it || (it.at.on !== 'belt' && it.at.on !== 'pack') || it.at.body !== b.id) return false;
      const h = freeHand(s, b, ITEMS[it.kind].weight);
      if (h === null) return false;
      const fromPack = it.at.on === 'pack';
      it.at = { on: 'hand', body: b.id, hand: h };
      begin(b, fromPack ? Math.max(1, COST.drawPack - packing) : COST.drawBelt);
      return true;
    }
  }
}

/** The items in the pack and on the belt, for the screens (in id order). */
export function carried(s: GameState): { belt: number[]; pack: number[] } {
  const b = hirelingBody(s);
  return { belt: onBelt(s, b.id).map((i) => i.id), pack: inPack(s, b.id).map((i) => i.id) };
}
