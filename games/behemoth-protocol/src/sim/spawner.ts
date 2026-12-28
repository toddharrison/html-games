import { ENEMIES, type EnemyDef, type EnemyId, type WaveSide } from '../content/enemies';
import { enemyAt, enemyGenOdds } from '../content/enemyGens';
import { isWet, MATERIALS } from '../content/terrain';
import { LAST_STAND, SPAWNER, TERRAIN_GEN } from '../content/tuning';
import type { Gen } from '../content/upgrades';
import { Rng, hashSeed } from './rng';
import { frameRight } from './frame';
import { riverSpot } from './boat';
import { ashore, bankAt, keptAshore, landNear, landRows } from './banks';
import { bayEntry } from './monolith';
import type { World } from './world';
import type { Enemy } from './entities';
import { firstHook, kindsOf } from './unitKinds';
import { startsInTrench } from './trenches';

/**
 * Where units enter the field, shared by the defenders, the alert clock's waves (`encounter.ts`),
 * and the last stand: in cover ahead of the frame, beyond the frame ahead or behind, or across a
 * field edge.
 */

/**
 * A unit drawn from `mix` that costs no more than `room` threat, or null if none fits. A rare unit
 * (`EnemyDef.rare`, SPEC §7.7) is rolled for first on `rare`, a stream of its own, at the odds its
 * weight gives it among all that fit; only if none is bought are the rest drawn from `rng`, which
 * then gives what it would have given with the rare units left out of the mix. (With no stream of
 * its own given, it rolls on `rng`.) Before that, a unit bought on a stream of its own
 * (`EnemyDef.ownStream`, SPEC §7.12 the infantry regiment) is rolled for on `own` the same way, at
 * its weight's share of all that fit; not bought, it is left out of everything after, so the rare
 * roll and the draw go exactly as they would without it. With no `own` stream it is never drawn. A
 * unit its battle places (`spawn: 'objective'`) is never drawn, whatever its weight (the mobile
 * radar's is a post's chance of buying one, SPEC §7.8).
 */
export function drawUnit(rng: Rng, mix: Partial<Record<EnemyId, number>>, room: number, rare: Rng = rng, own?: Rng): EnemyId | null {
  const fit = drawable(mix).filter((id) => ENEMIES[id].threat <= room);
  const weight = (id: EnemyId) => mix[id] ?? 0;
  const sum = (list: EnemyId[]) => list.reduce((t, id) => t + weight(id), 0);
  const alone = fit.filter((id) => ENEMIES[id].ownStream);
  if (own && alone.length > 0 && own.chance(sum(alone) / sum(fit))) return own.weighted(alone, weight) ?? null;
  const ids = fit.filter((id) => !ENEMIES[id].ownStream);
  const odd = ids.filter((id) => ENEMIES[id].rare);
  if (odd.length > 0) {
    if (rare.chance(sum(odd) / sum(ids))) return rare.weighted(odd, weight) ?? null;
  }
  return rng.weighted(ids.filter((id) => !ENEMIES[id].rare), weight) ?? null;
}

/**
 * How a battle's units get their generations (SPEC §8.2a): by `sector`'s odds (`enemyGenOdds`), or all
 * at `force` (practice). `rng` is the stream the alert clock's and the last stand's rolls are made on
 * (none when forced: nothing is drawn); a post rolls on a stream of its own (`planDefenders`). Absent
 * wherever no unit can be above Gen 1 (sector 1, or forced to 1), so nothing is drawn or kept there.
 */
export interface EnemyGens {
  sector: number;
  force?: Gen;
  rng?: Rng;
}

/** The salts of the generations' streams: a battle's posts' (with the post's index) and its waves'. */
export const GEN_SALT = { posts: 0x6e47, waves: 0x6e48 };

/** A battle's generations from its sector (1 and up; missing, 1) and a forced generation; undefined where every unit is Gen 1. */
export function enemyGens(seed: number, sector = 1, force?: Gen): EnemyGens | undefined {
  if (force === 1 || (force === undefined && sector <= 1)) return undefined;
  return force ? { sector, force } : { sector, rng: new Rng(hashSeed(seed, GEN_SALT.waves)) };
}

const GENS: readonly Gen[] = [1, 2, 3];

