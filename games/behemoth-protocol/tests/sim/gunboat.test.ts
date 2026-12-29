import { describe, expect, it } from 'vitest';
import type { HoldStretchDef } from '../../src/content/behaviors';
import { BIOME_IDS, type BiomeId } from '../../src/content/biomes';
import { CHASSIS, type ChassisId } from '../../src/content/chassis';
import { ENEMIES, type EnemyId } from '../../src/content/enemies';
import { MODES, type BattleModeId } from '../../src/content/modes';
import { RECOGNITION } from '../../src/content/recognition';
import { blocksChannel, MATERIALS, type MaterialId } from '../../src/content/terrain';
import { BOATS, ENCOUNTER, TERRAIN_GEN } from '../../src/content/tuning';
import { WEAPONS } from '../../src/content/weapons';
import { IDLE_COMMAND, hullBox } from '../../src/sim/behemoth';
import { boatSpeed, crossoversPast, postedMost, riverRun, stretchAt, waveMix, wreckShut } from '../../src/sim/boat';
import { resolveBehemothCollisions } from '../../src/sim/collision';
import { devDropSpan, devSpawn } from '../../src/sim/dev';
import { planDefenders } from '../../src/sim/encounter';
import { destroyEnemy, spawnEnemy } from '../../src/sim/enemies';
import type { Enemy } from '../../src/sim/entities';
import type { KillCause, SimEvent } from '../../src/sim/events';
import { frameRight, inFrame } from '../../src/sim/frame';
import { SIM_DT } from '../../src/sim/loop';
import { circleIntersectsBox, toBox } from '../../src/sim/math';
import { newRun } from '../../src/sim/run';
import { feet } from '../../src/sim/strider';
import { createWorld, stepWorld, type World } from '../../src/sim/world';

/**
 * The gunboat (SPEC §W4; content/enemies.ts, `holdStretch` in sim/ai/holdStretch.ts, the boat kind
 * in sim/boat.ts): a heavy boat of deep draft that waits in a stretch of the river's deep water
 * ahead, is met there, fires into the flank that faces the river, follows the hull down the river
 * over the fords and shoals at half its speed, and is left behind. Where it is made and how many (a
 * river battle's posts only, out of view, never in a stretch that holds one), that it never leaves
 * the water nor goes back up the river, its speed on deep water and on shallows, its fire's arcs, how
 * a hull that wades out to it meets it, how it sinks or is wrecked, and the dev spawn. Whole river
 * Assaults over seeds and biomes, no layout pinned. A span fallen into the river is
 * tests/sim/fallenSpan.test.ts; here only the gunboat held at one.
 */

const TS = TERRAIN_GEN.tileSize;
const ROWS = 21;
const BOAT = ENEMIES.gunboat;
const HOLD = BOAT.behavior as HoldStretchDef;
const HULLS = Object.keys(CHASSIS) as ChassisId[];
const LONG = { timeout: 240_000 };
/** Degrees off the hull's bow at which the gunboat opens fire: a flank's arc begins at 45. */
const ABAFT = BOAT.boat!.abaft!;

/** A river Assault as the game makes it, its hull not to be hurt. */
function river(seed: number, biome: BiomeId, extra: Partial<Parameters<typeof createWorld>[0]> = {}): World {
  const w = createWorld({ seed, frameWidth: 324, fieldRows: ROWS, recipe: { biome, approach: null }, river: 'on', ...extra });
  w.behemoth.invulnerable = true;
  return w;
}

/** The hull kept on the lane: over the bridges, never into the river. */
function drive(w: World, throttle: -1 | 0 | 1 = 0): void {
  const b = w.behemoth;
  const lane = w.terrain.laneY(b.x + 3 * TS);
  stepWorld(w, { ...IDLE_COMMAND, throttle, steer: Math.abs(lane - b.y) < 3 ? 0 : lane > b.y ? 1 : -1, aimX: b.x + 200, aimY: b.y });
}

const col = (x: number) => Math.floor(x / TS);
/**
 * What a unit may go over its top speed for a step, as a share of a boat's speed: one sliding along a
 * bank, its way ahead shut, swerves by a step of its acceleration after its speed is capped (the common
 * move, `moveEnemy`), on deep water and shallows alike.
 */
const slide = (w: World, e: Enemy) => (e.def.accel * SIM_DT) / boatSpeed(w, e);
const bow = (w: World) => w.behemoth.x + w.behemoth.chassis.length / 2;
/** How far off the hull's bow a unit bears, in degrees. */
const bearing = (w: World, e: Enemy) => {
  const to = Math.atan2(e.y - w.behemoth.y, e.x - w.behemoth.x) - w.behemoth.heading;
  return (Math.abs(Math.atan2(Math.sin(to), Math.cos(to))) * 180) / Math.PI;
};
const waterSide = (w: World) => (w.terrain.waterwaySideAt(w.behemoth.x) < 0 ? 'left' : 'right');

/** One gunboat's life in a battle played through. */
interface Life {
  name: string;
  /** The stretch of deep water it was made in, by tile column, and the one it is in now (or was in last, on a bar). */
  stretch: [number, number];
  at: [number, number];
  /** The seconds each bar it went over took (from its first step off its stretch to its first in the next), and when it went onto the bar it is on. */
  bars: number[];
  barFrom: number | null;
  /** The fastest it went from one step to the next on shallows, and on deep water, as a share of its speed (`boatSpeed`), and what one step's swerve adds to that share (`slide`). */
  fastOnBar: number;
  fastOnDeep: number;
  slide: number;
  /** Where it was made, and how far ahead of the bow that was. */
  madeAt: number;
  ahead: number;
  /** Where it was when it first came into view, against the hull's middle then (null: never seen). */
  met: number | null;
  /** The furthest along the river it ever was, and where the hull was when it was last in the battle. */
  furthest: number;
  hullAtLast: number;
  /** Whether it was still alive when it left the battle (dropped astern), or the battle ended first. */
  dropped: boolean;
}

interface Played {
  name: string;
  lives: Life[];
  /** Hits on the hull by arc: the side toward the river, the bow, the rear, the far side or the top. */
  hits: { side: number; front: number; rear: number; far: number };
  /** The most gunboats alive at once, and the most the battle's posts may field. */
  most: number;
  allowed: number;
  extracted: boolean;
}

/**
 * A river Assault played through at cruise on the lane, every gunboat in it followed. Throws on a
 * gunboat made anywhere but on deep water out of view in a stretch the hull has not reached and
 * that holds no other; on one ever off the water, a tile up the river from the furthest it has been,
 * or up the river from the head of the stretch it was made in; and on one with a patrol boat's
 * memory. `quiet`: the hull's own guns and point defence are off, so every shell fired lands.
 */
