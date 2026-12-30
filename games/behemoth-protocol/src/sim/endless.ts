import { BIOME_IDS, type BiomeId } from '../content/biomes';
import { ARMOR_ARCS, type ChassisId } from '../content/chassis';
import { CONDITION_IDS, CONDITIONS, type ConditionId } from '../content/conditions';
import { DIFFICULTIES } from '../content/difficulties';
import { DOCTRINE_IDS, DOCTRINES, type DoctrineId } from '../content/doctrines';
import { ENEMIES, type EnemyId } from '../content/enemies';
import { MODES } from '../content/modes';
import type { Gen } from '../content/upgrades';
import { CONDITION, ENCOUNTER, ENDLESS, SCALE, TERRAIN_GEN, TRENCH } from '../content/tuning';
import { fullLoad, hitched, mobile, type BehemothState, type Integrity } from './behemoth';
import { resetChaser } from './chaser';
import { battleForces, planDefenders, type Forces } from './encounter';
import { Rng, hashSeed } from './rng';
import { newRun, type BehemothSnapshot } from './run';
import { withoutScrambler } from './scrambler';
import { enemyGens } from './spawner';
import { START_X, type World, type WorldOptions } from './world';

/**
 * No extraction, the endless run (SPEC §3.2): one battlefield without an end. The ground was always
 * generated ahead of the frame and dropped behind it; what this adds is the fight to go with it. The
 * field is cut into **stretches** by a **supply line** every `ENDLESS.lineSpacing`, and each stretch
 * is fought like one battle: its own threat (`endlessThreat`, a step up a line, without a cap), its
 * own doctrine (`endlessDoctrine`), its own posts (`planStretch`, the battle's planner on the
 * stretch's ground), and the alert clock from the top. Crossing a line rearms and repairs the hull
 * (`stepSupplyLine`). There is no extraction line (`World.exitX` is `Infinity`), so nothing ends the
 * world but the reactor. Every draw is on a stream of the run seed's and a line's number: the same
 * seed is the same run, and a Directive battle draws exactly what it always did. The enemy's
 * generations (SPEC §8.2a) count the supply lines as sectors: past line n, sector n + 1's odds.
 */

/** `WorldOptions.endless`: what makes a world endless. */
export interface EndlessOptions {
  /** The supply line the run starts at (a whole number; 0: the run's start). */
  startLine: number;
  /** Practice (`?dig`): every post that could dig a trench does, or none does, in every stretch; missing, each stretch's doctrine's (SPEC §4.5). */
  dig?: Dig;
  /** Practice (`?enemygen`): every unit bought at this generation where the threat can pay it (1: nothing drawn); missing, each line's odds (SPEC §8.2a). */
  enemyGen?: Gen;
}

/** Practice's word on trenches (`?dig`, SPEC §4.5): every post that could dig one does, or none does. */
export type Dig = 'every' | 'none';

/** `World.endless`: an endless world's supply lines. */
export interface EndlessState {
  /** The number of the last supply line crossed, counted from the run's start (0 before the first; a start line's is included). */
  line: number;
  /** World x of the next supply line (line `line + 1`). */
  nextX: number;
  /** The line the run started at (`EndlessOptions.startLine`): `line - startLine` lines have been crossed. */
  startLine: number;
  /** The doctrine of the stretch being fought (drawn at the last line; `World.mix` and the encounter's wave split are its). */
  doctrine: DoctrineId;
  /** `EndlessOptions.dig`, for each stretch's posts as they are laid. */
  dig?: Dig;
  /** `EndlessOptions.enemyGen`, for each stretch's posts and the waves. */
  enemyGen?: Gen;
}

/** What an endless run is started with in place of what its seed gives (practice). */
export interface EndlessOverrides {
  /** The hull as it starts, in place of the chassis' stock loadout. */
  behemoth?: BehemothSnapshot;
  biome?: BiomeId;
  /** `null`: a clear run. */
  condition?: ConditionId | null;
  /** Start at this supply line (default 0), with its threat and its distance. */
  startLine?: number;
  /** Every post digs or none does (`EndlessOptions.dig`). */
  dig?: Dig;
  /** Every unit at this generation (`EndlessOptions.enemyGen`). */
  enemyGen?: Gen;
}

