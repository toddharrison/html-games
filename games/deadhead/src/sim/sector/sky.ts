// The sky (SPEC 5.10): stars born in clouds at different times, living by their mass, dying as their mass says.
// The clouds and the deep sky's stars come first; each system's star once the systems are placed (it is young
// near a cloud). Rolls only the `sky` stream. Integer maths only (SPEC 17.3).

import { CLASSES, REGIONS as RG, SKY, type ClassData, type RegionKind, type StarClass } from '../../content/sky.ts';
import { GEOGRAPHY as G } from '../../content/sector.ts';
import { DIRECTIONS, isqrt, lerp } from '../math.ts';
import { chance, nextInt, nextRange, type RngState } from '../rng.ts';
import type { Lane, Oval, Region, Sky, Star, StarStage, StarSystem, Stretch } from './types.ts';
import { weighted } from './world.ts';

const FOREVER = 999_999_999;

export function classData(cls: StarClass): ClassData {
  return CLASSES.find((c) => c.cls === cls)!;
}

/** How long a star burns, kyr: its class's life, shorter toward the heavy end of the class. */
export function lifeOf(cls: StarClass, mass: number): number {
  const c = classData(cls);
  return c.life >= FOREVER ? FOREVER : Math.floor((c.life * c.mass[0]) / Math.max(1, mass));
}

/** SPEC 5.10.1: what a star of this class, mass, and age is now, and how long ago it died (-1 alive). */
export function stageOf(cls: StarClass, mass: number, born: number): { stage: StarStage; died: number } {
  if (born < classData(cls).forming) return { stage: 'protostar', died: -1 };
  const life = lifeOf(cls, mass);
  if (born < Math.floor((life * SKY.subgiant) / 100)) return { stage: 'main', died: -1 };
  if (born < Math.floor((life * SKY.giant) / 100)) return { stage: 'subgiant', died: -1 };
  if (born < life) return { stage: mass >= SKY.supergiantMass ? 'supergiant' : 'giant', died: -1 };
  const died = born - life;
  return { stage: mass < SKY.supernovaMass ? 'whiteDwarf' : mass >= SKY.blackHoleMass ? 'blackHole' : 'neutron', died };
}

/** A star born `born` kyr ago, its class drawn by `pool`'s weights, no heavier than `most` (a second star's cap). */
function makeStar(r: RngState, born: number, pool: 'system' | 'deep', most = Infinity, paired = true): Star {
  const fits = CLASSES.filter((c) => c.mass[0] <= most);
  const c = classData(weighted(r, fits.map((x) => [x.cls, x[pool]] as const)));
  const mass = nextRange(r, c.mass[0], Math.min(c.mass[1], most));
  const { stage, died } = stageOf(c.cls, mass, born);
  const neutronRoll = nextInt(r, 100);
  const pulseRoll = nextInt(r, 100);
  const flareRoll = nextInt(r, 4);
  const star: Star = {
    cls: c.cls, mass, born, stage, died,
    neutron: stage === 'neutron' ? (neutronRoll < SKY.magnetar ? 'magnetar' : 'pulsar') : null,
    pulsing: (stage === 'giant' || stage === 'supergiant') && pulseRoll < SKY.pulsing,
    // Young red dwarfs flare hard, young K stars a little (SPEC 5.10.2).
    flare: stage === 'main' && born < SKY.flareYoung ? (c.cls === 'M' ? 1 + (flareRoll % 3) : c.cls === 'K' ? flareRoll % 2 : 0) : 0,
    second: null,
  };
  if (paired && chance(r, SKY.second, 100)) star.second = makeStar(r, born, 'deep', mass, false);
  return star;
}

/** How far a point is beyond an oval's edge, map units (negative inside), the ellipse taken as a circle of its mean. */
export function beyondOval(c: Oval, x: number, y: number): number {
  const R = Math.floor((c.rx + c.ry) / 2);
  const dx = Math.floor(((x - c.x) * R) / Math.max(1, c.rx));
  const dy = Math.floor(((y - c.y) * R) / Math.max(1, c.ry));
  return isqrt(dx * dx + dy * dy) - R;
}