function play(seed: number, biome: BiomeId, extra: Partial<Parameters<typeof createWorld>[0]> = {}, quiet = false): Played {
  const name = `${biome} seed ${seed}`;
  const w = river(seed, biome, extra);
  if (quiet) w.behemoth.autoEnabled.fill(false);
  const t = w.terrain;
  const lives = new Map<number, Life & { e: Enemy }>();
  const hits = { side: 0, front: 0, rear: 0, far: 0 };
  let most = 0;
  for (let i = 0; i < 60 * 260 && w.extractedAt === null; i++) {
    const was = new Map(w.enemies.map((e) => [e, { x: e.x, y: e.y, pace: t.speedAt(e.x, e.y, 'deepDraft') }]));
    drive(w);
    const b = w.behemoth;
    for (const ev of w.events) {
      if (ev.type !== 'behemothHit') continue;
      hits[ev.arc === waterSide(w) ? 'side' : ev.arc.startsWith('front') ? 'front' : ev.arc === 'rear' ? 'rear' : 'far']++;
    }
    w.events.length = 0;
    let now = 0;
    for (const e of w.enemies) {
      if (e.def.id !== 'gunboat' || !e.alive) continue;
      now++;
      const at = `${name}: a gunboat at column ${col(e.x)} row ${col(e.y)}`;
      const pace = t.speedAt(e.x, e.y, 'deepDraft');
      if (pace <= 0) throw new Error(`${at} is on ${t.tileAt(e.x, e.y)?.mat}`);
      if ('boat' in e.ai) throw new Error(`${at} has a patrol boat's memory`);
      const s = stretchAt(t, col(e.x));
      let life = lives.get(e.id);
      if (!life) {
        if (pace !== 1 || (t.tileAt(e.x, e.y)!.under ?? t.tileAt(e.x, e.y)!.mat) !== 'water') throw new Error(`${at} was made on ${t.tileAt(e.x, e.y)?.mat}`);
        if (!s) throw new Error(`${at} was made in no stretch of deep water`);
        if (inFrame(w.frame, e) || e.x <= frameRight(w.frame)) throw new Error(`${at} was made in view`);
        if (s[0] <= col(bow(w))) throw new Error(`${at} was made in a stretch the hull had reached (from column ${s[0]}, the bow at ${col(bow(w))})`);
        for (const o of lives.values()) if (o.e.alive && w.enemies.includes(o.e) && stretchAt(t, col(o.e.x))?.[0] === s[0]) throw new Error(`${at} was made in a stretch that held another`);
        life = { e, name, stretch: s, at: s, bars: [], barFrom: null, fastOnBar: 0, fastOnDeep: 0, slide: slide(w, e), madeAt: e.x, ahead: e.x - bow(w), met: null, furthest: e.x, hullAtLast: b.x, dropped: false };
        lives.set(e.id, life);
      }
      if (col(e.x) < life.stretch[0]) throw new Error(`${at} is up the river from the head of the stretch it was made in (${life.stretch.join(' to ')})`);
      if (e.x < life.furthest - TS) throw new Error(`${at} has gone back up the river from ${(life.furthest / TS).toFixed(1)}`);
      // Over a bar and into the next stretch down the river: how long the bar took.
      const time = i * SIM_DT;
      if (!s) life.barFrom ??= time;
      else {
        if (s[0] > life.at[1] && life.barFrom !== null) life.bars.push(time - life.barFrom);
        life.at = s;
        life.barFrom = null;
      }
      const from = was.get(e);
      if (from) {
        const share = Math.hypot(e.x - from.x, e.y - from.y) / SIM_DT / boatSpeed(w, e);
        if (from.pace < 1 && pace < 1) life.fastOnBar = Math.max(life.fastOnBar, share);
        if (from.pace === 1 && pace === 1) life.fastOnDeep = Math.max(life.fastOnDeep, share);
      }
      if (life.met === null && inFrame(w.frame, e)) life.met = e.x - b.x;
      life.furthest = Math.max(life.furthest, e.x);
      life.hullAtLast = b.x;
    }
    most = Math.max(most, now);
    for (const life of lives.values()) if (life.e.alive && !w.enemies.includes(life.e)) life.dropped = true;
  }
  return { name, lives: [...lives.values()], hits, most, allowed: postedMost(seed, 'gunboat', extra.threat ?? ENCOUNTER.baseThreat), extracted: w.extractedAt !== null };
}

/** River Assaults with their own defenders: three seeds a biome at the opening threat, and one at three times it. Played once. */
let own: Played[] | null = null;
const battles = () => (own ??= BIOME_IDS.flatMap((biome) => [...[1, 2, 3].map((seed) => play(seed, biome)), play(4, biome, { threat: 3 * ENCOUNTER.baseThreat })]));
/** River Assaults whose mix is the gunboat alone, the hull's guns quiet: four seeds a biome. Played once. */
let alone: Played[] | null = null;
const passes = () => (alone ??= BIOME_IDS.flatMap((biome) => [1, 2, 3, 4].map((seed) => play(seed, biome, { mix: { gunboat: 1 } }, true))));

describe('the gunboat: the unit', () => {
  it('is a heavy boat of deep draft, a medium obstacle, armored and armed as a heavy tank, that does not dodge and comes by water', () => {
    const tank = ENEMIES.heavyTank;
    expect(BOAT.name).toBe('Gunboat');
    expect([BOAT.targetClass, BOAT.obstacle, BOAT.radius]).toEqual(['heavy', 'medium', 10]);
    expect([BOAT.mobility, BOAT.boat!.draft, BOAT.spawn]).toEqual(['deepDraft', 'deep', 'water']);
    expect(BOAT.facing).toEqual(tank.facing);
    expect(BOAT.weapon).toBe(tank.weapon);
    expect(WEAPONS[BOAT.weapon!]).toBeDefined();
    expect(BOAT.hp).toBeGreaterThanOrEqual(tank.hp);
    expect(BOAT.hp).toBeLessThanOrEqual(tank.hp * 1.25);
    expect([BOAT.threat, BOAT.salvage]).toEqual([tank.threat, tank.salvage]);
    expect(BOAT.behavior.dodge).toBeUndefined();
    expect(HOLD.kind).toBe('holdStretch');
    expect(ABAFT).toBeGreaterThan(45);
    expect(BOAT.callout).toEqual({ text: 'Gunboats\nSlow in the shallows. Outrun them or sink them.', per: 'first' });
    // On shallows it goes at half its speed (the user, Dec 26, 2026: "larger ships being able to traverse shallow water, but at a slower speed").
    expect(BOATS.shallows).toBe(0.5);
    // On the service record it is filed with the patrol boat.
    expect(RECOGNITION.find((g) => g.kinds.includes('gunboat'))).toBe(RECOGNITION.find((g) => g.kinds.includes('patrolBoat')));
  });

  it('its gun reaches a hull on its lane from mid-channel with room to spare', () => {
    // The lane is at most 6.5 rows off the near bank, the bank strip one row, the channel at most four.
    const gun = WEAPONS[BOAT.weapon!].projectile!;
    expect(gun.kind === 'shell' && gun.maxRange >= BOAT.fireRange).toBe(true);
    expect(BOAT.fireRange).toBeGreaterThan((6.5 + 1 + 2) * TS + 40);
  });

  it("its speed is six tenths of the hull's top under its cap: on deep water faster than every hull at cruise and slower than flat out; on shallows half that, between the hull's slowest and its cruise", () => {
    // The user, Dec 28, 2026: "gunboat: increase base speed by 50%, adjust shallows accordingly" (0.4 before).
    expect(BOAT.boat!.pace).toBe(0.6);
    for (const hull of HULLS) {
      const { min, cruise, top } = CHASSIS[hull].speed;
      const w = createWorld({ seed: 1, frameWidth: 324, fieldRows: ROWS, behemoth: newRun(1, hull).behemoth });
      const deep = boatSpeed(w, spawnEnemy(w, 'gunboat', w.behemoth.x + 200, w.behemoth.y));
      expect(deep, hull).toBeCloseTo(0.6 * top, 9);
      expect(deep, hull).toBeLessThan(BOAT.maxSpeed);
      // So it is no longer passed at cruise on deep water: a hull draws away from it only on its surge.
      expect(deep, hull).toBeGreaterThan(cruise);
      expect(deep, hull).toBeLessThan(top);
      // Over a bar it falls behind a hull at cruise, and still keeps ahead of one braked to its slowest.
      const shallows = deep * BOATS.shallows;
      expect(shallows, hull).toBeGreaterThan(min);
      expect(shallows, hull).toBeLessThan(cruise);
    }
  });
});

