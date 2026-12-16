import { APPROACHES } from '../content/approaches';
import { BIOMES } from '../content/biomes';
import { ARMOR_ARCS, CHASSIS, type ChassisId } from '../content/chassis';
import { DEFAULT_BOT_STYLE, type BotStyleId } from '../content/botStyles';
import { DOCTRINES, type DoctrineId } from '../content/doctrines';
import { ENEMIES, type EnemyId } from '../content/enemies';
import { MODES, type BattleModeId } from '../content/modes';
import { TRAILER_MODULES } from '../content/trailer';
import { forgetLoadedShells, WEAPONS, type RoundSpec, type WeaponId } from '../content/weapons';
import { botCommand } from '../input/demoBot';
import { createDemoWorld, demoClip, demoLoadout, demoRun, type DemoClip } from '../scenes/demo';
import * as TUNING from '../content/tuning';
import { PURSUIT, TERRAIN_GEN } from '../content/tuning';
import { isRingMain, speedLimits, treadIntegrity, type BehemothState } from '../sim/behemoth';
import type { Projectile } from '../sim/entities';
import type { KillCause } from '../sim/events';
import { POINT_DEFENSE_SHOT } from '../sim/weapons';
import { SIM_DT } from '../sim/loop';
import { pursuitLead } from '../sim/monolith';
import { battleEnemy, battleSeed } from '../sim/run';
import { createWorld, stepWorld, type World } from '../sim/world';

/**
 * The autopilot bench (`npm run bench`, scripts/bench.mjs): plays battles with the autopilot in the
 * bare sim, with no browser, rendering, or sound, as fast as the CPU goes (a 90 s battle takes about
 * half a second). For tuning the autopilot and the battles it plays; use `npm run playtest` only to
 * see the real page. `runBench` plays one hull; `runBenchAll` plays every hull over the same battles,
 * for `benchAllReport` to compare. Pure: no Phaser, no DOM.
 *
 * With a `mode` every battle is the clip's fought as that mode, at its ordinary length on the real
 * battlefield (`PURSUIT_BENCH.field`); a Pursuit (SPEC §4.4: the Monolith behind, its command post
 * ahead) for up to `PURSUIT_BENCH.seconds`, with `pursuitReport` giving a line a hull. With a
 * `doctrine` the defenders are that doctrine's in every battle. Every row carries a `BenchTally`
 * (`tallyReport`), and `withBenchPatch` plays any of it with the content tables changed.
 */

export interface BenchOptions {
  /** Battles to play: clip settings `first`, `first + 1`, … (biome, mode, approach, condition). */
  count: number;
  first: number;
  /** Seconds of battle each, at most (it stops sooner on extraction or destruction). */
  seconds: number;
  /** 'random': each clip's random attract-mode loadout; 'stock': the hull's starting loadout. */
  loadout: 'random' | 'stock';
  /** The hull played. */
  hull: ChassisId;
  /** The bot's play style. */
  style: BotStyleId;
  /** Every battle fought as this mode, on the real field (`PURSUIT_BENCH.field`; a Pursuit also to `PURSUIT_BENCH.seconds`); null: each clip's own mode, on the attract mode's field. */
  mode: BattleModeId | null;
  /** Every battle against this doctrine's forces; null: each clip's own. */
  doctrine: DoctrineId | null;
}

