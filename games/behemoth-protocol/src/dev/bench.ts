import { ADDONS } from '../content/addons';
import { APPROACHES } from '../content/approaches';
import { BIOMES } from '../content/biomes';
import { ARMOR_ARCS, CHASSIS, type ChassisId } from '../content/chassis';
import { DEFAULT_BOT_STYLE, type BotStyleId } from '../content/botStyles';
import { DOCTRINE_IDS, DOCTRINES, type DoctrineId } from '../content/doctrines';
import { ENEMIES, type EnemyId } from '../content/enemies';
import { MODES, type BattleModeId } from '../content/modes';
import { TRAILER_MODULES } from '../content/trailer';
import { armorKindWord, type ArmorKind } from '../content/upgrades';
import { forgetLoadedShells, WEAPONS, type DamageKind, type RoundSpec, type WeaponId } from '../content/weapons';
import { forgetSteppedWeapons, genOf, weaponShort } from '../content/weaponGens';
import { answering, botCommand } from '../input/demoBot';
import { createDemoWorld, demoClip, demoLoadout, demoRun, type DemoClip } from '../scenes/demo';
import * as TUNING from '../content/tuning';
import { PURSUIT, TERRAIN_GEN } from '../content/tuning';
import { bayId, damageTaken, deckId, isRingMain, speedLimits, treadIntegrity, type BehemothState, type DamageTaken } from '../sim/behemoth';
import { driveAreas, quote, trailerDef, type DepotAction } from '../sim/depot';
import { devArmorKind } from '../sim/dev';
import type { Enemy, LaserLane, Projectile } from '../sim/entities';
import { commandable, commandedBy, commanders } from '../sim/command';
import { inFrame } from '../sim/frame';
import { laneDistance } from '../sim/laser';
import type { KillCause } from '../sim/events';
import { POINT_DEFENSE_SHOT } from '../sim/weapons';
import { SIM_DT } from '../sim/loop';
import { controlsSwitched } from '../sim/scrambler';
import { pursuitLead } from '../sim/monolith';
import { battleEnemy, battleSeed, newRun, snapshotBehemoth, type RunState } from '../sim/run';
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
 * `doctrine` the defenders are that doctrine's in every battle, and with a `threat` every battle is
 * fought at it. Every row carries a `BenchTally`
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
  /** Every battle at this threat (how much the defenders may field at once); null: each clip's own. */
  threat: number | null;
  /** Every battle against this doctrine's forces; null: each clip's own. */
  doctrine: DoctrineId | null;
  /** The hull's armor made this kind at the battle's start (SPEC §5.7); null: as the loadout has it (composite). */
  armor: ArmorKind | null;
}

/** The siege tanks (SPEC §7.1), the tally's fourth table, a line a kind. */
export const SIEGE_TANKS = ['siegeTank', 'twinSiegeTank', 'barrageTank'] as const satisfies readonly EnemyId[];
type SiegeTank = (typeof SIEGE_TANKS)[number];

/** What one kind of siege tank came to in a battle (counts and sums). */
export interface TankTally {
  /** Fielded, seen (come into view), and killed. */
  fielded: number;
  seen: number;
  killed: number;
  /** Seconds from first sight to death, one a tank seen and killed. */
  lives: number[];
  /** Seconds alive after first sight, summed over them. */
  inSight: number;
  /** Rounds their guns fired (a missile is a round), and those that hit the hull or the trailer. */
  shots: number;
  hits: number;
  /** The damage those did, by the main gun and by the other turrets. */
  mainDamage: number;
  rearDamage: number;
  /** What killed them, as for the radars. */
  crushed: number;
  missile: number;
  shell: number;
  gun: number;
  beam: number;
  other: number;
}

/** The fixed guns set beside the heavy laser tower (SPEC §7.11) in the tally's fifth table, a line a kind. */
export const FIXED_GUNS = ['laserTower', 'artillery', 'howitzerPit', 'weaponTower'] as const satisfies readonly EnemyId[];
type FixedGun = (typeof FIXED_GUNS)[number];

/** What one kind of fixed gun came to in a battle (counts and sums). */
export interface FixedTally {
  /** Fielded (of them on a Breach wall), seen (come into view), and killed. */
  fielded: number;
  onWall: number;
  seen: number;
  killed: number;
  /** Seconds alive after first sight, summed over them. */
  inSight: number;
  /** Its hits on the hull or the trailer, and their damage. */
  hits: number;
  damage: number;
}

/** The units the APC (SPEC §7.10) is set beside in the tally's sixth table, a line a kind. */
export const COMPARED = ['apc', 'heavyTank', 'lightTank', 'gunTruck'] as const satisfies readonly EnemyId[];
type Compared = (typeof COMPARED)[number];

/** What one kind of unit set beside the APC came to in a battle: fielded, seen (come into view), and its rounds' hits on the hull or the trailer and their damage. */
export interface ComparedTally {
  fielded: number;
  seen: number;
  hits: number;
  damage: number;
}

/** The kinds an APC carries inside, and on its deck, as the tally counts its loads. */
const APC_INSIDE = ['infantry', 'weaponsTeam', 'sappers'] as const satisfies readonly EnemyId[];
const APC_DECK = ['infantry', 'jumpTroops'] as const satisfies readonly EnemyId[];

/** What a battle's APCs (SPEC §7.10) came to. */
export interface ApcTally {
  /** Fielded, seen (come into view), killed, and killed before they dropped. */
  fielded: number;
  seen: number;
  killed: number;
  early: number;
  /** Their loads: teams carried inside by kind, and decks carried by what rode them. */
  inside: Record<(typeof APC_INSIDE)[number], number>;
  deck: Record<(typeof APC_DECK)[number], number>;
  /** Drops made; teams let out of the ramp; riders who got down there, and riders thrown off alive by its end. */
  drops: number;
  teamsOut: number;
  ridersDown: number;
  thrown: number;
  /** Riders killed on the deck (the blast that killed it among what did); teams discharged out of its wreck, and teams lost inside (only to the reactor's detonation). */
  riderKills: number;
  discharged: number;
  lostInside: number;
  /** The rounds of the troops it let out (teams and riders) on the hull or the trailer, and their damage. */
  troopHits: number;
  troopDamage: number;
}

/** The infantry regiment (SPEC §7.12) and the foot units set beside it in the tally's seventh table. */
export const BESIDE_REGIMENT = ['infantryRegiment', 'infantry', 'weaponsTeam'] as const satisfies readonly EnemyId[];
type BesideRegiment = (typeof BESIDE_REGIMENT)[number];

/** What a battle's infantry regiments (SPEC §7.12) came to. */
export interface RegimentTally {
  /** Regiments fielded, seen (one of them come into view), and wiped out (their last killed). */
  fielded: number;
  seen: number;
  wiped: number;
  /** Riflemen fielded, and killed. */
  men: number;
  killed: number;
  /** Seconds from a regiment's first sight to its last death, one a regiment seen and wiped out. */
  lives: number[];
  /** What killed riflemen: the cause, or for a shot the weapon whose round it was. */
  by: Record<string, number>;
  /** Rifle rounds fired, and those that struck a drone. */
  shots: number;
  droneHits: number;
  /** The regiment and the units set beside it: fielded and seen (a regiment once), their rounds on the hull or the trailer, and the damage. */
  beside: Record<BesideRegiment, ComparedTally>;
}

/** What a battle's command jeeps (SPEC §7.13) came to. */
export interface JeepTally {
  /** Jeeps fielded, seen, and killed. */
  fielded: number;
  seen: number;
  killed: number;
  /** Seconds from a jeep's first sight to its death, one a jeep seen and killed. */
  lives: number[];
  /** What killed them: the cause, or for a shot the weapon whose round it was. */
  by: Record<string, number>;
  /** The armed units it commands, in the frame: seconds of them (summed over the units) within a live jeep's radius, and outside every one; their rounds fired in each. */
  inTime: number;
  inShots: number;
  outTime: number;
  outShots: number;
  /** The damage the hull and its trailer took in the battle, from anything. */
  damage: number;
}

/** What killed a unit: the treads or a ram, or the last round that hurt it by its kind. */
type KilledBy = 'crushed' | 'missile' | 'shell' | 'gun' | 'beam' | 'other';

/** What a battle's scramblers (SPEC §7.15) came to. */
export interface ScramblerTally {
  /** Fielded, and killed. */
  fielded: number;
  killed: number;
  /** Seconds from fielding to death, one a scrambler killed. */
  lives: number[];
  /** Seconds of lock held (taken hold, past the warning), summed over the battle's scramblers; and seconds the controls were switched. */
  lock: number;
  switched: number;
  /** What killed them, as for the radars (one burnt by a laser tower's beam is `other`). */
  by: Record<KilledBy, number>;
}

/** What the sappers, the guards, the jump troops, the mobile radars, the siege tanks, and the fixed guns and laser towers came to in a battle (counts and sums; the bench's `--tally`). */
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
  /** The tanks the brake brought (SPEC §7.14): warnings, arrivals, and those killed and left behind. */
  chaserWarned: number;
  chaserArrived: number;
  chaserKilled: number;
  chaserLeft: number;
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
  /** Each kind of siege tank. */
  tanks: Record<SiegeTank, TankTally>;
  /** Each kind of fixed gun set beside the laser tower. */
  fixed: Record<FixedGun, FixedTally>;
  /** Heavy laser towers (SPEC §7.11): lanes laid, beams fired, and beams that hit the hull; the defenders' posts taken in, and whether the battle had a Breach wall. */
  lanes: number;
  beams: number;
  beamHits: number;
  /** A train's laser cars (SPEC §T6), told from the towers by their lanes (`LaserLane.car`): lanes laid, beams fired, beams that hit the hull, and the damage their beams did to the hull or the trailer. */
  carLanes: number;
  carBeams: number;
  carBeamHits: number;
  carDamage: number;
  posts: number;
  walls: number;
  /** APCs, and the units set beside them. */
  apc: ApcTally;
  compared: Record<Compared, ComparedTally>;
  /** Infantry regiments, and the foot units set beside them. */
  regiment: RegimentTally;
  /** Command jeeps, and the rounds of the units in and out of their reach. */
  jeep: JeepTally;
  /** Scramblers, their locks, and the time the controls were switched. */
  scrambler: ScramblerTally;
}

