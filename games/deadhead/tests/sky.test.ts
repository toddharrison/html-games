// The sky (SPEC 5.10): stars by mass and birth, the clouds, the deep sky, each system's star.

import { describe, expect, it } from 'vitest';
import { REGIONS, SKY } from '../src/content/sky.ts';
import { DEFAULT_FORM, generateSector } from '../src/sim/sector/generate.ts';
import { makeRng } from '../src/sim/rng.ts';
import { beyondOval, coverAt, crossLanes, inRegion, lifeOf, makeSky, stageOf, starSystems } from '../src/sim/sector/sky.ts';
import type { Lane, Region, Sky, Star, StarSystem } from '../src/sim/sector/types.ts';

const system = (id: number, x: number, y: number): StarSystem => ({ id, x, y, bodies: [], beacons: [], name: '', charted: -1 });

describe('a star by its mass and birth (SPEC 5.10.1)', () => {
  it('lives, swells, and dies by its mass', () => {
    expect(stageOf('G', 100, 4_600_000).stage).toBe('main');
    expect(stageOf('G', 80, 9_500_000).stage).toBe('giant');
    expect(stageOf('G', 100, 11_000_000)).toEqual({ stage: 'whiteDwarf', died: 11_000_000 - lifeOf('G', 100) });
    expect(stageOf('G', 100, 5_000).stage).toBe('protostar');
    expect(stageOf('M', 20, 10_000_000).stage).toBe('main');
    expect(stageOf('O', 2000, 3_000).stage).toBe('main');
    expect(stageOf('O', 2000, 4_700).stage).toBe('supergiant');
    expect(stageOf('O', 2000, 10_000).stage).toBe('neutron');
    expect(stageOf('O', 4000, 10_000).stage).toBe('blackHole');
  });

  it('burns shorter toward the heavy end of its class', () => {
    expect(lifeOf('B', 1500)).toBeLessThan(lifeOf('B', 300));
    expect(lifeOf('O', 6000)).toBeLessThan(lifeOf('B', 1599));
  });
});

describe('the sky (SPEC 5.10.1)', () => {
  it('is a function of its stream', () => {
    expect(makeSky(makeRng('a', 'sky'))).toEqual(makeSky(makeRng('a', 'sky')));
    expect(makeSky(makeRng('a', 'sky'))).not.toEqual(makeSky(makeRng('b', 'sky')));
  });

  it('clumps a cluster of young stars at a cloud', () => {
    for (let i = 0; i < 20; i++) {
      const sky = makeSky(makeRng(`c${i}`, 'sky'));
      expect(sky.clouds.length).toBeGreaterThanOrEqual(SKY.clouds[0]);
      for (const d of sky.stars.filter((x) => x.cluster >= 0)) {
        expect(d.born).toBeLessThanOrEqual(SKY.young[1]);
        expect(beyondOval(sky.clouds[d.cluster]!, d.x, d.y)).toBeLessThan(SKY.nearCloud);
      }
    }
  });

  it('over many sectors holds every stage, recent deaths, and second stars', () => {
    const all: Star[] = [];
    for (let i = 0; i < 300; i++) {
      const r = makeRng(`spread-${i}`, 'sky');
      const sky = makeSky(r);
      const systems = [0, 1, 2, 3, 4, 5].map((k) => system(k, 100 + k * 150, 100 + ((k * 230) % 500)));
      starSystems(r, sky, systems);
      all.push(...sky.stars, ...systems.map((y) => y.star!));
    }
    const stages = new Set(all.map((x) => x.stage));
    for (const st of ['protostar', 'main', 'subgiant', 'giant', 'supergiant', 'whiteDwarf', 'neutron', 'blackHole'] as const) expect(stages).toContain(st);
    expect(all.some((x) => x.died >= 0 && x.died < SKY.shell && x.mass >= SKY.supernovaMass)).toBe(true);
    expect(all.some((x) => x.neutron === 'magnetar')).toBe(true);
    expect(all.some((x) => x.second !== null)).toBe(true);
    expect(all.some((x) => x.flare > 0)).toBe(true);
    // A second star is never the heavier.
    for (const x of all) if (x.second) expect(x.second.mass).toBeLessThanOrEqual(x.mass);
  });
});

