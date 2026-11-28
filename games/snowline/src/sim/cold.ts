// The cold in the body (SPEC 7.1, 7.7; 2026-11-28): hypothermia and frostbite, each game minute.
//
// Hypothermia follows the warmth down: below 15 it comes on, as bad as the warmth is low, and once warm
// again it eases only slowly (faster by a fire). It makes work clumsy and walking slow (the conditions'
// own `clumsy` and `slow`), fire hard to light (sim/fire.ts), and at its worst, sleeping out in it
// without a fire drains health on top of the cold itself.
//
// Frostbite builds on the hands and the feet below freezing: faster in wind, wet, or wading in icy
// water, slower with warm layers on, the hands slower tucked in asleep. It goes cold, then numb
// (frostnip, which warms away quickly), then frostbitten (which heals over days, slowly, by a fire).
// Past 80 some of it never comes back: the hands stay a little clumsy, the feet a little slow, for the
// rest of the run. Thawing and then freezing again does the most harm, and can bring infection.
//
// Warnings are left for sim/thoughts.ts to say at once when the kid is awake (`cold-pend:<id>`).

import { DAY, MIN } from '../content/balance.ts';
import { CONDITIONS, type ConditionId } from '../content/conditions.ts';
import { say } from './log.ts';
import { FLAG, T } from '../content/terrain.ts';
import { chance } from './rng.ts';
import type { Condition, GameState, SimEvent } from './state.ts';
import { idx, type World } from './world.ts';

/** What the body minute already knows about the cold where the survivor is. */
interface ColdContext {
  /** How cold it feels (air, a fire's warmth, shelter, a bed). */
  feel: number;
  /** How much a fire is warming the survivor (0 none). */
  fire: number;
  /** The wind, and how much shelter keeps it off (0–1). */
  wind: number;
  shelterWind: number;
  asleep: boolean;
}

/** Below this, the hands and feet start to freeze. */
const FREEZING = 0;
/** Hypothermia comes on below this warmth, and eases above `WARM_AGAIN`. */
const HYPO_BELOW = 15;
const WARM_AGAIN = 25;
/** Frostbite's thresholds: numb from 35 (frostnip), frostbitten from 60, lasting harm from 80. */
const NUMB = 35;
/** Frostbite shows ("cold fingers") from here; below it, it comes and goes unremarked. */
const NOTICED = 15;
const BITTEN = 60;
const LASTING = 80;
/** The most lasting harm: work this much slower with the hands, walking with the feet. */
const LASTING_MAX = 0.25;

function condition(s: GameState, id: ConditionId): Condition | undefined {
  return s.conditions.find((c) => c.id === id);
}

/** Find or start a condition run by these rules (it ends only when its severity reaches 0). */
function begin(s: GameState, id: ConditionId): Condition {
  let c = condition(s, id);
  if (!c) {
    c = { id, sev: 0, since: s.tick, until: s.tick + 365 * DAY };
    s.conditions.push(c);
  }
  return c;
}

/** It's over: gone from the body, and said so if it was ever noticeable. */
function end(s: GameState, c: Condition, felt: boolean, ev: SimEvent[]): void {
  s.conditions = s.conditions.filter((x) => x !== c);
  if (felt) say(s, CONDITIONS[c.id].ends, ev);
}

/** Leave a warning for the next waking minute. */
function warn(s: GameState, id: string): void {
  s.memory[`cold-pend:${id}`] = 1;
}

/** The lasting harm to the hands or feet, 0 to `LASTING_MAX`. */
export function lastingFrost(s: GameState, part: 'hands' | 'feet'): number {
  return s.memory[`frost-lasting-${part}`] ?? 0;
}

/** How badly the cold has the hands now, 0–1 each: for the fire's odds. */
export function coldGrip(s: GameState): { hypothermia: number; hands: number } {
  const sev = (id: ConditionId) => (condition(s, id)?.sev ?? 0) / 100;
  return { hypothermia: sev('hypothermia'), hands: sev('frostbite-hands') };
}

