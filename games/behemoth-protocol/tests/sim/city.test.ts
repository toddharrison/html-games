import { describe, expect, it } from 'vitest';
import { BIOME_IDS } from '../../src/content/biomes';
import { STRUCTURES } from '../../src/content/structures';
import { CIVILIANS, TERRAIN_GEN } from '../../src/content/tuning';
import { IDLE_COMMAND, type PlayerCommand } from '../../src/sim/behemoth';
import type { SimEvent } from '../../src/sim/events';
import { tileFrame } from '../../src/render/views/tileFrames';
import { chunkRiver, LINK, riverCenter, Terrain, type TerrainRecipe } from '../../src/sim/terrain';
import { createWorld, stepWorld, type World } from '../../src/sim/world';
import { hush } from './hush';

/**
 * The city (the urban approach; user's playtest, Nov 2026): "city maps should be all city, with a
 * broad central road and side roads where enemies can come from, but I should have enough room to
 * drive the Behemoth. Sometimes narrowing to just big enough for me ... include civilian vehicles
 * running away ... rail lines through the city."
 */

const FIELD = 21;
const TS = TERRAIN_GEN.tileSize;
const CHUNK = TERRAIN_GEN.chunkCols;
const SEEDS = [1, 2, 3, 4, 5, 6];
const CITY = TERRAIN_GEN.city;
/** The city proper starts after the clear start and the outskirts. */
const FIRST = (CITY.outskirts + 1) * CHUNK;
const LAST = 14 * CHUNK;
const urban = (biome: TerrainRecipe['biome']): TerrainRecipe => ({ biome, approach: 'urban' });

function city(seed: number, biome: TerrainRecipe['biome'] = 'temperate'): Terrain {
  const t = new Terrain(seed, FIELD, urban(biome));
  t.ensure(0, (LAST + 2 * CHUNK) * TS);
  return t;
}

/** Built on or paved: what a city is made of (its parks are woods, its squares and car parks road). */
const URBAN = new Set(['building', 'road', 'car', 'forest', 'rail', 'ballast', 'factory', 'wall', 'fuelTank', 'fuelStation']);
/** What a river, or a battlefield, puts across a city. */
const OTHER = new Set(['water', 'shallows', 'ice', 'thinIce', 'wadi', 'bridge', 'lightBridge', 'footbridge', 'crater', 'glass', 'wreck', 'tankTrap', 'bunker', 'mine', 'rock', 'derrick', 'overpass']);

