import { describe, expect, it } from 'vitest';
import { BIOME_IDS, type BiomeId } from '../../src/content/biomes';
import { DOCTRINES } from '../../src/content/doctrines';
import { ENEMIES } from '../../src/content/enemies';
import { MODES, type BattleModeId } from '../../src/content/modes';
import { isWet } from '../../src/content/terrain';
import { ENCOUNTER, FAR_BANK, TERRAIN_GEN } from '../../src/content/tuning';
import { bankAt, farBankMost } from '../../src/sim/banks';
import { IDLE_COMMAND } from '../../src/sim/behemoth';
import { encounterMix, planDefenders, type DefenderPost } from '../../src/sim/encounter';
import type { Enemy } from '../../src/sim/entities';
import { frameRight } from '../../src/sim/frame';
import { createWorld, stepWorld, type World } from '../../src/sim/world';

/**
 * Guns on the far bank (SPEC §W4, section 4 of §W7; sim/banks.ts, `FAR_BANK`): a river battle's
 * defenders dig field batteries in across the water, bought from its threat by a share of their own out
 * of what its posts would buy, made opposite a post out of view ahead, on the far bank's dry open ground
 * facing the river, never in a crossover's run, never two close together, with no guard or radar.
 * `?farbank=N` sets the number. Whole river battles over seeds and biomes, no layout pinned.
 */

const TS = TERRAIN_GEN.tileSize;
const ROWS = 21;
const LONG = { timeout: 240_000 };
const GUN = ENEMIES[FAR_BANK.unit];

function battle(seed: number, biome: BiomeId, extra: Partial<Parameters<typeof createWorld>[0]> = {}): World {
  return createWorld({ seed, frameWidth: 324, fieldRows: ROWS, recipe: { biome, approach: null }, river: 'on', ...extra });
}

const due = (w: World) => w.encounter.posts.reduce((n, p) => n + (p.farBank ?? 0), 0);

/** A battle driven on its lane to the extraction line, every gun made on the far bank followed as it was made, and every unit made beside it. */
interface Gun {
  e: Enemy;
  x: number;
  y: number;
  /** The view's leading edge as it was made. */
  ahead: number;
  /** The other field batteries alive then. */
  others: Enemy[];
  /** What it stood on: on the river's water, on wet ground, on ground that stops shots (a building). */
  river: boolean;
  wet: boolean;
  blocks: boolean;
}

function play(w: World): { guns: Gun[]; made: { e: Enemy; bank: ReturnType<typeof bankAt> }[] } {
  w.behemoth.invulnerable = true;
  const t = w.terrain;
  const guns: Gun[] = [];
  const made: { e: Enemy; bank: ReturnType<typeof bankAt> }[] = [];
  const seen = new Set<number>();
  for (let i = 0; i < 60 * 200 && w.extractedAt === null; i++) {
    const b = w.behemoth;
    const lane = w.terrain.laneY(b.x + 3 * TS);
    stepWorld(w, { ...IDLE_COMMAND, throttle: 1, steer: Math.abs(lane - b.y) < 3 ? 0 : lane > b.y ? 1 : -1, aimX: b.x + 200, aimY: b.y });
    for (const e of w.enemies) {
      if (seen.has(e.id)) continue;
      seen.add(e.id);
      made.push({ e, bank: bankAt(t, e.x, e.y) });
      if (e.def.id !== GUN.id || bankAt(t, e.x, e.y) !== 'far') continue;
      const c = Math.floor(e.x / TS);
      const r = Math.floor(e.y / TS);
      const others = w.enemies.filter((o) => o !== e && o.alive && o.def.id === GUN.id);
      guns.push({ e, x: e.x, y: e.y, ahead: frameRight(w.frame), others, river: t.waterwayColumn(c)![r] !== 0, wet: isWet(t.tile(c, r)!.mat), blocks: t.blocksShot(c, r) });
    }
  }
  return { guns, made };
}

