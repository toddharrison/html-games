import { describe, expect, it } from 'vitest';
import { ENEMIES, type EnemyId } from '../../src/content/enemies';
import { TRAIN_CARS } from '../../src/content/trainCars';
import { DISCOVERIES_KEY, loadDiscoveries, loadGensSeen, loadOverpassSeen, loadTrenchSeen, parseDiscoveries, saveDiscoveries, saveGenSeen, saveOverpassSeen, saveTrenchSeen } from '../../src/save/discoveries';
import type { StorageLike } from '../../src/save/runSave';
import { IDLE_COMMAND } from '../../src/sim/behemoth';
import { spawnEnemy } from '../../src/sim/enemies';
import { endlessWorldOptions } from '../../src/sim/endless';
import { createWorld, stepWorld, type World, type WorldOptions } from '../../src/sim/world';

const OPTS = { seed: 1, frameWidth: 324, fieldRows: 21 };

function world(discovered?: EnemyId[]): World {
  const w = createWorld({ ...OPTS, ...(discovered ? { discovered } : {}) });
  w.encounter.off = true;
  w.behemoth.autoEnabled.fill(false);
  return w;
}

const sightings = (w: World) => w.events.filter((ev) => ev.type === 'sighted').map((ev) => (ev as { enemy: EnemyId }).enemy);
const step = (w: World) => stepWorld(w, { ...IDLE_COMMAND, aimX: w.behemoth.x + 200, aimY: w.behemoth.y });

function memory(): StorageLike & { data: Map<string, string> } {
  const data = new Map<string, string>();
  return { data, getItem: (k) => data.get(k) ?? null, setItem: (k, v) => void data.set(k, v), removeItem: (k) => void data.delete(k) };
}

describe('discoveries (first-sighting callouts)', () => {
  it('every unit has a callout, except the train cars (the train has its own)', () => {
    const cars = new Set<string>(Object.values(TRAIN_CARS).map((c) => c.enemy));
    for (const def of Object.values(ENEMIES)) {
      if (cars.has(def.id)) continue;
      expect(def.callout, def.id).toBeDefined();
      expect(def.callout!.text.split('\n'), def.id).toHaveLength(2);
    }
  });

  it('calls a unit the first time one is ever met, once for the kind', () => {
    const w = world([]);
    spawnEnemy(w, 'lightTank', w.behemoth.x + 150, w.behemoth.y + 40);
    spawnEnemy(w, 'lightTank', w.behemoth.x + 180, w.behemoth.y - 40);
    spawnEnemy(w, 'heavyTank', w.behemoth.x + 200, w.behemoth.y);
    step(w);
    expect(sightings(w).sort()).toEqual(['heavyTank', 'lightTank']);
    expect(w.discovered).toEqual(expect.arrayContaining(['lightTank', 'heavyTank']));
  });

  it("doesn't call a kind already met, or any when discoveries are off", () => {
    const met = world(['lightTank']);
    spawnEnemy(met, 'lightTank', met.behemoth.x + 150, met.behemoth.y);
    step(met);
    expect(sightings(met)).toEqual([]);
    const off = world();
    spawnEnemy(off, 'lightTank', off.behemoth.x + 150, off.behemoth.y);
    step(off);
    expect(sightings(off)).toEqual([]);
    expect(off.discovered).toBeNull();
  });

  it('keeps the list across runs in its own save, merging, and reads a broken file as none', () => {
    const s = memory();
    expect(loadDiscoveries(s)).toEqual([]);
    saveDiscoveries(['lightTank'], s);
    saveDiscoveries(['heavyTank', 'lightTank'], s);
    expect(loadDiscoveries(s)).toEqual(['lightTank', 'heavyTank']);
    expect(parseDiscoveries('not json')).toEqual([]);
    expect(parseDiscoveries(JSON.stringify({ version: 99, units: ['lightTank'] }))).toEqual([]);
    s.data.set(DISCOVERIES_KEY, JSON.stringify({ version: 1, units: ['lightTank', 'dragon'] }));
    expect(loadDiscoveries(s)).toEqual(['lightTank']);
  });
});