describe("where gunboats are made: by a river battle's posts, on deep water out of view, never in a stretch that holds one", () => {
  it('over whole river Assaults in every biome: made on deep water in a stretch the hull has not reached that holds no other, and never off the water or back up the river afterwards', LONG, () => {
    const all = battles();
    // (`play` throws on any of it.)
    expect(all.flatMap((p) => p.lives).length).toBeGreaterThan(8);
    for (const p of all) {
      expect(p.lives.length, p.name).toBeLessThanOrEqual(p.allowed);
      expect(p.most, p.name).toBeLessThanOrEqual(p.lives.length);
    }
  });

  it('at the opening threat a battle has one, sometimes two, now and then none; at three times it, more', LONG, () => {
    const opening = battles().filter((p) => p.allowed <= 2);
    const high = battles().filter((p) => p.allowed > 2);
    expect(opening.length).toBe(BIOME_IDS.length * 3);
    for (const p of opening) expect(p.lives.length, p.name).toBeLessThanOrEqual(2);
    expect(opening.filter((p) => p.lives.length >= 1).length).toBeGreaterThan(opening.length / 2);
    const mean = (list: Played[]) => list.reduce((n, p) => n + p.lives.length, 0) / list.length;
    expect(mean(high)).toBeGreaterThan(mean(opening));
  });

  it("the posts' plan: at most the battle's allowance, never two at a post, one or two at the opening threat and usually one; the waves' mix has none", () => {
    const counts = [0, 0, 0];
    for (let seed = 1; seed <= 120; seed++) {
      for (const threat of [ENCOUNTER.baseThreat, 2 * ENCOUNTER.baseThreat, 3 * ENCOUNTER.baseThreat]) {
        const w = river(seed, BIOME_IDS[seed % BIOME_IDS.length]!, { threat });
        const allowed = postedMost(seed, 'gunboat', threat);
        expect(allowed, `seed ${seed}`).toBeGreaterThanOrEqual(Math.floor(threat * BOATS.posted.gunboat!));
        expect(allowed, `seed ${seed}`).toBeLessThanOrEqual(Math.ceil(threat * BOATS.posted.gunboat!));
        const at = w.encounter.posts.map((p) => p.units.filter((id) => id === 'gunboat').length);
        expect(Math.max(...at), `seed ${seed}`).toBeLessThanOrEqual(1);
        const planned = at.reduce((n, k) => n + k, 0);
        expect(planned, `seed ${seed}`).toBeLessThanOrEqual(allowed);
        if (threat === ENCOUNTER.baseThreat) counts[planned]!++;
        expect('gunboat' in w.mix, `seed ${seed}`).toBe(false);
        expect('patrolBoat' in w.mix, `seed ${seed}`).toBe(true);
      }
    }
    // Usually one, sometimes two, now and then none (a seed's posts may never draw it).
    expect(counts[1]).toBeGreaterThan(120 * 0.55);
    expect(counts[2]).toBeGreaterThan(120 * 0.05);
    expect(counts[2]).toBeLessThan(120 * 0.4);
    expect(counts[0]).toBeLessThan(120 * 0.25);
  });

  it('a mix that names it keeps its weight for the posts; the waves and the last stand never draw it', () => {
    const mix = { lightTank: 2, gunboat: 5 };
    const w = river(1, 'temperate', { mix });
    expect(w.mix).toEqual({ lightTank: 2 });
    expect(waveMix(mix)).toEqual({ lightTank: 2 });
    const plain = { lightTank: 2, patrolBoat: 1 };
    expect(waveMix(plain)).toBe(plain);
    expect(w.encounter.posts.some((p) => p.units.includes('gunboat'))).toBe(true);
  });

  it('no gunboat comes with a wave or in the last stand, with a mix that asks for little else', LONG, () => {
    for (const biome of BIOME_IDS) {
      for (const seed of [1, 2]) {
        const name = `${biome} seed ${seed}`;
        const w = river(seed, biome, { mix: { gunboat: 9, lightTank: 1 } });
        for (let i = 0; i < 60 * 6; i++) drive(w, 1);
        // The posts are done with; what comes now comes with the waves.
        w.encounter.posts.length = 0;
        const before = new Set(w.enemies.map((e) => e.id));
        for (let i = 0; i < 60 * 45; i++) drive(w, 1);
        w.behemoth.immobilized = true;
        for (let i = 0; i < 60 * 60; i++) stepWorld(w, { ...IDLE_COMMAND, aimX: w.behemoth.x + 200, aimY: w.behemoth.y });
        expect(w.lastStand, name).not.toBeNull();
        expect(w.lastStand!.wave, name).toBeGreaterThan(0);
        expect(w.enemies.filter((e) => e.def.id === 'gunboat' && !before.has(e.id)), name).toEqual([]);
      }
    }
  });

  it('none in any battle without a river, in any mode, whatever its mix says', { timeout: 120_000 }, () => {
    for (const mode of Object.keys(MODES) as BattleModeId[]) {
      for (const mix of [undefined, { gunboat: 1 }, { lightTank: 1, gunboat: 9, patrolBoat: 3 }] as (Partial<Record<EnemyId, number>> | undefined)[]) {
        const w = createWorld({ seed: 7, frameWidth: 324, fieldRows: ROWS, objective: { mode, strength: 'normal' }, ...(mix ? { mix } : {}) });
        w.behemoth.invulnerable = true;
        expect(Object.keys(w.mix), mode).not.toContain('gunboat');
        expect(w.encounter.posts.some((p) => p.units.includes('gunboat')), mode).toBe(false);
        for (let i = 0; i < 60 * 25; i++) {
          stepWorld(w, { ...IDLE_COMMAND, aimX: w.behemoth.x + 200, aimY: w.behemoth.y });
          if (w.enemies.some((e) => e.def.boat)) throw new Error(`${mode}: a boat with no river`);
        }
      }
      // Nor with ?river asked for, on any mode but an Assault.
      const asked = createWorld({ seed: 7, frameWidth: 324, fieldRows: ROWS, objective: { mode, strength: 'normal' }, river: 'on' });
      expect(asked.encounter.posts.some((p) => p.units.includes('gunboat')) && mode !== 'assault', mode).toBe(false);
    }
  });

  it("a battle with no boat in its mix plans the posts it did: the allowance's code draws nothing", () => {
    const forces = { threat: 14, mix: { lightTank: 2, infantry: 3, heavyTank: 1 }, postScale: 1, waveScale: 1 };
    const a = planDefenders(11, forces, 0, 5000);
    const b = planDefenders(11, { ...forces, mix: { ...forces.mix, gunboat: 0 } }, 0, 5000);
    expect(b).toEqual(a);
    expect(a.length).toBeGreaterThan(3);
  });
});