const nearestCloud = (sky: Sky, x: number, y: number) => Math.min(Infinity, ...sky.clouds.map((c) => beyondOval(c, x, y)));

/** A birth for a star at (x, y): young near a cloud more often than not, else of the arm's old disc. */
function birth(r: RngState, sky: Sky, x: number, y: number, young?: boolean): number {
  const near = nearestCloud(sky, x, y) < SKY.nearCloud;
  if (young ?? chance(r, near ? SKY.youngNear : SKY.youngFar, 100)) return Math.min(nextRange(r, SKY.young[0], SKY.young[1]), nextRange(r, SKY.young[0], SKY.young[1]));
  return nextRange(r, SKY.old[0], SKY.old[1]);
}

/** SPEC 5.10.1: the clouds, then the deep sky's stars (clumped at a cloud's edge, or scattered and old). */
export function makeSky(r: RngState): Sky {
  const { w, h } = G.map;
  const sky: Sky = { clouds: [], stars: [], regions: [] };
  const clouds = nextRange(r, SKY.clouds[0], SKY.clouds[1]);
  for (let i = 0; i < clouds; i++) {
    sky.clouds.push({ x: nextInt(r, w), y: nextInt(r, h), rx: nextRange(r, SKY.cloudR[0], SKY.cloudR[1]), ry: nextRange(r, SKY.cloudR[0], SKY.cloudR[1]) });
  }
  // Each cloud's cluster: young stars born together at a point on its edge.
  const clumps = sky.clouds.map((c) => {
    const d = DIRECTIONS[nextInt(r, DIRECTIONS.length)]!;
    return { x: c.x + Math.floor((d[0] * c.rx) / 1000), y: c.y + Math.floor((d[1] * c.ry) / 1000) };
  });
  const count = nextRange(r, SKY.deep[0], SKY.deep[1]);
  for (let i = 0; i < count; i++) {
    const k = sky.clouds.length ? nextInt(r, sky.clouds.length) : -1;
    const clumped = k >= 0 && chance(r, SKY.clustered, 100);
    let x: number;
    let y: number;
    if (clumped) {
      const d = DIRECTIONS[nextInt(r, DIRECTIONS.length)]!;
      const out = nextInt(r, 30);
      x = clumps[k]!.x + Math.floor((d[0] * out) / 1000);
      y = clumps[k]!.y + Math.floor((d[1] * out) / 1000);
    } else {
      x = nextInt(r, w);
      y = nextInt(r, h);
    }
    const star = makeStar(r, birth(r, sky, x, y, clumped || undefined), 'deep');
    sky.stars.push({ ...star, x, y, cluster: clumped ? k : -1 });
  }
  return sky;
}

/** SPEC 5.10.1: each system's star, once the systems are placed. */
export function starSystems(r: RngState, sky: Sky, systems: StarSystem[]): void {
  for (const sys of systems) sys.star = makeStar(r, birth(r, sky, sys.x, sys.y), 'system');
}

/** How much cover a point has, 0-100: the most any region it lies in gives (its kind's cover by its density). */
export function coverAt(sky: Sky | undefined, x: number, y: number): number {
  let most = 0;
  for (const g of sky?.regions ?? []) {
    const c = RG.cover[g.kind] ?? 0;
    if (c > 0 && inRegion(g, x, y)) most = Math.max(most, Math.floor((c * g.density) / 100));
  }
  return most;
}

/** Is a point in a region: inside one of its blobs (and, for a ring, outside its inner edge)? */
export function inRegion(reg: Region, x: number, y: number): boolean {
  return reg.blobs.some((o) => {
    const b = beyondOval(o, x, y);
    return b < 0 && (reg.ring === 0 || b >= Math.floor((Math.floor((o.rx + o.ry) / 2) * (reg.ring - 100)) / 100));
  });
}

