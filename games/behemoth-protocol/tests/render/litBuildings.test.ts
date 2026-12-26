import { describe, expect, it, vi } from 'vitest';
import { RESOLUTION } from '../../src/config';
import type { ApproachId } from '../../src/content/approaches';
import { BIOME_IDS, type BiomeId } from '../../src/content/biomes';
import type { MaterialId } from '../../src/content/terrain';
import { LIGHT, TERRAIN_GEN } from '../../src/content/tuning';
import { botCommand } from '../../src/input/demoBot';
import { BIG, LEFT_OUT, LIT_COUNTRY, LitBuildings, type Building } from '../../src/render/light/litBuildings';
import { underMonolith } from '../../src/render/light/lamps';
import { StreetPosts } from '../../src/render/light/streetLamps';
import { IDLE_COMMAND } from '../../src/sim/behemoth';
import { spawnEnemy } from '../../src/sim/enemies';
import { igniteTile } from '../../src/sim/fire';
import { Rng } from '../../src/sim/rng';
import { newRun } from '../../src/sim/run';
import { settlementAt, Terrain, type TerrainRecipe } from '../../src/sim/terrain';
import { createWorld, stepWorld, type World } from '../../src/sim/world';
import { createDemoWorld, demoClip, prerollDemo } from '../../src/scenes/demo';

/**
 * The battle's lit buildings (render/light/litBuildings.ts; docs/features/03-settlements-under-the-light.md "Lit
 * buildings"): which buildings have their lights on by night, by country and over many seeds, the
 * same ones every play and however the ground arrives; where each one's light gets out (never on its
 * own roof, never past its wall, never against another building, water, or the field's edge); and
 * what puts a building's lights out, the picture's only.
 */

// The Monolith's measures live beside the old art's Phaser code; nothing here draws.
vi.mock('phaser', () => ({ default: { Textures: { CanvasTexture: class {} }, GameObjects: { Image: class {} }, BlendModes: { ADD: 1 }, TintModes: { FILL: 1, MULTIPLY: 0 }, Scene: class {} } }));

const FIELD = 21;
const TS = TERRAIN_GEN.tileSize;
const CHUNK = TERRAIN_GEN.chunkCols;
const CHUNKS = 14;
const SEEDS = Array.from({ length: 12 }, (_, i) => i + 1);
const B = LIGHT.building;
/** What no light from a wall may fall on: another building, a works, water and ice, a wall. */
const SOLID = new Set<MaterialId>(['building', 'factory', 'fuelStation', 'fuelTank', 'wall', 'bunker', 'rock', 'water', 'shallows', 'ice', 'thinIce']);

/** A world that has done nothing: what placing reads of it, with no event, fire, or Monolith to put a light out. */
const still = (left = 0) => ({ frame: { left }, behemoth: { destroyed: true }, events: [], fires: new Map(), monolith: null }) as unknown as World;

function ground(seed: number, recipe: TerrainRecipe, chunks = CHUNKS): Terrain {
  const t = new Terrain(seed, FIELD, recipe);
  t.ensure(0, chunks * CHUNK * TS - 1);
  return t;
}

/** Every building of a battle's first chunks, lit or not, as the battle's own `LitBuildings` places them. */
function placed(t: Terrain): Building[] {
  const lb = new LitBuildings(t);
  lb.step(still());
  return [...lb.found.values()].flat();
}

const BATTLES = BIOME_IDS.flatMap((biome) => ([null, 'urban'] as (ApproachId | null)[]).flatMap((approach) => SEEDS.map((seed) => ({ biome, approach, seed }))));
const PLACED = BATTLES.map((b) => {
  const t = ground(b.seed, { biome: b.biome, approach: b.approach });
  return { ...b, t, all: placed(t) };
});
const could = (bs: Building[]) => bs.filter((b) => b.why === null);

/** A tile's view box. */
const tileBox = (c: number, r: number) => ({ x0: r * TS, y0: -(c + 1) * TS, x1: (r + 1) * TS, y1: -c * TS });
const overlaps = (a: { x0: number; y0: number; x1: number; y1: number }, b: { x0: number; y0: number; x1: number; y1: number }) => a.x0 < b.x1 && b.x0 < a.x1 && a.y0 < b.y1 && b.y0 < a.y1;
/** The tile a view point is on. */
const tileAt = (x: number, y: number) => [Math.floor(-y / TS - 1e-9), Math.floor(x / TS)] as const;

