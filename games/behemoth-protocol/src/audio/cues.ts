import { levelSpread, pitchSpread, Spacing } from '@html-games/sound';
import { ENEMIES } from '../content/enemies';
import type { ObstacleClass } from '../content/obstacles';
import { MATERIALS } from '../content/terrain';
import { TRAIN_CARS } from '../content/trainCars';
import { STEREO, TRAIN } from '../content/tuning';
import type { WeaponId } from '../content/weapons';
import { component, fraction, speedLimits, type BehemothState, type PlayerCommand } from '../sim/behemoth';
import type { SimEvent } from '../sim/events';
import { drivenCommand } from '../sim/scrambler';
import type { World } from '../sim/world';
import { damageLevel, type DamageLevel } from '../sim/damageLevel';
import { viewX } from '../viewTransform';

/**
 * What the battle sounds like (SPEC §11.4), worked out from sim events and state. Pure and free
 * of Web Audio, so it can be unit tested; `synth.ts` turns cues into sound.
 */

/** One-shot sounds. Each has a recipe in `synth.ts`; `size` scales it (caliber, blast radius, hit weight). */
export type SoundId =
  | 'cannon'
  | 'howitzer'
  | 'autocannon'
  | 'rotary'
  | 'machineGun'
  | 'rifle'
  | 'mortar'
  | 'missile'
  | 'rocket'
  | 'pulseLaser'
  | 'heavyLaser'
  | 'plasmaShot'
  | 'airburst'
  | 'explosion'
  | 'plasmaSplash'
  | 'splash'
  | 'impact'
  | 'pierce'
  | 'ricochet'
  | 'hullHit'
  | 'rifleHit'
  | 'vehicleKill'
  | 'crush'
  | 'wood'
  | 'collapse'
  | 'ram'
  | 'clank'
  | 'droneLost'
  | 'revive'
  | 'componentBlown'
  | 'immobilized'
  | 'alarm'
  | 'missileWarning'
  | 'incoming'
  | 'horn'
  | 'radio'
  | 'lockOn'
  | 'pickup'
  | 'emp'
  | 'railgun'
  | 'arc'
  | 'thunder'
  | 'trainWhistle'
  | 'raidWhistle'
  | 'derail'
  | 'trainBrakes'
  | 'couplings'
  | 'steam'
  | 'bfrLaunch'
  | 'bfrBlast'
  | 'monolithHorn'
  | 'klaxon'
  | 'monolithFall'
  | 'heavyRocket'
  | 'heavyInbound'
  | 'laserLock'
  | 'laserBeam'
  | 'scramble'
  | 'unscramble'
  | 'detonation';

/** Sustained sounds that keep going while their events keep coming, and fade once they stop. */
export type HoldId = 'beam' | 'scrape' | 'burn' | 'flame';

/**
 * What a train's whistle can say: the lengths of its blasts (s). The armored train's whistle
 * (`trainWhistle`) and an attack train's (`raidWhistle`) sound the same signals in their own voices.
 */
export const WHISTLE_SIGNALS = {
  /** Pulling out of the station: two long. */
  depart: [1.3, 2],
  /** On the run: a short and a long. */
  run: [0.45, 1.5],
  /** The old crossing call: two long, a short, a long. */
  crossing: [1.2, 1.2, 0.35, 1.8],
  /** One long blast: into a tunnel. */
  long: [2.4],
  /** Two short. */
  toot: [0.3, 0.3],
  /** An attack train coming up: two short and a long. */
  raid: [0.3, 0.3, 1.2],
  /** Something's on the line: a run of short blasts, the last held. */
  danger: [0.25, 0.25, 0.25, 0.25, 0.25, 0.9],
} satisfies Record<string, readonly number[]>;

export type WhistleSignal = keyof typeof WHISTLE_SIGNALS;

export interface Cue {
  sound: SoundId | HoldId;
  /** Scales the sound: roughly 0–1, more for the biggest blasts. */
  size: number;
  /** Where it happened (sim coordinates). Missing = on board the Behemoth (alarms, internal clanks). */
  x?: number;
  y?: number;
  /** Heard at least this loud however far off it is (a whistle carries). */
  carry?: number;
  /** A whistle's signal (`run` when it has none). */
  signal?: WhistleSignal;
}

export const HOLDS: ReadonlySet<string> = new Set<HoldId>(['beam', 'scrape', 'burn', 'flame']);

/**
 * Sounds the player must hear, whatever else is sounding: the cab's warnings (missing one costs the
 * fight) and the moments a battle turns on. With every voice taken, one of these is never refused and
 * never cut short for another sound (`Synth.play`).
 */
export const VITAL: ReadonlySet<SoundId> = new Set<SoundId>(['alarm', 'missileWarning', 'lockOn', 'incoming', 'heavyInbound', 'laserLock', 'radio', 'horn', 'componentBlown', 'immobilized', 'detonation', 'scramble', 'unscramble']);