describe('between the systems (SPEC 5.10.4)', () => {
  const sectors = Array.from({ length: 40 }, (_, i) => generateSector(`regions-${i}`, DEFAULT_FORM));

  it('every region comes from its cause', () => {
    for (const s of sectors) {
      const sky = s.sky!;
      const star = (g: Region): Star => (g.cause === 'star' ? sky.stars[g.of]! : s.systems[g.of]!.star!);
      sky.clouds.forEach((c, i) => expect(sky.regions.some((g) => g.kind === 'dark' && g.of === i && g.blobs[0]!.x === c.x)).toBe(true));
      for (const g of sky.regions) {
        expect(g.id).toBe(sky.regions.indexOf(g));
        expect(g.density).toBeGreaterThanOrEqual(0);
        expect(g.density).toBeLessThanOrEqual(100);
        if (g.kind === 'shell') expect(star(g).died).toBeLessThan(SKY.shell);
        if (g.kind === 'field') expect(star(g).neutron).not.toBeNull();
        if (g.kind === 'planetary') expect(star(g).stage).toBe('whiteDwarf');
        if (g.kind === 'cluster') expect(sky.stars.filter((d) => d.cluster === g.of).length).toBeGreaterThanOrEqual(REGIONS.cluster.least);
      }
      // Every neutron star has its field; every recent supernova its shell.
      sky.stars.forEach((d, i) => {
        if (d.neutron) expect(sky.regions.some((g) => g.kind === 'field' && g.cause === 'star' && g.of === i)).toBe(true);
        if (d.died >= 0 && d.died < SKY.shell && d.mass >= SKY.supernovaMass) expect(sky.regions.some((g) => g.kind === 'shell' && g.cause === 'star' && g.of === i)).toBe(true);
      });
    }
  });

  it('a lane crosses what lies on its line, and its days carry the slow going and the bend', () => {
    let slowed = 0;
    for (const s of sectors) {
      for (const l of s.lanes) {
        const a = s.systems[l.a]!;
        const b = s.systems[l.b]!;
        for (const st of l.stretches!) {
          expect(st.from).toBeLessThanOrEqual(st.to);
          expect(st.from).toBeGreaterThanOrEqual(0);
          expect(st.to).toBeLessThanOrEqual(100);
          // The stretch's start lies in its region (looked at on the same steps).
          const t = Math.floor((st.from * REGIONS.steps + 99) / 100);
          const x = a.x + Math.floor(((b.x - a.x) * t) / REGIONS.steps);
          const y = a.y + Math.floor(((b.y - a.y) * t) / REGIONS.steps);
          expect(inRegion(s.sky!.regions[st.region]!, x, y)).toBe(true);
        }
        const slows = l.stretches!.some((st) => REGIONS.slow[s.sky!.regions[st.region]!.kind]);
        if (!slows) expect(l.slow).toBe(0);
        if (l.slow! > 0) slowed++;
        expect([0, REGIONS.bend.days]).toContain(l.bend);
      }
    }
    expect(slowed).toBeGreaterThan(0);
  });

  it('a ring is hollow, a blob is not', () => {
    const ring: Region = { id: 0, kind: 'shell', blobs: [{ x: 500, y: 300, rx: 100, ry: 100 }], ring: 70, density: 50, cause: 'none', of: -1, charted: -1, name: '' };
    expect(inRegion(ring, 500, 300)).toBe(false);
    expect(inRegion(ring, 585, 300)).toBe(true);
    expect(inRegion(ring, 605, 300)).toBe(false);
    expect(inRegion({ ...ring, ring: 0 }, 500, 300)).toBe(true);
  });

  it('a lane bends round a black hole it passes, not one it ends at', () => {
    const systems = [system(0, 100, 300), system(1, 900, 300)];
    systems[0]!.star = { ...stageStar('G', 100, 4_600_000) };
    systems[1]!.star = { ...stageStar('O', 4000, 10_000) };
    const sky: Sky = { clouds: [], stars: [{ ...stageStar('O', 4000, 10_000), x: 500, y: 320, cluster: -1 }], regions: [] };
    const lane: Lane = { id: 0, a: 0, b: 1, days: 12, charted: -1 };
    crossLanes(sky, systems, [lane]);
    expect(lane.bend).toBe(REGIONS.bend.days);
    expect(lane.days).toBe(12 + REGIONS.bend.days);
    const away: Lane = { id: 0, a: 0, b: 1, days: 12, charted: -1 };
    crossLanes({ ...sky, stars: [] }, systems, [away]);
    expect(away.bend).toBe(0);
  });
});

function stageStar(cls: Star['cls'], mass: number, born: number): Star {
  return { cls, mass, born, ...stageOf(cls, mass, born), neutron: null, pulsing: false, flare: 0, second: null };
}

describe('the history reads the sky (SPEC 5.10.4)', () => {
  const sectors = Array.from({ length: 40 }, (_, i) => generateSector(`history-${i}`, DEFAULT_FORM));

  it('names a region when a charted lane first crosses it, in the chronicle', () => {
    let named = 0;
    for (const s of sectors) {
      for (const l of s.lanes.filter((x) => x.charted >= 0)) {
        for (const st of l.stretches!) {
          const g = s.sky!.regions[st.region]!;
          expect(g.charted, `${s.seed} region ${g.id}`).toBeGreaterThanOrEqual(0);
          const e = s.chronicle[g.charted]!;
          expect(e.kind.toLowerCase()).toBe(`charted${g.kind}`);
          expect(g.name.length).toBeGreaterThan(0);
          named++;
        }
      }
      for (const g of s.sky!.regions) if (g.charted < 0) expect(g.name).toBe('');
    }
    expect(named).toBeGreaterThan(0);
  });

  it('bands base in cover more than the sector at large does, and on rocks to hide among', () => {
    let havens = 0;
    let havenCover = 0;
    let systems = 0;
    let systemCover = 0;
    let rocks = 0;
    let platforms = 0;
    for (const s of sectors) {
      for (const y of s.systems.filter((x) => x.charted >= 0)) {
        systems++;
        systemCover += coverAt(s.sky, y.x, y.y);
      }
      for (const o of s.orgs.filter((x) => x.kind === 'band')) {
        const p = s.places[o.base]!;
        if (p.role !== 'haven') continue;
        havens++;
        havenCover += coverAt(s.sky, s.systems[p.system]!.x, s.systems[p.system]!.y);
        if (p.body >= 0 && s.bodies[p.body]!.kind !== 'moon') rocks++;
      }
      platforms += s.places.filter((p) => p.role === 'platform' && p.body >= 0 && ['disc', 'cluster', 'comets'].includes(s.bodies[p.body]!.kind)).length;
    }
    expect(havens).toBeGreaterThan(0);
    expect(havenCover * systems).toBeGreaterThan(systemCover * havens);
    expect(rocks).toBeGreaterThan(0);
    expect(platforms).toBeGreaterThan(0);
  });
});