/** The tally's counts (all but the siege tanks', the fixed guns', the APCs', the regiments', the jeeps', and the scramblers' own). */
type Count = Exclude<keyof BenchTally, 'tanks' | 'fixed' | 'apc' | 'compared' | 'regiment' | 'jeep' | 'scrambler'>;

const TALLY: readonly (readonly [Count, string])[] = [
  ['aboard', 'aboard'],
  ['hullCharges', 'on hull'],
  ['groundCharges', 'on ground'],
  ['wallGuns', 'wall guns'],
  ['batteries', 'batteries'],
  ['shotDown', 'shot down'],
];

/** The tanks the brake brought (SPEC §7.14), after the siege tanks' table. */
const CHASER_TALLY: readonly (readonly [Count, string])[] = [
  ['chaserWarned', 'warned'],
  ['chaserArrived', 'on'],
  ['chaserKilled', 'killed'],
  ['chaserLeft', 'left behind'],
];

const JUMP_TALLY: readonly (readonly [Count, string])[] = [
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

const RADAR_TALLY: readonly (readonly [Count, string])[] = [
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
    chaserWarned: 0,
    chaserArrived: 0,
    chaserKilled: 0,
    chaserLeft: 0,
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
    tanks: Object.fromEntries(
      SIEGE_TANKS.map((k) => [k, { fielded: 0, seen: 0, killed: 0, lives: [] as number[], inSight: 0, shots: 0, hits: 0, mainDamage: 0, rearDamage: 0, crushed: 0, missile: 0, shell: 0, gun: 0, beam: 0, other: 0 }]),
    ) as Record<SiegeTank, TankTally>,
    fixed: Object.fromEntries(FIXED_GUNS.map((k) => [k, { fielded: 0, onWall: 0, seen: 0, killed: 0, inSight: 0, hits: 0, damage: 0 }])) as Record<FixedGun, FixedTally>,
    lanes: 0,
    beams: 0,
    beamHits: 0,
    carLanes: 0,
    carBeams: 0,
    carBeamHits: 0,
    carDamage: 0,
    posts: 0,
    walls: 0,
    apc: {
      fielded: 0,
      seen: 0,
      killed: 0,
      early: 0,
      inside: { infantry: 0, weaponsTeam: 0, sappers: 0 },
      deck: { infantry: 0, jumpTroops: 0 },
      drops: 0,
      teamsOut: 0,
      ridersDown: 0,
      thrown: 0,
      riderKills: 0,
      discharged: 0,
      lostInside: 0,
      troopHits: 0,
      troopDamage: 0,
    },
    compared: Object.fromEntries(COMPARED.map((k) => [k, { fielded: 0, seen: 0, hits: 0, damage: 0 }])) as Record<Compared, ComparedTally>,
    regiment: {
      fielded: 0,
      seen: 0,
      wiped: 0,
      men: 0,
      killed: 0,
      lives: [],
      by: {},
      shots: 0,
      droneHits: 0,
      beside: Object.fromEntries(BESIDE_REGIMENT.map((k) => [k, { fielded: 0, seen: 0, hits: 0, damage: 0 }])) as Record<BesideRegiment, ComparedTally>,
    },
    jeep: { fielded: 0, seen: 0, killed: 0, lives: [], by: {}, inTime: 0, inShots: 0, outTime: 0, outShots: 0, damage: 0 },
    scrambler: { fielded: 0, killed: 0, lives: [], lock: 0, switched: 0, by: { crushed: 0, missile: 0, shell: 0, gun: 0, beam: 0, other: 0 } },
  };
}

/** What the tally keeps of a battle's jump troops, radars, and siege tanks between its steps. */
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
  /** Each siege tank's kind, and when it was first seen. */
  tanks: Map<number, { kind: SiegeTank; seen: number | null }>;
  /** The siege tanks' rounds in flight after the last step, each with the kind that fired it and whether from its main gun. */
  tankRounds: { p: Projectile; kind: SiegeTank; main: boolean }[];
  /** Each fixed gun's kind, and whether it has been seen; their rounds in flight after the last step; the laser towers' lanes after it. */
  fixed: Map<number, { kind: FixedGun; seen: boolean }>;
  fixedRounds: { p: Projectile; kind: FixedGun }[];
  lanes: LaserLane[];
  /** The posts still to be taken in after the last step. */
  posts: number;
  /** Each APC and unit set beside it, its kind and whether it has been seen; whether each APC has dropped, and whether it is a wreck. */
  compared: Map<number, { kind: Compared; seen: boolean; dropped: boolean; dead: boolean }>;
  /** Who rode an APC after the last step (rider to APC), and the troops APCs have let out (teams and riders). */
  riding: Map<number, number>;
  fromApc: Set<number>;
  /** Those units' and troops' rounds in flight after the last step. */
  unitRounds: { p: Projectile; by: Compared | 'troops' }[];
  /** Each regiment (by its id) and when it was first seen; each rifleman, squad, and weapons team counted, and whether seen (a rifleman's is his regiment's); their rounds in flight after the last step. */
  regiments: Map<number, { seen: number | null }>;
  foot: Map<number, { kind: BesideRegiment; seen: boolean; regiment?: number }>;
  footRounds: { p: Projectile; kind: BesideRegiment }[];
  /** Each command jeep and when it was first seen; the enemy's rounds in flight after the last step. */
  jeeps: Map<number, { seen: number | null }>;
  enemyRounds: Set<Projectile>;
  /** When each scrambler was fielded. */
  scramblers: Map<number, number>;
}

const WATCH = new WeakMap<World, Watch>();

const WALL_GUNS: readonly EnemyId[] = [...MODES.breach.fortress!.units, MODES.breach.fortress!.howitzer.unit, MODES.breach.fortress!.laser.unit];

const isTank = (id: EnemyId): id is SiegeTank => (SIEGE_TANKS as readonly EnemyId[]).includes(id);
const isFixed = (id: EnemyId): id is FixedGun => (FIXED_GUNS as readonly EnemyId[]).includes(id);
const isCompared = (id: EnemyId): id is Compared => (COMPARED as readonly EnemyId[]).includes(id);
const isFoot = (id: EnemyId): id is BesideRegiment => (BESIDE_REGIMENT as readonly EnemyId[]).includes(id);

/** The weapons the regiment and the units beside it carry. */
const FOOT_GUNS: ReadonlySet<WeaponId> = new Set(BESIDE_REGIMENT.map((k) => ENEMIES[k].weapon).filter((id) => id !== null));

/** The weapons the units set beside the APC carry, and its troops'. */
const UNIT_GUNS: ReadonlySet<WeaponId> = new Set([...COMPARED, ...APC_INSIDE, ...APC_DECK].map((k) => ENEMIES[k].weapon).filter((id) => id !== null));

/** The weapons the siege tanks carry, any gun of theirs. */
const TANK_GUNS: ReadonlySet<WeaponId> = new Set(SIEGE_TANKS.flatMap((k) => [ENEMIES[k].weapon, ...(ENEMIES[k].turrets ?? []).map((g) => g.weapon)]).filter((id) => id !== null));

