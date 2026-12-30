import { draftSpeed, hoverable, isLine, isWet, MATERIALS, skiable, walkerSpeed, type MaterialId, type TileState, type UnitMobility } from '../../content/terrain';
import type { EnemyId } from '../../content/enemies';
import type { ObstacleClass } from '../../content/obstacles';
import { BEARING, SKI, TERRAIN_GEN, WALKER } from '../../content/tuning';
import type { SimEvent } from '../events';
import type { Rect } from '../math';
import { hashSeed } from '../rng';
import { generateChunk } from './chunk';
import { cellNoise, SALT } from './draws';
import { neighborOf } from './features';
import type { FortressPlan } from './fortress';
import { laneAt } from './lane';
import { overpassOf, type Overpass } from './overpasses';
import { lineColumn, lineLean, lineRowOf, lineSide, lineSideAt, tunnelAt } from './railLine';
import { CHUNK, DEFAULT_RECIPE, resolve, type Resolved, type TerrainRecipe } from './recipe';
import { riverCenter, type River } from './rivers';
import { boulevardRows } from './settlements';
import { stopsShots, type Tile } from './tile';
import { waterwayKinds, waterwayPlan, waterwaySideAt, type WaterwayPlan } from './waterway';

/** The live grid (`Terrain`): chunks generated ahead and dropped behind, queries, damage, and what it hands the world. */

/** A blast queued by explosive terrain (SPEC §4.6), set off after its fuse. */
export interface TerrainBlast {
  x: number;
  y: number;
  radius: number;
  damage: number;
  fuse: number;
  /** A bomb truck's bomb (SPEC §7.4): hits the hull far harder at contact (`BOMB`). */
  bomb?: boolean;
  /** Fuel going up (SPEC §6 "Fire"): it throws fire over part of its blast. */
  fire?: boolean;
  /** It spills a slick of oil this wide (a radius) as it goes (`MaterialDef.explodes.oil`). */
  oil?: number;
  /** Drawn in the blue flame's colours (a Scorcher's fuel, `EnemyDef.explodes.hot`); with `fire` only. */
  hot?: boolean;
}

const TS = TERRAIN_GEN.tileSize;
/** Salvage from one tile knocked down, at its center. */
export interface SalvageDrop {
  x: number;
  y: number;
  amount: number;
}

/** What a footprint has under it (SPEC §4.5 water, §4.6 drifts and ice): see `Terrain.groundAt`. */
export interface Underfoot {
  /** Area share under each kind of speed cap. */
  cruise: number;
  min: number;
  /** Area-weighted tread wear per 100 units driven. */
  wear: number;
  /** The part of `cruise` that is a river's shallow water, and of `wear` that is a river's water (the amphibious kit's). */
  shallows: number;
  waterWear: number;
  /** Area-weighted traction (1 = full). */
  grip: number;
  /** The HUD's speed tag for what it's in (FORD, WADE, DRIFT, ICE), or null on firm ground. */
  label: string | null;
}

/**
 * What a fallen span's tile becomes: what it was built over, unless that gives way under weight
 * (thin ice, `bearing.give` 'crack'), which a falling span goes through into what it breaks to
 * (open water), the wreck lying there as in any river.
 */
function fallenOnto(under: MaterialId | undefined): MaterialId | undefined {
  const def = under && MATERIALS[under];
  return def && def.bearing?.give === 'crack' && def.breaksTo && def.breaksTo !== 'under' ? def.breaksTo : under;
}

/** Below this traction the HUD tags the speed ICE. */
const SLIPPERY = 0.75;

export class Terrain {
  readonly tileSize = TS;
  readonly height: number;
  private readonly rc: Resolved;
  private readonly chunks = new Map<number, Tile[][]>();
  private readonly rivers = new Map<number, River | null>();
  /** Salvage from razed tiles not yet banked by the world (`takeSalvageDrops`): where, and how much. */
  private drops: SalvageDrop[] = [];
  /** Explosive tiles set off and not yet handed to the world (`takeBlasts`). */
  private blasts: TerrainBlast[] = [];
  /** Tiles that turned into another material (a bridge into water) since the last `takeBroken`. */
  private broken: [number, number][] = [];
  /** Where and how far the last `reveal` swept. */
  private swept = '';
  /** Columns where an armored train's line has been broken (kept after their chunk is dropped). */
  private readonly cuts = new Set<number>();
  /** The same for the line's second track. */
  private readonly cuts2 = new Set<number>();
  /**
   * Set by an armored train (`sim/train.ts`): columns it stands over. Line tiles there take no
   * damage, so fire aimed at the train never breaks the track under it (SPEC §4.4).
   */
  shield: ((col: number) => boolean) | null = null;

