import { APPROACHES, type ApproachId } from '../content/approaches';
import { BIOMES, type BiomeId } from '../content/biomes';
import { DOCTRINES, type DoctrineId } from '../content/doctrines';
import { ENEMIES, type EnemyId, type WaveSide } from '../content/enemies';
import { enemyAt } from '../content/enemyGens';
import type { Gen } from '../content/upgrades';
import { ENCOUNTER, FAR_BANK, GUARD, SPAWNER, TERRAIN_GEN, TRENCH } from '../content/tuning';
import { frameRight } from './frame';
import { Rng, hashSeed } from './rng';
import { burrowSpot, cheapest, coverSpot, drawUnit, edgeSpot, entryPoint, GEN_SALT, hedgeSpot, liveThreat, openSpot, rollGen, type EnemyGens } from './spawner';
import { spawnEnemy, toGen } from './enemies';
import { postGuard } from './objective';
import { placeRadar, waveRadar } from './radar';
import { placeScrambler } from './scrambler';
import { postTower, towerDue } from './laser';
import { apcPrice, drawLoad, fieldApc, fitLoad, waveApc, type ApcLoad } from './apc';
import { commandable, commandsKind, JEEP_SALT, placeJeep, waveJeep } from './command';
import { postedMost, riverSpot, waveMix } from './boat';
import { placeFarBank } from './banks';
import { DIG_SALT, digPost, lineColumn, startsInTrench, type PostTrench } from './trenches';
import type { World } from './world';

/**
 * Encounters (SPEC §4.2, §4.4, §7): what a battle throws at the Behemoth, from its node's threat
 * (`World.threat`) and mix (`encounterMix`). Terrain and **defenders are placed by distance**: posts
 * along the strip, planned from the battle seed, each a group that's there whatever the Behemoth
 * does, met when the frame reaches it. **Reinforcements arrive by time**: the alert clock sends
 * waves, each bigger than the last and closer behind it, so braking buys time to shoot at the cost
 * of more enemies before the exit. The last stand (`lastStand.ts`) takes over the waves once the
 * Behemoth is Immobilized; the clock stops while it lasts and picks up again after a drone revive.
 */

/**
 * The salts of the infantry regiment's own streams (SPEC §7.12): a battle's posts', its alert
 * waves' and last stand's (`World.regimentRng`), and each post's APC's hold (`apcPost`, with the post's index).
 */
export const REGIMENT_SALT = { posts: 0x7e61, waves: 0x7e62, apc: 0x7e63 };

/** The salt of each post's scrambler stream (SPEC §7.15, with the post's index; `scramblerPost`). */
const SCRAMBLER_SALT = 0x5c4a;

/** A defended position: these units are met when the frame reaches `x`. */
export interface DefenderPost {
  x: number;
  units: EnemyId[];
  /** How many of its field batteries have a gun truck on guard (SPEC §7.6), paid from `units`. */
  guards?: number;
  /** A mobile radar (SPEC §7.8) parks beside the first gun it serves, paid from `units`. */
  radar?: true;
  /** A heavy laser tower (SPEC §7.11) stands at it, paid from `units` and put down ahead of them, once the hull is within its reach (`postTower`); unset once it is. */
  laser?: true;
  /** An APC (SPEC §7.10) comes with it, carrying this, paid from `units` (`apcPost`). */
  apc?: ApcLoad;
  /** A command jeep (SPEC §7.13) comes with it, behind its units, paid from `units` (`jeepPost`). */
  jeep?: true;
  /** A scrambler (SPEC §7.15) comes with it, off the hull's line, paid from `units` (`scramblerPost`). */
  scrambler?: true;
  /** On a river battle, this many field batteries dug in on the far bank opposite it (SPEC §W4, `placeFarBank`), paid from its share before its units are drawn. */
  farBank?: number;
  /** It digs a trench of its own on the hull's side of its line, its troops on foot started in it (SPEC §4.5 "Where they are", `digPost`; rolled by `planDefenders`). */
  trench?: true;
  /** Its troops on foot hold the Breach line's trench instead, behind the wall standing at this x (`holdLine`). */
  line?: number;
  /**
   * The generations of what it bought (SPEC §8.2a), kept only where one is above Gen 1; missing, all of it
   * is Gen 1. Its APC's is on its load (`ApcLoad.gen`).
   */
  gens?: PostGens;
}

/** A post's generations: its units', in `units`' order, and each of the rest it bought, where it bought it. */
export interface PostGens {
  units: Gen[];
  laser?: Gen;
  jeep?: Gen;
  scrambler?: Gen;
  /** Its gun truck guards', in the order they are posted. */
  guards?: Gen[];
  radar?: Gen;
  farBank?: Gen[];
}