/** Adds the step's events to a tally (before they're cleared). An interception by a gun that isn't the hull's or its drones' is the enemy's. */
export function tallyStep(w: World, t: BenchTally): void {
  const jw = watch(w, t);
  // A lobbed shell's burst (its `explosion` where the shell came down) hurts the hull at the nearest point of it within its radius.
  let burst: { x: number; y: number; radius: number } | null = null;
  // A fixed gun's round that came down this step, and its burst.
  let fixedBurst: { x: number; y: number; radius: number; kind: FixedGun } | null = null;
  const lanes = [...jw.lanes, ...w.lanes];
  for (const ev of w.events) {
    if (ev.type === 'explosion') burst = jw.rounds.some((p) => !p.alive && p.kind === 'shell' && p.x === ev.x && p.y === ev.y) ? ev : null;
    if (ev.type === 'explosion') {
      const r = jw.fixedRounds.find((r) => !r.p.alive && r.p.x === ev.x && r.p.y === ev.y);
      fixedBurst = r ? { ...ev, kind: r.kind } : null;
    }
    // A laser car's lane is told from a tower's by its lane (`LaserLane.car`).
    if (ev.type === 'laserLane' || ev.type === 'laserBeam') {
      const car = lanes.some((l) => l.id === ev.id && l.car);
      if (ev.type === 'laserLane') t[car ? 'carLanes' : 'lanes']++;
      else t[car ? 'carBeams' : 'beams']++;
    }
    else if (ev.type === 'enemyDestroyed' && jw.fixed.has(ev.id)) t.fixed[jw.fixed.get(ev.id)!.kind].killed++;
    if (ev.type === 'behemothHit' || ev.type === 'trailerHit') {
      // A beam's hit lies on its rake (strike point to end: a laser car's emitter end moves with it); a round's where it came down, or in its burst.
      const on = lanes.find((l) => l.phase === 'beam' && laneDistance({ x0: l.sx, y0: l.sy, x1: l.x1, y1: l.y1 }, ev.x, ev.y) < 0.5);
      if (on?.car) {
        if (ev.type === 'behemothHit') t.carBeamHits++;
        t.carDamage += ev.damage;
      }
      const beam = !!on && !on.car;
      const kind = on?.car ? null : beam ? 'laserTower' : (jw.fixedRounds.find((r) => !r.p.alive && r.p.x === ev.x && r.p.y === ev.y)?.kind ?? (fixedBurst && Math.hypot(ev.x - fixedBurst.x, ev.y - fixedBurst.y) <= fixedBurst.radius + 1e-6 ? fixedBurst.kind : null));
      if (beam && ev.type === 'behemothHit') t.beamHits++;
      if (kind) {
        t.fixed[kind].hits++;
        t.fixed[kind].damage += ev.damage;
      }
    }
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
    if (ev.type === 'enemyDestroyed' && isTank(ev.enemy)) tankKilled(w, jw, t.tanks[ev.enemy], ev.id, ev.cause);
    if (ev.type === 'behemothHit' || ev.type === 'trailerHit') {
      const r = jw.tankRounds.find((r) => !r.p.alive && r.p.x === ev.x && r.p.y === ev.y);
      if (r) {
        t.tanks[r.kind].hits++;
        if (r.main) t.tanks[r.kind].mainDamage += ev.damage;
        else t.tanks[r.kind].rearDamage += ev.damage;
      }
    }
    apcEvent(jw, t.apc, ev);
    if (ev.type === 'behemothHit' || ev.type === 'trailerHit') {
      const r = jw.unitRounds.find((r) => !r.p.alive && r.p.x === ev.x && r.p.y === ev.y);
      if (r?.by === 'troops') {
        t.apc.troopHits++;
        t.apc.troopDamage += ev.damage;
      } else if (r) {
        t.compared[r.by].hits++;
        t.compared[r.by].damage += ev.damage;
      }
    }
    regimentEvent(w, jw, t.regiment, ev);
    jeepEvent(w, jw, t.jeep, ev);
    if ((ev.type === 'enemyDestroyed' || ev.type === 'enemyBurned') && ev.enemy === 'scrambler') scramblerKilled(w, jw, t.scrambler, ev.id, ev.cause);
    if (ev.type === 'boarded') t.aboard++;
    else if (ev.type === 'chargeBlast') t.hullCharges++;
    else if (ev.type === 'chargeFired') t.groundCharges++;
    else if (ev.type === 'enemyDestroyed' && WALL_GUNS.includes(ev.enemy)) t.wallGuns++;
    else if (ev.type === 'enemyDestroyed' && ev.enemy === 'artillery') t.batteries++;
    else if (ev.type === 'intercept' && ev.hit && !playerGun(w, ev.weapon)) t.shotDown++;
    else if (ev.type === 'chaserWarning') t.chaserWarned++;
    else if (ev.type === 'chaserArrived') t.chaserArrived++;
    else if (ev.type === 'chaserGone') t[ev.how === 'killed' ? 'chaserKilled' : 'chaserLeft']++;
    else if (ev.type === 'enemyDestroyed' && ev.enemy === 'jumpTroops') jumpKilled(w, jw, t, ev.id, ev.cause);
    else if ((ev.type === 'behemothHit' || ev.type === 'trailerHit') && jw.rockets.some((p) => !p.alive && p.x === ev.x && p.y === ev.y)) t.jumpDamage += ev.damage;
  }
  jw.rockets = w.projectiles.filter((p) => p.alive && p.weapon.id === 'jumpRocket');
  jw.rounds = w.projectiles.filter((p) => p.alive && p.owner === 'enemy' && (p.kind === 'missile' || (p.weapon.projectile.kind === 'shell' && !!p.weapon.projectile.lobbed)));
  for (const e of w.enemies) if (e.def.radar && e.alive && e.ai.radar?.track) t.radarTrack += SIM_DT;
  for (const e of w.enemies) if (e.def.scrambler && e.alive && e.ai.scrambler?.held) t.scrambler.lock += SIM_DT;
  if (controlsSwitched(w)) t.scrambler.switched += SIM_DT;
  jw.lanes = w.lanes.map((l) => ({ ...l }));
  t.posts += Math.max(0, jw.posts - w.encounter.posts.length);
  jw.posts = w.encounter.posts.length;
  // A fixed gun's round newly in flight is the nearest fixed gun's that carries its weapon.
  const was = new Map(jw.fixedRounds.map((r) => [r.p, r]));
  jw.fixedRounds = [];
  for (const p of w.projectiles) {
    if (!p.alive || p.owner !== 'enemy') continue;
    const r = was.get(p) ?? fixedBy(w, p);
    if (r) jw.fixedRounds.push(r);
  }
  // A siege tank's round newly in flight is the nearest tank's that carries its gun (the barrage tank's rear gun is the siege tank's).
  const kept = new Map(jw.tankRounds.map((r) => [r.p, r]));
  jw.tankRounds = [];
  for (const p of w.projectiles) {
    if (!p.alive || p.owner !== 'enemy' || !TANK_GUNS.has(p.weapon.id)) continue;
    const r = kept.get(p) ?? firedBy(w, p);
    if (!r) continue;
    if (!kept.has(p)) t.tanks[r.kind].shots++;
    jw.tankRounds.push(r);
  }
  // The same for the units set beside the APC, and the troops it let out.
  const flying = new Map(jw.unitRounds.map((r) => [r.p, r]));
  jw.unitRounds = [];
  for (const p of w.projectiles) {
    if (!p.alive || p.owner !== 'enemy' || !UNIT_GUNS.has(p.weapon.id)) continue;
    const r = flying.get(p) ?? unitBy(w, jw, p);
    if (r) jw.unitRounds.push(r);
  }
  jw.riding = new Map(w.enemies.filter((e) => e.alive && e.ai.carrier !== undefined).map((e) => [e.id, e.ai.carrier!]));
  // The same for the regiment and the foot units beside it; a rifle round newly in flight is a shot.
  const going = new Map(jw.footRounds.map((r) => [r.p, r]));
  jw.footRounds = [];
  for (const p of w.projectiles) {
    if (!p.alive || p.owner !== 'enemy' || !FOOT_GUNS.has(p.weapon.id)) continue;
    const r = going.get(p) ?? footBy(w, p);
    if (!r) continue;
    if (!going.has(p) && r.kind === 'infantryRegiment') t.regiment.shots++;
    jw.footRounds.push(r);
  }
  jeepStep(w, jw, t.jeep);
}

/** A jeep's death, and the hull's damage, on the jeeps' tally. */
function jeepEvent(w: World, jw: Watch, j: JeepTally, ev: World['events'][number]): void {
  if (ev.type === 'behemothHit' || ev.type === 'trailerHit') j.damage += ev.damage;
  else if (ev.type === 'commandLost') {
    j.killed++;
    const seen = jw.jeeps.get(ev.id)?.seen ?? null;
    if (seen !== null) j.lives.push(w.time - seen);
  } else if ((ev.type === 'enemyDestroyed' || ev.type === 'enemyBurned') && ev.enemy === 'commandJeep') {
    const how = ev.type === 'enemyBurned' ? 'laser' : ev.cause === 'shot' ? roundName(jw.hurt.get(ev.id)) : ev.cause;
    j.by[how] = (j.by[how] ?? 0) + 1;
  }
}

/**
 * The step's jeeps (fielded, seen), the commandable units in the frame by whether a live jeep has
 * them in reach (its time), and the rounds newly in flight by whose: the nearest in-frame unit that
 * carries the gun (main or turret), counted in reach or out by the same test.
 */
function jeepStep(w: World, jw: Watch, j: JeepTally): void {
  for (const e of w.enemies) {
    if (!e.def.command) continue;
    let jeep = jw.jeeps.get(e.id);
    if (!jeep) {
      jw.jeeps.set(e.id, (jeep = { seen: null }));
      j.fielded++;
    }
    if (jeep.seen === null && e.ai.sighted) {
      jeep.seen = w.time;
      j.seen++;
    }
  }
  const jeeps = commanders(w);
  const units = w.enemies.filter((e) => commandable(e) && inFrame(w.frame, e));
  const inReach = new Set(units.filter((e) => commandedBy(jeeps, e) !== null));
  j.inTime += inReach.size * SIM_DT;
  j.outTime += (units.length - inReach.size) * SIM_DT;
  const flying = new Set<Projectile>();
  for (const p of w.projectiles) {
    if (!p.alive || p.owner !== 'enemy') continue;
    flying.add(p);
    if (jw.enemyRounds.has(p)) continue;
    let near: Enemy | null = null;
    for (const e of units) if ((e.weapon?.id === p.weapon.id || e.guns.some((g) => g.weapon?.id === p.weapon.id)) && (!near || Math.hypot(e.x - p.x, e.y - p.y) < Math.hypot(near.x - p.x, near.y - p.y))) near = e;
    if (near && inReach.has(near)) j.inShots++;
    else if (near) j.outShots++;
  }
  jw.enemyRounds = flying;
}

/** A round's hit on the hull or the trailer, or a rifle round's on a drone, and a rifleman's death, on the regiments' tally. */
function regimentEvent(w: World, jw: Watch, r: RegimentTally, ev: World['events'][number]): void {
  if (ev.type === 'behemothHit' || ev.type === 'trailerHit') {
    const by = jw.footRounds.find((f) => !f.p.alive && f.p.x === ev.x && f.p.y === ev.y);
    if (by) {
      r.beside[by.kind].hits++;
      r.beside[by.kind].damage += ev.damage;
    }
  } else if (ev.type === 'impact') {
    const rifle = jw.footRounds.some((f) => f.kind === 'infantryRegiment' && !f.p.alive && f.p.x === ev.x && f.p.y === ev.y);
    if (rifle && w.drones.some((d) => Math.hypot(d.x - ev.x, d.y - ev.y) <= d.radius + 2)) r.droneHits++;
  } else if (ev.type === 'riflemanDown' || (ev.type === 'enemyDestroyed' && ev.enemy === 'infantryRegiment')) {
    r.killed++;
    const how = ev.cause === 'shot' ? roundName(jw.hurt.get(ev.id)) : ev.cause;
    r.by[how] = (r.by[how] ?? 0) + 1;
    if (ev.type === 'enemyDestroyed') {
      r.wiped++;
      const regiment = jw.foot.get(ev.id)?.regiment;
      const seen = regiment !== undefined ? (jw.regiments.get(regiment)?.seen ?? null) : null;
      if (seen !== null) r.lives.push(w.time - seen);
    }
  }
}

/** Whose a round newly in flight is: the nearest unit's that carries its gun, if that is the regiment or a unit set beside it. */
function footBy(w: World, p: Projectile): Watch['footRounds'][number] | null {
  let near: Enemy | null = null;
  for (const e of w.enemies) if (e.weapon?.id === p.weapon.id && (!near || Math.hypot(e.x - p.x, e.y - p.y) < Math.hypot(near.x - p.x, near.y - p.y))) near = e;
  return near && isFoot(near.def.id) ? { p, kind: near.def.id } : null;
}

/** The weapon a round is of, by name (point defense its own; anything else, the ground's fire among it, `other`). */
function roundName(spec: RoundSpec | undefined): string {
  if (!spec) return 'other';
  if (spec === POINT_DEFENSE_SHOT) return 'point defense';
  const w = Object.values(WEAPONS).find((d) => d.projectile === spec || Object.values(d.shells ?? {}).some((shell) => shell === spec));
  return w?.name ?? 'other';
}

