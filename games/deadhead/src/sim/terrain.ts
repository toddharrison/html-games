// The sky in transit (SPEC 5.10.5): where she is on the map, the regions round her, and what they do: the log
// on entering and leaving, wear by radiation and dust, harm outside in a shell, flares off the system's star,
// rock off the hull with nobody at the helm, cover (the scope's sight cut both ways), comms dead in a field.
// Integer maths only (SPEC 17.3). The regions she is in are kept on the flight, looked at each hour.

import { REGIONS, TRANSIT, WEATHER } from '../content/sky.ts';
import { CONDITION_POINT } from '../content/tuning.ts';
import type { ComponentId } from '../content/ships/format.ts';
import { routeBetween, type Leg } from './course.ts';
import { isOutside, type Plan } from './deck.ts';
import { manned } from './flight.ts';
import { harm } from './hazards.ts';
import { addLog } from './log.ts';
import { learn } from './learned.ts';
import { chance } from './rng.ts';
import { inRegion } from './sector/sky.ts';
import type { Region } from './sector/types.ts';
import { part, wear } from './ship.ts';
import type { GameState } from './state.ts';
import { flareIn } from './weather.ts';
import { UNITS_PER_TENTH_DAY } from './upkeep.ts';

/** The leg of the course she is on and the hours run into it, or null if not under way. */
export function legNow(s: GameState): { leg: Leg; at: number } | null {
  const f = s.flight;
  if (!f) return null;
  const r = routeBetween(s.sector, f.from, f.to);
  if (!r || !r.legs.length) return null;
  const total = r.legs.reduce((n, l) => n + l.hours, 0);
  let at = Math.floor((Math.min(f.done, f.need) * total) / Math.max(1, f.need));
  for (const l of r.legs) {
    if (at < l.hours || l === r.legs[r.legs.length - 1]) return { leg: l, at: Math.min(at, l.hours) };
    at -= l.hours;
  }
  return null;
}

/** Where she is on the sector's map now (SPEC 5.1 units): a system's place, or partway along a lane. */
export function mapPoint(s: GameState): { x: number; y: number; system: number; lane: number } | null {
  const now = legNow(s);
  if (!now) {
    const f = s.flight;
    if (!f) return null;
    const y = s.sector.systems[s.sector.places[f.to]!.system]!;
    return { x: y.x, y: y.y, system: y.id, lane: -1 };
  }
  const { leg, at } = now;
  const a = s.sector.systems[leg.system]!;
  if (leg.kind === 'system') return { x: a.x, y: a.y, system: a.id, lane: -1 };
  const lane = s.sector.lanes[leg.lane]!;
  const b = s.sector.systems[lane.a === leg.system ? lane.b : lane.a]!;
  const t = Math.max(1, leg.hours);
  return { x: a.x + Math.floor(((b.x - a.x) * at) / t), y: a.y + Math.floor(((b.y - a.y) * at) / t), system: a.id, lane: leg.lane };
}

/** The regions she is in, as last looked at (each hour under way). */
function regionsNow(s: GameState): Region[] {
  const regions = s.sector.sky?.regions;
  if (!regions || !s.flight?.sky) return [];
  return s.flight.sky.map((id) => regions[id]!);
}

/** How much cover she is in now, 0-100: the scope's sight cut by it, and hers seen by others the same (SPEC 5.10.5). */
export function coverNow(s: GameState): number {
  let most = 0;
  for (const g of regionsNow(s)) most = Math.max(most, Math.floor(((REGIONS.cover[g.kind] ?? 0) * g.density) / 100));
  return most;
}

/** Is she in a dead star's field (SPEC 5.10.5: the comms dead)? */
export function inField(s: GameState): boolean {
  if (regionsNow(s).some((g) => g.kind === 'field')) return true;
  // A flare season kills the radio in its system as a field does (SPEC 5.11.2).
  const at = s.weather.length ? mapPoint(s) : null;
  return !!at && at.lane < 0 && flareIn(s, at.system);
}

const kindSlot = (g: Region) => `@sky.kind.${g.kind}`;

/** Each hour under way: where she is, the log on the way in and out, wear and harm, flares, scrapes. */
export function skyHours(s: GameState, plan: Plan, hours: number): void {
  const f = s.flight;
  const sky = s.sector.sky;
  if (!f || f.stage !== 'way' || hours <= 0 || !sky) return;
  const p = mapPoint(s);
  if (!p) return;
  const was = f.sky ?? [];
  const now = sky.regions.filter((g) => g.kind !== 'rogue' && inRegion(g, p.x, p.y)).map((g) => g.id);
  for (const id of was) {
    if (now.includes(id)) continue;
    const g = sky.regions[id]!;
    addLog(s, g.name ? 'log.sky.leaveNamed' : 'log.sky.leave', { region: g.name, kind: kindSlot(g) });
  }
  for (const id of now) {
    if (was.includes(id)) continue;
    const g = sky.regions[id]!;
    addLog(s, g.name ? 'log.sky.enterNamed' : 'log.sky.enter', { region: g.name, kind: kindSlot(g), effect: `@sky.effect.${g.kind}` });
    // Crossing a named region, she learns who named it (SPEC 5.8): it is in the gazetteer's sky after.
    if (g.charted >= 0) learn(s, g.charted);
  }
  f.sky = now;

  const outside = s.people.filter((q) => isOutside(plan, q.at));
  for (const g of regionsNow(s)) {
    for (const [id, tenths] of Object.entries(TRANSIT.wear[g.kind] ?? {})) {
      wear(part(s, id as ComponentId), Math.floor((hours * tenths * UNITS_PER_TENTH_DAY * g.density) / 100));
    }
    if (g.kind === 'shell') for (const q of outside) harm(s, q, Math.floor((hours * TRANSIT.shellHarm * g.density) / 2400));
  }

  // In a system: its star's flares, and rocks off the hull where nobody steers round them.
  if (p.lane >= 0) return;
  const sys = s.sector.systems[p.system]!;
  const star = sys.star;
  const flare = star ? star.flare + (star.pulsing ? 1 : 0) : 0;
  // In a flare season (SPEC 5.11.2) they come thick.
  const season = flareIn(s, p.system) ? WEATHER.flare.times : 1;
  const rocks = sys.bodies.some((b) => TRANSIT.scrape.rocks.includes(s.sector.bodies[b]!.kind));
  for (let h = 0; h < hours; h++) {
    if (flare > 0 && chance(s.rng.hazards, flare * TRANSIT.flare.perDay * season, 2400)) {
      for (const [id, tenths] of Object.entries(TRANSIT.flare.wear)) wear(part(s, id as ComponentId), (tenths * CONDITION_POINT) / 10);
      for (const q of outside) harm(s, q, TRANSIT.flare.harm);
      addLog(s, 'log.flare');
    }
    if (rocks && !manned(s, 'helm') && chance(s.rng.hazards, TRANSIT.scrape.perDay, 2400)) {
      wear(part(s, 'hull'), (TRANSIT.scrape.wear * CONDITION_POINT) / 10);
      addLog(s, 'log.scrape');
    }
  }
}