/**
 * The world options for an endless run of `seed` on `hull`, on a field `fieldRows` tiles across: the
 * hull's stock loadout, one biome (any, evenly) and its condition (the map's odds) drawn from the
 * seed for the whole run, an Assault's open field with no approach, and the first stretch's forces.
 */
export function endlessWorldOptions(seed: number, hull: ChassisId, frameWidth: number, fieldRows: number, over: EndlessOverrides = {}): WorldOptions {
  const s = seed >>> 0;
  const biome = over.biome ?? new Rng(hashSeed(s, 0xe2b1)).pick(BIOME_IDS);
  const startLine = Math.max(0, Math.floor(over.startLine ?? 0));
  return {
    seed: s,
    recipe: { biome, approach: null },
    frameWidth,
    fieldRows,
    behemoth: over.behemoth ?? newRun(s, hull).behemoth,
    ...stretchForces(s, biome, startLine, over.dig),
    condition: over.condition !== undefined ? over.condition : endlessCondition(s, biome),
    endless: { startLine, ...(over.dig ? { dig: over.dig } : {}), ...(over.enemyGen ? { enemyGen: over.enemyGen } : {}) },
  };
}

/** The run's condition: none, or one weighted by the biome, as the map draws a battle node's (`CONDITION`). */
function endlessCondition(seed: number, biome: BiomeId): ConditionId | null {
  const rng = new Rng(hashSeed(seed, 0xe2c0));
  if (!rng.chance(CONDITION.chance)) return null;
  const id = rng.weighted(CONDITION_IDS, (c) => CONDITIONS[c].weight[biome])!;
  return id === 'storm' && rng.chance(CONDITION.lightning.chance[biome]) ? 'thunderstorm' : id;
}

/** The threat past supply line `line`: Easy's opening battle's, and `ENDLESS.threatStep` more a line, without a cap. */
export function endlessThreat(line: number): number {
  return ENCOUNTER.baseThreat * DIFFICULTIES.easy.threat + line * ENDLESS.threatStep;
}

/** The defenders' doctrine past supply line `line`: combined arms from the start, then drawn at each line by the doctrines' weights (as the map draws a battle's). */
export function endlessDoctrine(seed: number, line: number): DoctrineId {
  if (line === 0) return 'combined';
  return new Rng(hashSeed(seed, 0xe2d0, line)).weighted(DOCTRINE_IDS, (id) => DOCTRINES[id].weight)!;
}

/**
 * What the stretch past line `line` is fought with: one battle's forces, of its threat and doctrine, its
 * posts digging trenches at the doctrine's chance (SPEC §4.5) or as practice says (`dig`).
 */
function stretchForces(seed: number, biome: BiomeId, line: number, dig?: Dig): Forces {
  const doctrine = endlessDoctrine(seed, line);
  const forces = battleForces(endlessThreat(line), doctrine, biome, null);
  // The run's opening stretch is fought, like a run's opening battle (`battleWorldOptions`), without the units kept out of it, and with no trench.
  if (line === 0) forces.mix = Object.fromEntries(Object.entries(forces.mix).filter(([id]) => !ENEMIES[id as EnemyId].notFirst));
  const chance = dig === 'every' ? 1 : dig === 'none' || line === 0 ? undefined : TRENCH.dig[doctrine];
  return chance === undefined ? forces : { ...forces, dig: chance };
}

/** World x of supply line `line` (0: where the run starts). */
export function endlessLineX(line: number): number {
  return START_X + line * ENDLESS.lineSpacing;
}

/**
 * The range of the gap between posts past line `line`: the battle's divided by 1 + `ENDLESS.postDensity`
 * a line, each end no closer than a post's depth (`coverDepth`), where the next would overlap it. Line 0's is the battle's.
 */
function stretchSpacing(line: number): [number, number] {
  const { spacing, coverDepth } = ENCOUNTER.defenders;
  const k = 1 + line * ENDLESS.postDensity;
  return [Math.max(coverDepth, spacing[0] / k), Math.max(coverDepth, spacing[1] / k)];
}