describe('which buildings are lit', () => {
  it('lights about two in five of those that could be, in a village or a town, in a city, and on industrial ground, and about one in thirty in the wasteland', () => {
    const share = (biome: BiomeId, approach: ApproachId | null) => {
      const ps = PLACED.filter((p) => p.biome === biome && p.approach === approach);
      const c = ps.flatMap((p) => could(p.all));
      return { n: c.length, lit: c.filter((b) => b.lit).length / c.length };
    };
    for (const [biome, approach] of [['temperate', null], ['temperate', 'urban'], ['arctic', null], ['arctic', 'urban'], ['industrial', null], ['industrial', 'urban'], ['desert', null], ['desert', 'urban']] as const) {
      const s = share(biome, approach);
      expect(s.n, `${biome} ${approach}`).toBeGreaterThan(150);
      expect(s.lit, `${biome} ${approach}`).toBeGreaterThan(B.share - 0.07);
      expect(s.lit, `${biome} ${approach}`).toBeLessThan(B.share + 0.07);
    }
    const waste = PLACED.filter((p) => p.biome === 'wasteland').flatMap((p) => could(p.all));
    const lit = waste.filter((b) => b.lit).length / waste.length;
    expect(waste.length).toBeGreaterThan(500);
    expect(lit).toBeGreaterThan(B.lantern.share / 2);
    expect(lit).toBeLessThan(B.lantern.share * 2);
    // Its lit ones are lanterns; nobody else's are.
    for (const p of PLACED) for (const b of p.all.filter((x) => x.lit)) expect(b.lantern).toBe(p.biome === 'wasteland');
  });

  it('in temperate, arctic, and desert country lights only what a settlement built: a farmstead and a station out in the country are dark; industrial ground and the wasteland light anywhere; the game has these five countries', () => {
    expect(Object.keys(LIT_COUNTRY).sort()).toEqual([...BIOME_IDS].sort());
    let farms = 0;
    for (const p of PLACED) {
      for (const b of p.all) {
        const [c, r] = b.tiles[0]!;
        const town = settlementAt(p.t.seed, c, r, FIELD, p.t.recipe) !== null;
        if (LIT_COUNTRY[p.biome].where === 'settlement' && !town) {
          expect(b.lit, `${p.biome} ${b.key}`).toBe(false);
          if (b.why === 'country' && (b.kind === 'farmhouse' || b.kind === 'barn')) farms++;
        }
      }
    }
    // Farmsteads are temperate country's: there are many, and every one is dark.
    expect(farms).toBeGreaterThan(50);
    // A station by an armored train's line: dark in the country, lit by industrial's rule.
    for (const biome of ['temperate', 'industrial'] as const) {
      const all = SEEDS.flatMap((seed) => placed(ground(seed, { biome, approach: null, line: { rivers: [6] } }, 3)).filter((b) => b.kind === 'station'));
      expect(all.length, biome).toBeGreaterThan(20);
      const lit = all.filter((b) => b.lit).length / all.length;
      if (biome === 'temperate') expect(lit).toBe(0);
      else expect(lit).toBeGreaterThan(0.15);
    }
    // Industrial ground's farm-less country and its works are lit as its towns are.
    const halls = PLACED.filter((p) => p.biome === 'industrial').flatMap((p) => could(p.all).filter((b) => b.kind === 'hall'));
    expect(halls.length).toBeGreaterThan(30);
    expect(halls.some((b) => b.lit)).toBe(true);
  }, 30_000);

  it('never lights a kind the list leaves out, a ruin, or anything that is not a civilian building (the enemy\'s works stand on none of the tiles a building is)', () => {
    const fort = SEEDS.flatMap((seed) => {
      const t = ground(seed, { biome: 'temperate', approach: null, fortress: { col: 40, guns: 5, gates: 2, gateWidth: [3, 4] } });
      return placed(t).map((b) => ({ b, t }));
    });
    for (const { b, t } of [...PLACED.flatMap((p) => p.all.map((b) => ({ b, t: p.t }))), ...fort]) {
      if (LEFT_OUT.has(b.kind)) expect(b.lit).toBe(false);
      for (const [c, r] of b.tiles) {
        const tile = t.tile(c, r)!;
        expect(['building', 'factory', 'fuelStation']).toContain(tile.mat);
        if (b.lit) expect(tile.state).toBe('intact');
      }
    }
    // The wasteland's ruins: most of its buildings, none lit.
    const ruins = PLACED.filter((p) => p.biome === 'wasteland').flatMap((p) => p.all.filter((b) => b.why === 'ruin'));
    expect(ruins.length).toBeGreaterThan(1000);
    expect(ruins.some((b) => b.lit)).toBe(false);
    for (const kind of ['silo', 'smokestack', 'coolingTower', 'gasholder', 'waterTower', 'radome', 'stadium', 'garage', 'gasStation'] as const) expect(LEFT_OUT.has(kind)).toBe(true);
  }, 30_000);

  it('lights the same buildings with the same outlets on a second play, and whatever order the ground arrives in', () => {
    const facts = (bs: Building[]) => bs.map((b) => `${b.key} ${b.lit} ${JSON.stringify(b.outlets)}`).sort();
    for (const [biome, approach, seed] of [['temperate', 'urban', 5], ['industrial', null, 3], ['wasteland', 'urban', 2], ['temperate', null, 4]] as const) {
      const want = facts(placed(ground(seed, { biome, approach })));
      if (biome !== 'wasteland') expect(want.some((f) => f.includes(' true '))).toBe(true);
      expect(facts(placed(ground(seed, { biome, approach })))).toEqual(want);
      const n = CHUNKS;
      for (const order of [Array.from({ length: n }, (_, i) => n - 1 - i), [7, 2, 11, 0, 13, 5, 9, 1, 12, 3, 8, 6, 10, 4]]) {
        const t = new Terrain(seed, FIELD, { biome, approach });
        const lb = new LitBuildings(t);
        for (const ci of order) {
          t.ensure(ci * CHUNK * TS, ci * CHUNK * TS);
          lb.step(still(order[0]! * CHUNK * TS));
        }
        expect(facts([...lb.found.values()].flat()), `${biome} ${seed} ${order.join(',')}`).toEqual(want);
      }
    }
  }, 30_000);

  it('leaves no run of lit or of dark along a street longer than chance gives (the buildings fronting each street in order, against the same buildings shuffled along their street 500 times: how many neighbours are alike, and the longest run of each, inside the range the shuffles give)', () => {
    // A street's frontage: the buildings that could be lit with a wall on a town street, by the side and line of that wall, in order along it.
    const rows: boolean[][] = [];
    for (const p of PLACED.filter((q) => q.biome !== 'wasteland')) {
      const front = new Map<string, { at: number; key: string; lit: boolean }[]>();
      for (const b of could(p.all)) {
        const own = new Set(b.tiles.map(([c, r]) => `${c},${r}`));
        for (const [c, r] of b.tiles) {
          for (const [side, dc, dr] of [['n', 1, 0], ['s', -1, 0], ['e', 0, 1], ['w', 0, -1]] as const) {
            if (own.has(`${c + dc},${r + dr}`)) continue;
            const n = p.t.tile(c + dc, r + dr);
            if (!n || (n.mat !== 'road' && n.mat !== 'car') || n.art?.kind !== 'road' || !['street', 'avenue', 'cross'].includes(n.art.style)) continue;
            const k = `${side}:${dc ? c : r}`;
            const list = front.get(k) ?? [];
            list.push({ at: dc ? r : c, key: b.key, lit: b.lit });
            front.set(k, list);
          }
        }
      }
      for (const list of front.values()) {
        list.sort((a, b) => a.at - b.at);
        const row = list.filter((x, i) => i === 0 || list[i - 1]!.key !== x.key).map((x) => x.lit);
        if (row.length >= 3) rows.push(row);
      }
    }
    // The statistics: how many neighbours along a street are alike (both lit or both dark), and the longest run of each.
    const stats = (rs: boolean[][]) => {
      let [alike, pairs, lit, dark] = [0, 0, 0, 0];
      for (const r of rs) {
        let run = 1;
        for (let i = 1; i < r.length; i++) {
          pairs++;
          if (r[i] === r[i - 1]) {
            alike++;
            run++;
          } else run = 1;
          if (r[i]) lit = Math.max(lit, run);
          else dark = Math.max(dark, run);
        }
      }
      return { alike: alike / pairs, lit, dark };
    };
    const real = stats(rows);
    const rng = new Rng(9);
    const shuffled = Array.from({ length: 500 }, () =>
      stats(
        rows.map((r) => {
          const s = [...r];
          for (let i = s.length - 1; i > 0; i--) {
            const j = rng.int(0, i);
            [s[i], s[j]] = [s[j]!, s[i]!];
          }
          return s;
        }),
      ),
    );
    const range = (k: 'alike' | 'lit' | 'dark') => {
      const v = shuffled.map((s) => s[k]).sort((a, b) => a - b);
      return [v[0]!, v[v.length - 1]!] as const;
    };
    expect(rows.length).toBeGreaterThan(300);
    for (const k of ['alike', 'lit', 'dark'] as const) {
      const [lo, hi] = range(k);
      expect(real[k], `${k} ${real[k]} against chance ${lo} to ${hi}`).toBeGreaterThanOrEqual(lo);
      expect(real[k], `${k} ${real[k]} against chance ${lo} to ${hi}`).toBeLessThanOrEqual(hi);
    }
  }, 30_000);
});

