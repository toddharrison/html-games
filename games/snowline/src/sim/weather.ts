// Weather (SPEC 6.5). The whole forecast is drawn at the start of a run from the seed's `weather` stream:
// a state for every three hours, from the transition odds adjusted for the time of day and the week,
// with the severe storm placed once in its window. It never depends on what the player does, so tests
// can say "seed X rains on day 4". Signs before storms are dealt (6.6): some foretell, some are noise,
// and the journal tallies each against what followed.

import { SIGNS } from '../content/decks.ts';
import { WEATHER_TEXT } from '../content/weatherText.ts';
import {
  FORECAST_DAYS,
  PERIOD_HOURS,
  SEVERE_WINDOW,
  SIGN_LEAD,
  SNOW_FROM,
  SNOW_STEP,
  STORMY,
  TRANSITIONS,
  WEATHER,
  WEATHER_IDS,
  type WeatherId,
} from '../content/weather.ts';
import { BAND_COOLING, BLOWING, DAY, DAY_CURVE, HOUR, MIN, NIGHT_POOLING, SEASON_BASE, SEASON_COOLING, START_MINUTE, WEATHER_EASE } from '../content/balance.ts';
import { T } from '../content/terrain.ts';
import { learn, see } from './knowledge.ts';
import { say } from './log.ts';
import { recall, remember } from './memory.ts';
import { chance, nextFloat, nextRange, type RngState } from './rng.ts';
import type { Fire, GameState, SimEvent } from './state.ts';
import { clock, seasonDay, seasonOffset } from './time.ts';
import { idx, type World } from './world.ts';

/** Every weather id, in the order the forecast stores them. */
export const ALL: readonly WeatherId[] = [...WEATHER_IDS, 'severe'];
const PERIOD_TICKS = PERIOD_HOURS * HOUR;

/** The forecast for a run: one weather per three-hour period from midnight before day 1. */
/** The great storm lasts four periods (15:00 to 03:00), from this period of its day. */
export const STORM_PERIODS = 4;
export function stormFirst(severeDay: number): number {
  return (severeDay - 1) * 8 + 5;
}

/** A run with no great storm (`RunOptions.noStorm`): its periods are heavy rain instead. */
export function calmStorm(s: GameState): void {
  s.weather.f = s.weather.f.map((v) => (ALL[v] === 'severe' ? ALL.indexOf('rain') : v));
}

export function makeForecast(rng: RngState): { f: number[]; severeDay: number } {
  const periods = FORECAST_DAYS * (24 / PERIOD_HOURS);
  const f: number[] = [];
  let cur: WeatherId = 'clear';
  for (let p = 0; p < periods; p++) {
    const hour = (p * PERIOD_HOURS) % 24;
    const week = Math.floor(p / (7 * 8));
    const odds = TRANSITIONS[cur as Exclude<WeatherId, 'severe'>];
    const options: [WeatherId, number][] = [];
    for (const id of WEATHER_IDS) {
      let w = odds[id] ?? 0;
      if (w === 0) continue;
      if (hour >= 12 && hour < 18 && (id === 'thunderstorm' || id === 'cloudy')) w *= 2;
      if (hour >= 6 && hour < 12 && id === 'clear') w *= 1.6;
      if (hour >= 3 && hour < 9 && id === 'fog') w *= 1.8;
      if (id === 'rain' || id === 'drizzle' || id === 'wind') w *= 1 + week * 0.12;
      options.push([id, w]);
    }
    let total = 0;
    for (const [, w] of options) total += w;
    let r = nextFloat(rng) * total;
    let pick: WeatherId = options[0]![0];
    for (const [id, w] of options) {
      r -= w;
      if (r < 0) {
        pick = id;
        break;
      }
    }
    cur = pick;
    f.push(ALL.indexOf(cur));
  }
  // The severe storm: an afternoon and night in its window.
  const severeDay = nextRange(rng, SEVERE_WINDOW[0], SEVERE_WINDOW[1]);
  const first = stormFirst(severeDay);
  for (let p = first; p < first + STORM_PERIODS && p < periods; p++) f[p] = ALL.indexOf('severe');
  // Before it, the sky builds.
  if (first - 1 >= 0) f[first - 1] = ALL.indexOf('cloudy');
  return { f, severeDay };
}

