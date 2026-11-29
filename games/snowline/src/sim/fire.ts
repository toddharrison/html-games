// Fire (SPEC 8.3): three routes to a first fire (sparks from the dealt spark-stone, embers captured from
// a lightning-struck snag, a bow drill of the dealt drill wood), then a fire's own rules: fuel burning
// down, coals, banking for the night, carrying embers, cooking, boiling, smoking food. Lighting one
// teaches what the dealt tinder does; burning wood teaches what the dealt wood does.

import { STICK_BURN, TINDER_CATCH, TOOL_WORK, WOOD_BURN } from '../content/recipes.ts';
import { WOODS } from '../content/decks.ts';
import { coldGrip } from './cold.ts';
import { FIRE_MSG } from '../content/fireText.ts';
import { itemDef } from '../content/items.ts';
import { who } from '../content/messages.ts';
import { F, T, TERRAIN } from '../content/terrain.ts';
import { type ActionDef, type ItemActionDef, frontTile, receive } from './actionKit.ts';
import { itemName, waterRisk } from './food.ts';
import { count, giveOrDrop, has, slotOf, stashAt, take, takeFromSlot, toHand } from './inventory.ts';
import { fact, knownWith, knowsTechnique, learn, learnTechnique, lookName } from './knowledge.ts';
import { say } from './log.ts';
import { recall, remember } from './memory.ts';
import { chance } from './rng.ts';
import { level, practise } from './skills.ts';
import { burning, fireNear } from './surroundings.ts';
import type { MakePart } from './craft.ts';
import type { Build, Fire, GameState, Item, SimEvent } from './state.ts';
import { technique } from '../content/insights.ts';
import { clue } from './thoughts.ts';
import { clock } from './time.ts';
import { idx, type World } from './world.ts';
import { HOUR, MIN } from '../content/balance.ts';

/** Minutes embers keep alive wrapped in bark. */
const EMBER_LIFE = 240;
/** Minutes glowing coals last once the fuel is gone; banked coals last the night. */
const COALS = 45;
const BANKED = 540;

const xy = (t: number) => ({ x: t % 256, y: Math.floor(t / 256) });

export function fireAt(s: GameState, tile: number): Fire | null {
  const { x, y } = xy(tile);
  return s.fires.find((f) => f.x === x && f.y === y) ?? null;
}

/** The steel tool carried, or null. */
export function steelTool(s: GameState): string | null {
  for (const k of ['hatchet', 'knife', 'multitool']) if (has(s, k)) return k;
  return null;
}

/**
 * Why a fire can't be laid on this tile, in a few words, or null if it can (SPEC 8.3). The Make panel's
 * placing shows the reason; the survivor stands beside the spot to lay it, never on it.
 */
export function fireSiteProblem(s: GameState, w: World, tile: number): string | null {
  // A ring already there (a fire that went out): lay it again.
  if (layAt(s, tile)) return null;
  const t = w.terrain[tile]!;
  if (TERRAIN[t]!.water) return 'not on the water';
  if (!TERRAIN[t]!.passable) return "can't get there";
  if (t === T.snow) return 'not on snow';
  if (t === T.scree) return 'too loose and stony';
  if (w.feature[tile] !== F.none) return "something's in the way";
  const { x, y } = xy(tile);
  if (fireAt(s, tile)) return "there's a fire there";
  if (s.builds.some((b) => b.x === x && b.y === y)) return "there's something there";
  if (s.stashes.some((st) => st.x === x && st.y === y && st.items.length)) return 'things are lying there';
  if (!s.dev?.free && ringStones(s) < RING_STONES) return `needs ${RING_STONES} stones for the ring`;
  return null;
}

/**
 * Stones a fire's ring takes (2026-11-28, the user: "maybe you have to lay the fire ring stones first?", then
 * chose carried stones). The ring stays when the fire is out, to be laid again.
 */
export const RING_STONES = 4;

/** Carried stones that can go in a ring: any but a piece of one known to spark (that's for lighting). */
export function ringStones(s: GameState): number {
  return s.inventory.filter((it) => it.k === 'stone' && !sparkPiece(s, it)).reduce((n, it) => n + it.n, 0);
}

/** Plain stones (no spark-stone) lying at the survivor's feet: they'd be picked up for a ring (the Make page counts them). */
const plainAtFeet = (s: GameState) => (stashAt(s, s.player.x, s.player.y)?.items ?? []).filter((it) => it.k === 'stone' && !sparkPiece(s, it)).reduce((n, it) => n + it.n, 0);

const sparkPiece = (s: GameState, it: Item) => it.d !== undefined && fact(s, 'stone', it.d)?.value === 'sparks';

/** Take the ring's stones from the pockets: plain stones first, never a spark-stone. */
function takeRingStones(s: GameState): void {
  let left = RING_STONES;
  const slots = s.inventory.filter((it) => it.k === 'stone' && !sparkPiece(s, it)).sort((a, b) => (a.d === undefined ? 0 : 1) - (b.d === undefined ? 0 : 1));
  for (const it of slots) {
    const n = Math.min(left, it.n);
    take(s, 'stone', n, it.d);
    left -= n;
    if (!left) return;
  }
}

/** A fire laid but not lit (SPEC 8.3): a ring of stones that tinder, kindling, and wood are put into. */
const LAY = 'fire-lay';
/** Sticks a laid fire needs for kindling. */
export const LAY_STICKS = 2;

export function layAt(s: GameState, tile: number): Build | null {
  const { x, y } = xy(tile);
  return s.builds.find((b) => b.kind === LAY && b.x === x && b.y === y) ?? null;
}