/**
 * The generation of a purchase (a unit by its id, or anything else by its price at each generation), once
 * it has been drawn as it always was (by its Gen 1 price): the forced one, or one rolled on `rng` by the
 * sector's odds; then, where `room` (threat) can't pay its price there, the highest below it that it
 * can, Gen 1 at worst. Gen 1, with nothing drawn, without `gens`.
 */
export function rollGen(gens: EnemyGens | undefined, what: EnemyId | ((gen: Gen) => number), room: number, rng = gens?.rng): Gen {
  if (!gens) return 1;
  const price = typeof what === 'string' ? (g: Gen) => enemyAt(what, g).threat : what;
  let gen = gens.force ?? rng!.weighted(GENS, (g) => enemyGenOdds(gens.sector, g))!;
  while (gen > 1 && price(gen) > room) gen = (gen - 1) as Gen;
  return gen;
}

/** The cheapest unit a mix draws (its threat), or Infinity for none. */
export function cheapest(mix: Partial<Record<EnemyId, number>>): number {
  const costs = drawable(mix).map((id) => ENEMIES[id].threat);
  return costs.length > 0 ? Math.min(...costs) : Infinity;
}

/** The units a mix can draw: weighted above 0, and not placed by the battle. */
function drawable(mix: Partial<Record<EnemyId, number>>): EnemyId[] {
  return (Object.keys(mix) as EnemyId[]).filter((id) => (mix[id] ?? 0) > 0 && ENEMIES[id].spawn !== 'objective');
}

/**
 * A unit's own threat: its kind's, but where its kind says another (`weighs`, sim/unitKinds.ts): a
 * rifleman of an infantry regiment (SPEC §7.12), whose kind's is the whole regiment's price: his is
 * his share of it. What the alert clock counts, and how dangerous the autopilot reads him (a player
 * sees one rifleman, not the regiment's price).
 */
export function unitThreat(e: Enemy): number {
  return firstHook(kindsOf(e.def), 'weighs')?.(e) ?? e.def.threat;
}

/**
 * Live enemies' total threat. A train and the troops riding it are the battle's set piece: they cost
 * the alert clock nothing. Nor does a sapper team whose charge is gone (SPEC §7.5): it is no threat.
 * A jump trooper is half its pair's price (SPEC §7.7), so a lone survivor counts half; a rifleman his
 * share of his regiment's (`unitThreat`). An APC counts the teams still inside it too (SPEC §7.10;
 * its riders are units of their own). The tank the brake brings (SPEC §7.14, `Enemy.chaser`) is outside the budget.
 * What is a kind's is asked of the unit's kinds (sim/unitKinds.ts): whether it counts at all
 * (`threatens`), what it counts in place of its own threat (`counts`), and what is added for what
 * it holds (`holds`), added to the unit's figure before that goes on the sum.
 */
export function liveThreat(w: World): number {
  return w.enemies.reduce((sum, e) => {
    const kinds = kindsOf(e.def);
    return sum + (e.alive && !e.train && !e.chaser && kinds.every((k) => k.threatens?.(e) ?? true) ? (firstHook(kinds, 'counts')?.(e) ?? unitThreat(e)) + (firstHook(kinds, 'holds')?.(e) ?? 0) : 0);
  }, 0);
}

/**
 * A random cover tile between `from` and `to` (world x) that's ahead of the frame, so troops are
 * already dug in when the Behemoth gets there. Not a trench for a unit that doesn't start in one
 * (`def`, `startsInTrench`: a sapper team). Null if there's none.
 */
export function coverSpot(w: World, from: number, to: number, def: EnemyDef): { x: number; y: number } | null {
  const t = w.terrain;
  const ts = t.tileSize;
  const c0 = Math.floor(Math.max(from, frameRight(w.frame) + SPAWNER.coverBand[0]) / ts);
  const c1 = Math.floor(to / ts);
  const takesTrench = startsInTrench(def);
  const tiles: { c: number; r: number }[] = [];
  for (let c = c0; c <= c1; c++) {
    for (let r = 0; r < t.rows; r++) if (t.isCover(c, r) && (takesTrench || t.tile(c, r)!.mat !== 'trench')) tiles.push({ c, r });
  }
  if (tiles.length === 0) return null;
  const { c, r } = w.rng.pick(tiles);
  return { x: (c + 0.5) * ts, y: (r + 0.5) * ts };
}

/**
 * A random spot across the field at `x` that this unit can move on, or null after a few tries. On a river
 * battle a unit that cannot cross the channel (`keptAshore`, sim/banks.ts) is put on the land on the side
 * the lane runs on there, dry, never across the river or on its water.
 */