describe('the gunboat is met ahead and left behind', () => {
  it('it comes into view ahead of the hull, follows it down the river, and is dropped astern while the hull goes on to extract', LONG, () => {
    const all = passes();
    const lives = all.flatMap((p) => p.lives);
    expect(lives.length).toBeGreaterThanOrEqual(all.length);
    for (const p of all) expect(p.extracted, p.name).toBe(true);
    for (const life of lives) {
      // Made well ahead of the bow, and first seen ahead of the hull's middle.
      expect(life.ahead, life.name).toBeGreaterThan(SPAWN_AHEAD);
      expect(life.met, life.name).not.toBeNull();
      expect(life.met!, life.name).toBeGreaterThan(0);
      // Left behind (or still coming on astern as the hull extracts): the hull well past it when it was last in the battle.
      expect(life.hullAtLast, life.name).toBeGreaterThan(life.furthest + 150);
    }
    // All but a battle's last ones were dropped astern.
    expect(lives.filter((life) => life.dropped).length).toBeGreaterThan(lives.length * 0.75);
    // It moves down the river beside the hull: some went a good way.
    expect(lives.filter((life) => life.furthest - life.madeAt > 5 * TS).length).toBeGreaterThan(lives.length / 3);
  });

  it('it goes on past the end of the stretch it was made in, onto the bar at no more than half its speed; on deep water at its full speed', LONG, () => {
    const lives = [...battles(), ...passes()].flatMap((p) => p.lives);
    // (`play` throws on one off the water or gone back up the river.)
    const past = lives.filter((life) => col(life.furthest) > life.stretch[1]);
    expect(past.length).toBeGreaterThan(lives.length / 3);
    for (const life of lives) {
      expect(life.fastOnBar, life.name).toBeLessThanOrEqual(BOATS.shallows + life.slide + 1e-6);
      expect(life.fastOnDeep, life.name).toBeLessThanOrEqual(1 + life.slide + 1e-6);
    }
    // It goes over the shallows at their pace, not held up short of them: most that went past the end of their stretch came near half its speed there.
    expect(past.filter((life) => life.fastOnBar > BOATS.shallows * 0.9).length).toBeGreaterThan(past.length / 2);
    expect(lives.filter((life) => life.fastOnDeep > 0.95).length).toBeGreaterThan(lives.length / 2);
    // Beside a hull at cruise on its lane it keeps up on deep water (six tenths of the hull's top, a little over its cruise), so
    // most come off a bar into the next stretch (the user, Dec 28, 2026: half again as fast; at four tenths none did). Each
    // bar takes it seconds, as half its speed does. A whole crossing beside each hull is the shallows' own test below.
    expect(lives.filter((life) => life.bars.length > 0).length).toBeGreaterThan(lives.length / 2);
    for (const life of lives) for (const bar of life.bars) expect(bar, life.name).toBeGreaterThan(0.5);
  });

  it('most of what it lands is on the side arc that faces the river', LONG, () => {
    const hits = { side: 0, front: 0, rear: 0, far: 0 };
    for (const p of passes()) for (const arc of ['side', 'front', 'rear', 'far'] as const) hits[arc] += p.hits[arc];
    const total = hits.side + hits.front + hits.rear + hits.far;
    expect(total).toBeGreaterThan(30);
    expect(hits.side).toBeGreaterThan(total * 0.5);
    expect(hits.front).toBeLessThan(total * 0.2);
    expect(hits.far).toBeLessThan(total * 0.1);
  });

  it('it holds its fire, its gun on the hull, until it bears on the flank; then fires from there on', () => {
    const w = river(2, 'temperate');
    w.encounter.off = true;
    w.behemoth.autoEnabled.fill(false);
    const b = w.behemoth;
    const t = w.terrain;
    t.ensure(0, 60 * TS * TS);
    // A gunboat on the first stretch of deep water that begins ahead of the hull, far enough off to wait.
    let s = stretchAt(t, col(b.x) + 30);
    for (let c = col(b.x) + 30; !s || s[0] <= col(b.x) + 30; c++) s = stretchAt(t, c);
    const e = devSpawnAt(w, s[0] + BOATS.stretch.margin + 2);
    const off = (a: number, to: number) => Math.abs(Math.atan2(Math.sin(to - a), Math.cos(to - a)));
    let waited = 0;
    let fired = 0;
    for (let i = 0; i < 60 * 90 && w.enemies.includes(e); i++) {
      drive(w);
      const bears = (off(b.heading, Math.atan2(e.y - b.y, e.x - b.x)) * 180) / Math.PI;
      const shots = w.events.filter((ev) => ev.type === 'fire' && ev.owner === 'enemy').length;
      w.events.length = 0;
      if (bears < ABAFT - 3) {
        if (shots > 0) throw new Error(`fired bearing ${bears.toFixed(0)}° off the bow`);
        if (inFrame(w.frame, e) && Math.hypot(e.x - b.x, e.y - b.y) < BOAT.fireRange) {
          waited++;
          // Laid on the hull while it waits (given a second and a half to come round).
          if (waited > 90) expect(off(e.turret, Math.atan2(b.y - e.y, b.x - e.x))).toBeLessThan(0.2);
        }
      } else fired += shots;
    }
    expect(waited).toBeGreaterThan(30);
    expect(fired).toBeGreaterThanOrEqual(2);
  });

  it('in the last stand it comes back up the river toward a stopped hull, over the bar between them, to its place beside it, and fires on the way though the hull never comes level', LONG, () => {
    let fired = 0;
    for (const biome of BIOME_IDS) {
      const name = biome;
      const w = river(3, biome, { mix: { lightTank: 1 } });
      w.encounter.off = true;
      w.behemoth.autoEnabled.fill(false);
      const b = w.behemoth;
      const t = w.terrain;
      t.ensure(0, 80 * TS * TS);
      // The first bar well ahead (a ford or a shoal: no deep channel from bank to bank), and the stretch of deep water past it.
      let bar = col(bow(w)) + 10;
      while (!(stretchAt(t, bar - 1) && !stretchAt(t, bar))) bar++;
      let past = bar;
      while (!stretchAt(t, past)) past++;
      const s = stretchAt(t, past)!;
      // Well down that stretch; the hull stopped with its place beside it on the deep water short of the bar.
      const e = devSpawnAt(w, Math.min(s[1] - BOATS.stretch.margin, s[0] + 14));
      while (b.x + HOLD.lead < (bar - 4) * TS) drive(w);
      const from = e.x;
      b.immobilized = true;
      const beside = b.x + HOLD.lead;
      let shallows = false;
      for (let i = 0; i < 60 * 60 && e.alive; i++) {
        stepWorld(w, { ...IDLE_COMMAND, aimX: b.x + 200, aimY: b.y });
        if (bearing(w, e) < ABAFT) fired += w.events.filter((ev) => ev.type === 'fire' && ev.owner === 'enemy' && Math.hypot(ev.x - e.x, ev.y - e.y) < 30).length;
        w.events.length = 0;
        const pace = t.speedAt(e.x, e.y, 'deepDraft');
        if (pace <= 0) throw new Error(`${name}: off the water`);
        if (pace < 1) shallows = true;
        if (e.x > from + 1 || e.x < beside - TS) throw new Error(`${name}: gone on down the river, or up past its place: at ${(e.x / TS).toFixed(1)} from ${(from / TS).toFixed(1)}, its place ${(beside / TS).toFixed(1)}`);
      }
      expect(w.lastStand, name).not.toBeNull();
      // Over the bar, in the deep water above it, by its place beside the hull (as near as anything keeps to a stopped hull).
      expect(shallows, name).toBe(true);
      expect(e.x, name).toBeLessThan(bar * TS);
      expect(Math.abs(e.x - beside), name).toBeLessThan(3 * TS);
    }
    expect(fired).toBeGreaterThan(5);
  });
});

