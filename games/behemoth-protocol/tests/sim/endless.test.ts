import { describe, expect, it } from 'vitest';
import { BIOME_IDS } from '../../src/content/biomes';
import { CHASSIS, type ChassisId } from '../../src/content/chassis';
import { DIFFICULTIES } from '../../src/content/difficulties';
import { DOCTRINES } from '../../src/content/doctrines';
import { ENEMIES, type EnemyId } from '../../src/content/enemies';
import { MODES } from '../../src/content/modes';
import { ENCOUNTER, ENDLESS, FIRE, RUN, SCALE, SPAWNER, TERRAIN_GEN } from '../../src/content/tuning';
import { demoCommand } from '../../src/input/demoBot';
import { damageComponent, IDLE_COMMAND, type PlayerCommand } from '../../src/sim/behemoth';
import { devExtract, devSupplyLine } from '../../src/sim/dev';
import { alertInterval, alertWaveBudget, battleForces, encounterMix, planDefenders, type DefenderPost } from '../../src/sim/encounter';
import { endlessDistance, endlessDoctrine, endlessLineX, endlessScore, endlessThreat, endlessWorldOptions, type EndlessOverrides } from '../../src/sim/endless';
import type { SimEvent } from '../../src/sim/events';
import { frameRight } from '../../src/sim/frame';
import { hashSeed } from '../../src/sim/rng';
import { newRun } from '../../src/sim/run';
import { liveThreat } from '../../src/sim/spawner';
import { createWorld, START_X, stepWorld, type World } from '../../src/sim/world';
import { hush } from './hush';

/** The real battlefield at the default resolution (`RUN_FIELD`). */
const FIELD = [324, 21] as const;

type Line = Extract<SimEvent, { type: 'supplyLine' }>;

function endless(seed = 1, hull: ChassisId = 'class2', over: EndlessOverrides = {}): World {
  return createWorld(endlessWorldOptions(seed, hull, ...FIELD, over));
}

/** An endless world with no defenders or waves, and nothing firing by itself. */
function quiet(seed = 1, hull: ChassisId = 'class2', over: EndlessOverrides = {}): World {
  const w = endless(seed, hull, { condition: null, ...over });
  w.encounter.off = true;
  hush(w);
  return w;
}

/** Steps, returning the events (drained each step, as the renderer does). */
function run(w: World, n: number, cmd: Partial<PlayerCommand> = {}): SimEvent[] {
  const events: SimEvent[] = [];
  for (let i = 0; i < n; i++) {
    stepWorld(w, { ...IDLE_COMMAND, aimX: w.behemoth.x + 200, aimY: w.behemoth.y, ...cmd });
    events.push(...w.events);
    w.events.length = 0;
  }
  return events;
}

/** Brings the next line to the hull and crosses it; the crossing's event. */
function cross(w: World): Line {
  devSupplyLine(w);
  const lines = run(w, 1).filter((e): e is Line => e.type === 'supplyLine');
  expect(lines).toHaveLength(1);
  return lines[0]!;
}

const threatOf = (ids: readonly EnemyId[]) => ids.reduce((s, id) => s + ENEMIES[id].threat, 0);

/** The posts of the stretch a world starts in, and of the one after (laid a stretch ahead). */
const stretchPosts = (w: World): [DefenderPost[], DefenderPost[]] => [w.encounter.posts.filter((p) => p.x < w.endless!.nextX), w.encounter.posts.filter((p) => p.x >= w.endless!.nextX)];

/** What one stretch of a long drive came to: the most of each thing held at once, and what was met. */
interface Stretch {
  /** The line it began at, and the threat and doctrine it was fought at. */
  line: number;
  threat: number;
  chunks: number;
  enemies: number;
  posts: number;
  projectiles: number;
  fires: number;
  smoke: number;
  spent: number;
  events: number;
  /** Posts met, alert waves called, and units that arrived. */
  met: number;
  waves: number;
  arrivals: number;
}

interface Drive {
  w: World;
  stretches: Stretch[];
  lines: Line[];
  events: Set<SimEvent['type']>;
}

/**
 * The autopilot drives an endless run in god mode (hits land, nothing breaks) until `lines` supply
 * lines are behind it and it is `past` further on, measuring each stretch.
 */
function drive(seed: number, lines: number, past: number, hull: ChassisId = 'class2'): Drive {
  const w = endless(seed, hull);
  w.behemoth.invulnerable = true;
  const fresh = (): Stretch => ({ line: w.endless!.line, threat: w.threat, chunks: 0, enemies: 0, posts: 0, projectiles: 0, fires: 0, smoke: 0, spent: 0, events: 0, met: 0, waves: 0, arrivals: 0 });
  const out: Drive = { w, stretches: [fresh()], lines: [], events: new Set() };
  let lastId = 0;
  const end = endlessLineX(lines) + past;
  for (let i = 0; w.behemoth.x < end; i++) {
    if (i > 400_000) throw new Error(`the drive stalled at ${endlessDistance(w)} m`);
    const reach = frameRight(w.frame) + SPAWNER.spawnDistance;
    const waiting = w.encounter.posts.filter((p) => p.x <= reach + 60).length;
    stepWorld(w, demoCommand(w));
    let s = out.stretches[out.stretches.length - 1]!;
    for (const ev of w.events) {
      out.events.add(ev.type);
      if (ev.type === 'supplyLine') {
        out.lines.push(ev);
        out.stretches.push((s = fresh()));
      } else if (ev.type === 'alert') s.waves++;
    }
    s.met += Math.max(0, waiting - w.encounter.posts.filter((p) => p.x <= reach + 60).length);
    for (const e of w.enemies) {
      if (e.id <= lastId) continue;
      lastId = e.id;
      s.arrivals++;
    }
    s.chunks = Math.max(s.chunks, w.terrain.chunkCount);
    s.enemies = Math.max(s.enemies, w.enemies.length);
    s.posts = Math.max(s.posts, w.encounter.posts.length);
    s.projectiles = Math.max(s.projectiles, w.projectiles.length);
    s.fires = Math.max(s.fires, w.fires.size);
    s.smoke = Math.max(s.smoke, w.smoke.size);
    s.spent = Math.max(s.spent, w.civilianSpent.size);
    s.events = Math.max(s.events, w.events.length);
    w.events.length = 0;
  }
  return out;
}

