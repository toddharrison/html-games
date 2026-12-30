import { APPROACH_IDS, type ApproachId } from '../content/approaches';
import { BIOME_IDS, BIOMES, type BiomeId } from '../content/biomes';
import { MATERIALS } from '../content/terrain';
import { DOCTRINE_IDS } from '../content/doctrines';
import type { EnemyId } from '../content/enemies';
import { MODE_IDS, type BattleModeId } from '../content/modes';
import { DEPOT_WEAPONS } from '../content/depot';
import { TRAILER_MODULES } from '../content/trailer';
import * as TUNING from '../content/tuning';
import { forgetLoadedShells, WEAPONS, type WeaponDef, type RoundSpec, type ShellType, type TargetClass, type WeaponId } from '../content/weapons';
import { forgetSteppedWeapons } from '../content/weaponGens';
import { demoCommand } from '../input/demoBot';
import { loadOf } from '../sim/depot';
import { battleForces } from '../sim/encounter';
import { devSpawn } from '../sim/dev';
import { SIM_DT } from '../sim/loop';
import { practiceRun } from '../sim/practice';
import { hashSeed } from '../sim/rng';
import { fullLoad, treadIntegrity } from '../sim/behemoth';
import type { Projectile } from '../sim/entities';
import type { TerrainRecipe } from '../sim/terrain';
import { createWorld, stepWorld, type World } from '../sim/world';

/**
 * The weapon lab (`npm run lab`, scripts/weapon-lab.mjs): measures what each player weapon does,
 * in the bare sim with the autopilot driving, so weapons can be compared for balance. Pure: no
 * Phaser, no DOM. Two tests:
 *
 * - **Battles**: the stock Class II with one slot changed (the weapon under test, or left empty for
 *   the baseline), over a spread of biomes, modes, doctrines, and threats. It reports how the
 *   battles went (extractions, how far, hull damage taken) and what the weapon under test did
 *   (damage by target class, kills, shots, intercepts, EMP catches).
 * - **Gallery**: the weapon under test alone on an invulnerable hull, against a group of one kind of
 *   unit put on screen ahead; how long it takes to kill them all and the damage it does a second.
 *   It fires every trigger at the autopilot's target, so a missile weapon isn't held back for big ones.
 *
 * Damage is counted through `World.probe`, which tells of every hit with the round that made it.
 */

export interface LabConfig {
  label: string;
  slot: string;
  /** null leaves the slot empty: the baseline the slot's weapons are measured against. */
  weapon: WeaponId | null;
  shell?: ShellType;
  /** The weapon's depot price and tons, for the report. */
  price?: number;
  mass?: number;
  /** Changes to try (a variant): deep-merged into `WEAPONS` and the tuning tables for the run, then put back. */
  patch?: LabPatch;
  /** The autopilot fires the slot's missile trigger at every target, not only big ones. */
  free?: boolean;
  /**
   * A whole loadout instead of the stock one (weapon per slot id, `-` empties it), with add-ons and
   * shells: the other slots the weapon under test shares the reactor and the treads with.
   */
  loadout?: Record<string, string>;
  addons?: string[];
  /** Trailer bays, front first (`?trailer=`): the smallest trailer with a bay for each is towed. */
  bays?: string[];
  shells?: Record<string, string>;
  /** Core grades (`reactor: '3'`) and mods (`'reactor.capacitor': '3'`), as the practice URL takes them. */
  grades?: Record<string, string>;
  mods?: Record<string, string>;
  /** Most battle seconds (default 240; a slow, overloaded hull needs longer). */
  seconds?: number;
}

/** Field values to override, by weapon id (`weapons`) or by tuning table name (`tuning`, e.g. `POOL`). */
export interface LabPatch {
  weapons?: Partial<Record<WeaponId, object>>;
  tuning?: Record<string, object>;
}

export interface LabScenario {
  seed: number;
  biome: BiomeId;
  mode: BattleModeId;
  threat: number;
  /** The approach; missing: drawn from the seed (or none). */
  approach?: ApproachId | null;
  /** A minefield's chance per chunk, for every biome (missing: the biome's own). */
  minefields?: number;
}

/**
 * Which battles to play: `mixed` (every biome, approach, mode), `urban` (every battle an urban
 * district: cover everywhere, so lobbed weapons and fire count), `mines` (minefields in most
 * chunks: what keeps the treads whole).
 */
export type ScenarioSet = 'mixed' | 'urban' | 'mines';