describe('the gunboat on the shallows: half its speed over a ford or a shoal, its full speed on deep water', () => {
  /**
   * One river Assault with this hull, and two gunboats in the deep water five columns short of the
   * first shoal ahead and of the first crossover's first ford, each put there as the hull's middle comes
   * level with it, so its place (`lead` ahead of that middle) is ahead of it and it goes after it. The
   * hull comes up at cruise and brakes to its slowest as it reaches them, on its lane over the bridge:
   * a gunboat on deep water or on the shallows is faster than the hull at its slowest (its speed is
   * six tenths of the hull's top), so one waiting there for the hull would only keep its place beside
   * it, and never show its speed. From how far each moves from one step to the next, the
   * fastest each went on its bar and on deep water before and after, as a share of its speed beside
   * this hull; and the furthest one moved while the hull's middle was on the bridge's deck, from where
   * it was as the hull came onto it, beside how far the way it had on then could carry it.
   */
  function crossing(hull: ChassisId) {
    const w = river(1, 'temperate', { behemoth: newRun(1, hull).behemoth });
    w.encounter.off = true;
    w.behemoth.autoEnabled.fill(false);
    const b = w.behemoth;
    const t = w.terrain;
    t.ensure(0, 120 * TS * TS);
    const plan = t.waterway()!;
    const ahead = col(bow(w)) + 12;
    const bars = { shoal: plan.shoals.find((sh) => sh.cols[0] > ahead)!.cols, ford: plan.crossovers.find((k) => k.fords[0]!.cols[0] > ahead)!.fords[0]!.cols };
    const boats = (['shoal', 'ford'] as const).map((kind) => {
      const [first, end] = bars[kind];
      let c = first - 1;
      while (!stretchAt(t, c)) c--;
      // Five columns of deep water short of it: room to come up to its full speed beside the fastest hull.
      expect(stretchAt(t, c - 5), kind).toEqual(stretchAt(t, c));
      return { kind, first, end, at: c - 5, e: null as Enemy | null, bar: 0, deep: 0, held: null as { x: number; y: number; way: number } | null, drift: 0, carry: 0 };
    });
    // Still to come, or alive and short of 4 columns past its bar.
    const going = (g: (typeof boats)[number]) => !g.e || (w.enemies.includes(g.e) && g.e.x < (g.end + 4) * TS);
    for (let i = 0; i < 60 * 240 && boats.some(going); i++) {
      for (const g of boats) if (!g.e && b.x >= (g.at + 0.5) * TS) g.e = devSpawnAt(w, g.at);
      const was = boats.map((g) => g.e && { x: g.e.x, y: g.e.y, way: Math.hypot(g.e.vx, g.e.vy), pace: t.speedAt(g.e.x, g.e.y, 'deepDraft') });
      const near = boats.some((g) => going(g) && (g.e?.x ?? (g.at + 0.5) * TS) - b.x < 20 * TS);
      drive(w, near ? -1 : 0);
      w.events.length = 0;
      const onDeck = t.speedAt(b.x, b.y, 'shallowDraft') > 0;
      boats.forEach((g, k) => {
        const from = was[k];
        if (!g.e || !from || !w.enemies.includes(g.e)) return;
        const pace = t.speedAt(g.e.x, g.e.y, 'deepDraft');
        const share = Math.hypot(g.e.x - from.x, g.e.y - from.y) / SIM_DT / boatSpeed(w, g.e);
        const c = col(g.e.x);
        if (from.pace < 1 && pace < 1 && c >= g.first && c < g.end) g.bar = Math.max(g.bar, share);
        if (from.pace === 1 && pace === 1) g.deep = Math.max(g.deep, share);
        g.held = onDeck ? (g.held ?? from) : null;
        if (g.held) {
          g.drift = Math.max(g.drift, Math.hypot(g.e.x - g.held.x, g.e.y - g.held.y));
          // Slowing at its acceleration from the way it had on, a step's worth over.
          g.carry = Math.max(g.carry, g.held.way ** 2 / (2 * g.e.def.accel) + g.held.way * SIM_DT);
        }
      });
    }
    const e = boats[0]!.e!;
    return { top: boatSpeed(w, e), slide: slide(w, e), boats: boats.map((g) => ({ kind: g.kind, bar: g.bar, deep: g.deep, past: !!g.e && g.e.x >= g.end * TS, drift: g.drift, carry: g.carry })) };
  }

  it('beside each hull: no faster than half its speed on a ford and on a shoal, and up to its full speed on deep water before and after; it goes on past the shoal', LONG, () => {
    for (const hull of HULLS) {
      const r = crossing(hull);
      expect(r.top, hull).toBeCloseTo(Math.min(BOAT.maxSpeed, BOAT.boat!.pace * CHASSIS[hull].speed.top), 9);
      for (const g of r.boats) {
        const at = `${hull} on a ${g.kind}`;
        // (At the ford it is held while the hull is on the crossover's bridge, and may fall behind and be dropped there.)
        if (g.kind === 'shoal') expect(g.past, at).toBe(true);
        expect(g.bar, at).toBeLessThanOrEqual(0.5 + r.slide + 1e-6);
        expect(g.bar, at).toBeGreaterThan(0.5 * 0.95);
        expect(g.deep, at).toBeLessThanOrEqual(1 + r.slide + 1e-6);
        expect(g.deep, at).toBeGreaterThan(0.95);
      }
      // While the hull's middle was on the bridge's deck over the river it held where it was: it only lost the way it had on.
      for (const g of r.boats) expect(g.drift, `${hull} by a ${g.kind}`).toBeLessThanOrEqual(Math.max(TS, g.carry));
    }
  });
});