export interface AlertClock {
  /** Waves sent so far. */
  wave: number;
  /** Seconds until the next wave, and the full length of this countdown (for the HUD). */
  next: number;
  span: number;
  /** Threat sent by waves and not yet on the field (held back by the cap, or still trickling in). */
  queue: number;
  /** Seconds until the next queued unit may arrive. */
  trickle: number;
  /** How fast the clock runs (×; a Directive's objective battle may hurry it, SPEC §3). */
  pace: number;
  /** The clock is stopped for good: no more waves, nothing more queued (a command post destroyed, SPEC §3). */
  cut: boolean;
  /** The last wave that rolled for a command jeep (SPEC §7.13: one a wave at most, `waveJeep`); unset before any has. */
  jeep?: number;
}

/** What a battle's enemy brings (SPEC §7): its size, its units, and how it splits them. */
export interface Forces {
  /** The node's strength: sizes the posts and the waves. */
  threat: number;
  /** Relative odds of each unit. */
  mix: Partial<Record<EnemyId, number>>;
  /** Multipliers on post size and wave threat (the doctrine's split, `DoctrineDef.posts/waves`). */
  postScale: number;
  waveScale: number;
  /** How fast the alert clock runs (×, default 1). */
  alertPace?: number;
  /** A river battle's guns on the far bank (SPEC §W4, `FAR_BANK`): how many its posts buy. Missing on any other battle. */
  farBank?: number;
  /**
   * The chance a post with troops that start in a trench digs one (SPEC §4.5, `TRENCH.dig`, the doctrine's).
   * Missing: nothing digs (a run's opening battle, `?dig=none`, the attract mode, the tests).
   */
  dig?: number;
  /** What its purchases' generations are rolled by (SPEC §8.2a, `rollGen`); missing: every unit Gen 1, and nothing drawn. */
  gens?: EnemyGens;
}

export interface EncounterState {
  /** Stops both defenders and waves (tests). The last stand isn't affected. */
  off: boolean;
  /** Multiplier on wave threat (the doctrine's split). */
  waveScale: number;
  /** Posts not reached yet, nearest first. */
  posts: DefenderPost[];
  alert: AlertClock;
}

/** A battle's forces from its node: the doctrine, shaded by the ground it's fought on. */
export function battleForces(threat: number, doctrine: DoctrineId, biome: BiomeId, approach: ApproachId | null): Forces {
  const d = DOCTRINES[doctrine];
  return { threat, mix: encounterMix(doctrine, biome, approach), postScale: d.posts ?? 1, waveScale: d.waves ?? 1 };
}

/**
 * The units a battle draws on and their odds: the doctrine's mix, shaded by the ground (SPEC §7).
 * A biome's own unit (SPEC §7.4) is dropped everywhere else.
 */
export function encounterMix(doctrine: DoctrineId, biome: BiomeId, approach: ApproachId | null): Partial<Record<EnemyId, number>> {
  const mix: Partial<Record<EnemyId, number>> = {};
  const biomeForces = BIOMES[biome].forces ?? {};
  const approachForces = approach ? (APPROACHES[approach].forces ?? {}) : {};
  for (const [id, weight] of Object.entries(homeMix(DOCTRINES[doctrine].mix, biome)) as [EnemyId, number][]) {
    mix[id] = weight * (biomeForces[id] ?? 1) * (approachForces[id] ?? 1);
  }
  return mix;
}

/** A mix without the units that belong to other biomes (SPEC §7.4 biome units). */
export function homeMix(mix: Partial<Record<EnemyId, number>>, biome: BiomeId): Partial<Record<EnemyId, number>> {
  return Object.fromEntries(Object.entries(mix).filter(([id]) => (ENEMIES[id as EnemyId].biome ?? biome) === biome));
}

/**
 * Lays out the defenders between the start and the extraction line. Its own random stream, so the
 * same battle seed always has the same posts, however the fighting goes. Whether a field battery
 * has a gun truck on guard is rolled from a second stream of the seed's (`GUARD.battery`), a rare
 * unit (jump troops, SPEC §7.7) from a third (`drawUnit`), a mobile radar (SPEC §7.8) from a
 * fourth, a heavy laser tower (SPEC §7.11) from a fifth, an infantry regiment (SPEC §7.12) from a
 * sixth (`drawUnit`'s `own`), and an APC (SPEC §7.10), a command jeep (SPEC §7.13), and a scrambler
 * (SPEC §7.15) each from one of each post's own, so a battle with none of them in it draws exactly the posts it did without them.
 * Whether a post digs a trench (SPEC §4.5, `forces.dig`) is rolled last, on a stream of the post's own,
 * for a post with troops that start in one (`startsInTrench`). Each purchase's generation (SPEC §8.2a,
 * `forces.gens`) is rolled as it is bought, after it is drawn as it always was, on a stream of the post's
 * own; a battle with none (sector 1) draws nothing for them. (But for a regiment drawn and then
 * given up to pay for a tower, an APC, a guard, or a radar bought beside it: its draw was on its own
 * stream, so the post's main one draws on from elsewhere.) `spacing`, the range of the gap between
 * posts, is the battle's but in the endless run, whose posts come closer a line at a time (`sim/endless.ts`).
 */
