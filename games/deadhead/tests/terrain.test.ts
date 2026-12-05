// The sky in transit (SPEC 5.10.5): where she is on the map, the log in and out of a region, wear and harm,
// cover cutting the scope, comms dead in a field, flares, rocks off the hull with nobody at the helm.

import { describe, expect, it } from 'vitest';
import { TRANSIT } from '../src/content/sky.ts';
import { canCall } from '../src/sim/adrift.ts';
import { routeBetween } from '../src/sim/course.ts';
import { sightRange } from '../src/sim/contacts.ts';
import { newGame } from '../src/sim/newGame.ts';
import { getPlan } from '../src/sim/plans.ts';
import { part } from '../src/sim/ship.ts';
import type { RegionKind } from '../src/content/sky.ts';
import type { GameState } from '../src/sim/state.ts';
import { coverNow, inField, mapPoint, skyHours } from '../src/sim/terrain.ts';

const plan = getPlan('dray');

/** Under way from the start port to a port `far` (another system) or not, `done` of 1000 of the way. */
function underWay(far: boolean, done = 500): GameState {
  const s = newGame('terrain-1');
  const from = s.ship.docked!;
  const sys = s.sector.places[from]!.system;
  const to = s.sector.ports
    .map((p) => p.place)
    .filter((p) => p !== from && (s.sector.places[p]!.system !== sys) === far && routeBetween(s.sector, from, p))
    .sort((a, b) => a - b)[0]!;
  s.ship.docked = null;
  s.flight = { from, to, done, need: 1000, faultAt: -1, burn: 'cruise', stage: 'way', stageLeft: 0, left: 0, deadhead: false, hove: false, overburn: false };
  return s;
}

/** A region of `kind` over the whole map (or nowhere, at `away`). */
function blanket(s: GameState, kind: RegionKind, density = 100): number {
  const regions = s.sector.sky!.regions;
  regions.push({ id: regions.length, kind, blobs: [{ x: 500, y: 350, rx: 3000, ry: 3000 }], ring: 0, density, cause: 'none', of: -1, charted: -1, name: '' });
  return regions.length - 1;
}

describe('in transit through the sky (SPEC 5.10.5)', () => {
  it('finds her on the map partway along a lane', () => {
    const s = underWay(true);
    const p = mapPoint(s)!;
    const r = routeBetween(s.sector, s.flight!.from, s.flight!.to)!;
    expect(r.legs.some((l) => l.kind === 'lane')).toBe(true);
    const xs = s.sector.systems.map((y) => y.x);
    expect(p.x).toBeGreaterThanOrEqual(Math.min(...xs));
    expect(p.x).toBeLessThanOrEqual(Math.max(...xs));
  });

  it('logs her into and out of a region, and a dust lane wears the hull and sensors', () => {
    const s = underWay(true);
    const id = blanket(s, 'dust');
    const hull = part(s, 'hull').condition;
    skyHours(s, plan, 24);
    expect(s.flight!.sky).toContain(id);
    expect(s.log.at(-1)!.key).toBe('log.sky.enter');
    expect(part(s, 'hull').condition).toBeLessThan(hull);
    s.sector.sky!.regions[id]!.blobs[0]!.x = 99_999;
    skyHours(s, plan, 1);
    expect(s.flight!.sky).not.toContain(id);
    expect(s.log.at(-1)!.key).toBe('log.sky.leave');
  });

  it('a named region is named in the log', () => {
    const s = underWay(true);
    const id = blanket(s, 'dark');
    s.sector.sky!.regions[id]!.name = 'The Test Dark';
    // Named by an obscure entry: crossing it, she learns it (the gazetteer's sky shows it after).
    const entry = s.sector.chronicle.findIndex((e) => e.fame < 2);
    s.sector.sky!.regions[id]!.charted = entry;
    skyHours(s, plan, 1);
    expect(s.log.at(-1)).toMatchObject({ key: 'log.sky.enterNamed', slots: { region: 'The Test Dark' } });
    expect(s.learned).toContain(entry);
  });

  it('cover cuts the scope both ways; a field kills the comms', () => {
    const s = underWay(true);
    const clear = sightRange(s, 'whippet');
    blanket(s, 'dark');
    skyHours(s, plan, 1);
    expect(coverNow(s)).toBe(80);
    expect(sightRange(s, 'whippet')).toBeLessThan(clear);
    expect(canCall(s)).toBe(true);
    blanket(s, 'field');
    skyHours(s, plan, 1);
    expect(inField(s)).toBe(true);
    expect(canCall(s)).toBe(false);
  });

  it('a shell harms anyone outside', () => {
    const s = underWay(true);
    blanket(s, 'shell');
    const out = plan.outside.findIndex((x) => x);
    const p = s.people[0]!;
    p.at = { deck: Math.floor(out / (plan.w * plan.h)), x: out % plan.w, y: Math.floor(out / plan.w) % plan.h };
    skyHours(s, plan, 24);
    expect(p.hurt).toBe(TRANSIT.shellHarm);
  });

  it('a flaring star wears the sensors now and then; rocks scrape the hull with nobody at the helm', () => {
    const s = underWay(false);
    const sys = s.sector.systems[mapPoint(s)!.system]!;
    sys.star = { ...sys.star!, flare: 3, pulsing: false };
    s.sector.bodies[sys.bodies.at(-1)!]!.kind = 'belt';
    const sensors = part(s, 'sensors').condition;
    skyHours(s, plan, 24 * 10);
    expect(s.log.filter((l) => l.key === 'log.flare').length).toBeGreaterThan(0);
    expect(part(s, 'sensors').condition).toBeLessThan(sensors);
    expect(s.log.some((l) => l.key === 'log.scrape')).toBe(true);
  });

  it('nothing happens in port or before the sky', () => {
    const s = newGame('terrain-1');
    skyHours(s, plan, 24);
    const t = underWay(true);
    delete t.sector.sky;
    skyHours(t, plan, 24);
    expect(t.flight!.sky).toBeUndefined();
  });
});
