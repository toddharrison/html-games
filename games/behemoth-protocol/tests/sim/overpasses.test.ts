import { describe, expect, it } from 'vitest';
import { APPROACH_IDS, APPROACHES } from '../../src/content/approaches';
import { BIOME_IDS, type BiomeId } from '../../src/content/biomes';
import { CHASSIS, type ChassisId } from '../../src/content/chassis';
import { ENEMIES, type EnemyId } from '../../src/content/enemies';
import { MATERIALS } from '../../src/content/terrain';
import { TERRAIN_GEN } from '../../src/content/tuning';
import { WEAPONS } from '../../src/content/weapons';
import { plan } from '../../src/sim/ai/nav';
import { tailX } from '../../src/sim/ai/steer';
import { battleWorldOptions } from '../../src/sim/battleSetup';
import { component, hitched, IDLE_COMMAND, speedLimits, trailerBox, treadSets, type BehemothState } from '../../src/sim/behemoth';
import { devDropSpan } from '../../src/sim/dev';
import { spawnEnemy } from '../../src/sim/enemies';
import { sealed, type Enemy } from '../../src/sim/entities';
import { frameRight } from '../../src/sim/frame';
import type { SimEvent } from '../../src/sim/events';
import { standable } from '../../src/sim/jumpTroops';
import { boxBounds } from '../../src/sim/math';
import { roundSpec, stepProjectiles } from '../../src/sim/projectiles';
import { newRun } from '../../src/sim/run';
import { openSpot } from '../../src/sim/spawner';
import { LINK, Terrain, type TerrainRecipe, type Tile } from '../../src/sim/terrain';
import { OVERPASS_REFUSALS, overpassVerdict, type OverpassRefusal } from '../../src/sim/terrain/overpasses';
import { resolve } from '../../src/sim/terrain/recipe';
import { spawnProjectile } from '../../src/sim/weapons';
import { battleRiver, createWorld, stepWorld, type World } from '../../src/sim/world';
import { hush } from './hush';

/**
 * Overpasses in a city (SPEC §4.6 "Bridges that fall in a city", part 3): some of a city's main cross
 * roads cross the boulevard on a deck from curb to curb, a ramp either side. The hull meets it and
 * brings the whole span down at a heavy obstacle's cost, or it is shot out; fallen, it lies on the
 * boulevard, and takes what was under it. The enemy passes under a standing one, out of sight and
 * quiet. Pinned on laid-out ground and over many seeds, never on how one seeded battle plays out.
 */

const ROWS = 21;
const TS = TERRAIN_GEN.tileSize;
const CHUNK = TERRAIN_GEN.chunkCols;
const CHUNKS = 16;
const RAMP = TERRAIN_GEN.city.overpass.ramp;
const LONG = { timeout: 120_000 };

const city = (biome: BiomeId = 'temperate', overpass?: 'on' | 'off'): TerrainRecipe => ({ biome, approach: 'urban', ...(overpass ? { overpass } : {}) });

/** A city's terrain made `CHUNKS` chunks long. */
function terrain(seed: number, recipe: TerrainRecipe, chunks = CHUNKS, rows = ROWS): Terrain {
  const t = new Terrain(seed, rows, recipe);
  t.ensure(0, chunks * CHUNK * TS - 1);
  return t;
}

/** A deck tile, standing or fallen; a ramp tile. */
const isDeck = (x: Tile | undefined) => x?.mat === 'overpass' || x?.sunk === 'overpass';
const isRamp = (x: Tile | undefined) => x?.mat === 'overpassRamp';
const isPart = (x: Tile | undefined) => isDeck(x) || isRamp(x);

/** An overpass as its tiles show it: its columns, and each column's deck rows and ramp rows. */
interface Ov {
  c0: number;
  c1: number;
  deck: number[][];
  ramp: number[][];
}

const rowsOf = (t: Terrain, c: number, f: (x: Tile | undefined) => boolean) => Array.from({ length: t.rows }, (_, r) => r).filter((r) => f(t.tile(c, r)));

/** Every overpass in the first `chunks` chunks, read from the tiles. */
function overpasses(t: Terrain, chunks = CHUNKS): Ov[] {
  const out: Ov[] = [];
  for (let c = 0; c < chunks * CHUNK; c++) {
    if (rowsOf(t, c, isPart).length === 0) continue;
    const last = out.at(-1);
    if (last && last.c1 === c - 1) last.c1 = c;
    else out.push({ c0: c, c1: c, deck: [], ramp: [] });
  }
  for (const ov of out) {
    for (let c = ov.c0; c <= ov.c1; c++) {
      ov.deck.push(rowsOf(t, c, isDeck));
      ov.ramp.push(rowsOf(t, c, isRamp));
    }
  }
  return out;
}

function quiet(w: World): World {
  w.encounter.off = true;
  hush(w);
  return w;
}