/** Every weapon's report. A Record, so a new weapon doesn't compile until it has one. */
export const WEAPON_SOUNDS: Record<WeaponId, { sound: SoundId | HoldId; size: number }> = {
  heavyCannon: { sound: 'cannon', size: 0.8 },
  titanCannon: { sound: 'cannon', size: 1.1 },
  siegeHowitzer: { sound: 'howitzer', size: 1 },
  autocannon: { sound: 'autocannon', size: 0.6 },
  rotaryGun: { sound: 'rotary', size: 0.5 },
  flakCannon: { sound: 'autocannon', size: 0.9 },
  missileRack: { sound: 'missile', size: 0.6 },
  podMissiles: { sound: 'missile', size: 0.45 },
  bunkerBuster: { sound: 'missile', size: 1 },
  mortar: { sound: 'mortar', size: 0.7 },
  apGuns: { sound: 'machineGun', size: 0.3 },
  pdLaser: { sound: 'pulseLaser', size: 0.2 },
  pdGuns: { sound: 'machineGun', size: 0.25 },
  convoyPd: { sound: 'machineGun', size: 0.2 },
  walkerPdLaser: { sound: 'pulseLaser', size: 0.25 },
  // The combat drones' guns: a small laser's zip, a light gun's chatter.
  sentinelLaser: { sound: 'pulseLaser', size: 0.15 },
  hunterGun: { sound: 'machineGun', size: 0.25 },
  pulseLaser: { sound: 'pulseLaser', size: 0.45 },
  beamLaser: { sound: 'beam', size: 0.6 },
  heavyLaser: { sound: 'heavyLaser', size: 1 },
  plasmaThrower: { sound: 'plasmaShot', size: 0.7 },
  // Small motors in a quick ripple: lighter than the rack's.
  swarmPod: { sound: 'missile', size: 0.3 },
  empEmitter: { sound: 'emp', size: 1 },
  flamethrower: { sound: 'flame', size: 1 },
  railgun: { sound: 'railgun', size: 1 },
  coilgun: { sound: 'railgun', size: 0.45 },
  // A heavy motor lighting and roaring away upward.
  ballisticMissile: { sound: 'missile', size: 1.4 },
  erectorMissile: { sound: 'missile', size: 1.4 },
  // Provisional: the erector's, until the BFR's own launch and blast are built.
  bfr: { sound: 'missile', size: 1.4 },
  arcProjector: { sound: 'arc', size: 1 },
  teslaCoil: { sound: 'arc', size: 0.35 },
  rocketArtillery: { sound: 'rocket', size: 0.5 },
  thermobaric: { sound: 'mortar', size: 0.8 },
  lightTankGun: { sound: 'cannon', size: 0.3 },
  heavyTankGun: { sound: 'cannon', size: 0.55 },
  infantryRockets: { sound: 'rocket', size: 0.4 },
  // An infantry regiment's (SPEC §7.12): a crack of its own, thinned by its own gap (`MIN_GAP.rifle`), so a
  // line of sixteen is a crackle and not sixteen times one rifle; small, so at the voice cap it goes first.
  rifle: { sound: 'rifle', size: 0.3 },
  jumpRocket: { sound: 'rocket', size: 0.4 },
  launcherMissiles: { sound: 'missile', size: 0.5 },
  guidedMissile: { sound: 'missile', size: 0.7 },
  emplacementGun: { sound: 'cannon', size: 0.75 },
  bunkerRockets: { sound: 'rocket', size: 0.5 },
  towerGuns: { sound: 'autocannon', size: 0.4 },
  // A heavy laser tower fires no rounds (its beam is the `laserBeam` cue); this is what it would sound like.
  towerLaser: { sound: 'laserBeam', size: 1 },
  // A train's laser car: the tower's beam, the same (its rake's seconds size the cue).
  carLaser: { sound: 'laserBeam', size: 1 },
  hoverGun: { sound: 'autocannon', size: 0.3 },
  truckGun: { sound: 'autocannon', size: 0.35 },
  // Big guns well off: a deep boom per gun, the volley rippling along the battery.
  batteryShells: { sound: 'howitzer', size: 1 },
  siegeCannon: { sound: 'howitzer', size: 0.95 },
  siegeAutocannon: { sound: 'autocannon', size: 0.4 },
  apcAutocannon: { sound: 'autocannon', size: 0.4 },
  // The twin siege tank's barrels and the barrage tank's pod: the siege cannon's and the launcher's own.
  twinSiegeCannon: { sound: 'howitzer', size: 0.95 },
  barragePod: { sound: 'missile', size: 0.5 },
  // A sharp crack from the hedge, smaller than a tank's gun.
  hedgeGunShot: { sound: 'cannon', size: 0.45 },
  trapdoorRocket: { sound: 'rocket', size: 0.5 },
  walkerGuns: { sound: 'autocannon', size: 0.45 },
  // An armored train's guns (SPEC §T6, §T7). The railway gun: the deepest boom
  // on the field, usually from off screen (the shell's long whistle is the `barrage` cue).
  trainMissiles: { sound: 'missile', size: 0.5 },
  trainAutocannon: { sound: 'autocannon', size: 0.45 },
  trainFlamer: { sound: 'flame', size: 1 },
  // A car's projector: the engines' hold, a size down.
  scorcherFlamer: { sound: 'flame', size: 0.7 },
  trainHowitzer: { sound: 'howitzer', size: 0.8 },
  pitHowitzer: { sound: 'howitzer', size: 0.8 },
  trainRockets: { sound: 'rocket', size: 0.55 },
  troopRockets: { sound: 'rocket', size: 0.4 },
  railwayGunShell: { sound: 'howitzer', size: 1.5 },
  // The Monolith's deck guns, behind the hull: heavier than a field battery's.
  monolithShells: { sound: 'howitzer', size: 1.2 },
  // Its heavy rocket leaving the deck, far behind: a launch of its own.
  monolithRocket: { sound: 'heavyRocket', size: 1 },
};

const RAM_SIZE: Record<ObstacleClass, number> = { none: 0, soft: 0, trivial: 0, rubble: 0.3, light: 0.3, medium: 0.6, heavy: 1, trap: 0.45, immovable: 0.8, rock: 0.9 };

/**
 * A hit on the hull no heavier than this is a rifle round (0.35; no other round that strikes the hull is this light):
 * a small round's tick on the plate (`rifleHit`), not the frame ringing (`hullHit`), so a regiment's
 * hits are a patter, don't duck the music, and don't take the gap the heavy hits need.
 */
export const SMALL_ARMS = 0.5;

/** Blast radius (units) that counts as size 1. */
export const BLAST_UNIT = 30;

export interface CueContext {
  tileSize: number;
  /** Whether a point is in a river. */
  wet(x: number, y: number): boolean;
}

const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));

