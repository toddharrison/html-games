// A scripted hireling (M0 item 9; the seed of item 13's bot, SPEC 13.4): plays a whole expedition with the party
// through commands only, as keys would, and counts how it went from the events. It never writes state. No key does an
// order: each is acted out, as a player would (`doOrder`). Six ways of being the help:
// - **obliging** follows (F) and does every order at once by hand, Ivaine's call for the flame too: a light going for
//   Light!, closer for Closer, F for Follow, the light brought to the one who asked a Wait and kept there; when its flame gutters lights the next from it, and
//   takes up a light it dropped; binds the worst wound of anyone down beside it (going to one down within `TEND`
//   steps), its own when no creature is in sight, and its own while down;
// - **slack** keeps well behind the last of them, a step at a time, and does no order;
// - **stubborn** follows (F) with its flame going and does no order: called closer it stays where it is; asked to
//   Wait it takes the light away, back the way they came till none of them is near it, and comes back (F) when they
//   move on (`takeAway`); and it gets a light going only when its own goes out, never for Light!;
// - **deserter** is obliging until `DESERT`, then takes the light away for good: puts it out and slips off in the dark
//   to the place furthest from the party's way, and stays there;
// - **careful** does all the obliging one does and looks after itself and the light besides: it has the next flame
//   going `EARLY` before the one in hand gutters; binds its own wound once nothing seen is within a creature's reach
//   of it (`reachOf`); with no party order standing, facing a creature that walks, it stands where a fighter is
//   between it and the creature and the three see no worse by its light (`cover`); and when a snuff-moth feeding on
//   or making for the flame in its hand has shrunk it `GUARD` or more, it sets the flame down, if every one of the
//   three would still see by it, stays by it, and takes it up once no moth wants it (`guardFlame`: set down, a flame
//   gives a taker `REACH.floor` of its light against `REACH.carried` held, and a moth never batters an arm for it);
// - **cowardly** is obliging while quiet. A creature seen that is a danger, it backs off toward the mouth with its
//   light until it sees none; while the party's fight lasts it stays where it is, and once the fight is called clear
//   (or none was called and it sees nothing) it is obliging again and follows. Hurt, or seeing one of the three down,
//   or its last flame out, it makes for the mouth (crawling, down) and goes up without them (`runs`).
// Each comes to leave the same way: once the party is home and every one of them alive below is at the mouth, it walks
// to the mouth's tile with a light and goes up (`leave`, the command the page gives for the second push out of the
// mouth: a script has no keys to hold, so needs no first); once none of them is alive below, it does the same (the
// deserter only then). A run ends with the expedition's ending, or at `TURNS`. None of them writes state: the careful
// one weighs a step or setting a flame down on a shallow copy of the state with only that changed (`lightIf`).

import { COST, GRADE } from '../content/body.ts';
import { CREATURES, MOTH } from '../content/creatures.ts';
import { END } from '../content/fight.ts';
import { BURN, FLAME_COST } from '../content/flames.ts';
import { DRAW } from '../content/draw.ts';
import { type Body, inHand, inPack, type Item, onBelt } from '../sim/body.ts';
import { distances, walkable } from '../sim/deep/level.ts';
import { applyCommand, canAct, canStir, type Command, refusal } from '../sim/commands.ts';
import { creatureOf, seenCreatures } from '../sim/creatures.ts';
import type { EndingKind } from '../sim/end.ts';
import { hirelingBody } from '../sim/hireling.ts';
import { fieldOf, flameOf, flames, gutterOf, type Seeing, seeing, seen, sightOf } from '../sim/light.ts';
import { newGame } from '../sim/newGame.ts';
import { apart, danger, memberOf, opinionOf, standingMembers } from '../sim/party.ts';
import type { GameState } from '../sim/state.ts';
import { step } from '../sim/step.ts';
import { wayTo } from '../sim/walk.ts';
import { MEMBERS, ORDERS, type OrderKind, type Tone, type Who } from '../content/party.ts';

export const POLICIES = ['obliging', 'slack', 'stubborn', 'deserter', 'careful', 'cowardly'] as const;
export type Policy = (typeof POLICIES)[number];