/** What is in a laid fire. */
export function layParts(b: Build): { tinder: Item | null; sticks: number; wood: Item | null } {
  const items = b.items ?? [];
  return {
    tinder: items.find((i) => i.k === 'tinder') ?? null,
    sticks: items.filter((i) => i.k === 'stick').reduce((n, i) => n + i.n, 0),
    wood: items.find((i) => i.k === 'firewood') ?? null,
  };
}

/** Tinder and kindling are in: it can be lit. Wood is better but not needed. */
export function layReady(b: Build): boolean {
  const p = layParts(b);
  return p.tinder !== null && p.sticks >= LAY_STICKS;
}

/** The firewood slot to lay: a wood known to burn long first, then any not known to be poor. */
function bestWood(s: GameState): number {
  let best = -1;
  let score = -1;
  s.inventory.forEach((it, i) => {
    if (it.k !== 'firewood') return;
    const v = fact(s, 'wood', it.d ?? 0)?.value;
    const sc = v === 'long-burning' ? 3 : v === 'quick' || v === 'smoky' ? 1 : 2;
    if (sc > score) {
      score = sc;
      best = i;
    }
  });
  return best;
}

/** The kid knows what tinder is for: from their background, a failure, or a tinder that caught. */
const knowsTinder = (s: GameState) => knowsTechnique(s, 'tinder-nest') || knownWith(s, 'tinder', 'catches') >= 0;

/**
 * A fire's parts as the kid would write them (SPEC 8.2, 8.3): a thing they've found by its look; a thing they
 * know is needed but not which one here with a question mark; and, where they don't know what's needed at
 * all, only what it's for ("something to burn?", "a way to start a fire?"). A discovery is never given away.
 * What lies at the kid's feet counts as had: choosing the fire picks it up (platform/app.ts `takeUpFor`).
 */
export function fireParts(s: GameState): MakePart[] {
  const tinder = knownWith(s, 'tinder', 'catches');
  const wood = knownWith(s, 'wood', 'long-burning');
  const kindling = knowsTechnique(s, 'kindling');
  const parts: MakePart[] = [];
  // Stones for its ring, until there's a ring standing empty to lay again.
  if (!s.builds.some((b) => b.kind === LAY && !b.items?.length)) parts.push({ k: 'stone', n: RING_STONES, have: ringStones(s) + plainAtFeet(s), name: 'stones for a ring' });
  parts.push(
    tinder >= 0
      ? { k: 'tinder', n: 1, have: toHand(s, 'tinder', tinder), name: lookName('tinder', tinder) }
      : knowsTinder(s)
        ? { k: 'tinder', n: 1, have: toHand(s, 'tinder'), name: 'tinder that catches', unknown: true }
        : { k: 'tinder', n: 1, have: toHand(s, 'tinder'), name: 'something dry to get it going', unknown: true },
    kindling
      ? { k: 'stick', n: LAY_STICKS, have: toHand(s, 'stick'), name: 'sticks for kindling' }
      : { k: 'stick', n: LAY_STICKS, have: toHand(s, 'stick'), name: 'something to burn', unknown: true },
  );
  // Wood that keeps it going is something a kid thinks of once they know a fire is built up from small to big.
  if (wood >= 0) parts.push({ k: 'firewood', n: 1, have: toHand(s, 'firewood', wood), name: lookName('wood', wood), optional: true });
  else if (kindling) parts.push({ k: 'firewood', n: 1, have: toHand(s, 'firewood'), name: 'wood that burns well', unknown: true, optional: true });
  parts.push(starter(s));
  return parts;
}

/** The way to light it, as far as the kid knows one: what they carry first, then what they know of. */
function starter(s: GameState): MakePart {
  if (has(s, 'matches')) return { k: 'matches', n: 1, have: count(s, 'matches'), name: 'a match' };
  if (has(s, 'ember-pouch')) return { k: 'ember-pouch', n: 1, have: 1, name: 'embers' };
  if (has(s, 'bow-drill')) return { k: 'bow-drill', n: 1, have: 1, name: 'the bow drill' };
  const stone = knownWith(s, 'stone', 'sparks');
  if (stone >= 0) return { k: 'stone', n: 1, have: count(s, 'stone', stone), name: `a piece of the ${lookName('stone', stone)}` };
  if (knowsTechnique(s, 'sparks')) return { k: 'stone', n: 1, have: 0, name: 'a rock that sparks on steel', unknown: true };
  return { k: 'stone', n: 1, have: 0, name: 'a way to start a fire', unknown: true };
}

/** What the laid fire still lacks, in the kid's words (none: ''). */
function layLacks(s: GameState, b: Build): string {
  const p = layParts(b);
  const lack: string[] = [];
  if (!p.tinder) lack.push(knowsTinder(s) ? 'tinder' : 'something dry to get it going');
  if (p.sticks < LAY_STICKS) lack.push(!knowsTechnique(s, 'kindling') ? 'something to burn' : LAY_STICKS - p.sticks === 1 ? 'one more stick' : 'a couple of sticks');
  return lack.join(' and ');
}

/** Put what's carried into the laid fire: tinder, kindling, a piece of wood. Returns what went in. */
function layIn(s: GameState, b: Build, ev: SimEvent[]): string[] {
  const p = layParts(b);
  b.items ??= [];
  const put: string[] = [];
  if (!p.tinder) {
    const slot = bestTinder(s);
    if (slot >= 0) {
      const d = s.inventory[slot]!.d;
      takeFromSlot(s, slot, 1);
      b.items.push({ k: 'tinder', n: 1, ...(d !== undefined ? { d } : {}) });
      put.push(d !== undefined ? `some ${lookName('tinder', d)}` : 'some tinder');
    }
  }
  const sticks = Math.min(LAY_STICKS - p.sticks, count(s, 'stick'));
  if (sticks > 0) {
    take(s, 'stick', sticks);
    const st = b.items.find((i) => i.k === 'stick');
    if (st) st.n += sticks;
    else b.items.push({ k: 'stick', n: sticks });
    put.push(sticks === 1 ? 'a stick' : `${sticks} sticks`);
  }
  if (!p.wood) {
    const slot = bestWood(s);
    if (slot >= 0) {
      const d = s.inventory[slot]!.d ?? 0;
      takeFromSlot(s, slot, 1);
      b.items.push({ k: 'firewood', n: 1, d });
      put.push(`a piece of ${lookName('wood', d)}`);
    }
  }
  if (put.length) say(s, FIRE_MSG.laid(who(s.protagonist), put, layReady(b)), ev);
  return put;
}

