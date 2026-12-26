import { afterEach, describe, expect, it } from 'vitest';
import { DIRECTIVE_IDS, type DirectiveId } from '../../src/content/directives';
import { ENEMIES, type EnemyId } from '../../src/content/enemies';
import { SECTOR_MAP } from '../../src/content/tuning';
import { battleWorldOptions } from '../../src/sim/battleSetup';
import { endlessWorldOptions } from '../../src/sim/endless';
import { practiceRun } from '../../src/sim/practice';
import { enterMapNode, newRun, type RunState } from '../../src/sim/run';
import { generateMap, setRivers, type MapNode, type MapPos, type Sector, type SectorMap } from '../../src/sim/sectorMap';
import { createWorld } from '../../src/sim/world';

/** River battles on the map (SPEC §W2): which nodes, how many, and the battle fought at one. */

const SEEDS = Array.from({ length: 200 }, (_, i) => i * 7919 + 11);

/** A node that may be a river battle: an Assault battle, not the run's opening battle, not a sector's objective. */
const eligible = (sector: Sector, s: number, n: MapNode) => n.kind === 'battle' && n.battle!.mode === 'assault' && !(s === 0 && n.layer === 0) && n.layer !== sector.layers - 1;

/** The map with every `river` key taken out, as JSON. */
const withoutRivers = (map: SectorMap) => JSON.stringify(map, (k, v) => (k === 'river' ? undefined : v));

const chance = SECTOR_MAP.river.chance;
afterEach(() => {
  SECTOR_MAP.river.chance = chance;
});

describe('river battles on the map', () => {
  it('only on an Assault that is not the opening battle, an objective, or an event; at most two a sector; true or absent', () => {
    let rivers = 0;
    let open = 0;
    for (const seed of SEEDS) {
      for (const directive of [null, ...DIRECTIVE_IDS] as (DirectiveId | null)[]) {
        for (const sectors of SECTOR_MAP.sectorChoices) {
          const map = generateMap(seed, directive, sectors);
          map.sectors.forEach((sector, s) => {
            let here = 0;
            for (const n of sector.nodes) {
              if (n.battle && 'river' in n.battle) {
                expect(n.battle.river).toBe(true);
                expect(eligible(sector, s, n)).toBe(true);
                here++;
              }
              if (eligible(sector, s, n)) open++;
            }
            expect(here).toBeLessThanOrEqual(SECTOR_MAP.river.perSector);
            rivers += here;
          });
        }
      }
    }
    // About one in four of the nodes that may have one (a little under, for the cap).
    expect(rivers / open).toBeGreaterThan(0.2);
    expect(rivers / open).toBeLessThan(0.26);
  }, 20_000);

  it('leaves every other field of every node as it was: the same as a map drawn with none', () => {
    for (const seed of SEEDS) {
      SECTOR_MAP.river.chance = chance;
      const drawn = generateMap(seed, 'interdiction', 5);
      SECTOR_MAP.river.chance = 0;
      const none = generateMap(seed, 'interdiction', 5);
      expect(withoutRivers(none)).toBe(JSON.stringify(none));
      expect(withoutRivers(drawn)).toBe(JSON.stringify(none));
    }
  }, 10_000);

  it("a shorter run's map is the start of a longer one's, rivers and all", () => {
    for (const seed of SEEDS.slice(0, 60)) {
      const long = generateMap(seed, 'breakthrough', 5);
      for (const n of [1, 3]) expect(generateMap(seed, 'breakthrough', n).sectors).toEqual(long.sectors.slice(0, n));
    }
  });

  it('where a sector draws more than two, the lowest and the highest keep theirs', () => {
    SECTOR_MAP.river.chance = 1;
    for (const seed of SEEDS.slice(0, 60)) {
      const map = generateMap(seed, 'decapitation', 5);
      map.sectors.forEach((sector, s) => {
        const open = sector.nodes.filter((n) => eligible(sector, s, n));
        const kept = sector.nodes.filter((n) => n.battle?.river);
        if (open.length <= 2) expect(kept).toEqual(open);
        else expect(kept).toEqual([open[0], open[open.length - 1]]);
      });
    }
  });

  it('the practice setting: every node that may have one, with no limit a sector; or none', () => {
    let over = 0;
    for (const seed of SEEDS.slice(0, 60)) {
      const all = generateMap(seed, 'breakthrough', 5);
      setRivers(all, 'all');
      all.sectors.forEach((sector, s) => {
        for (const n of sector.nodes) expect(n.battle?.river === true).toBe(eligible(sector, s, n));
        if (sector.nodes.filter((n) => n.battle?.river).length > SECTOR_MAP.river.perSector) over++;
      });
      const none = generateMap(seed, 'breakthrough', 5);
      setRivers(none, 'none');
      expect(withoutRivers(none)).toBe(JSON.stringify(none));
      // Neither touches anything else.
      expect(withoutRivers(all)).toBe(withoutRivers(generateMap(seed, 'breakthrough', 5)));
    }
    expect(over).toBeGreaterThan(0);
    // A practice run takes it, on any length of run; the opening battle never has one.
    const run = practiceRun(5, { addons: [], bays: null, weapons: {}, shells: {}, grades: {}, mods: {} }, { sectors: 3, rivers: 'all' });
    expect(run.map.sectors[0]!.nodes[0]!.battle!.river).toBeUndefined();
    expect(run.map.sectors.flatMap((sec) => sec.nodes).some((n) => n.battle?.river)).toBe(true);
  });
});

