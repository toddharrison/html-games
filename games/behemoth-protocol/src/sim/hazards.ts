import { MATERIALS } from '../content/terrain';
import { BEARING, BOMB, FIRE, MASS, TERRAIN_BLAST } from '../content/tuning';
import { applyHit, damageComponent, damageTreads, groundFootprint, hitArc, hitched, hullBox, loadMass, trailerBox, wearPlow } from './behemoth';
import { underSpan } from './boat';
import { skimming } from './collision';
import { destroyEnemy } from './enemies';
import { aloft, onHull } from './entities';
import { fireBurst } from './fire';
import { boxBounds, distanceToBox, rectIntersectsBox } from './math';
import { spillOil } from './spills';
import { feet, legged } from './strider';
import type { TerrainBlast } from './terrain';
import { blast, hitTrailer, hullBlast, wearTrailer } from './trailer';
import type { World } from './world';

/**
 * Terrain that fights back (SPEC §4.5, §4.6): explosive tiles going up after their fuse (fuel tanks
 * chain, mines under the treads), bridges and thin ice giving way under the Behemoth's weight, and
 * vehicles lost when the ground under them does the same.
 */
export function stepHazards(w: World, dt: number): void {
  const b = w.behemoth;
  const t = w.terrain;
  if (!b.destroyed) {
    const spans = skimming(b) ? bearSkimming(w, dt) : t.bear(groundFootprint(b), loadMass(b), dt, w.events);
    // A span coming down under it, or its drop off the edge into a rail cutting, jolts the treads: once,
    // whichever it was (a span that falls under it is a drop it takes already). The level crossing is
    // no drop: its tiles are road and rail.
    const down = onCuttingFloor(w);
    if (spans > 0 || (down && !b.inCutting)) damageTreads(b, BEARING.collapseTreads, w.events, 'none');
    if (down) b.inCutting = true;
    else delete b.inCutting;
    bearTrailer(w, dt);
  }

  w.blasts.push(...t.takeBlasts());
  const due: TerrainBlast[] = [];
  w.blasts = w.blasts.filter((bl) => {
    bl.fuse -= dt;
    if (bl.fuse > 0) return true;
    due.push(bl);
    return false;
  });
  for (const bl of due) terrainBlast(w, bl);

  // Ground that gave way (a bridge into the river, thin ice into icy water) takes whatever stood on it
  // and can't stay there: tracked vehicles drown, troops wade out, a boat under a road bridge's deck goes down with it.
  // A span that comes down on what is under it (an overpass onto the boulevard) takes every ground unit there.
  const ts = t.tileSize;
  for (const [c, r] of t.takeBroken()) {
    const sunk = t.tile(c, r)?.sunk;
    const crushed = !!sunk && !!MATERIALS[sunk].crushesUnder;
    for (const e of w.enemies) {
      if (!e.alive || onHull(e) || aloft(e) || Math.floor(e.x / ts) !== c || Math.floor(e.y / ts) !== r) continue;
      if (crushed || t.speedAt(e.x, e.y, e.def.mobility) === 0 || underSpan(t, e)) destroyEnemy(w, e, 'hazard');
    }
  }
}

/** Whether any of the hull's ground box is on a rail cutting's floor (a fallen span's included). */
function onCuttingFloor(w: World): boolean {
  const t = w.terrain;
  const ts = t.tileSize;
  const fp = groundFootprint(w.behemoth);
  for (let c = Math.floor(fp.x0 / ts); c * ts < fp.x1; c++) {
    for (let r = Math.max(0, Math.floor(fp.y0 / ts)); r < t.rows && r * ts < fp.y1; r++) if (t.tile(c, r)?.mat === 'cutting') return true;
  }
  return false;
}

/**
 * A skimming hull's weight (SPEC §5.5): its cushion spreads it, so thin ice never cracks under it,
 * whatever it weighs; a bridge still bears it as it bears any hull. Returns the spans that collapsed
 * hard enough to jolt it, as `Terrain.bear` does.
 */
function bearSkimming(w: World, dt: number): number {
  const t = w.terrain;
  const ts = t.tileSize;
  const fp = groundFootprint(w.behemoth);
  const mass = loadMass(w.behemoth);
  let spans = 0;
  for (let c = Math.floor(fp.x0 / ts); c * ts < fp.x1; c++) {
    for (let r = Math.max(0, Math.floor(fp.y0 / ts)); r < t.rows && r * ts < fp.y1; r++) {
      const tile = t.tile(c, r);
      if (tile && MATERIALS[tile.mat].bearing?.give === 'span') spans += t.bear({ x0: c * ts, y0: r * ts, x1: (c + 1) * ts, y1: (r + 1) * ts }, mass, dt, w.events);
    }
  }
  return spans;
}

/**
 * The trailer's weight on what's under it (SPEC §4.5, §5.5): the share of its mass the hull's
 * treads don't feel (`MASS.towed`) rolls on its own wheels. On a bridge the hull is on too, the span
 * carries both, so a hull the bridge holds can still bring it down once its trailer is on. Thin ice
 * cracks tile by tile under the trailer's own share alone. A span that drops under it jolts it as
 * one jolts the hull's treads. It weighed nothing before (Dec 2026).
 */