/** The sounds one sim event makes. Stateless; component alarms are `AlarmWatch`'s job. */
export function cuesFor(ev: SimEvent, ctx: CueContext): Cue[] {
  switch (ev.type) {
    case 'fire': {
      const s = WEAPON_SOUNDS[ev.weapon];
      // The Monolith's heavy rocket is heard leaving its deck however far behind that is.
      const out: Cue[] = [{ sound: s.sound, size: s.size, x: ev.x, y: ev.y, ...(s.sound === 'heavyRocket' && { carry: MONOLITH_SOUND.rocket }) }];
      // Incoming guided missiles: a lock tone in the cab.
      if (ev.owner === 'enemy' && s.sound === 'missile') out.push({ sound: 'missileWarning', size: 1 });
      return out;
    }
    case 'jammed':
      return [{ sound: 'radio', size: 0.35, x: ev.x, y: ev.y }];
    case 'intercept': {
      const s = WEAPON_SOUNDS[ev.weapon];
      const out: Cue[] = [{ sound: s.sound, size: s.size, x: ev.x0, y: ev.y0 }];
      if (ev.hit) out.push({ sound: 'airburst', size: 0.4, x: ev.x, y: ev.y });
      return out;
    }
    case 'explosion': {
      const size = clamp(ev.radius / BLAST_UNIT, 0.15, 1.5);
      const sound = ctx.wet(ev.x, ev.y) ? 'splash' : ev.plasma ? 'plasmaSplash' : 'explosion';
      // The BFR coming down: the biggest blast there is, with the long roll of its own on top.
      if (ev.huge) return [{ sound, size, x: ev.x, y: ev.y }, { sound: 'bfrBlast', size: 1, x: ev.x, y: ev.y }];
      return [{ sound, size, x: ev.x, y: ev.y }];
    }
    // The BFR's motor lit on its cradle: the whole launch, from the first crackle to the roar going off.
    case 'ignition':
      return [{ sound: 'bfrLaunch', size: 1, x: ev.x, y: ev.y }];
    case 'plasmaBurn':
      return [{ sound: 'burn', size: 1, x: ev.x, y: ev.y }];
    // An enemy flamethrower's stream on the hull: the armor searing.
    case 'hullBurn':
      return [{ sound: 'burn', size: 1, x: ev.x, y: ev.y }];
    // A masked car's side panels blown off: the charges' crack, the panels clanging down.
    case 'unmask':
      return [
        { sound: 'explosion', size: 0.3, x: ev.x, y: ev.y },
        { sound: 'clank', size: 1, x: ev.x, y: ev.y },
      ];
    // A bullet on armor: off the front it's a dark clank (now and then a round sings off); a flank
    // or rear hit is the `facingHit`'s pierce, so it adds nothing of its own.
    case 'impact':
      if (ev.armor === 'front') return [{ sound: 'ricochet', size: 0.5, x: ev.x, y: ev.y }];
      if (ev.armor) return [];
      return [{ sound: 'impact', size: 0.4, x: ev.x, y: ev.y }];
    case 'facingHit':
      return [{ sound: 'pierce', size: ev.facing === 'rear' ? 1 : 0.5, x: ev.x, y: ev.y }];
    case 'behemothHit':
      if (ev.damage <= SMALL_ARMS) return [{ sound: 'rifleHit', size: 1, x: ev.x, y: ev.y }];
      return [{ sound: 'hullHit', size: clamp(ev.damage / 20, 0.15, 1.5), x: ev.x, y: ev.y }];
    case 'trailerHit':
      return [{ sound: 'hullHit', size: clamp(ev.damage / 25, 0.1, 1.2), x: ev.x, y: ev.y }];
    case 'trailerLost':
      return ev.how === 'jettisoned' ? [{ sound: 'clank', size: 1 }] : [];
    case 'trailerBlast':
      return [{ sound: 'vehicleKill', size: 1.3, x: ev.x, y: ev.y }];
    case 'droneLost':
      return [{ sound: 'droneLost', size: 0.3, x: ev.x, y: ev.y }];
    case 'revived':
      return [{ sound: 'revive', size: 1 }];
    case 'reloaded':
      return [{ sound: 'clank', size: 0.4 }];
    // A unit the laser tower's beam killed goes up as any does (it is just no kill of the player's).
    case 'enemyBurned':
    case 'enemyDestroyed': {
      const def = ENEMIES[ev.enemy];
      // Infantry make no fireball; whatever got them already made its noise.
      if (def.mobility === 'foot') return [];
      const out: Cue[] = [];
      if (ev.cause === 'crushed') out.push({ sound: 'crush', size: def.hp > 40 ? 1 : 0.7, x: ev.x, y: ev.y });
      out.push({ sound: 'vehicleKill', size: ev.cause === 'crushed' ? 0.45 : def.hp > 40 ? 0.85 : 0.65, x: ev.x, y: ev.y });
      // A train's engine: its boiler lets go.
      if (ev.enemy === TRAIN_CARS.engine.enemy) out.push({ sound: 'steam', size: 1, x: ev.x, y: ev.y });
      if (ctx.wet(ev.x, ev.y)) out.push({ sound: 'splash', size: 0.6, x: ev.x, y: ev.y });
      return out;
    }
    case 'tileChanged': {
      const debris = MATERIALS[ev.mat].debris;
      const x = (ev.col + 0.5) * ctx.tileSize;
      const y = (ev.row + 0.5) * ctx.tileSize;
      if (debris === 'wood') return [{ sound: 'wood', size: ev.state === 'destroyed' ? 0.5 : 1, x, y }];
      if (debris && debris !== 'ice' && (ev.state === 'destroyed' || ev.state === 'flattened')) {
        return [{ sound: 'collapse', size: debris === 'rock' ? 0.7 : 1, x, y }];
      }
      if (debris === 'ice' && ev.state === 'destroyed') return [{ sound: 'splash', size: 0.4, x, y }];
      return [];
    }
    case 'bridgeCollapse': {
      const k = MATERIALS[ev.mat].bearing?.quiet ? 0.45 : 1;
      const collapse: Cue = { sound: 'collapse', size: 1.4 * k, x: ev.x, y: ev.y };
      // A span that fell onto dry or frozen ground makes no splash.
      return ev.dry ? [collapse] : [collapse, { sound: 'splash', size: 1.2 * k, x: ev.x, y: ev.y }];
    }
    case 'collision': {
      const size = RAM_SIZE[ev.obstacle];
      return size > 0 ? [{ sound: 'ram', size, x: ev.x, y: ev.y }] : [];
    }
    case 'scrape':
      return [{ sound: 'scrape', size: 1, x: ev.x, y: ev.y }];
    case 'componentDestroyed':
      return [{ sound: 'componentBlown', size: 1 }];
    // The magazine going up inside the hull: a blast and a string of rounds cooking off. Vented,
    // it's a roar out of the deck.
    case 'cookOff':
      return ev.vented
        ? [{ sound: 'explosion', size: 1 }, { sound: 'vehicleKill', size: 0.7 }]
        : [{ sound: 'vehicleKill', size: 1.4 }, { sound: 'explosion', size: 1.2 }];
    case 'immobilized':
      return [{ sound: 'immobilized', size: 1 }];
    case 'wave':
      return [{ sound: 'horn', size: 1 }];
    // A battery's volley on its way: the shells' whistle over the target zone, ending as they land.
    // Lightning: a faint crackle building where it's about to strike, then the strike's crack and thunder.
    case 'lightningMark':
      return [{ sound: 'arc', size: 0.15, x: ev.x, y: ev.y }];
    case 'lightning': {
      const at = ev.points[0]!;
      return [
        { sound: 'arc', size: 1.4, x: at.x, y: at.y },
        { sound: 'thunder', size: 1, x: at.x, y: at.y },
      ];
    }
    // A heavy laser tower's targeting laser on the hull's path (SPEC §7.11): the cab's sensors
    // catch it and whine up to the beam (`size` = seconds to it). Its beam: heard where it strikes.
    case 'laserLane':
      return [{ sound: 'laserLock', size: ev.time }];
    case 'laserBeam':
      return [{ sound: 'laserBeam', size: ev.time, x: ev.sx, y: ev.sy }];
    case 'barrage':
      // A heavy rocket's mark: its own howl coming down in place of a shell's whistle, and the lock
      // tone in the cab, as for anything guided at the hull.
      if (ev.heavy) return [{ sound: 'heavyInbound', size: ev.flight, x: ev.x, y: ev.y }, { sound: 'missileWarning', size: 1 }];
      return [{ sound: 'incoming', size: ev.flight, x: ev.x, y: ev.y }];
    // The alert clock's reinforcements: the same siren, further off (it comes every 15-30 s).
    case 'alert':
      return [{ sound: 'horn', size: 0.6 }];
    // The brake's count full (SPEC §7.14): a tank coming from behind, called on the radio with its banner, as a sighting is.
    case 'chaserWarning':
      return [{ sound: 'radio', size: 1 }];
    case 'extracted':
      return [{ sound: 'radio', size: 1 }];
    // An endless run's supply line crossed (SPEC §3.2): the call on the radio, and the racks taking on ammo.
    case 'supplyLine':
      return [
        { sound: 'radio', size: 1 },
        { sound: 'clank', size: 0.6 },
      ];
    // A mini-boss in view: the call over the radio.
    // A trapdoor lid lifting: a dull thump in the sand.
    case 'lidOpen':
      return [{ sound: 'clank', size: 0.35, x: ev.x, y: ev.y }];
    // Slammed shut at fire coming its way: a sharper thump.
    case 'lidDuck':
      return [{ sound: 'clank', size: 0.5, x: ev.x, y: ev.y }];
    // A bomb truck starting its run: the same alarm as a reactor on its fuse, from the truck.
    case 'charge':
      return [{ sound: 'alarm', size: 0.5, x: ev.x, y: ev.y }];
    case 'sighted':
      return [{ sound: 'radio', size: 1 }];
    // Sappers (SPEC §7.5): grapples on the hull's side; boots on the deck and the call on the radio;
    // the alarm in the cab once a charge is set; its blast on the hull where it sat (a part lost to it
    // is `componentDestroyed`'s, as any loss is); and the call when the battle's first is laid ahead.
    case 'sapperClimb':
      return [{ sound: 'clank', size: 0.4, x: ev.x, y: ev.y }];
    case 'boarded':
      return [
        { sound: 'radio', size: 1 },
        { sound: 'clank', size: 0.6 },
      ];
    case 'chargeSet':
      return [{ sound: 'alarm', size: 0.6 }];
    case 'chargeBlast':
      return [
        { sound: 'explosion', size: 0.8, x: ev.x, y: ev.y },
        { sound: 'hullHit', size: 1.2, x: ev.x, y: ev.y },
      ];
    // Only the battle's first charge laid ahead is called (SPEC §7.5); the rest show by their mark.
    case 'chargeLaid':
      return ev.first ? [{ sound: 'radio', size: 1 }] : [];
    // Jump troops (SPEC §7.7): the jets' burst going up (a small motor's light and roar, as long as
    // the leap's first part), and the armor coming down on the ground (a dull metal thump).
    case 'jumpTakeOff':
      return [{ sound: 'missile', size: 0.2, x: ev.x, y: ev.y }];
    case 'jumpLand':
      return [{ sound: 'clank', size: 0.5, x: ev.x, y: ev.y }];
    // An APC (SPEC §7.10): its rear ramp coming down, a heavy metal clank where it stopped.
    case 'apcDrop':
      return [{ sound: 'clank', size: 0.9, x: ev.x, y: ev.y }];
    // A command jeep destroyed (SPEC §7.13): the radio says so, in the cab (its wreck is `enemyDestroyed`'s).
    case 'commandLost':
      return [{ sound: 'radio', size: 1 }];
    // A mobile radar (SPEC §7.8): the battle's first track is called on the radio, in the cab; a
    // radar taking one later is seen by its trace, not heard.
    case 'radarTrack':
      return ev.first ? [{ sound: 'radio', size: 1 }] : [];
    // A scrambler (SPEC §7.15): the battle's first lock being taken is called on the radio, in the
    // cab, as the radar's first track is; a later one is seen by its line. The controls switched: a
    // quick falling warble in the cab; given back: the same, rising.
    case 'scramblerLocking':
      return ev.first ? [{ sound: 'radio', size: 1 }] : [];
    case 'scramblerSwitch':
      return [{ sound: 'scramble', size: 1 }];
    case 'scramblerRelease':
      return [{ sound: 'unscramble', size: 1 }];
    // A mobile command post pulling out (SPEC §7.9): the battle's own is called on the radio, in the
    // cab, and its heavy treads clank into motion where it stood.
    case 'postRunning':
      return [...(ev.objective ? [{ sound: 'radio' as const, size: 1 }] : []), { sound: 'clank', size: 0.8, x: ev.x, y: ev.y }];
    // An armored train (SPEC §7.3): the radio calls it out, and it whistles as it pulls out of its
    // station. Stopped for good, its brakes squeal it to a stand (not off the rails: that's the pile).
    case 'trainStart':
      return [
        { sound: 'radio', size: 1 },
        { sound: 'trainWhistle', size: 1, x: ev.x, y: ev.y, carry: 0.5, signal: 'depart' },
      ];
    case 'trainStopped':
      return ev.derailed ? [{ sound: 'radio', size: 1 }] : [{ sound: 'radio', size: 1 }, { sound: 'trainBrakes', size: 1, x: ev.x, y: ev.y, carry: 0.35 }];
    // A vehicle blown off the rails, and each one that piles into it: steel shrieking, the crash.
    case 'trainBroken':
      return [{ sound: 'derail', size: ev.behind > 0 ? 1 : 0.7, x: ev.x, y: ev.y }];
    case 'trainDerail':
      return ev.sunk ? [{ sound: 'derail', size: 0.6, x: ev.x, y: ev.y }, { sound: 'splash', size: 1.1, x: ev.x, y: ev.y }] : [{ sound: 'derail', size: 0.85, x: ev.x, y: ev.y }];
    // An attack train coming up from behind whistles, in its own shriller voice; the radio calls it,
    // and the end of a Gauntlet.
    case 'trainRaid':
      return [
        { sound: 'radio', size: 1 },
        { sound: 'raidWhistle', size: 0.8, x: ev.x, y: ev.y, carry: 0.45, signal: 'raid' },
      ];
    // Going into a crossover's tunnel: one long blast.
    case 'trainTunnel':
      return [{ sound: ev.raid ? 'raidWhistle' : 'trainWhistle', size: 0.8, x: ev.x, y: ev.y, carry: 0.4, signal: 'long' }];
    case 'raidsOver':
      return [{ sound: 'radio', size: 1 }];
    // An oil slick catching: a whoomp of fire.
    case 'oilIgnite':
      return [{ sound: 'explosion', size: 0.35, x: ev.x, y: ev.y }];
    // A shot stopped on a shield car's plate: it rings and sings off.
    case 'shieldBlock':
      return [{ sound: 'ricochet', size: 0.9, x: ev.x, y: ev.y }];
    // Cars abandoned behind a wreck: their buffers run in as they stand, and they sound the alarm.
    case 'trainAbandoned':
      return [
        { sound: 'alarm', size: 0.8, x: ev.x, y: ev.y },
        { sound: 'couplings', size: clamp(ev.cars / 8, 0.3, 1), x: ev.x, y: ev.y },
      ];
    // The train running into the hull: the heaviest ram there is, and the slack running in down its
    // length. (An engine going up against it is the blast's own sound, and the kill's; its whistle
    // shrieked the danger signal as it bore down, `TrainSound.danger`.) An engine through a wreck on
    // its track: steel shrieking, and the crash. A flinger's throw: a dull thunk.
    case 'trainStrike':
      return [
        { sound: 'ram', size: 1.5, x: ev.x, y: ev.y },
        { sound: 'couplings', size: 0.7, x: ev.x, y: ev.y },
      ];
    case 'trainPlow':
      return [{ sound: 'derail', size: 0.7, x: ev.x, y: ev.y }];
    case 'mineFlung':
      return [{ sound: 'mortar', size: 0.3, x: ev.x0, y: ev.y0 }];
    // A heavy weapons team painting the hull: the cab's lock warning, from the team's side.
    case 'lockOn':
      return [{ sound: 'lockOn', size: 1, x: ev.x, y: ev.y }];
    case 'monolithDestroyed':
      return [{ sound: 'monolithFall', size: 1, x: ev.x, y: ev.y, carry: MONOLITH_SOUND.fall }];
    case 'detonation':
      return [{ sound: 'detonation', size: 2, x: ev.x, y: ev.y }];
    default:
      return [];
  }
}

