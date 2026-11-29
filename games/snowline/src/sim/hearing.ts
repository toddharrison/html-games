// What the kid can hear (SPEC 12.3, docs/spec/12-sound.md; 2026-11-28). A pure function of the state and
// the world, like the seasons: the audio plays it, Listen writes it down, captions show it. Every sound
// comes from something the simulation knows about, at a place, so a sound is a fair clue.
//
// - Each source has a place and a power. Power falls with the square of the distance; how loud it seems is
//   the fourth root of the power arriving (`loudness`), so a big fall carries far and a trickle doesn't.
// - Rising ground between muffles a sound; trees between dull it.
// - Sources of one kind are gathered by the way they lie (eight compass points), so two creeks either side
//   are two things heard, and a stream's many riffles are one.
// - Beds are what's all round rather than somewhere: the wind, the rain, birds, crickets, a whine at the ear.
//
// Only + − × ÷ and Math.sqrt (SPEC 11.3).

import { ANIMALS, RUT, TROUT_RUN, type AnimalKind } from '../content/animals.ts';
import { BAND, F, FLAG, T, WATER } from '../content/terrain.ts';
import { PERIOD_HOURS, WEATHER } from '../content/weather.ts';
import { MIN, START_MINUTE } from '../content/balance.ts';
import { abroad, cheb, stormBound } from './animals.ts';
import { insectsKeptOff, insectsOut, insectTime } from './hazards.ts';
import { lowWater, lakeIce, snowpack } from './seasons.ts';
import type { GameState } from './state.ts';
import { burning, shelterAt } from './surroundings.ts';
import { clock, seasonDay } from './time.ts';
import { baseAir, periodAt, skyNow, weatherAt, weatherNow, ALL } from './weather.ts';
import { idx, inBounds, SIZE, type World } from './world.ts';

/** Things heard from somewhere. */
export type SourceKind =
  | 'falls'
  | 'stream'
  | 'lake'
  | 'swarm'
  | 'fire'
  | 'jay'
  | 'whistle'
  | 'bear'
  | 'bugle'
  | 'gnaw'
  | 'scurry'
  | 'rockfall'
  | 'rise'
  | 'splash'
  | 'flies';

/** A sound from one way. `dir` is 0 north, clockwise to 7 north-west, or -1 right here. */
export interface Heard {
  kind: SourceKind;
  dir: number;
  /** Where it seems to come from (the sources' middle, by power), and the nearest one's distance in tiles. */
  x: number;
  y: number;
  dist: number;
  /** How loud it seems, 0–1. */
  level: number;
  /** 0–1: how much rising ground between has muffled it; and trees between, dulling it. */
  muffle: number;
  dull: number;
  /** Streams: how rough the water is, 0 sliding, 1 riffles and falls. */
  rough: number;
  /** It stands out over the wind, the rain, and louder things (what Listen and captions report). */
  clear: boolean;
}

export interface Beds {
  /** The wind's strength where the kid stands, 0–1.5, and what it's blowing through (fractions near by). */
  wind: number;
  conifer: number;
  aspen: number;
  /** How bare the aspens are, 0 in leaf, 1 bare. */
  bare: number;
  open: number;
  /** 0–1: on a ridge, a knoll, or the high rock, above the ground round about. */
  exposed: number;
  /** Rain falling, 0–1, and what it falls on. */
  rain: number;
  surface: 'open' | 'canopy' | 'shelter' | 'lake';
  /** Snow falling now (no patter, everything softer). */
  snowing: boolean;
  /** Water dripping off the leaves and needles round about (or the overhang's lip), 0–1: in rain, and for a while after. */
  drip: number;
  /** Mosquitoes at the ear, 0–1. */
  whine: number;
  /** Crickets, 0–1, and the air's warmth (their chirping quickens with it). */
  crickets: number;
  temp: number;
  /** Small birds singing, 0–1. */
  birds: number;
  /** The birds have gone quiet when they'd be singing: something is near. */
  hushed: boolean;
  /** Thunder: 0 none, rising as a storm comes; `near` once it's overhead. */
  thunder: number;
  thunderNear: boolean;
  /** 0–1: snow on the ground or falling, softening everything. */
  softened: number;
}

export interface Hearing {
  sources: Heard[];
  beds: Beds;
}

// ---- Loudness ----