/** One long drive, shared by the tests that read it. */
let long: Drive | null = null;
const longDrive = () => (long ??= drive(11, 6, 800));

describe('an endless world', () => {
  it('starts on the stock hull, at Easy’s opening threat, against combined arms, with no extraction line', () => {
    for (const hull of Object.keys(CHASSIS) as ChassisId[]) {
      const o = endlessWorldOptions(7, hull, ...FIELD);
      expect(o.behemoth).toEqual(newRun(7, hull).behemoth);
      expect(o.recipe!.approach).toBeNull();
      expect(o.objective).toBeUndefined();
    }
    const w = endless(7);
    expect(w.threat).toBe(ENCOUNTER.baseThreat * DIFFICULTIES.easy.threat);
    expect(w.threat).toBe(endlessThreat(0));
    expect(w.endless).toEqual({ line: 0, nextX: START_X + ENDLESS.lineSpacing, startLine: 0, doctrine: 'combined' });
    // Combined arms on its ground, less the units kept out of a run's opening (as its opening battle is).
    const biome = w.terrain.recipe.biome;
    const mix = encounterMix('combined', biome, null);
    expect(w.mix).toEqual(Object.fromEntries(Object.entries(mix).filter(([id]) => !ENEMIES[id as EnemyId].notFirst)));
    expect(Object.keys(w.mix).length).toBeLessThan(Object.keys(mix).length);
    expect(w.exitX).toBe(Infinity);
    expect(w.objective.total).toBe(0);
    expect(w.train).toBeNull();
    expect(w.monolith).toBeNull();
    expect(endlessDistance(w)).toBe(0);
  });

  it('draws one biome, any of the five, and its condition from the seed; practice replaces either', () => {
    const seen = new Set<string>();
    const conditions = new Set<string | null>();
    for (let seed = 1; seed <= 60; seed++) {
      const o = endlessWorldOptions(seed, 'class2', ...FIELD);
      expect(o).toEqual(endlessWorldOptions(seed, 'class2', ...FIELD));
      seen.add(o.recipe!.biome);
      conditions.add(o.condition ?? null);
    }
    expect([...seen].sort()).toEqual([...BIOME_IDS].sort());
    // Clear most of the time, as on the map; a night or a storm otherwise.
    expect(conditions.has(null)).toBe(true);
    expect(conditions.size).toBeGreaterThan(1);
    const o = endlessWorldOptions(3, 'class2', ...FIELD, { biome: 'arctic', condition: 'night' });
    expect(o.recipe!.biome).toBe('arctic');
    expect(o.condition).toBe('night');
    expect(endlessWorldOptions(3, 'class2', ...FIELD, { condition: null }).condition).toBeNull();
    const fitted = newRun(3, 'class2', ['trailer'], {}, ['ammoBunker', null]).behemoth;
    expect(endlessWorldOptions(3, 'lance', ...FIELD, { behemoth: fitted }).behemoth).toBe(fitted);
  });
});

/** The most posts the stretch past `line` can hold: its ground from the first post to its end, at the closest its posts may be. */
function most(line: number): number {
  const d = ENCOUNTER.defenders;
  const gap = Math.max(d.coverDepth, d.spacing[0] / (1 + line * ENDLESS.postDensity));
  return Math.floor((ENDLESS.lineSpacing - d.clearOfExit - d.first[0]) / gap) + 1;
}