export function planDefenders(seed: number, forces: Forces, startX: number, exitX: number, spacing: readonly [number, number] = ENCOUNTER.defenders.spacing): DefenderPost[] {
  const { threat, mix, postScale } = forces;
  const d = ENCOUNTER.defenders;
  const rng = new Rng(hashSeed(seed, 0xde7e));
  const guardRng = new Rng(hashSeed(seed, 0x6a2d));
  const rareRng = new Rng(hashSeed(seed, 0x1a77));
  const radarRng = new Rng(hashSeed(seed, 0x4ad0));
  const laserRng = new Rng(hashSeed(seed, 0x1a5e));
  const regimentRng = new Rng(hashSeed(seed, REGIMENT_SALT.posts));
  const floor = cheapest(mix);
  // A boat only the posts field (SPEC §W4, `BOATS.posted`: the gunboat), and how many more of each the battle has:
  // one to a post at most, and none bought beside a post's own. A battle with none in its mix draws from `mix` itself throughout.
  const beside = waveMix(mix);
  const posted = (Object.keys(mix) as EnemyId[]).filter((id) => !(id in beside)).map((id) => ({ id, left: postedMost(seed, id, threat) }));
  const without = (ids: readonly EnemyId[]) => (ids.length > 0 ? Object.fromEntries(Object.entries(mix).filter(([id]) => !ids.includes(id as EnemyId))) : mix);
  // A river battle's far-bank guns (SPEC §W4): each is due at a mark spread evenly from the first post's
  // earliest line to the last post's (so every mark has a post at or past it), and is bought by the first
  // post at or past it, out of that post's share before it draws. A battle with none draws as before.
  const banked = forces.farBank ?? 0;
  const lo = startX + d.first[0];
  const hi = Math.max(lo, exitX - d.clearOfExit - spacing[1]);
  let marked = 0;
  const posts: DefenderPost[] = [];
  for (let x = startX + rng.range(d.first[0], d.first[1]), k = 0; x < exitX - d.clearOfExit; x += rng.range(spacing[0], spacing[1]), k++) {
    let farBank = 0;
    while (marked < banked && lo + ((hi - lo) * (marked + 0.5)) / banked <= x) {
      farBank++;
      marked++;
    }
    // Its generations, on a stream of the post's own (none drawn when they are forced, or in a battle without them).
    const genRng = forces.gens && !forces.gens.force ? new Rng(hashSeed(seed, GEN_SALT.posts, k)) : undefined;
    const genOf: GenOf = (what, room) => rollGen(forces.gens, what, room, genRng);
    const raw = threat * postScale * rng.range(d.share[0], d.share[1]);
    // Its far-bank guns, each of its own generation, paid before anything else.
    const farGens: Gen[] = [];
    let farCost = 0;
    for (let i = 0; i < farBank; i++) {
      farGens.push(genOf(FAR_BANK.unit, raw - farCost));
      farCost += enemyAt(FAR_BANK.unit, farGens[i]).threat;
    }
    const share = raw - farCost;
    let budget = share;
    const units: EnemyId[] = [];
    const gens: Gen[] = [];
    while (budget >= floor) {
      const spent = posted.filter((b) => b.left <= 0 || units.includes(b.id)).map((b) => b.id);
      const id = drawUnit(rng, without(spent), budget, rareRng, regimentRng);
      if (!id) break;
      const gen = genOf(id, budget);
      units.push(id);
      gens.push(gen);
      budget -= enemyAt(id, gen).threat;
    }
    const laser = laserPost(laserRng, beside, units, gens, share, floor, genOf);
    const towered = laser ? share - enemyAt('laserTower', laser).threat : share;
    // The APC's draws are the post's own (`k`th), so what one post's tower did to its units can't change another's.
    const apc = apcPost(new Rng(hashSeed(seed, 0xa9c3, k)), new Rng(hashSeed(seed, REGIMENT_SALT.apc, k)), beside, units, gens, towered, floor, genOf);
    const carried = apc ? towered - apcPrice(apc) : towered;
    // The jeep's draws are the post's own too; it is bought before the guards and the radar, and keeps what they are rolled for.
    const jeep = jeepPost(new Rng(hashSeed(seed, JEEP_SALT.posts, k)), beside, units, gens, carried, floor, genOf);
    const jeeped = jeep ? carried - enemyAt('commandJeep', jeep).threat : carried;
    // The scrambler's too, after the jeep (which keeps what it bought) and before the guards and the radar, for the same reason.
    const scrambler = scramblerPost(new Rng(hashSeed(seed, SCRAMBLER_SALT, k)), beside, units, gens, jeeped, floor, genOf);
    const left = scrambler ? jeeped - enemyAt('scrambler', scrambler).threat : jeeped;
    const guards = guardPost(guardRng, units, gens, left, genOf);
    const radar = radarPost(radarRng, mix.mobileRadar ?? 0, units, gens, left, guards, genOf);
    for (const b of posted) if (units.includes(b.id)) b.left--;
    const dig = forces.dig !== undefined && units.some((id) => startsInTrench(ENEMIES[id])) && new Rng(hashSeed(seed, DIG_SALT, k)).chance(forces.dig);
    const above = [...gens, ...guards, ...farGens, laser ?? 1, jeep ?? 1, scrambler ?? 1, radar ?? 1].some((g) => g > 1);
    const postGens: PostGens = { units: gens, ...(laser ? { laser } : {}), ...(jeep ? { jeep } : {}), ...(scrambler ? { scrambler } : {}), ...(guards.length > 0 ? { guards } : {}), ...(radar ? { radar } : {}), ...(farBank > 0 ? { farBank: farGens } : {}) };
    if (units.length > 0 || laser || apc || farBank > 0) posts.push({ x, units, ...(guards.length > 0 ? { guards: guards.length } : {}), ...(radar ? { radar: true as const } : {}), ...(laser ? { laser: true as const } : {}), ...(apc ? { apc } : {}), ...(jeep ? { jeep: true as const } : {}), ...(scrambler ? { scrambler: true as const } : {}), ...(farBank > 0 ? { farBank } : {}), ...(dig ? { trench: true as const } : {}), ...(above ? { gens: postGens } : {}) });
  }
  return posts;
}