/** What the sappers, the guards, the jump troops, and the mobile radars came to in a battle (counts and sums; the bench's `--tally`). */
export interface BenchTally {
  /** Sapper teams that got aboard. */
  aboard: number;
  /** Their charges gone off on the hull, and on the ground. */
  hullCharges: number;
  groundCharges: number;
  /** A Breach wall's guns destroyed, and field batteries destroyed. */
  wallGuns: number;
  batteries: number;
  /** The player's rounds shot down by the enemy's point defense. */
  shotDown: number;
  /** Jump troops (SPEC §7.7): pairs and soldiers fielded, soldiers killed. */
  jumpPairs: number;
  jumpSoldiers: number;
  jumpKilled: number;
  /** Seconds from fielding to death, summed over the soldiers killed; and over the pairs both of whose soldiers were. */
  jumpLife: number;
  jumpPairsDead: number;
  jumpPairLife: number;
  /** What killed them: the hull's point defense, a hunter drone, anything else (on the ground), the treads, the reactor's blast. */
  jumpPd: number;
  jumpHunter: number;
  jumpGround: number;
  jumpCrushed: number;
  jumpBlast: number;
  /** What their rockets did to the hull and its trailer. */
  jumpDamage: number;
  /** Mobile radars (SPEC §7.8): fielded, seconds they held a track (summed over them), killed, and seconds from fielding to death summed over those killed. */
  radars: number;
  radarTrack: number;
  radarKilled: number;
  radarLife: number;
  /** What killed them: the treads or a ram, a missile, a shell, a bullet, a beam (laser, rail, arc), anything else. */
  radarCrushed: number;
  radarMissile: number;
  radarShell: number;
  radarGun: number;
  radarBeam: number;
  radarOther: number;
  /** Hits on the hull and its trailer from the enemy's lobbed shells (batteries, howitzers) and its missiles, and the damage they did. */
  lobbedHits: number;
  lobbedDamage: number;
  missileHits: number;
  missileDamage: number;
}

const TALLY: readonly (readonly [keyof BenchTally, string])[] = [
  ['aboard', 'aboard'],
  ['hullCharges', 'on hull'],
  ['groundCharges', 'on ground'],
  ['wallGuns', 'wall guns'],
  ['batteries', 'batteries'],
  ['shotDown', 'shot down'],
];

const JUMP_TALLY: readonly (readonly [keyof BenchTally, string])[] = [
  ['jumpPairs', 'pairs'],
  ['jumpSoldiers', 'soldiers'],
  ['jumpKilled', 'killed'],
  ['jumpPd', 'by PD'],
  ['jumpHunter', 'hunters'],
  ['jumpGround', 'ground fire'],
  ['jumpCrushed', 'crushed'],
  ['jumpBlast', 'blast'],
  ['jumpDamage', 'rocket dmg'],
];

const RADAR_TALLY: readonly (readonly [keyof BenchTally, string])[] = [
  ['radars', 'radars'],
  ['radarTrack', 'track s'],
  ['radarKilled', 'killed'],
  ['radarCrushed', 'crushed'],
  ['radarMissile', 'missiles'],
  ['radarShell', 'shells'],
  ['radarGun', 'guns'],
  ['radarBeam', 'beams'],
  ['radarOther', 'other'],
  ['lobbedHits', 'lobbed hits'],
  ['lobbedDamage', 'lobbed dmg'],
  ['missileHits', 'missile hits'],
  ['missileDamage', 'missile dmg'],
];

export function newTally(): BenchTally {
  return {
    aboard: 0,
    hullCharges: 0,
    groundCharges: 0,
    wallGuns: 0,
    batteries: 0,
    shotDown: 0,
    jumpPairs: 0,
    jumpSoldiers: 0,
    jumpKilled: 0,
    jumpLife: 0,
    jumpPairsDead: 0,
    jumpPairLife: 0,
    jumpPd: 0,
    jumpHunter: 0,
    jumpGround: 0,
    jumpCrushed: 0,
    jumpBlast: 0,
    jumpDamage: 0,
    radars: 0,
    radarTrack: 0,
    radarKilled: 0,
    radarLife: 0,
    radarCrushed: 0,
    radarMissile: 0,
    radarShell: 0,
    radarGun: 0,
    radarBeam: 0,
    radarOther: 0,
    lobbedHits: 0,
    lobbedDamage: 0,
    missileHits: 0,
    missileDamage: 0,
  };
}

/** What the tally keeps of a battle's jump troops and radars between its steps. */
interface Watch {
  /** When each soldier was first seen, and its pair (the lower of the two ids). */
  born: Map<number, { t: number; pair: number }>;
  /** When each pair was fielded, and how many of it are alive. */
  pairs: Map<number, { t: number; left: number }>;
  /** The round that last hurt each soldier and each radar (`World.probe`). */
  hurt: Map<number, RoundSpec>;
  /** Their rockets in flight after the last step. */
  rockets: Projectile[];
  /** When each radar was first seen. */
  radars: Map<number, number>;
  /** The enemy's lobbed shells and missiles in flight after the last step. */
  rounds: Projectile[];
}