describe('the field goes on', () => {
  it('far past where a battle ends: ground ahead, posts met, waves arriving, and nothing piling up', { timeout: 120_000 }, () => {
    const { w, stretches, lines, events } = longDrive();
    // Six battles' length and more, with no extraction.
    expect(w.behemoth.x).toBeGreaterThan(START_X + 6 * RUN.battleLength);
    expect(endlessDistance(w)).toBeGreaterThanOrEqual(6 * 2500 + 400);
    expect(lines.map((l) => l.line)).toEqual([1, 2, 3, 4, 5, 6]);
    expect(w.extractedAt).toBeNull();
    expect(events.has('extracted')).toBe(false);
    // The ground: made ahead of the frame, dropped behind it.
    const ts = TERRAIN_GEN.tileSize;
    expect(w.terrain.tile(Math.floor(frameRight(w.frame) / ts) + 2, 3)).toBeDefined();
    expect(w.terrain.tile(Math.floor(START_X / ts), 3)).toBeUndefined();
    // Every stretch is a fight, the last included: posts met, waves called, units arriving.
    expect(stretches).toHaveLength(7);
    for (const s of stretches.slice(0, 6)) {
      expect(s.met, `posts met past line ${s.line}`).toBeGreaterThanOrEqual(4);
      expect(s.waves, `waves past line ${s.line}`).toBeGreaterThanOrEqual(2);
      expect(s.arrivals, `arrivals past line ${s.line}`).toBeGreaterThan(10);
    }
    expect(stretches[6]!.arrivals).toBeGreaterThan(0);
    // Memory: fixed bounds from the second stretch on, however far it has come, but for what follows the
    // stretch: its posts, as many as its ground holds, and the live enemies, which follow its threat (the
    // alert clock's cap is the threat × 1.75). (Seen on this drive, Dec 22, at 2.5 a line: 5 chunks, 28
    // enemies at line 5 (18.45), 29 posts waiting at line 6, 12 rounds, 51 fires, 25 smoke, 3 spent tiles, 11 events a step.)
    for (const s of stretches.slice(1)) {
      const at = `past line ${s.line}`;
      expect(s.chunks, at).toBeLessThanOrEqual(6);
      expect(s.enemies, at).toBeLessThanOrEqual(Math.max(30, 2 * s.threat));
      // Two stretches' posts at most: the one being fought and the one laid ahead, as many as each can hold at its posts' closest.
      expect(s.posts, at).toBeLessThanOrEqual(most(s.line) + most(s.line + 1));
      expect(s.projectiles, at).toBeLessThanOrEqual(80);
      expect(s.fires, at).toBeLessThanOrEqual(FIRE.maxTiles);
      expect(s.smoke, at).toBeLessThanOrEqual(2 * FIRE.maxTiles);
      expect(s.spent, at).toBeLessThanOrEqual(40);
      expect(s.events, at).toBeLessThanOrEqual(80);
    }
  });
});

describe('far past where any hull has driven', () => {
  // The bots' furthest is about line 23 (the Dreadnought's best on the old ramp, Dec 15: 11,764 m at ten units a metre); on today's the bench's
  // hulls die past line 4 or 5 (Dec 22). What follows the threat grows with the line and nothing else bounds it, but in proportion:
  // measured Dec 29 (seeds 1 to 3), 3.2 to 3.4 units laid in the two stretches a point of threat at lines 1,000 to
  // 100,000, and live units at 0.42, 0.38, and 0.37 of the threat in 45 to 60 s at lines 250, 400, and 1,000.
  // 24 s here in a whole run: the deploy's runner is up to five times slower, so ten times that.
  it('every number finite, and what is laid and what is live in proportion to the threat, no more', { timeout: 300_000 }, () => {
    for (const line of [250, 1000, 1e6, 1e9, 1e15]) {
      const threat = endlessThreat(line);
      for (const n of [threat, threat * ENCOUNTER.alert.cap, alertWaveBudget(threat, 1), alertWaveBudget(threat, 1000), alertInterval(1000), endlessLineX(line)]) expect(Number.isFinite(n), `line ${line}`).toBe(true);
    }
    for (const line of [250, 1000, 10_000]) {
      const w = quiet(3, 'class2', { startLine: line });
      expect(w.encounter.posts.length).toBeLessThanOrEqual(most(line) + most(line + 1));
      expect(w.encounter.posts.reduce((s, p) => s + p.units.length, 0), `line ${line}`).toBeLessThanOrEqual(4 * w.threat);
    }
    // A god-mode drive from line 250, past its first wave: the queue held to the cap, the live units to half the threat.
    for (const seed of [1, 2, 3]) {
      const w = endless(seed, 'class2', { startLine: 250 });
      w.behemoth.invulnerable = true;
      const cap = w.threat * ENCOUNTER.alert.cap;
      let live = 0;
      let waves = 0;
      for (let i = 0; i < 40 * 60; i++) {
        stepWorld(w, demoCommand(w));
        waves += w.events.filter((e) => e.type === 'alert').length;
        w.events.length = 0;
        const a = w.encounter.alert;
        expect([a.queue, a.next, liveThreat(w), w.behemoth.x].every(Number.isFinite)).toBe(true);
        expect(a.queue).toBeLessThanOrEqual(cap);
        live = Math.max(live, w.enemies.filter((e) => e.alive).length);
      }
      expect(waves, `seed ${seed}`).toBeGreaterThan(0);
      expect(live, `seed ${seed}`).toBeGreaterThan(30);
      expect(live, `seed ${seed}`).toBeLessThanOrEqual(0.5 * w.threat);
    }
  });
});