describe('where the light gets out', () => {
  const LIT = PLACED.flatMap((p) => p.all.filter((b) => b.lit).map((b) => ({ b, t: p.t })));

  it('puts each pool at the foot of the building\'s own wall, its light kept off the building\'s roof, past no wall, off every other building, water, and ice, and inside the field', () => {
    let n = 0;
    for (const { b, t } of LIT) {
      const own = b.tiles.map(([c, r]) => tileBox(c, r));
      for (const o of b.outlets) {
        n++;
        const k = o.clip;
        // The pool's own pixel is inside its box.
        expect(o.x >= k.x0 && o.x < k.x1 && o.y >= k.y0 && o.y < k.y1, o.key).toBe(true);
        if (o.sort === 'roof') {
          // A roof light: within its own roof.
          const [c, r] = tileAt(o.x, o.y);
          expect(b.tiles.some(([tc, tr]) => tc === c && tr === r), o.key).toBe(true);
          for (let x = k.x0; x < k.x1; x += TS) for (let y = k.y0; y < k.y1; y += TS) expect(b.tiles.some(([tc, tr]) => overlaps(tileBox(tc, tr), { x0: x, y0: y, x1: x + 1, y1: y + 1 })), o.key).toBe(true);
          continue;
        }
        // Never on its own roof, nor past its own wall.
        for (const box of own) expect(overlaps(k, box), o.key).toBe(false);
        // Inside the field, and over nothing solid.
        expect(k.x0).toBeGreaterThanOrEqual(0);
        expect(k.x1).toBeLessThanOrEqual(FIELD * TS);
        for (let x = k.x0; x < k.x1; x += TS) {
          for (let y = k.y0; y < k.y1; y += TS) {
            const u = t.tile(...tileAt(x, y));
            // (Past the last chunk held here, the ground is not looked at.)
            if (u) expect(SOLID.has(u.mat), `${o.key} over ${u.mat}`).toBe(false);
          }
        }
        // At the foot of its wall: the pixel inward of the pool's is the building's own.
        const inward = [
          [o.x, o.y + 1],
          [o.x, o.y - 1],
          [o.x + 1, o.y],
          [o.x - 1, o.y],
        ].filter(([x, y]) => !(x! >= k.x0 && x! < k.x1 && y! >= k.y0 && y! < k.y1));
        expect(inward.some(([x, y]) => b.tiles.some(([c, r]) => overlaps(tileBox(c, r), { x0: x!, y0: y!, x1: x! + 0.01, y1: y! + 0.01 }))), o.key).toBe(true);
      }
    }
    expect(n).toBeGreaterThan(2000);
  }, 30_000);

  it('gives a house one or two pools, the first on its street side more often than not; a longer building more along its walls, a pace apart, at most the stated number', () => {
    let [houses, onStreet] = [0, 0];
    for (const { b, t } of LIT) {
      const windows = b.outlets.filter((o) => o.sort === 'wall');
      if (b.tiles.length === 1 || b.lantern) {
        expect(windows.length).toBeGreaterThanOrEqual(1);
        expect(windows.length).toBeLessThanOrEqual(2);
        // A house with a wall on a road and a wall on something else.
        const [c, r] = b.tiles[0]!;
        const sides = [t.tile(c + 1, r), t.tile(c - 1, r), t.tile(c, r + 1), t.tile(c, r - 1)];
        const road = sides.filter((s) => s && (s.mat === 'road' || s.mat === 'car')).length;
        const open = sides.filter((s) => s && !SOLID.has(s.mat) && s.mat !== 'forest').length;
        const first = t.tile(...tileAt(windows[0]!.x, windows[0]!.y));
        if (b.tiles.length === 1 && road > 0 && open > road && first) {
          houses++;
          if (first.mat === 'road' || first.mat === 'car') onStreet++;
        }
      } else {
        expect(windows.length).toBeGreaterThanOrEqual(1);
        expect(windows.length).toBeLessThanOrEqual(B.most);
      }
    }
    expect(houses).toBeGreaterThan(200);
    expect(onStreet / houses).toBeGreaterThan(0.6);
  });

  it('gives a yard lamp or a roof light only to the big kinds, about half of their lit ones, one each; and never to the wasteland\'s lanterns', () => {
    let [big, extra] = [0, 0];
    for (const { b } of LIT) {
      const more = b.outlets.filter((o) => o.sort !== 'wall');
      expect(more.length).toBeLessThanOrEqual(1);
      if (more.length) expect(BIG.has(b.kind), b.key).toBe(true);
      if (b.lantern) expect(more).toEqual([]);
      if (BIG.has(b.kind) && !b.lantern) {
        big++;
        if (more.length) extra++;
      }
    }
    expect(big).toBeGreaterThan(200);
    expect(extra / big).toBeGreaterThan(B.extra - 0.1);
    expect(extra / big).toBeLessThan(B.extra + 0.1);
    const sorts = new Set(LIT.flatMap(({ b }) => b.outlets.map((o) => o.sort)));
    expect([...sorts].sort()).toEqual(['roof', 'wall', 'yard']);
  });
});