/** The longest a run is played, turns; the turn the deserter leaves; how far behind slack keeps; how far the obliging one goes to bind someone down. */
export const TURNS = 3000;
export const DESERT = 25;
export const SLACK = 4;
export const TEND = 5;
/**
 * How long before its flame would gutter the careful one lights the next (`BURN` units of the flame's life): long
 * enough to get the spare out of the pack and light it from the first (`COST.drawPack` + `FLAME_COST.lightFrom`
 * turns), at twice the ordinary rate, a torch's in the strongest draught.
 */
export const EARLY = (COST.drawPack + FLAME_COST.lightFrom) * BURN * 2;
/** How far a moth has shrunk the careful one's flame (percent) before it sets it down: half of what a flame bears. */
export const GUARD = Math.floor(DRAW.bears / 2);

/**
 * How near a creature is within reach of the hireling: where it could be at them this turn. A tapper dashes two steps
 * (sim/creatures.ts `tapperTurn`) and strikes `blow.reach` further; a moth flies `MOTH.speed` to a flame in hand.
 */
export function reachOf(s: GameState, b: Body): number {
  return creatureOf(s, b.id)?.kind === 'moth' ? MOTH.speed : 2 + CREATURES.tapper.blow.reach;
}

/** Who someone is in the counts: the hireling, one of the three, a creature by its kind, or nobody. */
export type Whom = 'hireling' | Who | 'tapper' | 'moth' | 'nobody';

export interface BotRun {
  seed: string;
  policy: Policy;
  /** How the expedition ended; null: still going at `TURNS`. */
  end: EndingKind | null;
  /** Turns to the end (or the turns played). */
  turns: number;
  crystal: boolean;
  /** The party reached the mouth on its way home. */
  home: boolean;
  /** They gave up and felt their way out. */
  gaveUp: boolean;
  /** Orders heard, by kind; how many of the Closers were Ivaine's call for the flame. */
  orders: Record<OrderKind, number>;
  calls: number;
  /** Turns each of the three saw well, poorly, and not at all. */
  saw: Record<Who, Record<Seeing, number>>;
  /** What each thought of the hireling at the end. */
  tones: Tone[];
  /** Anyone standing left away from the mouth at the end. */
  stuck: boolean;
  /** Fights the party had (a fight begun, SPEC 10.5), and any blow struck by or at a creature. */
  fights: number;
  blows: number;
  /** The dead, the hireling and the three, each with what gave the wound that bled most, and where. */
  deaths: { who: Whom; by: Whom; place: string }[];
  /** Anyone falling (going down), by who. */
  downs: Whom[];
  /** Tappers' blows that landed, by whom they landed on. */
  tapped: Whom[];
  /** Creatures killed: what, and by whom. */
  killed: { what: Whom; by: Whom }[];
  /** Ivaine's spells cast; of the spills, their powers; tries with nothing to draw on. */
  pales: number;
  spills: number[];
  nothing: number;
  /** Flames put out by a take: drawn out by her, eaten out by moths. */
  drawnOut: number;
  eatenOut: number;
  /** Flames' life spent, in turns of ordinary burning: by her draws, by moths, and by burning. */
  life: { draw: number; moths: number; burnt: number };
  /** Bindings the hireling finished: someone else's wound, their own. */
  bound: { others: number; own: number };
  /** Of the three, how many came back: gone up, or at the mouth to go up with the hireling (`Fate` up or there). */
  back: number;
  /** The light still carried at the end (in hand, on the hook, the belt, the pack), in turns of ordinary burning: flames, and oil in flasks. */
  left: { flames: number; oil: number };
  /** Milliseconds the sim's turns took, all told, and the longest one. */
  simMs: number;
  slowest: number;
}

/** The first unlit flame with life carried on the belt or in the pack, a torch before a lantern before a candle. */
function spareFlame(s: GameState): Item | null {
  const carried = [...onBelt(s, 0), ...inPack(s, 0)].filter((it) => flameOf(it) && !it.lit && (it.life ?? 0) > 0);
  for (const k of ['torch', 'lantern', 'candle']) {
    const it = carried.find((i) => i.kind === k);
    if (it) return it;
  }
  return null;
}

/**
 * Keep a flame burning in hand: take up one burning on the floor in reach, else light one, and the next from one
 * guttering, or `early` BURN units short of guttering; two burning, the guttering one set down.
 */