describe('the ramp', () => {
  it('raises the threat a step at every line, without a cap', { timeout: 120_000 }, () => {
    expect(endlessThreat(0)).toBe(ENCOUNTER.baseThreat * DIFFICULTIES.easy.threat);
    for (const n of [1, 2, 9, 400]) expect(endlessThreat(n)).toBeCloseTo(endlessThreat(0) + n * ENDLESS.threatStep, 9);
    // Five times the step it was built with (the user's, Dec 22): the first line (8.45) is already past Normal's opening (6.475), the third as hard as the fifteenth was.
    expect([1, 2, 3, 400].map((n) => endlessThreat(n))).toEqual([8.45, 10.95, 13.45, 1005.95].map((t) => expect.closeTo(t, 9)));
    expect(endlessThreat(3)).toBeCloseTo(5.95 + 15 * 0.5, 9);
    // On the long drive: each stretch was fought at its line's threat, and each line said so.
    const { stretches, lines } = longDrive();
    expect(stretches.map((s) => s.threat)).toEqual([0, 1, 2, 3, 4, 5, 6].map(endlessThreat));
    expect(lines.map((l) => l.threat)).toEqual([1, 2, 3, 4, 5, 6].map(endlessThreat));
    // The lines are where they were: 5,000 units apart (2,500 m).
    expect(lines.map((l) => l.x)).toEqual([1, 2, 3, 4, 5, 6].map(endlessLineX));
    expect([1, 2, 6].map(endlessLineX)).toEqual([1, 2, 6].map((n) => START_X + n * 5000));
  });

  it('sizes a stretch’s posts by its own threat and doctrine, the same every time for a seed', () => {
    const d = ENCOUNTER.defenders;
    for (const start of [0, 3, 40]) {
      const w = quiet(5, 'class2', { startLine: start });
      const from = endlessLineX(start);
      expect(w.encounter.posts).toEqual(quiet(5, 'class2', { startLine: start }).encounter.posts);
      stretchPosts(w).forEach((posts, k) => {
        const line = start + k;
        const scale = DOCTRINES[endlessDoctrine(5, line)].posts ?? 1;
        const lo = from + k * ENDLESS.lineSpacing;
        expect(posts.length, `posts past line ${line}`).toBeGreaterThanOrEqual(5);
        for (const p of posts) {
          // Laid like a battle's: clear of the line behind and of the line ahead.
          expect(p.x).toBeGreaterThanOrEqual(lo + d.first[0]);
          expect(p.x).toBeLessThan(lo + ENDLESS.lineSpacing - d.clearOfExit);
          expect(threatOf(p.units) + (p.guards ?? 0) * ENEMIES.gunTruck.threat).toBeLessThanOrEqual(endlessThreat(line) * scale * d.share[1] + 1e-9);
        }
      });
    }
    // A late stretch holds far more than the first.
    const total = (w: World) => stretchPosts(w)[0].reduce((s, p) => s + threatOf(p.units), 0);
    expect(total(quiet(5, 'class2', { startLine: 40 }))).toBeGreaterThan(2.5 * total(quiet(5)));
    // The stretch after a line crossed is laid as the one a run started there has.
    const driven = quiet(5);
    cross(driven);
    const ahead = driven.encounter.posts.filter((p) => p.x >= driven.endless!.nextX);
    expect(ahead.map((p) => p.units)).toEqual(stretchPosts(quiet(5, 'class2', { startLine: 1 }))[1].map((p) => p.units));
    // Another seed lays other posts.
    expect(quiet(6).encounter.posts).not.toEqual(quiet(5).encounter.posts);
  });

  it('lays more posts a stretch line by line, never overlapping, never on a line, until the ground is full', () => {
    const d = ENCOUNTER.defenders;
    const counts = (seed: number, line: number) => stretchPosts(quiet(seed, 'class2', { startLine: line })).map((ps) => ps.length);
    for (const seed of [1, 2, 3, 4]) {
      // The opening stretch holds what a battle of its ground holds: posts the battle's gap apart.
      const [first] = stretchPosts(quiet(seed));
      for (let i = 1; i < first.length; i++) expect(first[i]!.x - first[i - 1]!.x).toBeGreaterThanOrEqual(d.spacing[0]);
      // Then more a stretch as the lines go by, still rising well past the fifth, and full far out.
      const [n0, n1] = counts(seed, 0) as [number, number];
      const [n5, n10, n20] = [5, 10, 20].map((line) => counts(seed, line)[0]!);
      expect(n1, `seed ${seed}`).toBeGreaterThan(n0);
      expect(n5, `seed ${seed}`).toBeGreaterThan(n1);
      expect(n10, `seed ${seed}`).toBeGreaterThan(n5!);
      expect(n20, `seed ${seed}`).toBeGreaterThan(n10!);
      for (const line of [0, 1, 5, 10, 20, 30, 400]) {
        const w = quiet(seed, 'class2', { startLine: line });
        const posts = w.encounter.posts;
        // Every post on its stretch's ground: clear of the line behind, its troops' depth clear of the line ahead.
        stretchPosts(w).forEach((ps, k) => {
          const lo = endlessLineX(line + k);
          for (const p of ps) {
            expect(p.x).toBeGreaterThanOrEqual(lo + d.first[0]);
            expect(p.x).toBeLessThan(lo + ENDLESS.lineSpacing - d.clearOfExit);
            expect(p.x + d.coverDepth).toBeLessThan(lo + ENDLESS.lineSpacing);
          }
        });
        // None overlaps the next: a post's troops dig in up to its depth beyond its line.
        for (let i = 1; i < posts.length; i++) expect(posts[i]!.x - posts[i - 1]!.x, `seed ${seed}, line ${line}`).toBeGreaterThanOrEqual(d.coverDepth - 1e-9);
        if (line < 30) continue;
        // Full: every gap is a post's depth, from the first post to the end of the ground.
        const [ps] = stretchPosts(w);
        for (let i = 1; i < ps.length; i++) expect(ps[i]!.x - ps[i - 1]!.x).toBeCloseTo(d.coverDepth, 6);
        expect(ps.at(-1)!.x + d.coverDepth).toBeGreaterThanOrEqual(endlessLineX(line) + ENDLESS.lineSpacing - d.clearOfExit);
        expect(ps[0]!.x).toBeLessThanOrEqual(endlessLineX(line) + d.first[1]);
      }
    }
    // Full from line 26 (0.2 a line): its gap and the 400th's are the same.
    expect(ENDLESS.postDensity).toBe(0.2);
    const gaps = (line: number) => {
      const [ps] = stretchPosts(quiet(2, 'class2', { startLine: line }));
      return ps.slice(1).map((p, i) => p.x - ps[i]!.x);
    };
    expect(gaps(26).every((g) => Math.abs(g - d.coverDepth) < 1e-6)).toBe(true);
    expect(gaps(25).some((g) => g > d.coverDepth + 1)).toBe(true);
  });

  it('spreads a stretch’s threat over its posts: the ramp’s, met in more places, not doubled', () => {
    // What the battle's planner would lay on the stretch, at its gap: the stretch's threat as the ramp gives it.
    const battle = (seed: number, line: number) => {
      const w = quiet(seed, 'class2', { startLine: line });
      const f = battleForces(endlessThreat(line), endlessDoctrine(seed, line), w.terrain.recipe.biome, null);
      const from = endlessLineX(line);
      return planDefenders(hashSeed(seed, 0xe2f0, line), { ...f, postScale: f.postScale * MODES.assault.posts }, from, from + ENDLESS.lineSpacing);
    };
    const laid = (ps: DefenderPost[]) => ps.reduce((s, p) => s + threatOf(p.units), 0);
    // Twelve seeds a line (six until the Hedgehog and the Scorcher moved the mixes: line 20's six then came to 0.74, its twelve to 0.79).
    // Both at Gen 1 (`enemyGen: 1`): the battle's planner has no sector here, and a higher generation buys fewer units (SPEC §8.2a).
    for (const line of [5, 10, 20]) {
      let ours = 0;
      let theirs = 0;
      for (const seed of [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12]) {
        ours += laid(stretchPosts(quiet(seed, 'class2', { startLine: line, enemyGen: 1 }))[0]);
        theirs += laid(battle(seed, line));
      }
      expect(ours / theirs, `line ${line}`).toBeGreaterThan(0.75);
      expect(ours / theirs, `line ${line}`).toBeLessThan(1.25);
    }
  });

  it('draws the doctrine again at each line, from the seed and the line', () => {
    const drawn = (seed: number) => Array.from({ length: 40 }, (_, i) => endlessDoctrine(seed, i));
    expect(drawn(9)).toEqual(drawn(9));
    expect(drawn(9)).not.toEqual(drawn(10));
    expect(drawn(9)[0]).toBe('combined');
    expect(new Set(drawn(9)).size).toBe(Object.keys(DOCTRINES).length);
    const w = quiet(9);
    const biome = w.terrain.recipe.biome;
    for (let n = 1; n <= 8; n++) {
      const ev = cross(w);
      const doctrine = endlessDoctrine(9, n);
      expect(ev.doctrine).toBe(doctrine);
      expect(w.endless!.doctrine).toBe(doctrine);
      // The waves follow it: its mix (sappers and all, past the opening; never the scrambler, which only a post buys), and its split.
      const { scrambler: _, ...waves } = encounterMix(doctrine, biome, null);
      expect(w.mix).toEqual(waves);
      expect(w.encounter.waveScale).toBe(DOCTRINES[doctrine].waves ?? 1);
      expect(w.threat).toBe(endlessThreat(n));
    }
  });

  it('starts the alert clock over at a line: wave 1 again, after its usual delay', () => {
    const w = endless(4, 'class2', { condition: null });
    w.behemoth.invulnerable = true;
    const a = w.encounter.alert;
    const before = run(w, 70 * 60).filter((e) => e.type === 'alert');
    expect(before.map((e) => e.wave)).toEqual([1, 2]);
    const live = w.enemies.length;
    expect(live).toBeGreaterThan(0);
    cross(w);
    expect(a.wave).toBe(0);
    expect(a.next).toBeCloseTo(ENCOUNTER.alert.firstWave, 1);
    expect(a.span).toBe(ENCOUNTER.alert.firstWave);
    // What is on the field stays.
    expect(w.enemies.length).toBeGreaterThanOrEqual(live);
    const after = run(w, (ENCOUNTER.alert.firstWave + 1) * 60).filter((e) => e.type === 'alert');
    expect(after.map((e) => e.wave)).toEqual([1]);
  });
});