/** One game minute of the cold. Returns extra harm to health this minute (sleeping out in severe hypothermia). */
export function coldMinute(s: GameState, w: World, ctx: ColdContext, ev: SimEvent[]): number {
  const v = s.vitals;
  const p = s.player;
  let harm = 0;

  // Hypothermia: as bad as the warmth is low; once warm again, slowly better.
  let hypo = condition(s, 'hypothermia');
  if (v.warmth < HYPO_BELOW) {
    hypo = begin(s, 'hypothermia');
    hypo.sev = Math.max(hypo.sev, ((HYPO_BELOW - v.warmth) / HYPO_BELOW) * 100);
  } else if (hypo && v.warmth > WARM_AGAIN) {
    hypo.sev = Math.max(0, hypo.sev - (ctx.fire > 0 ? 0.9 : 0.3));
    if (hypo.sev <= 0) {
      end(s, hypo, true, ev);
      hypo = undefined;
    }
  }
  if (hypo && hypo.sev > 0) {
    warn(s, 'hypothermia');
    if (hypo.sev >= 70) {
      warn(s, 'hypothermia-severe');
      if (ctx.asleep && ctx.fire <= 0) harm += 0.1;
    }
  }

  // Frostbite, on the hands and the feet.
  const here = idx(p.x, p.y);
  const wading = (w.terrain[here] === T.shallows || w.terrain[here] === T.stream || w.terrain[here] === T.gravel) && !(w.flags[here]! & FLAG.bridge);
  const layers = s.inventory.some((i) => i.k === 'warm-layers') ? 0.5 : 1;
  const wind = 1 + ctx.wind * 0.8 * (1 - ctx.shelterWind);
  for (const part of ['hands', 'feet'] as const) {
    const id: ConditionId = part === 'hands' ? 'frostbite-hands' : 'frostbite-feet';
    let rate = 0;
    if (ctx.feel < FREEZING && ctx.fire <= 0) {
      const wet = 1 + p.wet / (part === 'hands' ? 100 : 60);
      const tucked = ctx.asleep ? (part === 'hands' ? 0.5 : 0.8) : 1;
      rate = (FREEZING - ctx.feel) * 0.01 * wind * wet * layers * tucked;
    }
    // Wading in icy water on a cold day numbs the feet, the more the colder it is.
    if (part === 'feet' && wading && ctx.feel < 2) rate += 0.1 + (2 - ctx.feel) * 0.02;
    const bittenKey = `frost-bitten-${part}`;
    const thawKey = `frost-thawed-${part}`;
    if (rate > 0) {
      const c = begin(s, id);
      c.sev = Math.min(100, c.sev + rate);
      if (c.sev >= NOTICED) s.memory[`frost-felt-${part}`] = 1;
      if (c.sev >= NUMB && !s.memory[bittenKey]) warn(s, `numb-${part}`);
      if (c.sev >= BITTEN) {
        if (!s.memory[bittenKey]) warn(s, `frostbite-${part}`);
        s.memory[bittenKey] = 1;
      }
      if (c.sev > LASTING) s.memory[`frost-lasting-${part}`] = Math.max(lastingFrost(s, part), ((c.sev - LASTING) / (100 - LASTING)) * LASTING_MAX);
      // Freezing again after a thaw: the worst harm, and it can go bad.
      if (s.memory[thawKey] && s.memory[bittenKey]) {
        delete s.memory[thawKey];
        c.sev = Math.min(100, c.sev + 10);
        if (chance(s.rng.health, 0.35)) {
          const inf = condition(s, 'infection');
          if (inf) inf.sev = Math.min(100, inf.sev + 20);
          else s.conditions.push({ id: 'infection', sev: 35, since: s.tick + 12 * 60 * MIN, until: s.tick + 12 * 60 * MIN + 4 * DAY });
        }
      }
      continue;
    }
    // Warming: frostnip warms away; frostbite heals over days, slowly, best by a fire.
    const c = condition(s, id);
    if (!c) continue;
    const warm = ctx.fire > 0 || ctx.feel >= FREEZING + 5;
    if (!warm) continue;
    const bitten = !!s.memory[bittenKey];
    c.sev = Math.max(0, c.sev - (bitten ? (ctx.fire > 0 ? 0.012 : 0.005) : ctx.fire > 0 ? 0.6 : 0.2));
    if (bitten) s.memory[thawKey] = 1;
    if (c.sev <= 0) {
      end(s, c, !!s.memory[`frost-felt-${part}`], ev);
      if (lastingFrost(s, part) > 0) warn(s, `lasting-${part}`);
      delete s.memory[bittenKey];
      delete s.memory[thawKey];
      delete s.memory[`frost-felt-${part}`];
    }
  }
  return harm;
}