/** An APC's drop, its teams out (down its ramp, or out of its wreck), and its end, on the tally (its riders let out are the troops it fielded too). */
function apcEvent(jw: Watch, a: ApcTally, ev: World['events'][number]): void {
  const letOut = (apc: number) => {
    for (const [rider, by] of jw.riding) if (by === apc) jw.fromApc.add(rider);
  };
  if (ev.type === 'apcDrop') {
    a.drops++;
    a.ridersDown += ev.riders;
    jw.compared.get(ev.id)!.dropped = true;
    letOut(ev.id);
  } else if (ev.type === 'apcUnload') {
    if (jw.compared.get(ev.id)?.dead) a.discharged++;
    else a.teamsOut++;
    jw.fromApc.add(ev.team);
  } else if (ev.type === 'apcLost') {
    a.lostInside += ev.inside;
    a.thrown += ev.thrown;
    letOut(ev.id);
  } else if (ev.type === 'enemyDestroyed' && ev.enemy === 'apc') {
    a.killed++;
    const apc = jw.compared.get(ev.id);
    if (apc) apc.dead = true;
    if (!apc?.dropped) a.early++;
  } else if (ev.type === 'enemyDestroyed' && jw.riding.has(ev.id)) a.riderKills++;
}

/** Whose a round newly in flight is: the nearest unit's that carries its gun, if that is one set beside the APC or a troop an APC let out. */
function unitBy(w: World, jw: Watch, p: Projectile): Watch['unitRounds'][number] | null {
  let near: Enemy | null = null;
  for (const e of w.enemies) if (e.weapon?.id === p.weapon.id && (!near || Math.hypot(e.x - p.x, e.y - p.y) < Math.hypot(near.x - p.x, near.y - p.y))) near = e;
  if (!near) return null;
  if (isCompared(near.def.id)) return { p, by: near.def.id };
  return jw.fromApc.has(near.id) ? { p, by: 'troops' } : null;
}

function fixedBy(w: World, p: Projectile): Watch['fixedRounds'][number] | null {
  let best: Watch['fixedRounds'][number] | null = null;
  let near = Infinity;
  for (const e of w.enemies) {
    if (!isFixed(e.def.id) || e.weapon?.id !== p.weapon.id) continue;
    const d = Math.hypot(e.x - p.x, e.y - p.y);
    if (d < near) [best, near] = [{ p, kind: e.def.id }, d];
  }
  return best;
}

function firedBy(w: World, p: Projectile): Watch['tankRounds'][number] | null {
  let best: Watch['tankRounds'][number] | null = null;
  let near = Infinity;
  for (const e of w.enemies) {
    if (!isTank(e.def.id)) continue;
    const main = e.weapon?.id === p.weapon.id;
    if (!main && !e.guns.some((g) => g.weapon?.id === p.weapon.id)) continue;
    const d = Math.hypot(e.x - p.x, e.y - p.y);
    if (d < near) [best, near] = [{ p, kind: e.def.id, main }, d];
  }
  return best;
}

/** What killed a unit: the treads, a ram, or the trailer; else the kind of the last round that hurt it (anything but a shot is `other`). */
function killedBy(cause: KillCause, spec: RoundSpec | undefined): KilledBy {
  const kind = spec?.kind;
  if (cause === 'crushed' || cause === 'trailer') return 'crushed';
  if (cause !== 'shot') return 'other';
  if (kind === 'missile' || kind === 'shell') return kind;
  if (kind === 'bullet') return 'gun';
  if (kind === 'beam' || kind === 'rail' || kind === 'arc') return 'beam';
  return 'other';
}

const RADAR_KILLED: Record<KilledBy, Count> = { crushed: 'radarCrushed', missile: 'radarMissile', shell: 'radarShell', gun: 'radarGun', beam: 'radarBeam', other: 'radarOther' };

function radarKilled(w: World, jw: Watch, t: BenchTally, id: number, cause: KillCause): void {
  t.radarKilled++;
  const born = jw.radars.get(id);
  if (born !== undefined) t.radarLife += w.time - born;
  t[RADAR_KILLED[killedBy(cause, jw.hurt.get(id))]]++;
}

function scramblerKilled(w: World, jw: Watch, s: ScramblerTally, id: number, cause: KillCause): void {
  s.killed++;
  const born = jw.scramblers.get(id);
  if (born !== undefined) s.lives.push(w.time - born);
  s.by[killedBy(cause, jw.hurt.get(id))]++;
}

function tankKilled(w: World, jw: Watch, k: TankTally, id: number, cause: KillCause): void {
  k.killed++;
  const seen = jw.tanks.get(id)?.seen ?? null;
  if (seen !== null) k.lives.push(w.time - seen);
  k[killedBy(cause, jw.hurt.get(id))]++;
}

/** The battle's jump troops, radars, and siege tanks newly fielded counted (a siege tank newly seen too), and what is kept of them between steps (the probe set on the first). */
function watch(w: World, t: BenchTally): Watch {
  let jw = WATCH.get(w);
  if (!jw) {
    const kept: Watch = { born: new Map(), pairs: new Map(), hurt: new Map(), rockets: [], radars: new Map(), rounds: [], tanks: new Map(), tankRounds: [], fixed: new Map(), fixedRounds: [], lanes: [], posts: w.encounter.posts.length, compared: new Map(), riding: new Map(), fromApc: new Set(), unitRounds: [], regiments: new Map(), foot: new Map(), footRounds: [], jeeps: new Map(), enemyRounds: new Set(), scramblers: new Map() };
    if (w.objective.fortress) t.walls++;
    w.probe = (e, spec) => {
      if (e.def.jump || e.def.radar || e.def.scrambler || e.def.regiment || e.def.command || isTank(e.def.id)) kept.hurt.set(e.id, spec);
    };
    WATCH.set(w, (jw = kept));
  }
  for (const e of w.enemies) {
    if (!e.def.radar || jw.radars.has(e.id)) continue;
    jw.radars.set(e.id, w.time);
    t.radars++;
  }
  for (const e of w.enemies) {
    if (!e.def.scrambler || jw.scramblers.has(e.id)) continue;
    jw.scramblers.set(e.id, w.time);
    t.scrambler.fielded++;
  }
  for (const e of w.enemies) {
    if (!isTank(e.def.id)) continue;
    const k = t.tanks[e.def.id];
    let tank = jw.tanks.get(e.id);
    if (!tank) {
      jw.tanks.set(e.id, (tank = { kind: e.def.id, seen: null }));
      k.fielded++;
    }
    if (tank.seen === null && e.ai.sighted) {
      tank.seen = w.time;
      k.seen++;
    }
    if (tank.seen !== null && e.alive) k.inSight += SIM_DT;
  }
  for (const e of w.enemies) {
    if (!isFixed(e.def.id)) continue;
    const k = t.fixed[e.def.id];
    let gun = jw.fixed.get(e.id);
    if (!gun) {
      jw.fixed.set(e.id, (gun = { kind: e.def.id, seen: false }));
      k.fielded++;
      if (e.objective) k.onWall++;
    }
    if (!gun.seen && e.ai.sighted) {
      gun.seen = true;
      k.seen++;
    }
    if (gun.seen && e.alive) k.inSight += SIM_DT;
  }
  for (const e of w.enemies) {
    if (!isCompared(e.def.id)) continue;
    let unit = jw.compared.get(e.id);
    if (!unit) {
      jw.compared.set(e.id, (unit = { kind: e.def.id, seen: false, dropped: false, dead: false }));
      t.compared[e.def.id].fielded++;
      if (e.ai.apc) {
        t.apc.fielded++;
        for (const id of e.ai.apc.inside) if (id in t.apc.inside) t.apc.inside[id as keyof ApcTally['inside']]++;
        const rider = w.enemies.find((r) => r.ai.carrier === e.id)?.def.id;
        if (rider && rider in t.apc.deck) t.apc.deck[rider as keyof ApcTally['deck']]++;
      }
    }
    if (!unit.seen && e.ai.sighted) {
      unit.seen = true;
      t.compared[e.def.id].seen++;
      if (e.ai.apc) t.apc.seen++;
    }
  }
  for (const e of w.enemies) {
    if (!isFoot(e.def.id)) continue;
    const k = t.regiment.beside[e.def.id];
    const regiment = e.ai.regiment;
    let unit = jw.foot.get(e.id);
    if (!unit) {
      jw.foot.set(e.id, (unit = { kind: e.def.id, seen: false, ...(regiment ? { regiment: regiment.id } : {}) }));
      if (regiment) t.regiment.men++;
      if (!regiment || !jw.regiments.has(regiment.id)) k.fielded++;
      if (regiment && !jw.regiments.has(regiment.id)) {
        jw.regiments.set(regiment.id, { seen: null });
        t.regiment.fielded++;
      }
    }
    if (!unit.seen && e.ai.sighted) {
      unit.seen = true;
      const r = regiment && jw.regiments.get(regiment.id);
      if (!r) k.seen++;
      else if (r.seen === null) {
        r.seen = w.time;
        k.seen++;
        t.regiment.seen++;
      }
    }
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
    const mean = (k: Count) => (g.tallies.reduce((t, r) => t + r[k], 0) / Math.max(1, g.tallies.length)).toFixed(2);
    lines.push(`${pad(g.name, width)}${pad(g.tallies.length, 9)}${TALLY.map(([k, head]) => pad(mean(k), head.length + 2)).join('')}`.trimEnd());
  }
  lines.push('', 'Jump troops, means a battle; lives in seconds, a soldier killed and a pair wiped out:', `${pad('', width)}${pad('battles', 9)}${JUMP_TALLY.map(([, head]) => pad(head, head.length + 2)).join('')}${pad('life', 7)}pair life`);
  for (const g of groups) {
    const sum = (k: Count) => g.tallies.reduce((t, r) => t + r[k], 0);
    const mean = (k: Count) => (sum(k) / Math.max(1, g.tallies.length)).toFixed(2);
    const per = (k: Count, n: Count) => (sum(n) > 0 ? (sum(k) / sum(n)).toFixed(1) : '-');
    lines.push(`${pad(g.name, width)}${pad(g.tallies.length, 9)}${JUMP_TALLY.map(([k, head]) => pad(mean(k), head.length + 2)).join('')}${pad(per('jumpLife', 'jumpKilled'), 7)}${per('jumpPairLife', 'jumpPairsDead')}`.trimEnd());
  }
  lines.push('', 'Mobile radars and the hits they aim, means a battle; life in seconds, a radar killed:', `${pad('', width)}${pad('battles', 9)}${RADAR_TALLY.map(([, head]) => pad(head, head.length + 2)).join('')}life`);
  for (const g of groups) {
    const sum = (k: Count) => g.tallies.reduce((t, r) => t + r[k], 0);
    const mean = (k: Count) => (sum(k) / Math.max(1, g.tallies.length)).toFixed(2);
    lines.push(`${pad(g.name, width)}${pad(g.tallies.length, 9)}${RADAR_TALLY.map(([k, head]) => pad(mean(k), head.length + 2)).join('')}${sum('radarKilled') > 0 ? (sum('radarLife') / sum('radarKilled')).toFixed(1) : '-'}`.trimEnd());
  }
  lines.push(
    '',
    'Siege tanks, totals: battles with one; fielded, seen, killed, and by what; rounds fired and on the hull or the trailer; their damage',
    'a tank seen, by the main gun, the other turrets, and both, and a minute in sight; life in seconds from first sight, a tank killed:',
    `${pad('', width)}${pad('', 17)}${pad('battles', 9)}${TANK_TALLY.map((head) => pad(head, col(head))).join('')}range`,
  );
  for (const g of groups) {
    for (const kind of SIEGE_TANKS) {
      const ks = g.tallies.map((r) => r.tanks[kind]);
      const sum = (f: (k: TankTally) => number) => ks.reduce((t, k) => t + f(k), 0);
      const seen = sum((k) => k.seen);
      const a = (v: number, n: number) => (n > 0 ? (v / n).toFixed(1) : '-');
      const lives = ks.flatMap((k) => k.lives);
      const values = [
        ks.filter((k) => k.fielded > 0).length,
        ...(['fielded', 'seen', 'killed', 'crushed', 'missile', 'shell', 'gun', 'beam', 'other', 'shots', 'hits'] as const).map((f) => sum((k) => k[f])),
        a(sum((k) => k.mainDamage), seen),
        a(sum((k) => k.rearDamage), seen),
        a(sum((k) => k.mainDamage + k.rearDamage), seen),
        a(sum((k) => k.mainDamage + k.rearDamage), sum((k) => k.inSight) / 60),
        a(lives.reduce((t, v) => t + v, 0), lives.length),
      ];
      const range = lives.length > 0 ? `${Math.min(...lives).toFixed(0)}-${Math.max(...lives).toFixed(0)}` : '-';
      lines.push(`${pad(g.name, width)}${pad(ENEMIES[kind].name, 17)}${pad(g.tallies.length, 9)}${TANK_TALLY.map((head, i) => pad(values[i]!, col(head))).join('')}${range}`);
    }
  }
  return lines.join('\n');
}