describe('a supply line', () => {
  it('is crossed by the hull’s center, once, with its number; the lever brings the next to the hull', () => {
    const w = quiet();
    const b = w.behemoth;
    expect(run(w, 120).some((e) => e.type === 'supplyLine')).toBe(false);
    // The real line, 2,500 m out: put the hull just short of it.
    b.x = w.endless!.nextX - 2;
    w.frame.left = b.x - 80;
    const lines = run(w, 30).filter((e): e is Line => e.type === 'supplyLine');
    expect(lines).toHaveLength(1);
    expect(lines[0]).toMatchObject({ line: 1, x: START_X + ENDLESS.lineSpacing, threat: endlessThreat(1) });
    expect(w.endless).toMatchObject({ line: 1, nextX: START_X + 2 * ENDLESS.lineSpacing });
    // The lever: the next line is at the hull, crossed on the next step, and the one after is 2,500 m on.
    devSupplyLine(w);
    const at = b.x;
    expect(w.endless!.nextX).toBe(at);
    const next = run(w, 1).filter((e): e is Line => e.type === 'supplyLine');
    expect(next.map((l) => l.line)).toEqual([2]);
    expect(w.endless).toMatchObject({ line: 2, nextX: at + ENDLESS.lineSpacing });
    expect(run(w, 600).some((e) => e.type === 'supplyLine')).toBe(false);
    // What lies ahead is the next stretches' fight, laid from here.
    expect(w.encounter.posts.every((p) => p.x > at)).toBe(true);
    expect(w.encounter.posts.some((p) => p.x < at + ENDLESS.lineSpacing)).toBe(true);
  });

  it('rearms every munitions weapon and bunker', () => {
    const fitted = newRun(1, 'class2', ['trailer'], {}, ['ammoBunker', null]).behemoth;
    const w = quiet(1, 'class2', { behemoth: fitted });
    const b = w.behemoth;
    const guns = b.hardpoints.filter((h) => h.ammo !== null && h.weapon?.ammo !== undefined);
    expect(guns.length).toBeGreaterThan(0);
    for (const h of guns) h.ammo = 1;
    const bunker = b.trailer!.bays[0]!;
    if (bunker.def.kind !== 'bunker') throw new Error('no bunker');
    bunker.loads = 0;
    const ev = cross(w);
    for (const h of guns) expect(h.ammo, h.slot.id).toBe(h.weapon!.ammo);
    expect(bunker.loads).toBe(bunker.def.loads);
    expect(ev.rearmed).toBe(guns.length + 1);
    // Nothing more to give at the next.
    expect(cross(w)).toMatchObject({ line: 2, rearmed: 0, repaired: 0 });
  });

  it("rearms to a Gen 3 magazine's fuller count (×1.5: the missile rack's 36)", () => {
    const fitted = newRun(1, 'class2', [], {}, [], { grades: { magazine: 3 }, mods: {} }).behemoth;
    const w = quiet(1, 'class2', { behemoth: fitted });
    const rack = w.behemoth.hardpoints.find((h) => h.slot.id === 'spine')!;
    expect(rack.ammo).toBe(36);
    rack.ammo = 1;
    cross(w);
    expect(rack.ammo).toBe(36);
  });

  it('gives a worn part its share back, to full at most, and leaves what is at zero at zero', () => {
    const fitted = newRun(1, 'class2', ['trailer'], {}, ['ammoBunker', null]).behemoth;
    const w = quiet(1, 'class2', { behemoth: fitted });
    const b = w.behemoth;
    const share = ENDLESS.repair;
    const gun = b.hardpoints.find((h) => h.weapon && h.slot.position !== 'trailer')!;
    const dead = b.hardpoints.find((h) => h.weapon && h !== gun && h.slot.position !== 'trailer')!;
    const t = b.trailer!;
    const bay = t.bays[0]!;
    // Worn: each by its own size.
    b.treads.hp = 0.25 * b.treads.max;
    b.sensors.hp = 0.5 * b.sensors.max;
    b.reactor.hp = 0.1 * b.reactor.max;
    b.armor.frontLeft.hp = 0.3 * b.armor.frontLeft.max;
    gun.integrity.hp = 0.4 * gun.integrity.max;
    t.armor.hp = 0.2 * t.armor.max;
    t.frame.hp = 0.2 * t.frame.max;
    bay.integrity.hp = 0.5 * bay.integrity.max;
    // Nearly whole: capped at full.
    b.fireControl.hp = 0.9 * b.fireControl.max;
    b.armor.left.hp = b.armor.left.max - 1;
    // At zero: an armor zone, a weapon.
    b.armor.rear.hp = 0;
    dead.integrity.hp = 0;
    const ev = cross(w);
    expect(b.treads.hp).toBeCloseTo((0.25 + share) * b.treads.max, 9);
    expect(b.sensors.hp).toBeCloseTo((0.5 + share) * b.sensors.max, 9);
    expect(b.reactor.hp).toBeCloseTo((0.1 + share) * b.reactor.max, 9);
    expect(b.armor.frontLeft.hp).toBeCloseTo((0.3 + share) * b.armor.frontLeft.max, 9);
    expect(gun.integrity.hp).toBeCloseTo((0.4 + share) * gun.integrity.max, 9);
    expect(t.armor.hp).toBeCloseTo((0.2 + share) * t.armor.max, 9);
    // The frame is the trailer add-on's own integrity: mended once, not twice.
    expect(t.frame.hp).toBeCloseTo((0.2 + share) * t.frame.max, 9);
    expect(bay.integrity.hp).toBeCloseTo((0.5 + share) * bay.integrity.max, 9);
    expect(b.fireControl.hp).toBe(b.fireControl.max);
    expect(b.armor.left.hp).toBe(b.armor.left.max);
    expect(b.armor.rear.hp).toBe(0);
    expect(dead.integrity.hp).toBe(0);
    expect(b.armor.frontRight.hp).toBe(b.armor.frontRight.max);
    expect(ev.repaired).toBe(10);
  });

  it('leaves a destroyed drive set destroyed, and mends the ones still turning', () => {
    const hull = (Object.keys(CHASSIS) as ChassisId[]).find((id) => CHASSIS[id].drive.sets.length > 1)!;
    const w = quiet(1, hull);
    const b = w.behemoth;
    damageComponent(b, 'treads', 1e6, w.events, 'none');
    b.drive[0]!.hp = 0.5 * b.drive[0]!.max;
    expect(b.immobilized).toBe(false);
    expect(cross(w).repaired).toBe(1);
    expect(b.treads.hp).toBe(0);
    expect(b.drive[0]!.hp).toBeCloseTo((0.5 + ENDLESS.repair) * b.drive[0]!.max, 9);
  });

  it('is not crossed by a hull that can’t move, and puts out no reactor fuse', () => {
    const w = quiet();
    const b = w.behemoth;
    damageComponent(b, 'reactor', 1e6, w.events, 'none');
    expect(b.reactorFuse).not.toBeNull();
    devSupplyLine(w);
    const events = run(w, 30);
    expect(events.some((e) => e.type === 'supplyLine')).toBe(false);
    expect(b.reactor.hp).toBe(0);
    expect(b.reactorFuse).not.toBeNull();
    expect(w.endless!.line).toBe(0);
  });
});