/**
 * Sounds an alarm (SPEC §11.4) the moment a component goes critical. Tracks each component's
 * damage level, so it sounds once per crossing, not on every hit after.
 */
export class AlarmWatch {
  private readonly levels = new Map<string, DamageLevel>();

  check(b: BehemothState, id: string): Cue | null {
    const integrity = component(b, id);
    if (!integrity) return null;
    const level = damageLevel(fraction(integrity));
    const prev = this.levels.get(id) ?? 'ok';
    this.levels.set(id, level);
    if (level !== 'critical' || prev === 'critical' || prev === 'destroyed') return null;
    return { sound: 'alarm', size: id === 'reactor' ? 1 : 0.6 };
  }
}

/** Hearing from the cab: full volume up close, falling off with distance. Left and right are `STEREO`'s (tuning.ts). */
export const HEARING = {
  /** Within this distance a sound plays at full volume. */
  near: 40,
  /** Falloff: gain = ref / (ref + distance past `near`). */
  ref: 160,
  /** Quieter than this isn't worth playing. */
  cutoff: 0.06,
};

/** Who's listening: the Behemoth, and (for panning by screen side) the sim y at the middle of the screen. */
export interface Listener {
  x: number;
  y: number;
  /** Missing: sounds pan by their side of the Behemoth, whatever `STEREO.screen` says. */
  center?: number;
}

