import { afterAll, describe, expect, it } from 'vitest';
import { BIOME_IDS, BIOMES, type BiomeId } from '../../src/content/biomes';
import { CHASSIS, type ChassisId } from '../../src/content/chassis';
import { isWet, MATERIALS, type MaterialId } from '../../src/content/terrain';
import { BEARING, TERRAIN_GEN } from '../../src/content/tuning';
import { dryWreck, tileFrame } from '../../src/render/views/tileFrames';
import { tailX } from '../../src/sim/ai/steer';
import { IDLE_COMMAND, loadMass, treadSets } from '../../src/sim/behemoth';
import { spawnEnemy } from '../../src/sim/enemies';
import type { SimEvent } from '../../src/sim/events';
import { newRun } from '../../src/sim/run';
import { createWorld, stepWorld, type World } from '../../src/sim/world';
import { hush } from './hush';

/**
 * Bridges that fall in a city, part 1 (SPEC §4.6 "Bridges that fall in a city"): the boulevard's
 * girder bridge over a city's river falls and lies fallen as a river battle's road bridge does, in
 * every biome a city is built in. Each rule is pinned on the city's bridge beside a river battle's
 * (an urban one's, as wide, and a plain one's, three rows): one tile shot out drops every row of a
 * span 4 to 7 tiles wide, in one `bridgeCollapse`; a hull over the girder bridge's 400 t brings it
 * down under itself with the tread jolt, and one within crosses with it standing; a vehicle on it
 * is lost over deep water and lives over ground it can drive; the wreck lies on every fallen tile,
 * bank to bank. A city's river is made of the biome's own `river` materials, so in the desert the
 * span falls onto the wadi's dry bed and in the arctic onto bank ice and through the thin ice of the
 * channel into the water beneath; a river battle's river is open water in every biome. Seeds are
 * found, not pinned. `CITY_BRIDGES_TABLE=1` prints the numbers as a table.
 */

const ROWS = 21;
const TS = TERRAIN_GEN.tileSize;
const CHUNK = TERRAIN_GEN.chunkCols;
const LIMIT = MATERIALS.bridge.bearing!.limit;
const WIDTHS = [4, 5, 6, 7];
const LONG = { timeout: 300_000 };

type Where = 'city' | 'urban river battle' | 'river battle';
interface Span {
  where: Where;
  biome: BiomeId;
  seed: number;
  width: number;
  /** The span's tiles, and what each stands over. */
  tiles: { c: number; r: number; under: MaterialId }[];
}

/** A quiet battle: no defenders, the hull's guns off. */
function quiet(w: World): World {
  w.encounter.off = true;
  hush(w);
  return w;
}

/** Every standing girder-bridge tile in a box, checked to be one span (4-connected). */
function spanIn(w: World, c0: number, c1: number, r0: number, r1: number): Span['tiles'] {
  const tiles: Span['tiles'] = [];
  for (let c = c0; c <= c1; c++) {
    for (let r = r0; r <= r1; r++) {
      const t = w.terrain.tile(c, r);
      if (t?.mat === 'bridge' && t.state === 'intact') tiles.push({ c, r, under: t.under! });
    }
  }
  const key = (c: number, r: number) => `${c},${r}`;
  const all = new Set(tiles.map(({ c, r }) => key(c, r)));
  const seen = new Set<string>();
  const queue = tiles.length ? [tiles[0]!] : [];
  while (queue.length) {
    const { c, r } = queue.pop()!;
    if (seen.has(key(c, r)) || !all.has(key(c, r))) continue;
    seen.add(key(c, r));
    queue.push(...[[c + 1, r], [c - 1, r], [c, r + 1], [c, r - 1]].map(([cc, rr]) => ({ c: cc!, r: rr!, under: 'water' as MaterialId })));
  }
  expect(seen.size, 'one span').toBe(tiles.length);
  return tiles;
}