describe('no end but the detonation', () => {
  it('has no extraction, by driving or by the dev lever', () => {
    const w = quiet();
    devExtract(w);
    expect(w.exitX).toBe(Infinity);
    w.behemoth.x += 3 * RUN.battleLength;
    expect(run(w, 120).some((e) => e.type === 'extracted')).toBe(false);
    expect(w.extractedAt).toBeNull();
  });

  it('Immobilized: the last stand, the blast, and the distance where the hull stopped', { timeout: 60_000 }, () => {
    const w = endless(2, 'class2', { condition: null });
    const b = w.behemoth;
    run(w, 20 * 60);
    damageComponent(b, 'treads', 1e6, w.events, 'none');
    const events = run(w, 10 * 60);
    expect(events.some((e) => e.type === 'lastStand')).toBe(true);
    expect(w.lastStand).not.toBeNull();
    expect(b.vx).toBe(0);
    const stopped = endlessDistance(w);
    expect(stopped).toBeGreaterThan(40);
    // The last stand's waves come on; nothing ends it but the reactor (here, helped along after a minute).
    const stand: SimEvent[] = [];
    for (let s = 0; s < 120 && !b.destroyed; s++) {
      if (s === 60) damageComponent(b, 'reactor', 1e6, w.events, 'none');
      stand.push(...run(w, 60));
    }
    expect(stand.some((e) => e.type === 'wave')).toBe(true);
    expect(stand.some((e) => e.type === 'supplyLine' || e.type === 'extracted')).toBe(false);
    expect(stand.filter((e) => e.type === 'detonation')).toHaveLength(1);
    expect(b.destroyed).toBe(true);
    expect(w.extractedAt).toBeNull();
    expect(endlessDistance(w)).toBe(stopped);
    expect(w.stats.kills).toBeGreaterThanOrEqual(w.stats.blastKills);
  });
});