const round = (x: number, y: number, r: number): Oval => ({ x, y, rx: r, ry: r });

/**
 * SPEC 5.10.4: the regions between the systems, from their causes: each cloud's dark; its cluster of young stars;
 * gas lit round young O and B stars near a cloud, dust lit round A stars; a recent supernova's shell; a recently dead
 * light star's nebula; a neutron star's field; dust lanes off the clouds (swept away inside a shell); rogue planets.
 */
export function skyRegions(r: RngState, sky: Sky, systems: StarSystem[]): void {
  const add = (kind: RegionKind, blobs: Oval[], density: number, cause: Region['cause'], of: number, ring = 0) =>
    sky.regions.push({ id: sky.regions.length, kind, blobs, ring, density, cause, of, charted: -1, name: '' });
  const roll = (range: readonly [number, number]) => nextRange(r, range[0], range[1]);

  sky.clouds.forEach((c, i) => add('dark', [{ ...c }], roll(RG.dark.density), 'cloud', i));
  sky.clouds.forEach((_, k) => {
    const born = sky.stars.filter((d) => d.cluster === k);
    if (born.length < RG.cluster.least) return;
    const x = Math.floor(born.reduce((t, d) => t + d.x, 0) / born.length);
    const y = Math.floor(born.reduce((t, d) => t + d.y, 0) / born.length);
    const reach = Math.max(...born.map((d) => isqrt((d.x - x) * (d.x - x) + (d.y - y) * (d.y - y))));
    add('cluster', [round(x, y, reach + RG.cluster.pad)], roll(RG.cluster.density), 'cloud', k);
    // Its stars light one nebula together: gas if an O or B star is among them, else dust if an A star is.
    const lights = born.filter((d) => d.died < 0);
    const kind = lights.some((d) => d.cls === 'O' || d.cls === 'B') ? 'emission' : lights.some((d) => d.cls === 'A') ? 'reflection' : null;
    if (kind) add(kind, [round(x, y, reach + roll(RG[kind].r))], roll(RG[kind].density), 'cloud', k);
  });

  // The stars that mark the sky: the deep sky's, then each system's.
  const lit = [
    ...sky.stars.map((s, i) => ({ s: s as Star, x: s.x, y: s.y, cause: 'star' as const, of: i })),
    ...systems.map((y) => ({ s: y.star!, x: y.x, y: y.y, cause: 'system' as const, of: y.id })),
  ];
  const alive = (s: Star) => s.died < 0;
  for (const { s, x, y, cause, of } of lit) {
    // A cluster's stars light its nebula together (above).
    const near = (cause !== 'star' || sky.stars[of]!.cluster < 0) && nearestCloud(sky, x, y) < SKY.nearCloud;
    if (near && alive(s) && (s.cls === 'O' || s.cls === 'B')) add('emission', [round(x, y, roll(RG.emission.r))], roll(RG.emission.density), cause, of);
    else if (near && alive(s) && s.cls === 'A') add('reflection', [round(x, y, roll(RG.reflection.r))], roll(RG.reflection.density), cause, of);
    if (s.died >= 0 && s.died < SKY.shell && s.mass >= SKY.supernovaMass) {
      const rad = lerp(RG.shell.r[0], RG.shell.r[1], s.died, SKY.shell);
      add('shell', [round(x, y, rad)], lerp(RG.shell.density[0], RG.shell.density[1], s.died, SKY.shell), cause, of, RG.shell.ring);
    }
    if (s.stage === 'whiteDwarf' && s.died < SKY.planetary) add('planetary', [round(x, y, roll(RG.planetary.r))], roll(RG.planetary.density), cause, of);
    if (s.neutron) add('field', [round(x, y, RG.field[s.neutron])], roll(RG.field.density), cause, of);
  }

  // Dust lanes: chains reaching out from a cloud's edge, each blob a step further, swept away inside a shell.
  const shells = sky.regions.filter((g) => g.kind === 'shell');
  sky.clouds.forEach((c, i) => {
    const lanes = roll(RG.dust.per);
    for (let n = 0; n < lanes; n++) {
      const d = DIRECTIONS[nextInt(r, DIRECTIONS.length)]!;
      const count = roll(RG.dust.blobs);
      const blobs: Oval[] = [];
      let x = c.x + Math.floor((d[0] * c.rx) / 1000);
      let y = c.y + Math.floor((d[1] * c.ry) / 1000);
      for (let b = 0; b < count; b++) {
        const rad = roll(RG.dust.r);
        // Each blob drifts a little off the line, as filaments do.
        const bend = DIRECTIONS[nextInt(r, DIRECTIONS.length)]!;
        x += Math.floor((d[0] * rad * 3) / 2000) + Math.floor((bend[0] * rad) / 3000);
        y += Math.floor((d[1] * rad * 3) / 2000) + Math.floor((bend[1] * rad) / 3000);
        if (x < 0 || y < 0 || x > G.map.w || y > G.map.h) break;
        if (!shells.some((g) => beyondOval(g.blobs[0]!, x, y) < 0)) blobs.push(round(x, y, rad));
      }
      if (blobs.length) add('dust', blobs, roll(RG.dust.density), 'cloud', i);
    }
  });

  const rogues = roll(RG.rogue.count);
  for (let n = 0; n < rogues; n++) add('rogue', [round(nextInt(r, G.map.w), nextInt(r, G.map.h), RG.rogue.r)], 0, 'none', -1);
}