/** The tanks the brake brought (SPEC §7.14; `--tally`, after the siege tanks' table): a line a group, totals. */
export function chaserTallyReport(groups: readonly { name: string; tallies: readonly BenchTally[] }[]): string {
  const pad = (v: string | number, n: number) => String(v).padEnd(n);
  const width = Math.max(13, ...groups.map((g) => g.name.length + 2));
  const lines = ['Tanks the brake brought (counted in the siege tanks above too), totals: battles with one warned; warned, on the field, killed, left behind:', `${pad('', width)}${pad('battles', 9)}${pad('with', 6)}${CHASER_TALLY.map(([, head]) => pad(head, head.length + 2)).join('')}`.trimEnd()];
  for (const g of groups) {
    const sum = (k: Count) => g.tallies.reduce((t, r) => t + r[k], 0);
    lines.push(`${pad(g.name, width)}${pad(g.tallies.length, 9)}${pad(g.tallies.filter((r) => r.chaserWarned > 0).length, 6)}${CHASER_TALLY.map(([k, head]) => pad(sum(k), head.length + 2)).join('')}`.trimEnd());
  }
  return lines.join('\n');
}

/**
 * The fixed guns' table (`--tally`, after `tallyReport`'s): a line a kind and group, the heavy laser
 * tower (SPEC §7.11) beside the field battery, the howitzer pit, and the weapon tower; then a line a
 * group of the towers' lanes and beams, and how many posts and walls carried one.
 */
export function fixedTallyReport(groups: readonly { name: string; tallies: readonly BenchTally[] }[]): string {
  const pad = (v: string | number, n: number) => String(v).padEnd(n);
  const width = Math.max(13, ...groups.map((g) => g.name.length + 2));
  const lines = [
    'Fixed guns beside the heavy laser tower, totals: battles with one; fielded, on a wall, seen, killed; hits on the hull or the trailer;',
    'their damage a gun seen and a minute in sight. Then the towers: lanes laid, beams, beams on the hull; posts taken in, towers at posts; walls, with a tower:',
    `${pad('', width)}${pad('', 19)}${pad('battles', 9)}${FIXED_TALLY.map((head) => pad(head, col(head))).join('')}`.trimEnd(),
  ];
  for (const g of groups) {
    for (const kind of FIXED_GUNS) {
      const ks = g.tallies.map((r) => r.fixed[kind]);
      const sum = (f: (k: FixedTally) => number) => ks.reduce((t, k) => t + f(k), 0);
      const a = (v: number, n: number) => (n > 0 ? (v / n).toFixed(1) : '-');
      const values = [ks.filter((k) => k.fielded > 0).length, ...(['fielded', 'onWall', 'seen', 'killed', 'hits'] as const).map((f) => sum((k) => k[f])), a(sum((k) => k.damage), sum((k) => k.seen)), a(sum((k) => k.damage), sum((k) => k.inSight) / 60)];
      lines.push(`${pad(g.name, width)}${pad(ENEMIES[kind].name, 19)}${pad(g.tallies.length, 9)}${FIXED_TALLY.map((head, i) => pad(values[i]!, col(head))).join('')}`.trimEnd());
    }
    const sum = (k: Count) => g.tallies.reduce((t, r) => t + r[k], 0);
    const tower = g.tallies.map((r) => r.fixed.laserTower);
    const towers = `lanes ${sum('lanes')}, beams ${sum('beams')}, on the hull ${sum('beamHits')}; posts ${sum('posts')}, towers at posts ${tower.reduce((t, k) => t + k.fielded - k.onWall, 0)}; walls ${sum('walls')}, with a tower ${tower.filter((k) => k.onWall > 0).length}; laser cars: lanes ${sum('carLanes')}, beams ${sum('carBeams')}, on the hull ${sum('carBeamHits')}, damage ${sum('carDamage')}`;
    lines.push(`${pad(g.name, width)}${pad('', 19)}${towers}`);
  }
  return lines.join('\n');
}

/**
 * The APCs' tables (`--tally`, after `fixedTallyReport`'s): a line a group of the APCs fielded, seen,
 * and killed (before they dropped among them), their drops, the teams and riders they let out, the
 * riders killed on the deck, the teams discharged out of a wreck and those lost inside, and their
 * loads; then a line a kind and group of the APC beside the heavy tank, the light tank, and the gun
 * truck: fielded, seen, their rounds on the hull or the trailer and the damage a unit seen, with the
 * troops the APCs let out on the APC's line after it (their damage a seen APC).
 */
export function apcTallyReport(groups: readonly { name: string; tallies: readonly BenchTally[] }[]): string {
  const pad = (v: string | number, n: number) => String(v).padEnd(n);
  const width = Math.max(13, ...groups.map((g) => g.name.length + 2));
  const a = (v: number, n: number) => (n > 0 ? (v / n).toFixed(1) : '-');
  const lines = [
    'APCs, totals: battles with one; fielded, seen, killed, killed before the drop; drops, teams out, riders down, riders thrown off;',
    "riders killed on the deck, teams discharged out of a wreck, teams lost inside (the reactor's detonation); loads (teams inside by kind / decks by rider):",
    `${pad('', width)}${pad('battles', 9)}${APC_TALLY.map((head) => pad(head, col(head))).join('')}loads`,
  ];
  for (const g of groups) {
    const as = g.tallies.map((r) => r.apc);
    const sum = (f: (k: ApcTally) => number) => as.reduce((t, k) => t + f(k), 0);
    const values = [as.filter((k) => k.fielded > 0).length, ...(['fielded', 'seen', 'killed', 'early', 'drops', 'teamsOut', 'ridersDown', 'thrown', 'riderKills', 'discharged', 'lostInside'] as const).map((f) => sum((k) => k[f]))];
    const loads = `${APC_INSIDE.map((id) => `${ENEMIES[id].name} ${sum((k) => k.inside[id])}`).join(', ')} / ${APC_DECK.map((id) => `${ENEMIES[id].name} ${sum((k) => k.deck[id])}`).join(', ')}`;
    lines.push(`${pad(g.name, width)}${pad(g.tallies.length, 9)}${APC_TALLY.map((head, i) => pad(values[i]!, col(head))).join('')}${loads}`);
  }
  lines.push('', 'The APC beside the tanks and the gun truck, totals: battles with one; fielded, seen, their rounds on the hull or the trailer, their damage', "a unit seen; then the APCs' troops (teams and riders let out), their damage a seen APC:", `${pad('', width)}${pad('', 17)}${pad('battles', 9)}${COMPARED_TALLY.map((head) => pad(head, col(head))).join('')}`.trimEnd());
  for (const g of groups) {
    for (const kind of COMPARED) {
      const ks = g.tallies.map((r) => r.compared[kind]);
      const sum = (f: (k: ComparedTally) => number) => ks.reduce((t, k) => t + f(k), 0);
      const values = [ks.filter((k) => k.fielded > 0).length, sum((k) => k.fielded), sum((k) => k.seen), sum((k) => k.hits), a(sum((k) => k.damage), sum((k) => k.seen))];
      lines.push(`${pad(g.name, width)}${pad(ENEMIES[kind].name, 17)}${pad(g.tallies.length, 9)}${COMPARED_TALLY.map((head, i) => pad(values[i]!, col(head))).join('')}`.trimEnd());
    }
    const sum = (f: (k: ApcTally) => number) => g.tallies.reduce((t, r) => t + f(r.apc), 0);
    lines.push(`${pad(g.name, width)}${pad('APC troops', 17)}${pad(g.tallies.length, 9)}${pad('', col('with') + col('fielded') + col('seen'))}${pad(sum((k) => k.troopHits), col('hits'))}${a(sum((k) => k.troopDamage), sum((k) => k.seen))}`);
  }
  return lines.join('\n');
}

/**
 * The infantry regiments' tables (`--tally`, after `apcTallyReport`'s): a line a group of the
 * regiments fielded, seen, and wiped out, their riflemen fielded, killed, and left alive (got away or
 * still fighting at the end), rifle rounds fired, on the hull or the trailer, and on drones, their
 * damage a regiment seen, and a regiment's life from first sight to its last death; then what killed
 * the riflemen; then a line a kind and group of the regiment beside the infantry squad and the heavy
 * weapons team: fielded, seen, their rounds on the hull or the trailer, the damage a unit seen (a
 * regiment is one unit).
 */