function bearTrailer(w: World, dt: number): void {
  const b = w.behemoth;
  const tr = hitched(b);
  if (!tr) return;
  const t = w.terrain;
  const ts = t.tileSize;
  const own = (1 - MASS.towed) * tr.bays.reduce((sum, bay) => sum + (bay?.def.mass ?? 0), tr.def.mass);
  // The kinds of span the hull stands on now.
  const under = new Set<string>();
  const fp = groundFootprint(b);
  for (let c = Math.floor(fp.x0 / ts); c * ts < fp.x1; c++) {
    for (let r = Math.max(0, Math.floor(fp.y0 / ts)); r < t.rows && r * ts < fp.y1; r++) {
      const tile = t.tile(c, r);
      if (tile && (tile.state === 'intact' || tile.state === 'damaged') && MATERIALS[tile.mat].bearing?.give === 'span') under.add(tile.mat);
    }
  }
  const box = trailerBox(tr);
  const bounds = boxBounds(box);
  let spans = 0;
  for (let c = Math.floor(bounds.x0 / ts); c * ts < bounds.x1; c++) {
    for (let r = Math.max(0, Math.floor(bounds.y0 / ts)); r < t.rows && r * ts < bounds.y1; r++) {
      const tile = t.tile(c, r);
      const rect = { x0: c * ts, y0: r * ts, x1: (c + 1) * ts, y1: (r + 1) * ts };
      if (!tile || !MATERIALS[tile.mat].bearing || !rectIntersectsBox(box, rect)) continue;
      spans += t.bear(rect, under.has(tile.mat) ? own + loadMass(b) : own, dt, w.events);
    }
  }
  if (spans > 0) wearTrailer(b, tr, BEARING.collapseTreads, w.rng, w.events, 'none');
}

/**
 * Explosive terrain going up: units and tiles in reach take falling-off damage (so neighboring tanks
 * chain). Under the Behemoth (a mine, a tank it plowed into) it hits the treads;
 * beside it, the hull takes a share on the arc facing it, and so does a trailer in reach. Every
 * blast queued here is blast to the hull (SPEC §5.7), whatever went up: a mine, fuel, a wreck, a
 * charge, a bomb, the train's; one that throws fire hurts the hull by its blast, as fire on the
 * ground never does.
 */
function terrainBlast(w: World, bl: TerrainBlast): void {
  const b = w.behemoth;
  blast(w, bl.x, bl.y, bl.radius, bl.damage, 'hazard', TERRAIN_BLAST.edge, bl.fire, bl.hot);
  // A filling station's tanks: the oil is out before the fire reaches it, so the slick burns.
  if (bl.oil) spillOil(w, bl.x, bl.y, bl.oil);
  // Fuel going up throws fire about: units burn, what burns catches, the ground burns a while.
  if (bl.fire) fireBurst(w, bl.x, bl.y, bl.radius * FIRE.blastReach, FIRE.burn);
  if (b.destroyed) return;
  if (bl.bomb && distanceToBox(hullBox(b), bl.x, bl.y) <= BOMB.reach) bombContact(w, bl);
  else hullShare(w, bl);
  const tr = hitched(b);
  if (tr && Math.hypot(tr.x - bl.x, tr.y - bl.y) < bl.radius + tr.def.length / 2) {
    hitTrailer(b, tr, bl.damage * TERRAIN_BLAST.hull, w.rng, w.events, bl.x, bl.y, 'blast');
  }
}

/**
 * A bomb truck going up against the hull (SPEC §7.4): the arc it touched takes half the bomb (on the
 * front, the ram plow takes what it can first) and the treads a share.
 */
function bombContact(w: World, bl: TerrainBlast): void {
  const b = w.behemoth;
  const arc = hitArc(b, bl.x - b.x, bl.y - b.y, bl.x, bl.y);
  let amount = bl.damage * BOMB.contact;
  if (arc === 'frontLeft' || arc === 'frontRight') amount = wearPlow(b, amount, w.events, 'blast');
  applyHit(b, arc, amount, w.rng, w.events, bl.x, bl.y, 'blast');
  damageTreads(b, bl.damage * BOMB.treads, w.events, 'blast');
}

/**
 * A blast's share for the hull: under it (a mine, a tank plowed into) the treads; beside it, the arc
 * facing it. On legs, one under a foot (a mine it stepped on) takes that leg alone.
 */
function hullShare(w: World, bl: TerrainBlast): void {
  const b = w.behemoth;
  // Under the hull: its tile overlaps the turned hull (a mine is set off the moment the treads reach it).
  const ts = w.terrain.tileSize;
  const tile = { x0: bl.x - ts / 2, y0: bl.y - ts / 2, x1: bl.x + ts / 2, y1: bl.y + ts / 2 };
  const foot = legged(b) ? feet(b).find((f) => rectIntersectsBox(f.box, tile)) : undefined;
  if (foot) damageComponent(b, foot.id, bl.damage * TERRAIN_BLAST.under, w.events, 'blast');
  else if (rectIntersectsBox(hullBox(b), tile)) damageTreads(b, bl.damage * TERRAIN_BLAST.under, w.events, 'blast');
  else hullBlast(w, bl.x, bl.y, bl.radius, bl.damage * TERRAIN_BLAST.hull, 'blast', TERRAIN_BLAST.edge);
}