/** A post's roll of a purchase's generation (`rollGen` on the post's stream): a unit by its id, or anything else by its price. */
type GenOf = (what: EnemyId | ((gen: Gen) => number), room: number) => Gen;

/** What `units` at `gens` cost on top of `from`: only the `i`th that `which` names, if it is given. */
function costOf(units: readonly EnemyId[], gens: readonly Gen[], from = 0, which?: (i: number) => boolean): number {
  return units.reduce((sum, id, i) => (!which || which(i) ? sum + enemyAt(id, gens[i]).threat : sum), from);
}

/** Whether a post buys a heavy laser tower (SPEC §7.11), all on `rng`, a stream of its own: it rolls the tower's weight in the mix, and pays as `buyBeside` says. Returns its generation. */
function laserPost(rng: Rng, mix: Partial<Record<EnemyId, number>>, units: EnemyId[], gens: Gen[], share: number, floor: number, genOf: GenOf): Gen | undefined {
  const odds = mix.laserTower ?? 0;
  if (odds <= 0 || !rng.chance(odds)) return undefined;
  return buyBeside(rng, mix, units, gens, share, floor, (g) => enemyAt('laserTower', g).threat, genOf);
}

/**
 * Whether a post buys an APC (SPEC §7.10), all on `rng`, a stream of its own: it rolls the APC's
 * weight in the mix, draws a load (`drawLoad`), cuts it to the room the post has beside what it keeps
 * and its first unit (`fitLoad`: it is never the whole post), and pays as `buyBeside` says, which
 * then never gives up that first unit. Whether the hold is an infantry regiment's is rolled on `own`,
 * a stream of the post's own beside it, so an APC with none carries what it did. Returns the load bought,
 * with its generation (one purchase: the APC and everyone it carries are of one).
 */
function apcPost(rng: Rng, own: Rng, mix: Partial<Record<EnemyId, number>>, units: EnemyId[], gens: Gen[], share: number, floor: number, genOf: GenOf): ApcLoad | undefined {
  const odds = mix.apc ?? 0;
  if (odds <= 0 || !rng.chance(odds)) return undefined;
  // What it keeps, and the post's first unit: an APC is never the whole of a post.
  const room = share - costOf(units, gens, 0, (i) => i === 0 || kept(units, i));
  const drawn = drawLoad(rng, mix, undefined, own, room);
  const load = drawn && fitLoad(drawn, room);
  const gen = load ? buyBeside(rng, mix, units, gens, share, floor, (g) => apcPrice({ ...load, gen: g }), genOf) : undefined;
  return load && gen ? (gen > 1 ? { ...load, gen } : load) : undefined;
}