export function regimentTallyReport(groups: readonly { name: string; tallies: readonly BenchTally[] }[]): string {
  const pad = (v: string | number, n: number) => String(v).padEnd(n);
  const width = Math.max(13, ...groups.map((g) => g.name.length + 2));
  const a = (v: number, n: number) => (n > 0 ? (v / n).toFixed(1) : '-');
  const lines = [
    'Infantry regiments, totals: battles with one; regiments fielded, seen, wiped out; riflemen fielded, killed, left alive; rifle rounds fired,',
    'on the hull or the trailer, on drones; their damage a regiment seen; life in seconds from first sight to the last death, a regiment wiped out:',
    `${pad('', width)}${pad('battles', 9)}${REGIMENT_TALLY.map((head) => pad(head, col(head))).join('')}range`,
  ];
  for (const g of groups) {
    const rs = g.tallies.map((t) => t.regiment);
    const sum = (f: (r: RegimentTally) => number) => rs.reduce((t, r) => t + f(r), 0);
    const lives = rs.flatMap((r) => r.lives);
    const values = [
      rs.filter((r) => r.fielded > 0).length,
      ...(['fielded', 'seen', 'wiped', 'men', 'killed'] as const).map((f) => sum((r) => r[f])),
      sum((r) => r.men - r.killed),
      sum((r) => r.shots),
      sum((r) => r.beside.infantryRegiment.hits),
      sum((r) => r.droneHits),
      a(sum((r) => r.beside.infantryRegiment.damage), sum((r) => r.seen)),
      a(lives.reduce((t, v) => t + v, 0), lives.length),
    ];
    const range = lives.length > 0 ? `${Math.min(...lives).toFixed(0)}-${Math.max(...lives).toFixed(0)}` : '-';
    lines.push(`${pad(g.name, width)}${pad(g.tallies.length, 9)}${REGIMENT_TALLY.map((head, i) => pad(values[i]!, col(head))).join('')}${range}`);
  }
  lines.push('', 'What killed the riflemen, totals (a shot by its weapon):');
  for (const g of groups) {
    const by: Record<string, number> = {};
    for (const t of g.tallies) for (const [k, n] of Object.entries(t.regiment.by)) by[k] = (by[k] ?? 0) + n;
    const list = Object.entries(by).sort((x, y) => y[1] - x[1] || x[0].localeCompare(y[0]));
    lines.push(`${pad(g.name, width)}${list.length > 0 ? list.map(([k, n]) => `${k} ${n}`).join(', ') : '-'}`);
  }
  lines.push('', 'The regiment beside the infantry squad and the heavy weapons team, totals: battles with one; fielded, seen, their rounds on the hull', 'or the trailer, their damage a unit seen:', `${pad('', width)}${pad('', 21)}${pad('battles', 9)}${COMPARED_TALLY.map((head) => pad(head, col(head))).join('')}`.trimEnd());
  for (const g of groups) {
    for (const kind of BESIDE_REGIMENT) {
      const ks = g.tallies.map((t) => t.regiment.beside[kind]);
      const sum = (f: (k: ComparedTally) => number) => ks.reduce((t, k) => t + f(k), 0);
      const values = [ks.filter((k) => k.fielded > 0).length, sum((k) => k.fielded), sum((k) => k.seen), sum((k) => k.hits), a(sum((k) => k.damage), sum((k) => k.seen))];
      lines.push(`${pad(g.name, width)}${pad(ENEMIES[kind].name, 21)}${pad(g.tallies.length, 9)}${COMPARED_TALLY.map((head, i) => pad(values[i]!, col(head))).join('')}`.trimEnd());
    }
  }
  return lines.join('\n');
}

/**
 * The command jeeps (SPEC §7.13), a line a group: battles with one; totals of jeeps fielded, seen, and
 * killed; the commandable units' rounds a unit-minute in the frame, within a live jeep's reach and
 * outside it; the hull's damage a battle, over the battles with a jeep and over those without; a
 * jeep's life from first sight to its death (mean and range); then what killed them.
 */
export function jeepTallyReport(groups: readonly { name: string; tallies: readonly BenchTally[] }[]): string {
  const pad = (v: string | number, n: number) => String(v).padEnd(n);
  const width = Math.max(13, ...groups.map((g) => g.name.length + 2));
  const a = (v: number, n: number) => (n > 0 ? (v / n).toFixed(1) : '-');
  const lines = [
    'Command jeeps, totals: battles with one; jeeps fielded, seen, killed; rounds a unit-minute in the frame, in a jeep\'s reach and out of it;',
    'hull damage a battle, with a jeep and without; life in seconds from first sight to death, a jeep killed:',
    `${pad('', width)}${pad('battles', 9)}${JEEP_TALLY.map((head) => pad(head, col(head))).join('')}range`,
  ];
  for (const g of groups) {
    const js = g.tallies.map((t) => t.jeep);
    const sum = (f: (j: JeepTally) => number, of = js) => of.reduce((t, j) => t + f(j), 0);
    const lives = js.flatMap((j) => j.lives);
    const withOne = js.filter((j) => j.fielded > 0);
    const without = js.filter((j) => j.fielded === 0);
    const values = [
      withOne.length,
      sum((j) => j.fielded),
      sum((j) => j.seen),
      sum((j) => j.killed),
      a(sum((j) => j.inShots), sum((j) => j.inTime) / 60),
      a(sum((j) => j.outShots), sum((j) => j.outTime) / 60),
      a(sum((j) => j.damage, withOne), withOne.length),
      a(sum((j) => j.damage, without), without.length),
      a(lives.reduce((t, v) => t + v, 0), lives.length),
    ];
    const range = lives.length > 0 ? `${Math.min(...lives).toFixed(0)}-${Math.max(...lives).toFixed(0)}` : '-';
    lines.push(`${pad(g.name, width)}${pad(g.tallies.length, 9)}${JEEP_TALLY.map((head, i) => pad(values[i]!, col(head))).join('')}${range}`);
  }
  lines.push('', 'What killed the jeeps, totals (a shot by its weapon):');
  for (const g of groups) {
    const by: Record<string, number> = {};
    for (const t of g.tallies) for (const [k, n] of Object.entries(t.jeep.by)) by[k] = (by[k] ?? 0) + n;
    const list = Object.entries(by).sort((x, y) => y[1] - x[1] || x[0].localeCompare(y[0]));
    lines.push(`${pad(g.name, width)}${list.length > 0 ? list.map(([k, n]) => `${k} ${n}`).join(', ') : '-'}`);
  }
  return lines.join('\n');
}

/**
 * The scramblers (SPEC §7.15; `--tally`, after the jeeps' tables), a line a group, in the radars'
 * shape: battles with one, then means a battle of scramblers fielded, seconds of lock held (summed
 * over them), seconds the controls were switched, scramblers killed and by what; and a scrambler's
 * life from fielding to death, one killed.
 */
export function scramblerTallyReport(groups: readonly { name: string; tallies: readonly BenchTally[] }[]): string {
  const pad = (v: string | number, n: number) => String(v).padEnd(n);
  const width = Math.max(13, ...groups.map((g) => g.name.length + 2));
  const lines = ['Scramblers, means a battle (with: battles with one); life in seconds from fielding, a scrambler killed:', `${pad('', width)}${pad('battles', 9)}${SCRAMBLER_TALLY.map((head) => pad(head, col(head))).join('')}life`];
  for (const g of groups) lines.push(`${pad(g.name, width)}${pad(g.tallies.length, 9)}${scramblerCells(g.tallies.map((t) => t.scrambler)).map((v, i) => pad(v, col(SCRAMBLER_TALLY[i]!))).join('')}${scramblerLife(g.tallies.map((t) => t.scrambler))}`);
  return lines.join('\n');
}

/** The scramblers' table's columns after `battles` (the life last, unpadded); each at least 8 wide. */
const SCRAMBLER_TALLY = ['with', 'scramblers', 'lock s', 'switched s', 'killed', 'crushed', 'missiles', 'shells', 'guns', 'beams', 'other'];

/** `SCRAMBLER_TALLY`'s cells over some battles' scramblers: battles with one, then means a battle. */
function scramblerCells(ss: readonly ScramblerTally[]): string[] {
  const mean = (f: (s: ScramblerTally) => number) => (ss.reduce((t, s) => t + f(s), 0) / Math.max(1, ss.length)).toFixed(2);
  return [String(ss.filter((s) => s.fielded > 0).length), mean((s) => s.fielded), mean((s) => s.lock), mean((s) => s.switched), mean((s) => s.killed), ...(['crushed', 'missile', 'shell', 'gun', 'beam', 'other'] as const).map((k) => mean((s) => s.by[k]))];
}

/** A scrambler's mean life from fielding to death, over those killed; `-` with none. */
function scramblerLife(ss: readonly ScramblerTally[]): string {
  const lives = ss.flatMap((s) => s.lives);
  return lives.length > 0 ? (lives.reduce((t, v) => t + v, 0) / lives.length).toFixed(1) : '-';
}

/** The jeeps' table's columns after `battles` (the life's range last, unpadded); each at least 8 wide. */
const JEEP_TALLY = ['with', 'fielded', 'seen', 'killed', 'rpm in', 'rpm out', 'dmg with', 'dmg w/o', 'life'];

/** The regiments' table's columns after `battles` (the life's range last, unpadded); each at least 8 wide. */
const REGIMENT_TALLY = ['with', 'fielded', 'seen', 'wiped', 'men', 'killed', 'alive', 'shots', 'hits', 'on drones', 'dmg/seen', 'life'];

/** The APCs' tables' columns after `battles`; each at least 8 wide. */
const APC_TALLY = ['with', 'fielded', 'seen', 'killed', 'early', 'drops', 'teams out', 'riders down', 'thrown', 'rider kills', 'discharged', 'lost inside'];
const COMPARED_TALLY = ['with', 'fielded', 'seen', 'hits', 'dmg/seen'];

/** The fixed guns' table's columns after `battles`; each at least 8 wide. */
const FIXED_TALLY = ['with', 'fielded', 'on wall', 'seen', 'killed', 'hits', 'dmg', 'dmg/min'];