/** How loud a power arriving seems, 0–1: its fourth root. 0.0005 is the edge of hearing (about 0.15). */
export function loudness(p: number): number {
  return Math.min(1, Math.sqrt(Math.sqrt(Math.max(0, p))));
}

/** Below this, nothing is reported or played. */
const FAINT = 0.14;

/** The compass point (0 north, clockwise) from the ear toward an offset, without trigonometry. */
export function compass(dx: number, dy: number): number {
  const ax = Math.abs(dx);
  const ay = Math.abs(dy);
  // tan(22.5°) ≈ 0.4142: within that of an axis, it's that axis.
  if (ay * 0.4142 >= ax) return dy <= 0 ? 0 : 4;
  if (ax * 0.4142 >= ay) return dx > 0 ? 2 : 6;
  if (dx > 0) return dy < 0 ? 1 : 3;
  return dy < 0 ? 7 : 5;
}

// ---- Water, worked out once a world ----

interface Emitter {
  kind: 'falls' | 'stream' | 'lake' | 'swarm';
  x: number;
  y: number;
  /** Elevation of the water, for what's between. */
  elev: number;
  power: number;
  rough: number;
}

const CELL = 4;
const cache = new WeakMap<World, Emitter[]>();

const wet = (t: number) => t === T.stream || t === T.gravel || t === T.shallows || t === T.waterfall || t === T.deep;

/** The valley's water as sources: each fall, streams and the lakeshore gathered into 4-tile cells, and the wet ground insects rise from. */
export function waterEmitters(w: World): Emitter[] {
  const hit = cache.get(w);
  if (hit) return hit;
  const out: Emitter[] = [];
  // Falls: each run of waterfall tiles (8-way) is one fall: any fall carries (water dropping onto rock),
  // and a big, high one more.
  const seen = new Uint8Array(SIZE * SIZE);
  for (let i = 0; i < SIZE * SIZE; i++) {
    if (w.terrain[i] !== T.waterfall || seen[i]) continue;
    const stack = [i];
    seen[i] = 1;
    let n = 0;
    let sx = 0;
    let sy = 0;
    let lo = 255;
    let hi = 0;
    while (stack.length) {
      const j = stack.pop()!;
      const x = j % SIZE;
      const y = (j - x) / SIZE;
      n++;
      sx += x;
      sy += y;
      for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
        if (!inBounds(x + dx, y + dy)) continue;
        const k = idx(x + dx, y + dy);
        const e = w.elev[k]!;
        if (wet(w.terrain[k]!)) {
          lo = Math.min(lo, e);
          hi = Math.max(hi, e);
        }
        if (w.terrain[k] === T.waterfall && !seen[k]) {
          seen[k] = 1;
          stack.push(k);
        }
      }
    }
    const drop = hi - lo;
    out.push({ kind: 'falls', x: sx / n, y: sy / n, elev: hi, power: Math.min(1.6, 0.6 + 0.08 * n * (1 + drop / 10)), rough: 1 });
  }
  // Streams, the lakeshore, and wet ground, by cell.
  for (let cy = 0; cy < SIZE; cy += CELL) for (let cx = 0; cx < SIZE; cx += CELL) {
    let sp = 0;
    let sr = 0;
    let sx = 0;
    let sy = 0;
    let se = 0;
    let lp = 0;
    let lx = 0;
    let ly = 0;
    let le = 0;
    let mp = 0;
    let mx = 0;
    let my = 0;
    let me = 0;
    for (let y = cy; y < cy + CELL; y++) for (let x = cx; x < cx + CELL; x++) {
      const i = idx(x, y);
      const t = w.terrain[i]!;
      const e = w.elev[i]!;
      if (t === T.stream || t === T.gravel) {
        // How steep the water runs here: the drop to the lowest water beside it.
        let lowest = e;
        for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
          if (!inBounds(x + dx, y + dy)) continue;
          const k = idx(x + dx, y + dy);
          if (wet(w.terrain[k]!)) lowest = Math.min(lowest, w.elev[k]!);
        }
        // (Half the valley floor's streams drop a unit a tile: those slide; three or more is white water.)
        const steep = Math.max(0, Math.min(1, (e - lowest - 0.5) / 3));
        // Gravel shallows chatter over their stones.
        const chatter = w.flags[i]! & FLAG.ford || t === T.gravel ? 0.3 : 0;
        const rough = Math.min(1, steep + chatter);
        const p = 0.002 + 0.012 * rough;
        sp += p;
        sr += p * rough;
        sx += p * x;
        sy += p * y;
        se += p * e;
      } else if (t === T.shallows && (w.water[i] === WATER.lake || w.water[i] === WATER.tarn)) {
        // The shore: shallows beside dry ground.
        let shore = false;
        for (let d = 0; d < 4 && !shore; d++) {
          const nx = x + (d === 1 ? 1 : d === 3 ? -1 : 0);
          const ny = y + (d === 2 ? 1 : d === 0 ? -1 : 0);
          if (inBounds(nx, ny) && !wet(w.terrain[idx(nx, ny)]!)) shore = true;
        }
        if (shore) {
          lp += 0.004;
          lx += 0.004 * x;
          ly += 0.004 * y;
          le += 0.004 * e;
        }
      }
      // Where the insects rise, the same water the bites come from (`insectsOut`): wet ground thickest,
      // then streams and shallows; low down only.
      const bugs = w.band[i]! > BAND.montane ? 0 : t === T.marsh || t === T.reeds ? 0.005 : t === T.stream || t === T.gravel || t === T.shallows ? 0.003 : 0;
      if (bugs) {
        mp += bugs;
        mx += bugs * x;
        my += bugs * y;
        me += bugs * e;
      }
    }
    if (sp > 0) out.push({ kind: 'stream', x: sx / sp, y: sy / sp, elev: se / sp, power: sp, rough: sr / sp });
    if (lp > 0) out.push({ kind: 'lake', x: lx / lp, y: ly / lp, elev: le / lp, power: lp, rough: 0 });
    if (mp > 0) out.push({ kind: 'swarm', x: mx / mp, y: my / mp, elev: me / mp, power: mp, rough: 0 });
  }
  cache.set(w, out);
  return out;
}