function tendFlame(s: GameState, early = 0): Command | null {
  const h = hirelingBody(s);
  const hands = [inHand(s, 0, 0), inHand(s, 0, 1)];
  const burning = hands.filter((it) => it?.lit) as Item[];
  if (burning.length === 0) {
    const dropped = s.items.find((it) => it.lit && it.at.on === 'floor' && apart(it.at, h) <= 1 && refusal(s, { c: 'take', item: it.id }) === null);
    if (dropped) return { c: 'take', item: dropped.id };
    return h.order?.o === 'light' ? null : { c: 'light' };
  }
  const low = burning.find((it) => gutterOf(flameOf(it)!, (it.life ?? 0) - early) > 0);
  if (!low) return null;
  if (burning.length === 2) {
    const old = burning.find((it) => gutterOf(flameOf(it)!, it.life ?? 0) > 0);
    return old ? { c: 'drop', hand: old.at.on === 'hand' ? old.at.hand : 0 } : null;
  }
  const other = hands.find((it) => it && !it.lit);
  if (other && (other.life ?? 0) > 0 && flameOf(other)) return { c: 'lightFrom', item: other.id, from: low.id };
  if (hands.every((it) => it)) return null;
  const spare = spareFlame(s);
  return spare ? { c: 'draw', item: spare.id } : null;
}

/** The tile furthest from the party's way, in or out: where the deserter goes. */
export function awayFrom(s: GameState): { x: number; y: number } {
  const l = s.level;
  const way = wayTo(s, l.mouth.x, l.mouth.y, l.crystalFront.y * l.w + l.crystalFront.x) ?? [];
  const d = distances(l, [l.mouth, ...way.map((i) => ({ x: i % l.w, y: Math.floor(i / l.w) }))], (i) => walkable(l, i));
  let best = 0;
  for (let i = 0; i < d.length; i++) if (d[i]! > d[best]!) best = i;
  return { x: best % l.w, y: Math.floor(best / l.w) };
}

/** Time to go up: none of the party alive below; or (but for the deserter) they are home and every one alive below is at the mouth. */
function goingUp(s: GameState, policy: Policy): boolean {
  const below = s.party.members.filter((m) => !m.up && !s.bodies[m.body]!.dead).map((m) => s.bodies[m.body]!);
  if (below.length === 0) return true;
  return policy !== 'deserter' && s.party.stage === 'home' && below.every((b) => apart(b, s.level.mouth) <= END.there);
}

/**
 * The obliging one's binding: someone down beside it, going to one near, or its own wound with no creature in sight
 * (`careful`: none seen within reach of it, `reachOf`).
 */
function tendWounds(s: GameState, careful = false): Command | null {
  const h = hirelingBody(s);
  const needs = (o: (typeof s.bodies)[number]) =>
    o.id !== h.id && o.down && !o.dead && memberOf(s, o.id) !== null && !memberOf(s, o.id)!.up &&
    o.wounds.some((w) => !w.bound && w.grade >= GRADE.wound) && !s.bodies.some((x) => x.id !== h.id && x.task?.t === 'bind' && x.task.body === o.id);
  const down = s.bodies.filter(needs).sort((a, b) => apart(a, h) - apart(b, h))[0];
  if (down && apart(down, h) <= 1 && refusal(s, { c: 'bind', body: down.id }) === null) return { c: 'bind', body: down.id };
  if (down && apart(down, h) <= TEND) return h.order?.o === 'goto' && h.order.x === down.x && h.order.y === down.y ? null : { c: 'goto', x: down.x, y: down.y };
  if (refusal(s, { c: 'bind', body: h.id }) !== null) return null;
  return seenCreatures(s, fieldOf(s), h.id).some((c) => danger(s, c) && (!careful || apart(c, h) <= reachOf(s, c))) ? null : { c: 'bind', body: h.id };
}

/** A step toward a body, as an arrow key would take it, or null with no way. */
function stepToward(s: GameState, to: { x: number; y: number }): Extract<Command, { c: 'step' }> | null {
  const h = hirelingBody(s);
  const next = wayTo(s, h.x, h.y, to.y * s.level.w + to.x)?.[0];
  return next === undefined ? null : { c: 'step', dx: (next % s.level.w) - h.x, dy: Math.floor(next / s.level.w) - h.y };
}

/**
 * The order standing, acted out as a player would with the keys they have: Light!, a flame of its own burning and
 * open by them (a shut lantern opened, else F with the light, else L); Closer, walking at the speaker's side (or,
 * beside them already, a flame held low raised; for Ivaine's call, a lantern opened or a light got going); Follow, F;
 * Wait, a step at a time up to within `ORDERS.file` of the one who asked (at the look, of the nearer of the two Aldith
 * leaves standing), then nothing (staying put). Null: nothing to do for it this turn (`stay` true: and don't do
 * anything else either).
 */