export interface Placement {
  gain: number;
  /** -1 left to +1 right, on screen. */
  pan: number;
  distance: number;
}

/**
 * Where a cue sits for the listener: how loud by its distance from the Behemoth, and how far left
 * or right by its side of the screen's middle, of the Behemoth, or of a point between (`STEREO`).
 */
export function place(listener: Listener, cue: Pick<Cue, 'x' | 'y' | 'carry'>): Placement {
  if (cue.x === undefined || cue.y === undefined) return { gain: 1, pan: 0, distance: 0 };
  const distance = Math.hypot(cue.x - listener.x, cue.y - listener.y);
  const gain = Math.max(cue.carry ?? 0, distance <= HEARING.near ? 1 : HEARING.ref / (HEARING.ref + distance - HEARING.near));
  const own = viewX(listener.x, listener.y);
  const middle = listener.center === undefined ? own : own + (viewX(listener.x, listener.center) - own) * STEREO.screen;
  const side = viewX(cue.x, cue.y) - middle;
  return { gain, pan: clamp(side / STEREO.span, -1, 1) * STEREO.pan, distance };
}

/**
 * Minimum seconds between two starts of the same sound, so a rotary gun's stream or a chain of
 * blasts doesn't stack into mush (and doesn't swamp the audio thread).
 */