const WATCH = new WeakMap<World, Watch>();

const WALL_GUNS: readonly EnemyId[] = [...MODES.breach.fortress!.units, MODES.breach.fortress!.howitzer.unit];

/** Adds the step's events to a tally (before they're cleared). An interception by a gun that isn't the hull's or its drones' is the enemy's. */
export function tallyStep(w: World, t: BenchTally): void {
  const jw = watch(w, t);
  // A lobbed shell's burst (its `explosion` where the shell came down) hurts the hull at the nearest point of it within its radius.
  let burst: { x: number; y: number; radius: number } | null = null;
  for (const ev of w.events) {
    if (ev.type === 'explosion') burst = jw.rounds.some((p) => !p.alive && p.kind === 'shell' && p.x === ev.x && p.y === ev.y) ? ev : null;
    if (ev.type === 'behemothHit' || ev.type === 'trailerHit') {
      if (jw.rounds.some((p) => !p.alive && p.kind === 'missile' && p.x === ev.x && p.y === ev.y)) {
        t.missileHits++;
        t.missileDamage += ev.damage;
      } else if (burst && Math.hypot(ev.x - burst.x, ev.y - burst.y) <= burst.radius + 1e-6) {
        t.lobbedHits++;
        t.lobbedDamage += ev.damage;
      }
    }
    if (ev.type === 'enemyDestroyed' && ev.enemy === 'mobileRadar') radarKilled(w, jw, t, ev.id, ev.cause);
    if (ev.type === 'boarded') t.aboard++;
    else if (ev.type === 'chargeBlast') t.hullCharges++;
    else if (ev.type === 'chargeFired') t.groundCharges++;
    else if (ev.type === 'enemyDestroyed' && WALL_GUNS.includes(ev.enemy)) t.wallGuns++;
    else if (ev.type === 'enemyDestroyed' && ev.enemy === 'artillery') t.batteries++;
    else if (ev.type === 'intercept' && ev.hit && !playerGun(w, ev.weapon)) t.shotDown++;
    else if (ev.type === 'enemyDestroyed' && ev.enemy === 'jumpTroops') jumpKilled(w, jw, t, ev.id, ev.cause);
    else if ((ev.type === 'behemothHit' || ev.type === 'trailerHit') && jw.rockets.some((p) => !p.alive && p.x === ev.x && p.y === ev.y)) t.jumpDamage += ev.damage;
  }
  jw.rockets = w.projectiles.filter((p) => p.alive && p.weapon.id === 'jumpRocket');
  jw.rounds = w.projectiles.filter((p) => p.alive && p.owner === 'enemy' && (p.kind === 'missile' || (p.weapon.projectile.kind === 'shell' && !!p.weapon.projectile.lobbed)));
  for (const e of w.enemies) if (e.def.radar && e.alive && e.ai.track) t.radarTrack += SIM_DT;
}

function radarKilled(w: World, jw: Watch, t: BenchTally, id: number, cause: KillCause): void {
  t.radarKilled++;
  const born = jw.radars.get(id);
  if (born !== undefined) t.radarLife += w.time - born;
  const kind = jw.hurt.get(id)?.kind;
  if (cause === 'crushed' || cause === 'trailer') t.radarCrushed++;
  else if (cause !== 'shot') t.radarOther++;
  else if (kind === 'missile') t.radarMissile++;
  else if (kind === 'shell') t.radarShell++;
  else if (kind === 'bullet') t.radarGun++;
  else if (kind === 'beam' || kind === 'rail' || kind === 'arc') t.radarBeam++;
  else t.radarOther++;
}