describe('a fallen road bridge holds a gunboat following the hull while its wreck is near the view, and lets it through after', () => {
  it('held on its own side of the wreck, never on it, never off the water; once the wreck is behind the view (the view moved on by hand, as the hull at its slowest would take too long) it goes through', LONG, () => {
    let through = 0;
    let held = 0;
    for (const biome of BIOME_IDS) {
      for (const seed of [1, 2]) {
        const name = `${biome} seed ${seed}`;
        const w = river(seed, biome);
        w.encounter.off = true;
        w.behemoth.autoEnabled.fill(false);
        const b = w.behemoth;
        const t = w.terrain;
        const k = t.waterway()!.crossovers[0]!;
        const tail = () => b.x - b.chassis.length / 2;
        while (tail() <= (k.col + 0.5) * TS) drive(w);
        // Three gunboats coming down the river after the hull, short of the bridge.
        const boats = [3, 5, 7].map((d) => {
          const c = Math.floor(k.col) - d;
          const run = riverRun(t, BOAT, c)!;
          const e = spawnEnemy(w, 'gunboat', (c + 0.5) * TS, ((run[0] + run[1] + 1) / 2) * TS);
          e.def = { ...e.def, hp: 1e6 };
          e.hp = 1e6;
          return e;
        });
        while (tail() <= (k.col + 3.5) * TS) drive(w);
        expect(devDropSpan(w, 'behind'), name).toMatch(/^Dropped/);
        const tiles: [number, number][] = [];
        for (let c = Math.floor(k.col) - 10; c <= Math.floor(k.col) + 10; c++) for (let r = 0; r < ROWS; r++) if (blocksChannel(t.tile(c, r)?.sunk)) tiles.push([c, r]);
        const right = Math.max(...tiles.map(([c]) => c)) + 1;
        const live = boats.filter((e) => e.alive && crossoversPast(t, e.x, e.y) === 0);
        // Two seconds with the wreck in view behind the hull at its slowest, then the view moved on until the wreck opens, and twelve seconds more.
        for (let i = 0; i < 60 * 14; i++) {
          if (i === 120) w.frame.left = Math.max(w.frame.left, right * TS + BOATS.wreck.open);
          drive(w, -1);
          w.events.length = 0;
          const shut = tiles.some(([c, r]) => wreckShut(w, c, r));
          if (i < 120) expect(shut, name).toBe(true);
          for (const e of live) {
            if (!w.enemies.includes(e)) continue;
            if (t.speedAt(e.x, e.y, 'deepDraft') <= 0) throw new Error(`${name}: off the water`);
            if (wreckShut(w, col(e.x), col(e.y))) throw new Error(`${name}: on the wreckage while it blocks`);
            if (shut && crossoversPast(t, e.x, e.y) > 0) throw new Error(`${name}: past the wreckage while it blocks`);
          }
        }
        held += live.length;
        through += live.filter((e) => w.enemies.includes(e) && crossoversPast(t, e.x, e.y) > 0).length;
      }
    }
    expect(held).toBeGreaterThan(20);
    expect(through).toBeGreaterThan(held / 2);
  });
});

/** How far ahead of the bow a post's unit is made at the least: beyond the view. */
const SPAWN_AHEAD = 100;

/** A gunboat the hull's fire can't sink, put mid-channel at a tile column of the river. */
function devSpawnAt(w: World, column: number): Enemy {
  const t = w.terrain;
  const rows: number[] = [];
  for (let r = 0; r < ROWS; r++) if (t.speedAt((column + 0.5) * TS, (r + 0.5) * TS, 'deepDraft') === 1) rows.push(r);
  const e = spawnEnemy(w, 'gunboat', (column + 0.5) * TS, ((rows[0]! + rows[rows.length - 1]! + 1) / 2) * TS);
  e.def = { ...e.def, hp: 1e6 };
  e.hp = 1e6;
  return e;
}

// ── Made-up ground: the hull on a field of one material, with water where a test wants it ───────────

function field(hull: ChassisId = 'class2'): World {
  const w = createWorld({ seed: 1, frameWidth: 324, fieldRows: ROWS, behemoth: newRun(1, hull).behemoth });
  w.encounter.off = true;
  w.behemoth.autoEnabled.fill(false);
  w.terrain.ensure(0, 120 * TS);
  for (let c = 0; c < 80; c++) for (let r = 0; r < ROWS; r++) set(w, c, r, 'ground');
  return w;
}

function set(w: World, c: number, r: number, mat: MaterialId, under?: MaterialId): void {
  const t = w.terrain.tile(c, r)!;
  Object.assign(t, { mat, state: 'intact', hp: MATERIALS[mat].maxHp });
  if (under) t.under = under;
  else delete t.under;
}

/** The tiles under and round the hull turned to `mat` (a deck over `under`, if given). */
function flood(w: World, mat: MaterialId, under?: MaterialId): void {
  const b = w.behemoth;
  const c0 = col(b.x);
  const r0 = col(b.y);
  for (let c = Math.max(0, c0 - 5); c <= c0 + 5; c++) for (let r = r0 - 4; r <= r0 + 4; r++) set(w, c, r, mat, under);
}

const crushed = (w: World) => w.events.filter((ev): ev is Extract<SimEvent, { type: 'enemyDestroyed' }> => ev.type === 'enemyDestroyed' && ev.cause === 'crushed');
const paid = (w: World) => w.events.filter((ev): ev is Extract<SimEvent, { type: 'collision' }> => ev.type === 'collision').map((ev) => ev.obstacle);