// ---- What's between ----

/** How much rising ground (0–1) and how many trees (0–1) lie between the ear and a point. */
function between(w: World, ex: number, ey: number, eh: number, sx: number, sy: number, sh: number): { muffle: number; dull: number } {
  const dx = sx - ex;
  const dy = sy - ey;
  const d = Math.max(Math.abs(dx), Math.abs(dy));
  if (d < 2) return { muffle: 0, dull: 0 };
  const n = Math.min(24, Math.ceil(d));
  let excess = 0;
  let trees = 0;
  for (let k = 1; k < n; k++) {
    const f = k / n;
    const x = Math.round(ex + dx * f);
    const y = Math.round(ey + dy * f);
    if (!inBounds(x, y)) continue;
    const i = idx(x, y);
    const line = eh + (sh - eh) * f;
    excess = Math.max(excess, w.elev[i]! - line);
    const ft = w.feature[i]!;
    if (ft === F.conifer || ft === F.aspen || ft === F.thicket || ft === F.stunted) trees++;
  }
  // Trees count for the distance they cover, not for how many samples were taken.
  return { muffle: Math.min(1, Math.max(0, excess) / 10), dull: Math.min(1, (trees / n) * d * 0.05) };
}

// ---- The time and the season ----

function active(kind: AnimalKind, hour: number): boolean {
  return ANIMALS[kind].active.some(([a, b]) => (a <= b ? hour >= a && hour < b : hour >= a || hour < b));
}

/** How bare the aspens are on a day, 0 in leaf to 1 bare: they turn from about day 16 and are bare by about day 40, sooner up high. */
export function aspenBare(day: number, band: number): number {
  return Math.max(0, Math.min(1, (day - (30 - band * 2)) / 10));
}

// ---- Hearing ----

interface Raw {
  kind: SourceKind;
  x: number;
  y: number;
  elev: number;
  power: number;
  rough: number;
}

const RANGE = 48;
/** How far off the insects over water are worked out at all. */
const SWARM_RANGE = 8;