  constructor(
    readonly seed: number,
    readonly rows: number,
    readonly recipe: TerrainRecipe = DEFAULT_RECIPE,
  ) {
    this.height = rows * TS;
    this.rc = resolve(recipe);
  }

  /** Whether anyone lives here (SPEC §4.6): not in a land long since ruined. Its parked cars may have drivers (sim/civilians.ts). */
  get inhabited(): boolean {
    return !this.rc.biome.ruins;
  }

  /**
   * The armored train's cars standing on the rail lines of chunk `ci` (a city's sidings;
   * sim/sidings.ts): where each one's middle is, which way it lies, and what it is (SPEC §4.6 "Rail",
   * §15 "City rail guns lob (Dec 22)", §16 Q89). Each is `TERRAIN_GEN.city.standing`'s howitzer car
   * by a draw of its share, else its gun car; a pair standing together is one of each, a draw
   * picking which. The draws are hashes of the terrain's seed and where the car stands (its tile; a
   * pair's by its chunk and line), with a salt of their own, so nothing else moves with them.
   */
  parkedCars(ci: number): { x: number; y: number; heading: number; unit: EnemyId }[] {
    const g = TERRAIN_GEN.city.standing;
    const out: { x: number; y: number; heading: number; unit: EnemyId }[] = [];
    for (const f of neighborOf(this.seed, ci, this.rows, this.rc).features) {
      if (f.kind !== 'town') continue;
      for (const s of f.sidings ?? []) {
        const lobs = s.pair !== undefined ? (hashSeed(this.seed, ci, s.row, SALT.standing) & 1) === s.pair : cellNoise(this.seed, s.col, s.row, SALT.standing) < g.howitzers;
        out.push({ x: (s.col + 0.5) * TS, y: (s.row + 0.5) * TS, heading: s.across ? Math.PI / 2 : 0, unit: lobs ? g.howitzer : g.gun });
      }
    }
    return out;
  }

  /** A parked car drives off: its tile is the road it stood on again. False if there's no whole car there. */
  unpark(col: number, row: number): boolean {
    const t = this.tile(col, row);
    if (!t || t.mat !== 'car' || t.state !== 'intact') return false;
    t.mat = 'road';
    t.hp = MATERIALS.road.maxHp;
    return true;
  }

  /** A car stops on a road tile and stays: the reverse of `unpark`. False if it isn't open road. */
  park(col: number, row: number): boolean {
    const t = this.tile(col, row);
    if (!t || t.mat !== 'road' || t.state !== 'intact') return false;
    t.mat = 'car';
    t.hp = MATERIALS.car.maxHp;
    return true;
  }

  /** Make sure every column overlapping world x in [x0, x1] exists. */
  ensure(x0: number, x1: number): void {
    const c0 = Math.floor(Math.floor(x0 / TS) / CHUNK);
    const c1 = Math.floor(Math.floor(x1 / TS) / CHUNK);
    for (let ci = c0; ci <= c1; ci++) {
      if (!this.chunks.has(ci)) this.chunks.set(ci, generateChunk(this.seed, ci, this.rows, this.recipe));
    }
  }

  /** Drop chunks lying entirely left of world x. */
  prune(x: number): void {
    const keepFrom = Math.floor(Math.floor(x / TS) / CHUNK);
    for (const ci of this.chunks.keys()) if (ci < keepFrom) this.chunks.delete(ci);
    for (const ci of this.rivers.keys()) if (ci < keepFrom - 1) this.rivers.delete(ci);
  }

  /** Rivers that may cover any column in world x [x0, x1]. */
  riversNear(x0: number, x1: number): River[] {
    const out: River[] = [];
    const c0 = Math.floor(Math.floor(x0 / TS) / CHUNK) - 1;
    const c1 = Math.floor(Math.floor(x1 / TS) / CHUNK) + 1;
    for (let ci = c0; ci <= c1; ci++) {
      if (!this.rivers.has(ci)) this.rivers.set(ci, neighborOf(this.seed, ci, this.rows, this.rc).river);
      const rv = this.rivers.get(ci);
      if (rv) out.push(rv);
    }
    return out;
  }