describe('a hull that wades out to a gunboat meets it as it meets a heavy tank: a medium obstacle, by its own rule', () => {
  /** What a hull does to a unit under its box (under a foot, for the Strider), and what it pays. */
  function ram(hull: ChassisId, id: 'gunboat' | 'heavyTank', mat: MaterialId = 'water') {
    const w = field(hull);
    flood(w, mat);
    const foot = hull === 'strider' ? feet(w.behemoth)[0]!.box : null;
    const e = spawnEnemy(w, id, foot ? foot.x : w.behemoth.x + 10, foot ? foot.y : w.behemoth.y + 6);
    w.events.length = 0;
    resolveBehemothCollisions(w, SIM_DT, 0);
    return { alive: e.alive, paid: paid(w), crushed: crushed(w).length, salvage: w.events.some((ev) => ev.type === 'salvage' && ev.amount === ENEMIES[id].salvage) };
  }

  it('every hull does to it and pays for it exactly what it does and pays for a heavy tank in the same place, in deep water and on a ford', { timeout: 10_000 }, () => {
    for (const hull of HULLS) {
      expect(ram(hull, 'gunboat'), hull).toEqual(ram(hull, 'heavyTank'));
      // A ford is shallows from bank to bank.
      const ford = ram(hull, 'gunboat', 'shallows');
      expect(ford, `${hull} on a ford`).toEqual(ram(hull, 'heavyTank', 'shallows'));
      expect(ford, `${hull} on a ford`).toEqual(ram(hull, 'gunboat'));
    }
  });

  it("a Class II, a Lance, and a Carrier crush it at a medium obstacle's knock; the Dreadnought at a light one's; the Skimmer at a heavy one's; its salvage paid", () => {
    for (const hull of HULLS.filter((h) => h !== 'strider')) {
      const r = ram(hull, 'gunboat');
      expect([r.alive, r.crushed, r.salvage], hull).toEqual([false, 1, true]);
      expect(r.paid, hull).toEqual([CHASSIS[hull].classAs?.medium ?? 'medium']);
    }
    expect(ram('class2', 'gunboat').paid).toEqual(['medium']);
    expect(ram('dreadnought', 'gunboat').paid).toEqual(['light']);
    expect(ram('skimmer', 'gunboat').paid).toEqual(['heavy']);
  });

  it('the Strider does not crush it: between its feet it is stepped over, and under a foot it is shoved aside at no cost', () => {
    const w = field('strider');
    flood(w, 'water');
    const between = spawnEnemy(w, 'gunboat', w.behemoth.x, w.behemoth.y);
    const foot = feet(w.behemoth)[0]!.box;
    const under = spawnEnemy(w, 'gunboat', foot.x, foot.y);
    w.events.length = 0;
    resolveBehemothCollisions(w, SIM_DT, 0);
    expect([between.alive, under.alive]).toEqual([true, true]);
    expect([between.x, between.y]).toEqual([w.behemoth.x, w.behemoth.y]);
    expect(crushed(w)).toEqual([]);
    expect(paid(w)).toEqual([]);
  });

  it('a hull on a bridge touches no gunboat: not one under the deck, nor one on the water beside it under the overhang of the hull', () => {
    for (const hull of HULLS) {
      const w = field(hull);
      const b = w.behemoth;
      flood(w, 'water');
      const r0 = col(b.y);
      const c0 = col(b.x);
      for (let c = Math.max(0, c0 - 5); c <= c0 + 5; c++) for (let r = r0 - 1; r <= r0 + 1; r++) set(w, c, r, 'bridge', 'water');
      b.y = (r0 + 0.5) * TS;
      const box = hullBox(b);
      const below = spawnEnemy(w, 'gunboat', b.x + 8, b.y);
      const beside = spawnEnemy(w, 'gunboat', b.x, (r0 + 2) * TS + 2);
      const where = [below.x, below.y, beside.x, beside.y];
      w.events.length = 0;
      resolveBehemothCollisions(w, SIM_DT, 0);
      expect([below.alive, beside.alive], hull).toEqual([true, true]);
      expect([below.x, below.y, beside.x, beside.y], hull).toEqual(where);
      expect(crushed(w), hull).toEqual([]);
      expect(paid(w), hull).toEqual([]);
      // The same hull down in the water beside the bridge reaches the second one (the Strider only under a foot, which this is not).
      b.y = (r0 + 2) * TS + 2 + box.hw * 0.5;
      expect(Math.abs(toBox(hullBox(b), beside.x, beside.y).v) < box.hw, hull).toBe(true);
      resolveBehemothCollisions(w, SIM_DT, 0);
      expect(beside.alive, hull).toBe(hull === 'strider');
      expect(below.alive, hull).toBe(true);
    }
  });

  it('it does not move off for a hull that wades in: with the hull in the river it holds where it is, and is run down there', LONG, () => {
    let run = 0;
    let played = 0;
    let waded = 0;
    for (const biome of BIOME_IDS) {
      for (const seed of [1, 2]) {
        played++;
        const name = `${biome} seed ${seed}`;
        const w = river(seed, biome);
        w.encounter.off = true;
        w.behemoth.autoEnabled.fill(false);
        const b = w.behemoth;
        const t = w.terrain;
        t.ensure(0, 60 * TS * TS);
        const s = stretchAt(t, col(b.x) + 6)!;
        const e = devSpawnAt(w, Math.min(s[1] - BOATS.stretch.margin, col(b.x) + 14));
        let wet: { i: number; x: number; y: number } | null = null;
        for (let i = 0; i < 60 * 60 && e.alive; i++) {
          // The hull steers for the middle of the deep channel and holds it.
          const rows: number[] = [];
          for (let r = 0; r < ROWS; r++) if (t.speedAt(b.x + 2 * TS, (r + 0.5) * TS, 'deepDraft') === 1) rows.push(r);
          const mid = rows.length > 0 ? ((rows[0]! + rows[rows.length - 1]! + 1) / 2) * TS : b.y;
          stepWorld(w, { ...IDLE_COMMAND, throttle: 1, steer: Math.abs(mid - b.y) < 3 ? 0 : mid > b.y ? 1 : -1, aimX: b.x + 200, aimY: b.y });
          if (!wet && t.speedAt(b.x, b.y, 'shallowDraft') === 1) wet = { i, x: e.x, y: e.y };
          // Once the hull is in the river the boat only loses the way it had on.
          if (wet && e.alive && Math.hypot(e.x - wet.x, e.y - wet.y) > 1.5 * TS) throw new Error(`${name}: it moved off ${Math.hypot(e.x - wet.x, e.y - wet.y).toFixed(0)} from a hull in the river`);
          if (!e.alive && crushed(w).length > 0) run++;
          w.events.length = 0;
        }
        if (wet) waded++;
      }
    }
    expect(run).toBeGreaterThanOrEqual(played - 2);
    // (In the arctic the bank is ice: the bow can reach the boat with the hull's middle still on it.)
    expect(waded).toBeGreaterThanOrEqual(played / 2);
  });
});

