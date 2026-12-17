// A scripted hireling (M0 item 9; the seed of item 13's bot, SPEC 13.4): plays a whole trip with the party through
// commands only, as keys would, and counts how it went. It never writes state. Four ways of being the help:
// - **obliging** follows (F) and does every order at once (Enter), and when its flame gutters lights the next from it;
// - **slack** keeps well behind the last of them, a step at a time, and answers nothing;
// - **refuser** follows, keeps its flame going, and says no (N) to every order;
// - **deserter** is obliging until `DESERT`, then takes the light away for good: puts it out and slips off in the dark
//   to the place furthest from the party's way, and stays there.
// A run ends `SETTLE` turns after the party is out at the mouth once every one of them standing is there, or at `TURNS`.

import { inHand, inPack, type Item, onBelt } from '../sim/body.ts';
import { distances, walkable } from '../sim/deep/level.ts';
import { applyCommand, canAct, type Command, refusal } from '../sim/commands.ts';
import { hirelingBody } from '../sim/hireling.ts';
import { fieldOf, flameOf, gutterOf, type Seeing, seeing } from '../sim/light.ts';
import { newGame } from '../sim/newGame.ts';
import { apart, opinionOf, standingMembers } from '../sim/party.ts';
import type { GameState } from '../sim/state.ts';
import { step } from '../sim/step.ts';
import { wayTo } from '../sim/walk.ts';
import type { OrderKind, Tone, Who } from '../content/party.ts';

export const POLICIES = ['obliging', 'slack', 'refuser', 'deserter'] as const;
export type Policy = (typeof POLICIES)[number];

/** The longest a run is played, turns; how long after the party is out; the turn the deserter leaves; how far behind slack keeps. */
export const TURNS = 3000;
export const SETTLE = 80;
export const DESERT = 25;
export const SLACK = 4;

export interface BotRun {
  seed: string;
  policy: Policy;
  /** Turns to the party being out at the mouth (or the turns played, if never). */
  turns: number;
  crystal: boolean;
  home: boolean;
  /** They gave up and felt their way out. */
  gaveUp: boolean;
  /** Orders heard, by kind. */
  orders: Record<OrderKind, number>;
  /** Turns each of the three saw well, poorly, and not at all. */
  saw: Record<Who, Record<Seeing, number>>;
  /** What each thought of the hireling at the end. */
  tones: Tone[];
  /** Anyone standing left away from the mouth at the end. */
  stuck: boolean;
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

/** Keep a flame burning in hand: light one if there is none, and the next from a guttering one. */
function tendFlame(s: GameState): Command | null {
  const h = hirelingBody(s);
  const hands = [inHand(s, 0, 0), inHand(s, 0, 1)];
  const burning = hands.filter((it) => it?.lit) as Item[];
  if (burning.length === 0) return h.order?.o === 'light' ? null : { c: 'light' };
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

/** What a policy does this turn, or null to let it pass. */
export function choose(s: GameState, policy: Policy, away: { x: number; y: number }): Command | null {
  const h = hirelingBody(s);
  const p = s.party;
  if (policy === 'refuser' && p.order) return { c: 'refuse' };
  if (!canAct(s)) return null;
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
  if (p.order && refusal(s, { c: 'obey' }) === null) return { c: 'obey' };
  if (h.order === null) return { c: 'followParty' };
  return null;
}

/** Play one trip. */
export function playBot(seed: string, policy: Policy): BotRun {
  const s = newGame({ seed });
  const away = awayFrom(s);
  const orders: Record<OrderKind, number> = { light: 0, closer: 0, follow: 0, wait: 0 };
  const saw = {} as Record<Who, Record<Seeing, number>>;
  for (const m of s.party.members) saw[m.who] = { well: 0, poorly: 0, none: 0 };
  let simMs = 0;
  let slowest = 0;
  let home = -1;
  const l = s.level;
  const out = () => standingMembers(s).every((b) => apart(b, l.mouth) <= s.party.members.length + 1);
  while (s.turn < TURNS && (home < 0 || s.turn - home < SETTLE || !out())) {
    const cmd = choose(s, policy, away);
    if (cmd && refusal(s, cmd) === null) applyCommand(s, cmd);
    const t = performance.now();
    step(s);
    const took = performance.now() - t;
    simMs += took;
    slowest = Math.max(slowest, took);
    for (const e of s.events) if (e.kind === 'said' && e.order) orders[e.order]++;
    const field = fieldOf(s);
    for (const m of s.party.members) {
      const b = s.bodies[m.body]!;
      if (!b.down && !b.dead) saw[m.who][seeing(s, field, b)]++;
    }
    if (home < 0 && s.party.stage === 'home') home = s.turn;
  }
  return {
    seed,
    policy,
    turns: home < 0 ? s.turn : home,
    crystal: s.party.crystal,
    home: home >= 0,
    gaveUp: s.party.said['giveUp'] !== undefined,
    orders,
    saw,
    tones: s.party.members.map((m) => opinionOf(s, m.body)),
    stuck: home < 0 || !out(),
    simMs,
    slowest,
  };
}
