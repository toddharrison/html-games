// The fight rule (SPEC 16.1), rolled on the `fights` stream. Every 10 ticks there is an exchange: each body with a
// mind of its own (sim/minds.ts) that is not broken, down, asleep, or held fast strikes one foe it touches (the one
// that last struck at it, else the nearest; `foeOf`). The foes are chosen first, so the strikes of one exchange are
// as at once. The body the player drives strikes no blow: the scientist's weapon is the carried device (SPEC 16.6).
// - To hit: 50% + 5% × (striker's speed − target's speed), +20% on a target down or asleep, kept to 10–90%.
// - A blow: 20 × striker's strength ÷ target's mass (rounded down) + weapon − armour, × spread (50% to 150% in steps
//   of 10, each even odds), rounded down, at least 1. It lands through `hurt` (sim/harm.ts), so a blow downs and
//   kills as any harm does, and makes a `blow` noise at the struck body.
// - At the end of the exchange, every body in it whose harm is 10 × its nerve or more breaks and runs; the driven
//   body never breaks.
// A strike at the driven body breaks off its station work, hit or miss. What the screens read is each body's
// `fight` (sim/body.ts). The notebook gets a line when a body first strikes at another, and when one breaks.

import { nextInt } from '@html-games/core';
import { FIGHTS } from '../content/fights.ts';
import type { Body } from './body.ts';
import { hurt, lying, named } from './harm.ts';
import { writeLine } from './hook/notebook.ts';
import { foeOf, ownMind } from './minds.ts';
import { noise } from './noise.ts';
import type { GameState } from './state.ts';

/** The chance in percent that `a` hits `t`. */
export function toHit(a: Body, t: Body): number {
  const p = FIGHTS.toHit + FIGHTS.perSpeed * (a.speed - t.speed) + (lying(t) || t.asleep ? FIGHTS.helpless : 0);
  return Math.max(FIGHTS.minHit, Math.min(FIGHTS.maxHit, p));
}

/** The harm of a blow from `a` on `t` at a spread in percent: at least 1. */
export function blowHarm(a: Body, t: Body, spread: number): number {
  const base = Math.floor((FIGHTS.blow * a.strength) / t.mass) + a.weapon - t.armour;
  return Math.max(1, Math.floor((base * spread) / 100));
}

/** A spread in percent, rolled on the fights stream: 50 to 150 in steps of 10, each even odds. */
function rollSpread(s: GameState): number {
  return FIGHTS.spreadLow + FIGHTS.spreadStep * nextInt(s.rng.fights, FIGHTS.spreadSteps);
}

/** `a` strikes at `t`: to hit, then the blow's harm (see the header). */
function strike(s: GameState, a: Body, t: Body): void {
  if (a.fight.strike?.target !== t.id) writeLine(s, null, [{ key: 'body.fight.attacked', slots: { who: named(s, a), whom: named(s, t) } }]);
  const hit = nextInt(s.rng.fights, 100) < toHit(a, t);
  a.fight.strike = { tick: s.tick, target: t.id, hit };
  t.fight.struckBy = a.id;
  if (t.id === s.scientist.body) s.scientist.at = null;
  if (!hit) return;
  const n = blowHarm(a, t, rollSpread(s));
  t.fight.hitAt = s.tick;
  noise(s, { kind: 'blow', x: t.x, y: t.y, body: t.id });
  hurt(s, t, n, 'blow');
}

/** An exchange every 10 ticks (see the header). */
export function tickFights(s: GameState): void {
  if (s.tick % FIGHTS.exchangeTicks !== 0) return;
  const blows: [Body, Body][] = [];
  for (const b of s.bodies) {
    if (!ownMind(s, b)) continue;
    const foe = foeOf(s, b, true);
    if (foe) blows.push([b, foe]);
  }
  for (const [a, t] of blows) strike(s, a, t);
  const inIt: Body[] = [];
  for (const [a, t] of blows) for (const b of [a, t]) if (!inIt.includes(b)) inIt.push(b);
  for (const b of inIt) {
    if (b.id === s.scientist.body || b.fight.broken || lying(b) || b.harm < FIGHTS.breakAt * b.nerve) continue;
    b.fight.broken = true;
    writeLine(s, null, [{ key: 'body.fight.broke', slots: { who: named(s, b) } }]);
  }
}