describe('the gunboat goes down on deep water and is wrecked in the shallows', () => {
  const CAUSES: KillCause[] = ['shot', 'crushed', 'blast', 'trailer'];
  function death(mat: MaterialId, cause: KillCause, under?: MaterialId, id: 'gunboat' | 'heavyTank' = 'gunboat') {
    const w = field();
    const c0 = col(w.behemoth.x) + 8;
    for (let c = c0 - 1; c <= c0 + 1; c++) for (let r = 2; r <= 4; r++) set(w, c, r, mat, under);
    const e = spawnEnemy(w, id, (c0 + 0.5) * TS, 3.5 * TS);
    w.events.length = 0;
    destroyEnemy(w, e, cause);
    return { events: w.events.map((ev) => (ev.type === 'enemyDestroyed' ? `${ev.type} ${ev.cause}` : ev.type === 'salvage' ? `salvage ${ev.amount} ${ev.source}` : ev.type)), fires: w.fires.size, salvage: w.stats.salvage, kills: w.stats.kills, tile: w.terrain.tile(c0, 3)!.mat };
  }

  it('on deep water, whatever sank it: an ordinary kill, its salvage paid at once, nothing left on the water and nothing burning', () => {
    for (const cause of CAUSES) {
      const d = death('water', cause);
      expect(d.events, cause).toEqual([`enemyDestroyed ${cause}`, `salvage ${BOAT.salvage} unit`]);
      expect([d.fires, d.salvage, d.kills, d.tile], cause).toEqual([0, BOAT.salvage, 1, 'water']);
    }
  });

  it('under a deck, over deep water or over shallows, nothing burns: the deck above does not, and its salvage is paid', () => {
    for (const deck of ['bridge', 'lightBridge'] as const) {
      for (const under of ['water', 'shallows'] as const) {
        const d = death(deck, 'shot', under);
        expect(d.events, `${deck} over ${under}`).toEqual(['enemyDestroyed shot', `salvage ${BOAT.salvage} unit`]);
        expect([d.fires, d.salvage, d.tile], `${deck} over ${under}`).toEqual([0, BOAT.salvage, deck]);
      }
    }
  });

  it('in the shallows (a ford, a shoal, the bank strip) it is what a heavy tank destroyed there is, by every cause: an ordinary kill, its salvage paid at once, nothing burning on the water (its wreck is drawn where it died)', () => {
    for (const cause of CAUSES) {
      const d = death('shallows', cause);
      expect(d, cause).toEqual(death('shallows', cause, undefined, 'heavyTank'));
      expect(d.events, cause).toEqual([`enemyDestroyed ${cause}`, `salvage ${BOAT.salvage} unit`]);
      expect([d.fires, d.salvage, d.kills, d.tile], cause).toEqual([0, BOAT.salvage, 1, 'shallows']);
    }
  });

  it("on a river battle's own ford, shot: an ordinary kill, its salvage paid, the ford as it was", () => {
    const w = river(1, 'temperate');
    w.encounter.off = true;
    const t = w.terrain;
    const k = t.waterway()!.crossovers[0]!;
    const c = Math.floor((k.fords[0]!.cols[0] + k.fords[0]!.cols[1]) / 2);
    t.ensure(0, (c + 4) * TS);
    const run = riverRun(t, BOAT, c)!;
    const e = spawnEnemy(w, 'gunboat', (c + 0.5) * TS, ((run[0] + run[1] + 1) / 2) * TS);
    expect(t.speedAt(e.x, e.y, 'deepDraft')).toBe(BOATS.shallows);
    w.events.length = 0;
    destroyEnemy(w, e, 'shot');
    expect(w.events.map((ev) => ev.type)).toEqual(['enemyDestroyed', 'salvage']);
    expect(w.fires.size).toBe(0);
    expect(w.stats.salvage).toBe(BOAT.salvage);
    expect(t.tileAt(e.x, e.y)!.mat).toBe('shallows');
  });

  it("the hull's guns sink it: it takes a heavy tank's share of fire and more", { timeout: 60_000 }, () => {
    const w = river(1, 'temperate');
    w.encounter.off = true;
    const t = w.terrain;
    const s = stretchAt(t, col(w.behemoth.x) + 6)!;
    const rows: number[] = [];
    const column = Math.min(s[1] - BOATS.stretch.margin, col(w.behemoth.x) + 8);
    for (let r = 0; r < ROWS; r++) if (t.speedAt((column + 0.5) * TS, (r + 0.5) * TS, 'deepDraft') === 1) rows.push(r);
    const e = spawnEnemy(w, 'gunboat', (column + 0.5) * TS, (rows[0]! + 0.5) * TS);
    let steps = 0;
    for (; steps < 60 * 50 && e.alive; steps++) {
      w.events.length = 0;
      stepWorld(w, { ...IDLE_COMMAND, throttle: -1, fireMain: true, fireSecondary: true, aimX: e.x, aimY: e.y });
    }
    expect(e.alive).toBe(false);
    // Not at the first salvo: it is armored.
    expect(steps).toBeGreaterThan(60);
    expect(w.events.some((ev) => ev.type === 'enemyDestroyed' && ev.enemy === 'gunboat')).toBe(true);
    expect(w.fires.size).toBe(0);
    expect(w.stats.salvage).toBeGreaterThanOrEqual(BOAT.salvage);
  });
});

describe('the dev lever and ?spawn (`devSpawn`) for a gunboat', () => {
  it('on a river battle it is put on the nearest water in view, shallows or deep, clear of the hull; from any side it is on water it floats on', () => {
    for (const biome of BIOME_IDS) {
      for (const seed of [1, 2, 3]) {
        const name = `${biome} seed ${seed}`;
        const w = river(seed, biome);
        w.encounter.off = true;
        for (const side of ['near', 'near', 'ahead', 'behind', 'auto', 'left', 'right'] as const) {
          const e = devSpawn(w, 'gunboat', side)!;
          expect(e, `${name} ${side}`).not.toBeNull();
          const tile = w.terrain.tileAt(e.x, e.y)!;
          expect(['water', 'shallows'], `${name} ${side}`).toContain(tile.under ?? tile.mat);
          expect(w.terrain.speedAt(e.x, e.y, 'deepDraft'), `${name} ${side}`).toBeGreaterThan(0);
          if (side === 'near') expect(inFrame(w.frame, e), name).toBe(true);
          if (side === 'near') expect(circleIntersectsBox(hullBox(w.behemoth), e.x, e.y, e.def.radius), name).toBe(false);
        }
        // The lever is not held to one a stretch, as the battle's own are.
        expect(w.enemies.filter((e) => e.def.id === 'gunboat').length, name).toBe(7);
      }
    }
  });

  it('with no water in view there is none (null, which the console reports as no water in view); a pond of shallows in view takes one as a patrol boat, and it stays there', () => {
    const w = createWorld({ seed: 1, frameWidth: 324, fieldRows: ROWS });
    w.encounter.off = true;
    const last = col(frameRight(w.frame) + 400);
    for (let c = 0; c <= last; c++) for (let r = 0; r < ROWS; r++) set(w, c, r, 'ground');
    for (const side of ['near', 'auto', 'ahead', 'behind', 'left', 'right'] as const) expect(devSpawn(w, 'gunboat', side), side).toBeNull();
    // A shallow pond in view: it floats there as a patrol boat does, and holds its water with no river to follow.
    const c0 = col(w.behemoth.x + 120);
    for (const [c, r] of [[c0, 3], [c0 + 1, 3], [c0, 4], [c0 + 1, 4]] as const) set(w, c, r, 'shallows');
    const e = devSpawn(w, 'gunboat', 'near')!;
    expect(e).not.toBeNull();
    expect(w.terrain.tileAt(e.x, e.y)!.mat).toBe('shallows');
    expect(devSpawn(w, 'patrolBoat', 'near')).not.toBeNull();
    for (let i = 0; i < 60 * 5; i++) {
      stepWorld(w, { ...IDLE_COMMAND, aimX: w.behemoth.x + 200, aimY: w.behemoth.y });
      if (w.enemies.includes(e) && w.terrain.tileAt(e.x, e.y)!.mat !== 'shallows') throw new Error('the gunboat left its pond');
    }
  });
});