/**
 * Whether a post buys a command jeep (SPEC §7.13), all on `rng`, a stream of its own: one with a unit
 * for it to command rolls the jeep's weight in the mix, and pays as `buyBeside` says, keeping the
 * first such unit too (a jeep is never all that is left of its post, nor alone with no one to command).
 */
function jeepPost(rng: Rng, mix: Partial<Record<EnemyId, number>>, units: EnemyId[], gens: Gen[], share: number, floor: number, genOf: GenOf): Gen | undefined {
  const odds = mix.commandJeep ?? 0;
  const anchor = units.findIndex(commandsKind);
  if (odds <= 0 || anchor < 0 || !rng.chance(odds)) return undefined;
  return buyBeside(rng, mix, units, gens, share, floor, (g) => enemyAt('commandJeep', g).threat, genOf, anchor);
}

/**
 * Whether a post buys a scrambler (SPEC §7.15), all on `rng`, a stream of its own: one with units rolls
 * the scrambler's weight in the mix, and pays as `buyBeside` says, keeping its first unit too (a
 * scrambler is never all that is left of its post). Returns its generation.
 */
function scramblerPost(rng: Rng, mix: Partial<Record<EnemyId, number>>, units: EnemyId[], gens: Gen[], share: number, floor: number, genOf: GenOf): Gen | undefined {
  const odds = mix.scrambler ?? 0;
  if (odds <= 0 || units.length === 0 || !rng.chance(odds)) return undefined;
  return buyBeside(rng, mix, units, gens, share, floor, (g) => enemyAt('scrambler', g).threat, genOf, 0);
}

/** Whether a unit bought beside a post's own leaves it the `i`th: every field battery (a guard is rolled for each), and with none, the first gun a mobile radar serves (a radar is rolled for only where there is one). */
function kept(units: readonly EnemyId[], i: number): boolean {
  const serves = ENEMIES.mobileRadar.radar!.serves;
  const anchor = units.some((id) => id === GUARD.battery.unit) ? -1 : units.findIndex((id) => serves[id]);
  return units[i] === GUARD.battery.unit || i === anchor;
}

/**
 * A unit bought beside a post's own (a laser tower, an APC, a command jeep, a scrambler) at `price` (by its generation), paid on `rng`: from the post's
 * last-drawn units until it fits in its `share`, but never what it must keep (`kept`, and the `keep`th), so the guards' and the
 * radar's rolls go as they would without it. What that leaves over it spends on more units from the
 * mix, down to less than its cheapest (`floor`), as its own draws did: never a battery or a served
 * gun, for the same reason. A post with no room for it beside what it keeps buys none, and is as it
 * was (undefined). Its generation is rolled once it is bought, the room for it all the post has beside
 * what it keeps (`genOf`); `gens` is kept beside `units`. Returns its generation.
 */
function buyBeside(rng: Rng, mix: Partial<Record<EnemyId, number>>, units: EnemyId[], gens: Gen[], share: number, floor: number, price: (gen: Gen) => number, genOf: GenOf, keep = -1): Gen | undefined {
  const serves = ENEMIES.mobileRadar.radar!.serves;
  // (Giving up a unit moves only those after it, so the `keep`th stays where it is.)
  const keeps = (i: number) => i === keep || kept(units, i);
  const held = costOf(units, gens, 0, keeps);
  if (held + price(1) > share) return undefined;
  const gen = genOf(price, share - held);
  const paid = price(gen);
  // No further than its first unit, so the walk ends whatever the price (`genOf` gives one the room can pay, so it never gets there).
  for (let i = units.length - 1; i >= 0 && costOf(units, gens, paid) > share; i--) {
    if (keeps(i)) continue;
    units.splice(i, 1);
    gens.splice(i, 1);
  }
  const rest = Object.fromEntries(Object.entries(mix).filter(([id]) => id !== GUARD.battery.unit && !serves[id as EnemyId]));
  for (let budget = share - costOf(units, gens, paid); budget >= floor; ) {
    const id = drawUnit(rng, rest, budget);
    if (!id) break;
    const g = genOf(id, budget);
    units.push(id);
    gens.push(g);
    budget -= enemyAt(id, g).threat;
  }
  return gen;
}

/**
 * How many of a post's field batteries have a gun truck on guard (each `GUARD.battery.chance`), and
 * the post pays for them: its last-drawn units other than batteries go until the trucks fit in its
 * `share` of the threat. A truck the post can't pay for isn't posted. Each truck's generation is
 * rolled before anything is given up for it, the room for it the share beside the batteries and the
 * trucks before it. Returns the generation of each truck posted (`gens` kept beside `units`).
 */
