import { describe, expect, it } from 'vitest';
import { ENEMIES, type EnemyId } from '../../src/content/enemies';
import { TRAIN_CARS } from '../../src/content/trainCars';
import { DISCOVERIES_KEY, loadDiscoveries, parseDiscoveries, saveDiscoveries } from '../../src/save/discoveries';
import type { StorageLike } from '../../src/save/runSave';
import { IDLE_COMMAND } from '../../src/sim/behemoth';
import { spawnEnemy } from '../../src/sim/enemies';
import { createWorld, stepWorld, type World } from '../../src/sim/world';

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