/** The siege tanks' table's columns after `battles` (the life's range last, unpadded); each at least 8 wide. */
const TANK_TALLY = ['with', 'fielded', 'seen', 'killed', 'crushed', 'missiles', 'shells', 'guns', 'beams', 'other', 'shots', 'hits', 'main dmg', 'rear dmg', 'dmg', 'dmg/min', 'life'];
const col = (head: string) => Math.max(8, head.length + 2);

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
    forgetSteppedWeapons();
    return fn();
  } finally {
    undo.reverse().forEach((f) => f());
    forgetLoadedShells();
    forgetSteppedWeapons();
  }
}

export interface BenchRow {
  clip: DemoClip;
  /** The main guns: every L gun, and the gun in each ring's main slot whatever its size (the Carrier's island), as `mainGuns` names them. */
  guns: string;
  outcome: 'extracted' | 'destroyed' | 'running';
  seconds: number;
  /** Share of the way to the extraction line. */
  progress: number;
  treads: number;
  /** Share of armor left over every zone. */
  armor: number;
  /** What the hull lost, by kind of damage (SPEC §5.7, `damageTaken`): the armor's points, the parts', the treads' share of them, what the armor's kind saved, and what reactive armor caught. */
  taken: DamageTaken;
  /** What a depot would charge to mend the hull whole after the battle; null when it was destroyed. */
  bill: RepairBill | null;
  kills: number;
  /** Steering reversals (left to right or back) a minute, of the steer the bot means (an answer to a scrambler's switch is none), and mean sideways speed. */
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
  /** How the post was lost, if it was: over the extraction line ahead of the hull (the mobile post), or behind it (left behind the frame, or under the Monolith). */
  lost: 'away' | 'behind' | null;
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

const BENCH_DEFAULTS: BenchOptions = { count: 12, first: 0, seconds: 120, loadout: 'random', hull: 'class2', style: DEFAULT_BOT_STYLE, mode: null, threat: null, doctrine: null, armor: null };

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
    const played = { ...clip, ...(o.mode ? { mode: o.mode, battleLength: undefined } : {}), ...(o.threat !== null ? { threat: o.threat } : {}), loadout: { ...loadout, chassis: o.hull } };
    const w = benchWorld(played, field, o.doctrine);
    if (o.armor) devArmorKind(w, o.armor);
    const startX = w.behemoth.x;
    const cruise = speedLimits(w.behemoth).cruise;
    const p: PursuitStats | null = pursuit ? { post: false, lost: null, immobilized: false, caught: 0, low: Infinity, leadSum: 0, leadSteps: 0 } : null;
    const tally = newTally();
    let last = 0;
    let reversals = 0;
    let sideways = 0;
    let steps = 0;
    while (steps * SIM_DT < o.seconds && !w.behemoth.destroyed && w.extractedAt === null) {
      const cmd = botCommand(w, o.style);
      // The steer the bot means: an answer to a scrambler's switch, given as its opposite, is no change of mind.
      const steer = answering(w) ? -cmd.steer : cmd.steer;
      if (steer !== 0 && last !== 0 && steer !== last) reversals++;
      if (steer !== 0) last = steer;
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
    if (p) {
      const c = w.objective.command;
      p.post = c?.state === 'destroyed';
      if (c?.state === 'lost') p.lost = c.mobile?.state === 'escaped' ? 'away' : 'behind';
    }
    const seconds = steps * SIM_DT;
    rows.push({
      clip: played,
      guns: mainGuns(w.behemoth),
      outcome: w.behemoth.destroyed ? 'destroyed' : w.extractedAt !== null ? 'extracted' : 'running',
      seconds,
      progress: Math.min(1, (w.behemoth.x - startX) / Math.max(1, w.exitX - startX)),
      treads: treadIntegrity(w.behemoth),
      armor: armorLeft(w.behemoth),
      taken: structuredClone(damageTaken(w.behemoth)),
      bill: repairBill(w.behemoth),
      kills: w.stats.kills,
      reversals: reversals / Math.max(1e-9, seconds / 60),
      sideways: sideways / Math.max(1, steps),
      pursuit: p,
      tally,
    });
  }
  return rows;
}

/**
 * A bench row's main guns: every L gun, and the gun in each ring's main slot whatever its size, by
 * short name, a generation past the first written as the HUD's narrow strip writes it ("G3 cannon").
 */
export function mainGuns(b: BehemothState): string {
  return b.hardpoints
    .filter((h) => h.weapon && (h.slot.size === 'L' || isRingMain(h.slot)))
    .map((h) => weaponShort(h.weapon!.id, genOf(h.weapon!)).replace(/^Gen /, 'G'))
    .join('+');
}

/** Every hull, in the Hull row's order, over the same battles (`opts` but the hull, for each). */
export function runBenchAll(opts: Partial<Omit<BenchOptions, 'hull'>> = {}): { hull: ChassisId; rows: BenchRow[] }[] {
  return (Object.keys(CHASSIS) as ChassisId[]).map((hull) => ({ hull, rows: runBench({ ...opts, hull }) }));
}

/** A depot's price to mend a hull whole (`quote`, SPEC §8.2): re-plating the armor, and every part; and the actions it takes, one a repair. */
export interface RepairBill {
  armor: number;
  parts: number;
  actions: number;
}

/** What a depot would charge to mend the hull as it stands (null if destroyed), priced by `quote` with salvage and actions to spare. */
function repairBill(b: BehemothState): RepairBill | null {
  if (b.destroyed) return null;
  const s = snapshotBehemoth(b);
  const run: RunState = { ...newRun(0, s.chassis), behemoth: s, salvage: Infinity, depot: { actions: Infinity, total: 0, stock: [], addons: [], modules: [], grades: [] } };
  const bill: RepairBill = { armor: 0, parts: 0, actions: 0 };
  const charge = (action: DepotAction, to: 'armor' | 'parts') => {
    const q = quote(run, action);
    if (!q.ok) return;
    bill[to] += q.salvage;
    bill.actions += q.actions;
  };
  charge({ kind: 'repairArmor' }, 'armor');
  // The parts as the run bot's repairs list them (src/input/botRun.ts): what isn't hurt or isn't there quotes no price.
  const parts = [
    ...driveAreas(s).map((area) => area.sets[0]!.def.id),
    ...s.addons.filter((a) => ADDONS[a.id].kind !== 'mount').map((a) => a.id),
    'reactor',
    'fireControl',
    'sensors',
    'magazine',
    ...s.hardpoints.filter((h) => h.weapon).map((h) => h.slot),
    ...(trailerDef(s)?.bays ?? []).map((_, i) => bayId(i)),
    ...(CHASSIS[s.chassis].deckBays ?? []).map((_, k) => deckId(k)),
  ];
  for (const id of parts) charge({ kind: 'repair', component: id }, 'parts');
  return bill;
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
 * Under it, a line a hull of the posts lost: got away over the extraction line, and left behind (the
 * frame, or the Monolith).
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
  lines.push('', 'Posts lost. away: over the extraction line ahead of the hull; behind: left behind the frame or under the Monolith.', `${pad('hull', 13)}${pad('away', 6)}behind`);
  for (const { hull, rows } of all) lines.push(`${pad(CHASSIS[hull].name, 13)}${pad(rows.filter((r) => r.pursuit!.lost === 'away').length, 6)}${rows.filter((r) => r.pursuit!.lost === 'behind').length}`);
  return lines.join('\n');
}

/**
 * The armor bench (SPEC §5.7 "The balance"): the battles the armor measure played, for setting the
 * kinds of armor beside each other. Each doctrine's Assault on the real battlefield at a sector 1 and
 * a sector 3 threat (the median normal battle's on Normal, as the measure took them: 8 and 12 x 0.925),
 * `count` clips each (biome, approach, and condition the clip's; a multiple of five gives every biome
 * the same share), the hull's stock loadout, to extraction, destruction, or `seconds`. The same battles
 * for every armor, so its columns compare.
 */
export const ARMOR_BENCH = { sectors: [{ sector: 1, threat: 7.4 }, { sector: 3, threat: 11.1 }], count: 20, seconds: 300 };

/** One armor's battles against one doctrine at one threat. */
export interface ArmorBenchSet {
  /** The armor's kind; null: composite. */
  armor: ArmorKind | null;
  sector: number;
  threat: number;
  doctrine: DoctrineId;
  rows: BenchRow[];
}

/** The armor bench on `armor` (null: composite): a set a sector and doctrine, in `ARMOR_BENCH.sectors` and the doctrines' order. */
export function runArmorBench(armor: ArmorKind | null, opts: Partial<Pick<BenchOptions, 'count' | 'first' | 'seconds' | 'hull' | 'style'>> = {}): ArmorBenchSet[] {
  const o = { count: ARMOR_BENCH.count, seconds: ARMOR_BENCH.seconds, ...opts, mode: 'assault' as const, loadout: 'stock' as const, armor };
  return ARMOR_BENCH.sectors.flatMap(({ sector, threat }) => DOCTRINE_IDS.map((doctrine) => ({ armor, sector, threat, doctrine, rows: runBench({ ...o, threat, doctrine }) })));
}

/** An armor as the bench names it: composite, or its kind's word. */
const armorWord = (armor: ArmorKind | null) => (armor ? armorKindWord(armor) : 'composite');

/** Means a battle over some bench rows: the loss columns over every battle, the bill over the hulls that came out alive. */
function armorMeans(rows: readonly BenchRow[]) {
  const mean = (f: (r: BenchRow) => number, of: readonly BenchRow[] = rows) => of.reduce((t, r) => t + f(r), 0) / Math.max(1, of.length);
  const alive = rows.filter((r) => r.bill);
  const ofAlive = (f: (r: BenchRow) => number) => (alive.length > 0 ? mean(f, alive) : NaN);
  const parts = (r: BenchRow) => Object.values(r.taken.parts).reduce((t, x) => t + x, 0);
  return {
    won: rows.filter((r) => r.outcome === 'extracted').length,
    lost: rows.filter((r) => r.outcome === 'destroyed').length,
    going: rows.filter((r) => r.outcome === 'running').length,
    armor: mean((r) => Object.values(r.taken.armor).reduce((t, x) => t + x, 0)),
    kind: (k: DamageKind) => mean((r) => r.taken.armor[k]),
    saved: mean((r) => r.taken.saved),
    caught: mean((r) => r.taken.caught),
    treads: mean((r) => r.taken.treads),
    // Not below 0 where the treads were all of it (the two sums differ in their last bits).
    other: mean((r) => Math.max(0, parts(r) - r.taken.treads)),
    parts: mean(parts),
    armorLeft: mean((r) => r.armor),
    treadsLeft: mean((r) => r.treads),
    billArmor: ofAlive((r) => r.bill!.armor),
    billParts: ofAlive((r) => r.bill!.parts),
    repairs: ofAlive((r) => r.bill!.actions),
  };
}