/** A quiet city battle with an overpass on every road that can have one (the first seed with one past chunk 3), and that overpass. */
function battle(opts: { chassis?: ChassisId; addons?: ('trailer' | 'ramPlow')[]; biome?: BiomeId; seed?: number } = {}): { w: World; ov: Ov } {
  for (let seed = opts.seed ?? 1; seed <= 80; seed++) {
    const w = quiet(createWorld({ seed, frameWidth: 324, fieldRows: ROWS, recipe: city(opts.biome), overpass: 'on', behemoth: newRun(seed, opts.chassis ?? 'class2', opts.addons ?? []).behemoth }));
    w.terrain.ensure(0, CHUNKS * CHUNK * TS - 1);
    const ov = overpasses(w.terrain).find((o) => o.c0 > 3 * CHUNK);
    if (ov) return { w, ov };
  }
  throw new Error('no city battle with an overpass');
}

/** What a tile is, but for the links a neighbour's change may move (a road beside a ramp no longer joins it). */
const body = (x: Tile | undefined) => (x ? JSON.stringify({ ...x, links: undefined }) : '-');

/** Everything a hull can lose to a ram: its armor, its treads, and a ram plow. */
function health(b: BehemothState): number {
  return Object.values(b.armor).reduce((s, a) => s + a.hp, 0) + treadSets(b).reduce((s, t) => s + t.integrity.hp, 0) + (component(b, 'ramPlow')?.hp ?? 0);
}

const lane = (w: World, x: number) => w.terrain.laneY(x);