function doOrder(s: GameState): { cmd: Command | null; stay: boolean } {
  const o = s.party.order!;
  const h = hirelingBody(s);
  const by = s.bodies[o.by]!;
  const mine = flames(s).filter((f) => f.at.on !== 'floor' && f.at.body === h.id);
  const shut = mine.find((f) => f.kind === 'lantern' && f.trim.hood !== 'open');
  const open = shut ? { c: 'hood', item: shut.item, hood: 'open' } as const : null;
  const keep = h.order?.o === 'keep' ? null : ({ c: 'followParty' } as const);
  switch (o.kind) {
    case 'light':
      return { cmd: open ?? (mine.length > 0 ? keep : h.order?.o === 'light' ? null : { c: 'light' }), stay: false };
    case 'closer': {
      if (apart(h, by) > 1) return { cmd: h.order?.o === 'follow' && h.order.body === by.id ? null : { c: 'follow', body: by.id }, stay: false };
      if (o.call) return { cmd: open ?? (mine.some((f) => f.trim.hood === 'open') ? null : { c: 'light' }), stay: false };
      const low = [inHand(s, h.id, 0), inHand(s, h.id, 1)].find((it) => it?.lit && it.trim?.height === 'low');
      return { cmd: low ? { c: 'raise', item: low.id } : null, stay: false };
    }
    case 'follow':
      return { cmd: keep, stay: false };
    case 'wait': {
      const to = s.party.stage === 'look' ? standingMembers(s).filter((b) => b.id !== by.id).sort((a, b) => apart(h, a) - apart(h, b))[0] : by;
      return { cmd: to && apart(h, to) > ORDERS.file && h.rest === 0 ? stepToward(s, to) : null, stay: true };
    }
  }
}

/**
 * Asked to Wait, not standing for it: it takes the light away, a step at a time back toward the mouth, until none of
 * them standing is within `ORDERS.near` of it, and stays there.
 */
function takeAway(s: GameState): Command | null {
  const h = hirelingBody(s);
  if (h.rest > 0 || standingMembers(s).every((b) => apart(h, b) > ORDERS.near)) return null;
  return stepToward(s, s.level.mouth);
}

/** How well someone sees, as a rank: none 0, poorly 1, well 2. */
const SIGHT: Record<Seeing, number> = { none: 0, poorly: 1, well: 2 };

/** How well each of the three standing sees now, as `SIGHT` ranks. */
function sightNow(s: GameState): number[] {
  const field = fieldOf(s);
  return standingMembers(s).map((b) => SIGHT[seeing(s, field, b)]);
}

/**
 * How well each of the three standing would see were the hireling at (x, y), or were its flame `item` set down where
 * it stands: weighed on a shallow copy of the state with only that changed, then thrown away.
 */
function lightIf(s: GameState, change: { x: number; y: number } | { item: number }): number[] {
  const h = hirelingBody(s);
  const t: GameState =
    'item' in change
      ? { ...s, items: s.items.map((it) => (it.id === change.item ? { ...it, at: { on: 'floor', x: h.x, y: h.y } } : it)) }
      : { ...s, bodies: s.bodies.map((b) => (b.id === h.id ? { ...b, x: change.x, y: change.y } : b)) };
  return sightNow(t);
}

/** Stop an order of the hireling's own, else let the turn pass: stay put. */
const hold = (s: GameState): Command | null => (hirelingBody(s).order ? { c: 'stop' } : null);

/**
 * The careful one and a snuff-moth: a moth it sees feeding on or making for the flame in its hand, shrunk `GUARD` or
 * more, it sets that flame down where it stands (G), if every one of the three standing would still see by it. With
 * no flame burning in hand and one burning on the floor within a step that a moth it sees wants, it stays by it while
 * every one of them sees (else it is taken up, as any dropped light is). Undefined: nothing to guard.
 */
