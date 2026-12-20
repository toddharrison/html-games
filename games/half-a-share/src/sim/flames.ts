// Flames (SPEC 9.1, 9.2, 5.1, 6.3, 6.5, 8.7): every torch, lantern, and candle is a thing with a life that burns down
// each turn wherever it is, held at a height, a lantern hooded and trimmed, lit from another or struck from flint,
// put out and kept, filled, hung on the belt's hook, set down and left. The draught burns a torch faster and can blow
// a candle out; water puts out a torch or a candle set down in it; the last stretch gutters and is told once; going
// out is told with its cause. Each turn the crystal drinks the flames' light and gives it back, and a body in the dark
// grows afraid. Rules work for any body; the commands are the hireling's (sim/commands.ts). Numbers: content/flames.ts.

import { addDirect, type LightField } from '@html-games/light';
import { KINDS } from '../content/deep.ts';
import { FEAR } from '../content/body.ts';
import { DRAW } from '../content/draw.ts';
import { BURN, CRYSTAL, DARK, DRAUGHT, FLAME_COST, FLAME_SKILL, FUEL, LIGHT_FIRST, STRIKE, WICK, type Wick } from '../content/flames.ts';
import { SEE } from '../content/light.ts';
import { ITEMS } from '../content/items.ts';
import { nextInt } from '@html-games/core';
import { begin, type Body, fearShown, freeHand, frighten, handUsable, inHand, type Item } from './body.ts';
import type { Command } from './commands.ts';
import { creatureOf } from './creatures.ts';
import { lightGrid } from './deep/light.ts';
import { draughtAt } from './draught.ts';
import { skillOf } from './hireling.ts';
import { fieldOf, flameOf, type FlameName, flames, stretchOf } from './light.ts';
import type { GameState, OutCause } from './state.ts';

// ---- Reading a flame ----

/** Who holds an item in a hand or on the hook, or null. */
export function holderOf(s: GameState, it: Item): Body | null {
  return it.at.on === 'hand' || it.at.on === 'hook' ? s.bodies[it.at.body]! : null;
}

/** Can a body reach it: in its hand or on its hook, or on the floor where it stands or a step away. */
export function reachable(b: Body, it: Item): boolean {
  if (it.at.on === 'floor') return Math.abs(it.at.x - b.x) <= 1 && Math.abs(it.at.y - b.y) <= 1;
  return (it.at.on === 'hand' || it.at.on === 'hook') && it.at.body === b.id;
}

/** A flame's full life, or a flask's (in `BURN` units); null for anything else. */
export function fullOf(it: Item): number | null {
  return it.kind in FUEL ? FUEL[it.kind as keyof typeof FUEL] * BURN : null;
}

/** Spent: a torch or candle burnt to nothing (a lantern with no oil is empty, not spent). */
export function spent(it: Item): boolean {
  const k = flameOf(it);
  return k !== null && k !== 'lantern' && (it.life ?? 0) <= 0;
}

/** What a body's fuel is, in the pack and on the belt: unlit torches and candles with life in them, flasks with oil. */
export function fuelOf(s: GameState, body: number): { torches: number; candles: number; flasks: number } {
  const out = { torches: 0, candles: 0, flasks: 0 };
  for (const it of s.items) {
    if ((it.at.on !== 'belt' && it.at.on !== 'pack') || it.at.body !== body || (it.life ?? 0) <= 0) continue;
    if (it.kind === 'torch') out.torches++;
    else if (it.kind === 'candle') out.candles++;
    else if (it.kind === 'oil') out.flasks++;
  }
  return out;
}

/** Fuel burned a turn (`BURN` units): a lantern by its wick, a torch faster in a draught, and less in a trained hand. */
export function burnPerTurn(kind: FlameName, wick: Wick, draught: number, skill: number): number {
  let rate = kind === 'lantern' ? WICK[wick].burn : BURN;
  if (kind === 'torch' && draught > 0) rate += Math.floor((rate * draught * DRAUGHT.torchBurns * (100 - FLAME_SKILL.draught * skill)) / 1000000);
  return Math.floor((rate * (100 - FLAME_SKILL.life * skill)) / 100);
}

