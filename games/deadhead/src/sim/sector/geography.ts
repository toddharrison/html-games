// Geography (SPEC 5.1): systems on a 2D map, lanes joining them into one connected graph (1-3 lanes a
// system), each system's bodies with their kinds and resources, and beacons at the lanes' ends. Rolls only
// the `geography` stream. Nothing here is named: a system takes its name when someone charts it.

import { GEOGRAPHY as G } from '../../content/sector.ts';
import { ORBITS } from '../../content/sky.ts';
import { DIRECTIONS, clamp, dist, isqrt, lerp, segmentsCross } from '../math.ts';
import { chance, makeRng, nextInt, nextRange, type RngState } from '../rng.ts';
import { classData, makeSky, crossLanes, skyRegions, starSystems } from './sky.ts';
import type { Body, BodyKind, BodyWhy, Quality, Star, StarSystem } from './types.ts';
import { lanesOf, weighted, type World } from './world.ts';

/** The map: the sky first on its own stream (SPEC 5.10), then the systems, each given its star, the lanes, the bodies. */
export function makeGeography(w: World, sky: RngState = makeRng(w.s.used, 'sky')): void {
  w.s.sky = makeSky(sky);
  placeSystems(w);
  starSystems(sky, w.s.sky, w.s.systems);
  joinLanes(w);
  skyRegions(sky, w.s.sky, w.s.systems);
  crossLanes(w.s.sky, w.s.systems, w.s.lanes);
  for (const sys of w.s.systems) makeBodies(w, sys.id);
  placeBeacons(w);
  fairGround(w);
}

function placeSystems(w: World): void {
  const [lo, hi] = G.systems[w.s.form.size] ?? G.systems.standard!;
  const count = nextRange(w.geo, lo, hi);
  const { w: mw, h: mh, margin } = G.map;
  let apart = G.map.apart;
  while (w.s.systems.length < count) {
    let placed = false;
    for (let tries = 0; tries < 400 && !placed; tries++) {
      const x = nextRange(w.geo, margin, mw - margin);
      const y = nextRange(w.geo, margin, mh - margin);
      if (w.s.systems.every((s) => dist(s.x, s.y, x, y) >= apart)) {
        w.s.systems.push({ id: w.s.systems.length, x, y, bodies: [], beacons: [], name: '', charted: -1 });
        placed = true;
      }
    }
    if (!placed) apart = Math.floor((apart * 9) / 10);
  }
}

/** A minimum spanning tree that keeps every system to 3 lanes, then extra short lanes that cross nothing. */
function joinLanes(w: World): void {
  const sys = w.s.systems;
  const n = sys.length;
  const d2 = (a: number, b: number) => {
    const dx = sys[a]!.x - sys[b]!.x;
    const dy = sys[a]!.y - sys[b]!.y;
    return dx * dx + dy * dy;
  };
  const degree = (i: number) => lanesOf(w, i).length;
  const joined = (a: number, b: number) => w.s.lanes.some((l) => (l.a === a && l.b === b) || (l.a === b && l.b === a));
  const crosses = (a: number, b: number) =>
    w.s.lanes.some((l) => segmentsCross(sys[a]!.x, sys[a]!.y, sys[b]!.x, sys[b]!.y, sys[l.a]!.x, sys[l.a]!.y, sys[l.b]!.x, sys[l.b]!.y));
  const add = (a: number, b: number) => w.s.lanes.push({ id: w.s.lanes.length, a: Math.min(a, b), b: Math.max(a, b), days: 0, charted: -1 });

  const inTree: boolean[] = new Array<boolean>(n).fill(false);
  inTree[0] = true;
  for (let k = 1; k < n; k++) {
    let best: [number, number] | null = null;
    let bestD = 0;
    // Prefer an edge that keeps both ends at 3 lanes or fewer and crosses nothing; relax if there's none.
    for (const strict of [true, false]) {
      for (let a = 0; a < n; a++) {
        if (!inTree[a]) continue;
        for (let b = 0; b < n; b++) {
          if (inTree[b]) continue;
          if (strict && (degree(a) >= G.lanes[1] || crosses(a, b))) continue;
          const d = d2(a, b);
          if (!best || d < bestD) {
            best = [a, b];
            bestD = d;
          }
        }
      }
      if (best) break;
    }
    add(best![0], best![1]);
    inTree[best![1]] = true;
  }
  // Extras: each system, in order, may take a lane to its nearest neighbour it isn't joined to.
  for (let a = 0; a < n; a++) {
    if (degree(a) >= G.lanes[1] || !chance(w.geo, G.extraLaneChance, 10)) continue;
    const near = w.s.lanes.filter((l) => l.a === a || l.b === a).map((l) => d2(l.a, l.b));
    const shortest = near.length ? Math.min(...near) : 0;
    let best = -1;
    for (let b = 0; b < n; b++) {
      if (b === a || joined(a, b) || degree(b) >= G.lanes[1] || crosses(a, b)) continue;
      // Squared lengths: a stretch of 1.6 is 2.56 on the square.
      if (shortest > 0 && d2(a, b) * 100 > shortest * G.extraLaneStretch * G.extraLaneStretch) continue;
      if (best < 0 || d2(a, b) < d2(a, best)) best = b;
    }
    if (best >= 0) add(a, best);
  }
  // Days at cruise from length, 8 to 20 over the shortest to the longest lane.
  const lens = w.s.lanes.map((l) => isqrt(d2(l.a, l.b)));
  const min = Math.min(...lens);
  const max = Math.max(...lens);
  w.s.lanes.forEach((l, i) => {
    l.days = max === min ? G.laneDays[0] : lerp(G.laneDays[0], G.laneDays[1], lens[i]! - min, max - min);
  });
  w.s.lanes.sort((x, y) => x.a - y.a || x.b - y.b);
  w.s.lanes.forEach((l, i) => (l.id = i));
}