describe('overpasses in a city: where they are', () => {
  it('about a quarter of the main roads are drawn to be one, by a hash of the seed and the road; on lays every one that can be, off none; the same seed gives the same overpasses, and the tiles say what the verdict says', LONG, () => {
    let roads = 0;
    let drawn = 0;
    let laid = 0;
    let on = 0;
    for (let seed = 1; seed <= 40; seed++) {
      const rc = resolve(city());
      const verdicts = Array.from({ length: CHUNKS }, (_, ci) => overpassVerdict(seed, ci, ROWS, rc));
      roads += verdicts.filter((v) => v !== 'none').length;
      drawn += verdicts.filter((v) => v !== 'none' && v !== 'unpicked').length;
      const t = overpasses(terrain(seed, city()));
      laid += t.length;
      expect(t.map((o) => [o.c0, o.c1])).toEqual(verdicts.filter((v) => typeof v === 'object').map((v) => [v.c0, v.c1]));
      const all = overpasses(terrain(seed, city('temperate', 'on')));
      on += all.length;
      // Every one laid by default is laid with `on`.
      for (const o of t) expect(all.some((a) => a.c0 === o.c0)).toBe(true);
      expect(overpasses(terrain(seed, city('temperate', 'off')))).toEqual([]);
      if (seed <= 4) expect(overpasses(terrain(seed, city()))).toEqual(t);
    }
    expect(drawn / roads).toBeGreaterThan(TERRAIN_GEN.city.overpass.share - 0.07);
    expect(drawn / roads).toBeLessThan(TERRAIN_GEN.city.overpass.share + 0.07);
    expect(laid).toBeGreaterThan(0);
    expect(on).toBeGreaterThan(2 * laid);
  });

  it("only on a district's main road past the outskirts, at most one a district: the deck over every boulevard row at each of its columns, curb to curb, the boulevard's road under it, no junction; a ramp either side; everything else the city it was, the road going on at street level beyond the ramps", LONG, () => {
    let seen = 0;
    for (const biome of BIOME_IDS) {
      for (let seed = 1; seed <= 6; seed++) {
        const t = terrain(seed, city(biome, 'on'));
        const off = terrain(seed, city(biome, 'off'));
        const ovs = overpasses(t);
        const ours = new Set<string>();
        for (const ov of ovs) {
          seen++;
          const ci = ov.c0 / CHUNK;
          expect(ov.c0 % CHUNK, `${biome} ${seed}`).toBe(0);
          expect(ci).toBeGreaterThan(TERRAIN_GEN.city.outskirts);
          expect(ov.c1 - ov.c0).toBe(2);
          for (let c = ov.c0; c <= ov.c1; c++) {
            const band = t.mainRoad((c + 0.5) * TS)!.map((y) => y / TS);
            const [a, b] = [band[0]!, band[1]! - 1];
            const deck = ov.deck[c - ov.c0]!;
            expect(deck).toEqual(Array.from({ length: b - a + 1 }, (_, k) => a + k));
            expect(ov.ramp[c - ov.c0]).toEqual([...Array.from({ length: RAMP }, (_, k) => a - RAMP + k), ...Array.from({ length: RAMP }, (_, k) => b + 1 + k)]);
            for (const r of deck) {
              const x = t.tile(c, r)!;
              expect(x).toMatchObject({ mat: 'overpass', state: 'intact', hp: MATERIALS.overpass.maxHp, under: 'road', art: { kind: 'road', style: 'avenue' } });
              // The boulevard's own links under it: on along the boulevard, curbs where the ramps begin (no junction).
              expect(x.links! & LINK.left, `${c},${r}`).toBe(r === a ? 0 : LINK.left);
              expect(x.links! & LINK.right).toBe(r === b ? 0 : LINK.right);
              ours.add(`${c},${r}`);
            }
            for (const r of ov.ramp[c - ov.c0]!) ours.add(`${c},${r}`);
            // A row of street beyond each ramp, in the field: the road goes on as it did.
            expect(a - RAMP - 1).toBeGreaterThanOrEqual(0);
            expect(b + RAMP + 1).toBeLessThan(ROWS);
          }
        }
        // At most one a district.
        expect(new Set(ovs.map((o) => Math.floor(o.c0 / CHUNK))).size).toBe(ovs.length);
        // Every other tile is what the city was without it (but for a road's links where it met a ramp), and the lane the same.
        for (let c = 0; c < CHUNKS * CHUNK; c++) {
          for (let r = 0; r < ROWS; r++) if (!ours.has(`${c},${r}`)) expect(body(t.tile(c, r)), `${biome} ${seed} ${c},${r}`).toBe(body(off.tile(c, r)));
          expect(t.laneY((c + 0.5) * TS)).toBe(off.laneY((c + 0.5) * TS));
        }
      }
    }
    expect(seen).toBeGreaterThan(20);
  });

  it('a city with the share and no overpass is the same, tile for tile, as with off', LONG, () => {
    let checked = 0;
    for (let seed = 1; seed <= 40 && checked < 6; seed++) {
      const t = terrain(seed, city(), CHUNKS + 1);
      // None in the chunk after either, whose first column's ramp would change the links of a road beside it.
      if (overpasses(t, CHUNKS + 1).length > 0) continue;
      checked++;
      const off = terrain(seed, city('temperate', 'off'));
      for (let c = 0; c < CHUNKS * CHUNK; c++) for (let r = 0; r < ROWS; r++) expect(JSON.stringify(t.tile(c, r))).toBe(JSON.stringify(off.tile(c, r)));
    }
    expect(checked).toBe(6);
  });

  it('is refused near a river crossing the field, a cutting, or the lane held at either, over a line, in the outskirts, by a fortress, at the field edge; never on a river battle, beside a train, or off the urban approach', LONG, () => {
    const count = Object.fromEntries(OVERPASS_REFUSALS.map((r) => [r, 0])) as Record<OverpassRefusal, number>;
    for (const biome of BIOME_IDS) {
      for (let seed = 1; seed <= 30; seed++) {
        const rc = resolve(city(biome, 'on'));
        for (let ci = 0; ci < 20; ci++) {
          const v = overpassVerdict(seed, ci, ROWS, rc);
          if (typeof v === 'string' && v !== 'none' && v !== 'unpicked') count[v]++;
        }
      }
    }
    for (const r of ['outskirts', 'river', 'cutting', 'held', 'line'] as const) expect(count[r], r).toBeGreaterThan(0);
    // A train's car on a line under one never comes about: no line runs under one (`line` is refused first in effect).
    expect(count.onLine).toBe(0);
    // A narrow field: no room for a ramp and a row of street beyond it.
    let edge = 0;
    for (let seed = 1; seed <= 30; seed++) {
      const rc = resolve(city('temperate', 'on'));
      for (let ci = 0; ci < 20; ci++) if (overpassVerdict(seed, ci, 13, rc) === 'edge') edge++;
    }
    expect(edge).toBeGreaterThan(0);
    // A river battle, beside a train, and by a fortress.
    const told = (recipe: TerrainRecipe, seeds = 10) => {
      const out = new Set<string>();
      for (let seed = 1; seed <= seeds; seed++) {
        const rc = resolve(recipe);
        for (let ci = 2; ci < 20; ci++) {
          const v = overpassVerdict(seed, ci, ROWS, rc);
          out.add(typeof v === 'object' ? 'laid' : v);
        }
      }
      return out;
    };
    expect([...told({ ...city('temperate', 'on'), river: battleRiver() })].sort()).toEqual(['none', 'riverBattle']);
    const train = createWorld({ seed: 3, frameWidth: 324, fieldRows: ROWS, recipe: city(), overpass: 'on', objective: { mode: 'intercept', strength: 'normal' } }).terrain.recipe;
    expect(train.line).toBeDefined();
    expect([...told(train)].sort()).toEqual(['none', 'trainLine']);
    // A fortress's wall at the middle of an overpass laid without it.
    const { w, ov } = battle();
    const at = { ...w.terrain.recipe, fortress: { col: ov.c0 + 1, guns: 2, gates: 2, gateWidth: [3, 4] as const } };
    expect(overpassVerdict(w.terrain.seed, ov.c0 / CHUNK, ROWS, resolve(at))).toBe('fortress');
    // Off the urban approach there is no city and no main road to carry.
    for (const approach of APPROACH_IDS.filter((a) => !APPROACHES[a].district)) {
      expect([...told({ biome: 'temperate', approach, overpass: 'on' }, 4)]).toEqual(['none']);
      expect(overpasses(terrain(1, { biome: 'temperate', approach, overpass: 'on' }, 8))).toEqual([]);
    }
  });

  it("no train car stands on a line under one, and no line runs under one or just beyond a ramp", LONG, () => {
    let seen = 0;
    for (const biome of BIOME_IDS) {
      for (let seed = 1; seed <= 10; seed++) {
        const t = terrain(seed, city(biome, 'on'));
        for (const ov of overpasses(t)) {
          seen++;
          // Its ramps, its deck, and the row of street beyond each ramp's foot (a line along the field beside them passes it by).
          for (let c = ov.c0; c <= ov.c1; c++) {
            const deck = ov.deck[c - ov.c0]!;
            for (let r = deck[0]! - RAMP - 1; r <= deck.at(-1)! + RAMP + 1; r++) expect(['rail', 'track', 'ballast'], `${biome} ${seed} ${c},${r}`).not.toContain(t.tile(c, r)!.mat);
          }
          for (const k of [ov.c0 / CHUNK - 1, ov.c0 / CHUNK, ov.c0 / CHUNK + 1]) {
            for (const car of t.parkedCars(k)) for (const d of [-1, 0, 1]) expect(isPart(t.tileAt(car.x + (car.heading ? 0 : d * TS), car.y + (car.heading ? d * TS : 0)))).toBe(false);
          }
        }
      }
    }
    expect(seen).toBeGreaterThan(20);
  });

  it("none in a run's opening battle in a city unless asked; the battle's own share after it; a battle not in a city is as it was", () => {
    const run = newRun(5);
    expect(run.battle).toBe(0);
    const urban = { recipe: { approach: 'urban' as const } };
    expect(battleWorldOptions(run, 324, ROWS, urban).overpass).toBe('off');
    expect(battleWorldOptions(run, 324, ROWS, { ...urban, overpass: 'on' }).overpass).toBe('on');
    expect(battleWorldOptions({ ...run, battle: 1 }, 324, ROWS, urban).overpass).toBeUndefined();
    expect(battleWorldOptions({ ...run, battle: 1 }, 324, ROWS, { ...urban, overpass: 'off' }).overpass).toBe('off');
    expect('overpass' in battleWorldOptions(run, 324, ROWS, { recipe: { approach: null } })).toBe(false);
  });
});