describe('how many (`farBankMost`, `FAR_BANK.share`)', () => {
  it('about one at the opening threat, sometimes two; three or four at three times it', () => {
    const at = (threat: number) => Array.from({ length: 400 }, (_, seed) => farBankMost(seed, threat));
    const low = at(ENCOUNTER.baseThreat);
    expect(new Set(low)).toEqual(new Set([1, 2]));
    const twos = low.filter((n) => n === 2).length / low.length;
    expect(twos).toBeGreaterThan(0.06);
    expect(twos).toBeLessThan(0.2);
    expect(new Set(at(3 * ENCOUNTER.baseThreat))).toEqual(new Set([3, 4]));
  });

  it("each is bought by a post, spread along the field, out of that post's share", () => {
    const forces = { threat: 7, mix: encounterMix('combined', 'temperate', null), postScale: 1, waveScale: 1 };
    const spent = (posts: DefenderPost[]) => posts.reduce((t, p) => t + p.units.reduce((s, id) => s + ENEMIES[id].threat, 0), 0);
    let without = 0;
    let withGuns = 0;
    for (let seed = 1; seed <= 100; seed++) {
      const plain = planDefenders(seed, forces, 100, 5172);
      const banked = planDefenders(seed, { ...forces, farBank: 2 }, 100, 5172);
      expect(plain.some((p) => 'farBank' in p)).toBe(false);
      expect(banked.reduce((n, p) => n + (p.farBank ?? 0), 0), `seed ${seed}`).toBe(2);
      // Not both at one end of the field.
      const at = banked.filter((p) => p.farBank).map((p) => p.x);
      expect(at[at.length - 1]! - at[0]!, `seed ${seed}`).toBeGreaterThan(1000);
      without += spent(plain);
      withGuns += spent(banked);
    }
    // The posts buy about the guns' price less of everything else.
    const less = (without - withGuns) / 100;
    expect(less).toBeGreaterThan(2);
    expect(less).toBeLessThan(6);
  });
});

describe('where they stand', () => {
  it("on the far bank's dry open ground, out of view when made, clear of a crossover, apart, facing the river, alone", LONG, () => {
    let total = 0;
    for (const biome of BIOME_IDS) {
      for (const threat of [7, 21]) {
        for (const seed of [1, 2, 3]) {
          const name = `${biome} seed ${seed} threat ${threat}`;
          const w = battle(seed, biome, { threat });
          const want = due(w);
          const { guns, made } = play(w);
          const t = w.terrain;
          expect(guns.length, name).toBe(want);
          for (const g of guns) {
            const c = Math.floor(g.x / TS);
            expect([g.river, g.wet, g.blocks], name).toEqual([false, false, false]);
            expect(g.x, `${name}: made in view`).toBeGreaterThan(g.ahead);
            for (const k of t.waterway()!.crossovers) expect(Math.abs(c + 0.5 - k.col), `${name}: by a crossover`).toBeGreaterThanOrEqual(FAR_BANK.clear);
            for (const o of g.others) expect(Math.hypot(o.x - g.x, o.y - g.y), name).toBeGreaterThanOrEqual(FAR_BANK.apart);
            // Its front toward the river: across the field, toward the land side.
            expect(Math.sin(g.e.heading) * -t.waterwaySideAt(g.x), name).toBeCloseTo(1);
          }
          // No guard, no radar, no jeep with them: none made anywhere but on the land side.
          expect(made.filter((m) => ['gunTruck', 'mobileRadar', 'commandJeep'].includes(m.e.def.id) && m.bank !== 'land').map((m) => m.e.def.id), name).toEqual([]);
          total += guns.length;
        }
      }
    }
    expect(total).toBeGreaterThan(50);
  });
});

describe('`?farbank=N` (`WorldOptions.farBank`)', () => {
  it('0 gives none; N gives N where the far bank has room; absent gives what the threat buys', LONG, () => {
    for (const biome of BIOME_IDS) {
      const seed = 2;
      const none = battle(seed, biome, { farBank: 0 });
      expect(due(none), biome).toBe(0);
      expect(play(none).guns, biome).toEqual([]);
      for (const n of [3, 8]) {
        const w = battle(seed, biome, { farBank: n });
        expect(due(w), biome).toBe(n);
        expect(play(w).guns.length, `${biome} ${n}`).toBe(n);
      }
      expect(due(battle(seed, biome, { threat: 14 })), biome).toBe(farBankMost(seed, 14));
    }
  });

  it('works with posts that buy nothing else (a mix of troops in regiments, so no boats either)', () => {
    const w = battle(3, 'temperate', { farBank: 3, mix: { infantryRegiment: 1 } });
    expect(due(w)).toBe(3);
    const { guns, made } = play(w);
    expect(guns.length).toBe(3);
    expect(made.filter((m) => m.e.def.boat)).toEqual([]);
  });

  it('on a battle without a river: none, and the battle is what it is without it, in every mode', () => {
    for (const mode of Object.keys(MODES) as BattleModeId[]) {
      for (const seed of [1, 2]) {
        const opts = { seed, frameWidth: 324, fieldRows: ROWS, recipe: { biome: 'temperate' as const, approach: null }, mix: DOCTRINES.combined.mix, objective: { mode, strength: 'normal' as const } };
        const plain = createWorld(opts);
        const asked = createWorld({ ...opts, farBank: 5 });
        expect(asked.encounter.posts, mode).toEqual(plain.encounter.posts);
        expect(asked.mix, mode).toEqual(plain.mix);
        expect(asked.encounter.posts.some((p) => 'farBank' in p), mode).toBe(false);
      }
    }
    // Nor a plain Assault with no river asked for.
    expect(due(createWorld({ seed: 1, frameWidth: 324, fieldRows: ROWS, farBank: 5 }))).toBe(0);
  });
});