/** The battle's jump troops and radars newly fielded counted, and what is kept of them between steps (the probe set on the first). */
function watch(w: World, t: BenchTally): Watch {
  let jw = WATCH.get(w);
  if (!jw) {
    const kept: Watch = { born: new Map(), pairs: new Map(), hurt: new Map(), rockets: [], radars: new Map(), rounds: [] };
    w.probe = (e, spec) => {
      if (e.def.jump || e.def.radar) kept.hurt.set(e.id, spec);
    };
    WATCH.set(w, (jw = kept));
  }
  for (const e of w.enemies) {
    if (!e.def.radar || jw.radars.has(e.id)) continue;
    jw.radars.set(e.id, w.time);
    t.radars++;
  }
  for (const e of w.enemies) {
    if (!e.def.jump || jw.born.has(e.id)) continue;
    const pair = Math.min(e.id, e.ai.jump?.partner ?? e.id);
    jw.born.set(e.id, { t: w.time, pair });
    t.jumpSoldiers++;
    const p = jw.pairs.get(pair);
    if (p) p.left++;
    else {
      jw.pairs.set(pair, { t: w.time, left: 1 });
      t.jumpPairs++;
    }
  }
  return jw;
}

function jumpKilled(w: World, jw: Watch, t: BenchTally, id: number, cause: KillCause): void {
  t.jumpKilled++;
  const born = jw.born.get(id);
  if (born) {
    t.jumpLife += w.time - born.t;
    const p = jw.pairs.get(born.pair)!;
    if (--p.left === 0) {
      t.jumpPairsDead++;
      t.jumpPairLife += w.time - p.t;
    }
  }
  const spec = jw.hurt.get(id);
  if (cause === 'crushed') t.jumpCrushed++;
  else if (cause === 'blast') t.jumpBlast++;
  else if (cause === 'shot' && spec === POINT_DEFENSE_SHOT) t.jumpPd++;
  else if (cause === 'shot' && spec === WEAPONS.hunterGun.projectile) t.jumpHunter++;
  else t.jumpGround++;
}

function playerGun(w: World, id: WeaponId): boolean {
  return w.behemoth.hardpoints.some((h) => h.weapon?.id === id) || Object.values(TRAILER_MODULES).some((m) => 'gun' in m && m.gun === id);
}

/** The tallies as a table, a line a group (a hull; the run bench's hull and style), means a battle. */
export function tallyReport(groups: readonly { name: string; tallies: readonly BenchTally[] }[]): string {
  const pad = (v: string | number, n: number) => String(v).padEnd(n);
  const width = Math.max(13, ...groups.map((g) => g.name.length + 2));
  const lines = ['Sappers and guards, means a battle:', `${pad('', width)}${pad('battles', 9)}${TALLY.map(([, head]) => pad(head, head.length + 2)).join('')}`.trimEnd()];
  for (const g of groups) {
    const mean = (k: keyof BenchTally) => (g.tallies.reduce((t, r) => t + r[k], 0) / Math.max(1, g.tallies.length)).toFixed(2);
    lines.push(`${pad(g.name, width)}${pad(g.tallies.length, 9)}${TALLY.map(([k, head]) => pad(mean(k), head.length + 2)).join('')}`.trimEnd());
  }
  lines.push('', 'Jump troops, means a battle; lives in seconds, a soldier killed and a pair wiped out:', `${pad('', width)}${pad('battles', 9)}${JUMP_TALLY.map(([, head]) => pad(head, head.length + 2)).join('')}${pad('life', 7)}pair life`);
  for (const g of groups) {
    const sum = (k: keyof BenchTally) => g.tallies.reduce((t, r) => t + r[k], 0);
    const mean = (k: keyof BenchTally) => (sum(k) / Math.max(1, g.tallies.length)).toFixed(2);
    const per = (k: keyof BenchTally, n: keyof BenchTally) => (sum(n) > 0 ? (sum(k) / sum(n)).toFixed(1) : '-');
    lines.push(`${pad(g.name, width)}${pad(g.tallies.length, 9)}${JUMP_TALLY.map(([k, head]) => pad(mean(k), head.length + 2)).join('')}${pad(per('jumpLife', 'jumpKilled'), 7)}${per('jumpPairLife', 'jumpPairsDead')}`.trimEnd());
  }
  lines.push('', 'Mobile radars and the hits they aim, means a battle; life in seconds, a radar killed:', `${pad('', width)}${pad('battles', 9)}${RADAR_TALLY.map(([, head]) => pad(head, head.length + 2)).join('')}life`);
  for (const g of groups) {
    const sum = (k: keyof BenchTally) => g.tallies.reduce((t, r) => t + r[k], 0);
    const mean = (k: keyof BenchTally) => (sum(k) / Math.max(1, g.tallies.length)).toFixed(2);
    lines.push(`${pad(g.name, width)}${pad(g.tallies.length, 9)}${RADAR_TALLY.map(([k, head]) => pad(mean(k), head.length + 2)).join('')}${sum('radarKilled') > 0 ? (sum('radarLife') / sum('radarKilled')).toFixed(1) : '-'}`.trimEnd());
  }
  return lines.join('\n');
}