/** Something to put into the laid fire is carried: tinder or sticks it lacks, or wood if it has none. */
function canLayIn(s: GameState, b: Build): boolean {
  const p = layParts(b);
  return (!p.tinder && bestTinder(s) >= 0) || (p.sticks < LAY_STICKS && has(s, 'stick')) || (!p.wood && has(s, 'firewood'));
}

/** The tinder slot to use: the one most likely to catch, as far as the survivor knows. */
function bestTinder(s: GameState): number {
  let best = -1;
  let score = -1;
  s.inventory.forEach((it, i) => {
    if (it.k !== 'tinder' || it.d === undefined) return;
    const f = fact(s, 'tinder', it.d);
    const sc = !f ? 1 : f.value === 'catches' ? 3 : f.value === 'slow' ? 2 : f.value === 'fails' ? 0 : 1;
    if (sc > score) {
      score = sc;
      best = i;
    }
  });
  return best;
}

/** A known spark-stone that the survivor carries, or -1. */
function sparkStone(s: GameState): number {
  return s.inventory.find((it) => it.k === 'stone' && sparkPiece(s, it))?.d ?? -1;
}

type Method = 'sparks' | 'embers' | 'drill' | 'match';

const METHODS: readonly Method[] = ['match', 'embers', 'sparks', 'drill'];

/**
 * The survivor knows of this way to light a fire, so the laid fire offers it (greyed until it can be done).
 * Sparks off steel are a discovery (striking a rock), unless the kid's background taught them.
 */
function knowsOf(s: GameState, m: Method): boolean {
  if (m === 'sparks') return steelTool(s) !== null && (knowsTechnique(s, 'sparks') || sparkStone(s) >= 0);
  if (m === 'embers') return has(s, 'ember-pouch');
  if (m === 'drill') return has(s, 'bow-drill') || knowsTechnique(s, 'bow-drill');
  return has(s, 'matches');
}

/** Why this laid fire can't be lit this way yet, as the kid would put it, or null if it can. It can be tried with anything in it. */
function lightProblem(s: GameState, b: Build, m: Method): string | null {
  if (!b.items?.length) return 'nothing in it yet';
  if (m === 'sparks') {
    if (sparkStone(s) >= 0) return null;
    const known = knownWith(s, 'stone', 'sparks');
    if (known >= 0) return `need a piece of the ${lookName('stone', known)}`;
    return 'need a rock that sparks on steel';
  }
  if (m === 'drill' && !has(s, 'bow-drill')) return 'need a bow drill';
  return null;
}

/** Try to light a fire on `tile` (SPEC 8.3). A skill check that gets easier with practice. */
function light(s: GameState, _w: World, tile: number, m: Method, ev: SimEvent[]): void {
  const wh = who(s.protagonist);
  const lay = layAt(s, tile);
  if (!lay || lightProblem(s, lay, m)) return;
  const parts = layParts(lay);
  if (m === 'drill' && !drillWorks(s, ev)) return;
  if (m === 'embers') take(s, 'ember-pouch', 1);
  if (m === 'match') take(s, 'matches', 1);
  practise(s, 'firecraft', 1.5);
  if (!parts.tinder) {
    // Sticks and wood alone won't take a spark or a match: it needs something finer first.
    remember(s, 'fire-fails');
    say(s, FIRE_MSG.noTinder(wh, m === 'sparks'), ev);
    clue(s, 'noTinder', ev);
    learnTechnique(s, 'tinder-nest', technique('tinder-nest').learned, ev);
    return;
  }
  const tinder = parts.tinder.d ?? 0;
  const outcome = s.rules.tinders[tinder]!;
  let p = TINDER_CATCH[outcome]!;
  if (m === 'sparks') p *= TOOL_WORK[steelTool(s) ?? 'multitool']!.sparks;
  if (m === 'embers') p = Math.min(0.95, p * 1.4 + 0.2);
  if (m === 'match') p = Math.min(0.97, p * 1.5 + 0.3);
  if (outcome !== 'fails') p += 0.07 * level(s, 'firecraft') + (knowsTechnique(s, 'tinder-nest') ? 0.15 : 0);
  // Shaking hands, numb fingers: the colder the kid, the harder it is to make it catch (sim/cold.ts).
  const grip = coldGrip(s);
  p *= (1 - grip.hypothermia * 0.45) * (1 - grip.hands * 0.35);
  // The tinder burns away either way: a failed try needs more put in.
  lay.items = (lay.items ?? []).filter((i) => i !== parts.tinder);
  if (!chance(s.rng['skill-checks'], Math.min(0.95, p))) {
    remember(s, 'fire-fails');
    const n = remember(s, `tinder-fail:${tinder}`);
    say(s, FIRE_MSG.wouldNotCatch(wh, lookName('tinder', tinder)), ev);
    if (grip.hypothermia > 0.4 || grip.hands > 0.35) s.memory['cold-pend:numb'] = 1;
    if (outcome === 'fails' && n >= 2) learn(s, 'tinder', tinder, 'known', 'fails', 'it would never catch', ev);
    else if (n >= 2 && !fact(s, 'tinder', tinder)) learn(s, 'tinder', tinder, 'suspected', 'fails', 'it would not catch', ev);
    catchClue(s, tinder, outcome, m, ev);
    return;
  }
  if (parts.sticks < LAY_STICKS) {
    // It caught, flared, and was gone: nothing small enough to catch from it.
    remember(s, 'fire-fails');
    learn(s, 'tinder', tinder, 'known', outcome, 'it caught', ev);
    say(s, FIRE_MSG.flaredOut(wh, lookName('tinder', tinder)), ev);
    clue(s, 'flaredOut', ev);
    learnTechnique(s, 'kindling', technique('kindling').learned, ev);
    return;
  }
  const wood = parts.wood ? (parts.wood.d ?? 0) : -1;
  const fuel = parts.sticks * STICK_BURN + (wood >= 0 ? WOOD_BURN[s.rules.woods[wood]!]! : 0);
  s.builds = s.builds.filter((b) => b !== lay);
  const { x, y } = xy(tile);
  s.fires.push({ x, y, fuel, coals: 0, banked: false, smoke: 0, signal: false });
  s.fires.sort((a, b) => a.y - b.y || a.x - b.x);
  const first = !s.memory['fires-lit'];
  remember(s, 'fires-lit');
  learn(s, 'tinder', tinder, 'known', outcome, 'it caught', ev);
  learnTechnique(s, 'kindling', technique('kindling').learned, ev);
  if (m === 'drill') learn(s, 'wood', s.inventory.find((i) => i.k === 'bow-drill')?.d ?? 0, 'known', 'drill', 'the bow drill made a coal', ev);
  say(s, first ? FIRE_MSG.firstFire(wh) : FIRE_MSG.lit(wh, outcome === 'slow'), ev);
  s.vitals.morale = Math.min(100, s.vitals.morale + (first ? 20 : 4));
  ev.push({ type: 'fire-lit', x, y });
  if (wood >= 0) burnWood(s, wood);
}