describe('the enemy’s generations, first seen (SPEC §8.2a)', () => {
  /** A quiet world on the options given: nothing bought, the hull's guns held. */
  function quiet(opts: Partial<WorldOptions>): World {
    const w = createWorld({ ...OPTS, ...opts });
    w.encounter.off = true;
    w.behemoth.autoEnabled.fill(false);
    return w;
  }
  const called = (w: World) => w.events.flatMap((ev) => (ev.type === 'genSighted' ? [ev.gen] : []));
  const near = (w: World, i: number) => [w.behemoth.x + 150 + 20 * i, w.behemoth.y + 30 * ((i % 3) - 1)] as const;

  it('the first Gen 2 unit in view calls its banner once; a second does not; the first Gen 3 calls its own', () => {
    const w = quiet({ discovered: [] });
    expect('genCall' in w).toBe(false);
    spawnEnemy(w, 'lightTank', ...near(w, 0), 2);
    spawnEnemy(w, 'heavyTank', ...near(w, 1), 2);
    step(w);
    expect(called(w)).toEqual([2]);
    w.events.length = 0;
    spawnEnemy(w, 'lightTank', ...near(w, 2), 2);
    step(w);
    expect(called(w)).toEqual([]);
    spawnEnemy(w, 'infantry', ...near(w, 3), 3);
    step(w);
    expect(called(w)).toEqual([3]);
    expect(w.genCall).toEqual([2, 3]);
  });

  it('calls nothing for a generation the discoveries say was seen, and the other’s as ever', () => {
    const w = quiet({ discovered: [], gensSeen: [2], sector: 5 });
    expect(w.genCall).toEqual([2]);
    spawnEnemy(w, 'lightTank', ...near(w, 0), 2);
    step(w);
    expect(called(w)).toEqual([]);
    spawnEnemy(w, 'lightTank', ...near(w, 1), 3);
    step(w);
    expect(called(w)).toEqual([3]);
    // An endless run, which can come to sectors with them, holds what was seen from its start too.
    expect(createWorld({ ...endlessWorldOptions(3, 'class2', 324, 21, { startLine: 0 }), discovered: [], gensSeen: [2, 3] }).genCall).toEqual([2, 3]);
  });

  it('calls nothing where first sightings are not made', () => {
    const w = quiet({ sector: 5 });
    spawnEnemy(w, 'lightTank', ...near(w, 0), 3);
    step(w);
    expect(called(w)).toEqual([]);
    expect('genCall' in w).toBe(false);
  });

  it('adds nothing to a battle with no unit above Gen 1, and calls nothing there', () => {
    for (const w of [quiet({ discovered: [], gensSeen: [2, 3] }), quiet({ discovered: [], gensSeen: [2], sector: 1 }), quiet({ discovered: [], gensSeen: [3], enemyGen: 1 }), quiet({ discovered: [] })]) {
      expect('genCall' in w).toBe(false);
      for (const [i, id] of (['lightTank', 'heavyTank', 'infantry'] as EnemyId[]).entries()) spawnEnemy(w, id, ...near(w, i));
      step(w);
      expect(called(w)).toEqual([]);
      expect('genCall' in w).toBe(false);
    }
  });

  it('keeps the generations seen in the discoveries file beside the kinds and the trench, a file without them as none seen', () => {
    const s = memory();
    // A file from before the generations.
    s.data.set(DISCOVERIES_KEY, JSON.stringify({ version: 1, units: ['lightTank'], trench: true }));
    expect(loadGensSeen(s)).toEqual([]);
    saveGenSeen(3, s);
    saveGenSeen(2, s);
    saveGenSeen(3, s);
    expect(loadGensSeen(s)).toEqual([3, 2]);
    expect(loadDiscoveries(s)).toEqual(['lightTank']);
    expect(loadTrenchSeen(s)).toBe(true);
    // Saving a kind or the trench keeps them.
    saveDiscoveries(['heavyTank'], s);
    saveTrenchSeen(s);
    expect(loadGensSeen(s)).toEqual([3, 2]);
    expect(loadDiscoveries(s)).toEqual(['lightTank', 'heavyTank']);
    // A broken or unknown field reads as none seen; the version is the same as before.
    s.data.set(DISCOVERIES_KEY, JSON.stringify({ version: 1, units: [], gens: [1, 4, 'x', 2] }));
    expect(loadGensSeen(s)).toEqual([2]);
    s.data.set(DISCOVERIES_KEY, JSON.stringify({ version: 2, units: [], gens: [2] }));
    expect(loadGensSeen(s)).toEqual([]);
    // A file that has seen none is written without the field, as it was.
    const fresh = memory();
    saveDiscoveries(['lightTank'], fresh);
    expect(JSON.parse(fresh.data.get(DISCOVERIES_KEY)!)).toEqual({ version: 1, units: ['lightTank'] });
  });

  it('keeps whether an overpass has been seen beside the kinds, the trench, and the generations, a file without it as none seen', () => {
    const s = memory();
    // A file from before the overpass.
    s.data.set(DISCOVERIES_KEY, JSON.stringify({ version: 1, units: ['lightTank'], trench: true, gens: [2] }));
    expect(loadOverpassSeen(s)).toBe(false);
    saveOverpassSeen(s);
    expect(loadOverpassSeen(s)).toBe(true);
    expect(loadDiscoveries(s)).toEqual(['lightTank']);
    expect(loadTrenchSeen(s)).toBe(true);
    expect(loadGensSeen(s)).toEqual([2]);
    // Saving a kind, the trench, or a generation keeps it.
    saveDiscoveries(['heavyTank'], s);
    saveTrenchSeen(s);
    saveGenSeen(3, s);
    expect(loadOverpassSeen(s)).toBe(true);
    expect(JSON.parse(s.data.get(DISCOVERIES_KEY)!)).toEqual({ version: 1, units: ['lightTank', 'heavyTank'], trench: true, overpass: true, gens: [2, 3] });
    // Anything but true, or another version, is none seen; a file that has seen none is written without the field.
    s.data.set(DISCOVERIES_KEY, JSON.stringify({ version: 1, units: [], overpass: 'yes' }));
    expect(loadOverpassSeen(s)).toBe(false);
    s.data.set(DISCOVERIES_KEY, JSON.stringify({ version: 2, units: [], overpass: true }));
    expect(loadOverpassSeen(s)).toBe(false);
    const fresh = memory();
    saveTrenchSeen(fresh);
    expect(JSON.parse(fresh.data.get(DISCOVERIES_KEY)!)).toEqual({ version: 1, units: [], trench: true });
  });
});