/** The tables a patch can reach, by the name it uses for each. */
const PATCHED = { enemies: ENEMIES, doctrines: DOCTRINES, weapons: WEAPONS, modes: MODES, biomes: BIOMES, approaches: APPROACHES, chassis: CHASSIS, tuning: TUNING };

/**
 * A bench patch (`--patch file.json`): by table (`PATCHED`'s names; `tuning`'s keys are tuning.ts's
 * exports), values deep-merged into the shared content and tuning tables, e.g.
 * `{ "doctrines": { "combined": { "mix": { "sappers": 0 } } } }`. A weight of 0 in a mix draws
 * exactly as the unit's absence does (`drawUnit` and `cheapest` skip it), so nothing needs removing.
 */
export type BenchPatch = Partial<Record<keyof typeof PATCHED, object>>;

/** Deep-merges `patch` into `target` in place; returns a function that puts every value back (the weapon lab's `merge`). */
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

/** Runs `fn` with the patch applied to the shared tables, and puts them back after (as the weapon lab's `withPatch`). */
export function withBenchPatch<T>(patch: BenchPatch | undefined, fn: () => T): T {
  const undo: (() => void)[] = [];
  try {
    for (const [name, p] of Object.entries(patch ?? {})) {
      if (!(name in PATCHED)) throw new Error(`patch: no table "${name}" (${Object.keys(PATCHED).join(', ')})`);
      undo.push(merge(PATCHED[name as keyof typeof PATCHED] as unknown as Record<string, unknown>, p));
    }
    // A gun loaded with a shell is a cached copy of the weapon: drop the copies on the way in and out.
    forgetLoadedShells();
    return fn();
  } finally {
    undo.reverse().forEach((f) => f());
    forgetLoadedShells();
  }
}

export interface BenchRow {
  clip: DemoClip;
  /** The main guns: every L gun, and the gun in each ring's main slot whatever its size (the Carrier's island). */
  guns: string;
  outcome: 'extracted' | 'destroyed' | 'running';
  seconds: number;
  /** Share of the way to the extraction line. */
  progress: number;
  treads: number;
  /** Share of armor left over every zone. */
  armor: number;
  kills: number;
  /** Steering reversals (left to right or back) a minute, and mean sideways speed. */
  reversals: number;
  sideways: number;
  /** A Pursuit's own measures; null in any other battle. */
  pursuit: PursuitStats | null;
  tally: BenchTally;
}

/** What a Pursuit battle came to, its leads in seconds of the hull's cruise as it entered the battle (`PURSUIT.lead`'s and `ceiling`'s unit). */
export interface PursuitStats {
  /** The command post was destroyed (the Monolith with it). */
  post: boolean;
  /** The drive gave out at some point (with the Monolith alive the hull is then overrun, and destroyed). */
  immobilized: boolean;
  /** Seconds with the prow on the machine. */
  caught: number;
  /** The lowest lead from `PURSUIT_BENCH.settle` s in, while the Monolith lived (Infinity if it didn't then). */
  low: number;
  /** The lead summed over each step the Monolith lived, and those steps (for a mean over every battle's time). */
  leadSum: number;
  leadSteps: number;
}

const BENCH_DEFAULTS: BenchOptions = { count: 12, first: 0, seconds: 120, loadout: 'random', hull: 'class2', style: DEFAULT_BOT_STYLE, mode: null, doctrine: null };

/** The attract mode's field: the default 576×324 screen, battlefield across the whole width. */
const FIELD = { frameWidth: 324, fieldRows: 36 };