describe('the score', () => {
  it('is the distance, the salvage earned at a salvage point’s worth, and a blast kill’s worth for each the blast took, in metres', () => {
    // A point of salvage is worth 3.75 m and a blast kill 250 m: their worth in world units, shown at `SCALE`.
    expect([ENDLESS.salvage / SCALE.unitsPerMetre, ENDLESS.blastKill / SCALE.unitsPerMetre]).toEqual([3.75, 250]);
    expect(endlessScore({ distance: 1234, salvage: 400, blastKills: 6 })).toEqual({ distance: 1234, salvage: 1500, blast: 1500, total: 4234 });
    expect(endlessScore({ distance: 0, salvage: 0, blastKills: 0 })).toEqual({ distance: 0, salvage: 0, blast: 0, total: 0 });
    expect(endlessScore({ distance: 500, salvage: 0, blastKills: 0 }).total).toBe(500);
    // Whole metres: a part's fraction is dropped (3 points are 11.25 m).
    expect(endlessScore({ distance: 7, salvage: 3, blastKills: 0 })).toEqual({ distance: 7, salvage: 11, blast: 0, total: 18 });
    expect([ENDLESS.salvage, ENDLESS.blastKill, ENDLESS.threatStep, ENDLESS.repair, ENDLESS.lineSpacing, ENDLESS.postDensity]).toEqual([7.5, 500, 2.5, 0.35, 5000, 0.2]);
  });

  /** A run's score by the rule before Dec 26, 2026: ten units a metre, 0.75 m a point of salvage, 50 m a blast kill. */
  const oldScore = (units: number, salvage: number, blastKills: number) => Math.floor(units / 10) + Math.floor(salvage * 0.75 + 1e-9) + blastKills * 50;
  /** The same run's score now, from where the hull stopped (world units past the start). */
  const newScore = (units: number, salvage: number, blastKills: number) => {
    const w = endless(8, 'class2');
    w.behemoth.x = START_X + units;
    return endlessScore({ distance: endlessDistance(w), salvage, blastKills }).total;
  };

  it('is five times what the same run scored before, to within a metre of rounding in each part', () => {
    // A fixed run: 58,184 units, 2,310 salvage, 14 blast kills. Before: 5,818 + 1,732 + 700.
    expect(oldScore(58184, 2310, 14)).toBe(8250);
    expect(newScore(58184, 2310, 14)).toBe(29092 + 8662 + 3500);
    expect(5 * 8250).toBe(41250);
    // Each part is whole metres of its own, so the new one is up to four metres over five times the old in each floored part.
    for (const [u, s, k] of [[58184, 2310, 14], [0, 0, 0], [9, 1, 0], [123457, 77, 3], [2000999, 1234567, 1234]] as const) {
      const d = newScore(u, s, k) - 5 * oldScore(u, s, k);
      expect(d, `${u} ${s} ${k}`).toBeGreaterThanOrEqual(0);
      expect(d, `${u} ${s} ${k}`).toBeLessThanOrEqual(8);
    }
  });

  it('ranks a set of runs as the old rule did', () => {
    const runs: [number, number, number][] = [];
    for (let i = 0; i < 60; i++) runs.push([(i * 7919) % 90001, (i * 104729) % 5003, i % 7]);
    const by = (score: (u: number, s: number, k: number) => number) => runs.map((r, i) => [score(...r), i] as const);
    const before = by(oldScore);
    const after = by(newScore);
    // Any two whose old scores are apart by more than a metre's rounding stand in the same order.
    for (const [a, i] of before)
      for (const [b, j] of before) if (a - b >= 2) expect(after[i]![0], `run ${i} over run ${j}`).toBeGreaterThan(after[j]![0]);
  });

  it('kills add nothing of their own: a run with many kills and no salvage scores its distance and its blast', () => {
    const w = endless(8, 'class2');
    w.behemoth.x = START_X + 2345 * SCALE.unitsPerMetre;
    w.stats.kills = 900;
    w.stats.blastKills = 4;
    w.stats.salvage = 0;
    expect(endlessScore({ distance: endlessDistance(w), salvage: w.stats.salvage, blastKills: w.stats.blastKills })).toEqual({ distance: 2345, salvage: 0, blast: 1000, total: 3345 });
    expect(Object.keys(ENDLESS)).not.toContain('kill');
  });
});

