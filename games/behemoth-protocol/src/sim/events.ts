import type { ArmorArc } from '../content/chassis';
import type { DoctrineId } from '../content/doctrines';
import type { EnemyId, Facing } from '../content/enemies';
import type { Gen } from '../content/upgrades';
import type { ObstacleClass } from '../content/obstacles';
import type { MaterialId, TileState } from '../content/terrain';
import type { WeaponId } from '../content/weapons';

/** Abstract hit direction relative to the target's hull (SPEC §4.1: never a screen angle). */
export type Arc = ArmorArc | 'top';

export type Owner = 'player' | 'enemy';

/**
 * `blast` is the reactor's detonation (it counts toward the final-blast tally); `trailer` a trailer
 * going up; `hazard` the terrain (a fuel tank going up, the ground giving way under a vehicle).
 */
/**
 * `friendly`: the enemy's own artillery (SPEC §7). `laser`: a heavy laser tower's beam (SPEC §7.11),
 * no kill of the player's: it is never counted or paid for (`enemyBurned`, not `enemyDestroyed`).
 */
export type KillCause = 'shot' | 'crushed' | 'blast' | 'trailer' | 'hazard' | 'friendly' | 'laser';

/** Where banked salvage came from: a unit destroyed, a structure knocked down, or a mode's target (its objective share). */
export type SalvageSource = 'unit' | 'tile' | 'objective';

/**
 * Things that happened during sim steps, for the renderer (effects, sound) to consume.
 * The sim only appends; whoever renders drains the list.
 */