export const MIN_GAP: Record<SoundId, number> = {
  cannon: 0.04,
  howitzer: 0.04,
  autocannon: 0.04,
  rotary: 0.03,
  machineGun: 0.03,
  // A line of rifles is heard as at most eight cracks a second, each from its own rifleman, however many
  // fire: about half a full regiment's rounds (7.7 a second; 9.7 commanded), all of a lone rifleman's.
  // So what is heard grows far less than the rifles firing: a full line is about nine times one rifleman's cracks, not sixteen.
  rifle: 0.12,
  mortar: 0.05,
  missile: 0.06,
  rocket: 0.06,
  pulseLaser: 0.04,
  heavyLaser: 0.1,
  plasmaShot: 0.08,
  airburst: 0.05,
  explosion: 0.05,
  plasmaSplash: 0.08,
  splash: 0.08,
  impact: 0.04,
  pierce: 0.06,
  ricochet: 0.05,
  hullHit: 0.05,
  rifleHit: 0.1,
  vehicleKill: 0.08,
  crush: 0.1,
  wood: 0.07,
  collapse: 0.15,
  ram: 0.15,
  clank: 0.1,
  droneLost: 0.1,
  revive: 1,
  componentBlown: 0.15,
  immobilized: 1,
  alarm: 1.2,
  missileWarning: 1.2,
  incoming: 0.3,
  horn: 2,
  radio: 1,
  lockOn: 0.5,
  pickup: 0.05,
  emp: 0.2,
  railgun: 0.1,
  arc: 0.08,
  thunder: 0.5,
  // A whistle's signal runs for seconds: the next one waits for it.
  trainWhistle: 4,
  raidWhistle: 3,
  // A pileup is a run of crashes, not one.
  derail: 0.16,
  trainBrakes: 3,
  couplings: 1.5,
  steam: 0.5,
  bfrLaunch: 1,
  bfrBlast: 1,
  // Its prow can slip in and out of the frame's foot: one blast says it is back.
  monolithHorn: 10,
  klaxon: 4,
  monolithFall: 1,
  heavyRocket: 2,
  heavyInbound: 2,
  // One a lane: two towers laying at once are two warnings.
  laserLock: 0.3,
  laserBeam: 0.3,
  // The controls can't switch again sooner than a scrambler's warning (1.5 s).
  scramble: 1,
  unscramble: 1,
  detonation: 1,
};

/**
 * Random pitch spread per sound, in semitones either way. Each play picks one factor that shifts
 * the whole sound (every oscillator, filter, and noise rate), so repeats never sound identical,
 * the way no two real shots or hits do. Cab alarms stay fixed so they're always recognizable.
 */
export const PITCH_SPREAD: Record<SoundId, number> = {
  cannon: 1,
  howitzer: 1,
  autocannon: 1.2,
  // A gun's rounds are alike: only a little, or a burst sounds like several guns.
  rotary: 0.6,
  machineGun: 0.7,
  // Many rifles, each its own: as much as a blast's.
  rifle: 1.2,
  mortar: 1.2,
  missile: 1.5,
  rocket: 1.5,
  pulseLaser: 1.5,
  heavyLaser: 0.8,
  plasmaShot: 1.2,
  airburst: 1.5,
  explosion: 1.2,
  plasmaSplash: 1.2,
  splash: 1.5,
  impact: 2,
  pierce: 1.5,
  ricochet: 2,
  hullHit: 1.8,
  rifleHit: 2,
  vehicleKill: 1.2,
  crush: 1.5,
  wood: 2,
  collapse: 1.2,
  ram: 1.5,
  clank: 1.5,
  droneLost: 1.5,
  revive: 0.5,
  componentBlown: 1,
  immobilized: 0.5,
  alarm: 0,
  missileWarning: 0,
  incoming: 1,
  horn: 0.4,
  radio: 0,
  lockOn: 0,
  pickup: 1.5,
  emp: 1.5,
  railgun: 1,
  arc: 2,
  thunder: 1.5,
  trainWhistle: 0.3,
  raidWhistle: 0.6,
  derail: 1.5,
  trainBrakes: 0.8,
  couplings: 1.5,
  steam: 1,
  bfrLaunch: 0.8,
  bfrBlast: 0.6,
  monolithHorn: 0.2,
  klaxon: 0.2,
  monolithFall: 0.5,
  heavyRocket: 0.8,
  // A warning: near enough fixed to be known at once.
  heavyInbound: 0.3,
  laserLock: 0,
  laserBeam: 0.8,
  scramble: 0,
  unscramble: 0,
  detonation: 0.6,
};

/** Spread of a sound's random level change, as a fraction either way (about ±1.5 dB). */
export const LEVEL_SPREAD = 0.18;