function guardPost(rng: Rng, units: EnemyId[], gens: Gen[], share: number, genOf: GenOf): Gen[] {
  const count = units.filter((id) => id === GUARD.battery.unit && rng.chance(GUARD.battery.chance)).length;
  const batteries = costOf(units, gens, 0, (i) => units[i] === GUARD.battery.unit);
  const guards: Gen[] = [];
  let guarding = 0;
  for (let n = 0; n < count; n++) {
    guards.push(genOf(GUARD.unit, share - batteries - guarding));
    guarding += enemyAt(GUARD.unit, guards[n]!).threat;
  }
  const cost = () => guards.reduce((sum, g) => sum + enemyAt(GUARD.unit, g).threat, 0);
  let spent = costOf(units, gens);
  while (guards.length > 0 && spent + cost() > share) {
    let i = units.length - 1;
    while (i >= 0 && units[i] === GUARD.battery.unit) i--;
    if (i < 0) guards.pop();
    else {
      spent -= enemyAt(units[i]!, gens[i]).threat;
      units.splice(i, 1);
      gens.splice(i, 1);
    }
  }
  return guards;
}

/**
 * Whether a post buys a mobile radar (SPEC §7.8): one with a gun it serves rolls `odds` (the radar's
 * weight in the mix), and pays as a guard is paid: its last-drawn units other than the guns it serves
 * go until the radar fits in the post's `share` (its guards counted). With no room beside those guns
 * and their guards, none is bought and the post is as it was. (Exported for its test.)
 */
export function radarPost(rng: Rng, odds: number, units: EnemyId[], gens: Gen[], share: number, guards: readonly Gen[], genOf: GenOf): Gen | undefined {
  const def = ENEMIES.mobileRadar;
  const serves = def.radar!.serves;
  if (odds <= 0 || !units.some((id) => serves[id]) || !rng.chance(odds)) return undefined;
  const guarding = guards.reduce((sum, g) => sum + enemyAt(GUARD.unit, g).threat, 0);
  const held = costOf(units, gens, guarding, (i) => !!serves[units[i]!]);
  if (held + def.threat > share) return undefined;
  // Its generation, the room for it the share beside the guns it serves and their guards.
  const gen = genOf(def.id, share - held);
  const paid = guarding + enemyAt(def.id, gen).threat;
  // No further than its first unit, so the walk ends whatever the price (`genOf` gives one the room can pay, so it never gets there).
  for (let i = units.length - 1; i >= 0 && costOf(units, gens, paid) > share; i--) {
    if (serves[units[i]!]) continue;
    units.splice(i, 1);
    gens.splice(i, 1);
  }
  return gen;
}

export function createEncounter(seed: number, forces: Forces, startX: number, exitX: number): EncounterState {
  const a = ENCOUNTER.alert;
  const pace = forces.alertPace ?? 1;
  return {
    off: false,
    waveScale: forces.waveScale,
    posts: planDefenders(seed, forces, startX, exitX),
    alert: { wave: 0, next: a.firstWave / pace, span: a.firstWave / pace, queue: 0, trickle: 0, pace, cut: false },
  };
}

/**
 * A Breach line's trench and who holds it (SPEC §4.5 "Where they are"): the line has no troops of its
 * own, so the post planned nearest its trench (one column behind the wall's bunker row, `digPost`) with
 * troops that start in one gives them to it, whatever the doctrine, if it is within `TRENCH.line.reach`
 * and comes in while the trench is still past the frame's leading edge (by `SPAWNER.coverBand[0]`). That
 * post digs no trench of its own. With none, the line has no trench. Only in a battle that digs. The
 * wall's x is kept on the post: the fortress is gone from the objective once its guns are put down.
 */
export function holdLine(posts: DefenderPost[], wall: number): void {
  const at = lineColumn(wall) * TERRAIN_GEN.tileSize;
  const late = at + SPAWNER.spawnDistance - SPAWNER.coverBand[0];
  const near = posts
    .filter((p) => p.x <= late && Math.abs(p.x - at) <= TRENCH.line.reach && p.units.some((id) => startsInTrench(ENEMIES[id])))
    .reduce<DefenderPost | null>((best, p) => (!best || Math.abs(p.x - at) < Math.abs(best.x - at) ? p : best), null);
  if (!near) return;
  near.line = wall;
  delete near.trench;
}

/** Threat the alert clock's wave brings (1-based), before the doctrine's `waveScale`. */
export function alertWaveBudget(threat: number, wave: number): number {
  return threat * ENCOUNTER.alert.share + ENCOUNTER.alert.growth * (wave - 1);
}

/** Seconds from wave `wave` (1-based) to the next. */
export function alertInterval(wave: number): number {
  const a = ENCOUNTER.alert;
  return Math.max(a.minInterval, a.interval - a.intervalShrink * (wave - 1));
}