/**
 * Lays the posts of the stretch past line `line`, which starts at world x `from`, behind those
 * already waiting: the battle's own planner (`planDefenders`) on a seed of the run's and the
 * stretch's, so the same run always has the same posts. Like a battle's, they keep clear of the
 * stretch's far end, so no post stands on a supply line. They come closer together line by line
 * (`stretchSpacing`), and each is smaller by as much as the gap shrank, so the stretch's threat
 * (the ramp's) is met in more places, not doubled. Its units are bought as it is laid, a stretch
 * ahead, so their generations are rolled by `gens` (SPEC §8.2a), the odds of the lines crossed by then
 * (`World.gens`): the posts past line n + 1 by sector n + 1's, laid as line n is crossed.
 */
export function planStretch(w: World, line: number, from: number, dig = w.endless?.dig, gens = w.gens): void {
  const forces = { ...stretchForces(w.seed, w.terrain.recipe.biome, line, dig), ...(gens ? { gens } : {}) };
  const spacing = stretchSpacing(line);
  const [lo, hi] = ENCOUNTER.defenders.spacing;
  // The posts' mean gap over the battle's: exactly 1 at line 0, whose posts are what they always were.
  const postScale = forces.postScale * MODES.assault.posts * ((spacing[0] + spacing[1]) / (lo + hi));
  w.encounter.posts.push(...planDefenders(hashSeed(w.seed, 0xe2f0, line), { ...forces, postScale }, from, from + ENDLESS.lineSpacing, spacing));
}

/**
 * An endless world's supply lines as it starts, with the hull on line `startLine`. The posts of the
 * stretch it is in and of the one after are laid: always a whole stretch ahead, so a post is never
 * late for the frame. Both, and the waves until the next line, roll their generations by sector
 * `startLine + 1`'s odds (`World.gens`; none at line 0).
 */
export function createEndless(w: World, { startLine, dig, enemyGen }: EndlessOptions): EndlessState {
  const nextX = w.behemoth.x + ENDLESS.lineSpacing;
  const gens = enemyGens(w.seed, startLine + 1, enemyGen);
  if (gens) w.gens = gens;
  planStretch(w, startLine, w.behemoth.x, dig, gens);
  planStretch(w, startLine + 1, nextX, dig, gens);
  // A run started at a later line never passed the city sidings behind it (`stepSidings`).
  w.sidingsTo = Math.max(0, Math.floor(w.frame.left / (TERRAIN_GEN.chunkCols * TERRAIN_GEN.tileSize)));
  return { line: startLine, nextX, startLine, doctrine: endlessDoctrine(w.seed, startLine), ...(dig ? { dig } : {}), ...(enemyGen ? { enemyGen } : {}) };
}

/**
 * The hull's center passing the next supply line while it can move, at any speed (as the extraction
 * line is crossed): it is rearmed and repaired, and the next stretch's fight begins. The threat steps
 * up, the doctrine is drawn again, the waves' generations (and the posts of the stretch laid now) are
 * rolled by the next sector's odds, and the alert clock starts over (wave 1 after its usual delay; what is on the field or already sent
 * stays). Nothing in a world that isn't endless.
 */
export function stepSupplyLine(w: World): void {
  const e = w.endless;
  const b = w.behemoth;
  if (!e || !mobile(b) || b.x < e.nextX) return;
  const x = e.nextX;
  e.line++;
  e.nextX += ENDLESS.lineSpacing;
  const rearmed = rearm(b);
  const repaired = repair(b, ENDLESS.repair);
  const forces = stretchForces(w.seed, w.terrain.recipe.biome, e.line);
  e.doctrine = endlessDoctrine(w.seed, e.line);
  w.threat = forces.threat;
  // (Without the scrambler, which only a post buys: `withoutScrambler`.)
  w.mix = withoutScrambler(forces.mix);
  w.encounter.waveScale = forces.waveScale;
  // The waves' stream goes on from line to line; it is made at the first line that can draw.
  if (w.gens) w.gens.sector = e.line + 1;
  else {
    const gens = enemyGens(w.seed, e.line + 1, e.enemyGen);
    if (gens) w.gens = gens;
  }
  const a = w.encounter.alert;
  a.wave = 0;
  a.span = a.next = ENCOUNTER.alert.firstWave / a.pace;
  planStretch(w, e.line + 1, e.nextX);
  // The brake's count starts again, as a new battle's would (SPEC §7.14); a tank warned of or on the field stays.
  resetChaser(w);
  w.events.push({ type: 'supplyLine', line: e.line, x, rearmed, repaired, threat: w.threat, doctrine: e.doctrine });
}