describe('overpasses in a city: the span', () => {
  it('a tile shows damage before it goes; one tile shot out brings every tile of the span down in one dry collapse onto the road, which lies there all battle: rubble, crushed flat once, cratered by nothing; the ramps stand', () => {
    const { w, ov } = battle();
    const t = w.terrain;
    const c = ov.c0 + 1;
    const r = ov.deck[1]![1]!;
    const tiles = ov.deck.flatMap((rows, k) => rows.map((row) => [ov.c0 + k, row] as const));
    const links = tiles.map(([cc, rr]) => t.tile(cc, rr)!.links);
    const ev: SimEvent[] = [];
    t.damage(c, r, 61, ev);
    expect(t.tile(c, r)!.state).toBe('damaged');
    expect(ev).toEqual([{ type: 'tileChanged', col: c, row: r, state: 'damaged', mat: 'overpass' }]);
    expect(tiles.filter(([cc, rr]) => t.tile(cc, rr)!.mat === 'overpass')).toHaveLength(tiles.length);
    ev.length = 0;
    t.damage(c, r, 60, ev);
    const falls = ev.filter((e) => e.type === 'bridgeCollapse');
    expect(falls).toHaveLength(1);
    expect(falls[0]).toMatchObject({ tiles: tiles.length, mat: 'overpass', dry: true });
    tiles.forEach(([cc, rr], i) => {
      const x = t.tile(cc, rr)!;
      expect(x).toMatchObject({ mat: 'road', state: 'destroyed', sunk: 'overpass', art: { kind: 'road', style: 'avenue' } });
      expect(x.under).toBeUndefined();
      expect(x.links).toBe(links[i]);
    });
    for (let k = 0; k < 3; k++) for (const rr of ov.ramp[k]!) expect(t.tile(ov.c0 + k, rr)!).toMatchObject({ mat: 'overpassRamp', state: 'intact' });
    // Rubble: a ruined building's speeds to the enemy, crushed flat once by the treads.
    expect(t.speedAt((c + 0.5) * TS, (r + 0.5) * TS, 'tracked')).toBe(0.6);
    expect(t.speedAt((c + 0.5) * TS, (r + 0.5) * TS, 'foot')).toBe(0.8);
    expect(t.crush(c, r, [])).toBe('rubble');
    expect(t.crush(c, r, [])).toBe('none');
    expect(t.tile(c, r)).toMatchObject({ mat: 'road', state: 'flattened', sunk: 'overpass' });
    // A heavy round on it leaves it as it lies.
    t.damage(c, ov.deck[1]![0]!, 1000, []);
    expect(t.tile(c, ov.deck[1]![0]!)).toMatchObject({ mat: 'road', state: 'destroyed', sunk: 'overpass' });
  });

  it('standing, it stops direct fire both ways along the boulevard, the Strider\'s too, as a tall building does; a lobbed round goes over it; fallen, nothing', () => {
    const { w, ov } = battle();
    const t = w.terrain;
    const [x0, x1] = [(ov.c0 - 3) * TS, (ov.c1 + 4) * TS];
    const y = (x: number) => lane(w, x);
    expect(t.lineBlocked(x0, y(x0), x1, y(x1))).toBe(true);
    expect(t.lineBlocked(x1, y(x1), x0, y(x0))).toBe(true);
    expect(t.lineBlocked(x0, y(x0), x1, y(x1), true)).toBe(true);
    // A ramp is low cover: the Strider fires over it.
    const ramp = ov.ramp[0]![0]!;
    expect(t.blocksShotAt((ov.c0 + 0.5) * TS, (ramp + 0.5) * TS)).toBe(true);
    expect(t.blocksShotAt((ov.c0 + 0.5) * TS, (ramp + 0.5) * TS, true)).toBe(false);
    // A round fired along the boulevard at it, from either side: a direct one stops on the deck and hurts it; a lobbed one comes down beyond.
    const lob = Object.values(WEAPONS).find((wp) => roundSpec(wp).kind === 'shell' && (roundSpec(wp) as { lobbed?: boolean }).lobbed)!;
    const fire = (owner: 'player' | 'enemy', weapon: typeof lob, from: number, to: number) => {
      w.events.length = 0;
      const p = spawnProjectile(w, owner, weapon, from, y(from), from < to ? 0 : Math.PI, { fuse: Math.abs(to - from), tx: to, ty: y(to), spreadMul: 0 });
      for (let i = 0; i < 600 && p.alive; i++) stepProjectiles(w, 1 / 60);
      return p;
    };
    const hurt = () => ov.deck.flatMap((rows, k) => rows.map((r) => t.tile(ov.c0 + k, r)!)).filter((x) => x.mat === 'overpass' && x.hp < MATERIALS.overpass.maxHp).length;
    const lobbed = fire('enemy', lob, x1, x0);
    expect(lobbed.x).toBeLessThan(ov.c0 * TS);
    expect(hurt()).toBe(0);
    for (const [owner, from, to] of [['enemy', x1, x0], ['player', x0, x1]] as const) {
      const p = fire(owner, WEAPONS.heavyCannon, from, to);
      expect(Math.floor(p.x / TS), owner).toBeGreaterThanOrEqual(ov.c0);
      expect(Math.floor(p.x / TS), owner).toBeLessThanOrEqual(ov.c1);
    }
    expect(hurt()).toBeGreaterThan(0);
    t.damage(ov.c0, ov.deck[0]![0]!, 1000, []);
    expect(t.lineBlocked(x0, y(x0), x1, y(x1))).toBe(false);
  });
});