export interface BattleResult {
  label: string;
  scenario: LabScenario;
  outcome: 'extracted' | 'destroyed' | 'running';
  seconds: number;
  progress: number;
  kills: number;
  /** Damage the hull took (armor and components through it, as `behemothHit` reports). */
  hullDamage: number;
  treads: number;
  /** Load against capacity (over 1 is overloaded and slow). */
  load: number;
  /** The weapon under test: hit points dealt per target class, kills, shots, ammo left (share). */
  dealt: Record<TargetClass, number>;
  testKills: number;
  shots: number;
  ammoLeft: number | null;
  intercepts: { tries: number; hits: number };
  empCaught: number;
  /** Salvage the battle paid in all, and the part of it from terrain (buildings, wrecks, works). */
  salvage: number;
  tileSalvage: number;
  /** Mines the EMP killed, and mines that went off (under the treads, or shot). */
  minesFried: number;
  minesBlown: number;
  /** The battle mode's targets destroyed, as a share of them all (posts, guns, convoy, train). */
  objective: number;
  /** Mean forward speed (world units/s), and the share of the battle with the capacitor empty. */
  speed: number;
  powerOut: number;
  /** Hit points dealt by every player weapon fitted, by weapon id. */
  byWeapon: Partial<Record<WeaponId, number>>;
  /**
   * The trailer's combat drones (SPEC §5.5 "Drone bays"): the sentinels' intercepts, the hunters'
   * hit points dealt and kills, and drones lost.
   */
  drones: { intercepts: { tries: number; hits: number }; dealt: number; kills: number; lost: number };
  /** The ECM suite (SPEC §5.5): enemy missiles it scattered, and hull damage from enemy missiles that got through. */
  ecm: { jammed: number; missileHull: number };
  /** The BFR (SPEC §6): rockets fired, hit points dealt and kills, and damage its own blasts did the hull and the trailer. */
  bfr: { shots: number; dealt: number; kills: number; ownHull: number; ownTrailer: number };
}

/** The demolition run: salvage from terrain a minute, the weapon alone in a city with no defenders. */
export interface DemolitionResult {
  label: string;
  seed: number;
  seconds: number;
  tileSalvage: number;
  /** Building tiles knocked down or burned out (intact or damaged to destroyed or flattened). */
  razed: number;
  shots: number;
}

export interface GalleryResult {
  label: string;
  target: EnemyId;
  count: number;
  seed: number;
  /** Seconds to kill the whole group, or null if it didn't in time. */
  clearedIn: number | null;
  killed: number;
  dealt: number;
  shots: number;
  seconds: number;
}

/** A real battle's field: the 576×324 screen's frame and 21 tiles across (`battleLayout`). */
const FIELD = { frameWidth: 324, fieldRows: 21 };


/** Every round a weapon can fire (its projectile and each shell), mapped back to the weapons that fire it (two share the ballistic missile). */
const ROUND_OWNERS = new Map<RoundSpec | object, WeaponId[]>();
for (const w of Object.values(WEAPONS)) {
  for (const s of [w.projectile, ...Object.values(w.shells ?? {})]) ROUND_OWNERS.set(s, [...(ROUND_OWNERS.get(s) ?? []), w.id]);
}

/**
 * The modes the battles rotate through. Not the Gauntlet: its attack trains win nearly every time
 * (their balance is a task of its own, TODO M4), which says nothing about the weapons. Not Pursuit
 * either: no map node draws it yet, and the lab's battles are the map's.
 */
const LAB_MODES: readonly BattleModeId[] = MODE_IDS.filter((m) => m !== 'gauntlet' && m !== 'pursuit');

/** Battle `i` of the spread: biomes in turn, modes rotating, doctrines and threats from the seed. */
export function labScenario(i: number, set: ScenarioSet = 'mixed', threats: readonly number[] = [7, 9, 11]): LabScenario {
  const nb = BIOME_IDS.length;
  const seed = 1000 + 7919 * i;
  return {
    seed,
    biome: BIOME_IDS[i % nb]!,
    mode: LAB_MODES[(i + Math.floor(i / nb)) % LAB_MODES.length]!,
    threat: threats[i % threats.length]!,
    ...(set === 'urban' ? { approach: 'urban' as const } : {}),
    ...(set === 'mines' ? { minefields: LAB_MINEFIELDS } : {}),
  };
}