describe('what puts a building\'s lights out', () => {
  /** The night city (seed 5), its buildings placed, the hull a long way back from the one picked. */
  const city = (opts: object = {}) => {
    const w = createWorld({ seed: 5, frameWidth: 480, fieldRows: FIELD, recipe: { biome: 'temperate', approach: 'urban' }, behemoth: newRun(5).behemoth, condition: 'night', ...opts });
    w.encounter.off = true;
    w.terrain.ensure(0, 8 * CHUNK * TS - 1);
    const lb = new LitBuildings(w.terrain);
    lb.step(w);
    return { w, lb };
  };
  /** A lit building well ahead of the hull with a lit neighbour beside it, and that neighbour. */
  const pair = (lb: LitBuildings, w: World, n = 0) => {
    const ahead = lb.buildings.filter((b) => b.tiles.every(([c]) => c * TS > w.behemoth.x + 500)).sort((a, b) => a.key.localeCompare(b.key));
    const near = ahead.filter((a) => ahead.some((o) => o !== a && o.tiles.some(([c, r]) => a.tiles.some(([ac, ar]) => Math.abs(ac - c) + Math.abs(ar - r) <= 2))));
    const a = near[n]!;
    const o = ahead.find((x) => x !== a && x.tiles.some(([c, r]) => a.tiles.some(([ac, ar]) => Math.abs(ac - c) + Math.abs(ar - r) <= 2)))!;
    return [a, o] as const;
  };

  it('stays lit with the hull beside it and a fight round it until it is itself hurt', () => {
    const { w, lb } = city();
    const [a, o] = pair(lb, w);
    const rear = Math.min(...a.tiles.map(([c]) => c));
    const [, r] = a.tiles[0]!;
    // The hull drawn up just behind it, the battle's alarm up, tanks round it, and shells bursting on the street beside it (none touching it).
    Object.assign(w.behemoth, { x: rear * TS - w.behemoth.chassis.length / 2 - 12, y: (r + 0.5) * TS });
    Object.assign(w.encounter.alert, { wave: 3, next: 0 });
    for (let i = 0; i < 3; i++) spawnEnemy(w, 'lightTank', rear * TS + 40 * i, (r + 3) * TS);
    const v = lb.version;
    for (let i = 0; i < 60; i++) {
      w.events.push({ type: 'explosion', x: rear * TS - 24, y: (r + 0.5) * TS, radius: 6, damage: 0 } as never);
      lb.step(w);
    }
    expect(a.lit).toBe(true);
    expect(o.lit).toBe(true);
    expect(lb.version).toBe(v);
    // Then hit: out.
    w.terrain.damage(a.tiles[0]![0], a.tiles[0]![1], 61, w.events);
    lb.step(w);
    expect(a.lit).toBe(false);
  });

  for (const [how, hurt] of [
    ['damaged (hit hard enough to be drawn damaged)', (w: World, c: number, r: number) => w.terrain.damage(c, r, 61, w.events)],
    ['destroyed', (w: World, c: number, r: number) => w.terrain.damage(c, r, 999, w.events)],
    ['set alight', (w: World, c: number, r: number) => void igniteTile(w, c, r)],
  ] as const) {
    it(`goes out when ${how}, stays out for the rest of the battle, and its neighbour stays lit`, () => {
      const { w, lb } = city();
      const [a, o] = pair(lb, w);
      const [c, r] = a.tiles[a.tiles.length - 1]!;
      const v = lb.version;
      hurt(w, c, r);
      lb.step(w);
      expect(a.lit).toBe(false);
      expect(o.lit).toBe(true);
      expect(lb.version).toBe(v + 1);
      // A fire put out at once leaves the tile whole: it stays dark all the same.
      w.fires.clear();
      w.events.length = 0;
      for (let i = 0; i < 60; i++) lb.step(w);
      expect(a.lit).toBe(false);
      expect(lb.buildings).toContain(a);
      expect(lb.version).toBe(v + 1);
    });
  }

  it('goes out when the hull crushes it, and so does whatever else of the street it drives through', () => {
    const { w, lb } = city();
    const [a, o] = pair(lb, w);
    const [c, r] = a.tiles[0]!;
    const crossed = () => w.terrain.tile(c, r)!.state;
    Object.assign(w.behemoth, { x: (c + 0.5) * TS, y: (r + 0.5) * TS });
    stepWorld(w, IDLE_COMMAND);
    lb.step(w);
    expect(crossed()).toBe('flattened');
    expect(a.lit).toBe(false);
    // Its neighbour went out only if the hull's box came over it too.
    const box = o.tiles.some(([oc, or]) => w.terrain.tile(oc, or)!.state !== 'intact');
    expect(o.lit).toBe(!box);
  });

  it('is never lit, and not counted, if it is hurt or alight already as its ground comes onto the field', () => {
    const w = createWorld({ seed: 5, frameWidth: 480, fieldRows: FIELD, recipe: { biome: 'temperate', approach: 'urban' }, behemoth: newRun(5).behemoth, condition: 'night' });
    w.terrain.ensure(0, 8 * CHUNK * TS - 1);
    // The same ground untouched, for what would have been lit.
    const t = new Terrain(w.terrain.seed, FIELD, w.terrain.recipe);
    t.ensure(-CHUNK * TS, 8 * CHUNK * TS - 1);
    const want = placed(t).filter((b) => b.lit);
    const [burnt, hit] = [want[3]!, want[9]!];
    igniteTile(w, ...(burnt.tiles[0]! as [number, number]));
    w.terrain.damage(...(hit.tiles[0]! as [number, number]), 61, w.events);
    const lb = new LitBuildings(w.terrain);
    lb.step(w);
    const found = [...lb.found.values()].flat();
    for (const b of [burnt, hit]) {
      const f = found.find((x) => x.key === b.key)!;
      expect(f.lit).toBe(false);
      expect(f.why).toBe('hurt');
      expect(lb.buildings.some((x) => x.key === b.key)).toBe(false);
    }
    expect(lb.buildings.length).toBe(want.length - 2);
  });

  it('goes out under the Monolith\'s body, whether or not the sim has broken it yet', () => {
    const { w, lb } = city({ objective: { mode: 'pursuit', strength: 'normal', monolith: { battery: 0, bays: 0, rocket: 0 } } });
    const m = w.monolith!;
    expect(m).toBeTruthy();
    const [a] = pair(lb, w);
    const rear = Math.min(...a.tiles.map(([c]) => c)) * TS;
    m.x = rear - 30;
    lb.step(w);
    expect(a.lit).toBe(true);
    m.x = rear + 2;
    lb.step(w);
    expect(a.lit).toBe(false);
    expect(a.tiles.every(([c, r]) => w.terrain.tile(c, r)!.state === 'intact')).toBe(true);
    // Every building the prow line came over on its way is out too: nothing lit stands under the body.
    for (const b of lb.buildings.filter((x) => x.lit)) for (const o of b.outlets) expect(underMonolith(m, w.terrain.height, o.x, o.y), b.key).toBe(false);
    expect(lb.buildings.filter((x) => !x.lit).length).toBeGreaterThan(1);
  });

  it('puts out the same buildings when the same battle is played twice, one sim step a frame or several', { timeout: 120_000 }, () => {
    // Four seeded battles (temperate, urban, night) on the bot: each played again puts out what it did, and between them some go out.
    const play = (seed: number, perFrame: number) => {
      const w = createWorld({ seed, frameWidth: 480, fieldRows: FIELD, recipe: { biome: 'temperate', approach: 'urban' }, behemoth: newRun(seed).behemoth, condition: 'night' });
      const lb = new LitBuildings(w.terrain);
      lb.step(w);
      let out = new Set<string>();
      for (let i = 0; i < 2400; i++) {
        stepWorld(w, botCommand(w, 'standard'));
        lb.step(w);
        for (const b of lb.buildings) if (!b.lit) out = out.add(b.key);
        if ((i + 1) % perFrame === 0) w.events.length = 0;
      }
      return [...out].sort();
    };
    let out = 0;
    for (const seed of [1, 2, 3, 4]) {
      const once = play(seed, 1);
      out += once.length;
      expect(play(seed, 1), `seed ${seed}`).toEqual(once);
      expect(play(seed, 3), `seed ${seed}`).toEqual(once);
    }
    expect(out).toBeGreaterThan(0);
  });

  it('on the title\'s attract battle, is placed and put out through the run-ahead, the same on every showing, sharing the posts\' ground', () => {
    const show = () => {
      const clip = demoClip(3, 1003);
      const w = createDemoWorld(clip, RESOLUTION.height, Math.ceil(RESOLUTION.width / TS));
      const posts = new StreetPosts(w.terrain);
      const lb = new LitBuildings(w.terrain, posts.ground);
      prerollDemo(w, clip, posts, lb);
      return { lb, posts };
    };
    const { lb, posts } = show();
    expect(lb.ground).toBe(posts.ground);
    expect(lb.buildings.length).toBeGreaterThan(0);
    const facts = (x: LitBuildings) => x.buildings.map((b) => `${b.key} ${b.lit}`).sort();
    expect(facts(show().lb)).toEqual(facts(lb));
  }, 30_000);
});