/** Stops the alert clock for good: no more waves, and nothing still queued comes in. */
export function cutAlert(a: AlertClock): void {
  a.cut = true;
  a.queue = 0;
}

/** Advances the defenders and the alert clock. Not called during the last stand or after extraction. */
export function stepEncounter(w: World, dt: number): void {
  const enc = w.encounter;
  if (enc.off) return;
  stepDefenders(w);
  stepAlert(w, dt);
}

/** Posts the frame has reached send in their units just beyond its leading edge. */
function stepDefenders(w: World): void {
  const enc = w.encounter;
  // A post's laser tower is put down once the hull is within its reach, far ahead of the rest (SPEC §7.11).
  for (const post of enc.posts) {
    if (!towerDue(w, post.x)) break;
    if (!post.laser) continue;
    delete post.laser;
    postTower(w, post.x, post.gens?.laser);
  }
  const reach = frameRight(w.frame) + SPAWNER.spawnDistance;
  while (enc.posts.length > 0 && enc.posts[0]!.x <= reach) {
    const post = enc.posts.shift()!;
    // A post's trapdoor holes lie close together, around the first.
    let burrow: { x: number; y: number } | null = null;
    // Its batteries' guards (practice may force them on or off).
    const forced = w.objective.guard;
    let guards = forced === 'off' ? 0 : (post.guards ?? 0);
    // Its radar parks by the first gun it serves to be put down.
    let radar = post.radar ?? false;
    // Its generations, where any is above Gen 1 (SPEC §8.2a): a unit's by its place in `units`, a guard's by the order they are posted.
    const gens = post.gens;
    let guard = 0;
    // What it fields, for its jeep to stand behind.
    const start = w.enemies.length;
    // Its trench, dug before anything of it is put down, with its troops on foot started in it (SPEC §4.5).
    const trench = post.trench || post.line !== undefined ? digPost(w, post.x, post.units.map((id) => ENEMIES[id]).filter(startsInTrench), post.line) : null;
    for (const [i, id] of post.units.entries()) {
      const def = ENEMIES[id];
      const gen = gens?.units[i] ?? 1;
      if (trench && startsInTrench(def) && standIn(w, trench, id, gen)) continue;
      const from = reach - SPAWNER.spawnDistance;
      const to = post.x + ENCOUNTER.defenders.coverDepth;
      let at = def.spawn === 'cover' ? coverSpot(w, from, to, def) : def.spawn === 'hedge' ? hedgeSpot(w, from, to, def) : null;
      // A hedge gun with no hedge or wood to dig into isn't fielded.
      if (!at && def.spawn === 'hedge') continue;
      if (def.spawn === 'burrow') {
        at = burrowSpot(w, reach, burrow ?? undefined) ?? (burrow ? burrowSpot(w, reach) : null);
        if (!at) continue;
        burrow ??= at;
      }
      // A boat waits on the river at the post's line (SPEC §W4); with no water for it there, it isn't fielded.
      if (def.spawn === 'water') {
        at = riverSpot(w, def, reach);
        if (!at) continue;
      }
      // Open ground at the post's line, or a little beyond (a river or rock across the line); a
      // battery near a side of the field.
      const spot = def.spawn === 'edge' ? edgeSpot : openSpot;
      for (let step = 0; !at && step < 4; step++) at = spot(w, def, reach + step * 2 * w.terrain.tileSize);
      if (!at) continue;
      const unit = spawnEnemy(w, id, at.x, at.y, gen);
      if (id === GUARD.battery.unit && (forced === 'on' || guards > 0)) {
        guards--;
        const truck = postGuard(w, at);
        // (`postGuard` makes it at Gen 1; one forced on past those bought is Gen 1.)
        const g = gens?.guards?.[guard++] ?? 1;
        if (truck && g > 1) toGen(truck, g);
      }
      if (radar && ENEMIES.mobileRadar.radar!.serves[id] && placeRadar(w, unit, gens?.radar)) radar = false;
    }
    // Its command jeep stands behind the units it commands (SPEC §7.13).
    // (With none fielded to command, it stands where the post's first unit would have.)
    const fielded = w.enemies.slice(start).filter(commandable);
    if (post.jeep) placeJeep(w, fielded.length > 0 ? fielded : [{ x: reach, y: w.behemoth.y }], gens?.jeep);
    // Its scrambler, off the hull's line at the post's line, on the side of what it fielded (SPEC §7.15).
    if (post.scrambler) placeScrambler(w, reach, w.enemies.slice(start), gens?.scrambler);
    // Its APC drives in from the post's line with its load (SPEC §7.10).
    if (post.apc) {
      let at: { x: number; y: number } | null = null;
      for (let step = 0; !at && step < 4; step++) at = openSpot(w, ENEMIES.apc, reach + step * 2 * w.terrain.tileSize);
      if (at) fieldApc(w, post.apc, at.x, at.y);
    }
    // Its far-bank guns dig in across the river opposite it (SPEC §W4), with no guard, radar, or jeep.
    for (let i = 0; i < (post.farBank ?? 0); i++) placeFarBank(w, reach, gens?.farBank?.[i]);
  }
}