/** A candle's chance, per thousand, of going out this turn in the draught where it is (0 below `DRAUGHT.strong`). */
export function blowChance(strength: number, onFloor: boolean, skill: number): number {
  if (strength < DRAUGHT.strong) return 0;
  const c = Math.floor(((strength - DRAUGHT.strong + 10) * DRAUGHT.blowPer * (100 - FLAME_SKILL.draught * skill)) / 100);
  return onFloor ? Math.floor(c / DRAUGHT.floorShelter) : c;
}

/** Flint carried, on the belt or in the pack. */
function hasFlint(s: GameState, b: Body): boolean {
  return s.items.some((it) => it.kind === 'flint' && (it.at.on === 'belt' || it.at.on === 'pack') && it.at.body === b.id);
}

/** A flask with oil in it that the body carries (hand, belt, pack), or null. */
function flaskOf(s: GameState, b: Body): Item | null {
  return s.items.find((it) => it.kind === 'oil' && it.at.on !== 'floor' && it.at.body === b.id && (it.life ?? 0) > 0) ?? null;
}

// ---- Going out, guttering, lighting ----

/** A flame goes out, for a cause: told, and (but by a hand) its holder's order stopped. It keeps the life it has; a shrunk one is whole when lit again. */
export function out(s: GameState, it: Item, cause: OutCause): void {
  const kind = flameOf(it)!;
  const holder = holderOf(s, it);
  it.lit = false;
  delete it.shrunk;
  delete it.taken;
  s.events.push({ kind: 'out', item: it.id, body: holder?.id ?? null, cause, why: `flames.out.${cause}.${kind}` });
  // Spent, blown out, or drowned stops what its holder was doing; put out by hand, they meant it.
  if (holder && cause !== 'hand') holder.order = null;
}

/** Light an item: it burns from now. */
function kindle(s: GameState, b: Body, it: Item): void {
  it.lit = true;
  s.events.push({ kind: 'lit', item: it.id, body: b.id, why: `flames.lit.${flameOf(it)!}` });
}

/** End a body's light order, saying why. */
function stopLighting(s: GameState, b: Body, why: string): void {
  if (b.order?.o !== 'light') return;
  b.order = null;
  s.events.push({ kind: 'stopped', body: b.id, why });
}

// ---- The turn ----

/**
 * Every flame's turn, in id order: one set down in water goes out (a lantern's glass keeps it); a candle in a strong
 * draught may be blown out (held more often than set down); then it burns, by its wick, the draught, and the hand
 * that holds it. At its end it goes out, spent; on entering its last stretch it gutters, told once. Either stops its
 * holder's standing order. One shrunk by a take (sim/draw.ts) comes back by `DRAW.back` a turn, left alone: not on
 * the turn after one it was taken from.
 */
export function tickFlames(s: GameState): void {
  for (const it of s.items) {
    const kind = flameOf(it);
    if (!it.lit || !kind || !it.trim) continue;
    const holder = holderOf(s, it);
    const onFloor = it.at.on === 'floor';
    const x = holder ? holder.x : (it.at as { x: number }).x;
    const y = holder ? holder.y : (it.at as { y: number }).y;
    if (onFloor && kind !== 'lantern' && KINDS[s.level.kind[y * s.level.w + x]!]!.water > 0) {
      out(s, it, 'drowned');
      continue;
    }
    const skill = holder ? skillOf(s, holder.id, 'flame') : 0;
    const air = draughtAt(s, x, y).strength;
    if (kind === 'candle') {
      const chance = blowChance(air, onFloor, skill);
      if (chance > 0 && nextInt(s.rng.flames, 1000) < chance) {
        out(s, it, 'blown');
        continue;
      }
    }
    it.life = Math.max(0, (it.life ?? 0) - burnPerTurn(kind, it.trim.wick, air, skill));
    if (it.life === 0) {
      out(s, it, 'spent');
      continue;
    }
    if (it.shrunk !== undefined && (it.taken ?? -1) < s.turn - 1) {
      it.shrunk -= DRAW.back;
      if (it.shrunk <= 0) {
        delete it.shrunk;
        delete it.taken;
      }
    }
    if (!it.trim.told && it.life < stretchOf(kind)) {
      it.trim.told = true;
      s.events.push({ kind: 'gutter', item: it.id, body: holder?.id ?? null, why: `flames.gutter.${kind}` });
      if (holder) holder.order = null;
    }
  }
}