/**
 * SPEC 5.10.4-5.10.5: each lane's stretches through the regions, looked at in `steps`; its slow going (dark and dust,
 * by density and the stretch's share) and a black hole's bend (passing near one, not ending at it) added to its days.
 */
export function crossLanes(sky: Sky, systems: StarSystem[], lanes: Lane[]): void {
  const n = RG.steps;
  const holes = [
    ...sky.stars.filter((s) => s.stage === 'blackHole').map((s) => ({ x: s.x, y: s.y, sys: -1 })),
    ...systems.filter((y) => y.star?.stage === 'blackHole').map((y) => ({ x: y.x, y: y.y, sys: y.id })),
  ];
  for (const l of lanes) {
    const a = systems[l.a]!;
    const b = systems[l.b]!;
    const at = (t: number) => [a.x + Math.floor(((b.x - a.x) * t) / n), a.y + Math.floor(((b.y - a.y) * t) / n)] as const;
    const stretches: Stretch[] = [];
    for (const reg of sky.regions) {
      if (reg.kind === 'rogue') continue;
      let from = -1;
      for (let t = 0; t <= n + 1; t++) {
        const inside = t <= n && inRegion(reg, ...at(t));
        if (inside && from < 0) from = t;
        if (!inside && from >= 0) {
          stretches.push({ region: reg.id, from: Math.floor((from * 100) / n), to: Math.floor(((t - 1) * 100) / n) });
          from = -1;
        }
      }
    }
    stretches.sort((x, y) => x.from - y.from || x.region - y.region);
    // Slow going: per stretch, its share of the lane times the region's density and its kind's slowness.
    let slow = 0;
    for (const st of stretches) {
      const reg = sky.regions[st.region]!;
      slow += (st.to - st.from) * reg.density * (RG.slow[reg.kind] ?? 0);
    }
    const base = l.days;
    l.slow = Math.floor((base * slow + 500_000) / 1_000_000);
    const nearest = (h: { x: number; y: number }) => {
      let best = Infinity;
      for (let t = 0; t <= n; t++) {
        const [x, y] = at(t);
        best = Math.min(best, isqrt((x - h.x) * (x - h.x) + (y - h.y) * (y - h.y)));
      }
      return best;
    };
    l.bend = holes.some((h) => h.sys !== l.a && h.sys !== l.b && nearest(h) < RG.bend.near) ? RG.bend.days : 0;
    l.stretches = stretches;
    l.days = base + l.slow + l.bend;
  }
}