/**
 * Puts one of a post's troops in its trench, holding its place (a squad or a team, the next place along
 * it), or a regiment mustered on the tile on the lane, to fan out along the trench as it would anywhere.
 * False, and nothing put, where there is no place left: it is found in cover as it would have been.
 */
function standIn(w: World, trench: PostTrench, id: EnemyId, gen: Gen): boolean {
  if (ENEMIES[id].regiment) {
    if (!trench.lane) return false;
    spawnEnemy(w, id, trench.lane.x, trench.lane.y, gen);
    return true;
  }
  const at = trench.places.shift();
  if (!at) return false;
  spawnEnemy(w, id, at.x, at.y, gen).ai.anchor = at;
  return true;
}

function stepAlert(w: World, dt: number): void {
  const a = w.encounter.alert;
  if (a.cut) return;
  const cap = w.threat * ENCOUNTER.alert.cap;
  a.next -= dt;
  if (a.next <= 0) {
    a.wave++;
    a.span = a.next = alertInterval(a.wave) / a.pace;
    // Held-back units don't pile up without limit while the field is full.
    a.queue = Math.min(cap, a.queue + alertWaveBudget(w.threat, a.wave) * w.encounter.waveScale);
    w.events.push({ type: 'alert', wave: a.wave });
  }
  a.trickle -= dt;
  if (a.queue <= 0 || a.trickle > 0) return;
  if (a.queue < cheapest(w.mix)) {
    a.queue = 0;
    return;
  }
  const room = Math.min(a.queue, cap - liveThreat(w));
  const id = drawUnit(w.rng, w.mix, room, w.rareRng, w.regimentRng);
  if (!id) return;
  // A troop an APC carries may come in one (SPEC §7.10), if the queue and the cap have room for it and its load.
  const apc = waveApc(w, id, Math.min(a.queue, cap - liveThreat(w)));
  if (apc) {
    a.trickle = ENCOUNTER.alert.trickle;
    a.queue -= apcPrice(apc);
    return;
  }
  const at = arrival(w, id);
  // No way in this time (rock along an edge, a river across the frame): another try next trickle.
  a.trickle = ENCOUNTER.alert.trickle;
  if (!at) return;
  // Its generation (SPEC §8.2a), rolled on the waves' stream once it is bought, in the room it was drawn in.
  const gen = rollGen(w.gens, id, room);
  const unit = spawnEnemy(w, id, at.x, at.y, gen);
  a.queue -= enemyAt(id, gen).threat;
  // A gun a mobile radar serves may bring one (SPEC §7.8), if the queue and the cap have room for it.
  const radar = waveRadar(w, unit, Math.min(a.queue, cap - liveThreat(w)));
  if (radar) a.queue -= radar.def.threat;
  // A wave's first unit a command jeep would command rolls once for one (SPEC §7.13), the same.
  const jeep = waveJeep(w, unit, Math.min(a.queue, cap - liveThreat(w)));
  if (jeep) a.queue -= jeep.def.threat;
}

/** Where a wave unit comes in: troops into cover ahead when there's some, vehicles from a side. */
export function arrival(w: World, id: EnemyId): { x: number; y: number } | null {
  const def = ENEMIES[id];
  // A battery can't drive in: it's found dug in ahead, near a side.
  if (def.spawn === 'edge') return edgeSpot(w, def, frameRight(w.frame) + SPAWNER.spawnDistance);
  if (def.spawn === 'hedge') {
    const ahead = frameRight(w.frame);
    return hedgeSpot(w, ahead, ahead + SPAWNER.coverBand[1], def);
  }
  if (def.spawn === 'burrow') return burrowSpot(w, frameRight(w.frame) + SPAWNER.coverBand[0]);
  if (def.spawn === 'cover') {
    const ahead = frameRight(w.frame);
    const spot = coverSpot(w, ahead, ahead + SPAWNER.coverBand[1], def);
    if (spot) return spot;
  }
  const weights = ENCOUNTER.alert.sides;
  // A boat comes down the river from ahead or up it from astern, never across a bank (SPEC §W4).
  const sides = (Object.keys(weights) as WaveSide[]).filter((s) => (def.spawn !== 'ahead' || s !== 'behind') && (def.spawn !== 'water' || s === 'ahead' || s === 'behind'));
  return entryPoint(w, def, w.rng.weighted(sides, (s) => weights[s])!);
}