/** The run at a node: the first river battle on its map (or the first battle without one), as if reached. */
function runAt(river: boolean): RunState {
  for (const seed of SEEDS) {
    const run = newRun(seed);
    if (river) setRivers(run.map, 'all');
    for (const [s, sector] of run.map.sectors.entries()) {
      const n = sector.nodes.find((m) => m.kind === 'battle' && m.layer > 0 && m.layer < sector.layers - 1 && m.battle!.mode === 'assault' && !!m.battle!.river === river);
      if (n) {
        const at: MapPos = { sector: s, node: n.id };
        return { ...run, at, path: [at], next: 'battle', battle: 1 };
      }
    }
  }
  throw new Error('no such node');
}

const boats = (mix: Partial<Record<EnemyId, number>>) => (Object.keys(mix) as EnemyId[]).filter((id) => ENEMIES[id].spawn === 'water' && (mix[id] ?? 0) > 0);

describe('the battle at a river node', () => {
  it('is fought on river ground with boats among its defenders; at any other node, neither', () => {
    const atRiver = battleWorldOptions(runAt(true), 324, 21);
    expect(atRiver.river).toBe('on');
    const w = createWorld(atRiver);
    expect(w.terrain.waterway()).not.toBeNull();
    expect(boats(w.mix).length).toBeGreaterThan(0);

    const plain = battleWorldOptions(runAt(false), 324, 21);
    expect('river' in plain).toBe(false);
    const v = createWorld(plain);
    expect(v.terrain.waterway()).toBeNull();
    expect(boats(v.mix)).toEqual([]);
  }, 10_000);

  it("a practice ?river still gives a river at the run's opening battle, which never has one of its own", () => {
    const run = enterMapNode(newRun(42), { sector: 0, node: 0 });
    expect(run.map.sectors[0]!.nodes[0]!.battle!.river).toBeUndefined();
    expect('river' in battleWorldOptions(run, 324, 21)).toBe(false);
    const opts = battleWorldOptions(run, 324, 21, { river: 'left' });
    expect(opts.river).toBe('left');
    expect(createWorld(opts).terrain.waterway()).not.toBeNull();
  }, 10_000);

  it("an endless run's battle has no river, whatever its map says", () => {
    const run = runAt(true);
    expect(endlessWorldOptions(run.seed, 'class2', 324, 21).river).toBeUndefined();
    // Even handed a river node's options, an endless world refuses the river.
    const w = createWorld({ ...battleWorldOptions(run, 324, 21), endless: { startLine: 0 } });
    expect(w.terrain.waterway()).toBeNull();
  }, 10_000);
});