/** The middle of a star's habitable zone, in system units (SPEC 5.10.3): by the fourth root of its light now. */
export function zoneOf(star: Star): number {
  const light = Math.floor((classData(star.cls).light * (ORBITS.stageLight[star.stage] ?? 0)) / 100);
  return light <= 0 ? 0 : Math.floor((isqrt(isqrt(light * 1_000_000)) * ORBITS.zoneAt) / 100);
}

/** An orbit's warmth: 100 at the zone's middle, by its radius. */
export function warmthAt(star: Star, radius: number): number {
  return Math.floor((zoneOf(star) * 100) / Math.max(1, radius));
}

const DEAD: readonly string[] = ['whiteDwarf', 'neutron', 'blackHole'];

/** SPEC 5.10.3: a world's quality and why, by its star and its orbit's warmth. Rolls the geography stream. */
function climate(w: World, star: Star, warmth: number): { quality: Quality; why?: BodyWhy } {
  if (star.stage === 'protostar') return { quality: 'hostile', why: 'molten' };
  if (DEAD.includes(star.stage)) return { quality: 'hostile', why: star.stage === 'whiteDwarf' ? 'dead' : 'irradiated' };
  if (warmth > ORBITS.hot) return chance(w.geo, warmth < ORBITS.hot + 60 ? ORBITS.warm : 0, 100) ? { quality: 'marginal' } : { quality: 'hostile', why: 'scorched' };
  if (warmth < ORBITS.frozen) return { quality: 'hostile', why: 'frozen' };
  if (warmth < ORBITS.cold) return { quality: weighted<Quality>(w.geo, [['marginal', ORBITS.coldBand.marginal], ['hostile', ORBITS.coldBand.hostile]]), why: 'cold' };
  // In the zone.
  if (star.stage !== 'main') return chance(w.geo, ORBITS.thawed, 100) ? { quality: 'marginal', why: 'thawed' } : { quality: 'hostile', why: 'scorched' };
  if (star.cls === 'O' || star.cls === 'B') return { quality: 'hostile', why: 'irradiated' };
  const hard = (why: BodyWhy) => ({ quality: weighted<Quality>(w.geo, [['marginal', ORBITS.zoneHard.marginal], ['hostile', ORBITS.zoneHard.hostile]]), why });
  if (star.cls === 'M') return hard('locked');
  if (star.cls === 'A' || star.born < ORBITS.settled) return hard('young');
  const z = ORBITS.zoneFair;
  return { quality: weighted<Quality>(w.geo, [['fair', z.fair], ['marginal', z.marginal], ['hostile', z.hostile]]) };
}