  /**
   * Where tracked units can get across a river right now, as [first, end) rows: its fords, and its
   * bridge while it stands.
   */
  crossings(rv: River): [number, number][] {
    const out = [...rv.fords];
    if (rv.bridge) {
      const [a, b] = rv.bridge.rows;
      const mid = Math.floor((a + b) / 2);
      const t = this.tile(Math.floor(riverCenter(rv, mid + 0.5, this.rows)), mid);
      if (t?.mat === rv.bridge.mat) out.push(rv.bridge.rows);
    }
    return out;
  }

  /**
   * What a footprint is driving through (SPEC §4.5 water, §4.6 drifts and ice): the area share
   * under each kind of speed cap, the tread wear, the traction, and the HUD's tag.
   */
  groundAt(fp: Rect): Underfoot {
    const out: Underfoot = { cruise: 0, min: 0, wear: 0, shallows: 0, waterWear: 0, grip: 1, label: null };
    const area = (fp.x1 - fp.x0) * (fp.y1 - fp.y0);
    if (area <= 0) return out;
    let tag: { label: string; share: number; deep: boolean } | null = null;
    let slip: { label: string; share: number } | null = null;
    for (let c = Math.floor(fp.x0 / TS); c * TS < fp.x1; c++) {
      for (let r = Math.max(0, Math.floor(fp.y0 / TS)); r < this.rows && r * TS < fp.y1; r++) {
        const t = this.tile(c, r);
        if (!t) continue;
        const def = MATERIALS[t.mat];
        if (!def.wading && def.grip === undefined) continue;
        const ox = Math.min(fp.x1, (c + 1) * TS) - Math.max(fp.x0, c * TS);
        const oy = Math.min(fp.y1, (r + 1) * TS) - Math.max(fp.y0, r * TS);
        const share = (ox * oy) / area;
        if (def.grip !== undefined) {
          out.grip -= share * (1 - def.grip);
          if (def.slipTag && (!slip || share > slip.share)) slip = { label: def.slipTag, share };
        }
        const wade = def.wading;
        if (!wade) continue;
        out[wade.cap] += share;
        out.wear += share * wade.wear;
        if (wade.water) {
          if (wade.cap === 'cruise') out.shallows += share;
          out.waterWear += share * wade.wear;
        }
        // Deep water names the tag over anything shallow; otherwise the biggest share does.
        const deep = wade.cap === 'min';
        if (!tag || (deep && !tag.deep) || (deep === tag.deep && share > tag.share)) tag = { label: wade.label, share, deep };
      }
    }
    if (out.min > 0.05 || out.cruise > 0.05) out.label = tag?.label ?? null;
    else if (out.grip < SLIPPERY) out.label = slip?.label ?? null;
    return out;
  }

  get chunkCount(): number {
    return this.chunks.size;
  }

  tile(col: number, row: number): Tile | undefined {
    if (row < 0 || row >= this.rows) return undefined;
    const ci = Math.floor(col / CHUNK);
    return this.chunks.get(ci)?.[col - ci * CHUNK]?.[row];
  }

  tileAt(x: number, y: number): Tile | undefined {
    return this.tile(Math.floor(x / TS), Math.floor(y / TS));
  }

  /** The Breach fortress as generated (wall column, gates, gun positions); null if there's none. */
  fortress(): FortressPlan | null {
    const spec = this.rc.fortress;
    if (!spec) return null;
    const f = neighborOf(this.seed, Math.floor(spec.col / CHUNK), this.rows, this.rc).features.find((x) => x.kind === 'fort' && x.embrasures);
    return f && f.kind === 'fort' ? { col: f.col, gates: f.gates, embrasures: f.embrasures ?? [], keep: f.keep ?? null } : null;
  }

  /** An armored train's line runs the length of this battlefield (SPEC §4.4 Intercept). */
  get hasLine(): boolean {
    return this.rc.line !== null;
  }

  /** The row of the train's track tile at a column (the nearer of the line's two to mid-field); null without a line. */
  lineRow(col: number): number | null {
    return this.rc.line ? lineRowOf(this.seed, col, this.rows, this.rc) : null;
  }