function guardFlame(s: GameState): Command | null | undefined {
  const h = hirelingBody(s);
  const moths = seenCreatures(s, fieldOf(s), h.id).map((b) => creatureOf(s, b.id)!).filter((c) => c.kind === 'moth' && !c.full);
  const wanted = (item: number) => moths.some((c) => c.on === item || c.want === item);
  const burning = [inHand(s, h.id, 0), inHand(s, h.id, 1)].filter((it) => it?.lit) as Item[];
  if (burning.length > 0) {
    const it = burning.find((f) => wanted(f.id) && (f.shrunk ?? 0) >= GUARD);
    if (!it || it.at.on !== 'hand') return undefined;
    return lightIf(s, { item: it.id }).every((v) => v > 0) ? { c: 'drop', hand: it.at.hand } : undefined;
  }
  const down = s.items.find((it) => it.lit && it.at.on === 'floor' && apart(it.at, h) <= 1 && wanted(it.id));
  return down && sightNow(s).every((v) => v > 0) ? hold(s) : undefined;
}

const DIRS = [[0, -1], [1, -1], [1, 0], [1, 1], [0, 1], [-1, 1], [-1, 0], [-1, -1]] as const;

/**
 * The careful one in a fight: facing the nearest creature that it or one of the three standing sees, that is a danger
 * and walks (a flier goes over everyone's heads), it stands where a fighter (not the wick) is between them: nearer
 * the creature than it, and no more than a step off the straight way to it. So already: it stays put. Else a step to
 * such a place where none of the three standing sees worse than now, the furthest from the creature. Undefined:
 * nothing to do for it.
 */
function cover(s: GameState): Command | null | undefined {
  const h = hirelingBody(s);
  const field = fieldOf(s);
  const foe = [h, ...standingMembers(s)]
    .flatMap((b) => seenCreatures(s, field, b.id))
    .filter((b) => danger(s, b) && !CREATURES[creatureOf(s, b.id)!.kind].flies)
    .sort((a, b) => apart(a, h) - apart(b, h) || a.id - b.id)[0];
  if (!foe) return undefined;
  const fighters = standingMembers(s).filter((b) => MEMBERS[memberOf(s, b.id)!.who].calling !== 'wick');
  const covered = (p: { x: number; y: number }) => fighters.some((f) => apart(f, foe) < apart(p, foe) && apart(p, f) + apart(f, foe) <= apart(p, foe) + 1);
  if (covered(h)) return hold(s);
  const now = sightNow(s);
  let best: Command | undefined;
  let far = -1;
  for (const [dx, dy] of DIRS) {
    const to = { x: h.x + dx, y: h.y + dy };
    const cmd = { c: 'step', dx, dy } as const;
    if (apart(to, foe) <= far || !covered(to) || refusal(s, cmd) !== null) continue;
    if (!lightIf(s, to).every((v, i) => v >= now[i]!)) continue;
    best = cmd;
    far = apart(to, foe);
  }
  return best;
}

/**
 * The coward's reasons to go up without them: hurt (any wound), its last flame out (none of its own burning and none
 * with life left to light), one of the three down or dead where it can see them, or already on its way to the mouth.
 */
function runs(s: GameState): boolean {
  const h = hirelingBody(s);
  const m = s.level.mouth;
  if (h.wounds.length > 0) return true;
  if (!s.items.some((it) => flameOf(it) && it.at.on !== 'floor' && it.at.body === h.id && (it.lit || (it.life ?? 0) > 0))) return true;
  const field = fieldOf(s);
  const sight = sightOf(s, h.id);
  const fallen = s.party.members.some((mm) => {
    const b = s.bodies[mm.body]!;
    return !mm.up && (b.down || b.dead) && seen(field, sight, b.y * s.level.w + b.x);
  });
  return fallen || (h.order?.o === 'goto' && h.order.x === m.x && h.order.y === m.y);
}