/** Did the wind blow hard (BLOWING) in any forecast period after the one holding `since`, up to now? */
export function blewSince(s: GameState, since: number): boolean {
  const f = s.weather.f;
  const last = Math.min(f.length - 1, periodAt(s.tick));
  for (let p = periodAt(since) + 1; p <= last; p++) if (WEATHER[ALL[f[p]!]!].wind >= BLOWING) return true;
  return false;
}

/**
 * Did it rain or snow (a wet period) in any forecast period from the one holding `from` up to now? With
 * `after`, only in the periods after that one.
 */
export function wetSince(s: GameState, from: number, after = false): boolean {
  const f = s.weather.f;
  const last = Math.min(f.length - 1, periodAt(s.tick));
  for (let p = Math.max(0, periodAt(from) + (after ? 1 : 0)); p <= last; p++) if (WEATHER[ALL[f[p]!]!].wet) return true;
  return false;
}

/** The forecast period at a tick. */
export function periodAt(tick: number): number {
  return Math.floor((START_MINUTE * MIN + tick) / PERIOD_TICKS);
}

export function weatherAt(s: GameState, tick = s.tick): WeatherId {
  const f = s.weather.f;
  const v = f[Math.min(f.length - 1, periodAt(tick))];
  return ALL[v ?? 0]!;
}

/**
 * The sky now, part by part: the forecast's kind, with any part the dev panel has set laid over it
 * (`GameState.dev.sky`). Everything that asks what the weather is doing now reads this; what the forecast
 * says (the great storm, the signs, the snowpack, driftwood after a blow) still reads `weatherAt`.
 */
export interface Sky {
  /** The forecast's kind. */
  id: WeatherId;
  /** What the HUD calls it. */
  name: string;
  /** Degrees added to the air, by day and by night (the forecast's). */
  day: number;
  night: number;
  wind: number;
  /** How hard it falls, 0–1; `wet` when it's more than 0. */
  rain: number;
  wet: boolean;
  /** Snow or rain, when set by hand; otherwise the height and the cold decide (`weatherNow`). */
  snow?: boolean;
  /** 0 none, 1 far off, 2 overhead with lightning. Left at -1 by the forecast: then it's worked out from what's coming (`hear`). */
  thunder: number;
  fog: number;
  gloom: number;
  /** A clear sky: sun to burn and a mirror to flash. */
  clear: boolean;
  /** Any part set by hand. */
  set: boolean;
}

/**
 * The forecast's wind, rain, fog, and cloud now: a new period's come on over `WEATHER_EASE` minutes from
 * the last one's, slowly at first (smoothstep), so rain starts as a few drops and builds, and stops the same way.
 */
function eased(s: GameState): { wind: number; rain: number; fog: number; gloom: number } {
  const d = WEATHER[weatherAt(s)];
  const since = ((START_MINUTE * MIN + s.tick) % PERIOD_TICKS) / MIN;
  if (since >= WEATHER_EASE || periodAt(s.tick) === 0) return d;
  const p = WEATHER[weatherAt(s, s.tick - (since + 1) * MIN)];
  const k = since / WEATHER_EASE;
  const t = k * k * (3 - 2 * k);
  const mix = (a: number, b: number) => a + (b - a) * t;
  return { wind: mix(p.wind, d.wind), rain: mix(p.rain, d.rain), fog: mix(p.fog, d.fog), gloom: mix(p.gloom, d.gloom) };
}