describe('overpasses in a city: the hull meets one', () => {
  /** The hull driven down the boulevard into the overpass, as a player steers, to past it: what it paid, and when the span fell. */
  function ram(w: World, ov: Ov) {
    const b = w.behemoth;
    b.invulnerable = false;
    b.x = ov.c0 * TS - 4 * TS - b.chassis.length / 2;
    b.y = lane(w, b.x);
    b.vx = speedLimits(b).cruise;
    let falls = 0;
    let heavy = 0;
    let slowest = Infinity;
    let paid = 0;
    let wholeAfter = false;
    for (let i = 0; i < 60 * 30 && tailX(b) <= (ov.c1 + 2) * TS; i++) {
      const want = lane(w, b.x + 3 * TS);
      // As a player who sees the nose: on a drifting hull (the Skimmer), where its course is going (its place plus
      // the slide still to come, drift × course) moves as an undrifting hull's place with the nose's speed, so it
      // looks ahead along the nose from there. On every other hull (no drift, no nose) this is b.y + b.vy × 0.6.
      const ahead = b.y + (b.chassis.drift ?? 0) * b.vy + (b.nose ?? b.vy) * 0.6;
      const before = health(b);
      w.events.length = 0;
      stepWorld(w, { ...IDLE_COMMAND, steer: Math.abs(want - ahead) < 2 ? 0 : want > ahead ? 1 : -1, aimX: b.x + 200, aimY: b.y });
      const n = w.events.filter((e) => e.type === 'bridgeCollapse').length;
      if (n && !falls) {
        paid = before - health(b);
        wholeAfter = ov.deck.every((rows, k) => rows.every((r) => w.terrain.tile(ov.c0 + k, r)!.sunk === 'overpass'));
      }
      falls += n;
      heavy += w.events.filter((e) => e.type === 'collision' && e.obstacle === 'heavy' && !e.trailer).length;
      slowest = Math.min(slowest, b.vx);
    }
    return { past: tailX(b) > (ov.c1 + 2) * TS, falls, heavy, slowest, paid, wholeAfter, b };
  }

  it('every stock hull, a loaded one, and one with ram gear: the whole span down at the first touch, the heavy cost paid once (less with the gear), never stopped, out past it; the trailer through', LONG, () => {
    const paid: Record<string, number> = {};
    for (const chassis of Object.keys(CHASSIS) as ChassisId[]) {
      const { w, ov } = battle({ chassis });
      const got = ram(w, ov);
      expect(got.past, chassis).toBe(true);
      expect(got.falls, chassis).toBe(1);
      expect(got.wholeAfter, chassis).toBe(true);
      expect(got.heavy, chassis).toBe(1);
      expect(got.paid, chassis).toBeGreaterThan(0);
      expect(got.slowest, chassis).toBeGreaterThan(0);
      if (chassis === 'class2') paid.bare = got.paid;
    }
    // Loaded far past any bridge's limit: the same.
    {
      const { w, ov } = battle();
      const h = w.behemoth.hardpoints.find((hp) => hp.weapon && hp.slot.position !== 'trailer' && hp.slot.position !== 'deck')!;
      h.weapon = { ...h.weapon!, mass: (h.weapon!.mass ?? 0) + 800 };
      const got = ram(w, ov);
      expect([got.past, got.falls, got.heavy]).toEqual([true, 1, 1]);
    }
    {
      const { w, ov } = battle({ addons: ['ramPlow'] });
      const got = ram(w, ov);
      expect([got.past, got.falls, got.heavy]).toEqual([true, 1, 1]);
      expect(got.paid).toBeLessThan(paid.bare!);
    }
    {
      const { w, ov } = battle({ addons: ['trailer'] });
      const got = ram(w, ov);
      expect([got.past, got.falls]).toEqual([true, 1]);
      const t = hitched(got.b)!;
      for (let i = 0; i < 60 * 10 && boxBounds(trailerBox(t)).x0 <= (ov.c1 + 1) * TS; i++) stepWorld(w, { ...IDLE_COMMAND, aimX: got.b.x + 200, aimY: got.b.y });
      expect(boxBounds(trailerBox(t)).x0).toBeGreaterThan((ov.c1 + 1) * TS);
      expect(hitched(got.b)).toBe(t);
    }
  });

  it('a ramp met off the boulevard is plowed tile by tile like a low building, and the span stands', () => {
    const { w, ov } = battle();
    const t = w.terrain;
    const b = w.behemoth;
    const ramp = ov.ramp[0]!.slice(0, RAMP);
    const mid = ramp[1]!;
    // The street along the ramp's middle row laid open either side, so only the ramp is met.
    for (let c = ov.c0 - 12; c <= ov.c1 + 12; c++) {
      if (c >= ov.c0 && c <= ov.c1) continue;
      for (const r of [mid - 1, mid, mid + 1]) Object.assign(t.tile(c, r)!, { mat: 'road', state: 'intact', hp: 0 });
    }
    b.x = ov.c0 * TS - 6 * TS - b.chassis.length / 2;
    b.y = (mid + 0.5) * TS;
    b.vx = speedLimits(b).cruise;
    let falls = 0;
    const met: string[] = [];
    for (let i = 0; i < 60 * 20 && tailX(b) <= (ov.c1 + 2) * TS; i++) {
      w.events.length = 0;
      stepWorld(w, { ...IDLE_COMMAND, aimX: b.x + 200, aimY: b.y });
      falls += w.events.filter((e) => e.type === 'bridgeCollapse').length;
      for (const e of w.events) if (e.type === 'collision' && !e.trailer) met.push(e.obstacle);
      expect(b.vx).toBeGreaterThan(0);
    }
    expect(tailX(b)).toBeGreaterThan((ov.c1 + 2) * TS);
    expect(falls).toBe(0);
    expect(met.length).toBeGreaterThanOrEqual(3);
    expect(met.every((m) => m === 'medium')).toBe(true);
    for (let c = ov.c0; c <= ov.c1; c++) expect(t.tile(c, mid)!).toMatchObject({ mat: 'overpassRamp', state: 'flattened' });
    expect(ov.deck.every((rows, k) => rows.every((r) => t.tile(ov.c0 + k, r)!.mat === 'overpass'))).toBe(true);
  });
});