/**
 * A Pursuit on the bench. `field`: the real battlefield at the default 576×324 screen (the run
 * bench's `RUN_FIELD`; 21 rows, 60% of the width), not the attract mode's 36, since the numbers are
 * for judging the mode. `seconds`: the default cap, long enough for a Dreadnought (5000 units at a
 * cruise of 25 is 200 s; carried at the Monolith's pace, 150) and for one that limps the last of the
 * way on a worn drive once the Monolith is gone (at 240, two in 24 were still going, 93% and 99% of
 * the way). `settle`: the lowest lead is taken from this far in, past the opening, where the lead
 * is 0.8 s on every hull.
 */
export const PURSUIT_BENCH = { field: { frameWidth: 324, fieldRows: Math.floor((576 * 0.6) / TERRAIN_GEN.tileSize) }, seconds: 300, settle: 10 };

/**
 * The clip's battle, with `doctrine`'s forces if one is given: `createDemoWorld`'s own battle with
 * the doctrine in place of the clip's (it takes none), the threat and everything else the clip's.
 */
function benchWorld(clip: DemoClip, field: typeof FIELD, doctrine: DoctrineId | null): World {
  if (!doctrine) return createDemoWorld(clip, field.frameWidth, field.fieldRows);
  const run = demoRun(clip);
  const recipe = { biome: clip.biome, approach: clip.approach };
  return createWorld({
    seed: battleSeed(run),
    recipe,
    ...field,
    behemoth: run.behemoth,
    ...battleEnemy(run, recipe, doctrine),
    threat: clip.threat,
    ...(clip.battleLength !== undefined ? { battleLength: clip.battleLength } : {}),
    objective: { mode: clip.mode, strength: 'normal' },
    condition: clip.condition,
    sighted: run.sighted,
  });
}

export function runBench(opts: Partial<BenchOptions> = {}): BenchRow[] {
  const pursuit = opts.mode === 'pursuit';
  const o = { ...BENCH_DEFAULTS, ...(pursuit ? { seconds: PURSUIT_BENCH.seconds } : {}), ...opts };
  const field = o.mode ? PURSUIT_BENCH.field : FIELD;
  const rows: BenchRow[] = [];
  for (let i = o.first; i < o.first + o.count; i++) {
    const clip = demoClip(i, 7919 * (i + 1));
    // The hull played draws its own loadout from the clip's seed, whichever hull the attract mode gives the clip.
    const loadout = o.loadout === 'stock' ? { addons: [], bays: [], weapons: {} } : demoLoadout(clip.seed, o.hull);
    // A mode asked for is the clip's battle at its ordinary length (not a preview Breach's short strip).
    const played = { ...clip, ...(o.mode ? { mode: o.mode, battleLength: undefined } : {}), loadout: { ...loadout, chassis: o.hull } };
    const w = benchWorld(played, field, o.doctrine);
    const startX = w.behemoth.x;
    const cruise = speedLimits(w.behemoth).cruise;
    const p: PursuitStats | null = pursuit ? { post: false, immobilized: false, caught: 0, low: Infinity, leadSum: 0, leadSteps: 0 } : null;
    const tally = newTally();
    let last = 0;
    let reversals = 0;
    let sideways = 0;
    let steps = 0;
    while (steps * SIM_DT < o.seconds && !w.behemoth.destroyed && w.extractedAt === null) {
      const cmd = botCommand(w, o.style);
      if (cmd.steer !== 0 && last !== 0 && cmd.steer !== last) reversals++;
      if (cmd.steer !== 0) last = cmd.steer;
      stepWorld(w, cmd);
      tallyStep(w, tally);
      w.events.length = 0;
      sideways += Math.abs(w.behemoth.vy);
      steps++;
      if (p) {
        const lead = pursuitLead(w);
        if (w.monolith?.caught) p.caught += SIM_DT;
        if (w.behemoth.immobilized) p.immobilized = true;
        if (lead !== null) {
          p.leadSum += lead / cruise;
          p.leadSteps++;
          if (steps * SIM_DT >= PURSUIT_BENCH.settle) p.low = Math.min(p.low, lead / cruise);
        }
      }
    }
    if (p) p.post = w.objective.command?.state === 'destroyed';
    const seconds = steps * SIM_DT;
    rows.push({
      clip: played,
      guns: w.behemoth.hardpoints.filter((h) => h.weapon && (h.slot.size === 'L' || isRingMain(h.slot))).map((h) => h.weapon!.short).join('+'),
      outcome: w.behemoth.destroyed ? 'destroyed' : w.extractedAt !== null ? 'extracted' : 'running',
      seconds,
      progress: Math.min(1, (w.behemoth.x - startX) / Math.max(1, w.exitX - startX)),
      treads: treadIntegrity(w.behemoth),
      armor: armorLeft(w.behemoth),
      kills: w.stats.kills,
      reversals: reversals / Math.max(1e-9, seconds / 60),
      sideways: sideways / Math.max(1, steps),
      pursuit: p,
      tally,
    });
  }
  return rows;
}