  /**
   * World y of the line at world x, for what runs on it: the track's row, eased over
   * `railLine.smooth` columns where it steps to the next, so a train swings across rather than jumps.
   */
  lineY(x: number): number {
    const w = TERRAIN_GEN.railLine.smooth * TS;
    const x0 = x - w / 2;
    const x1 = x + w / 2;
    let sum = 0;
    for (let c = Math.floor(x0 / TS); c * TS < x1; c++) {
      const span = Math.min(x1, (c + 1) * TS) - Math.max(x0, c * TS);
      sum += span * (lineRowOf(this.seed, c, this.rows, this.rc) + 0.5) * TS;
    }
    return sum / w;
  }

  /** Which side of the field the line starts down (-1 the low rows, 1 the high): the other is the wide side. */
  get lineSide(): 1 | -1 {
    return lineSide(this.seed);
  }

  /** Which side of the field the line is on at world x (it changes sides at a crossover): the other is the wide side there. */
  lineSideAt(x: number): 1 | -1 {
    return lineSideAt(this.seed, Math.floor(x / TS), this.rc);
  }

  /**
   * World y of one of the line's two tracks at world x: 0 the armored train's (`lineY`), 1 the
   * second, `railLine.twin` rows off on the line's narrow side. Under a crossover's tunnel the
   * second track passes from one side of the first to the other.
   */
  trackY(x: number, track: 0 | 1): number {
    const y = this.lineY(x);
    if (track === 0) return y;
    const g = TERRAIN_GEN.railLine;
    const lean = lineLean(this.seed, x / TS, this.rc) / g.crossover.under;
    return y + Math.max(-1, Math.min(1, lean)) * g.twin * TS;
  }

  /** Whether the line is underground at world x (a crossover's tunnel): what's on it there can't be seen or reached. */
  underground(x: number): boolean {
    return tunnelAt(Math.floor(x / TS), this.rc) !== null;
  }

  /** Whether one of the line's tracks is broken at a column: cratered, or its bridge down. */
  lineCut(col: number, track: 0 | 1 = 0): boolean {
    return (track === 0 ? this.cuts : this.cuts2).has(col);
  }

  /**
   * A city's main road at world x: the world y of the boulevard's first and last rows' outer edges
   * (null where there's none: outside a city). It runs down the lane; nothing is built on it.
   */
  mainRoad(x: number): [number, number] | null {
    const band = boulevardRows(this.seed, Math.floor(x / TS), this.rows, this.rc);
    return band ? [band[0] * TS, (band[1] + 1) * TS] : null;
  }

  /** A city's overpass across the boulevard at the head of chunk `ci`'s district, if it has one (sim/terrain/overpasses.ts). */
  overpass(ci: number): Overpass | null {
    return overpassOf(this.seed, ci, this.rows, this.rc);
  }

  /** Whether a point is under an overpass's deck while it stands (where nothing is made, lands, or holds). */
  underDeck(x: number, y: number): boolean {
    const t = this.tileAt(x, y);
    return t?.mat === 'overpass' && (t.state === 'intact' || t.state === 'damaged');
  }

  /**
   * A river battle's river (SPEC §W3): the side of the field it starts down, each crossover's bridge
   * and fords, and each reach's shoal, as generated; null on any other battle.
   */
  waterway(): WaterwayPlan | null {
    return this.rc.river ? waterwayPlan(this.seed, this.rows, this.rc) : null;
  }

  /**
   * What a river battle's river is in each row of a tile column, as generated (0: no river; else its
   * bank strip, channel, or a ford, `WATER` in terrain/waterway.ts); null on any other battle. For
   * telling the river's own water from a lake's beside it.
   */
  waterwayColumn(col: number): Uint8Array | null {
    return this.rc.river ? waterwayKinds(this.seed, col, this.rows, this.rc) : null;
  }

  /** Which side of the field a river battle's river is on at world x (-1 the low rows, 1 the high): the other is the hull's. */
  waterwaySideAt(x: number): 1 | -1 {
    return waterwaySideAt(this.seed, x / TS, this.rc);
  }

  /** World y of the guaranteed lane's center at world x (SPEC §4.2): rock-free, the way forward. */
  laneY(x: number): number {
    return laneAt(this.seed, x / TS, this.rows, this.rc) * TS;
  }