/**
 * The pitch factor for one play of a sound, from a uniform random number in [0, 1). Uniform
 * in semitones, so up and down shifts are equally likely to the ear.
 */
export function pitchFactor(sound: SoundId, r: number): number {
  return pitchSpread(r, PITCH_SPREAD[sound]);
}

/** The level factor for one play, from a uniform random number in [0, 1). Fixed for alarms. */
export function levelFactor(sound: SoundId, r: number): number {
  return PITCH_SPREAD[sound] === 0 ? 1 : levelSpread(r, LEVEL_SPREAD);
}

/** The least time between two wave horns in a last stand (s): late on, the waves come closer together than a horn can be told from the last. */
export const WAVE_HORN_GAP = 6;

/**
 * Whether a last-stand wave sounds its horn. The waves come faster and faster (`waveInterval`), down to
 * every few seconds, and a horn on each would be one long horn (and hold the music down under it): so a
 * wave that brought nothing is silent, and so is one within `WAVE_HORN_GAP` of the last horn.
 */
export class WaveHorn {
  private readonly spacing = new Spacing({ wave: WAVE_HORN_GAP });

  sounds(units: number, time: number): boolean {
    return units > 0 && this.spacing.allow('wave', time);
  }
}

/** Rate-limits one-shots by `MIN_GAP`, preferring the loudest when a frame brings several. */
export class CueLimiter {
  private readonly spacing = new Spacing(MIN_GAP);

  /** The cues worth playing now, loudest first. */
  filter<T extends { cue: Cue; at: Placement }>(items: T[], now: number): T[] {
    const out: T[] = [];
    for (const item of [...items].sort((a, b) => b.at.gain * b.cue.size - a.at.gain * a.cue.size)) {
      const sound = item.cue.sound;
      if (HOLDS.has(sound)) {
        out.push(item);
        continue;
      }
      if (item.at.gain * Math.min(1, item.cue.size + 0.5) < HEARING.cutoff) continue;
      if (!this.spacing.allow(sound as SoundId, now)) continue;
      out.push(item);
    }
    return out;
  }
}

/** What the drive sounds like this frame. */
export interface EngineState {
  /** Ground speed as a fraction of the chassis's undamaged top speed. */
  speed: number;
  /** How hard the engine works: 0 coasting down, ~0.5 holding cruise, 1 flat out. */
  load: number;
  /** 0 healthy treads to 1 wrecked: they clatter unevenly. */
  treadWear: number;
  running: boolean;
}

/** `cmd`: the command given; the engine follows what the hull was told (`drivenCommand`), so while a scrambler holds the controls it pulls with the hull, not the key. */
export function engineState(w: World, given: PlayerCommand): EngineState {
  const b = w.behemoth;
  const cmd = drivenCommand(w, given);
  const top = b.chassis.speed.top;
  const limits = speedLimits(b);
  const running = !b.destroyed && !b.immobilized;
  // Below the speed the throttle asks for, the engine pulls hard; above it, it eases off.
  const target = cmd.throttle > 0 ? limits.top : cmd.throttle < 0 ? limits.min : limits.cruise;
  const behind = target > 0 ? clamp((target - b.vx) / target, -1, 1) : 0;
  const base = cmd.throttle > 0 ? 0.8 : cmd.throttle < 0 ? 0.2 : 0.45;
  return {
    speed: top > 0 ? clamp(b.vx / top, 0, 1.2) : 0,
    load: running ? clamp(base + behind * 0.6, 0, 1) : 0,
    treadWear: 1 - fraction(b.treads),
    running,
  };
}

/** What the reactor sounds like this frame. */
export interface ReactorState {
  /** 0 empty capacitor to 1 full. */
  charge: number;
  /** 0 healthy to 1 wrecked: the hum flutters. */
  damage: number;
  /** 0 stable, rising to 1 as the fuse burns down. */
  meltdown: number;
}

export function reactorState(b: BehemothState, fuseStart: number | null): ReactorState {
  const meltdown = b.reactorFuse !== null && fuseStart ? clamp(1 - b.reactorFuse / fuseStart, 0, 1) : 0;
  return {
    charge: b.power.max > 0 ? clamp(b.power.stored / b.power.max, 0, 1) : 0,
    damage: 1 - fraction(b.reactor),
    meltdown: b.reactorFuse !== null ? Math.max(meltdown, 0.05) : 0,
  };
}

/**
 * What the battle's trains sound like this frame (SPEC §7.3): wheels on the rails, heard from the
 * nearest vehicle still rolling, and an engine at work, heard from the nearest one still pulling.
 */
export interface TrainSound {
  /** How fast the nearest rolling vehicle is going, as a share of the train's full pace (0: nothing's rolling). */
  roll: number;
  rolling: Placement;
  /** How hard the nearest pulling engine is working, 0–1 (0: none is). */
  work: number;
  engine: Placement;
  /** The armored train's front engine still pulling, above ground: where its whistle sounds from. */
  lead: { x: number; y: number } | null;
  /** The nearest attack train's engine still pulling, above ground: where theirs does. */
  raider: { x: number; y: number } | null;
  /** An engine bearing down on the Behemoth on its own track (`DANGER`): it shrieks the danger signal. `raid`: an attack train's. */
  danger: { x: number; y: number; raid: boolean } | null;
}

const SILENT: Placement = { gain: 0, pan: 0, distance: 0 };

/** An engine sounds the danger signal once its nose is within `ahead` units behind a hull that's standing in its track and that it's gaining on. */
export const DANGER = { ahead: 220 };

/** In a crossover's tunnel a train is a dull rumble: this share of its level, and as dull as if this much further off. */
export const TUNNEL_SOUND = { gain: 0.45, muffle: 500 };