// ---- Free builds (the dev panel's `debug-free`): a fire laid and lit from nothing ----

const free = (s: GameState) => !!s.dev?.free;

/** A laid fire filled from nothing: tinder that catches, kindling, and a wood that burns long if the valley has one. */
function layFree(s: GameState, b: Build): void {
  const tinder = Math.max(0, s.rules.tinders.indexOf('catches'));
  const wood = Math.max(0, s.rules.woods.indexOf('long-burning'));
  b.items = [
    { k: 'tinder', n: 1, d: tinder },
    { k: 'stick', n: LAY_STICKS },
    { k: 'firewood', n: 1, d: wood },
  ];
}

/** A laid fire lit from nothing, at once: it catches, whatever is in it, with nothing used and nothing learned. */
function lightFree(s: GameState, tile: number, ev: SimEvent[]): void {
  const lay = layAt(s, tile);
  if (!lay) return;
  const parts = layParts(lay);
  const wood = parts.wood ? (parts.wood.d ?? 0) : -1;
  const fuel = Math.max(LAY_STICKS, parts.sticks) * STICK_BURN + (wood >= 0 ? WOOD_BURN[s.rules.woods[wood]!]! : 0);
  s.builds = s.builds.filter((b) => b !== lay);
  const { x, y } = xy(tile);
  s.fires.push({ x, y, fuel, coals: 0, banked: false, smoke: 0, signal: false });
  s.fires.sort((a, b) => a.y - b.y || a.x - b.x);
  const first = !s.memory['fires-lit'];
  remember(s, 'fires-lit');
  say(s, first ? FIRE_MSG.firstFire(who(s.protagonist)) : FIRE_MSG.lit(who(s.protagonist), false), ev);
  ev.push({ type: 'fire-lit', x, y });
}

/**
 * Tinder that didn't catch: the kid's clue to why (2026-11-27), from what really counted against it, worst
 * first: a tinder that never catches, a spark with no nest to land in (thought through twice, that's the
 * insight: a tinder nest), the multi-tool's thin sparks, a slow tinder, or only bad luck.
 */
function catchClue(s: GameState, tinder: number, outcome: string, m: Method, ev: SimEvent[]): void {
  const name = lookName('tinder', tinder);
  if (outcome === 'fails') {
    // Point at a tinder that might do better: one known to catch, or another kind carried or known of.
    const others = s.rules.tinders.map((_, i) => i).filter((i) => i !== tinder && fact(s, 'tinder', i)?.value !== 'fails');
    const sure = others.find((i) => fact(s, 'tinder', i)?.value === 'catches');
    const carried = others.find((i) => s.inventory.some((it) => it.k === 'tinder' && it.d === i));
    const other = sure ?? carried;
    clue(s, 'dudTinder', ev, { tinder: name, other: other !== undefined ? `. Maybe the ${lookName('tinder', other)}` : ': something drier and finer, that comes apart in my fingers' });
    return;
  }
  if (!knowsTechnique(s, 'tinder-nest')) {
    if (clue(s, 'nest', ev) >= 2) learnTechnique(s, 'tinder-nest', technique('tinder-nest').learned, ev);
    return;
  }
  if (m === 'sparks' && steelTool(s) === 'multitool' && recall(s, 'thought:clue:weakSparks') === 0) return void clue(s, 'weakSparks', ev);
  if (outcome === 'slow' && recall(s, 'thought:clue:slow') === 0) return void clue(s, 'slow', ev, { tinder: name });
  clue(s, 'unlucky', ev);
}