/** A minefield's chance per chunk in the `mines` set (the biomes' own run 0.05 to 0.08). */
const LAB_MINEFIELDS = 0.5;

/** Deep-merges `patch` into `target` in place; returns a function that puts every value back. */
function merge(target: Record<string, unknown>, patch: object): () => void {
  const undo: (() => void)[] = [];
  for (const [k, v] of Object.entries(patch)) {
    const old = target[k];
    if (v && typeof v === 'object' && !Array.isArray(v) && old && typeof old === 'object') undo.push(merge(old as Record<string, unknown>, v));
    else {
      target[k] = v;
      undo.push(() => (old === undefined ? delete target[k] : (target[k] = old)));
    }
  }
  return () => undo.reverse().forEach((f) => f());
}

/** Runs `fn` with the config's patch applied (to the shared tables), and puts them back after. */
export function withPatch<T>(c: LabConfig, fn: () => T): T {
  const undo: (() => void)[] = [];
  for (const [id, p] of Object.entries(c.patch?.weapons ?? {})) undo.push(merge(WEAPONS[id as WeaponId] as unknown as Record<string, unknown>, p));
  for (const [name, p] of Object.entries(c.patch?.tuning ?? {})) undo.push(merge((TUNING as Record<string, unknown>)[name] as Record<string, unknown>, p));
  // A gun loaded with a shell is a cached copy of the weapon: drop the copies on the way in and out.
  forgetLoadedShells();
  forgetSteppedWeapons();
  try {
    return fn();
  } finally {
    undo.reverse().forEach((f) => f());
    forgetLoadedShells();
    forgetSteppedWeapons();
  }
}

function labRun(seed: number, c: LabConfig) {
  return practiceRun(seed, {
    addons: c.addons ?? [],
    bays: c.bays ?? null,
    weapons: { ...c.loadout, ...(c.slot ? { [c.slot]: c.weapon ?? '-' } : {}) },
    shells: { ...c.shells, ...(c.shell ? { [c.slot]: c.shell } : {}) },
    grades: c.grades ?? {},
    mods: c.mods ?? {},
  });
}

/** Counts what the weapon under test does, from the world's probe and events. */
function tally(w: World, weapon: WeaponId | null) {
  const t = {
    dealt: { infantry: 0, light: 0, heavy: 0 } as Record<TargetClass, number>,
    byWeapon: {} as Partial<Record<WeaponId, number>>,
    kills: 0,
    shots: 0,
    hull: 0,
    intercepts: { tries: 0, hits: 0 },
    emp: 0,
    tileSalvage: 0,
    fried: 0,
    mines: 0,
    razed: 0,
    drones: { intercepts: { tries: 0, hits: 0 }, dealt: 0, kills: 0, lost: 0 },
    ecm: { jammed: 0, missileHull: 0 },
    bfr: { shots: 0, dealt: 0, kills: 0, ownHull: 0, ownTrailer: 0 },
  };
  // Enemy missiles in flight before a step: a hull hit where one ended that step was its.
  let missiles: { p: Projectile; x: number; y: number }[] = [];
  const fitted = new Set(w.behemoth.hardpoints.flatMap((h) => (h.weapon ? [h.weapon.id] : [])));
  w.probe = (e, spec, amount) => {
    if (spec === WEAPONS.bfr.projectile) {
      t.bfr.dealt += amount;
      if (amount >= e.hp && e.hp > 0) t.bfr.kills++;
    }
    if (spec === WEAPONS.hunterGun.projectile) {
      t.drones.dealt += amount;
      if (amount >= e.hp && e.hp > 0) t.drones.kills++;
    }
    const owner = ROUND_OWNERS.get(spec)?.find((id) => fitted.has(id));
    if (owner && WEAPONS[owner].size) t.byWeapon[owner] = (t.byWeapon[owner] ?? 0) + amount;
    if (weapon === null) return;
    // Burning set by the weapon carries its round; plain tile fire and lightning don't count.
    if (!ROUND_OWNERS.get(spec)?.includes(weapon)) return;
    t.dealt[e.def.targetClass] += amount;
    if (amount >= e.hp && e.hp > 0) t.kills++;
  };
  const before = () => {
    missiles = w.projectiles.filter((p) => p.alive && p.owner === 'enemy' && p.kind === 'missile').map((p) => ({ p, x: p.x, y: p.y }));
  };
  const read = () => {
    // A BFR's own blast: the hull's and the trailer's hits that follow it in the step are its.
    let own = false;
    for (const ev of w.events) {
      if (ev.type === 'explosion' && ev.huge) own = true;
      if (ev.type === 'behemothHit') {
        if (own) t.bfr.ownHull += ev.damage;
        else if (missiles.some((m) => !m.p.alive && Math.hypot(ev.x - m.x, ev.y - m.y) < 30)) t.ecm.missileHull += ev.damage;
      } else if (ev.type === 'trailerHit' && own) t.bfr.ownTrailer += ev.damage;
      else if (ev.type === 'jammed' && ev.own) t.ecm.jammed++;
      else if (ev.type === 'fire' && ev.weapon === 'bfr') t.bfr.shots++;
      if (ev.type === 'fire' && ev.owner === 'player' && ev.weapon === weapon) t.shots++;
      else if (ev.type === 'beam' && ev.weapon === weapon) t.shots++;
      else if (ev.type === 'behemothHit') t.hull += ev.damage;
      else if (ev.type === 'droneLost') t.drones.lost++;
      else if (ev.type === 'intercept' && ev.weapon === 'sentinelLaser') {
        t.drones.intercepts.tries++;
        if (ev.hit) t.drones.intercepts.hits++;
      }
      else if (ev.type === 'intercept' && ev.weapon === weapon) {
        t.intercepts.tries++;
        if (ev.hit) t.intercepts.hits++;
      } else if (ev.type === 'emp' && weapon !== null && WEAPONS[weapon].projectile.kind === 'pulse') t.emp += ev.caught;
      else if (ev.type === 'salvage' && ev.source === 'tile') t.tileSalvage += ev.amount;
      else if (ev.type === 'mineFried') t.fried++;
      else if (ev.type === 'tileChanged' && (ev.state === 'destroyed' || ev.state === 'flattened')) {
        if (ev.mat === 'mine') t.mines++;
        else if ((MATERIALS[ev.mat].salvage ?? 0) > 0) t.razed++;
      }
    }
    w.events.length = 0;
  };
  return { t, before, read };
}