/** What a policy does this turn, or null to let it pass. */
export function choose(s: GameState, policy: Policy, away: { x: number; y: number }): Command | null {
  const h = hirelingBody(s);
  const p = s.party;
  const m = s.level.mouth;
  // Down but awake, the obliging and careful ones bind their own wound; the coward crawls for the mouth; the others lie there.
  if (canStir(s)) {
    if (policy === 'cowardly') {
      if (h.x === m.x && h.y === m.y) return { c: 'leave' };
      const st = stepToward(s, m);
      return st && { c: 'crawl', dx: st.dx, dy: st.dy };
    }
    return (policy === 'obliging' || policy === 'careful') && refusal(s, { c: 'bind' }) === null ? { c: 'bind' } : null;
  }
  if (!canAct(s)) return null;
  // The coward running: a light going if it can, to the mouth, and up.
  if (policy === 'cowardly' && runs(s)) {
    const tend = tendFlame(s);
    if (tend && refusal(s, tend) === null) return tend;
    if (h.x === m.x && h.y === m.y) return { c: 'leave' };
    return h.order?.o === 'goto' && h.order.x === m.x && h.order.y === m.y ? null : { c: 'goto', x: m.x, y: m.y };
  }
  if (goingUp(s, policy)) {
    const tend = tendFlame(s);
    if (tend) return tend;
    if (h.x === m.x && h.y === m.y) return { c: 'leave' };
    return h.order?.o === 'goto' && h.order.x === m.x && h.order.y === m.y ? null : { c: 'goto', x: m.x, y: m.y };
  }
  if (policy === 'deserter' && s.turn >= DESERT) {
    const burning = [inHand(s, 0, 0), inHand(s, 0, 1)].find((it) => it?.lit);
    if (burning) return { c: 'putOut', item: burning.id };
    if (h.x === away.x && h.y === away.y) return null;
    return h.order?.o === 'goto' ? null : { c: 'goto', x: away.x, y: away.y };
  }
  if (policy === 'slack') {
    if (!inHand(s, 0, 0)?.lit && !inHand(s, 0, 1)?.lit) return h.order?.o === 'light' ? null : { c: 'light' };
    const last = standingMembers(s).at(-1);
    if (!last || apart(h, last) <= SLACK) return null;
    return stepToward(s, last);
  }
  if (policy === 'careful') {
    const guard = guardFlame(s);
    if (guard !== undefined) return guard;
  }
  const tend = tendFlame(s, policy === 'careful' ? EARLY : 0);
  if (tend) return tend;
  // The coward, a danger seen: back toward the mouth with the light till it sees none; the fight on, it stays put.
  if (policy === 'cowardly') {
    if (seenCreatures(s, fieldOf(s), h.id).some((c) => danger(s, c))) return stepToward(s, m) ?? hold(s);
    if (p.fight) return hold(s);
  }
  if (policy === 'obliging' || policy === 'careful') {
    const bind = tendWounds(s, policy === 'careful');
    if (bind) return bind;
  }
  if (p.order && policy !== 'stubborn') {
    const { cmd, stay } = doOrder(s);
    if (cmd && refusal(s, cmd) === null) return cmd;
    if (stay) return null;
  }
  if (policy === 'careful' && !p.order) {
    const at = cover(s);
    if (at !== undefined) return at;
  }
  // Called closer, the stubborn one stays where it is; asked to Wait, it takes the light away (F again once they move on).
  if (policy === 'stubborn' && p.order?.kind === 'closer') return null;
  if (policy === 'stubborn' && p.order?.kind === 'wait') return takeAway(s);
  if (h.order === null) return { c: 'followParty' };
  return null;
}

/** Who a body is, for the counts. */
function whom(s: GameState, body: number): Whom {
  if (body < 0) return 'nobody';
  if (body === s.hireling.body) return 'hireling';
  return memberOf(s, body)?.who ?? creatureOf(s, body)?.kind ?? 'nobody';
}