describe('the count, by country (printed: `npx vitest run tests/render/litBuildings.test.ts -t count --reporter=default --silent=false`)', () => {
  it('counts the buildings, those that could be lit and why not, the lit, and their pools by sort', () => {
    const rows = [`  ${'country'.padEnd(20)}${'buildings'.padStart(10)}${'could'.padStart(7)}${'lit'.padStart(6)}${'share'.padStart(7)}${'left out'.padStart(10)}${'ruin'.padStart(6)}${'country'.padStart(9)}${'enclosed'.padStart(10)}${'wall'.padStart(9)}${'yard'.padStart(6)}${'roof'.padStart(6)}`];
    for (const biome of BIOME_IDS) {
      for (const approach of [null, 'urban'] as const) {
        const all = PLACED.filter((p) => p.biome === biome && p.approach === approach).flatMap((p) => p.all);
        const c = could(all);
        const lit = all.filter((b) => b.lit);
        const why = (w: Building['why']) => String(all.filter((b) => b.why === w).length);
        const sort = (s: string) => String(lit.flatMap((b) => b.outlets).filter((o) => o.sort === s).length);
        rows.push(`  ${`${biome} ${approach ?? 'country'}`.padEnd(20)}${String(all.length).padStart(10)}${String(c.length).padStart(7)}${String(lit.length).padStart(6)}${(lit.length / Math.max(1, c.length)).toFixed(3).padStart(7)}${why('left out').padStart(10)}${why('ruin').padStart(6)}${why('country').padStart(9)}${why('enclosed').padStart(10)}${sort('wall').padStart(9)}${sort('yard').padStart(6)}${sort('roof').padStart(6)}`);
      }
    }
    console.log([`Buildings over seeds 1 to ${SEEDS.length}, chunks 0 to ${CHUNKS - 1} of each:`, ...rows].join('\n'));
    expect(rows.length).toBe(1 + BIOME_IDS.length * 2);
  });
});