/**
 * The light's turn, once the flames have burned: the crystal takes in a share of the flames' light falling before
 * it and gives some back; then each body in the dark (the light on its tile under `SEE`) is frightened, sharply when
 * the light has just gone and a little each turn after, never past shaking by the dark alone, and its fear doesn't
 * pass there (a creature has no fear of the dark). The field it worked out is returned, for the creatures and the
 * party to move by.
 */
export function tickLight(s: GameState): LightField {
  const l = s.level;
  const front = l.crystalFront;
  const near = flames(s).filter((f) => (f.x - front.x) * (f.x - front.x) + (f.y - front.y) * (f.y - front.y) < f.radius * f.radius);
  let given = 0;
  if (near.length > 0) {
    const into = new Int32Array(l.w * l.h);
    const grid = lightGrid(l);
    for (const f of near) addDirect(grid, f, into);
    given = into[front.y * l.w + front.x]!;
  }
  s.crystal = Math.max(0, Math.min(CRYSTAL.most, s.crystal + Math.floor((given * CRYSTAL.drink) / 100) - CRYSTAL.fade));
  const field = fieldOf(s);
  for (const b of s.bodies) {
    if (b.dead || creatureOf(s, b.id)) continue;
    const dark = field.total[b.y * l.w + b.x]! < SEE;
    if (dark) {
      const before = b.fear;
      frighten(s, b, b.inDark ? DARK.creep : DARK.fright);
      b.fear = Math.max(before, Math.min(b.fear, FEAR.shaking));
    }
    b.inDark = dark;
  }
  return field;
}

/** A body's action done: what it was for lands now (lit, struck, filled), if it still can. */
export function finishTask(s: GameState, b: Body): void {
  const t = b.task;
  if (!t || t.t === 'bind' || b.rest > 0) return;
  b.task = null;
  const it = s.items[t.item]!;
  const mine = (it.at.on === 'hand' || it.at.on === 'hook') && it.at.body === b.id;
  if (t.t === 'fill') {
    const flask = flaskOf(s, b);
    if (!mine || it.lit || !flask) return;
    const pour = Math.min(fullOf(it)! - (it.life ?? 0), flask.life!);
    it.life = (it.life ?? 0) + pour;
    flask.life = flask.life! - pour;
    if (it.life >= stretchOf('lantern')) it.trim!.told = false;
    return;
  }
  const from = t.t === 'light' ? s.items[t.from]! : null;
  if (!mine || it.lit || (it.life ?? 0) <= 0 || (from && (!from.lit || !reachable(b, from)))) {
    stopLighting(s, b, 'flames.refuse.noFlame');
    return;
  }
  kindle(s, b, it);
  stopLighting(s, b, 'flames.stop.lit');
}

// ---- Commands ----

type FlameCommand = Extract<Command, { c: 'raise' | 'lower' | 'hood' | 'wick' | 'lightFrom' | 'strike' | 'putOut' | 'fill' | 'hang' | 'unhang' }>;

const HEIGHTS = ['low', 'carried', 'high'] as const;

/** Is an item a flame the body holds in a hand (or, `hook`, on its hook)? The reason not, or null. */
function heldFlame(b: Body, it: Item | undefined, hook: boolean): string | null {
  if (!it || !it.trim) return 'flames.refuse.noFlameThere';
  const mine = (it.at.on === 'hand' || (hook && it.at.on === 'hook')) && it.at.body === b.id;
  return mine ? null : 'flames.refuse.notHeld';
}