/** Every hull, in the Hull row's order, over the same battles (`opts` but the hull, for each). */
export function runBenchAll(opts: Partial<Omit<BenchOptions, 'hull'>> = {}): { hull: ChassisId; rows: BenchRow[] }[] {
  return (Object.keys(CHASSIS) as ChassisId[]).map((hull) => ({ hull, rows: runBench({ ...opts, hull }) }));
}

function armorLeft(b: BehemothState): number {
  const hp = ARMOR_ARCS.reduce((t, arc) => t + b.armor[arc].hp, 0);
  const max = ARMOR_ARCS.reduce((t, arc) => t + b.armor[arc].max, 0);
  return max > 0 ? hp / max : 0;
}

/** The bench as a plain-text table, one battle a row, with means at the foot. */
export function benchReport(rows: readonly BenchRow[]): string {
  const pad = (v: string | number, n: number) => String(v).padEnd(n);
  const lines = [
    `${pad('#', 4)}${pad('biome', 11)}${pad('mode', 9)}${pad('guns', 22)}${pad('outcome', 11)}${pad('time', 7)}${pad('way', 6)}${pad('treads', 8)}${pad('armor', 7)}${pad('kills', 7)}${pad('rev/min', 9)}|vy|`,
  ];
  rows.forEach((r, i) => {
    lines.push(
      `${pad(i, 4)}${pad(BIOMES[r.clip.biome].name.split(' ')[0]!, 11)}${pad(r.clip.mode, 9)}${pad(r.guns.slice(0, 21), 22)}${pad(r.outcome, 11)}${pad(`${Math.round(r.seconds)}s`, 7)}${pad(`${Math.round(r.progress * 100)}%`, 6)}${pad(`${Math.round(r.treads * 100)}%`, 8)}${pad(`${Math.round(r.armor * 100)}%`, 7)}${pad(r.kills, 7)}${pad(r.reversals.toFixed(1), 9)}${r.sideways.toFixed(1)}`,
    );
  });
  const mean = (f: (r: BenchRow) => number) => rows.reduce((t, r) => t + f(r), 0) / Math.max(1, rows.length);
  const n = (o: BenchRow['outcome']) => rows.filter((r) => r.outcome === o).length;
  lines.push(
    '',
    `extracted ${n('extracted')}/${rows.length}, destroyed ${n('destroyed')}, still going ${n('running')}; mean way ${Math.round(mean((r) => r.progress) * 100)}%, treads ${Math.round(mean((r) => r.treads) * 100)}%, armor ${Math.round(mean((r) => r.armor) * 100)}%, kills ${mean((r) => r.kills).toFixed(1)}, rev/min ${mean((r) => r.reversals).toFixed(1)}, |vy| ${mean((r) => r.sideways).toFixed(1)}`,
  );
  return lines.join('\n');
}