export function skyNow(s: GameState): Sky {
  const id = weatherAt(s);
  const d = WEATHER[id];
  const e = eased(s);
  const o = s.dev?.sky;
  if (!o) return { id, name: d.name, day: d.day, night: d.night, wind: e.wind, rain: e.rain, wet: e.rain > 0, thunder: d.thunder ? 2 : -1, fog: e.fog, gloom: e.gloom, clear: id === 'clear', set: false };
  const wind = o.wind ?? e.wind;
  const rain = o.rain ?? e.rain;
  const fog = o.fog ?? e.fog;
  const gloom = o.cloud ?? e.gloom;
  const thunder = o.thunder ?? (d.thunder ? 2 : -1);
  const wet = rain > 0;
  const clear = gloom < 0.05 && !wet && fog < 0.05;
  const words = [
    wet ? `${rain < 0.25 ? 'light ' : rain >= 0.85 ? 'heavy ' : ''}${o.snow ? 'snow' : rain < 0.5 && o.snow === undefined ? 'drizzle' : 'rain'}` : '',
    thunder === 2 ? 'thunder' : thunder === 1 ? 'thunder far off' : '',
    wind >= 0.8 ? 'gale' : wind >= 0.5 ? 'windy' : wind >= 0.25 ? 'breezy' : '',
    fog >= 0.4 ? 'fog' : fog >= 0.1 ? 'mist' : '',
  ].filter(Boolean);
  if (!words.length) words.push(clear ? 'clear' : gloom >= 0.2 ? 'overcast' : 'some cloud');
  return { id, name: `${words.join(', ')} (set)`, day: d.day, night: d.night, wind, rain, wet, snow: o.snow, thunder, fog, gloom, clear, set: true };
}

/** The lowest band with lying snow and snowfall: 4 is none yet, 0 is snow down to the lake (SPEC 6.5). */
export function snowBand(s: Pick<GameState, 'options'>, tick: number): number {
  const day = seasonDay(s, tick);
  if (day < SNOW_FROM) return 4;
  return Math.max(0, 3 - Math.floor((day - SNOW_FROM) / SNOW_STEP));
}

/**
 * The air's temperature at a tile before the weather (roughly degrees): the season cooling day by day,
 * the time of day, the height, and cold air pooling on the valley floor at night.
 */
export function baseAir(s: GameState, band: number): number {
  const c = clock(s.tick);
  const h = c.hour;
  const m = c.minute - h * 60;
  const curve = DAY_CURVE[h]! + ((DAY_CURVE[h + 1]! - DAY_CURVE[h]!) * m) / 60;
  const night = h < 6 || h >= 21;
  // Days into the season (the crash's date: `seasonOffset`).
  const days = ((s.tick / DAY) | 0) + seasonOffset(s);
  return SEASON_BASE - SEASON_COOLING * days + curve - BAND_COOLING * band - (night && band === 0 ? NIGHT_POOLING : 0);
}

/** Is what's falling in a band snow? Where the snowline has come down to, and anywhere it's freezing (2026-11-28). */
export function snowingAt(s: GameState, band: number, sky = skyNow(s)): boolean {
  const h = clock(s.tick).hour;
  const night = h < 6 || h >= 21;
  return sky.wet && (sky.snow ?? (band >= snowBand(s, s.tick) || baseAir(s, band) + (night ? sky.night : sky.day) < 0.5));
}

/** The weather where the survivor stands. */
export function weatherNow(s: GameState, w?: World): { temp: number; wind: number; wetting: boolean; hot: boolean; snow: boolean; fog: number } {
  const sky = skyNow(s);
  const h = clock(s.tick).hour;
  const night = h < 6 || h >= 21;
  const band = w ? w.band[idx(s.player.x, s.player.y)]! : 0;
  const snow = snowingAt(s, band, sky);
  return {
    temp: (night ? sky.night : sky.day) - (snow ? 3 : 0),
    wind: sky.wind * (1 + band * 0.15),
    wetting: sky.wet,
    hot: sky.clear && h >= 10 && h < 17,
    snow,
    fog: sky.fog,
  };
}

/** Is this fire out in the rain? A fire under the overhang or a lean-to is covered. */
export function rainOn(s: GameState, w: World, f: Fire): boolean {
  if (!skyNow(s).wet) return false;
  for (let dy = -1; dy <= 1; dy++) {
    for (let dx = -1; dx <= 1; dx++) {
      const x = f.x + dx;
      const y = f.y + dy;
      if (w.terrain[idx(x, y)] === T.shelter && Math.abs(dx) + Math.abs(dy) <= 1) return false;
      if (s.builds.some((b) => (b.kind === 'lean-to' || b.kind === 'hut') && b.x === x && b.y === y)) return false;
    }
  }
  return true;
}

function stormWithin(s: GameState, fromTick: number, hours: number): boolean {
  for (let t = fromTick; t <= fromTick + hours * HOUR; t += PERIOD_TICKS / 3) if (STORMY.includes(weatherAt(s, t))) return true;
  return false;
}