describe('the city', () => {
  it('is all city: built up or paved from edge to edge, in every biome', { timeout: 60_000 }, () => {
    for (const biome of BIOME_IDS) {
      let built = 0;
      let open = 0;
      let buildings = 0;
      for (const seed of SEEDS.slice(0, 3)) {
        const t = city(seed, biome);
        for (let c = FIRST; c < LAST; c++) {
          for (let r = 0; r < FIELD; r++) {
            const m = t.tile(c, r)!.mat;
            if (URBAN.has(m)) built++;
            else if (!OTHER.has(m)) open++;
            if (m === 'building') buildings++;
          }
        }
      }
      // Open ground is the grass of the medians, verges, and squares, and the odd yard; a
      // fifth of the city or more is buildings (the rest is streets, pavement, planting, car parks, and rail).
      expect(open / (built + open), biome).toBeLessThan(0.1);
      expect(buildings / (built + open), biome).toBeGreaterThan(0.2);
    }
  });

  it('a boulevard runs down the way forward: never narrower than the hull needs, broad in places, narrow in others', { timeout: 60_000 }, () => {
    const widths: number[] = [];
    for (const seed of SEEDS) {
      const t = city(seed);
      for (let c = FIRST; c < LAST; c++) {
        const lane = t.laneY((c + 0.5) * TS) / TS;
        // The run of rows clear of buildings round the lane's center.
        const clear = (r: number) => r >= 0 && r < FIELD && t.tile(c, r)!.mat !== 'building';
        let a = Math.floor(lane);
        let b = a;
        expect(clear(a), `seed ${seed} col ${c}`).toBe(true);
        while (clear(a - 1)) a--;
        while (clear(b + 1)) b++;
        widths.push(b - a + 1);
        // Clear of buildings for its narrowest width at least, centered on the lane.
        for (let r = 0; r < FIELD; r++) {
          if (Math.abs(r + 0.5 - lane) < CITY.boulevard[0] / 2) expect(t.tile(c, r)!.mat, `seed ${seed} (${c},${r})`).not.toBe('building');
        }
      }
    }
    // 64 units at its narrowest, for a hull 40 wide (56 with outboard treads).
    expect(CITY.boulevard[0] * TS).toBeGreaterThanOrEqual(56);
    const share = (test: (w: number) => boolean) => widths.filter(test).length / widths.length;
    // Narrow stretches (4 or 5 clear rows) and broad ones (7 or more), both common. (A cross
    // street or a square beside it reads as far wider than the boulevard itself.)
    expect(share((w) => w <= 5)).toBeGreaterThan(0.05);
    expect(share((w) => w >= 7)).toBeGreaterThan(0.25);
    expect(Math.min(...widths)).toBeGreaterThanOrEqual(CITY.boulevard[0]);
  });

  it('side roads cross the whole field: one at the head of every district, and more inside it', { timeout: 60_000 }, () => {
    for (const seed of SEEDS) {
      const t = city(seed);
      const paved = (c: number, r: number) => ['road', 'car', 'rail'].includes(t.tile(c, r)!.mat);
      // A column a vehicle can drive from one edge of the field to the other.
      const through = (c: number) => {
        for (let r = 0; r < FIELD; r++) if (!paved(c, r)) return false;
        return true;
      };
      let streets = 0;
      for (let ci = CITY.outskirts + 1; ci < 14; ci++) {
        // Nothing but a river (or a fortified line, or a works) interrupts the street at a district's head.
        const head = ci * CHUNK;
        let odd = 0;
        for (let r = 0; r < FIELD; r++) if (!paved(head, r)) odd++;
        if (odd === 0) streets++;
        for (let c = head + 1; c < head + CHUNK; c++) if (through(c)) streets++;
      }
      // About three to a district.
      expect(streets, `seed ${seed}`).toBeGreaterThan(2 * (13 - CITY.outskirts));
    }
  });

  it('streets along the field keep their rows from district to district', { timeout: 60_000 }, () => {
    const t = city(2);
    // Rows that are street in nearly every column (the boulevard and cross streets aside).
    const rows: number[] = [];
    for (let r = 0; r < FIELD; r++) {
      let paved = 0;
      for (let c = FIRST; c < LAST; c++) if (t.tile(c, r)!.mat !== 'building') paved++;
      if (paved / (LAST - FIRST) > 0.9) rows.push(r);
    }
    expect(rows.length).toBeGreaterThanOrEqual(2);
  });

  it('has the new buildings, parks, squares, and rail lines somewhere in it', { timeout: 60_000 }, () => {
    const structures = new Set<string>();
    const mats = new Map<string, number>();
    for (const seed of [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12]) {
      const t = city(seed);
      for (let c = FIRST; c < LAST; c++) {
        for (let r = 0; r < FIELD; r++) {
          const tile = t.tile(c, r)!;
          mats.set(tile.mat, (mats.get(tile.mat) ?? 0) + 1);
          if (tile.art?.kind === 'structure') structures.add(tile.art.id);
          if (tile.art?.kind === 'road') mats.set(`road:${tile.art.style}`, (mats.get(`road:${tile.art.style}`) ?? 0) + 1);
        }
      }
    }
    for (const id of ['tower', 'midrise', 'block', 'office', 'garage', 'shops', 'stadium']) expect(structures, id).toContain(id);
    expect(mats.get('rail') ?? 0).toBeGreaterThan(100);
    expect(mats.get('forest') ?? 0).toBeGreaterThan(50);
    expect(mats.get('road:plaza') ?? 0).toBeGreaterThan(50);
    expect(mats.get('road:lot') ?? 0).toBeGreaterThan(50);
    expect(mats.get('road:avenue') ?? 0).toBeGreaterThan(mats.get('road:plaza') ?? 0);
  });

  it('nothing is built on a rail line through it', { timeout: 60_000 }, () => {
    let rails = 0;
    for (const seed of [1, 2, 3, 4, 5, 6, 7, 8]) {
      const t = city(seed);
      for (let c = FIRST; c < LAST; c++) {
        for (let r = 0; r < FIELD; r++) {
          const tile = t.tile(c, r)!;
          if (tile.mat !== 'rail') continue;
          rails++;
          // No structure: at most the mark of a line across the field.
          expect(tile.art?.kind ?? 'rail', `seed ${seed} (${c},${r})`).toBe('rail');
        }
      }
    }
    expect(rails).toBeGreaterThan(100);
  });

  it('the boulevard is planted where it is broad: a median down the middle, verges where it is broadest; all of it soft', { timeout: 60_000 }, () => {
    let medians = 0;
    let plain = 0;
    let verges = 0;
    const SOFT = new Set(['ground', 'forest', 'road', 'car', 'rail', 'ballast']);
    for (const seed of SEEDS) {
      const t = city(seed);
      for (let c = FIRST; c < LAST; c++) {
        const lane = t.laneY((c + 0.5) * TS) / TS;
        const mid = t.tile(c, Math.floor(lane))!;
        if (mid.mat === 'ground' || mid.mat === 'forest') medians++;
        else if (mid.mat === 'road') plain++;
        // Whatever is planted, nothing on the boulevard's narrowest width costs the hull anything but a parked car.
        for (let r = 0; r < FIELD; r++) {
          const tile = t.tile(c, r)!;
          if (Math.abs(r + 0.5 - lane) >= CITY.boulevard[0] / 2 || OTHER.has(tile.mat)) continue;
          expect(SOFT, `seed ${seed} (${c},${r}) ${tile.mat}`).toContain(tile.mat);
        }
        // A verge: planting three rows or more out from the middle, with road between.
        for (const side of [-1, 1]) {
          const out = t.tile(c, Math.floor(lane + side * 3));
          const inner = t.tile(c, Math.floor(lane + side * 1.5));
          if (out && inner?.mat === 'road' && (out.mat === 'forest' || out.mat === 'ground')) verges++;
        }
      }
    }
    // Planted for a good part of its length, and paved right across for a good part too (its narrow stretches, and every crossing).
    expect(medians).toBeGreaterThan(plain * 0.3);
    expect(plain).toBeGreaterThan(medians * 0.3);
    expect(verges).toBeGreaterThan(50);
  });

  /** The boulevard's rows at a column: the run of avenue paving and planting round the lane (null where a river or a line across the field takes the column). */
  function band(t: Terrain, c: number): [number, number] | null {
    const part = (r: number) => {
      const tile = t.tile(c, r);
      if (!tile) return false;
      const a = tile.art;
      return (a?.kind === 'road' && a.style === 'avenue') || a?.kind === 'lawn' || (a?.kind === 'tree' && a.lawn === true) || (tile.mat === 'rail' && !a) || tile.mat === 'ballast';
    };
    const lane = Math.floor(t.laneY((c + 0.5) * TS) / TS);
    if (!part(lane)) return null;
    let a = lane;
    let b = lane;
    while (part(a - 1)) a--;
    while (part(b + 1)) b++;
    return [a, b];
  }

  it('the boulevard keeps one width through a district, on whole rows; its median is mown grass with a tree on every other tile', { timeout: 60_000 }, () => {
    const widths = new Map<number, number>();
    let lawn = 0;
    let trees = 0;
    let pairs = 0;
    for (const seed of SEEDS) {
      const t = city(seed);
      for (let ci = CITY.outskirts + 1; ci < 14; ci++) {
        const seen = new Map<number, number>();
        for (let c = ci * CHUNK + 3; c < (ci + 1) * CHUNK; c++) {
          const rows = band(t, c);
          // Away from cross streets (their paving joins the band's) and anything a river or a works put there.
          if (!rows || t.tile(c, rows[0] - 1)?.mat === 'road' || t.tile(c, rows[1] + 1)?.mat === 'road') continue;
          if ([rows[0] - 1, rows[1] + 1].some((r) => OTHER.has(t.tile(c, r)?.mat ?? ''))) continue;
          const w = rows[1] - rows[0] + 1;
          seen.set(w, (seen.get(w) ?? 0) + 1);
          for (let r = rows[0]; r <= rows[1]; r++) {
            const tile = t.tile(c, r)!;
            if (tile.art?.kind === 'lawn') {
              lawn++;
              expect(tile.mat).toBe('ground');
              expect(tileFrame(tile, 0)).toBe('lawn');
            }
            if (tile.art?.kind === 'tree') {
              trees++;
              expect(tile.mat).toBe('forest');
              expect(tileFrame(tile, 0)).toBe('lawn');
              // Never two trees in a row along the road.
              const next = t.tile(c + 1, r);
              if (next?.art?.kind === 'tree' && band(t, c + 1)?.[0] === rows[0]) pairs++;
            }
          }
        }
        // One width, the district's (a stray column where a block's own paving meets the band aside).
        const main = [...seen].sort((p, q) => q[1] - p[1])[0];
        if (!main) continue;
        const total = [...seen.values()].reduce((x, y) => x + y, 0);
        if (total < 6) continue;
        expect(main[1] / total, `seed ${seed} district ${ci}: ${JSON.stringify([...seen])}`).toBeGreaterThan(0.7);
        widths.set(main[0], (widths.get(main[0]) ?? 0) + 1);
      }
    }
    for (const w of widths.keys()) {
      expect(w).toBeGreaterThanOrEqual(CITY.boulevard[0]);
      expect(w).toBeLessThanOrEqual(CITY.boulevard[1] + 3);
    }
    // Narrow districts and broad ones (a district with a rail cutting has its columns fewer, and may be too few to count).
    expect(widths.get(CITY.boulevard[0]) ?? 0).toBeGreaterThanOrEqual(5);
    expect([...widths].filter(([w]) => w >= 5).reduce((n, [, k]) => n + k, 0)).toBeGreaterThan(5);
    expect(lawn).toBeGreaterThan(40);
    expect(trees).toBeGreaterThan(30);
    expect(pairs).toBe(0);
  });

  it('a main road across the field is two lanes either side of a planted median, its markings the right way round', { timeout: 60_000 }, () => {
    let roads = 0;
    let planted = 0;
    for (const seed of SEEDS) {
      const t = city(seed);
      for (let ci = CITY.outskirts + 1; ci < 14; ci++) {
        const head = ci * CHUNK;
        for (let r = 0; r < FIELD; r++) {
          const a = t.tile(head, r)!.art;
          if (a?.kind !== 'road' || a.style !== 'cross') continue;
          roads++;
          // The far lane is the same road, and between them it's planting, a street's crossing, or the boulevard's.
          const mid = t.tile(head + 1, r)!;
          const far = t.tile(head + 2, r)!;
          if (far.art?.kind === 'road' && far.art.style === 'cross' && (mid.art?.kind === 'lawn' || mid.art?.kind === 'tree')) planted++;
          expect(tileFrame(t.tile(head, r)!, 0)).toMatch(/^r\.cross\./);
        }
      }
    }
    expect(roads).toBeGreaterThan(100);
    expect(planted / roads).toBeGreaterThan(0.5);
  });

  it('roads run on across a rail line and off the field\'s edge: no curb is drawn there', { timeout: 60_000 }, () => {
    let crossings = 0;
    let edges = 0;
    for (let seed = 1; seed <= 12; seed++) {
      const t = city(seed);
      for (let c = FIRST; c < LAST; c++) {
        for (let r = 0; r < FIELD; r++) {
          const tile = t.tile(c, r)!;
          if (tile.mat !== 'road' || tile.links === undefined) continue;
          // A street at the field's edge joins what's beyond it.
          if (r === 0) {
            edges++;
            expect(tile.links & LINK.left).toBe(LINK.left);
          }
          // Road, then a line across the field, then road again: joined over the rails.
          const ahead = t.tile(c + 1, r)!;
          if (ahead.mat !== 'rail' || ahead.art?.kind !== 'rail') continue;
          let k = 1;
          while (k < 4 && ['rail', 'ballast'].includes(t.tile(c + k, r)?.mat ?? '')) k++;
          if (t.tile(c + k, r)?.mat !== 'road') continue;
          crossings++;
          expect(tile.links & LINK.fwd, `seed ${seed} (${c},${r})`).toBe(LINK.fwd);
          expect(t.tile(c + k, r)!.links! & LINK.back).toBe(LINK.back);
        }
      }
    }
    expect(crossings).toBeGreaterThan(20);
    expect(edges).toBeGreaterThan(20);
  });

  it('the boulevard runs straight onto its bridge and off it', { timeout: 60_000 }, () => {
    let checked = 0;
    for (const seed of [1, 2, 3, 4, 5, 6, 7, 8]) {
      const t = city(seed);
      for (let ci = CITY.outskirts + 1; ci < 13; ci++) {
        const rv = chunkRiver(seed, ci, FIELD, urban('temperate'));
        if (!rv?.bridge) continue;
        const [a, b] = rv.bridge.rows;
        const mid = (a + b) / 2;
        const c0 = riverCenter(rv, mid, FIELD);
        // Four columns out from each bank, the boulevard is on the bridge's own rows.
        for (const side of [-1, 1]) {
          const rows = band(t, Math.floor(c0 + side * (rv.half + TERRAIN_GEN.riverMargin + 4)));
          // (Not a column that's a cross road's own median.)
          if (!rows || rows[1] - rows[0] + 1 > CITY.boulevard[1]) continue;
          checked++;
          // (The district on that bank may be narrower or wider than the bridge: then one is inside the other, on its middle.)
          const where = `seed ${seed} river at ${rv.col.toFixed(0)}: bridge ${a}-${b - 1}, boulevard ${rows}`;
          expect(Math.abs((rows[0] + rows[1]) / 2 - (a + b - 1) / 2), where).toBeLessThanOrEqual(1.5);
          // The narrower of the two lies within the wider (a row's grace for the rounding).
          const within = (p: [number, number], q: [number, number]) => p[0] >= q[0] - 1 && p[1] <= q[1] + 1;
          expect(within(rows, [a, b - 1]) || within([a, b - 1], rows), where).toBe(true);
        }
      }
    }
    expect(checked).toBeGreaterThan(6);
  });

  it('no street along the field runs right beside the boulevard, and no row of one-tile lots is squeezed against it', { timeout: 60_000 }, () => {
    let beside = 0;
    let columns = 0;
    for (const seed of SEEDS) {
      const t = city(seed);
      for (let c = FIRST; c < LAST; c++) {
        const rows = band(t, c);
        if (!rows) continue;
        columns++;
        for (const r of [rows[0] - 1, rows[1] + 1]) {
          const tile = t.tile(c, r);
          const a = tile?.art;
          // A street's own asphalt beside the band, with the street running along it (the same on the next column).
          const along = (cc: number) => t.tile(cc, r)?.art?.kind === 'road' && (t.tile(cc, r)!.art as { style: string }).style === 'street';
          if (a?.kind === 'road' && a.style === 'street' && along(c + 1) && along(c - 1) && along(c + 2)) beside++;
        }
      }
    }
    expect(columns).toBeGreaterThan(500);
    expect(beside / columns).toBeLessThan(0.04);
  });

  it('rail lines have gravel between their tracks, and some run across the field', { timeout: 60_000 }, () => {
    let gravel = 0;
    let flanked = 0;
    let across = 0;
    let crossings = 0;
    for (let seed = 1; seed <= 16; seed++) {
      const t = city(seed);
      for (let c = FIRST; c < LAST; c++) {
        for (let r = 0; r < FIELD; r++) {
          const tile = t.tile(c, r)!;
          if (tile.mat === 'ballast') {
            gravel++;
            // Gravel lies between two tracks: rail on both sides of it, one way or the other.
            const rail = (cc: number, rr: number) => t.tile(cc, rr)?.mat === 'rail';
            if ((rail(c, r - 1) && rail(c, r + 1)) || (rail(c - 1, r) && rail(c + 1, r))) flanked++;
            // Never against a building: where a track is missing, a river or a bridge's road has taken it.
            for (const [cc, rr] of [[c, r - 1], [c, r + 1]] as const) expect(t.tile(cc, rr)?.mat ?? 'rail', `seed ${seed} (${c},${r})`).not.toBe('building');
          }
          if (tile.mat === 'rail' && tile.art?.kind === 'rail') {
            across++;
            // It crosses the boulevard on the level: the hull drives over it.
            if (Math.abs(r + 0.5 - t.laneY((c + 0.5) * TS) / TS) < 1) crossings++;
          }
        }
      }
    }
    expect(gravel).toBeGreaterThan(100);
    expect(flanked / gravel).toBeGreaterThan(0.9);
    expect(across).toBeGreaterThan(100);
    expect(crossings).toBeGreaterThan(3);
  });

  it('has explosive buildings and fuel yards, none of them beside the way forward', { timeout: 60_000 }, () => {
    const found = new Set<string>();
    let stations = 0;
    let tanks = 0;
    for (let seed = 1; seed <= 16; seed++) {
      const t = city(seed);
      for (let c = FIRST; c < LAST; c++) {
        const lane = t.laneY((c + 0.5) * TS) / TS;
        for (let r = 0; r < FIELD; r++) {
          const tile = t.tile(c, r)!;
          if (tile.mat !== 'fuelStation' && tile.mat !== 'fuelTank') continue;
          if (tile.mat === 'fuelStation') {
            stations++;
            // It's drawn as what it is, whole.
            expect(tile.art?.kind).toBe('structure');
            if (tile.art?.kind === 'structure') {
              found.add(tile.art.id);
              expect(STRUCTURES[tile.art.id].mat).toBe('fuelStation');
            }
          } else tanks++;
          // Outside the lane, and a row more.
          expect(Math.abs(r + 0.5 - lane), `seed ${seed} (${c},${r}) ${tile.mat}`).toBeGreaterThanOrEqual(TERRAIN_GEN.laneWidth / 2 + CITY.volatileClear);
        }
      }
    }
    expect(found).toEqual(new Set(['gasStation', 'gasholder']));
    expect(stations).toBeGreaterThan(40);
    expect(tanks).toBeGreaterThan(10);
  });

  it('an explosive building goes up when it is knocked down, takes the rest of itself with it, and leaves burning oil', { timeout: 60_000 }, () => {
    const w = createWorld({ seed: 3, frameWidth: 480, fieldRows: FIELD, recipe: urban('temperate') });
    w.encounter.off = true;
    w.behemoth.invulnerable = true;
    w.terrain.ensure(0, LAST * TS);
    // The first filling station or gas holder up the field.
    let at: [number, number] | null = null;
    for (let c = FIRST; c < LAST && !at; c++) for (let r = 0; r < FIELD && !at; r++) if (w.terrain.tile(c, r)!.mat === 'fuelStation') at = [c, r];
    expect(at).not.toBeNull();
    const [c, r] = at!;
    const uid = (w.terrain.tile(c, r)!.art as { uid: number }).uid;
    const whole: [number, number][] = [];
    for (let cc = c - 2; cc <= c + 2; cc++) for (let rr = r - 2; rr <= r + 2; rr++) if ((w.terrain.tile(cc, rr)?.art as { uid?: number } | undefined)?.uid === uid) whole.push([cc, rr]);
    expect(whole).toHaveLength(4);
    w.terrain.damage(c, r, 999, w.events);
    expect(w.terrain.tile(c, r)!.mat).toBe('crater');
    let spilled = 0;
    let burning = 0;
    for (let i = 0; i < 120; i++) {
      stepWorld(w, { ...IDLE_COMMAND, aimX: w.behemoth.x + 200, aimY: w.behemoth.y });
      spilled = Math.max(spilled, w.spills.length);
      burning = Math.max(burning, w.fires.size);
      w.events.length = 0;
    }
    // One tile's blast reaches the other three.
    for (const [cc, rr] of whole) expect(w.terrain.tile(cc, rr)!.mat, `(${cc},${rr})`).toBe('crater');
    expect(spilled).toBeGreaterThan(0);
    expect(burning).toBeGreaterThan(0);
  });

  it('the train\'s gun and howitzer cars stand on some of its rail lines, off the boulevard, and are on the field before their district is in view', { timeout: 60_000 }, () => {
    let cars = 0;
    let across = 0;
    for (let seed = 1; seed <= 24; seed++) {
      const t = city(seed);
      for (let ci = CITY.outskirts + 1; ci < 14; ci++) {
        for (const s of t.parkedCars(ci)) {
          cars++;
          if (s.heading !== 0) across++;
          const col = Math.floor(s.x / TS);
          const row = Math.floor(s.y / TS);
          // On the line (unless a river or a works took it), and clear of the boulevard.
          expect(['rail', 'water', 'shallows', 'bridge', 'lightBridge', 'footbridge', 'factory', 'wall', 'road']).toContain(t.tile(col, row)!.mat);
          expect(Math.abs(row + 0.5 - t.laneY(s.x) / TS)).toBeGreaterThanOrEqual(CITY.boulevard[0] / 2 + 1);
        }
      }
    }
    expect(cars).toBeGreaterThan(8);
    expect(across).toBeGreaterThan(0);
    expect(cars).toBeLessThan(24 * 6);

    // In a battle: they're the train's gun and howitzer cars (SPEC §4.6 "Rail", §16 Q89), standing still, on the field before the frame reaches them; none with no defenders.
    const kinds: string[] = [CITY.standing.gun, CITY.standing.howitzer];
    const battle = (seed: number) => createWorld({ seed, frameWidth: 480, fieldRows: FIELD, recipe: urban('temperate') });
    const seed = Array.from({ length: 40 }, (_, i) => i + 1).find((sd) => {
      const t = battle(sd).terrain;
      t.ensure(0, 6 * CHUNK * TS);
      return [2, 3, 4].some((ci) => t.parkedCars(ci).some((p) => t.tileAt(p.x, p.y)?.mat === 'rail'));
    })!;
    expect(seed).toBeDefined();
    const fight = battle(seed);
    fight.behemoth.invulnerable = true;
    const fielded = new Set<number>();
    for (let i = 0; i < 60 * 45; i++) {
      stepWorld(fight, { ...IDLE_COMMAND, aimX: fight.behemoth.x + 200, aimY: fight.behemoth.y });
      for (const e of fight.enemies) {
        if (!kinds.includes(e.def.id)) continue;
        // First seen ahead of the frame's leading edge, and it never moves.
        if (!fielded.has(e.id)) expect(e.x).toBeGreaterThan(fight.frame.left + 480 - 1);
        fielded.add(e.id);
        expect(e.vx).toBe(0);
        expect(e.train).toBeUndefined();
        expect(fight.terrain.tileAt(e.x, e.y)!.mat).toBe('rail');
      }
      fight.events.length = 0;
    }
    expect(fielded.size).toBeGreaterThan(0);
    const quiet = battle(seed);
    quiet.encounter.off = true;
    quiet.behemoth.invulnerable = true;
    for (let i = 0; i < 60 * 45; i++) {
      stepWorld(quiet, { ...IDLE_COMMAND, aimX: quiet.behemoth.x + 200, aimY: quiet.behemoth.y });
      quiet.events.length = 0;
    }
    expect(quiet.enemies.some((e) => kinds.includes(e.def.id))).toBe(false);
  });

  it('the outskirts are a town, not towers', { timeout: 60_000 }, () => {
    const big = new Set(['tower', 'midrise', 'office', 'stadium', 'capitol']);
    for (const seed of SEEDS) {
      const t = city(seed);
      for (let c = CHUNK; c < (CITY.outskirts + 1) * CHUNK; c++) {
        for (let r = 0; r < FIELD; r++) {
          const art = t.tile(c, r)!.art;
          if (art?.kind === 'structure') expect(big.has(art.id), `seed ${seed}: ${art.id}`).toBe(false);
        }
      }
    }
  });

  it('other approaches keep their scattered towns', { timeout: 60_000 }, () => {
    for (const approach of [null, 'plain', 'forest'] as const) {
      const t = new Terrain(3, FIELD, { biome: 'temperate', approach });
      t.ensure(0, LAST * TS);
      let ground = 0;
      for (let c = FIRST; c < LAST; c++) for (let r = 0; r < FIELD; r++) if (t.tile(c, r)!.mat === 'ground') ground++;
      expect(ground / ((LAST - FIRST) * FIELD)).toBeGreaterThan(0.3);
    }
  });
});