/** Every hull's table under its name, then a line a hull comparing them over the same battles. */
export function benchAllReport(all: readonly { hull: ChassisId; rows: readonly BenchRow[] }[]): string {
  const pad = (v: string | number, n: number) => String(v).padEnd(n);
  const pct = (v: number) => `${Math.round(v * 100)}%`;
  const lines = all.flatMap(({ hull, rows }) => [`== ${CHASSIS[hull].name} ==`, benchReport(rows), '']);
  lines.push(`Hulls compared over the same ${all[0]?.rows.length ?? 0} battles:`);
  lines.push(`${pad('hull', 13)}${pad('extracted', 11)}${pad('destroyed', 11)}${pad('going', 7)}${pad('way', 6)}${pad('treads', 8)}${pad('armor', 7)}${pad('kills', 7)}${pad('rev/min', 9)}|vy|`);
  for (const { hull, rows } of all) {
    const mean = (f: (r: BenchRow) => number) => rows.reduce((t, r) => t + f(r), 0) / Math.max(1, rows.length);
    const n = (o: BenchRow['outcome']) => rows.filter((r) => r.outcome === o).length;
    lines.push(
      `${pad(CHASSIS[hull].name, 13)}${pad(`${n('extracted')}/${rows.length}`, 11)}${pad(n('destroyed'), 11)}${pad(n('running'), 7)}${pad(pct(mean((r) => r.progress)), 6)}${pad(pct(mean((r) => r.treads)), 8)}${pad(pct(mean((r) => r.armor)), 7)}${pad(mean((r) => r.kills).toFixed(1), 7)}${pad(mean((r) => r.reversals).toFixed(1), 9)}${mean((r) => r.sideways).toFixed(1)}`,
    );
  }
  return lines.join('\n');
}

/**
 * A Pursuit bench as a line a hull (`runBench` with `mode: 'pursuit'`), in the order given: battles;
 * how many had the post destroyed; extracted, destroyed, and still going at the cap; immobilized (the
 * drive gave out at some point, so with the Monolith alive the hull was then overrun: it is counted
 * under destroyed too); then means a battle of the seconds caught, the lowest lead (each battle's,
 * from `PURSUIT_BENCH.settle` s in), the lead over all the time the Monolith lived, treads, and armor.
 */
export function pursuitReport(all: readonly { hull: ChassisId; rows: readonly BenchRow[] }[]): string {
  const pad = (v: string | number, n: number) => String(v).padEnd(n);
  const pct = (v: number) => `${Math.round(v * 100)}%`;
  const lines = [
    `${pad('hull', 13)}${pad('battles', 9)}${pad('post', 6)}${pad('extracted', 11)}${pad('destroyed', 11)}${pad('going', 7)}${pad('immob', 7)}${pad('caught', 8)}${pad('low', 6)}${pad('lead', 6)}${pad('treads', 8)}armor`,
  ];
  for (const { hull, rows } of all) {
    const ps = rows.map((r) => r.pursuit!);
    const mean = (f: (r: BenchRow) => number) => rows.reduce((t, r) => t + f(r), 0) / Math.max(1, rows.length);
    const n = (o: BenchRow['outcome']) => rows.filter((r) => r.outcome === o).length;
    const lows = ps.filter((p) => p.low < Infinity);
    const low = lows.reduce((t, p) => t + p.low, 0) / Math.max(1, lows.length);
    const lead = ps.reduce((t, p) => t + p.leadSum, 0) / Math.max(1, ps.reduce((t, p) => t + p.leadSteps, 0));
    lines.push(
      `${pad(CHASSIS[hull].name, 13)}${pad(rows.length, 9)}${pad(ps.filter((p) => p.post).length, 6)}${pad(n('extracted'), 11)}${pad(n('destroyed'), 11)}${pad(n('running'), 7)}${pad(ps.filter((p) => p.immobilized).length, 7)}${pad(`${mean((r) => r.pursuit!.caught).toFixed(1)}s`, 8)}${pad(lows.length > 0 ? low.toFixed(1) : '-', 6)}${pad(lead.toFixed(1), 6)}${pad(pct(mean((r) => r.treads)), 8)}${pct(mean((r) => r.armor))}`,
    );
  }
  lines.push('', `Leads in seconds of the hull's cruise as it entered the battle (its entrance ends at a lead of ${PURSUIT.lead} s; its ceiling is ${PURSUIT.ceiling} s). low: each battle's lowest from ${PURSUIT_BENCH.settle} s in, the mean of those.`);
  return lines.join('\n');
}