  /**
   * A mine dropped on open ground (a convoy's mine layer, SPEC §4.4 Chase): laid in plain sight,
   * so it's drawn swept. Only on bare ground (`road`: or on a road, where a train's mine flinger
   * throws them, onto its line's service road); returns whether one was laid.
   */
  layMine(col: number, row: number, events: SimEvent[], road = false): boolean {
    const t = this.tile(col, row);
    if (!t || !(t.mat === 'ground' || (road && t.mat === 'road')) || t.state !== 'intact') return false;
    this.turnInto(col, row, t, 'mine', 'intact', events);
    t.seen = true;
    return true;
  }

  /**
   * An EMP pulse over the tiles within `radius` of a point (SPEC §6 EMP emitter): whatever a pulse
   * kills (`MaterialDef.empTo`: a mine, swept or not) turns into what's left of it without going
   * off. Returns how many it killed; each pushes a `mineFried`.
   */
  pulse(x: number, y: number, radius: number, events: SimEvent[]): number {
    const r2 = radius * radius;
    let killed = 0;
    for (let c = Math.floor((x - radius) / TS); c <= Math.floor((x + radius) / TS); c++) {
      for (let r = Math.max(0, Math.floor((y - radius) / TS)); r <= Math.min(this.rows - 1, Math.floor((y + radius) / TS)); r++) {
        const t = this.tile(c, r);
        const to = t && t.state === 'intact' ? MATERIALS[t.mat].empTo : undefined;
        if (!t || !to) continue;
        const cx = (c + 0.5) * TS;
        const cy = (r + 0.5) * TS;
        if ((cx - x) * (cx - x) + (cy - y) * (cy - y) > r2) continue;
        t.mat = to;
        t.hp = MATERIALS[to].maxHp;
        delete t.seen;
        events.push({ type: 'mineFried', x: cx, y: cy });
        killed++;
      }
    }
    return killed;
  }

  obstacleAt(col: number, row: number): ObstacleClass {
    const t = this.tile(col, row);
    return t ? MATERIALS[t.mat].obstacle[t.state] : 'none';
  }

  /** Whether the tile at a point stops direct fire (`stopsShots`; `over`: a tall hull's line, which passes low cover). */
  blocksShotAt(x: number, y: number, over = false): boolean {
    const t = this.tileAt(x, y);
    return t ? stopsShots(t, over) : false;
  }

  /** Movement speed multiplier at a point for a mobility type (0 = impassable). */
  speedAt(x: number, y: number, mobility: UnitMobility): number {
    const t = this.tileAt(x, y);
    // A boat is on water or nowhere (SPEC §W4): off the field, and where no ground is laid, there is none.
    if (mobility === 'shallowDraft' || mobility === 'deepDraft') return t ? draftSpeed(mobility, t.mat, t.under) : 0;
    if (!t) return 1;
    if (mobility === 'hover') return hoverable(t.mat) ? 1 : MATERIALS[t.mat].speed.tracked[t.state];
    if (mobility === 'ski') return skiable(t.mat) ? 1 : MATERIALS[t.mat].speed.foot[t.state] * SKI.offSnow;
    if (mobility === 'walker') return walkerSpeed(t.mat, t.state, WALKER.climb);
    return MATERIALS[t.mat].speed[mobility][t.state];
  }

  /** Whether a tile gives infantry cover. */
  isCover(col: number, row: number): boolean {
    const t = this.tile(col, row);
    return t ? MATERIALS[t.mat].cover[t.state] : false;
  }

  /** Share of damage a unit on foot avoids at a point (SPEC §4.5 cover; 0 = none). */
  protectionAt(x: number, y: number): number {
    const t = this.tileAt(x, y);
    return t ? MATERIALS[t.mat].protection[t.state] : 0;
  }

  /** Protection of a tile (see `protectionAt`). */
  protection(col: number, row: number): number {
    const t = this.tile(col, row);
    return t ? MATERIALS[t.mat].protection[t.state] : 0;
  }

  /** Whether a tile stops direct fire (`stopsShots`). */
  blocksShot(col: number, row: number): boolean {
    const t = this.tile(col, row);
    return t ? stopsShots(t) : false;
  }