/** A city battle whose river has a boulevard bridge `width` rows wide: the first seed and chunk with one. */
function city(biome: BiomeId, width: number, behemoth?: ChassisId): { w: World; span: Span } {
  for (let seed = 1; seed <= 80; seed++) {
    for (let ci = 2; ci <= 6; ci++) {
      const w = quiet(createWorld({ seed, frameWidth: 324, fieldRows: ROWS, recipe: { biome, approach: 'urban' }, ...(behemoth ? { behemoth: newRun(seed, behemoth).behemoth } : {}) }));
      w.terrain.ensure(0, (ci + 3) * CHUNK * TS);
      const rv = w.terrain.riversNear(ci * CHUNK * TS, (ci + 1) * CHUNK * TS - 1).find((x) => Math.floor(x.col / CHUNK) === ci);
      if (!rv?.bridge) continue;
      const col = Math.floor(rv.col);
      const tiles = spanIn(w, col - 14, col + 14, 0, ROWS - 1);
      if (new Set(tiles.map((t) => t.r)).size !== width) continue;
      return { w, span: { where: 'city', biome, seed, width, tiles } };
    }
  }
  throw new Error(`no ${biome} city with a bridge ${width} wide`);
}

/** A river battle (urban or plain) with a girder road bridge `width` rows wide at one of its crossovers. */
function battle(biome: BiomeId, urban: boolean, width: number, behemoth?: ChassisId): { w: World; span: Span } {
  for (let seed = 1; seed <= 80; seed++) {
    const w = quiet(createWorld({ seed, frameWidth: 324, fieldRows: ROWS, recipe: { biome, approach: urban ? 'urban' : null }, river: 'on', ...(behemoth ? { behemoth: newRun(seed, behemoth).behemoth } : {}) }));
    const k = w.terrain.waterway()!.crossovers.find((x) => x.bridge.mat === 'bridge' && x.bridge.rows[1] - x.bridge.rows[0] === width);
    if (!k) continue;
    w.terrain.ensure(0, (k.col + 3 * CHUNK) * TS);
    const tiles = spanIn(w, Math.floor(k.col) - 10, Math.floor(k.col) + 10, 0, ROWS - 1);
    return { w, span: { where: urban ? 'urban river battle' : 'river battle', biome, seed, width, tiles } };
  }
  throw new Error(`no ${biome} river battle with a girder bridge ${width} wide`);
}

/** What a span's tile is once it has fallen: what it stood over, but thin ice, which it goes through into the water. */
const fallenTo = (under: MaterialId): MaterialId => (under === 'thinIce' ? 'water' : under);

/** The wreck drawn on a fallen tile: in the water its own frame, on dry or frozen ground a wreck laid over the ground's frame. */
function wreckOn(w: World, c: number, r: number): string | null {
  const t = w.terrain.tile(c, r)!;
  const frame = tileFrame(t, 0);
  const dry = dryWreck(t);
  if (/^sunk_slab[0-3]$/.test(frame)) return dry === null ? frame : null;
  return dry !== null && /^dry_slab[0-3]$/.test(dry) ? dry : null;
}

/** The numbers the table prints: by biome, rule, and where. */
const TABLE: { biome: BiomeId; rule: string; where: Where; value: string }[] = [];
const note = (biome: BiomeId, rule: string, where: Where, value: string) => TABLE.push({ biome, rule, where, value });

afterAll(() => {
  if (!(globalThis as { process?: { env: Record<string, string | undefined> } }).process?.env.CITY_BRIDGES_TABLE) return;
  const wheres: Where[] = ['city', 'urban river battle', 'river battle'];
  const rules = [...new Set(TABLE.map((t) => t.rule))];
  const lines = [['biome', 'rule', ...wheres].join(' | ')];
  for (const biome of BIOME_IDS) {
    for (const rule of rules) {
      const cells = wheres.map((where) => TABLE.filter((t) => t.biome === biome && t.rule === rule && t.where === where).map((t) => t.value).join('; ') || '-');
      if (cells.some((c) => c !== '-')) lines.push([biome, rule, ...cells].join(' | '));
    }
  }
  console.log(`\n${lines.join('\n')}\n`);
});