describe('civilian traffic', () => {
  function world(seed = 3, biome: TerrainRecipe['biome'] = 'temperate'): World {
    const w = createWorld({ seed, frameWidth: 480, fieldRows: FIELD, recipe: urban(biome) });
    w.encounter.off = true;
    hush(w);
    w.behemoth.invulnerable = true;
    return w;
  }
  /** Drives up the lane for `seconds`, collecting events. */
  function drive(w: World, seconds: number, each: (w: World) => void = () => {}): SimEvent[] {
    const events: SimEvent[] = [];
    for (let i = 0; i < seconds * 60; i++) {
      const b = w.behemoth;
      const lane = w.terrain.laneY(b.x + 60);
      const cmd: PlayerCommand = { ...IDLE_COMMAND, aimX: b.x + 200, aimY: b.y, steer: lane > b.y + 4 ? 1 : lane < b.y - 4 ? -1 : 0 };
      stepWorld(w, cmd);
      events.push(...w.events);
      each(w);
      // The caller clears a step's events (the scene does, once it has shown them).
      w.events.length = 0;
    }
    return events;
  }

  it('cars pull out ahead of the hull and flee; a car never drives back toward it', { timeout: 60_000 }, () => {
    const w = world();
    let most = 0;
    const seen = new Map<number, { x: number; y: number }>();
    const events = drive(w, 70, () => {
      most = Math.max(most, w.civilians.length);
      for (const c of w.civilians) {
        const was = seen.get(c.id);
        // Never back down the field, and never faster than it can go.
        if (was) {
          expect(c.x).toBeGreaterThanOrEqual(was.x - 1e-6);
          expect(Math.hypot(c.x - was.x, c.y - was.y)).toBeLessThanOrEqual(CIVILIANS.speed / 60 + 1e-6);
        }
        seen.set(c.id, { x: c.x, y: c.y });
      }
    });
    const fled = events.filter((e) => e.type === 'civilian' && e.what === 'flees');
    expect(fled.length).toBeGreaterThan(10);
    expect(seen.size).toBe(fled.length);
    expect(most).toBeGreaterThan(1);
    // Each started ahead of the hull, within sight of it.
    for (const e of fled) if (e.type === 'civilian') expect(e.x).toBeGreaterThan(0);
  });

  it('the car leaves its parking place behind as open road', { timeout: 60_000 }, () => {
    const w = world();
    let left = 0;
    drive(w, 40, () => {
      for (const e of w.events) {
        if (e.type !== 'civilian' || e.what !== 'flees') continue;
        left++;
        const tile = w.terrain.tile(Math.floor(e.x / TS), Math.floor(e.y / TS))!;
        expect(tile.mat).toBe('road');
        expect(tile.state).toBe('intact');
      }
    });
    expect(left).toBeGreaterThan(3);
  });

  it('most get clear off the side of the field; the hull runs some down, at the price of a parked car', { timeout: 60_000 }, () => {
    const w = world();
    w.behemoth.invulnerable = false;
    const gone = new Map<number, { x: number; y: number }>();
    const events = drive(w, 90, () => {
      for (const c of w.civilians) gone.set(c.id, { x: c.x, y: c.y });
    });
    const crushed = events.filter((e) => e.type === 'civilian' && e.what === 'crushed').length;
    // Last seen at the field's edge: it drove off it.
    const away = [...gone.values()].filter((p) => p.y < TS || p.y > (FIELD - 1) * TS).length;
    expect(away).toBeGreaterThan(crushed);
    expect(away).toBeGreaterThan(gone.size * 0.3);
    // A run-down car is a light obstacle.
    const hits = events.filter((e) => e.type === 'collision' && e.obstacle === 'light').length;
    expect(hits).toBeGreaterThanOrEqual(crushed);
  });

  it('is the same every time for the same seed, and nobody drives in a land long dead', { timeout: 60_000 }, () => {
    const run = () => {
      const w = world(5);
      drive(w, 40);
      return { n: w.civilians.length, at: w.civilians.map((c) => [c.x, c.y]), spent: w.civilianSpent.size };
    };
    expect(run()).toEqual(run());
    const dead = world(3, 'wasteland');
    const events = drive(dead, 40);
    expect(events.some((e) => e.type === 'civilian')).toBe(false);
    expect(dead.civilians).toHaveLength(0);
  });

  it('cars flee from towns outside cities too, and the share of drivers is the tuning', { timeout: 60_000 }, () => {
    const w = createWorld({ seed: 3, frameWidth: 480, fieldRows: FIELD, recipe: { biome: 'temperate', approach: null } });
    w.encounter.off = true;
    w.behemoth.invulnerable = true;
    const events = drive(w, 120);
    expect(events.some((e) => e.type === 'civilian' && e.what === 'flees')).toBe(true);
    expect(CIVILIANS.share).toBeGreaterThan(0);
    expect(CIVILIANS.share).toBeLessThanOrEqual(1);
    expect(CIVILIANS.speed).toBeGreaterThan(w.behemoth.chassis.speed.cruise);
    expect(CIVILIANS.speed).toBeLessThan(w.behemoth.chassis.speed.top);
  });
});