export function hear(s: GameState, w: World): Hearing {
  const p = s.player;
  const here = idx(p.x, p.y);
  const band = w.band[here]!;
  const ear = w.elev[here]! + 2;
  const c = clock(s.tick);
  const hour = c.hour;
  // The season's day (crickets, birds thinning, the rut, the trout run, ice, low water, bare aspens).
  const day = seasonDay(s, s.tick);
  const sky = skyNow(s);
  const wx = weatherNow(s, w);
  const low = lowWater(day);
  const ice = lakeIce(day);
  const air = baseAir(s, band) + wx.temp;
  const raw: Raw[] = [];

  // Water: the snow-fed falls and streams go quieter as the rivers drop; the lake's waves need wind and open water.
  const waves = (0.25 + wx.wind) * (1 - ice / 3);
  // The insects over the water are heard before the kid walks into them (2026-11-28, the user: a warning).
  const insectHour = insectTime(s);
  for (const e of waterEmitters(w)) {
    if (Math.abs(e.x - p.x) > RANGE || Math.abs(e.y - p.y) > RANGE) continue;
    if (e.kind === 'swarm') {
      if (insectHour && Math.abs(e.x - p.x) <= SWARM_RANGE && Math.abs(e.y - p.y) <= SWARM_RANGE) raw.push({ kind: 'swarm', x: e.x, y: e.y, elev: e.elev, power: e.power, rough: 0 });
      continue;
    }
    const scale = e.kind === 'lake' ? waves : 1 - 0.55 * low;
    raw.push({ kind: e.kind, x: e.x, y: e.y, elev: e.elev, power: e.power * scale, rough: e.rough });
  }

  // Fires, and burning trees (louder: a whole tree going up).
  for (const f of s.fires) if (burning(f) && cheb(f.x, f.y, p.x, p.y) <= 12) raw.push({ kind: 'fire', x: f.x, y: f.y, elev: w.elev[idx(f.x, f.y)]!, power: f.signal ? 0.05 : 0.015, rough: 0 });
  for (const t of s.wild?.burning ?? []) if (cheb(t.x, t.y, p.x, p.y) <= 24) raw.push({ kind: 'fire', x: t.x, y: t.y, elev: w.elev[idx(t.x, t.y)]!, power: 0.08, rough: 0 });

  // Animals, each when it would be making a noise.
  let hush = false;
  for (const a of s.animals) {
    if (!abroad(a)) continue;
    const d = cheb(a.x, a.y, p.x, p.y);
    if (d > RANGE) continue;
    const at = idx(a.x, a.y);
    const elev = w.elev[at]!;
    const push = (kind: SourceKind, power: number) => raw.push({ kind, x: a.x, y: a.y, elev, power, rough: 0 });
    const awake = active(a.kind, hour);
    switch (a.kind) {
      case 'jay':
        // Loudest at a patch they're raiding: the safe berries (SPEC 9). Quiet, sitting out the rain.
        if (awake && !stormBound(s, w, a)) push('jay', a.tx >= 0 && cheb(a.x, a.y, a.tx, a.ty) <= 2 ? 0.05 : 0.02);
        break;
      case 'marmot':
        if (a.mode === 'flee') push('whistle', 0.4);
        break;
      case 'bear': {
        if (!awake) break;
        const ft = w.feature[at]!;
        const feeding = ft === F.bush || ft === F.plant;
        push('bear', feeding ? 0.05 : 0.008);
        break;
      }
      case 'elk':
        if (a.bull && day >= RUT[0] && day <= RUT[1] && hour >= 17 && hour < 21) push('bugle', 1);
        break;
      case 'porcupine':
        if (awake) push(s.builds.some((b) => cheb(b.x, b.y, a.x, a.y) <= 1) || cheb(a.x, a.y, p.x, p.y) <= 1 ? 'gnaw' : 'scurry', 0.006);
        break;
      case 'packrat':
        if (awake) push('scurry', 0.004);
        break;
      case 'goat': {
        if (!awake) break;
        const t = w.terrain[at]!;
        if (t === T.rock || t === T.talus || t === T.scree) push('rockfall', 0.12);
        break;
      }
      case 'cougar':
        // Silent itself; the birds hush round it.
        if ((a.mode === 'stalk' && d <= 24) || d <= 12) hush = true;
        break;
      default:
        break;
    }
    if (ANIMALS[a.kind].danger !== undefined && a.mode === 'warn' && d <= 14) hush = true;
  }

  // Trout rising at dusk, and splashing up the stream in the run.
  const run = day >= TROUT_RUN[0] && day <= TROUT_RUN[1];
  for (const f of s.fish) {
    if (cheb(f.x, f.y, p.x, p.y) > 14) continue;
    const elev = w.elev[idx(f.x, f.y)]!;
    if (hour >= 19 && hour < 21) raw.push({ kind: 'rise', x: f.x, y: f.y, elev, power: 0.006, rough: 0 });
    if (run && w.terrain[idx(f.x, f.y)] === T.stream) raw.push({ kind: 'splash', x: f.x, y: f.y, elev, power: 0.01, rough: 0 });
  }

  // Flies over the carcass in warm weather.
  if (air > 5 && hour >= 8 && hour < 19) {
    for (const lm of w.landmarks) if (lm.kind === 'carcass' && cheb(lm.x, lm.y, p.x, p.y) <= 12) raw.push({ kind: 'flies', x: lm.x, y: lm.y, elev: w.elev[idx(lm.x, lm.y)]!, power: 0.03, rough: 0 });
  }

  // ---- Beds: what's all round ----
  let conifer = 0;
  let aspen = 0;
  let n = 0;
  let sumElev = 0;
  let waterNear = false;
  for (let dy = -3; dy <= 3; dy++) for (let dx = -3; dx <= 3; dx++) {
    if (!inBounds(p.x + dx, p.y + dy)) continue;
    const i = idx(p.x + dx, p.y + dy);
    const ft = w.feature[i]!;
    n++;
    if (ft === F.conifer || ft === F.thicket || ft === F.stunted) conifer++;
    else if (ft === F.aspen) aspen++;
    if (Math.abs(dx) <= 2 && Math.abs(dy) <= 2 && (w.terrain[i] === T.shallows || w.terrain[i] === T.deep)) waterNear = true;
  }
  let m = 0;
  for (let dy = -6; dy <= 6; dy += 2) for (let dx = -6; dx <= 6; dx += 2) {
    if (!inBounds(p.x + dx, p.y + dy)) continue;
    sumElev += w.elev[idx(p.x + dx, p.y + dy)]!;
    m++;
  }
  const above = w.elev[here]! - sumElev / m;
  const exposed = Math.min(1, Math.max(0, above / 12) + (band >= BAND.alpine ? 0.5 : band === BAND.subalpine ? 0.2 : 0));
  const forest = (conifer + aspen) / n;
  const shelter = shelterAt(s, w, p.x, p.y);
  const rain = sky.wet && !wx.snow ? sky.rain : 0;
  const surface = shelter.rain >= 0.5 ? 'shelter' : forest > 0.35 ? 'canopy' : waterNear ? 'lake' : 'open';
  // Drips off the trees: while it rains, and for two hours after a wet spell ends, fewer as they dry (the
  // user, 2026-11-28: "need dripping sounds from leaves"). Not in snow: it lies on the branches.
  const since = ((START_MINUTE * MIN + s.tick) % (PERIOD_HOURS * 60 * MIN)) / MIN;
  const before = WEATHER[weatherAt(s, s.tick - (since + 1) * MIN)].rain;
  const wetLeaves = wx.snow ? 0 : Math.max(rain, before * Math.max(0, 1 - since / 120) * (sky.wet ? 1 : 0.8));
  const leafy = Math.min(1, (conifer + aspen * (1 - aspenBare(day, band))) / n / 0.35);
  const drip = wetLeaves * Math.min(1, leafy + (shelter.rain >= 0.5 ? 0.6 : 0));
  const whine = insectsOut(s, w) && !insectsKeptOff(s, w) ? 0.6 : 0;
  const night = hour >= 21 || hour < 5;
  const crickets = night && day < 45 && band <= BAND.montane && !sky.wet && air > 4 ? Math.min(1, (air - 4) / 8) : 0;
  // Birds: a chorus at dawn, quieter by day, a little at evening, fewer as the season goes; none at night or in hard rain.
  const birdHour = hour >= 5 && hour < 8 ? 0.7 : hour >= 8 && hour < 18 ? 0.3 : hour >= 18 && hour < 20 ? 0.45 : 0;
  // None in rain or a gale; fewer in a drizzle or fog.
  const birdWeather = sky.rain >= 0.5 || sky.wind >= 0.8 ? 0 : sky.wet || sky.fog >= 0.5 ? 0.5 : 1;
  const birdsWould = birdHour * birdWeather * (0.3 + 0.7 * forest) * Math.max(0.15, 1 - Math.max(0, day - 20) / 40) * (band >= BAND.alpine ? 0.3 : 1);
  const birds = hush ? 0 : birdsWould;
  // Thunder: overhead in a thunderstorm; before one, far rumbles that come nearer over the last nine hours.
  let thunder = 0;
  let thunderNear = false;
  if (sky.thunder === 2) {
    thunder = 1;
    thunderNear = true;
  } else if (sky.thunder === 1) {
    // Set by hand in the dev panel: far off, about as near as it gets before a storm.
    thunder = 0.5;
  } else if (sky.thunder < 0) {
    const now = periodAt(s.tick);
    const f = s.weather.f;
    const period = PERIOD_HOURS * 60 * MIN;
    for (let k = 1; k <= 3; k++) {
      if (now + k >= f.length) break;
      const ahead = ALL[f[now + k]!]!;
      if (ahead === 'thunderstorm' || ahead === 'severe') {
        // Ticks until that period begins, out of the nine hours looked ahead.
        const left = (now + k) * period - (START_MINUTE * MIN + s.tick);
        thunder = Math.max(0.15, 1 - left / (3 * period)) * 0.6;
        break;
      }
    }
  }
  const pack = snowpack(s)[band]!;
  const softened = Math.min(0.7, Math.min(1, pack) * 0.45 + (wx.snow ? 0.25 : 0));
  const beds: Beds = {
    wind: wx.wind,
    conifer: conifer / n,
    aspen: aspen / n,
    bare: aspenBare(day, band),
    open: 1 - forest,
    exposed,
    rain,
    surface,
    snowing: wx.snow && sky.wet,
    drip,
    whine,
    crickets,
    temp: air,
    birds,
    hushed: hush && birdsWould > 0.15,
    thunder,
    thunderNear,
    softened,
  };

  // ---- Gather by way, then what stands out ----
  const groups = new Map<string, { kind: SourceKind; dir: number; p: number; x: number; y: number; dist: number; muffle: number; dull: number; rough: number }>();
  const order: string[] = [];
  for (const r of raw) {
    const dx = r.x - p.x;
    const dy = r.y - p.y;
    const d = Math.sqrt(dx * dx + dy * dy);
    const reach = r.power / (1 + d * d);
    if (loudness(reach) < FAINT * 0.7) continue;
    const b = between(w, p.x, p.y, ear, r.x, r.y, r.elev + (r.kind === 'falls' ? 3 : 1));
    // A fall's roar is low and broad, and comes off the rock round it: ridges take less of it.
    const muffled = r.kind === 'falls' ? 0.45 : 0.8;
    const got = reach * (1 - muffled * b.muffle) * (1 - 0.3 * b.dull) * (1 - softened * 0.5);
    if (got <= 0) continue;
    const dir = d < 1.5 ? -1 : compass(dx, dy);
    const key = `${r.kind}:${dir}`;
    let g = groups.get(key);
    if (!g) {
      g = { kind: r.kind, dir, p: 0, x: 0, y: 0, dist: d, muffle: 0, dull: 0, rough: 0 };
      groups.set(key, g);
      order.push(key);
    }
    g.p += got;
    g.x += got * r.x;
    g.y += got * r.y;
    g.dist = Math.min(g.dist, d);
    g.muffle += got * b.muffle;
    g.dull += got * b.dull;
    g.rough += got * r.rough;
  }
  const sources: Heard[] = [];
  for (const key of order) {
    const g = groups.get(key)!;
    const level = loudness(g.p);
    if (level < FAINT) continue;
    sources.push({ kind: g.kind, dir: g.dir, x: g.x / g.p, y: g.y / g.p, dist: g.dist, level, muffle: g.muffle / g.p, dull: g.dull / g.p, rough: g.rough / g.p, clear: false });
  }
  // Loudest first; ties by kind and way, so the order never rests on anything but the numbers.
  sources.sort((a, b) => b.level - a.level || (a.kind < b.kind ? -1 : a.kind > b.kind ? 1 : a.dir - b.dir));
  // What stands out: over the wind (more out in the open), the rain, and anything much louder.
  const windMask = Math.min(0.6, beds.wind * (0.25 + 0.35 * beds.exposed + 0.15 * beds.conifer));
  const bedMask = Math.max(windMask, rain * (surface === 'shelter' ? 0.55 : 0.45), thunderNear ? 0.3 : 0);
  const top = sources[0]?.level ?? 0;
  // A fall's roar is unlike anything else, so a louder stream near by doesn't hide it.
  for (const h of sources) h.clear = h.level >= Math.max(FAINT + 0.03, bedMask, h === sources[0] || h.kind === 'falls' ? 0 : top * 0.45);
  return { sources, beds };
}