describe('overpasses in a city: the enemy', () => {
  it('the deck is open road to every ground unit, the ramps shut to all; nothing is made, lands, or holds there', () => {
    const { w, ov } = battle();
    const t = w.terrain;
    const r = ov.deck[1]![1]!;
    const ramp = ov.ramp[1]![0]!;
    const at = (c: number, row: number) => [(c + 0.5) * TS, (row + 0.5) * TS] as const;
    for (const m of ['tracked', 'hover', 'foot', 'walker', 'ski'] as const) {
      expect(t.speedAt(...at(ov.c0 + 1, r), m), m).toBe(t.speedAt(...at(ov.c0 - 1, r), m));
      expect(t.speedAt(...at(ov.c0 + 1, ramp), m), m).toBe(0);
    }
    expect(t.isCover(ov.c0 + 1, r)).toBe(false);
    for (const id of ['lightTank', 'heavyTank', 'gunTruck', 'hovercraft', 'infantry', 'spiderWalker', 'skiTroops'] as EnemyId[]) {
      for (let k = 0; k < 3; k++) {
        for (let i = 0; i < 30; i++) {
          const spot = openSpot(w, ENEMIES[id], (ov.c0 + k + 0.5) * TS);
          if (spot) expect(isPart(t.tileAt(spot.x, spot.y)), id).toBe(false);
        }
      }
    }
    for (const row of [r, ramp]) expect(standable(w, ENEMIES.jumpTroops, ...at(ov.c0 + 1, row), 0)).toBe(false);
    expect(standable(w, ENEMIES.jumpTroops, ...at(ov.c0 - 2, r), 0)).toBe(true);
  });

  it('tanks, troops, the walker, and a hovercraft on the boulevard pass under a standing span, hidden and quiet while under it, never holding there, and come out; none sets foot on a ramp', LONG, () => {
    let passed = 0;
    let underSteps = 0;
    for (let seed = 1; seed <= 4; seed++) {
      const { w, ov } = battle({ seed: seed * 7, biome: BIOME_IDS[seed % BIOME_IDS.length] });
      const b = w.behemoth;
      b.invulnerable = true;
      const hold = { x: ov.c0 * TS - 14 * TS };
      b.x = hold.x;
      b.y = lane(w, b.x);
      const units = (['lightTank', 'infantry', 'spiderWalker', 'hovercraft'] as EnemyId[]).map((id, i) => spawnEnemy(w, id, (ov.c1 + 4 + i) * TS, lane(w, (ov.c1 + 4) * TS) + (i - 1.5) * 10));
      const under = new Map<Enemy, number>();
      const longest = new Map<Enemy, number>();
      const came = new Set<Enemy>();
      for (let i = 0; i < 60 * 25; i++) {
        b.x = hold.x;
        b.vx = 0;
        stepWorld(w, { ...IDLE_COMMAND, throttle: -1, aimX: b.x + 200, aimY: b.y });
        for (const e of units) {
          if (!e.alive) continue;
          const tile = w.terrain.tileAt(e.x, e.y);
          expect(isRamp(tile) && tile!.state !== 'destroyed', `seed ${seed} ${e.def.id} on a ramp`).toBe(false);
          if (tile?.mat === 'overpass' && e.ai.deck) {
            underSteps++;
            expect(e.hidden, e.def.id).toBe(true);
            expect(sealed(e)).toBe(true);
            expect(e.windup).toBe(0);
            expect(e.salvoLeft).toBe(0);
            under.set(e, (under.get(e) ?? 0) + 1);
            longest.set(e, Math.max(longest.get(e) ?? 0, under.get(e)!));
          } else {
            if (under.has(e) && e.x < ov.c0 * TS) came.add(e);
            under.delete(e);
          }
        }
      }
      passed += came.size;
      // None lingers under it: under four seconds at a stretch.
      for (const [e, n] of longest) expect(n, `${e.def.id} under for ${n} steps`).toBeLessThan(60 * 4);
    }
    expect(underSteps).toBeGreaterThan(0);
    expect(passed).toBeGreaterThan(2);
  });

  it("a vehicle on the cross road beyond a ramp reaches the boulevard by another way where the streets give one, never up a ramp; where they give none (the ramp shuts that end of the road off), nothing is made there", LONG, () => {
    let routes = 0;
    let pockets = 0;
    const seen = new Set<number>();
    for (let s = 1; s <= 60 && routes < 8; s++) {
      const { w, ov } = battle({ seed: s });
      if (seen.has(w.seed)) continue;
      seen.add(w.seed);
      const t = w.terrain;
      const open = (c: number, r: number) => r >= 0 && r < ROWS && t.speedAt((c + 0.5) * TS, (r + 0.5) * TS, 'tracked') > 0;
      const gc = ov.c0 - 3;
      const goal = { x: (gc + 0.5) * TS, y: lane(w, gc * TS), mode: 'arrive' as const };
      for (const side of [-1, 1]) {
        const deck = ov.deck[1]!;
        const row = side < 0 ? deck[0]! - RAMP - 1 : deck.at(-1)! + RAMP + 1;
        if (!open(ov.c0 + 1, row)) continue;
        // Whether the streets join that spot to the goal at all, a few districts' worth either way.
        const key = (c: number, r: number) => c * ROWS + r;
        const reach = new Set([key(ov.c0 + 1, row)]);
        const todo = [[ov.c0 + 1, row] as const];
        while (todo.length) {
          const [c, r] = todo.pop()!;
          for (const [dc, dr] of [[1, 0], [-1, 0], [0, 1], [0, -1]] as const) {
            const [nc, nr] = [c + dc, r + dr];
            if (nc < ov.c0 - 2 * CHUNK || nc > ov.c1 + 2 * CHUNK || !open(nc, nr) || reach.has(key(nc, nr))) continue;
            reach.add(key(nc, nr));
            todo.push([nc, nr]);
          }
        }
        if (!reach.has(key(gc, Math.floor(goal.y / TS)))) {
          pockets++;
          continue;
        }
        const e = spawnEnemy(w, 'lightTank', (ov.c0 + 1.5) * TS, (row + 0.5) * TS);
        const route = plan(e, w, goal);
        e.alive = false;
        expect(route, `seed ${w.seed}`).not.toBeNull();
        routes++;
        expect(route!.reaches, `seed ${w.seed}`).toBe(true);
        for (const p of route!.path) expect(isRamp(t.tileAt(p.x, p.y)), `seed ${w.seed}`).toBe(false);
      }
      // Nothing is made in its columns (under the deck, or beyond a ramp): asked there, a unit is made in the column before.
      for (let k = 0; k < 3; k++) {
        for (let i = 0; i < 10; i++) {
          const spot = openSpot(w, ENEMIES.lightTank, (ov.c0 + k + 0.5) * TS);
          if (spot) expect(Math.floor(spot.x / TS)).toBe(ov.c0 - 1);
        }
      }
    }
    expect(routes).toBeGreaterThanOrEqual(6);
    expect(pockets).toBeGreaterThan(0);
  });

  it('every ground unit under a span as it falls is lost with it and counted, whoever dropped it; one in the air is not', () => {
    const { w, ov } = battle();
    const ids: EnemyId[] = ['lightTank', 'gunTruck', 'hovercraft', 'infantry', 'skiTroops', 'spiderWalker', 'siegeTank'];
    const units = ids.map((id, i) => {
      const k = i % 3;
      const rows = ov.deck[k]!;
      const e = spawnEnemy(w, id, (ov.c0 + k + 0.5) * TS, (rows[Math.floor(i / 3) % rows.length]! + 0.5) * TS);
      e.def = { ...e.def, fireRange: 0, maxSpeed: 0 };
      return e;
    });
    const jumper = spawnEnemy(w, 'jumpTroops', (ov.c0 + 1.5) * TS, (ov.deck[1]![1]! + 0.5) * TS);
    jumper.air = 0.6;
    jumper.def = { ...jumper.def, maxSpeed: 0 };
    const kills = w.stats.kills;
    // Dropped by the enemy's own fire (no salvage for the tile, but the units are counted all the same).
    w.terrain.damage(ov.c0, ov.deck[0]![0]!, 1000, w.events, false);
    w.events.length = 0;
    stepWorld(w, { ...IDLE_COMMAND, aimX: w.behemoth.x + 200, aimY: w.behemoth.y });
    for (const e of units) expect(e.alive, e.def.id).toBe(false);
    const lost = w.events.filter((e) => e.type === 'enemyDestroyed' && e.cause === 'hazard');
    expect(lost.length).toBeGreaterThanOrEqual(units.length);
    expect(w.stats.kills - kills).toBeGreaterThanOrEqual(units.length);
    expect(jumper.alive).toBe(true);
  });

  it('no civilian car drives under it or onto a ramp', LONG, () => {
    for (let seed = 1; seed <= 6; seed++) {
      const v = quiet(createWorld({ seed, frameWidth: 324, fieldRows: ROWS, recipe: city(), overpass: 'on' }));
      v.behemoth.invulnerable = true;
      for (let i = 0; i < 60 * 40; i++) {
        stepWorld(v, { ...IDLE_COMMAND, throttle: 1, aimX: v.behemoth.x + 200, aimY: v.behemoth.y });
        for (const car of v.civilians) expect(['overpass', 'overpassRamp'], `seed ${seed}`).not.toContain(v.terrain.tileAt(car.x, car.y)?.mat);
      }
    }
  });
});