/** The bow drill makes a coal only from the right wood; the wrong one smokes, and teaches that. */
function drillWorks(s: GameState, ev: SimEvent[]): boolean {
  const it = s.inventory.find((i) => i.k === 'bow-drill')!;
  s.vitals.rest = Math.max(0, s.vitals.rest - 10);
  if (s.rules.woods[it.d ?? 0] === 'drill') return true;
  say(s, FIRE_MSG.drillSmoked(who(s.protagonist), lookName('wood', it.d ?? 0)), ev);
  const n = remember(s, `drill-fail:${it.d}`);
  learn(s, 'wood', it.d ?? 0, n >= 2 ? 'known' : 'suspected', 'not for the drill', 'the bow drill only smoked', ev);
  clue(s, 'drillWood', ev);
  practise(s, 'firecraft', 1);
  return false;
}

/** Wood put on a fire teaches what it does, once it has burned a while (a pending lesson). */
function burnWood(s: GameState, wood: number): void {
  s.pending.push({ t: s.tick + 40 * MIN, kind: 'wood', d: wood });
}

/** What burning a wood taught (called from food.ts's pending queue). */
export function woodLesson(s: GameState, wood: number, ev: SimEvent[]): void {
  const o = s.rules.woods[wood]!;
  const name = lookName('wood', wood);
  const wh = who(s.protagonist);
  if (o === 'long-burning') learn(s, 'wood', wood, 'known', 'long-burning', 'it burned long and slow', ev);
  else if (o === 'smoky') learn(s, 'wood', wood, 'known', 'smoky', 'it smoked thick and white', ev);
  else if (o === 'quick') learn(s, 'wood', wood, 'known', 'quick', 'it flared up and was gone', ev);
  else if (!fact(s, 'wood', wood)) learn(s, 'wood', wood, 'suspected', 'plain', 'it burned steadily, nothing special', ev);
  say(s, FIRE_MSG.woodBurned(wh, name, o), ev);
}

function addFuel(s: GameState, f: Fire, k: 'stick' | 'firewood' | 'boughs', d: number | undefined, ev: SimEvent[]): void {
  const wh = who(s.protagonist);
  // Free builds (the dev panel) put it on from nothing.
  if (!free(s) && !take(s, k, 1, d)) return;
  const wasOut = !burning(f);
  if (wasOut) {
    say(s, FIRE_MSG.revived(wh), ev);
    ev.push({ type: 'fire-lit', x: f.x, y: f.y });
  }
  if (k === 'stick') {
    f.fuel += STICK_BURN;
    f.flare = Math.max(f.flare ?? 0, 3);
  } else if (k === 'boughs') {
    f.fuel += 8;
    f.smoke = Math.max(f.smoke, 45);
  } else {
    // Seen as it catches (2026-11-28, the user: "add wood to a fire, seeing how well it burns"): quick wood
    // flares up high, smoky wood smokes, long-burning wood settles low. What it is comes later (`woodLesson`).
    const wood = d ?? 0;
    const o = s.rules.woods[wood]!;
    f.fuel += WOOD_BURN[o]!;
    if (o === 'smoky') f.smoke = Math.max(f.smoke, 30);
    if (o === 'quick') f.flare = Math.max(f.flare ?? 0, 20);
    say(s, FIRE_MSG.woodCatches(lookName('wood', wood), o), ev);
    burnWood(s, wood);
    if (free(s) && !has(s, 'firewood')) remember(s, 'free-wood');
  }
  f.banked = false;
}

/** A fire on this tile that will take fuel: burning, or down to coals. */
function alive(s: GameState, t: number): boolean {
  const f = fireAt(s, t);
  return !!f && (burning(f) || f.coals > 0);
}

/** What the kid knows of how a wood burns, for its row on the fire's list (", burns long"), or ''. */
function woodNote(s: GameState, d: number): string {
  const f = fact(s, 'wood', d);
  const said = f ? { 'long-burning': 'burns long', smoky: 'smoky', quick: 'burns up fast', plain: 'burns okay' }[f.value] : undefined;
  return said ? ` (${said}${f!.level === 'known' ? '' : '?'})` : '';
}

/** The firewood to put on a fire: the first carried; with free builds and none carried, each of the valley's woods in turn. */
function feedWood(s: GameState): number {
  const slot = slotOf(s, 'firewood');
  if (slot >= 0) return s.inventory[slot]!.d ?? 0;
  return recall(s, 'free-wood') % s.rules.woods.length;
}

/** A fire's minute: fuel burns (faster in wind), then the coals cool; banked coals keep. */
export function fireMinute(s: GameState, w: World, ev: SimEvent[], wind: number, rainOnFire: (f: Fire) => boolean): void {
  void w;
  const wh = who(s.protagonist);
  for (const f of s.fires) {
    f.smoke = Math.max(0, f.smoke - 1);
    if (f.flare) f.flare = f.fuel > 0 ? f.flare - 1 : 0;
    if (f.banked) {
      f.coals -= 1;
      continue;
    }
    if (f.fuel > 0) {
      f.fuel -= 1 + wind * 0.8;
      if (rainOnFire(f)) f.fuel -= 6;
      if (f.fuel <= 0) {
        f.fuel = 0;
        f.coals = rainOnFire(f) ? 0 : COALS;
        if (near(s, f, 8)) say(s, FIRE_MSG.burnedDown(wh), ev);
      }
    } else {
      f.coals -= rainOnFire(f) ? 10 : 1;
    }
  }
  const out = s.fires.filter((f) => f.fuel <= 0 && f.coals <= 0);
  if (out.some((f) => near(s, f, 8))) say(s, FIRE_MSG.out(wh), ev);
  s.fires = s.fires.filter((f) => f.fuel > 0 || f.coals > 0);
  // A fire that's gone out leaves its ring of stones, to be laid again (2026-11-28, the user: "a burnt out fire
  // should be able to be resetup"): an empty laid fire. Not a signal fire's pile on the heights.
  for (const f of out) {
    // (Reflector stones round it stay too: they ring the ring.)
    if (f.signal || s.builds.some((b) => b.kind === LAY && b.x === f.x && b.y === f.y)) continue;
    s.builds.push({ kind: LAY, x: f.x, y: f.y, items: [] });
    s.builds.sort((a, c) => a.y - c.y || a.x - c.x || (a.kind < c.kind ? -1 : 1));
  }
  // What burned wood taught.
  const lessons = s.pending.filter((p) => p.kind === 'wood' && p.t <= s.tick);
  if (lessons.length) {
    s.pending = s.pending.filter((p) => !lessons.includes(p));
    for (const p of lessons) woodLesson(s, p.d, ev);
  }
  // Embers in bark die after a few hours.
  for (let i = s.inventory.length - 1; i >= 0; i--) {
    const it = s.inventory[i]!;
    if (it.k === 'ember-pouch' && it.t !== undefined && s.tick - it.t > EMBER_LIFE * MIN) {
      s.inventory.splice(i, 1);
      say(s, FIRE_MSG.embersDied(wh), ev);
    }
  }
  if (s.smoulder && s.tick > s.smoulder.until) s.smoulder = null;
  const h = clock(s.tick).hour;
  if ((h >= 21 || h < 5) && s.fires.some((f) => burning(f) && near(s, f, 3))) remember(s, 'fire-at-night', 1 / 60);
}