/** Can it be lit: not burning, and with life (a lantern, oil) in it? The reason not, or null. */
function lightable(it: Item): string | null {
  if (it.lit) return 'flames.refuse.alreadyLit';
  if ((it.life ?? 0) <= 0) return it.kind === 'lantern' ? 'flames.refuse.empty' : 'flames.refuse.spent';
  return null;
}

/**
 * A flame command for body `b`: the reason it can't be done now (a text key), or null; and if `apply`, done (the
 * action begun, its turns to come). The body can act (sim/commands.ts checked).
 */
export function flameCommand(s: GameState, b: Body, cmd: FlameCommand, apply: boolean): string | null {
  if (cmd.c === 'unhang') {
    const it = s.items.find((i) => i.at.on === 'hook' && i.at.body === b.id);
    if (!it) return 'flames.refuse.hookEmpty';
    const h = freeHand(s, b, ITEMS[it.kind].weight);
    if (h === null) return 'flames.refuse.noFreeHand';
    if (apply) {
      it.at = { on: 'hand', body: b.id, hand: h };
      begin(b, FLAME_COST.unhang);
    }
    return null;
  }
  const it = s.items[cmd.item];
  switch (cmd.c) {
    case 'raise':
    case 'lower': {
      const why = heldFlame(b, it, false);
      if (why) return why;
      const k = HEIGHTS.indexOf(it!.trim!.height) + (cmd.c === 'raise' ? 1 : -1);
      if (k < 0) return 'flames.refuse.lowest';
      if (k >= HEIGHTS.length) return 'flames.refuse.highest';
      if (apply) {
        it!.trim!.height = HEIGHTS[k]!;
        begin(b, FLAME_COST.height);
      }
      return null;
    }
    case 'hood':
    case 'wick': {
      const why = heldFlame(b, it, true);
      if (why) return why;
      if (it!.kind !== 'lantern') return 'flames.refuse.notLantern';
      if (cmd.c === 'hood' ? it!.trim!.hood === cmd.hood : it!.trim!.wick === cmd.wick) return 'flames.refuse.already';
      if (apply) {
        if (cmd.c === 'hood') it!.trim!.hood = cmd.hood;
        else it!.trim!.wick = cmd.wick;
        begin(b, cmd.c === 'hood' ? FLAME_COST.hood : FLAME_COST.wick);
      }
      return null;
    }
    case 'lightFrom': {
      const why = heldFlame(b, it, true) ?? lightable(it!);
      if (why) return why;
      const from = s.items[cmd.from];
      if (!from || from === it || !from.lit || !reachable(b, from)) return 'flames.refuse.noFlame';
      if (apply) {
        begin(b, FLAME_COST.lightFrom);
        b.task = { t: 'light', item: it!.id, from: from.id };
      }
      return null;
    }
    case 'strike': {
      const why = heldFlame(b, it, false) ?? lightable(it!);
      if (why) return why;
      const other = (it!.at as { hand: 0 | 1 }).hand === 0 ? 1 : 0;
      if (inHand(s, b.id, other) || !handUsable(b, other)) return 'flames.refuse.noFreeHand';
      if (!hasFlint(s, b)) return 'flames.refuse.noFlint';
      if (apply) {
        const rolled = STRIKE.least + nextInt(s.rng.flames, STRIKE.spread) - FLAME_SKILL.strike * skillOf(s, b.id, 'flame');
        begin(b, Math.max(STRIKE.fastest, rolled) + (fearShown(b) >= 2 ? STRIKE.shaking : 0));
        b.task = { t: 'strike', item: it!.id };
      }
      return null;
    }
    case 'putOut': {
      if (!it || !it.trim) return 'flames.refuse.noFlameThere';
      if (!it.lit) return 'flames.refuse.notLit';
      if (!reachable(b, it)) return 'flames.refuse.outOfReach';
      if (apply) {
        out(s, it, 'hand');
        begin(b, FLAME_COST.putOut);
      }
      return null;
    }
    case 'fill': {
      const why = heldFlame(b, it, true);
      if (why) return why;
      if (it!.kind !== 'lantern') return 'flames.refuse.notLantern';
      if (it!.lit) return 'flames.refuse.putOutFirst';
      if ((it!.life ?? 0) >= fullOf(it!)!) return 'flames.refuse.full';
      if (!flaskOf(s, b)) return 'flames.refuse.noOil';
      if (apply) {
        begin(b, FLAME_COST.fill);
        b.task = { t: 'fill', item: it!.id };
      }
      return null;
    }
    case 'hang': {
      const why = heldFlame(b, it, false);
      if (why) return why;
      if (it!.kind !== 'lantern') return 'flames.refuse.notLantern';
      if (s.items.some((i) => i.at.on === 'hook' && i.at.body === b.id)) return 'flames.refuse.hookFull';
      if (apply) {
        it!.at = { on: 'hook', body: b.id };
        begin(b, FLAME_COST.hang);
      }
      return null;
    }
  }
}