export function runBattle(c: LabConfig, s: LabScenario, seconds = c.seconds ?? 240): BattleResult {
  const mines = s.minefields === undefined ? [] : BIOME_IDS.map((b) => merge(BIOMES[b].mix as unknown as Record<string, unknown>, { minefields: s.minefields }));
  try {
    return withPatch(c, () => battle(c, s, seconds));
  } finally {
    mines.forEach((undo) => undo());
  }
}

function battle(c: LabConfig, s: LabScenario, seconds: number): BattleResult {
  const run = labRun(s.seed, c);
  const approaches = [null, ...APPROACH_IDS];
  const approach = s.approach !== undefined ? s.approach : approaches[hashSeed(s.seed, 0xa99) % approaches.length]!;
  const doctrine = DOCTRINE_IDS[hashSeed(s.seed, 0xd0c) % DOCTRINE_IDS.length]!;
  const recipe = { biome: s.biome, approach };
  const w = createWorld({
    seed: hashSeed(s.seed, 0xba7),
    recipe,
    ...FIELD,
    behemoth: run.behemoth,
    ...battleForces(s.threat, doctrine, s.biome, approach),
    objective: { mode: s.mode, strength: 'normal', ...(s.mode === 'intercept' ? { doctrine } : {}) },
    condition: null,
  });
  const load = loadOf(run.behemoth);
  const { t, before, read } = tally(w, c.weapon);
  const startX = w.behemoth.x;
  let steps = 0;
  let out = 0;
  while (steps * SIM_DT < seconds && !w.behemoth.destroyed && w.extractedAt === null) {
    const cmd = demoCommand(w);
    before();
    stepWorld(w, c.free ? { ...cmd, fireMissile: cmd.fireMain && w.enemies.some((e) => e.alive) } : cmd);
    read();
    if (w.behemoth.power.stored < 1) out++;
    steps++;
  }
  const h = c.slot ? w.behemoth.hardpoints.find((hp) => hp.slot.id === c.slot) : undefined;
  const full = h?.weapon ? fullLoad(w.behemoth.chassis, h.slot, h.weapon) : null;
  return {
    label: c.label,
    scenario: s,
    outcome: w.behemoth.destroyed ? 'destroyed' : w.extractedAt !== null ? 'extracted' : 'running',
    seconds: steps * SIM_DT,
    progress: Math.min(1, (w.behemoth.x - startX) / Math.max(1, w.exitX - startX)),
    kills: w.stats.kills,
    hullDamage: t.hull,
    treads: treadIntegrity(w.behemoth),
    load: load.mass / load.capacity,
    dealt: t.dealt,
    testKills: t.kills,
    shots: t.shots,
    ammoLeft: full && h && h.ammo !== null ? h.ammo / full : null,
    intercepts: t.intercepts,
    empCaught: t.emp,
    salvage: w.stats.salvage,
    tileSalvage: t.tileSalvage,
    minesFried: t.fried,
    // A fried mine is also a destroyed tile.
    minesBlown: Math.max(0, t.mines - t.fried),
    objective: w.objective.total > 0 ? w.objective.destroyed / w.objective.total : 0,
    speed: (w.behemoth.x - startX) / Math.max(SIM_DT, steps * SIM_DT),
    powerOut: out / Math.max(1, steps),
    byWeapon: t.byWeapon,
    drones: t.drones,
    ecm: t.ecm,
    bfr: t.bfr,
  };
}