describe('overpasses in a city: told once, and the dev lever', () => {
  /** A city battle with discoveries as given, the hull put a little short of the first overpass and driven on until its frame is well past it. */
  function sighted(opts: { discovered?: EnemyId[]; overpassSeen?: boolean }) {
    const w = quiet(createWorld({ seed: 2, frameWidth: 324, fieldRows: ROWS, recipe: city(), overpass: 'on', ...opts }));
    w.behemoth.invulnerable = true;
    let ci = 3;
    while (!w.terrain.overpass(ci)) ci++;
    const ov = w.terrain.overpass(ci)!;
    const calls: number[] = [];
    for (let i = 0; i < 60 * 40 && w.frame.left < (ov.c1 + 1) * TS; i++) {
      w.events.length = 0;
      stepWorld(w, { ...IDLE_COMMAND, throttle: 1, aimX: w.behemoth.x + 200, aimY: w.behemoth.y });
      if (w.events.some((e) => e.type === 'overpassSighted')) calls.push(frameRight(w.frame));
    }
    return { w, ov, calls };
  }

  it('the first overpass to come into view puts up its banner once; never again that battle, nor once one has been seen; nothing with discoveries off', LONG, () => {
    const first = sighted({ discovered: [] });
    expect(first.calls).toHaveLength(1);
    expect(first.calls[0]).toBeGreaterThanOrEqual(first.ov.c0 * TS);
    expect(first.calls[0]).toBeLessThan(first.ov.c0 * TS + 4);
    expect(first.w.overpassCall).toBe('called');
    const seen = sighted({ discovered: [], overpassSeen: true });
    expect(seen.calls).toEqual([]);
    expect(seen.w.overpassCall).toBe('called');
    const off = sighted({ overpassSeen: true });
    expect(off.calls).toEqual([]);
    expect('overpassCall' in off.w).toBe(false);
  });

  it('the bridge lever drops an overpass ahead and says it lies on the boulevard, taking what was under it', () => {
    const { w, ov } = battle();
    w.behemoth.x = ov.c0 * TS - 8 * TS;
    const e = spawnEnemy(w, 'lightTank', (ov.c0 + 1.5) * TS, (ov.deck[1]![0]! + 0.5) * TS);
    e.def = { ...e.def, fireRange: 0, maxSpeed: 0 };
    expect(devDropSpan(w, 'ahead')).toMatch(/^Dropped the overpass \d+ ahead: it lies on the boulevard$/);
    expect(ov.deck.every((rows, k) => rows.every((r) => w.terrain.tile(ov.c0 + k, r)!.sunk === 'overpass'))).toBe(true);
    stepWorld(w, { ...IDLE_COMMAND, aimX: w.behemoth.x + 200, aimY: w.behemoth.y });
    expect(e.alive).toBe(false);
  });
});