// ---- The light order (L) ----

/** The burning flame a body could light another from: the other hand, the hook, or the floor within reach. */
function sourceFor(s: GameState, b: Body, not: Item): Item | null {
  const order = (it: Item) => (it.at.on === 'hand' ? 0 : it.at.on === 'hook' ? 1 : 2);
  let best: Item | null = null;
  for (const it of s.items) if (it !== not && it.lit && it.trim && reachable(b, it) && (!best || order(it) < order(best))) best = it;
  return best;
}

/**
 * The next thing to do to get another light going (SPEC 12.6, L): a command, or the reason there is none (a text
 * key). With an unlit flame in hand: light it from a burning one in reach; with none, strike, first emptying the
 * other hand (a spent stub dropped, anything else put away). With none in hand: make a hand free the same way, then
 * get one out (the hook, the belt, the pack; a torch before a lantern before a candle). Each is its own action.
 */
export function lightPlan(s: GameState, b: Body): Command | string {
  const hands = [inHand(s, b.id, 0), inHand(s, b.id, 1)] as const;
  /** Empty a hand that holds nothing burning: drop a spent stub, put anything else away. */
  const clear = (h: 0 | 1): Command => (spent(hands[h]!) ? { c: 'drop', hand: h } : { c: 'stow', hand: h });
  const target = hands.find((it) => it && it.trim && lightable(it) === null) ?? null;
  if (target) {
    const from = sourceFor(s, b, target);
    if (from) return { c: 'lightFrom', item: target.id, from: from.id };
    if (!hasFlint(s, b)) return 'flames.refuse.noFlint';
    const other = hands[0] === target ? 1 : 0;
    if (hands[other]) return clear(other);
    if (!handUsable(b, other)) return 'flames.refuse.noFreeHand';
    return { c: 'strike', item: target.id };
  }
  let pick: Item | null = null;
  const where = (it: Item) => (it.at.on === 'hook' ? 0 : it.at.on === 'belt' ? 1 : 2);
  for (const it of s.items) {
    const k = flameOf(it);
    if (!k || it.at.on === 'floor' || it.at.on === 'hand' || it.at.body !== b.id || lightable(it) !== null) continue;
    const rank = (i: Item) => LIGHT_FIRST.indexOf(flameOf(i)!) * 3 + where(i);
    if (!pick || rank(it) < rank(pick)) pick = it;
  }
  if (!pick) return 'flames.refuse.nothingToLight';
  if (!sourceFor(s, b, pick) && !hasFlint(s, b)) return 'flames.refuse.noFlint';
  if (freeHand(s, b, ITEMS[pick.kind].weight) === null) {
    for (const h of [1, 0] as const) if (hands[h] && !hands[h].lit) return clear(h);
    return 'flames.refuse.noFreeHand';
  }
  return pick.at.on === 'hook' ? { c: 'unhang' } : { c: 'draw', item: pick.id };
}
