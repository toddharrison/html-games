// The seasons (SPEC 6.5, 12.1; 2026-11-28): how the valley changes through a run, worked out from the
// run's own forecast and the snowline's schedule (`snowBand`), so it's the same for a seed and needs
// nothing saved. Looks only for now: the renderer draws it; nothing in the simulation reads it yet.
//
// - Snow lies on each band of height as a depth that every snowy spell adds to and sunny spells melt
//   back. A band first gets snow in the week before the snowline reaches it (dustings that melt off in
//   the next warm spell), then it lies, deepening with each storm.
// - Meadow grass cures from green to tan, from the top of the valley down, before the snow.
// - The rivers drop as the melt stops, then ice in from their banks (fast water last).
// - The lake freezes in from its shores late in the run.

import { MIN, START_MINUTE } from '../content/balance.ts';
import { PERIOD_HOURS, SNOW_FROM, SNOW_STEP, WEATHER, type WeatherId } from '../content/weather.ts';
import type { GameState } from './state.ts';
import { clock, seasonDay, seasonOffset } from './time.ts';
import { ALL, periodAt } from './weather.ts';

export interface Season {
  /** The day of the run. */
  day: number;
  /** Snow depth on each band (0 the valley floor to 3 alpine): 0 bare, about 1 a full cover, up to 6. */
  depth: number[];
  /** How cured the grass is on each band: 0 green, 1 tan. */
  cure: number[];
  /** How far the ice reaches out from the lake's shores, in tiles. */
  lakeIce: number;
  /** How far the rivers have dropped since the summer's melt: 0 full, 1 at their winter low. */
  low: number;
  /** A short key that changes when any of the above changes enough to see. */
  key: string;
}

/** How much snow a three-hour period of each weather lays, where it falls as snow. */
const FALL: Partial<Record<WeatherId, number>> = { drizzle: 0.15, rain: 0.35, thunderstorm: 0.45, severe: 0.8 };
/** How many days before the snowline reaches a band its first dustings come. */
const DUSTING_DAYS = 7;
/** Most snow that lies, in the same units. */
const MAX_DEPTH = 6;

/** The day the snowline reaches a band, and snow begins to lie there (`snowBand`). */
export function snowFrom(band: number): number {
  return SNOW_FROM + (3 - band) * SNOW_STEP;
}

const PERIOD_TICKS = PERIOD_HOURS * 60 * MIN;

/** The day of the run a forecast period starts on (the periods before the crash count as day 1). */
function periodDay(p: number, offset: number): number {
  const tick = p * PERIOD_TICKS - START_MINUTE * MIN;
  return (tick < 0 ? 1 : clock(tick).day) + offset;
}

/** Snow depth on each band now: every period so far, in order, laying snow or melting it. */
export function snowpack(s: GameState): number[] {
  const depth = [0, 0, 0, 0];
  const f = s.weather.f;
  const last = Math.min(f.length - 1, periodAt(s.tick));
  for (let p = Math.max(0, periodAt(0) - 8); p <= last; p++) {
    const id = ALL[f[p]!]!;
    const day = periodDay(p, seasonOffset(s));
    const hour = (p * PERIOD_HOURS) % 24;
    const sunny = id === 'clear' && hour >= 9 && hour < 18;
    for (let b = 0; b < 4; b++) {
      const from = snowFrom(b);
      if (day < from - DUSTING_DAYS) continue;
      // Before the snowline reaches it, what falls is wet and melts in any break; after, it lies, and
      // only a sunny spell eats into it, less as the season gets on.
      if (WEATHER[id].wet) depth[b] = Math.min(MAX_DEPTH, depth[b]! + (FALL[id] ?? 0) * (day < from ? 0.6 : 1));
      const early = day < from;
      const melt = early ? (WEATHER[id].wet ? 0.02 : sunny ? 0.45 : 0.12) : sunny ? Math.max(0, 0.12 - (day - from) * 0.01) : 0;
      depth[b] = Math.max(0, depth[b]! - melt);
    }
  }
  return depth;
}

/** How cured the meadow grass is on a band on a day: from day 16 up high to day 31 on the floor, over two weeks. */
export function cure(day: number, band: number): number {
  const start = 16 + (3 - band) * 5;
  return Math.max(0, Math.min(1, (day - start) / 14));
}

/** How far the lake has frozen in from its shores, in tiles: from day 58, three tiles by day 70. */
export function lakeIce(day: number): number {
  return Math.max(0, Math.min(3, ((day - 58) / 12) * 3));
}

/**
 * How far the glacier- and snow-fed rivers have dropped (2026-11-28): they run high in late summer, and
 * fall away once the nights freeze and the ice stops melting, from about day 22, to their winter low by
 * about day 47. The big streams keep flowing on what the ground and the lake give them.
 */
export function lowWater(day: number): number {
  return Math.max(0, Math.min(1, (day - 22) / 25));
}

/** The season now. */
export function seasonAt(s: GameState): Season {
  const day = seasonDay(s, s.tick);
  const depth = snowpack(s);
  const cures = [0, 1, 2, 3].map((b) => cure(day, b));
  const ice = lakeIce(day);
  const low = lowWater(day);
  const q = (v: number, step: number) => Math.round(v / step);
  const key = `${depth.map((d) => q(d, 0.1)).join('.')}/${cures.map((c) => q(c, 0.1)).join('.')}/${q(ice, 0.5)}/${q(low, 0.05)}`;
  return { day, depth, cure: cures, lakeIce: ice, low, key };
}