describe('a start at a later line', () => {
  it('has that line’s threat, doctrine, and distance, on the ground a run reaches there', () => {
    const w = endless(8, 'class2', { startLine: 4 });
    expect(w.behemoth.x).toBe(endlessLineX(4));
    expect(endlessLineX(4)).toBe(START_X + 4 * ENDLESS.lineSpacing);
    expect(endlessDistance(w)).toBe(4 * 2500);
    expect(w.threat).toBe(endlessThreat(4));
    expect(w.endless).toEqual({ line: 4, nextX: endlessLineX(5), startLine: 4, doctrine: endlessDoctrine(8, 4) });
    const { scrambler: _, ...waves } = encounterMix(endlessDoctrine(8, 4), w.terrain.recipe.biome, null);
    expect(w.mix).toEqual(waves);
    // The same ground: the tiles a run from the start has there.
    const from0 = endless(8);
    from0.terrain.ensure(endlessLineX(4), endlessLineX(4) + 200);
    const col = Math.floor(endlessLineX(4) / TERRAIN_GEN.tileSize);
    for (let c = col; c < col + 10; c++) for (let r = 0; r < 21; r++) expect(w.terrain.tile(c, r)!.mat).toBe(from0.terrain.tile(c, r)!.mat);
    // The next line crossed is 5.
    w.encounter.off = true;
    expect(cross(w).line).toBe(5);
    expect(w.endless!.line - w.endless!.startLine).toBe(1);
  });
});

describe('determinism', () => {
  function script(seed: number): string {
    const w = endless(seed, 'skimmer');
    w.behemoth.invulnerable = true;
    const lines: number[] = [];
    for (let i = 0; lines.length < 3 && i < 200_000; i++) {
      stepWorld(w, demoCommand(w));
      for (const ev of w.events) if (ev.type === 'supplyLine') lines.push(w.tick);
      w.events.length = 0;
    }
    const b = w.behemoth;
    return JSON.stringify({ lines, x: b.x, y: b.y, vx: b.vx, k: w.stats, threat: w.threat, mix: w.mix, endless: w.endless, posts: w.encounter.posts, alert: w.encounter.alert, e: w.enemies.map((e) => [e.def.id, e.x, e.y, e.hp]), r: w.rng.state });
  }

  it('the same seed and inputs give the same run, over three lines; another seed, another run', { timeout: 120_000 }, () => {
    const a = script(21);
    expect(JSON.parse(a).lines).toHaveLength(3);
    expect(script(21)).toBe(a);
    expect(script(22)).not.toBe(a);
  });

  it('leaves a Directive battle as it was: no lines, its own posts, its extraction', () => {
    const w = createWorld({ seed: 5, frameWidth: FIELD[0], fieldRows: FIELD[1] });
    expect(w.endless).toBeNull();
    expect(w.exitX).toBe(START_X + RUN.battleLength);
    expect(w.encounter.posts.length).toBeGreaterThan(0);
    expect(w.encounter.posts.every((p) => p.x < w.exitX)).toBe(true);
    const posts = structuredClone(w.encounter.posts);
    devSupplyLine(w);
    expect(w.encounter.posts).toEqual(posts);
    w.encounter.off = true;
    w.behemoth.x = w.exitX - 2;
    const events = run(w, 30);
    expect(events.some((e) => e.type === 'supplyLine')).toBe(false);
    expect(events.some((e) => e.type === 'extracted')).toBe(true);
  });
});