  /** Whether units that can hide are concealed at a point (forest). */
  concealsAt(x: number, y: number): boolean {
    const t = this.tileAt(x, y);
    return t ? MATERIALS[t.mat].conceals[t.state] : false;
  }

  /**
   * True if a straight shot from (x0,y0) to (x1,y1) would hit something that blocks fire. The
   * shooter's own tile never does: a garrison fires out of the building it's in. `over`: one end is a
   * hull that stands tall (the Strider, SPEC §5.5), so low cover doesn't block it.
   */
  lineBlocked(x0: number, y0: number, x1: number, y1: number, over = false): boolean {
    const len = Math.hypot(x1 - x0, y1 - y0);
    const steps = Math.ceil(len / (TS / 2));
    const c0 = Math.floor(x0 / TS);
    const r0 = Math.floor(y0 / TS);
    for (let i = 1; i < steps; i++) {
      const t = i / steps;
      const x = x0 + (x1 - x0) * t;
      const y = y0 + (y1 - y0) * t;
      if (Math.floor(x / TS) === c0 && Math.floor(y / TS) === r0) continue;
      if (this.blocksShotAt(x, y, over)) return true;
    }
    return false;
  }

  /**
   * Salvage earned by knocking tiles down since the last call (SPEC §8.1: buildings pay a little).
   * The world banks it every step.
   */
  takeSalvage(): number {
    return this.takeSalvageDrops().reduce((sum, d) => sum + d.amount, 0);
  }

  /** The same, tile by tile (world point of each tile's center), for the pickup the renderer shows. */
  takeSalvageDrops(): SalvageDrop[] {
    const d = this.drops;
    this.drops = [];
    return d;
  }

  /** Explosive tiles set off since the last call (SPEC §4.6); the world sets them off after their fuse. */
  takeBlasts(): TerrainBlast[] {
    const b = this.blasts;
    this.blasts = [];
    return b;
  }

  /** Tiles that turned into another material since the last call (the world drowns what's on them). */
  takeBroken(): [number, number][] {
    const b = this.broken;
    this.broken = [];
    return b;
  }

  /**
   * Weapons damage. Moves the tile through intact → damaged → destroyed. `credit` = knocking it
   * down pays salvage (false for enemy fire). Open ground hit hard enough is left a crater.
   */
  damage(col: number, row: number, amount: number, events: SimEvent[], credit = true, spareSpans = false): void {
    const t = this.tile(col, row);
    if (!t) return;
    const def = MATERIALS[t.mat];
    // A city's railway gun's shells leave every bridge standing (SPEC §4.6 "Rail", §16 Q91).
    if (spareSpans && def.bearing?.give === 'span') return;
    // An armored train's line: enemy fire never breaks it, and nothing does under the train.
    if (isLine(t.mat) && (!credit || this.shielded(col, row, t.mat))) return;
    if (def.maxHp <= 0) {
      // A fallen span lies where it fell for the rest of the battle: the ground under it takes no crater.
      if (def.scars !== undefined && amount >= def.scars && !t.sunk) this.turnInto(col, row, t, 'crater', 'destroyed', events);
      return;
    }
    if (t.state === 'destroyed' || t.state === 'flattened') return;
    t.hp = Math.max(0, t.hp - amount);
    const next: TileState = t.hp <= 0 ? 'destroyed' : t.hp <= def.maxHp * def.damagedAt ? 'damaged' : 'intact';
    if (next === t.state) return;
    if (next === 'destroyed') {
      // A bridge comes down as a whole.
      if (def.bearing?.give === 'span') this.collapse(col, row, events);
      else this.knockDown(col, row, t, 'destroyed', events, credit);
    } else {
      t.state = next;
      events.push({ type: 'tileChanged', col, row, state: next, mat: t.mat });
    }
  }

  /** A line tile the train stands over, or any tile of a bridge span it's on (a span falls whole). */
  private shielded(col: number, row: number, mat: MaterialId): boolean {
    const shield = this.shield;
    if (!shield) return false;
    if (shield(col)) return true;
    if (mat !== 'railBridge') return false;
    for (const step of [1, -1]) {
      for (let c = col + step; this.tile(c, row)?.mat === 'railBridge'; c += step) if (shield(c)) return true;
    }
    return false;
  }