function makeBodies(w: World, system: number): void {
  const count = nextRange(w.geo, G.bodies[0], G.bodies[1]);
  const sys = w.s.systems[system]!;
  const star = sys.star!;
  const pool = star.stage === 'protostar' ? 'forming' : DEAD.includes(star.stage) ? 'dead' : star.cls === 'brown' ? 'brown' : 'living';
  const start = nextInt(w.geo, DIRECTIONS.length);
  let lastWorld = -1;
  let lastDir = 0;
  for (let i = 0; i < count; i++) {
    let kind = weighted<BodyKind>(w.geo, Object.entries(ORBITS.kinds[pool]!).map(([k, v]) => [k as BodyKind, v] as const));
    // A dead star keeps a disc nearest it: debris, or what falls into a black hole (SPEC 5.10.3).
    if (i === 0 && pool === 'dead') kind = 'disc';
    if (i === count - 1 && i > 0 && chance(w.geo, ORBITS.comets, 100)) kind = 'comets';
    if (kind === 'moon' && lastWorld < 0) kind = 'world';
    // A cluster is a giant's trojans: without a giant before it, a belt.
    if (kind === 'cluster' && (lastWorld < 0 || w.s.bodies[lastWorld]!.gas === 0)) kind = 'belt';
    // Orbits widen outward; a moon sits by its world, a cluster ahead of its giant on its orbit.
    const radius = lerp(G.orbit[0], G.orbit[1], i, Math.max(1, count - 1));
    let d = (start + i * 5 + nextInt(w.geo, 3)) % DIRECTIONS.length;
    const parent = kind === 'moon' || kind === 'cluster' ? lastWorld : -1;
    let r = radius;
    if (kind === 'cluster') {
      d = (lastDir + 3) % DIRECTIONS.length;
      const pw = w.s.bodies[lastWorld]!;
      r = isqrt(pw.x * pw.x + pw.y * pw.y);
    }
    const dir = DIRECTIONS[d]!;
    let x = Math.floor((dir[0] * r) / 1000);
    let y = Math.floor((dir[1] * r) / 1000);
    if (kind === 'moon') {
      const pw = w.s.bodies[lastWorld]!;
      const off = DIRECTIONS[nextInt(w.geo, DIRECTIONS.length)]!;
      x = pw.x + Math.floor((off[0] * 70) / 1000);
      y = pw.y + Math.floor((off[1] * 70) / 1000);
    }
    const warmth = warmthAt(star, kind === 'moon' ? isqrt(x * x + y * y) : r);
    // Gas giants gather beyond the frost line (SPEC 5.10.3): a world out there is one this often, before its climate.
    const giant = kind === 'world' && warmth < ORBITS.frost && pool !== 'forming' && chance(w.geo, G.gasChance, 100);
    const c = kind === 'world' && !giant ? climate(w, star, warmth) : { quality: 'hostile' as Quality, why: warmth > ORBITS.hot ? ('scorched' as const) : undefined };
    const range = (t: Record<string, readonly [number, number]>, key: string) => {
      const q = t[key];
      return q ? nextRange(w.geo, q[0], q[1]) : 0;
    };
    const gas = giant ? nextRange(w.geo, G.gas[0], G.gas[1]) : 0;
    // A dead star's debris is rich in metals; a forming star's disc in ice; a scorched body keeps none.
    let ore = gas > 0 ? 0 : range(G.ore, kind);
    let ice = gas > 0 || c.why === 'scorched' ? 0 : range(G.ice, kind);
    if (kind === 'disc' && pool === 'dead') ore = Math.floor((ore * 3) / 2);
    if (kind === 'disc' && pool === 'forming') ice = Math.floor((ice * 3) / 2);
    const b: Body = {
      id: w.s.bodies.length, system, kind, quality: c.quality, parent, x, y,
      arable: kind === 'world' ? range(G.arable, c.quality) : 0,
      ore,
      ice,
      gas,
      surveyed: -1,
      atmosphere: false,
      name: '',
      ...(c.why ? { why: c.why } : {}),
    };
    const air = kind === 'world' ? G.atmosphere[c.quality]! : G.atmosphere[kind]!;
    b.atmosphere = gas > 0 || chance(w.geo, air, 100);
    w.s.bodies.push(b);
    sys.bodies.push(b.id);
    if (kind === 'world') {
      lastWorld = b.id;
      lastDir = d;
    }
  }
}

/**
 * The landing needs fair ground (SPEC 5.10.3): if no star holds a fair world, the settlers came because one was there:
 * the system whose star is likeliest (a settled F, G, or K star, else the first) has its zone's nearest world fair.
 */
function fairGround(w: World): void {
  if (w.s.bodies.some((b) => b.kind === 'world' && b.quality === 'fair')) return;
  const ok = (y: StarSystem) => !!y.star && y.star.stage === 'main' && ['F', 'G', 'K'].includes(y.star.cls) && y.star.born >= ORBITS.settled;
  const sys = w.s.systems.find(ok) ?? w.s.systems[0]!;
  if (!ok(sys)) sys.star = { cls: 'G', mass: 100, born: 4_600_000, stage: 'main', died: -1, neutron: null, pulsing: false, flare: 0, second: null };
  const star = sys.star!;
  const off = (b: Body) => Math.abs(warmthAt(star, isqrt(b.x * b.x + b.y * b.y)) - 100);
  const b = sys.bodies.map((i) => w.s.bodies[i]!).filter((x) => x.kind === 'world' || x.parent < 0).sort((a, c) => off(a) - off(c) || a.id - c.id)[0]!;
  // Anything that orbited it as its world (a moon, a cluster) stays where it is.
  b.kind = 'world';
  b.quality = 'fair';
  b.atmosphere = true;
  b.gas = 0;
  b.arable = nextRange(w.geo, G.arable.fair![0], G.arable.fair![1]);
  delete b.why;
}

function placeBeacons(w: World): void {
  for (const l of w.s.lanes) {
    for (const [from, to] of [[l.a, l.b], [l.b, l.a]] as const) {
      const a = w.s.systems[from]!;
      const b = w.s.systems[to]!;
      const len = Math.max(1, dist(a.x, a.y, b.x, b.y));
      a.beacons.push({
        lane: l.id,
        x: Math.floor(((b.x - a.x) * G.beacon) / len),
        y: Math.floor(((b.y - a.y) * G.beacon) / len),
      });
    }
  }
}

/** Hours between two points in a system (SPEC 5.1: 0.5-6 days), from the distance across. */
export function hoursBetween(ax: number, ay: number, bx: number, by: number): number {
  return clamp(lerp(G.hours[0], G.hours[1], dist(ax, ay, bx, by), G.hoursAcross), G.hours[0], G.hours[1]);
}