export function openSpot(w: World, def: EnemyDef, x: number): { x: number; y: number } | null {
  const t = w.terrain;
  const margin = 12;
  if (keptAshore(t, def)) {
    const [lo, hi] = landRows(t, x);
    for (let attempt = 0; attempt < 8; attempt++) {
      const y = w.rng.range(Math.max(margin, lo * t.tileSize), Math.min(t.height - margin, (hi + 1) * t.tileSize));
      if (ashore(t, def, x, y)) return { x, y };
    }
    return null;
  }
  // Nothing is made in an overpass's columns: not under its deck, and not on its cross road beyond a ramp,
  // which may be shut off from the rest of the city by the ramp (sim/terrain/overpasses.ts). It is made in
  // the column before them instead.
  const col = Math.floor(x / t.tileSize);
  const ov = t.overpass(Math.floor(col / TERRAIN_GEN.chunkCols));
  if (ov && col >= ov.c0 && col <= ov.c1) x = (ov.c0 - 0.5) * t.tileSize;
  for (let attempt = 0; attempt < 8; attempt++) {
    const y = w.rng.range(margin, t.height - margin);
    if (t.speedAt(x, y, def.mobility) > 0) return { x, y };
  }
  return null;
}

/**
 * Where a fixed unit (a field battery) is found dug in at `x`: open, dry ground within
 * `SPAWNER.edgeBand` of either side of the field, off the Behemoth's line. Null after a few tries.
 * On a river battle, within the band of the field's edge on the land side (`keptAshore`): the river's
 * side of the field is the far bank's guns' (`placeFarBank`, sim/banks.ts).
 */
export function edgeSpot(w: World, def: EnemyDef, x: number): { x: number; y: number } | null {
  const t = w.terrain;
  const margin = def.radius + 4;
  const band = Math.max(margin + 1, t.height * SPAWNER.edgeBand);
  const ashoreOnly = keptAshore(t, def);
  for (let attempt = 0; attempt < 12; attempt++) {
    const inset = w.rng.range(margin, band);
    const y = (ashoreOnly ? t.waterwaySideAt(x) > 0 : w.rng.chance(0.5)) ? inset : t.height - inset;
    const tile = t.tileAt(x, y);
    if (t.speedAt(x, y, def.mobility) > 0 && !(tile && isWet(tile.mat)) && !t.blocksShotAt(x, y) && (!ashoreOnly || ashore(t, def, x, y))) return { x, y };
  }
  return null;
}

/**
 * Where a hedge gun (SPEC §7.4) is found dug in: an intact hedgerow tile between `from` and `to`
 * (world x), ahead of the frame and at least `SPAWNER.hedgeOffset` across from the Behemoth's line,
 * so it fires into the flank as the hull goes by. With no hedge in that stretch, a wood the same way
 * (concealing ground that doesn't stop shots, so never a building); null if there's neither. On a
 * river battle, given the unit (`def`: it cannot cross the channel, `keptAshore`), only those on the land side count; with
 * none there but some across the river, it digs in on the land nearest the one drawn (`landNear`), so
 * the river costs it no place it would have had.
 */
export function hedgeSpot(w: World, from: number, to: number, def?: EnemyDef): { x: number; y: number } | null {
  const t = w.terrain;
  const ts = t.tileSize;
  const c0 = Math.floor(Math.max(from, frameRight(w.frame) + SPAWNER.coverBand[0]) / ts);
  const c1 = Math.floor(to / ts);
  const hedges: { c: number; r: number }[] = [];
  const woods: { c: number; r: number }[] = [];
  for (let c = c0; c <= c1; c++) {
    for (let r = 0; r < t.rows; r++) {
      if (Math.abs((r + 0.5) * ts - w.behemoth.y) < SPAWNER.hedgeOffset) continue;
      const tile = t.tile(c, r);
      if (!tile || tile.state !== 'intact') continue;
      const m = MATERIALS[tile.mat];
      if (tile.mat === 'hedgerow') hedges.push({ c, r });
      else if (m.conceals.intact && !m.blocksShots.intact) woods.push({ c, r });
    }
  }
  const ashoreOnly = def !== undefined && keptAshore(t, def);
  const land = ({ c, r }: { c: number; r: number }) => !ashoreOnly || ashore(t, def, (c + 0.5) * ts, (r + 0.5) * ts);
  const near = [hedges.filter(land), woods.filter(land)].find((list) => list.length > 0) ?? [];
  const tiles = near.length > 0 ? near : hedges.length > 0 ? hedges : woods;
  if (tiles.length === 0) return null;
  const { c, r } = w.rng.pick(tiles);
  const at = { x: (c + 0.5) * ts, y: (r + 0.5) * ts };
  return land({ c, r }) ? at : landNear(t, def!, at.x, at.y);
}

