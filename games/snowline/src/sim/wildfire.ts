// Lightning and wildfire (2026-11-28; the user: "build the lightning event, and let fires spread"). A flash of
// lightning can hit a tree near the survivor and set it burning for hours: light, warmth, a crackle, smoke a
// search aircraft can see, and embers to carry away. In a dry spell, with no rain falling, a burning tree
// sets the trees beside it alight, more readily downwind; rain slows it and stops it spreading. A tree that
// has burned stands charred for the rest of the run.

import { MAX_BURNING, MIN, SPREAD, STRIKE_NEAREST, STRIKE_RANGE, STRIKE_TREE, TREE_BURN } from '../content/balance.ts';
import { FIRE_MSG } from '../content/fireText.ts';
import { technique } from '../content/insights.ts';
import { who } from '../content/messages.ts';
import { F } from '../content/terrain.ts';
import { WEATHER } from '../content/weather.ts';
import { type ActionDef, receive } from './actionKit.ts';
import { has, take } from './inventory.ts';
import { learnTechnique } from './knowledge.ts';
import { say } from './log.ts';
import { chance, nextInt } from './rng.ts';
import { onScreen, sightOf } from './sight.ts';
import type { GameState, SimEvent, TreeFire } from './state.ts';
import { seasonDay } from './time.ts';
import { ALL, periodAt, skyNow } from './weather.ts';
import { idx, inBounds, type World } from './world.ts';

/** What burns: trees standing and fallen, young stands, and the dead snag. */
const BURNS = new Set<number>([F.conifer, F.aspen, F.stunted, F.thicket, F.snag, F.log]);

/** How readily each catches from a burning neighbour: resinous young stands most, aspens least. */
function catches(f: number): number {
  return f === F.thicket ? 1.5 : f === F.aspen ? 0.5 : f === F.log ? 0.8 : 1;
}

export function burningAt(s: GameState, tile: number): TreeFire | null {
  const b = s.wild?.burning;
  if (!b?.length) return null;
  const x = tile % 256;
  const y = (tile - x) / 256;
  return b.find((f) => f.x === x && f.y === y) ?? null;
}

export function burntAt(s: GameState, tile: number): boolean {
  return s.wild?.burnt[tile] !== undefined;
}

/** Something on this tile could burn now: a tree, a stand, the snag, a fallen trunk, not burning or burnt already. */
function canBurn(s: GameState, w: World, tile: number): boolean {
  return BURNS.has(w.feature[tile]!) && !burntAt(s, tile) && !burningAt(s, tile);
}

function ignite(s: GameState, x: number, y: number): void {
  s.wild ??= { burning: [], burnt: {} };
  const [lo, hi] = TREE_BURN;
  s.wild.burning.push({ x, y, until: s.tick + (lo + nextInt(s.rng.weather, hi - lo + 1)) * MIN });
  s.wild.burning.sort((a, b) => a.y - b.y || a.x - b.x);
}

/**
 * A flash of lightning: now and then it hits a tree near the survivor (never right beside them) and sets
 * it burning. Called for each flash; true if it struck.
 */
export function lightningTree(s: GameState, w: World, ev: SimEvent[], force = false): boolean {
  if (!force && !chance(s.rng.weather, STRIKE_TREE)) return false;
  const p = s.player;
  const span = 2 * STRIKE_RANGE + 1;
  for (let k = 0; k < 40; k++) {
    const x = p.x + nextInt(s.rng.weather, span) - STRIKE_RANGE;
    const y = p.y + nextInt(s.rng.weather, span) - STRIKE_RANGE;
    if (!inBounds(x, y) || Math.max(Math.abs(x - p.x), Math.abs(y - p.y)) < STRIKE_NEAREST) continue;
    const i = idx(x, y);
    if (w.feature[i] === F.log || !canBurn(s, w, i)) continue;
    ignite(s, x, y);
    const seen = Math.max(Math.abs(x - p.x), Math.abs(y - p.y)) <= Math.max(sightOf(s), 8) && onScreen(s, x, y);
    if (!s.sleep || s.sleep.awake) {
      say(s, FIRE_MSG.treeStruck(seen), ev);
      if (seen) ev.push({ type: 'seen', x, y });
    }
    return true;
  }
  return false;
}