/**
 * The armor bench as tables, one an armor and sector, a line a doctrine and one for all of them:
 * how the battles ended; what the armor lost, by kind, what its kind saved, and what reactive armor
 * caught; what the treads and the other parts lost; the hull at the end (armor and treads left); and
 * what a depot would charge to mend it (armor, parts, and the repairs it takes), over the hulls that
 * came out alive. Means a battle.
 */
export function armorBenchReport(sets: readonly ArmorBenchSet[]): string {
  const pad = (v: string | number, n: number) => String(v).padEnd(n);
  const f = (v: number) => (Number.isNaN(v) ? '-' : v.toFixed(1));
  const pct = (v: number) => `${Math.round(v * 100)}%`;
  const lines: string[] = [];
  const groups = [...new Set(sets.map((s) => `${s.armor}|${s.sector}`))];
  for (const key of groups) {
    const group = sets.filter((s) => `${s.armor}|${s.sector}` === key);
    const first = group[0]!;
    lines.push(
      `== ${armorWord(first.armor)}, sector ${first.sector} (threat ${first.threat}): ${first.rows.length} battle${first.rows.length === 1 ? '' : 's'} a doctrine ==`,
      `${pad('doctrine', 16)}${pad('won', 5)}${pad('lost', 6)}${pad('going', 7)}${pad('armor', 7)}${pad('kin', 6)}${pad('blast', 7)}${pad('heat', 6)}${pad('other', 7)}${pad('saved', 7)}${pad('caught', 8)}${pad('treads', 8)}${pad('parts', 7)}${pad('left:arm', 10)}${pad('trd', 6)}${pad('bill:arm', 10)}${pad('parts', 7)}repairs`,
    );
    const line = (name: string, rows: readonly BenchRow[]) => {
      const m = armorMeans(rows);
      lines.push(
        `${pad(name, 16)}${pad(m.won, 5)}${pad(m.lost, 6)}${pad(m.going, 7)}${pad(f(m.armor), 7)}${pad(f(m.kind('kinetic')), 6)}${pad(f(m.kind('blast')), 7)}${pad(f(m.kind('heat')), 6)}${pad(f(m.kind('none')), 7)}${pad(f(m.saved), 7)}${pad(f(m.caught), 8)}${pad(f(m.treads), 8)}${pad(f(m.other), 7)}${pad(pct(m.armorLeft), 10)}${pad(pct(m.treadsLeft), 6)}${pad(f(m.billArmor), 10)}${pad(f(m.billParts), 7)}${f(m.repairs)}`,
      );
    };
    for (const s of group) line(DOCTRINES[s.doctrine].name, s.rows);
    line('All', group.flatMap((s) => s.rows));
    lines.push('');
  }
  lines.push(
    'Means a battle. won, lost, going: extracted, destroyed, still going at the cap. armor: armor points the zones lost, then by kind (kin, blast, heat, other);',
    "saved: damage of the armor's own kind its points stopped beyond what they lost for it; caught: damage a rocket or missile sent past the armor that reactive armor held;",
    "treads, parts: integrity the tread sets and every other part lost; left: the hull's armor and treads at the end; bill: a depot's salvage to mend it whole",
    '(armor, parts) and the repairs that takes, over the hulls that came out alive.',
  );
  return lines.join('\n');
}

/** The armors side by side over the same battles, a line a sector and doctrine: each armor's armor lost, parts lost (treads included), whole bill, and battles won. */
export function armorCompareReport(sets: readonly ArmorBenchSet[]): string {
  const pad = (v: string | number, n: number) => String(v).padEnd(n);
  const f = (v: number) => (Number.isNaN(v) ? '-' : v.toFixed(0));
  const armors = [...new Set(sets.map((s) => s.armor))];
  const cell = 26;
  const lines = [
    'The armors compared over the same battles (means a battle: armor points lost, parts lost (treads included), the whole bill over the hulls that came out alive, battles won)',
    `${pad('', 20)}${armors.map((a) => pad(armorWord(a), cell)).join('')}`,
    `${pad('sector, doctrine', 20)}${armors.map(() => `${pad('armor', 6)}${pad('parts', 6)}${pad('bill', 6)}${pad('won', 8)}`).join('')}`,
  ];
  const keys = [...new Set(sets.map((s) => `${s.sector}|${s.doctrine}`))];
  const row = (name: string, of: (s: ArmorBenchSet) => boolean) => {
    const cells = armors.map((a) => {
      const rows = sets.filter((s) => s.armor === a && of(s)).flatMap((s) => s.rows);
      const m = armorMeans(rows);
      return `${pad(f(m.armor), 6)}${pad(f(m.parts), 6)}${pad(f(m.billArmor + m.billParts), 6)}${pad(`${m.won}/${rows.length}`, 8)}`;
    });
    lines.push(`${pad(name, 20)}${cells.join('')}`);
  };
  for (const key of keys) {
    const [sector, doctrine] = key.split('|') as [string, DoctrineId];
    row(`${sector} ${DOCTRINES[doctrine].name}`, (s) => String(s.sector) === sector && s.doctrine === doctrine);
  }
  for (const sector of [...new Set(sets.map((s) => s.sector))]) row(`${sector} All`, (s) => s.sector === sector);
  return lines.join('\n');
}

/**
 * The scrambler bench (SPEC §7.15): what scramblers do to a battle. Each doctrine that buys one fights
 * `count` clips' Assaults (biome, approach, and condition the clip's) on the real battlefield at
 * `threat`, every hull on its stock loadout, to extraction, destruction, or `seconds`: once as built and
 * once with the scrambler's chance at 0 (a patch), on the same seeds, so the two compare battle for
 * battle. Threat 10 is the battle bench's own; there the posts field about 1.5 scramblers a battle for
 * the mobile raiders, 0.8 for the entrenched, and 0.5 for combined arms.
 */
export const SCRAMBLER_BENCH = { doctrines: ['raiders', 'entrenched', 'combined'] as const satisfies readonly DoctrineId[], threat: 10, count: 12, seconds: 300 };

/** One doctrine's battles on one hull, as built and without scramblers. */
export interface ScramblerBenchSet {
  doctrine: DoctrineId;
  hull: ChassisId;
  built: BenchRow[];
  without: BenchRow[];
}

/** The scrambler bench: a set a doctrine (in `SCRAMBLER_BENCH.doctrines`' order) and hull (every hull, in the Hull row's order, or `hull`). */
export function runScramblerBench(opts: Partial<Pick<BenchOptions, 'count' | 'first' | 'seconds' | 'threat' | 'hull' | 'style'>> = {}): ScramblerBenchSet[] {
  const { hull, ...rest } = opts;
  const o = { count: SCRAMBLER_BENCH.count, seconds: SCRAMBLER_BENCH.seconds, threat: SCRAMBLER_BENCH.threat, ...rest, mode: 'assault' as const, loadout: 'stock' as const };
  const hulls = hull ? [hull] : (Object.keys(CHASSIS) as ChassisId[]);
  const none: BenchPatch = { doctrines: Object.fromEntries(SCRAMBLER_BENCH.doctrines.map((d) => [d, { mix: { scrambler: 0 } }])) };
  return SCRAMBLER_BENCH.doctrines.flatMap((doctrine) =>
    hulls.map((h) => ({ doctrine, hull: h, built: runBench({ ...o, doctrine, hull: h }), without: withBenchPatch(none, () => runBench({ ...o, doctrine, hull: h })) })),
  );
}

/**
 * The scrambler bench as a table a doctrine, a line a hull and one for all of them: the scramblers'
 * columns as built (`scramblerTallyReport`'s), then the battle's outcome as built and at a chance of 0
 * side by side: battles won, armor points lost, parts' integrity lost, treads left at the end.
 */
export function scramblerBenchReport(sets: readonly ScramblerBenchSet[], threat: number): string {
  const pad = (v: string | number, n: number) => String(v).padEnd(n);
  const f = (v: number) => v.toFixed(1);
  const outcome = (rows: readonly BenchRow[]) => {
    const m = armorMeans(rows);
    return [`${m.won}/${rows.length}`, f(m.armor), f(m.parts), `${Math.round(m.treadsLeft * 100)}%`];
  };
  const lines: string[] = [];
  for (const doctrine of [...new Set(sets.map((s) => s.doctrine))]) {
    const group = sets.filter((s) => s.doctrine === doctrine);
    lines.push(`== ${DOCTRINES[doctrine].name} (threat ${threat}): ${group[0]!.built.length} battle${group[0]!.built.length === 1 ? '' : 's'} a hull, as built and with no scramblers ==`, `${pad('hull', 13)}${SCRAMBLER_COMPARE.map((head) => pad(head, col(head))).join('')}`.trimEnd());
    const line = (name: string, built: readonly BenchRow[], without: readonly BenchRow[]) => {
      const ss = built.map((r) => r.tally.scrambler);
      const [won, armor, parts, treads] = outcome(built);
      const [won0, armor0, parts0, treads0] = outcome(without);
      const cells = [...scramblerCells(ss), scramblerLife(ss), won!, won0!, armor!, armor0!, parts!, parts0!, treads!, treads0!];
      lines.push(`${pad(name, 13)}${cells.map((v, i) => pad(v, col(SCRAMBLER_COMPARE[i]!))).join('')}`.trimEnd());
    };
    for (const s of group) line(CHASSIS[s.hull].name, s.built, s.without);
    if (group.length > 1) line('All', group.flatMap((s) => s.built), group.flatMap((s) => s.without));
    lines.push('');
  }
  lines.push(
    'with: battles with a scrambler; then means a battle as built: scramblers fielded, seconds of lock held (summed over them), seconds the controls',
    'were switched, scramblers killed and by what; life: seconds from fielding to death, a scrambler killed. won, armor, parts, treads: battles',
    "extracted, means a battle of armor points lost and parts' integrity lost (treads included), treads left at the end; each as built, then (0) with",
    "the scrambler's chance at 0 on the same seeds.",
  );
  return lines.join('\n');
}

/** The scrambler bench's columns after the hull; each at least 8 wide. */
const SCRAMBLER_COMPARE = [...SCRAMBLER_TALLY, 'life', 'won', 'won 0', 'armor', 'armor 0', 'parts', 'parts 0', 'treads', 'treads 0'];