  /**
   * Wreckage comes to rest on a tile (a derailed train car, SPEC §7.3): open, dry ground becomes a
   * wreck, an obstacle like any other. A fallen span's tile (`sunk`) refuses it: the span lies there all
   * battle. So does a trench, which nothing breaks or fills (`MATERIALS.trench`): the wreck's hulk lies
   * over it and the trench runs on under it. Returns whether it did.
   */
  strew(col: number, row: number, events: SimEvent[]): boolean {
    const t = this.tile(col, row);
    if (!t || t.sunk || t.mat === 'trench' || MATERIALS[t.mat].obstacle[t.state] !== 'none' || MATERIALS[t.mat].speed.tracked[t.state] <= 0 || MATERIALS[t.mat].bearing) return false;
    this.turnInto(col, row, t, 'wreck', 'intact', events);
    return true;
  }

  /**
   * The Behemoth drove over this tile. Returns the obstacle class it hit (before flattening).
   * Immovable tiles can't be crushed (collision deflects off them instead): they report 'none'. A
   * span the hull meets (an overpass's deck: the only span that is an obstacle) comes down whole.
   */
  crush(col: number, row: number, events: SimEvent[]): ObstacleClass {
    const t = this.tile(col, row);
    if (!t) return 'none';
    const cls = MATERIALS[t.mat].obstacle[t.state];
    if (cls === 'none' || cls === 'immovable') return 'none';
    if (MATERIALS[t.mat].bearing?.give === 'span') this.collapse(col, row, events);
    else this.knockDown(col, row, t, 'flattened', events, true);
    return cls;
  }

  /**
   * An immovable tile broken under the nose and driven flat, there and then (a plow with the
   * Breaker upgrade, SPEC §4.2). Returns whether there was one to break.
   */
  smash(col: number, row: number, events: SimEvent[]): boolean {
    const t = this.tile(col, row);
    if (!t || this.obstacleAt(col, row) !== 'immovable') return false;
    t.state = 'flattened';
    events.push({ type: 'tileChanged', col, row, state: 'flattened', mat: t.mat });
    return true;
  }

  /** Grinds an immovable tile down to rubble (the deflection failsafe when boxed in both ways). */
  crumble(col: number, row: number, events: SimEvent[]): void {
    const t = this.tile(col, row);
    if (!t || this.obstacleAt(col, row) !== 'immovable') return;
    t.state = 'destroyed';
    events.push({ type: 'tileChanged', col, row, state: 'destroyed', mat: t.mat });
  }

  /**
   * The Behemoth's weight on the tiles under its ground box (SPEC §4.5 bridge limits, §4.6 thin
   * ice). Over a bridge's limit, the whole span comes down; over thin ice's, the ice cracks, faster
   * the heavier it is, until it gives way. Returns how many spans collapsed hard enough to jolt the
   * hull (a footbridge doesn't).
   */
  bear(fp: Rect, mass: number, dt: number, events: SimEvent[]): number {
    let spans = 0;
    for (let c = Math.floor(fp.x0 / TS); c * TS < fp.x1; c++) {
      for (let r = Math.max(0, Math.floor(fp.y0 / TS)); r < this.rows && r * TS < fp.y1; r++) {
        const t = this.tile(c, r);
        const bearing = t && MATERIALS[t.mat].bearing;
        if (!t || !bearing || mass <= bearing.limit || (t.state !== 'intact' && t.state !== 'damaged')) continue;
        if (bearing.give === 'span') {
          this.collapse(c, r, events);
          if (!bearing.quiet) spans++;
        } else {
          this.damage(c, r, BEARING.crackRate * (mass / bearing.limit - 1) * dt, events, false);
        }
      }
    }
    return spans;
  }

  /**
   * Sweeps hidden tiles (mines) within `radius` of a point: they're drawn from now on. Only sweeps
   * again once the point moves into another tile or the radius changes (chunks are generated well
   * beyond any sensor reach, so nothing new turns up in between).
   */
  reveal(x: number, y: number, radius: number): void {
    const key = `${Math.floor(x / TS)},${Math.floor(y / TS)},${radius}`;
    if (key === this.swept) return;
    this.swept = key;
    const r2 = radius * radius;
    for (let c = Math.floor((x - radius) / TS); c <= Math.floor((x + radius) / TS); c++) {
      for (let r = Math.max(0, Math.floor((y - radius) / TS)); r <= Math.min(this.rows - 1, Math.floor((y + radius) / TS)); r++) {
        const t = this.tile(c, r);
        if (!t || t.seen || !MATERIALS[t.mat].hidden) continue;
        const dx = (c + 0.5) * TS - x;
        const dy = (r + 0.5) * TS - y;
        if (dx * dx + dy * dy <= r2) t.seen = true;
      }
    }
  }