export type SimEvent =
  | { type: 'fire'; owner: Owner; weapon: WeaponId; x: number; y: number; angle: number; slot?: string }
  /**
   * A point-defense mount (`weapon`) fired from (x0, y0) at a round in flight at (x, y); or, with
   * `unit`, the hull's point defense at a unit in the air there (SPEC §7.7: a jump trooper's `Enemy.id`).
   */
  | { type: 'intercept'; weapon: WeaponId; x0: number; y0: number; x: number; y: number; hit: boolean; unit?: number }
  /**
   * A unit's ECM (at x0, y0) broke a player missile's lock (at x, y); `own`: the Behemoth's ECM
   * suite (its radome at x0, y0) broke an enemy missile's.
   */
  | { type: 'jammed'; x0: number; y0: number; x: number; y: number; own?: true }
  /**
   * `plasma`: a plasma glob splashing (it leaves a pool, if it didn't land in water); `fire`: a
   * thermobaric fireball; `huge`: the BFR's blast (`ShellSpec.hitsOwn`), with a spectacle and sound of its own;
   * `hot` (with `fire` only): a Scorcher's fuel going up, drawn in the blue flame's colours.
   */
  | { type: 'explosion'; x: number; y: number; radius: number; plasma?: boolean; fire?: boolean; huge?: true; hot?: true }
  /** A round that burns on its mount before it leaves (`ShellSpec.ignition`, the BFR) lit in `slot` at (x, y); it leaves in `time` s. */
  | { type: 'ignition'; weapon: WeaponId; slot: string; x: number; y: number; time: number }
  /**
   * A laser fired: drawn from (x0, y0) to where it stopped; `hit` = it struck a unit, cover, or
   * mine. `slot`: the player hardpoint that fired it (the renderer pins the beam to its barrel).
   */
  | { type: 'beam'; weapon: WeaponId; x0: number; y0: number; x1: number; y1: number; hit: boolean; slot: string }
  /**
   * A flame from (x, y) along `angle`, reaching `reach`, `cone` radians either side (SPEC §6
   * flamethrower). `owner`: an enemy's is the kind that burns the hull, and is drawn hotter.
   */
  | { type: 'flame'; owner: Owner; x: number; y: number; angle: number; reach: number; cone: number; slot: string }
  /** A railgun or coilgun slug from (x0, y0) to where it stopped; `hits`: each unit and wall it went through. */
  | { type: 'rail'; weapon: WeaponId; x0: number; y0: number; x1: number; y1: number; hits: { x: number; y: number }[] }
  /** Lightning from the muzzle through each point in turn (units struck, or cover); `hit`: it struck something. */
  | { type: 'arc'; weapon: WeaponId; points: { x: number; y: number }[]; hit: boolean }
  /** An EMP pulse from (x, y) out to `radius`; `caught`: the vehicles it knocked out; `mines`: the mines it killed. */
  | { type: 'emp'; x: number; y: number; radius: number; caught: number; mines: number }
  /** A pulse killed a mine at (x, y) without setting it off: one in the ground, or one in a flinger's throw. */
  | { type: 'mineFried'; x: number; y: number }
  /** A plasma pool burning the Behemoth's treads or its trailer, at the contact point. */
  | { type: 'plasmaBurn'; x: number; y: number }
  /**
   * A round hit the ground, cover, a drone, or a unit. `armor`: a bullet struck a vehicle's
   * armored face (the front glances off; a flank or rear hit also raises `facingHit`).
   */
  | { type: 'impact'; x: number; y: number; armor?: Facing }
  /** A bullet fallen short into the ground (an auto shot, `Projectile.short`): a kick of dirt where it ends. */
  | { type: 'groundHit'; x: number; y: number }
  | { type: 'behemothHit'; arc: Arc; damage: number; x: number; y: number }
  /** A round struck the trailer (its armor first). */
  | { type: 'trailerHit'; damage: number; x: number; y: number }
  /** The trailer is gone: cut loose (now the mine `mine`), or wrecked where it stood. */
  | { type: 'trailerLost'; how: 'jettisoned'; mine: number }
  | { type: 'trailerLost'; how: 'wrecked'; x: number; y: number }
  /** A trailer went up: wrecked while hitched (`mine` null) or a jettisoned one blowing. */
  | { type: 'trailerBlast'; x: number; y: number; radius: number; mine: number | null; kills: number }
  /** A repair drone was shot down, caught in a blast, or went down with its bay. */
  | { type: 'droneLost'; x: number; y: number }
  /** Immobilized: the drones swarm the treads to get it moving again (once a battle). */
  | { type: 'reviveStarted' }
  /** The revive worked: the treads turn again and the last stand is over. */
  | { type: 'revived'; x: number; y: number }
  /** Every drone was lost before the revive was done. */
  | { type: 'reviveFailed' }
  /** A bunker passed a full load forward to a weapon that ran dry. */
  | { type: 'reloaded'; slot: string }
  /** A direct hit on a vehicle's flank or rear, where its armor is thinner (SPEC §7). */
  | { type: 'facingHit'; facing: Exclude<Facing, 'front'>; x: number; y: number }
  /** The weapon on trial has met its goal (SPEC §9.2): it is authorized. */
  | { type: 'trialPassed'; weapon: WeaponId }
  | { type: 'enemyDestroyed'; id: number; enemy: EnemyId; x: number; y: number; cause: KillCause }
  /**
   * A unit a heavy laser tower's beam killed (SPEC §7.11): it dies as any does, wreck and all, but
   * it is no kill of the player's, so it is not an `enemyDestroyed`: nothing that counts kills or
   * pays salvage hears of it.
   */
  | { type: 'enemyBurned'; id: number; enemy: EnemyId; x: number; y: number; cause: 'laser' }
  /**
   * A rifleman of an infantry regiment (SPEC §7.12) fell, not the last of it: he dies as any troop
   * does, but the regiment is one kill, made by its last (`enemyDestroyed`, or `enemyBurned` to the
   * laser), so nothing that counts kills or pays salvage hears of him. `cause`: what killed him.
   */
  | { type: 'riflemanDown'; id: number; x: number; y: number; cause: KillCause }
  /**
   * A heavy laser tower (`id`) laid its targeting laser from (x0, y0) through the strike point (sx, sy)
   * to the rake's end (x1, y1); its beam touches down in `time` s (SPEC §7.11).
   */
  | { type: 'laserLane'; id: number; x0: number; y0: number; sx: number; sy: number; x1: number; y1: number; time: number }
  /** Its beam touches down at (sx, sy) and rakes out to (x1, y1) over `time` s. */
  | { type: 'laserBeam'; id: number; x0: number; y0: number; sx: number; sy: number; x1: number; y1: number; time: number }
  /** An armored train (SPEC §7.3) pulls out of its station as the battle opens; `gun`: it has a railway gun. */
  | { type: 'trainStart'; x: number; y: number; engines: number; gun: boolean }
  /** A railway gun standing on a city's line has come onto the field as the battle opens (SPEC §4.6 "Rail", `sim/sidings.ts`). */
  | { type: 'cityGun'; x: number; y: number }
  /** Vehicles stranded behind a wreck (`cars` of them) are abandoned by their crews; the scuttling charges are counting down. */
  | { type: 'trainAbandoned'; x: number; y: number; cars: number }
  /** A scuttling charge went off under an abandoned vehicle. */
  | { type: 'trainScuttle'; x: number; y: number }
  /** A vehicle destroyed on the rails wrecked there and parted the chain; `behind` vehicles are piling into it. */
  | { type: 'trainBroken'; x: number; y: number; heading: number; behind: number }
  /**
   * A vehicle left the rails, piling into a wreck or a break ahead of it. `first`: the train itself
   * ran onto a break in the line (this one starts the pile); `sunk`: into a river.
   */
  | { type: 'trainDerail'; x: number; y: number; heading: number; first: boolean; sunk: boolean }
  /** An attack train has started up the line from behind the frame (`TRAIN.raid`), on `track` (0 the armored train's, 1 the second). */
  | { type: 'trainRaid'; x: number; y: number; track: 0 | 1; cars: number }
  /** A Gauntlet's last attack train has been destroyed or has got away. */
  | { type: 'raidsOver'; x: number; y: number }
  /** A train's front has gone into a crossover's tunnel (`Terrain.underground`): it comes out on the other side of the field. `raid`: an attack train's. */
  | { type: 'trainTunnel'; x: number; y: number; raid: boolean }
  /** Fire reached an oil spill (`sim/spills.ts`): the whole slick is alight. */
  | { type: 'oilIgnite'; x: number; y: number; radius: number }
  /** A shield car's plate stopped one of the Behemoth's shots (`EnemyDef.shield`), or a sapper team's shield took most of one (`shieldShare`). */
  | { type: 'shieldBlock'; x: number; y: number }
  /**
   * A train's piece under way ran into the Behemoth on the track ahead of it (SPEC §T10).
   * `raid`: an attack train's. `blast`: it was led by an engine, which went up against the hull (this radius).
   */
  | { type: 'trainStrike'; x: number; y: number; raid: boolean; blast: number | null }
  /** A train's engine plowed through a wreck across its track that was no part of its own train (`TRAIN.plow`): the wreck is swept away. */
  | { type: 'trainPlow'; x: number; y: number; heading: number; raid: boolean }
  /** A masked unit's cover came off (`EnemyDef.masked`, a train's ambush car), toward `side` (the sign of sim y) of it. */
  | { type: 'unmask'; id: number; x: number; y: number; heading: number; side: number }
  /** An enemy flamethrower's stream is on the hull at (x, y). */
  | { type: 'hullBurn'; x: number; y: number }
  /** A train's mine flinger lobbed a mine from (x0, y0) onto (x, y); it lands in `flight` s. */
  | { type: 'mineFlung'; x0: number; y0: number; x: number; y: number; flight: number }
  /** The train is stopped for good (no engine left running, or derailed): the Intercept is taken. */
  | { type: 'trainStopped'; x: number; y: number; derailed: boolean }
  /**
   * Salvage banked (SPEC §8.1): a kill, a structure knocked down, or a battle mode's target's share
   * of the objective bonus, at the world point it came from (the renderer flies it to the hull).
   */
  | { type: 'salvage'; x: number; y: number; amount: number; source: SalvageSource }
  /** `mat` is what the tile was: a bridge that fell has already turned into the river under it. */
  | { type: 'tileChanged'; col: number; row: number; state: TileState; mat: MaterialId }
  /** A civilian car (sim/civilians.ts) pulls out to flee, or is run down. */
  | { type: 'civilian'; what: 'flees' | 'crushed'; x: number; y: number }
  /**
   * A whole bridge span came down (shot out, or overloaded). `dry`: none of it fell into water (every
   * tile it lay over is not wet: a wadi's bed, solid ice), so nothing splashes; absent on any fall into water.
   */
  | { type: 'bridgeCollapse'; x: number; y: number; tiles: number; mat: MaterialId; dry?: true }
  /** The machine drove into something; `trailer` when it was the trailer in tow that met it. */
  | { type: 'collision'; obstacle: ObstacleClass; x: number; y: number; trailer?: true }
  /** Armor grinding along rock: sparks at the contact point. */
  | { type: 'scrape'; x: number; y: number }
  | { type: 'componentDamaged'; component: string; amount: number }
  | { type: 'componentDestroyed'; component: string }
  /**
   * The magazine cooked off (SPEC §5.1): `damage` is the blast; `vented` = blowout panels sent it
   * up through the deck instead of into the hull.
   */
  | { type: 'cookOff'; damage: number; vented: boolean }
  | { type: 'immobilized' }
  /** The camera has stopped and the last stand begins (SPEC §5.1). */
  | { type: 'lastStand' }
  | { type: 'wave'; wave: number; units: number }
  /** The alert clock's reinforcement wave `wave` is on its way (SPEC §4.2). */
  | { type: 'alert'; wave: number }
  /** The brake's count filled (SPEC §7.14, `sim/chaser.ts`): a tank of kind `enemy` is coming from behind, in `CHASER.warning` s. */
  | { type: 'chaserWarning'; enemy: EnemyId }
  /** It drove on at the frame's foot, behind the hull: unit `id`. */
  | { type: 'chaserArrived'; id: number; enemy: EnemyId; x: number; y: number }
  /** It is off the field: `killed` (the count empties, the next comes sooner), or `left` behind (removed, no kill, the count half full). */
  | { type: 'chaserGone'; id: number; enemy: EnemyId; how: 'killed' | 'left' }
  /**
   * A battle mode's target (SPEC §4.4) destroyed, or lost: passed and left behind, or (a convoy
   * hauler) escaped off the far end. `done` once no targets are left either way. `stranded`: a
   * train's engines (this many) left behind a wreck, which count as destroyed (SPEC §7.3).
   */
  | { type: 'objective'; what: 'destroyed' | 'lost'; enemy: EnemyId; x: number; y: number; done: boolean; stranded?: number }
  /**
   * A Pursuit's Monolith destroyed itself (`sim/monolith.ts`: its command post fell): it stopped
   * with its prow at `x`; `y` is the middle of the field (it's wider than the field).
   */
  | { type: 'monolithDestroyed'; x: number; y: number }
  /** A convoy's mine layer dropped a mine, or a train's flung mine went live (world point of the tile's center). */
  | { type: 'mineLaid'; x: number; y: number }
  /** A unit started painting the hull for a guided missile (`EnemyDef.lockOn`); it fires in `time` s unless the lock breaks. */
  | { type: 'lockOn'; id: number; x: number; y: number; time: number }
  /** A lock-on was thrown off (the unit was hit, or lost sight of the hull). */
  | { type: 'lockBroken'; id: number; x: number; y: number }
  /** A trapdoor team's lid lifting (SPEC §7.4): the telegraph before it fires. */
  | { type: 'lidOpen'; id: number; x: number; y: number }
  /** A trapdoor team pulling its lid down at fire coming its way (SPEC §7.4). */
  | { type: 'lidDuck'; id: number; x: number; y: number }
  /** The Behemoth came within range of the Chase convoy for the first time: it scatters (`MODES.chase.convoy.alarm`). */
  | { type: 'convoyAlarm'; x: number; y: number }
  /** A mobile command post (SPEC §7.9) pulled out to run, at (x, y). `objective`: it is the battle's command post (the banner and the radio call). */
  | { type: 'postRunning'; id: number; x: number; y: number; objective: boolean }
  /** A bomb truck started its run at the Behemoth (SPEC §7.4). */
  | { type: 'charge'; id: number; x: number; y: number }
  /** A sapper team (SPEC §7.5) reached the hull's side and started to climb it. */
  | { type: 'sapperClimb'; id: number; x: number; y: number }
  /** A climbing team fell away, alive, with its charge: the hull passed the boarding speed. Where it landed. */
  | { type: 'sapperFell'; id: number; x: number; y: number }
  /** A team got aboard, at (x, y), and is crossing the deck to `component`. */
  | { type: 'boarded'; id: number; component: string; x: number; y: number }
  /** A team set its charge against `component`, at (x, y) on the hull; it goes off in `fuse` s. */
  | { type: 'chargeSet'; id: number; component: string; x: number; y: number; fuse: number }
  /** A team that set its charge jumped clear of the hull: where it landed. */
  | { type: 'sapperClear'; id: number; x: number; y: number }
  /** A set charge went off against `component`, at (x, y) on the hull; `destroyed`: it finished the component. */
  | { type: 'chargeBlast'; component: string; x: number; y: number; destroyed: boolean }
  /** A team laid its charge (`GroundCharge.id`) on the hull's line, at (x, y). `first`: the battle's first (the banner and the radio call; later ones only by their mark). */
  | { type: 'chargeLaid'; id: number; charge: number; x: number; y: number; first?: true }
  /** A charge on the ground went off (its blast's `explosion` follows): fired by its team's hand under the hull, or shot. */
  | { type: 'chargeFired'; charge: number; x: number; y: number; radius: number; by: 'hand' | 'shot' }
  /** A charge on the ground went dead: its team is gone, and nothing will set it off. */
  | { type: 'chargeDead'; charge: number; x: number; y: number }
  /** An EMP pulse killed a sapper charge at (x, y) without setting it off: one on the ground (now dead), or one set aboard against `component` (gone). */
  | { type: 'chargeFried'; x: number; y: number; component?: string }
  /** A jump trooper (SPEC §7.7) took off from (x, y) on a leap that comes down at (toX, toY) in `time` s. */
  | { type: 'jumpTakeOff'; id: number; x: number; y: number; toX: number; toY: number; time: number }
  /** A jump trooper came down at (x, y). */
  | { type: 'jumpLand'; id: number; x: number; y: number }
  /** An APC (SPEC §7.10) stopped at (x, y), facing `heading`, and its ramp is coming down; `riders`: the soldiers jumping down off its deck. */
  | { type: 'apcDrop'; id: number; x: number; y: number; heading: number; riders: number }
  /** A team (`unit`, its new `team` id) came out of an APC's rear ramp, or out of its wreck, at (x, y). */
  | { type: 'apcUnload'; id: number; unit: EnemyId; team: number; x: number; y: number }
  /** An APC was destroyed with troops aboard: `inside` teams lost with it, `thrown` riders thrown off its deck. */
  | { type: 'apcLost'; id: number; x: number; y: number; inside: number; thrown: number }
  /** A command jeep (SPEC §7.13) was destroyed at (x, y): its command is over (the banner and the radio call). */
  | { type: 'commandLost'; id: number; x: number; y: number }
  /** A mobile radar (SPEC §7.8) gained a track on the hull: the dish at (x, y). `first`: the battle's first track by any radar (the radio call). */
  | { type: 'radarTrack'; id: number; x: number; y: number; first?: true }
  /** A scrambler (SPEC §7.15) at (x, y) began taking its lock on the hull: the warning starts. `first`: the battle's first by any scrambler (the radio call). */
  | { type: 'scramblerLocking'; id: number; x: number; y: number; first?: true }
  /** The hull's driving inputs went from the player's own to switched: the scrambler at (x, y) whose lock took hold. */
  | { type: 'scramblerSwitch'; id: number; x: number; y: number }
  /** The hull's driving inputs came back to the player's own: no scrambler holds a lock. */
  | { type: 'scramblerRelease' }
  /** The battle's first trench came into view (SPEC §4.5 "Trenches"): the banner, once a battle. */
  | { type: 'trenchSighted' }
  /** The first overpass ever to come into view (SPEC §4.6 "Bridges that fall in a city", part 3): the banner, once ever. */
  | { type: 'overpassSighted' }
  /** The first unit of a generation above Gen 1 ever came into view (SPEC §8.2a): its banner, once ever. */
  | { type: 'genSighted'; gen: Gen }
  /** A mini-boss came into view for the first time (`EnemyDef.callout`). */
  | { type: 'sighted'; enemy: EnemyId; x: number; y: number }
  /** A battery's volley went up: its target zone is marked, the first round lands in `flight` s (SPEC §7). */
  | { type: 'barrage'; x: number; y: number; radius: number; flight: number; heavy?: boolean }
  /** The Behemoth crossed the extraction line: battle won (SPEC §4.4). */
  /** A storm's squall building (rising) or dying away (SPEC §4.6). */
  | { type: 'squall'; rising: boolean }
  /** Lightning will strike at (x, y) in `time` s (SPEC §4.6 thunderstorm): the warning glow. */
  | { type: 'lightningMark'; x: number; y: number; time: number }
  /** Lightning struck: down onto the first point, then leaping through the rest; `hit`: it struck a unit (not just the ground). */
  | { type: 'lightning'; points: { x: number; y: number }[]; hit: boolean }
  | { type: 'extracted' }
  /**
   * An endless run's hull crossed a supply line (SPEC §3.2, `sim/endless.ts`), at world x `x`. `line`
   * counts from the run's start (the first, at 500 m, is 1). What it gave: `rearmed` weapons and
   * bunkers took on ammo, `repaired` parts got integrity back (0: there was nothing to give). From
   * here the defenders are bought with `threat`, by `doctrine`.
   */
  | { type: 'supplyLine'; line: number; x: number; rearmed: number; repaired: number; threat: number; doctrine: DoctrineId }
  | { type: 'reactorCritical'; fuse: number }
  | { type: 'detonation'; x: number; y: number; radius: number; kills: number };