function near(s: GameState, f: Fire, r: number): boolean {
  return Math.abs(f.x - s.player.x) <= r && Math.abs(f.y - s.player.y) <= r;
}

/** Lightning has struck the snag: it smoulders for a few hours (called by the weather, M4). */
export function strikeSnag(s: GameState, w: World, ev: SimEvent[]): void {
  const snag = w.landmarks.find((l) => l.kind === 'snag');
  if (!snag) return;
  s.smoulder = { x: snag.x, y: snag.y, until: s.tick + 6 * HOUR };
  say(s, FIRE_MSG.lightning(), ev);
}

const isOutcrop = (w: World, t: number) => w.feature[t] === F.outcrop;

/** Strike a stone with steel: sparks, an edge, crumbling, or nothing (SPEC 6.6: learned by trying). */
function strike(s: GameState, stone: number, ev: SimEvent[]): void {
  const wh = who(s.protagonist);
  const o = s.rules.stones[stone]!;
  const name = lookName('stone', stone);
  const tool = steelTool(s) ?? 'multitool';
  practise(s, 'firecraft', 0.5);
  if (o === 'sparks') {
    say(s, FIRE_MSG.sparks(wh, name, TOOL_WORK[tool]!.sparks < 0.7), ev);
    learn(s, 'stone', stone, 'known', 'sparks', 'it threw sparks off the steel', ev);
    learnTechnique(s, 'sparks', technique('sparks').learned, ev);
  } else if (o === 'edge') {
    say(s, FIRE_MSG.edge(wh, name), ev);
    learn(s, 'stone', stone, 'known', 'edge', 'it flaked to a sharp edge', ev);
  } else if (o === 'crumbles') {
    say(s, FIRE_MSG.crumbles(wh, name), ev);
    learn(s, 'stone', stone, 'known', 'crumbles', 'it crumbled', ev);
  } else {
    say(s, FIRE_MSG.nothing(wh, name), ev);
    learn(s, 'stone', stone, 'known', 'inert', 'nothing came of striking it', ev);
  }
}

const METHOD_LABEL: Record<Method, string> = {
  sparks: 'Light a fire with sparks',
  embers: 'Light a fire from the embers',
  drill: 'Light a fire with the bow drill',
  match: 'Light a fire with a match',
};

function lightAction(m: Method, minutes: number): ActionDef {
  return {
    id: `fire-${m}`,
    offer: (s, _w, t, front) => (front && layAt(s, t) && knowsOf(s, m) ? METHOD_LABEL[m] : null),
    spent: (s, _w, t) => lightProblem(s, layAt(s, t)!, m),
    minutes,
    skill: 'firecraft',
    done: (s, w, t, ev) => light(s, w, t, m, ev),
  };
}