describe("the boulevard's bridge over a city's river, beside a river battle's road bridge", () => {
  it("each is one girder span, 400 t and 120 hit points a tile, the boulevard's width (4 to 7 rows) in a city and an urban river battle, three rows in a plain one, over the biome's own river", LONG, () => {
    for (const biome of BIOME_IDS) {
      for (const width of WIDTHS) {
        for (const { span } of [city(biome, width), battle(biome, true, width)]) {
          expect(span.tiles.length, `${biome} ${span.where} ${width}`).toBeGreaterThanOrEqual(width * 3);
          expect(new Set(span.tiles.map((t) => t.r)).size, `${biome} ${span.where} ${width}`).toBe(width);
          // A city's river is the biome's own; a river battle's is open water, the arctic's banks ice.
          const own = span.where === 'city' ? [BIOMES[biome].river.shallows, BIOMES[biome].river.channel] : [BIOMES[biome].waterway.bank, BIOMES[biome].waterway.channel];
          for (const t of span.tiles) expect(own, `${biome} ${span.where}`).toContain(t.under);
          note(biome, 'span (rows: tiles, over)', span.where, `${width}: ${span.tiles.length}, ${[...new Set(span.tiles.map((t) => t.under))].join('+')}`);
        }
      }
      const { span } = battle(biome, false, TERRAIN_GEN.bridgeWidth);
      expect(new Set(span.tiles.map((t) => t.r)).size).toBe(TERRAIN_GEN.bridgeWidth);
      note(biome, 'span (rows: tiles, over)', span.where, `${TERRAIN_GEN.bridgeWidth}: ${span.tiles.length}, ${[...new Set(span.tiles.map((t) => t.under))].join('+')}`);
    }
    expect(MATERIALS.bridge.maxHp).toBe(120);
    expect(LIMIT).toBe(400);
  });

  it('one tile shot out brings every row of the span down in one collapse, its wreck on every fallen tile bank to bank: in the water, or lying on a wadi or bank ice, or through thin ice into the water; no splash only where none of it fell into water', LONG, () => {
    for (const biome of BIOME_IDS) {
      const spans = [...WIDTHS.flatMap((width) => [city(biome, width), battle(biome, true, width)]), battle(biome, false, TERRAIN_GEN.bridgeWidth)];
      for (const { w, span } of spans) {
        const name = `${biome} ${span.where} ${span.width} wide (seed ${span.seed})`;
        const events: SimEvent[] = [];
        const shot = span.tiles[Math.floor(span.tiles.length / 2)]!;
        w.terrain.damage(shot.c, shot.r, MATERIALS.bridge.maxHp, events);
        const collapses = events.filter((e) => e.type === 'bridgeCollapse');
        expect(collapses, name).toHaveLength(1);
        const ev = collapses[0]!;
        expect(ev.tiles, name).toBe(span.tiles.length);
        expect(ev.mat, name).toBe('bridge');
        let wrecks = 0;
        for (const { c, r, under } of span.tiles) {
          const t = w.terrain.tile(c, r)!;
          expect(t.mat, `${name} ${c},${r}`).toBe(fallenTo(under));
          expect(t.sunk, `${name} ${c},${r}`).toBe('bridge');
          if (wreckOn(w, c, r)) wrecks++;
          // A wreck on the dry bed or the ice lies over that ground's own frame.
          if (!isWet(t.mat)) expect(tileFrame(t, 0), name).toMatch(t.mat === 'wadi' ? /^wadi[01]$/ : /^ice[01]$/);
        }
        expect(wrecks, name).toBe(span.tiles.length);
        // Dry only where nothing fell into water; absent (the event as it ever was) on any fall into water.
        const dry = span.tiles.every(({ under }) => !isWet(fallenTo(under)));
        expect('dry' in ev, name).toBe(dry);
        if (dry) expect(ev.dry, name).toBe(true);
        expect(dry, name).toBe(span.where === 'city' && biome === 'desert');
        note(biome, 'shot out: rows down, tiles, collapses, wrecks', span.where, `${span.width}: ${new Set(span.tiles.map((t) => t.r)).size}, ${ev.tiles}, ${collapses.length}, ${wrecks}${dry ? ' dry' : ''}`);
      }
    }
  });

  it('in the arctic the channel goes through its thin ice into open water with the wreck in it, and the bank ice keeps its wreck lying on it; in the desert the whole wreck lies on the wadi', LONG, () => {
    for (const width of WIDTHS) {
      const arctic = city('arctic', width);
      const events: SimEvent[] = [];
      arctic.w.terrain.damage(arctic.span.tiles[0]!.c, arctic.span.tiles[0]!.r, 1000, events);
      const ice = arctic.span.tiles.filter((t) => t.under === 'ice');
      const thin = arctic.span.tiles.filter((t) => t.under === 'thinIce');
      expect(ice.length).toBeGreaterThan(0);
      expect(thin.length).toBeGreaterThan(0);
      for (const { c, r } of thin) {
        const t = arctic.w.terrain.tile(c, r)!;
        expect(t.mat).toBe('water');
        expect(tileFrame(t, 0)).toMatch(/^sunk_slab[0-3]$/);
      }
      for (const { c, r } of ice) expect(dryWreck(arctic.w.terrain.tile(c, r)!)).toMatch(/^dry_slab[0-3]$/);
      // The span's own tiles changed and pushed one `tileChanged` each, as any fall does; nothing else.
      expect(events.filter((e) => e.type === 'tileChanged')).toHaveLength(arctic.span.tiles.length);
      const desert = city('desert', width);
      desert.w.terrain.damage(desert.span.tiles[0]!.c, desert.span.tiles[0]!.r, 1000, []);
      for (const { c, r } of desert.span.tiles) {
        expect(desert.w.terrain.tile(c, r)!.mat).toBe('wadi');
        expect(dryWreck(desert.w.terrain.tile(c, r)!)).toMatch(/^dry_slab[0-3]$/);
      }
      // A heavy shell on the wadi under the wreck leaves it lying there, where open wadi would be cratered.
      const { c, r } = desert.span.tiles[0]!;
      desert.w.terrain.damage(c, r, 1000, []);
      expect(desert.w.terrain.tile(c, r)!.mat).toBe('wadi');
      expect(desert.w.terrain.tile(c, r)!.sunk).toBe('bridge');
    }
  });

  it('a tank on the span is lost with it over deep water and lives over ground it can drive (a bank, a wadi, ice), in a city and a river battle alike', LONG, () => {
    for (const biome of BIOME_IDS) {
      for (const { w, span } of [...WIDTHS.flatMap((width) => [city(biome, width), battle(biome, true, width)]), battle(biome, false, TERRAIN_GEN.bridgeWidth)]) {
        const name = `${biome} ${span.where} ${span.width} wide (seed ${span.seed})`;
        // One over each kind of ground the span stands over.
        const placed = [...new Set(span.tiles.map((t) => t.under))].map((under) => {
          const { c, r } = span.tiles.find((t) => t.under === under)!;
          const tank = spawnEnemy(w, 'lightTank', (c + 0.5) * TS, (r + 0.5) * TS);
          tank.def = { ...tank.def, fireRange: 0, maxSpeed: 0 };
          return { tank, under };
        });
        w.terrain.damage(span.tiles[0]!.c, span.tiles[0]!.r, 1000, w.events);
        stepWorld(w, { ...IDLE_COMMAND, aimX: w.behemoth.x + 200, aimY: w.behemoth.y });
        for (const { tank, under } of placed) {
          expect(tank.alive, `${name}: over ${under}`).toBe(fallenTo(under) !== 'water');
          note(biome, 'tank on it, by ground under', span.where, `${under} ${tank.alive ? 'lives' : 'lost'}`);
        }
      }
    }
  });

  it("a hull over the girder bridge's 400 t brings it down under itself with the tread jolt, and one within it crosses with it standing: every stock hull, and a Class II loaded to the limit and one ton past it", LONG, () => {
    /** The hull driven on the lane from just short of the span until its tail is past it: whether it fell, and what the treads lost in the step it did. */
    const cross = (w: World, span: Span): { fell: boolean; jolt: number; collapses: number } => {
      const b = w.behemoth;
      const c0 = Math.min(...span.tiles.map((t) => t.c));
      const c1 = Math.max(...span.tiles.map((t) => t.c));
      b.x = c0 * TS - TS - b.chassis.length / 2;
      b.y = w.terrain.laneY(b.x);
      let jolt = 0;
      let collapses = 0;
      for (let i = 0; i < 60 * 30 && tailX(b) <= (c1 + 1) * TS; i++) {
        const lane = w.terrain.laneY(b.x + 3 * TS);
        const before = treadSets(b).reduce((n, t) => n + t.integrity.hp, 0);
        w.events.length = 0;
        stepWorld(w, { ...IDLE_COMMAND, steer: Math.abs(lane - b.y) < 3 ? 0 : lane > b.y ? 1 : -1, aimX: b.x + 200, aimY: b.y });
        const n = w.events.filter((e) => e.type === 'bridgeCollapse').length;
        if (n) jolt = before - treadSets(b).reduce((s, t) => s + t.integrity.hp, 0);
        collapses += n;
      }
      expect(tailX(b), `${span.biome} ${span.where}: the hull got past the span`).toBeGreaterThan((c1 + 1) * TS);
      return { fell: span.tiles.every(({ c, r }) => w.terrain.tile(c, r)!.mat !== 'bridge'), jolt, collapses };
    };
    /** Loads a hull to `mass` tons on its first weapon. */
    const load = (w: World, mass: number) => {
      const h = w.behemoth.hardpoints.find((hp) => hp.weapon && hp.slot.position !== 'trailer' && hp.slot.position !== 'deck')!;
      h.weapon = { ...h.weapon!, mass: (h.weapon!.mass ?? 0) + mass - loadMass(w.behemoth) };
      expect(loadMass(w.behemoth)).toBe(mass);
    };
    const makers = (biome: BiomeId, chassis?: ChassisId) => [() => city(biome, WIDTHS[0]!, chassis), () => battle(biome, true, WIDTHS[0]!, chassis), () => battle(biome, false, TERRAIN_GEN.bridgeWidth, chassis)];
    for (const biome of BIOME_IDS) {
      const jolts = new Map<string, number[]>();
      for (const chassis of Object.keys(CHASSIS) as ChassisId[]) {
        for (const make of makers(biome, chassis)) {
          const { w, span } = make();
          const mass = loadMass(w.behemoth);
          const got = cross(w, span);
          const name = `${biome} ${span.where}: a stock ${chassis}, ${mass} t`;
          expect(got.fell, name).toBe(mass > LIMIT);
          expect(got.collapses, name).toBe(mass > LIMIT ? 1 : 0);
          if (got.fell) {
            expect(got.jolt, name).toBeCloseTo(BEARING.collapseTreads, 6);
            (jolts.get(chassis) ?? jolts.set(chassis, []).get(chassis)!).push(got.jolt);
          }
          note(biome, `stock ${chassis} (${mass} t)`, span.where, got.fell ? `falls, jolt ${got.jolt}` : 'crosses, standing');
        }
      }
      for (const make of makers(biome)) {
        for (const mass of [LIMIT, LIMIT + 1]) {
          const { w, span } = make();
          load(w, mass);
          const got = cross(w, span);
          expect(got.fell, `${biome} ${span.where}: a Class II at ${mass} t`).toBe(mass > LIMIT);
          if (got.fell) expect(got.jolt).toBeCloseTo(BEARING.collapseTreads, 6);
          note(biome, `Class II loaded to ${mass} t`, span.where, got.fell ? `falls, jolt ${got.jolt}` : 'crosses, standing');
        }
      }
    }
  });
});