/** The gallery's groups: a kind of unit and how many of it. */
export const GALLERY: readonly { target: EnemyId; count: number }[] = [
  { target: 'infantry', count: 6 },
  { target: 'weaponsTeam', count: 3 },
  { target: 'lightTank', count: 4 },
  { target: 'hovercraft', count: 4 },
  { target: 'missileLauncher', count: 3 },
  { target: 'heavyTank', count: 3 },
  { target: 'spiderWalker', count: 2 },
  { target: 'gunEmplacement', count: 2 },
  { target: 'siegeTank', count: 1 },
];

/**
 * The weapon alone (every other slot emptied) on an invulnerable hull, against `count` of `target`
 * put on screen ahead, with nothing else in the battle.
 */
export function runGallery(c: LabConfig, target: EnemyId, count: number, seed: number, seconds = 45): GalleryResult {
  return withPatch(c, () => gallery(c, target, count, seed, seconds));
}

/**
 * The weapon alone (every other hull slot emptied) on an invulnerable hull, in a battle with no
 * defenders: the posts cleared and the alert clock stopped.
 */
function soloWorld(c: LabConfig, seed: number, worldSeed: number, recipe: TerrainRecipe): World {
  const others = ['turret', 'prow', 'spine', 'flankL', 'flankR', 'pd'].filter((id) => id !== c.slot);
  const run = labRun(seed, { ...c, loadout: Object.fromEntries(others.map((id) => [id, '-'])) });
  const w = createWorld({ seed: worldSeed, recipe, ...FIELD, behemoth: run.behemoth, threat: 0, mix: {}, condition: null });
  w.behemoth.invulnerable = true;
  for (const e of w.enemies) e.alive = false;
  w.enemies.length = 0;
  w.encounter.alert.next = Infinity;
  return w;
}

function gallery(c: LabConfig, target: EnemyId, count: number, seed: number, seconds: number): GalleryResult {
  const w = soloWorld(c, seed, hashSeed(seed, 0x6a1), { biome: 'wasteland', approach: null });
  // Run up a little so the hull is under way, then put the group on screen ahead.
  for (let i = 0; i < 60; i++) stepWorld(w, { ...demoCommand(w), fireMain: false, fireSecondary: false, fireMissile: false });
  w.events.length = 0;
  const group = Array.from({ length: count }, () => devSpawn(w, target, 'near')).filter((e) => e !== null);
  const { t, read } = tally(w, c.weapon);
  let steps = 0;
  let clearedIn: number | null = null;
  while (steps * SIM_DT < seconds) {
    const cmd = demoCommand(w);
    const on = cmd.fireMain;
    stepWorld(w, { ...cmd, throttle: -1, fireMain: on, fireSecondary: on, fireMissile: on });
    read();
    steps++;
    if (group.every((e) => !e.alive)) {
      clearedIn = steps * SIM_DT;
      break;
    }
  }
  return {
    label: c.label,
    target,
    count: group.length,
    seed,
    clearedIn,
    killed: group.filter((e) => !e.alive).length,
    dealt: t.dealt.infantry + t.dealt.light + t.dealt.heavy,
    shots: t.shots,
    seconds: steps * SIM_DT,
  };
}

/**
 * The demolition run: the weapon alone (every other slot emptied) on an invulnerable hull, through
 * an urban district with no defenders, aimed at the nearest standing building in reach ahead, on a
 * trigger whatever its default (an auto weapon only fires at units). What it pays is salvage from
 * terrain; the empty slot's run is what the hull earns by crushing alone.
 */