/**
 * Where a trapdoor team (SPEC §7.4) is found dug in: open sand (desert ground or dunes) at `x` or a
 * little beyond, `SPAWNER.burrow.offset` across from the Behemoth's line, so the hull drives past
 * it; within `cluster` of `near` when given (a post's holes lie close together). Null if none.
 */
export function burrowSpot(w: World, x: number, near?: { x: number; y: number }): { x: number; y: number } | null {
  const t = w.terrain;
  const { offset, cluster } = SPAWNER.burrow;
  const by = w.behemoth.y;
  for (let attempt = 0; attempt < 16; attempt++) {
    const at = near
      ? { x: near.x + w.rng.range(-cluster, cluster), y: near.y + w.rng.range(-cluster, cluster) }
      : { x: x + w.rng.range(0, 4 * t.tileSize), y: by + w.rng.sign() * w.rng.range(offset[0], offset[1]) };
    const tile = t.tileAt(at.x, at.y);
    if (!tile || tile.state !== 'intact' || (tile.mat !== 'ground' && tile.mat !== 'dune')) continue;
    if (Math.abs(at.y - by) < offset[0] || at.x <= frameRight(w.frame)) continue;
    // On a river battle a hole is dug on the land side only (a trapdoor team never moves, so cannot cross).
    if (t.waterway() && bankAt(t, at.x, at.y) !== 'land') continue;
    return at;
  }
  return null;
}

/** Units that can arrive from anywhere: everything but fixed positions, which are only ever found dug in. */
export function mobileMix(mix: Partial<Record<EnemyId, number>>): Partial<Record<EnemyId, number>> {
  return Object.fromEntries(Object.entries(mix).filter(([id]) => ENEMIES[id as EnemyId].maxSpeed > 0));
}

/**
 * Where a unit coming in from `side` starts, off screen. Null if it found no open ground to enter on.
 * A boat comes by water (SPEC §W4): down a river battle's river from beyond the frame ahead, or up it
 * from astern, and never across a bank (`riverSpot`, sim/boat.ts).
 */
export function entryPoint(w: World, def: EnemyDef, side: WaveSide): { x: number; y: number } | null {
  if (def.spawn === 'water') return side === 'ahead' ? riverSpot(w, def, frameRight(w.frame) + SPAWNER.spawnDistance) : side === 'behind' ? riverSpot(w, def, w.frame.left - SPAWNER.spawnDistance) : null;
  if (side === 'ahead') return openSpot(w, def, frameRight(w.frame) + SPAWNER.spawnDistance);
  if (side === 'behind') {
    const x = w.frame.left - SPAWNER.spawnDistance;
    // A Pursuit: nothing comes in over ground the Monolith covers. What can outrun it rolls out of a bay; the rest come in across a side.
    const m = w.monolith;
    if (m?.alive && x - def.radius <= m.x) return bayEntry(w, def) ?? entryPoint(w, def, w.rng.chance(0.5) ? 'left' : 'right');
    return openSpot(w, def, x);
  }
  // Across a field edge: level with somewhere on screen, onto open ground at the edge. On a river battle
  // a unit that cannot cross the channel comes across the land side's edge there, whichever side it was sent from.
  const t = w.terrain;
  const margin = def.radius + 8;
  const ashoreOnly = keptAshore(t, def);
  for (let attempt = 0; attempt < 8; attempt++) {
    const x = w.rng.range(w.frame.left + margin, frameRight(w.frame) - margin);
    const from = ashoreOnly ? (t.waterwaySideAt(x) > 0 ? 'left' : 'right') : side;
    const edgeY = from === 'left' ? t.tileSize / 2 : t.height - t.tileSize / 2;
    if (t.speedAt(x, edgeY, def.mobility) > 0 && (!ashoreOnly || ashore(t, def, x, edgeY))) {
      return { x, y: from === 'left' ? -LAST_STAND.flankDistance : t.height + LAST_STAND.flankDistance };
    }
  }
  return null;
}
