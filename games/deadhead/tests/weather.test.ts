// Weather (SPEC 5.11.2): flare seasons, storms over ports, fronts on lanes; each begins, does its work, and ends.

import { afterEach, describe, expect, it } from 'vitest';
import { WEATHER } from '../src/content/sky.ts';
import { DAY } from '../src/content/tuning.ts';
import { courseRefused, routeBetween } from '../src/sim/course.ts';
import { fleetDay } from '../src/sim/fleet.ts';
import { hashValue } from '../src/sim/hash.ts';
import { marketDay } from '../src/sim/market.ts';
import { newGame } from '../src/sim/newGame.ts';
import { STREAMS } from '../src/sim/rng.ts';
import { flareIn, liesOver, stormAt, weatherAt, weatherDay } from '../src/sim/weather.ts';
import type { GameState, Weather } from '../src/sim/state.ts';

let made: string | null = null;
const game = (): GameState => {
  made ??= JSON.stringify(newGame('bot-5'));
  return JSON.parse(made) as GameState;
};

const WAS = JSON.stringify(WEATHER);
afterEach(() => {
  Object.assign(WEATHER, JSON.parse(WAS));
});

const piece = (s: GameState, kind: Weather['kind'], at: Partial<Weather>, days = 3): Weather => ({ kind, system: -1, place: -1, lane: -1, from: s.time, until: s.time + days * DAY, more: 0, ...at });

describe('weather (SPEC 5.11.2)', () => {
  it('has its own stream; a year of it comes and goes, the same every time', { timeout: 30_000 }, () => {
    expect(STREAMS).toContain('weather');
    const a = game();
    const b = game();
    const lanes = hashValue(a.sector.lanes);
    const kinds: Record<string, number> = {};
    for (const s of [a, b]) {
      for (let d = 1; d <= 360; d++) {
        s.time += DAY;
        const had = s.weather.length;
        weatherDay(s);
        if (s === a) for (const w of s.weather.slice(Math.min(had, s.weather.length))) if (w.from === s.time) kinds[w.kind] = (kinds[w.kind] ?? 0) + 1;
      }
    }
    expect(hashValue(a.weather)).toBe(hashValue(b.weather));
    expect(kinds.storm).toBeGreaterThan(0);
    expect(kinds.front).toBeGreaterThan(0);
    // When it has all blown over, the lanes are as they were.
    WEATHER.flare.perDay = WEATHER.storm.perDay = WEATHER.front.perDay = 0;
    for (let d = 1; d <= 60; d++) {
      a.time += DAY;
      weatherDay(a);
    }
    expect(a.weather).toEqual([]);
    expect(hashValue(a.sector.lanes)).toBe(lanes);
  });

  it('each kind has its cause: a flaring star, a world with air, a lane through a region', { timeout: 30_000 }, () => {
    const s = game();
    const sec = s.sector;
    for (let d = 1; d <= 720; d++) {
      s.time += DAY;
      weatherDay(s);
      for (const w of s.weather) {
        if (w.kind === 'flare') expect(sec.systems[w.system]!.star!.flare + (sec.systems[w.system]!.star!.pulsing ? 1 : 0)).toBeGreaterThan(0);
        if (w.kind === 'storm') expect(sec.ports.find((p) => p.place === w.place)!.approach).toBe('entry');
        if (w.kind === 'front') expect(sec.lanes[w.lane]!.stretches!.length).toBeGreaterThan(0);
      }
    }
  });

  it('a front makes its lane longer while it lasts', () => {
    const s = game();
    const sec = s.sector;
    WEATHER.front.perDay = 1000;
    WEATHER.flare.perDay = WEATHER.storm.perDay = 0;
    const l = sec.lanes.find((x) => x.charted >= 0 && x.stretches?.length)!;
    const a = sec.ports.find((p) => sec.places[p.place]!.system === l.a)!.place;
    const b = sec.ports.find((p) => sec.places[p.place]!.system === l.b)!.place;
    const days = l.days;
    const hours = routeBetween(sec, a, b)!.hours;
    s.time += DAY;
    weatherDay(s);
    const w = s.weather.find((x) => x.lane === l.id)!;
    expect(l.days).toBe(days + w.more);
    expect(routeBetween(sec, a, b)!.hours).toBe(hours + w.more * 24);
    expect(weatherAt(s, a).some((x) => x.kind === 'front' && x.lane === l.id)).toBe(true);
    WEATHER.front.perDay = 0;
    s.time = w.until;
    weatherDay(s);
    expect(l.days).toBe(days);
  });

  it('a storm shuts a port: no course to it, hulls stand off, and nothing lifts', { timeout: 30_000 }, () => {
    const s = game();
    const sec = s.sector;
    WEATHER.flare.perDay = WEATHER.storm.perDay = WEATHER.front.perDay = 0;
    // The port most hulls are bound for.
    const n: Record<number, number> = {};
    for (const h of s.fleet) if (h.to >= 0) n[h.to] = (n[h.to] ?? 0) + 1;
    const port = Number(Object.keys(n).sort((x, y) => n[Number(y)]! - n[Number(x)]! || Number(x) - Number(y))[0]);
    s.weather.push(piece(s, 'storm', { place: port, system: sec.places[port]!.system }, 5));
    expect(stormAt(s, port)).toBe(true);
    expect(liesOver(s, port)).toBe(true);
    if (port !== s.ship.docked) expect(courseRefused(s, port, 'cruise')).toBe('why.storm');
    const moves = s.shipping.length;
    for (let d = 1; d <= 4; d++) {
      s.time += DAY;
      marketDay(s);
      fleetDay(s);
    }
    expect(s.shipping.slice(moves).filter((m) => m.place === port)).toEqual([]);
    const waiting = s.fleet.filter((h) => h.to === port && h.due <= s.time).length;
    expect(waiting).toBeGreaterThan(0);
    // It blows out, and they come in.
    s.time += 2 * DAY;
    weatherDay(s);
    fleetDay(s);
    expect(stormAt(s, port)).toBe(false);
    expect(s.shipping.filter((m) => m.kind === 'in' && m.place === port && m.t === s.time).length).toBeGreaterThanOrEqual(waiting);
  });

  it('a flare season keeps the hulls of that system in port', () => {
    const s = game();
    const sec = s.sector;
    const h = s.fleet.find((x) => x.to < 0 && !x.laid)!;
    const system = sec.places[h.at]!.system;
    s.weather.push(piece(s, 'flare', { system }));
    expect(flareIn(s, system)).toBe(true);
    expect(liesOver(s, h.at)).toBe(true);
    const lying = s.fleet.filter((x) => x.to < 0 && sec.places[x.at]!.system === system).map((x) => x.id);
    s.time += DAY;
    fleetDay(s);
    for (const id of lying) expect(s.fleet.find((x) => x.id === id)!.to).toBe(-1);
  });
});