/**
 * How dry the forest is, 0–1: the wet periods in the last day of the forecast soak it (four or more, not
 * at all dry), and early in the run, with the summer's green still in it, it burns less readily.
 */
function dryness(s: GameState): number {
  const now = periodAt(s.tick);
  let wet = 0;
  for (let p = Math.max(0, now - 8); p < now; p++) if (WEATHER[ALL[s.weather.f[p]!]!].wet) wet++;
  return Math.max(0, 1 - wet / 4) * (seasonDay(s, s.tick) < 12 ? 0.6 : 1);
}

const AROUND: readonly [number, number][] = [
  [-1, -1],
  [0, -1],
  [1, -1],
  [-1, 0],
  [1, 0],
  [-1, 1],
  [0, 1],
  [1, 1],
];

/** Each game minute: burning trees burn down (faster in rain), burn out, and in a dry spell spread. */
export function wildMinute(s: GameState, w: World, ev: SimEvent[]): void {
  const wf = s.wild;
  if (!wf?.burning.length) return;
  const sky = skyNow(s);
  const dry = sky.rain >= 0.3 ? 0 : dryness(s);
  const caught: [number, number][] = [];
  const out: TreeFire[] = [];
  for (const f of wf.burning) {
    if (sky.rain >= 0.5) f.until -= MIN / 2;
    if (s.tick >= f.until) {
      wf.burnt[idx(f.x, f.y)] = s.tick;
      out.push(f);
      continue;
    }
    if (dry <= 0 || wf.burning.length + caught.length >= MAX_BURNING) continue;
    for (const [dx, dy] of AROUND) {
      const x = f.x + dx;
      const y = f.y + dy;
      if (!inBounds(x, y)) continue;
      const i = idx(x, y);
      if (!canBurn(s, w, i) || caught.some(([cx, cy]) => cx === x && cy === y)) continue;
      // The wind carries it east (the valley's westerly), and further the harder it blows.
      const p = SPREAD * dry * catches(w.feature[i]!) * (1 + sky.wind * 1.5) * (dx > 0 ? 1 + sky.wind : 1);
      if (chance(s.rng.weather, p)) caught.push([x, y]);
    }
  }
  if (out.length) wf.burning = wf.burning.filter((f) => !out.includes(f));
  for (const [x, y] of caught) ignite(s, x, y);
  if (caught.length && (s.memory['fire-spread-said'] ?? -1e9) < s.tick - 60 * MIN && (!s.sleep || s.sleep.awake)) {
    const p = s.player;
    const where = caught.find(([x, y]) => Math.max(Math.abs(x - p.x), Math.abs(y - p.y)) <= Math.max(sightOf(s), 8) && onScreen(s, x, y));
    if (where) {
      s.memory['fire-spread-said'] = s.tick;
      say(s, FIRE_MSG.treeSpreads(), ev);
      ev.push({ type: 'seen', x: where[0], y: where[1] });
    }
  }
}

/** A burning tree within `r` tiles of (x, y), or null. */
export function treeFireNear(s: GameState, x: number, y: number, r: number): TreeFire | null {
  return s.wild?.burning.find((f) => Math.abs(f.x - x) <= r && Math.abs(f.y - y) <= r) ?? null;
}

export const WILD_ACTIONS: ActionDef[] = [
  {
    // Fire for the taking: a few glowing pieces carried away in bark, like the snag's (captured fire, SPEC 8.3).
    id: 'tree-embers',
    offer: (s, _w, t, front) => (front && burningAt(s, t) && has(s, 'bark') ? 'Take embers from the burning tree' : null),
    minutes: 5,
    done: (s, _w, t, ev) => {
      if (!burningAt(s, t) || !take(s, 'bark', 1)) return;
      say(s, FIRE_MSG.treeEmbers(who(s.protagonist)), ev);
      receive(s, 'ember-pouch', 1, ev, undefined, s.tick);
      learnTechnique(s, 'carry-embers', technique('carry-embers').learned, ev);
    },
  },
];