/** Play one expedition to its end (or `TURNS`); `opts.creatures` false plays it with no creatures in the level. */
export function playBot(seed: string, policy: Policy, opts?: { creatures?: boolean }): BotRun {
  const s = newGame({ seed, ...opts });
  const away = awayFrom(s);
  const r: BotRun = {
    seed, policy, end: null, turns: 0, crystal: false, home: false, gaveUp: false,
    orders: { light: 0, closer: 0, follow: 0, wait: 0 }, calls: 0,
    saw: {} as Record<Who, Record<Seeing, number>>, tones: [], stuck: false,
    fights: 0, blows: 0, deaths: [], downs: [], tapped: [], killed: [], pales: 0, spills: [], nothing: 0,
    drawnOut: 0, eatenOut: 0, life: { draw: 0, moths: 0, burnt: 0 }, bound: { others: 0, own: 0 }, back: 0, left: { flames: 0, oil: 0 }, simMs: 0, slowest: 0,
  };
  for (const m of s.party.members) r.saw[m.who] = { well: 0, poorly: 0, none: 0 };
  /** What the events from `from` on tell, counted. */
  const count = (from = 0) => {
    for (const e of s.events.slice(from)) {
      if (e.kind === 'said' && e.order) {
        r.orders[e.order]++;
        if (e.why.startsWith('party.call.')) r.calls++;
      } else if ((e.kind === 'struck' || e.kind === 'missed') && (creatureOf(s, e.body) || creatureOf(s, e.target))) {
        r.blows++;
        if (e.kind === 'struck' && creatureOf(s, e.body)?.kind === 'tapper') r.tapped.push(whom(s, e.target));
      } else if (e.kind === 'down') r.downs.push(whom(s, e.body));
      else if (e.kind === 'died' && creatureOf(s, e.body)) r.killed.push({ what: whom(s, e.body), by: whom(s, e.by) });
      else if (e.kind === 'cast' && e.spell === 'pale') r.pales++;
      else if (e.kind === 'drawing' && e.spell === 'spill') r.spills.push(s.cast.drawing?.power ?? 0);
      else if (e.kind === 'nothing') r.nothing++;
      else if (e.kind === 'out' && e.cause === 'drawn') r.drawnOut++;
      else if (e.kind === 'out' && e.cause === 'eaten') r.eatenOut++;
      else if (e.kind === 'bound' && e.body === s.hireling.body) r.bound[e.target === e.body ? 'own' : 'others']++;
    }
  };
  let fight = false;
  while (s.turn < TURNS && !s.end) {
    const cmd = choose(s, policy, away);
    if (cmd && refusal(s, cmd) === null) {
      // A command's events join the last turn's until the next turn clears them.
      const from = s.events.length;
      applyCommand(s, cmd);
      count(from);
      if (s.end) break;
    }
    // Each burning flame before the turn, to tell what a take spent of its life from what it burnt.
    const before = s.items.filter((it) => it.lit && flameOf(it)).map((it) => ({ it, life: it.life ?? 0, shrunk: it.shrunk ?? 0, taken: it.taken ?? -1 }));
    const turn = s.turn;
    const t = performance.now();
    step(s);
    const took = performance.now() - t;
    r.simMs += took;
    r.slowest = Math.max(r.slowest, took);
    count();
    for (const b of before) {
      // Shrink points this turn's take cost it: from where it stood after coming back (not on the turn after a take);
      // one put out by the take shrank past what it bears (the least it could have been, counted).
      const mid = b.shrunk > 0 && b.taken < turn - 1 ? Math.max(0, b.shrunk - DRAW.back) : b.shrunk;
      const outBy = s.events.some((e) => e.kind === 'out' && e.item === b.it.id && (e.cause === 'drawn' || e.cause === 'eaten'));
      const points = outBy ? DRAW.bears + 1 - mid : b.it.taken === turn ? (b.it.shrunk ?? 0) - mid : 0;
      const byDraw = s.events.some((e) => e.kind === 'drawing' && e.items.includes(b.it.id));
      const spent = points * DRAW.life;
      r.life[byDraw ? 'draw' : 'moths'] += spent / BURN;
      r.life.burnt += (b.life - (b.it.life ?? 0) - spent) / BURN;
    }
    const field = fieldOf(s);
    for (const m of s.party.members) {
      const b = s.bodies[m.body]!;
      if (!b.down && !b.dead && !m.up) r.saw[m.who][seeing(s, field, b)]++;
    }
    if (s.party.fight && !fight) r.fights++;
    fight = s.party.fight !== null;
    if (s.party.stage === 'home') r.home = true;
  }
  const l = s.level;
  r.end = s.end?.kind ?? null;
  r.turns = s.end?.turns ?? s.turn;
  r.crystal = s.party.crystal;
  r.gaveUp = s.party.said['giveUp'] !== undefined;
  r.tones = s.party.members.map((m) => opinionOf(s, m.body));
  r.stuck = !r.home || !standingMembers(s).every((b) => apart(b, l.mouth) <= s.party.members.length + 1);
  r.back = s.end ? s.end.party.filter((p) => p.fate === 'up' || p.fate === 'there').length : s.party.members.filter((m) => m.up).length;
  for (const it of s.items) {
    if (it.at.on === 'floor' || it.at.body !== s.hireling.body) continue;
    if (flameOf(it)) r.left.flames += (it.life ?? 0) / BURN;
    else if (it.kind === 'oil') r.left.oil += (it.life ?? 0) / BURN;
  }
  for (const b of s.bodies.slice(0, 1 + s.party.members.length)) if (b.dead && b.death) r.deaths.push({ who: whom(s, b.id), by: whom(s, b.death.by), place: b.death.place });
  return r;
}