export function runDemolition(c: LabConfig, seed: number, seconds = 60): DemolitionResult {
  return withPatch(c, () => demolition(c, seed, seconds));
}

function demolition(c: LabConfig, seed: number, seconds: number): DemolitionResult {
  const w = soloWorld(c, seed, hashSeed(seed, 0xde3), { biome: BIOME_IDS[seed % BIOME_IDS.length]!, approach: 'urban' });
  const h = w.behemoth.hardpoints.find((hp) => hp.slot.id === c.slot);
  if (h?.weapon && h.binding === 'auto' && h.weapon.projectile.kind !== 'intercept' && h.weapon.projectile.kind !== 'pulse') h.binding = 'lmb';
  const reach = h?.weapon ? weaponReach(h.weapon.projectile) : 0;
  const { t, read } = tally(w, c.weapon);
  let steps = 0;
  while (steps * SIM_DT < seconds && w.extractedAt === null) {
    const cmd = demoCommand(w);
    const aim = nearestBuilding(w, reach);
    stepWorld(w, aim ? { ...cmd, aimX: aim.x, aimY: aim.y, fireMain: true, fireSecondary: true, fireMissile: true } : { ...cmd, fireMain: false, fireSecondary: false, fireMissile: false });
    read();
    steps++;
  }
  return { label: c.label, seed, seconds: steps * SIM_DT, tileSalvage: t.tileSalvage, razed: t.razed, shots: t.shots };
}

/** How far a round reaches, for aiming at buildings. */
function weaponReach(spec: WeaponDef['projectile']): number {
  if ('maxRange' in spec) return spec.maxRange;
  if ('range' in spec) return spec.range;
  return 0;
}

/** The nearest standing tile that pays salvage, ahead of the hull and within `reach`. */
function nearestBuilding(w: World, reach: number): { x: number; y: number } | null {
  const b = w.behemoth;
  const ts = TUNING.TERRAIN_GEN.tileSize;
  let best: { x: number; y: number } | null = null;
  let bestD = Infinity;
  for (let col = Math.floor(b.x / ts); col <= Math.floor((b.x + reach) / ts); col++) {
    for (let row = 0; row < w.terrain.rows; row++) {
      const tile = w.terrain.tile(col, row);
      if (!tile || (tile.state !== 'intact' && tile.state !== 'damaged') || !(MATERIALS[tile.mat].salvage ?? 0)) continue;
      const x = (col + 0.5) * ts;
      const y = (row + 0.5) * ts;
      const d = Math.hypot(x - b.x, y - b.y);
      if (d < reach && d < bestD) {
        bestD = d;
        best = { x, y };
      }
    }
  }
  return best;
}

/** The configs to test for each slot: every player weapon that fits it (each shell for main guns), and the empty slot. */
export function labConfigs(): LabConfig[] {
  const out: LabConfig[] = [];
  const add = (slot: string, ids: WeaponId[]) => {
    out.push({ label: `${slot}:-`, slot, weapon: null });
    for (const id of ids) {
      const shells = Object.keys(WEAPONS[id].shells ?? {}) as ShellType[];
      const info = { slot, weapon: id, price: DEPOT_WEAPONS[id]?.price ?? 0, mass: WEAPONS[id].mass ?? 0 };
      if (shells.length === 0) out.push({ label: `${slot}:${id}`, ...info });
      else for (const sh of shells) out.push({ label: `${slot}:${id}.${sh}`, ...info, shell: sh });
    }
  };
  const sized = (size: 'S' | 'M' | 'L') => (Object.keys(WEAPONS) as WeaponId[]).filter((id) => WEAPONS[id].size === size);
  add('turret', sized('L'));
  add('spine', sized('M'));
  add('flankL', sized('S').filter((id) => WEAPONS[id].projectile.kind !== 'intercept'));
  add('pd', sized('S').filter((id) => WEAPONS[id].projectile.kind === 'intercept'));
  // The stock hull towing a trailer with one module (or none: the baseline the modules are measured against).
  out.push({ label: 'bay:-', slot: '', weapon: null, bays: ['-'] });
  for (const id of Object.keys(TRAILER_MODULES)) out.push({ label: `bay:${id}`, slot: '', weapon: null, bays: [id] });
  return out;
}