export function trainSound(w: World, listener: Listener): TrainSound | null {
  const tr = w.train;
  if (!tr) return null;
  const full = TRAIN.pace * tr.top;
  const out: TrainSound = { roll: 0, rolling: SILENT, work: 0, engine: SILENT, lead: null, raider: null, danger: null };
  const b = w.behemoth;
  let nearest = Infinity;
  let nearestEngine = Infinity;
  let nearestRaider = Infinity;
  for (const p of tr.pieces) {
    if (p.speed <= 0 || full <= 0) continue;
    const pace = clamp(p.speed / full, 0, 1.2);
    for (let i = p.first; i <= p.last; i++) {
      const v = tr.vehicles[i]!;
      if (v.state !== 'coupled') continue;
      const under = w.terrain.underground(v.x);
      const at = place(listener, v);
      if (under) {
        at.gain *= TUNNEL_SOUND.gain;
        at.distance += TUNNEL_SOUND.muffle;
      }
      // Under ground counts as further off: the cars still in the open are what's heard.
      const d = at.distance;
      if (d < nearest) {
        nearest = d;
        out.roll = pace;
        out.rolling = at;
      }
      if (p.state !== 'running' || !v.alive || !v.car.engine) continue;
      if (d < nearestEngine) {
        nearestEngine = d;
        // It never idles while it's pulling a train.
        out.work = Math.max(0.3, Math.min(1, pace));
        out.engine = at;
      }
      if (under) continue;
      // At the head of its train, with the hull on the rails ahead of it.
      const gap = b.x - b.chassis.length / 2 - (v.x + v.car.length / 2);
      const onTrack = Math.abs(b.y - w.terrain.trackY(b.x, p.track)) < (b.chassis.width + v.car.width) / 2;
      if (i === p.first && !b.destroyed && gap > 0 && gap < DANGER.ahead && onTrack && p.speed > b.vx) out.danger ??= { x: v.x, y: v.y, raid: p.raid };
      if (!p.raid) out.lead ??= { x: v.x, y: v.y };
      else if (d < nearestRaider) {
        nearestRaider = d;
        out.raider = { x: v.x, y: v.y };
      }
    }
  }
  return out;
}

/**
 * What a Pursuit's Monolith sounds like this frame (`MonolithLoop` in synth.ts, `MonolithWatch`
 * below): the ground under it, its treads, and its engines, heard from the point of its prow
 * straight behind the listener (it is as wide as the field, so it has no side).
 */
export interface MonolithSound {
  x: number;
  y: number;
  /** Never quieter than `MONOLITH_SOUND.carry`: it is too big to go unheard, however long the lead. */
  at: Placement;
  /** Its teeth are in the hull or its trailer. */
  grind: boolean;
  /** Its prow is in the frame or close under its foot. */
  near: boolean;
  /** A bay's doors are open. */
  bays: boolean;
}

/** How loud the Monolith is heard at least, whatever the lead: its rumble, its horn, its bays' klaxon, its fall, and its heavy rocket's launch. */
export const MONOLITH_SOUND = { carry: 0.12, horn: 0.5, klaxon: 0.35, fall: 0.6, rocket: 0.4 };

/** Null with no Monolith, and once it has destroyed itself (its loop fades out). */
export function monolithSound(w: World, listener: Listener): MonolithSound | null {
  const m = w.monolith;
  if (!m?.alive) return null;
  const at = place(listener, { x: m.x, y: listener.y, carry: MONOLITH_SOUND.carry });
  return { x: m.x, y: listener.y, at: { ...at, pan: 0 }, grind: m.caught, near: m.near, bays: m.doors[0] > 0 || m.doors[1] > 0 };
}

/**
 * The Monolith's signals: its horn as its prow comes into the frame (the battle's opening
 * included), and a klaxon as its bays open. Each sounds once, as that begins.
 */
export class MonolithWatch {
  private near = false;
  private bays = false;

  check(m: MonolithSound | null): Cue[] {
    const out: Cue[] = [];
    if (m?.near && !this.near) out.push({ sound: 'monolithHorn', size: 1, x: m.x, y: m.y, carry: MONOLITH_SOUND.horn });
    if (m?.bays && !this.bays) out.push({ sound: 'klaxon', size: 1, x: m.x, y: m.y, carry: MONOLITH_SOUND.klaxon });
    this.near = !!m?.near;
    this.bays = !!m?.bays;
    return out;
  }
}

/**
 * How often an engine whistles on the run (s, at random between the two), which signals it picks
 * from (one named twice comes up twice as often), and how loud it's heard at least. `main`: the
 * armored train's lead engine, often far ahead. `raid`: the nearest attack train's, as it passes.
 */
export const WHISTLE_RUN = {
  main: { sound: 'trainWhistle', every: [16, 30], signals: ['run', 'run', 'crossing', 'toot', 'long'], carry: 0.35 },
  raid: { sound: 'raidWhistle', every: [8, 14], signals: ['toot', 'toot', 'run', 'raid'], carry: 0.3 },
} as const satisfies Record<string, { sound: SoundId; every: readonly [number, number]; signals: readonly WhistleSignal[]; carry: number }>;

/** Times one train's whistles on the run. It starts counting when an engine is there to sound it, and stops when none is. */
export class WhistleClock {
  private at: number | null = null;

  constructor(private readonly run: (typeof WHISTLE_RUN)[keyof typeof WHISTLE_RUN]) {}

  /**
   * The whistle to sound now, if one's due. `time`: the battle's clock. `from`: the engine (null:
   * none is pulling). `random`: uniform in [0, 1), drawn for the wait and for the signal.
   */
  tick(time: number, from: { x: number; y: number } | null, random: () => number): Cue | null {
    if (!from) {
      this.at = null;
      return null;
    }
    const due = this.at !== null && time >= this.at;
    const [lo, hi] = this.run.every;
    if (this.at === null || due) this.at = time + lo + random() * (hi - lo);
    if (!due) return null;
    const signals = this.run.signals;
    const signal = signals[Math.min(signals.length - 1, Math.floor(random() * signals.length))]!;
    return { sound: this.run.sound, size: 0.6, x: from.x, y: from.y, carry: this.run.carry, signal };
  }
}