export const FIRE_ACTIONS: ActionDef[] = [
  {
    // Placed from the Make panel (it offers no menu row of its own): clear a spot, ring it, put in what's carried.
    id: 'place:fire',
    unlisted: true,
    offer: (s, w, t, front) => (front && !fireSiteProblem(s, w, t) ? (layAt(s, t) ? 'Lay the fire' : 'Clear a spot, ring it with stones, and lay a fire') : null),
    minutes: 4,
    done: (s, _w, t, ev) => {
      let b = layAt(s, t);
      if (!b) {
        const { x, y } = xy(t);
        b = { kind: LAY, x, y, items: [] };
        if (!free(s)) takeRingStones(s);
        s.builds.push(b);
        s.builds.sort((a, c) => a.y - c.y || a.x - c.x || (a.kind < c.kind ? -1 : 1));
        say(s, FIRE_MSG.ringed(who(s.protagonist)), ev);
      }
      if (free(s)) layFree(s, b);
      else layIn(s, b, ev);
    },
  },
  {
    id: 'lay-fire',
    offer: (s, _w, t) => {
      const b = layAt(s, t);
      if (!b) return null;
      const p = layParts(b);
      if (layReady(b)) return !p.wood && has(s, 'firewood') ? 'Put a piece of wood in the fire' : null;
      return 'Lay the fire';
    },
    spent: (s, _w, t) => {
      const b = layAt(s, t)!;
      return free(s) || canLayIn(s, b) ? null : `needs ${layLacks(s, b)}`;
    },
    minutes: 2,
    done: (s, _w, t, ev) => {
      const b = layAt(s, t);
      if (b && free(s)) layFree(s, b);
      else if (b) layIn(s, b, ev);
    },
  },
  {
    id: 'unlay-fire',
    careful: true,
    // What's in it comes out; the ring of stones stays.
    offer: (s, _w, t) => (layAt(s, t)?.items?.length ? 'Take the laid fire apart' : null),
    minutes: 2,
    done: (s, _w, t, ev) => {
      const b = layAt(s, t);
      if (!b) return;
      for (const it of b.items ?? []) giveOrDrop(s, it.k, it.n, it.d);
      b.items = [];
      say(s, FIRE_MSG.unlaid(who(s.protagonist)), ev);
    },
  },
  {
    id: 'take-ring',
    careful: true,
    offer: (s, _w, t) => {
      const b = layAt(s, t);
      return b && !b.items?.length ? 'Take up the ring stones' : null;
    },
    minutes: 3,
    done: (s, _w, t, ev) => {
      const b = layAt(s, t);
      if (!b) return;
      s.builds = s.builds.filter((x) => x !== b);
      giveOrDrop(s, 'stone', RING_STONES);
      say(s, FIRE_MSG.ringTaken(who(s.protagonist)), ev);
    },
  },
  {
    // A laid fire and no way the kid knows of to light it: the row says so, in the kid's words.
    id: 'fire-light',
    // With free builds on, it's offered on any laid fire and lights it from nothing.
    offer: (s, _w, t, front) => (front && layAt(s, t) && (free(s) || !METHODS.some((m) => knowsOf(s, m))) ? 'Light the fire' : null),
    spent: (s) => (free(s) ? null : 'I need a way to start it'),
    minutes: 1,
    done: (s, _w, t, ev) => {
      if (free(s)) lightFree(s, t, ev);
    },
  },
  lightAction('match', 3),
  lightAction('embers', 8),
  lightAction('sparks', 15),
  lightAction('drill', 45),
  {
    id: 'strike-outcrop',
    // Only until the stone is known: striking it again would tell nothing new.
    offer: (s, w, t) => (isOutcrop(w, t) && steelTool(s) && !fact(s, 'stone', w.data[t]!) ? `Strike the ${lookName('stone', w.data[t]!)} with the ${itemDef(steelTool(s)!).name}` : null),
    minutes: 3,
    done: (s, w, t, ev) => strike(s, w.data[t]!, ev),
  },
  {
    id: 'take-stone',
    offer: (_s, w, t) => (isOutcrop(w, t) ? `Pry loose some ${lookName('stone', w.data[t]!)}` : null),
    minutes: 10,
    done: (s, w, t, ev) => {
      say(s, FIRE_MSG.tookStone(who(s.protagonist), lookName('stone', w.data[t]!)), ev);
      receive(s, 'stone', 1, ev, w.data[t]!);
    },
  },
  // What goes on a fire that's going (or down to coals). Sticks and wood are always on the list, greyed out
  // when there are none carried, and each kind of firewood carried has its own row, so the kid chooses what
  // burns (2026-11-29, the user: "the fire should let me select what kind of wood i'm putting on it").
  {
    id: 'feed-stick',
    offer: (s, _w, t) => (alive(s, t) ? 'Put a stick on the fire' : null),
    spent: (s) => (has(s, 'stick') || free(s) ? null : 'no sticks'),
    minutes: 1,
    done: (s, _w, t, ev) => {
      const f = fireAt(s, t);
      if (f) addFuel(s, f, 'stick', undefined, ev);
    },
  },
  {
    // Wood, with none carried: on the list greyed out (or, with the dev panel's free builds, put on from nothing).
    id: 'feed-firewood',
    offer: (s, _w, t) => {
      if (!alive(s, t)) return null;
      if (free(s) && !has(s, 'firewood')) return `Put ${lookName('wood', feedWood(s))} on the fire`;
      return has(s, 'firewood') ? null : 'Put wood on the fire';
    },
    spent: (s) => (has(s, 'firewood') || free(s) ? null : 'no firewood'),
    minutes: 1,
    done: (s, _w, t, ev) => {
      const f = fireAt(s, t);
      if (f) addFuel(s, f, 'firewood', feedWood(s), ev);
    },
  },
  ...WOODS.map(
    (_, d): ActionDef => ({
      id: `feed-wood:${d}`,
      offer: (s, _w, t) => (alive(s, t) && has(s, 'firewood', d) ? `Put ${lookName('wood', d)} on the fire${woodNote(s, d)}` : null),
      minutes: 1,
      done: (s, _w, t, ev) => {
        const f = fireAt(s, t);
        if (f && has(s, 'firewood', d)) addFuel(s, f, 'firewood', d, ev);
      },
    }),
  ),
  {
    id: 'feed-boughs',
    offer: (s, _w, t) => (alive(s, t) && (has(s, 'boughs') || free(s)) ? 'Throw green boughs on the fire' : null),
    minutes: 1,
    done: (s, _w, t, ev) => {
      const f = fireAt(s, t);
      if (f) addFuel(s, f, 'boughs', undefined, ev);
    },
  },
  {
    id: 'bank',
    offer: (s, _w, t) => {
      const f = fireAt(s, t);
      return f && burning(f) && knowsTechnique(s, 'bank-fire') ? 'Bank the fire for the night' : null;
    },
    minutes: 10,
    done: (s, _w, t, ev) => {
      const f = fireAt(s, t);
      if (!f) return;
      f.banked = true;
      f.fuel = 0;
      f.coals = BANKED;
      say(s, FIRE_MSG.banked(who(s.protagonist)), ev);
    },
  },
  {
    id: 'take-embers',
    offer: (s, _w, t) => {
      const f = fireAt(s, t);
      return f && (burning(f) || f.coals > 0) && knowsTechnique(s, 'carry-embers') && has(s, 'bark') ? 'Wrap embers in bark to carry' : null;
    },
    minutes: 5,
    done: (s, _w, _t, ev) => {
      if (!take(s, 'bark', 1)) return;
      say(s, FIRE_MSG.wrapped(who(s.protagonist)), ev);
      receive(s, 'ember-pouch', 1, ev, undefined, s.tick);
    },
  },
  {
    id: 'snag-embers',
    offer: (s, _w, t) => {
      const sm = s.smoulder;
      return sm && idx(sm.x, sm.y) === t && has(s, 'bark') ? 'Take embers from the smouldering snag' : null;
    },
    minutes: 5,
    done: (s, _w, _t, ev) => {
      if (!take(s, 'bark', 1)) return;
      say(s, FIRE_MSG.snagEmbers(who(s.protagonist)), ev);
      receive(s, 'ember-pouch', 1, ev, undefined, s.tick);
      learnTechnique(s, 'carry-embers', technique('carry-embers').learned, ev);
    },
  },
  {
    id: 'fill',
    offer: (s, w, t) => {
      const tt = w.terrain[t]!;
      if (tt !== T.shallows && tt !== T.stream && tt !== T.gravel) return null;
      return has(s, 'pot') ? 'Fill the pot' : has(s, 'bark-vessel') ? 'Fill the bark vessel' : null;
    },
    minutes: 2,
    done: (s, w, t, ev) => {
      const pot = has(s, 'pot');
      take(s, pot ? 'pot' : 'bark-vessel', 1);
      say(s, FIRE_MSG.filled(who(s.protagonist)), ev);
      receive(s, pot ? 'pot-water' : 'water-vessel', 1, ev, w.water[t]!);
    },
  },
];