/** Each game minute: signs, lightning, and a thunderstorm's toll at night. */
export function weatherMinute(s: GameState, w: World, ev: SimEvent[], strike: () => void, strikeTree: () => boolean): void {
  const c = clock(s.tick);
  const id = weatherAt(s);
  const awake = !s.sleep || s.sleep.awake;

  // A new period: the sky changes, and signs may show.
  if (periodAt(s.tick) !== periodAt(s.tick - MIN)) {
    const prev = weatherAt(s, s.tick - MIN);
    if (prev !== id && awake) say(s, (weatherNow(s, w).snow ? WEATHER_TEXT.snowChange[id] : undefined) ?? WEATHER_TEXT.change[id], ev);
    ev.push({ type: 'weather', id });
    if (awake && c.hour >= 5 && c.hour < 22) showSigns(s, ev);
  }

  // Lightning in a thunderstorm; it may set the split snag smouldering (captured fire, SPEC 8.3).
  // One fire at most from each storm (2026-11-28, the user: "no multiple fires per lightning storm"): once
  // a flash has set the snag or a tree alight, the rest of that storm's flashes only flash.
  const overhead = skyNow(s).thunder === 2;
  if (overhead && chance(s.rng.weather, 1 / 40)) {
    const flash: SimEvent = { type: 'lightning' };
    ev.push(flash);
    const storm = stormStart(s);
    if (s.memory['storm-fire'] !== storm) {
      const had = s.smoulder;
      if (!s.smoulder && chance(s.rng.weather, 0.12)) strike();
      // Or it hits a tree near the survivor and sets it burning (sim/wildfire.ts): a crack at once, close by.
      else if (strikeTree()) flash.near = true;
      if (flash.near || (s.smoulder && s.smoulder !== had)) s.memory['storm-fire'] = storm;
    }
  }
  if (overhead && id !== 'severe' && (c.hour >= 21 || c.hour < 5)) s.vitals.morale = Math.max(0, s.vitals.morale - 0.03);

  // Signs come due: did a storm follow?
  const due = s.pending.filter((p) => p.kind === 'sign' && p.t <= s.tick);
  if (due.length) {
    s.pending = s.pending.filter((p) => !due.includes(p));
    for (const p of due) judgeSign(s, p.d, p.t - (SIGN_LEAD + 3) * HOUR, ev);
  }
  void w;
}

/** The forecast period this storm began in: back through the thundery periods before this one (this one, if it's set by hand). */
function stormStart(s: GameState): number {
  let p = Math.min(s.weather.f.length - 1, periodAt(s.tick));
  while (p > 0 && WEATHER[ALL[s.weather.f[p - 1]!]!].thunder && WEATHER[ALL[s.weather.f[p]!]!].thunder) p--;
  return p;
}

function showSigns(s: GameState, ev: SimEvent[]): void {
  const storm = stormWithin(s, s.tick + HOUR, SIGN_LEAD);
  SIGNS.forEach((_, i) => {
    const foretells = s.rules.signs[i] === 'foretells';
    const p = foretells ? (storm ? 0.7 : 0.04) : 0.1;
    if (!chance(s.rng.weather, p)) return;
    see(s, 'sign', i);
    say(s, WEATHER_TEXT.sign[i]!, ev);
    s.pending.push({ t: s.tick + (SIGN_LEAD + 3) * HOUR, kind: 'sign', d: i });
  });
}

/** The journal's tally for a sign (SPEC 6.5): after a few, a suspicion; after more, it's known. */
function judgeSign(s: GameState, i: number, seenAt: number, ev: SimEvent[]): void {
  const hit = stormWithin(s, seenAt, SIGN_LEAD + 3);
  remember(s, hit ? `sign-hit:${i}` : `sign-miss:${i}`);
  const hits = recall(s, `sign-hit:${i}`);
  const misses = recall(s, `sign-miss:${i}`);
  const n = hits + misses;
  if (n < 2) return;
  const value = hits > misses ? 'foretells' : 'noise';
  const sure = n >= 4 && (value === 'foretells' ? misses <= 1 : hits <= 1);
  learn(s, 'sign', i, sure ? 'known' : 'suspected', value, `${hits} of ${n} times a storm followed`, ev);
}