/**
 * Every munitions weapon and ammo bunker full, as an event's rearm does (`rearmAll`; drones aren't
 * ammo, and drones lost aren't replaced), and every repair drone bay's patching pool full. Returns
 * how many took something on.
 */
function rearm(b: BehemothState): number {
  let took = 0;
  for (const h of b.hardpoints) {
    const full = h.weapon ? fullLoad(b.chassis, h.slot, h.weapon) : null;
    if (h.ammo === null || full === null || h.ammo >= full) continue;
    h.ammo = full;
    took++;
  }
  for (const bay of [...b.deck, ...(hitched(b)?.bays ?? [])]) {
    // A repair drone bay's patching pool is a battle's: a line starts it over, as the next battle would.
    if (bay?.def.kind === 'drones' && bay.pool < bay.def.pool) {
      bay.pool = bay.def.pool;
      took++;
    }
    if (bay?.def.kind !== 'bunker' || bay.loads >= bay.def.loads) continue;
    bay.loads = bay.def.loads;
    took++;
  }
  return took;
}

/**
 * Every part above zero gets `share` of its full integrity back, to full at most: core components,
 * each drive set, armor zones, weapons, add-ons, deck bays, and a trailer in tow (its bays, armor,
 * and frame). What is at zero stays there: a destroyed weapon, drive set, or add-on, a bare armor
 * zone, a reactor already going up. Returns how many parts were mended.
 */
function repair(b: BehemothState, share: number): number {
  const t = hitched(b);
  // A set: a pod's integrity is its hardpoint's, and the trailer's frame is its add-on's.
  const parts = new Set<Integrity>([b.treads, ...b.drive, b.sensors, b.fireControl, b.magazine, b.reactor, ...ARMOR_ARCS.map((arc) => b.armor[arc])]);
  for (const h of b.hardpoints) if (t || h.slot.position !== 'trailer') parts.add(h.integrity);
  for (const a of b.addons) if (a.integrity && (t || a.def.kind !== 'trailer')) parts.add(a.integrity);
  for (const bay of [...b.deck, ...(t?.bays ?? [])]) if (bay) parts.add(bay.integrity);
  if (t) parts.add(t.armor);
  let mended = 0;
  for (const i of parts) {
    if (i.hp <= 0 || i.hp >= i.max) continue;
    i.hp = Math.min(i.max, i.hp + share * i.max);
    mended++;
  }
  return mended;
}

/** Whole metres from the run's start to where the hull is (a start line's distance included): it stops where the hull stops. */
export function endlessDistance(w: World): number {
  return Math.max(0, Math.floor((w.behemoth.x - START_X) / SCALE.unitsPerMetre));
}

/** An endless run's score, each part in whole metres. */
export interface EndlessScore {
  distance: number;
  /** The salvage the run banked (`BattleStats.salvage`), at `ENDLESS.salvage` world units a point. */
  salvage: number;
  /** The final blast's kills, at `ENDLESS.blastKill` world units each. */
  blast: number;
  total: number;
}

/**
 * The score (SPEC §3.2): the distance, the salvage banked at a salvage point's worth, and a blast
 * kill's worth for each enemy the final blast took, each worth a distance in world units and counted
 * in whole metres by `SCALE` (rounded down), as the distance is. Kills score nothing of their own:
 * what they pay in salvage is their worth.
 */
export function endlessScore(run: { distance: number; salvage: number; blastKills: number }): EndlessScore {
  const metres = (units: number) => Math.floor(units / SCALE.unitsPerMetre + 1e-9);
  const salvage = metres(run.salvage * ENDLESS.salvage);
  const blast = metres(run.blastKills * ENDLESS.blastKill);
  return { distance: run.distance, salvage, blast, total: run.distance + salvage + blast };
}