const fireByMe = (s: GameState) => fireNear(s, s.player.x, s.player.y, 1) ?? fireNearFront(s);
function fireNearFront(s: GameState): Fire | null {
  const t = frontTile(s);
  const f = t >= 0 ? fireAt(s, t) : null;
  return f && burning(f) ? f : null;
}

export const FIRE_ITEM_ACTIONS: ItemActionDef[] = [
  {
    id: 'strike',
    offer: (s, _w, slot) => {
      const it = s.inventory[slot];
      return it?.k === 'stone' && it.d !== undefined && steelTool(s) ? `Strike the ${lookName('stone', it.d)} with steel` : null;
    },
    minutes: 3,
    done: (s, _w, slot, ev) => {
      const it = s.inventory[slot];
      if (it?.d !== undefined) strike(s, it.d, ev);
    },
  },
  {
    id: 'cook',
    offer: (s, _w, slot) => {
      const it = s.inventory[slot];
      return it && itemDef(it.k).food?.cooksTo && fireByMe(s) ? `Cook the ${itemName(s, it)}` : null;
    },
    minutes: 10,
    done: (s, _w, slot, ev) => {
      const it = s.inventory[slot];
      const to = it && itemDef(it.k).food?.cooksTo;
      if (!it || !to) return;
      const n = it.n;
      takeFromSlot(s, slot, n);
      practise(s, 'firecraft', 0.5);
      say(s, FIRE_MSG.cooked(who(s.protagonist), itemDef(to).name), ev);
      receive(s, to, n, ev, undefined, s.tick);
    },
  },
  {
    id: 'smoke',
    offer: (s, _w, slot) => {
      const it = s.inventory[slot];
      return it && (it.k === 'meat' || it.k === 'fish' || it.k === 'cooked-meat' || it.k === 'cooked-fish') && knowsTechnique(s, 'smoking') && fireByMe(s)
        ? `Smoke the ${itemName(s, it)} to keep`
        : null;
    },
    minutes: 120,
    done: (s, _w, slot, ev) => {
      const it = s.inventory[slot];
      if (!it) return;
      const to = it.k.includes('fish') ? 'smoked-fish' : 'smoked-meat';
      const n = it.n;
      takeFromSlot(s, slot, n);
      say(s, FIRE_MSG.smoked(who(s.protagonist)), ev);
      receive(s, to, n, ev, undefined, s.tick);
    },
  },
  {
    id: 'boil',
    offer: (s, _w, slot) => {
      const it = s.inventory[slot];
      if (!it || !fireByMe(s)) return null;
      if (it.k === 'pot-water') return 'Boil the water';
      if (it.k === 'water-vessel' && knowsTechnique(s, 'hot-stones') && has(s, 'stone')) return 'Boil the water with hot stones';
      return null;
    },
    minutes: 30,
    done: (s, _w, slot, ev) => {
      const it = s.inventory[slot];
      if (!it) return;
      const pot = it.k === 'pot-water';
      takeFromSlot(s, slot, 1);
      say(s, FIRE_MSG.boiled(who(s.protagonist)), ev);
      receive(s, pot ? 'pot-boiled' : 'boiled-water', 1, ev);
    },
  },
  {
    id: 'drink-vessel',
    offer: (s, _w, slot) => {
      const k = s.inventory[slot]?.k;
      return k === 'water-vessel' || k === 'boiled-water' || k === 'pot-water' || k === 'pot-boiled' ? 'Drink it' : null;
    },
    minutes: 2,
    done: (s, w, slot, ev) => {
      const it = s.inventory[slot];
      if (!it) return;
      const boiled = it.k === 'boiled-water' || it.k === 'pot-boiled';
      const pot = it.k.startsWith('pot');
      takeFromSlot(s, slot, 1);
      giveOrDrop(s, pot ? 'pot' : 'bark-vessel', 1);
      s.vitals.hydration = Math.min(100, s.vitals.hydration + 30);
      ev.push({ type: 'drink' });
      say(s, boiled ? FIRE_MSG.drankBoiled(who(s.protagonist)) : FIRE_MSG.drankVessel(who(s.protagonist)), ev);
      if (!boiled) waterRisk(s, w, it.d ?? 0, false);
    },
  },
];

