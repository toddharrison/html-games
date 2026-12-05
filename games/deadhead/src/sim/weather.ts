// Weather (SPEC 5.11.2, M5L): space has it, and each kind has a cause, a place, a start, and an end. A flare
// season where a star flares (5.10.2): comms dead, more flares off the hull, hulls lying over in port. A storm
// on a world with air: no entry, and nobody lands or lifts. A front on a lane that crosses a region (5.10.4):
// the region thick over it for some weeks, the lane that many days longer. Rolls on the `weather` stream;
// `content/sky.ts` WEATHER; `GameState.weather`. This file reads only the state, so the fleet and the course
// can ask it without a loop of imports.

import { WEATHER } from '../content/sky.ts';
import { DAY } from '../content/tuning.ts';
import { nextInt, nextRange } from './rng.ts';
import type { GameState, Weather } from './state.ts';

const on = (w: Weather, now: number) => w.from <= now && now < w.until;

/** Is there a flare season in that system now? */
export function flareIn(s: GameState, system: number, now = s.time): boolean {
  return s.weather.some((w) => w.kind === 'flare' && w.system === system && on(w, now));
}

/** Is that port shut by a storm now? */
export function stormAt(s: GameState, place: number, now = s.time): boolean {
  return s.weather.some((w) => w.kind === 'storm' && w.place === place && on(w, now));
}

/** Does a hull at that port lie over today (SPEC 5.11.2): a storm over it, or its star flaring? */
export function liesOver(s: GameState, place: number, now = s.time): boolean {
  return s.weather.length > 0 && (stormAt(s, place, now) || flareIn(s, s.sector.places[place]!.system, now));
}

/** The weather a port would know of (SPEC 5.11.2): its own system's, and the fronts on the lanes out of it. */
export function weatherAt(s: GameState, place: number): Weather[] {
  const sec = s.sector;
  const system = sec.places[place]!.system;
  return s.weather.filter((w) => {
    if (!on(w, s.time)) return false;
    if (w.kind === 'front') return sec.lanes[w.lane]!.a === system || sec.lanes[w.lane]!.b === system;
    return w.system === system;
  });
}

/** A day of the weather: what is over ends (a front gives the lane its days back), and what has cause to may begin. */
export function weatherDay(s: GameState, now = s.time): void {
  const sec = s.sector;
  const r = s.rng.weather;
  for (const w of s.weather) {
    if (w.until > now || w.kind !== 'front') continue;
    const l = sec.lanes[w.lane]!;
    l.days -= w.more;
    l.slow = Math.max(0, (l.slow ?? 0) - w.more);
  }
  s.weather = s.weather.filter((w) => w.until > now);
  const days = (span: readonly [number, number]) => nextRange(r, span[0], span[1]) * DAY;
  // Flares: a star that flares has its seasons.
  for (const y of sec.systems) {
    const points = y.star ? y.star.flare + (y.star.pulsing ? 1 : 0) : 0;
    if (points <= 0 || y.charted < 0 || flareIn(s, y.id, now)) continue;
    if (nextInt(r, 1000) < points * WEATHER.flare.perDay) s.weather.push({ kind: 'flare', system: y.id, place: -1, lane: -1, from: now, until: now + days(WEATHER.flare.days), more: 0 });
  }
  // Storms: over a port on a world with air.
  for (const port of sec.ports) {
    if (port.approach !== 'entry' || sec.places[port.place]!.abandoned >= 0 || stormAt(s, port.place, now)) continue;
    if (nextInt(r, 1000) < WEATHER.storm.perDay) s.weather.push({ kind: 'storm', system: sec.places[port.place]!.system, place: port.place, lane: -1, from: now, until: now + days(WEATHER.storm.days), more: 0 });
  }
  // Fronts: a region thickening over a lane that crosses it.
  for (const l of sec.lanes) {
    if (l.charted < 0 || !l.stretches?.length || s.weather.some((w) => w.kind === 'front' && w.lane === l.id)) continue;
    if (nextInt(r, 1000) >= WEATHER.front.perDay) continue;
    const more = nextRange(r, WEATHER.front.more[0], WEATHER.front.more[1]);
    l.days += more;
    l.slow = (l.slow ?? 0) + more;
    s.weather.push({ kind: 'front', system: l.a, place: -1, lane: l.id, from: now, until: now + days(WEATHER.front.days), more });
  }
}