  /** Brings a bridge down: every standing tile of the span connected to (col, row). */
  private collapse(col: number, row: number, events: SimEvent[]): void {
    const start = this.tile(col, row);
    if (!start) return;
    const mat = start.mat;
    const standingAt = (c: number, r: number) => {
      const t = this.tile(c, r);
      return t && t.mat === mat && (t.state === 'intact' || t.state === 'damaged') ? t : null;
    };
    const queue: [number, number][] = [[col, row]];
    const seen = new Set<string>();
    let sx = 0;
    let sy = 0;
    let n = 0;
    let wet = false;
    while (queue.length) {
      const [c, r] = queue.pop()!;
      const key = `${c},${r}`;
      if (seen.has(key)) continue;
      seen.add(key);
      const t = standingAt(c, r);
      if (!t) continue;
      this.knockDown(c, r, t, 'destroyed', events, false);
      wet ||= isWet(t.mat);
      sx += c;
      sy += r;
      n++;
      queue.push([c + 1, r], [c - 1, r], [c, r + 1], [c, r - 1]);
    }
    if (n > 0) events.push({ type: 'bridgeCollapse', x: (sx / n + 0.5) * TS, y: (sy / n + 0.5) * TS, tiles: n, mat, ...(wet ? {} : { dry: true as const }) });
  }

  /**
   * A tile knocked down (destroyed or crushed): pays out (`credit`), goes up if it's explosive, and
   * turns into what it breaks to, if anything.
   */
  private knockDown(col: number, row: number, t: Tile, state: 'destroyed' | 'flattened', events: SimEvent[], credit: boolean): void {
    const def = MATERIALS[t.mat];
    if (credit) this.razed(col, row, t, t.state);
    if (def.explodes) this.blasts.push({ x: (col + 0.5) * TS, y: (row + 0.5) * TS, ...def.explodes });
    const next = def.breaksTo === 'under' ? fallenOnto(t.under) : def.breaksTo;
    if (next) {
      const was = t.mat;
      this.turnInto(col, row, t, next, state, events);
      // A bridge falls into its river (or onto its dry bed, or its ice): its wreckage lies there.
      if (def.breaksTo === 'under') t.sunk = was;
      // Into a rail cutting, or onto the road (an overpass), it lands as rubble, which the treads crush flat (`MATERIALS.cutting.obstacle`, `road`), its wreck drawn there still.
      if (def.breaksTo === 'under' && (next === 'cutting' || next === 'road')) t.state = 'destroyed';
      return;
    }
    t.state = state;
    t.hp = 0;
    events.push({ type: 'tileChanged', col, row, state, mat: t.mat });
  }

  /** Replaces a tile with another material, fresh; the event names the one that was there. */
  private turnInto(col: number, row: number, t: Tile, mat: MaterialId, state: TileState, events: SimEvent[]): void {
    const was = t.mat;
    // Each track is cut on its own (the gravel between them can go, and nothing minds).
    if (isLine(was) && this.rc.line) {
      const line = lineColumn(this.seed, col, this.rows, this.rc);
      const twin = line.side * TERRAIN_GEN.railLine.twin;
      if (row >= line.lo && row <= line.hi) this.cuts.add(col);
      if (row >= line.lo + twin && row <= line.hi + twin) this.cuts2.add(col);
    }
    t.mat = mat;
    t.state = 'intact';
    t.hp = MATERIALS[mat].maxHp;
    delete t.under;
    delete t.seen;
    delete t.sunk;
    this.broken.push([col, row]);
    events.push({ type: 'tileChanged', col, row, state, mat: was });
  }

  /** Pays out a tile's salvage when it's knocked down from standing. */
  private razed(col: number, row: number, t: Tile, from: TileState): void {
    const amount = from === 'intact' || from === 'damaged' ? (MATERIALS[t.mat].salvage ?? 0) : 0;
    if (amount > 0) this.drops.push({ x: (col + 0.5) * TS, y: (row + 0.5) * TS, amount });
  }
}
