// A scripted hireling (M0 item 9; the seed of item 13's bot, SPEC 13.4): plays a whole expedition with the party
// through commands only, as keys would, and counts how it went from the events. It never writes state. Four ways of
// being the help:
// - **obliging** follows (F) and does every order at once (Enter), Ivaine's call for the flame too; when its flame
//   gutters lights the next from it, and takes up a light it dropped; binds the worst wound of anyone down beside it
//   (going to one down within `TEND` steps), its own when no creature is in sight, and its own while down;
// - **slack** keeps well behind the last of them, a step at a time, and answers nothing;
// - **refuser** follows, keeps its flame going, and says no (N) to every order;
// - **deserter** is obliging until `DESERT`, then takes the light away for good: puts it out and slips off in the dark
//   to the place furthest from the party's way, and stays there.
// Each comes to leave the same way: once the party is home and every one of them alive below is at the mouth, it walks
// to the mouth's tile with a light and goes up (U); once none of them is alive below, it does the same (the deserter
// only then). A run ends with the expedition's ending, or at `TURNS`.

import { GRADE } from '../content/body.ts';
import { END } from '../content/fight.ts';
import { BURN } from '../content/flames.ts';
import { DRAW } from '../content/draw.ts';
import { inHand, inPack, type Item, onBelt } from '../sim/body.ts';
import { distances, walkable } from '../sim/deep/level.ts';
import { applyCommand, canAct, canStir, type Command, refusal } from '../sim/commands.ts';
import { creatureOf, seenCreatures } from '../sim/creatures.ts';
import type { EndingKind } from '../sim/end.ts';
import { hirelingBody } from '../sim/hireling.ts';
import { fieldOf, flameOf, gutterOf, type Seeing, seeing } from '../sim/light.ts';
import { newGame } from '../sim/newGame.ts';
import { apart, danger, memberOf, opinionOf, standingMembers } from '../sim/party.ts';
import type { GameState } from '../sim/state.ts';
import { step } from '../sim/step.ts';
import { wayTo } from '../sim/walk.ts';
import type { OrderKind, Tone, Who } from '../content/party.ts';

export const POLICIES = ['obliging', 'slack', 'refuser', 'deserter'] as const;
export type Policy = (typeof POLICIES)[number];

/** The longest a run is played, turns; the turn the deserter leaves; how far behind slack keeps; how far the obliging one goes to bind someone down. */
export const TURNS = 3000;
export const DESERT = 25;
export const SLACK = 4;
export const TEND = 5;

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

/** Keep a flame burning in hand: take up one burning on the floor in reach, else light one, and the next from a guttering one. */
function tendFlame(s: GameState): Command | null {
  const h = hirelingBody(s);
  const hands = [inHand(s, 0, 0), inHand(s, 0, 1)];
  const burning = hands.filter((it) => it?.lit) as Item[];
  if (burning.length === 0) {
    const dropped = s.items.find((it) => it.lit && it.at.on === 'floor' && apart(it.at, h) <= 1 && refusal(s, { c: 'take', item: it.id }) === null);
    if (dropped) return { c: 'take', item: dropped.id };
    return h.order?.o === 'light' ? null : { c: 'light' };
  }
  const low = burning.find((it) => gutterOf(flameOf(it)!, it.life ?? 0) > 0);
  if (!low) return null;
  if (burning.length === 2) return { c: 'drop', hand: low.at.on === 'hand' ? low.at.hand : 0 };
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

/** The obliging one's binding: someone down beside it, going to one near, or its own wound with no creature in sight. */
function tendWounds(s: GameState): Command | null {
  const h = hirelingBody(s);
  const needs = (o: (typeof s.bodies)[number]) =>
    o.id !== h.id && o.down && !o.dead && memberOf(s, o.id) !== null && !memberOf(s, o.id)!.up &&
    o.wounds.some((w) => !w.bound && w.grade >= GRADE.wound) && !s.bodies.some((x) => x.id !== h.id && x.task?.t === 'bind' && x.task.body === o.id);
  const down = s.bodies.filter(needs).sort((a, b) => apart(a, h) - apart(b, h))[0];
  if (down && apart(down, h) <= 1 && refusal(s, { c: 'bind', body: down.id }) === null) return { c: 'bind', body: down.id };
  if (down && apart(down, h) <= TEND) return h.order?.o === 'goto' && h.order.x === down.x && h.order.y === down.y ? null : { c: 'goto', x: down.x, y: down.y };
  if (refusal(s, { c: 'bind', body: h.id }) !== null) return null;
  return seenCreatures(s, fieldOf(s), h.id).some((c) => danger(s, c)) ? null : { c: 'bind', body: h.id };
}

/** What a policy does this turn, or null to let it pass. */
export function choose(s: GameState, policy: Policy, away: { x: number; y: number }): Command | null {
  const h = hirelingBody(s);
  const p = s.party;
  if (policy === 'refuser' && p.order) return { c: 'refuse' };
  // Down but awake, the obliging one binds its own wound; the others lie there.
  if (canStir(s)) return policy === 'obliging' && refusal(s, { c: 'bind' }) === null ? { c: 'bind' } : null;
  if (!canAct(s)) return null;
  if (goingUp(s, policy)) {
    const tend = tendFlame(s);
    if (tend) return tend;
    const m = s.level.mouth;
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
    const next = wayTo(s, h.x, h.y, last.y * s.level.w + last.x)?.[0];
    return next === undefined ? null : { c: 'step', dx: (next % s.level.w) - h.x, dy: Math.floor(next / s.level.w) - h.y };
  }
  const tend = tendFlame(s);
  if (tend) return tend;
  if (policy === 'obliging') {
    const bind = tendWounds(s);
    if (bind) return bind;
  }
  if (p.order && refusal(s, { c: 'obey' }) === null) return { c: 'obey' };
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
    drawnOut: 0, eatenOut: 0, life: { draw: 0, moths: 0, burnt: 0 }, bound: { others: 0, own: 0 }, simMs: 0, slowest: 0,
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
  for (const b of s.bodies.slice(0, 1 + s.party.members.length)) if (b.dead && b.death) r.deaths.push({ who: whom(s, b.id), by: whom(s, b.death.by), place: b.death.place });
  return r;
}
