/**
 * Game-wide tuning knobs in one place. Per-unit data stays in its own table (`CHASSIS`, `WEAPONS`,
 * `ENEMIES`, `MATERIALS`, `OBSTACLE_CLASSES`, `ADDONS`, `TRAILER_MODULES`, depot stock), and so do
 * a chassis' own speeds and steering. Type-only imports, so any module can import this without
 * cycles.
 */
import type { GuardDef, StalkerDef } from './behaviors';
import type { BiomeId } from './biomes';
import type { DoctrineId } from './doctrines';
import type { EnemyId, WaveSide } from './enemies';
import type { ArmorKind } from './upgrades';
import type { DamageKind, WeaponCategory } from './weapons';

// ── Movement ────────────────────────────────────────────────────────────────────────────────────

/** The Behemoth's drive, beyond what each chassis sets (SPEC §4.2). */
export const MOVEMENT = {
  /** Damaged or overloaded treads accelerate more weakly, but never below this share, so recovery never stalls. */
  accelFloor: 0.25,
  /**
   * Share of the room to the field edge the steering plans to stop in: the target shrinks as the
   * hull closes in and the eased acceleration lags it, so it plans short.
   */
  edgeMargin: 0.6,
  /** Traction never falls below this share, however much of the ground box is on ice (SPEC §4.6). */
  minGrip: 0.15,
};

/**
 * Mass against tread capacity (SPEC §5.3). Speeds, acceleration, and lateral speed scale with the
 * load ratio (installed mass ÷ capacity): gently up to capacity, steeply beyond it, easing off
 * toward a floor it never goes below (`massScale` in sim/behemoth.ts).
 */
export const MASS = {
  /** Speed gained per unit of spare capacity: an empty Behemoth is 15% faster than at its rating. */
  underload: 0.15,
  /**
   * How fast speed falls just past capacity, per unit of overload (2 = the first few percent over
   * cost about twice that in speed). The fall is a curve, not a line (user's call, Nov 2026): each
   * further ton costs less than the one before, and the speed settles toward `floor` instead of
   * heading for zero. With 2 and a floor of 0.4: 10% over is 17% slower, 30% over 38%, 60% over
   * 52%, and nothing is ever more than 60% slower.
   */
  overload: 2,
  /** Share of a trailer's mass (frame and modules) the treads feel: it rolls on its own. */
  towed: 0.5,
  /**
   * The minimum: however overloaded, it keeps more than this share of its rated speeds (tread wear
   * still multiplies it, `DEGRADE.treadSpeedFloor`).
   */
  floor: 0.4,
};

/** Fording (SPEC §4.5): how water holds the Behemoth back. */
export const WADING = {
  /**
   * Share of the footprint in a water material at which its speed cap applies in full; below
   * that the cap blends in, so the hull slows as it noses in rather than all at once.
   */
  fullAt: 0.35,
  /** Deceleration (units/s²) while the hull is over its water speed cap. */
  drag: 45,
  /**
   * With the amphibious kit (SPEC §5.5, §15 "The amphibious kit (Dec 26)"): how far up from the
   * speed water holds the hull to it goes toward the next one, in deep water from minimum toward
   * cruise and in shallow water from cruise toward top. 0 is no help, 1 the next speed in full.
   */
  amphib: 0.5,
};

/** Glancing off immovable terrain (SPEC §4.2): the Behemoth slides along it but keeps moving. */
export const DEFLECT = {
  /**
   * Sideways shove while held against a rock face: this multiple of forward speed, but at least
   * `minSlideSpeed` (units/s), so even a slow Behemoth clears the face quickly.
   */
  slideSpeedScale: 1.4,
  minSlideSpeed: 50,
  /** Armor scraped off the contact side per second at cruise speed; overflow strains the treads. */
  scrapePerSec: 4,
  /** Seconds between spark events while scraping. */
  sparkInterval: 0.1,
};

/** Ramming and crushing (SPEC §4.2). Per-obstacle damage and speed dips are in `OBSTACLE_CLASSES`. */
export const RAM = {
  /** Ram gear never quite makes collisions free: its rating is capped here. */
  max: 0.9,
  /** Share of an obstacle's speed dip that full ram gear cancels. */
  speedDipCut: 0.6,
  /** An enemy is crushed once the hull overlaps this share of its radius. */
  crushRadius: 0.6,
  /**
   * Units too big to crush (`EnemyDef.ramDamage`): full ram gear adds this share again to the
   * damage a ram deals; a rammed unit is shoved aside at `shove` units/s and can't be rammed
   * again for `again` seconds (it's still sliding off the prow).
   */
  gearDamage: 1,
  shove: 120,
  again: 0.8,
  /**
   * The Breaker on buildings (SPEC §4.2, §15 "The Breaker on buildings (Dec 22)"): while the blade
   * holds, a building's ram costs this share less, and the blade takes all of it, the tread strain
   * included. `materials` are the tiles that count as buildings.
   */
  breaker: { buildingCut: 0.2, materials: ['building', 'factory', 'fuelStation'] as readonly string[] },
};

// ── Damage ──────────────────────────────────────────────────────────────────────────────────────

/**
 * Integrity at or below which a part reaches each damage level (`damageLevel`, sim/damageLevel.ts):
 * the HUD's colors, what a part gives off, and the alarms all step here.
 */
export const DAMAGE_LEVELS = { amber: 0.6, red: 0.3, critical: 0.15 };

/** How components lose performance as they're damaged (SPEC §5.1, §5.4). `i` = integrity fraction. */
export const DEGRADE = {
  /**
   * Speed scale = floor + (1 − floor) × i^exponent while a tread set works: worn treads slow the
   * Behemoth to `treadSpeedFloor` of its speeds (min, cruise, top), and only losing every set
   * (Immobilized) stops it.
   */
  treadSpeedFloor: 0.5,
  treadSpeedExponent: 0.75,
  /** Reactor and generator output = floor + (1 − floor) × i, while they're working: 30% integrity still makes 51%. */
  powerFloor: 0.3,
  /** Auto-weapon reach and reveal radius = floor + (1 − floor) × sensor integrity. */
  sensorFloor: 0.35,
  /** Turret ring and mount traverse = floor + (1 − floor) × i, until destroyed (stuck). */
  traverseFloor: 0.35,
  /** Reload time × (1 + this × damage): up to 2× slower near destruction. */
  reloadPenalty: 1,
};

/** The reactor's end (SPEC §5.1). Blast radius and damage are per chassis (`reactor`). */
export const DETONATION = {
  /** Seconds the self-destruct key must be held. Provisional (SPEC §16 Q9). */
  selfDestructHold: 1.5,
  /**
   * Rounds left in the magazine add to the blast radius (SPEC §5.1): units per point of their
   * combined damage (a full missile rack, 24 × 26, adds about 12).
   */
  radiusPerMunition: 0.02,
  /** Beyond the blast radius, a fringe this share of it wide still takes falling-off damage. */
  fringe: 0.4,
};

/**
 * Magazine cook-off (SPEC §5.1): when the magazine is destroyed with rounds in it, they go off
 * inside the hull. The blast is this share of the rounds' combined damage (a full missile rack,
 * 24 × 26, makes about 380; 0.3 and 190 until the user's playtest, Dec 6, 2026: "the cook off
 * should do more damage to the tank"). `inside` of it goes to the parts next to the magazine
 * (`ChassisDef.magazine.neighbors`), the rest to every armor zone from the inside, evenly.
 */
export const MAGAZINE = {
  perDamage: 0.6,
  inside: 0.6,
};

// ── Weapons ─────────────────────────────────────────────────────────────────────────────────────

/**
 * Ripple fire (SPEC §5.2): two or more L guns on one trigger fire in turn, the next ready gun at
 * most this often (seconds), instead of all at once.
 */
export const RIPPLE_GAP = 0.25;

/**
 * Degrees a second a mount lays a gun that doesn't turn on its own (a main gun, a launcher) on a hull
 * that aims by steering (the Lance's casemate, SPEC §5.5): the Class II's main ring's rate.
 */
export const LAY_DEG_PER_SEC = 75;

/**
 * Fire control (SPEC §5.1, §5.2): the core component that runs everything firing on Auto.
 */
export const FIRE_CONTROL = {
  /** Extra spread multiplier at zero integrity while it still works: auto spread × (1 + this × damage). */
  damaged: 1,
  /** Spread multiplier for built-in autos under local control, once it's destroyed. Tune in playtest. */
  local: 2.5,
  /**
   * Everything on Auto aims this well (user, Dec 20, 2026: 10% less accurate): its spread is divided
   * by it, point defense's odds multiplied, and one shot in (1 − this) of an auto gun's bullets and
   * shells falls short (`short`).
   */
  accuracy: 0.9,
  /** A shot falling short ends this fraction of the way to the near edge of its target (the user, Dec 20: "cause some shots to fall short"). */
  short: [0.55, 0.85] as const,
  /** Toggle group (key) for weapons with no group of their own that the player put on Auto. */
  group: 4 as const,
};

/** Pools (`PoolSpec`) apply their damage in ticks, not every step. */
/** Swarm missiles (SPEC §6 swarm pod). Provisional. */
export const SWARM = {
  /** A missile whose target dies turns onto the nearest unit in view within this (world units). */
  retarget: 250,
};

/**
 * Fire (SPEC §6 "Fire", `sim/fire.ts`): burning units, burning terrain (each material's `burns`),
 * burning fuel on ground that doesn't burn itself, and what starts fires. Provisional.
 */
export const FIRE = {
  /** Seconds between burn ticks, for units and tiles alike. */
  tick: 0.25,
  /** How finely a flame is traced for cover, mines, and what it sets alight. */
  traceStep: 4,
  /** A burning tile scorches every unit standing in it this much a second, and sets it alight. */
  tileDps: 4,
  /** What a burning tile (or a burning unit's touch) sets a unit burning with. */
  burn: { dps: 4, duration: 2 },
  /** Burning terrain's damage by target class: troops burn, armor shrugs most of it off. */
  vs: { infantry: 1.6, light: 0.8, heavy: 0.3 },
  /** Most tiles burning at once: past it, no new fires start (keeps a forest fire in bounds). */
  maxTiles: 160,
  /** Burning fuel lying on ground that doesn't burn itself: it scorches like any burning tile, then burns out. */
  fuel: {
    /** Seconds a flamethrower's fuel burns where it lands, and how far from the nozzle it starts landing. */
    flame: 2.5,
    from: 28,
    /** Seconds the ground burns after a fireball (thermobaric, incendiary shells, a fuel tank going up). */
    burst: 3.5,
    /** Seconds a vehicle's wreck burns. */
    wreck: 7,
    /** Odds a second that burning fuel catches each neighbor that burns. */
    spread: 0.25,
  },
  /** A burning unit sets alight what burns under it; `spread` is its odds a second of lighting each unit within `touch` of it. */
  unit: { spread: 0.5, touch: 3 },
  /**
   * Odds that a hit sets alight each tile that burns where it strikes, by the kind of round (a
   * weapon's own `ignites` overrides it). A burst rolls for every tile in its blast and a tile beyond.
   */
  ignites: { shell: 0.06, missile: 0.08, bullet: 0, beam: 0, rail: 0.25, arc: 0.2 },
  /** Odds a lightning strike sets alight the tile it lands on. */
  lightning: 1,
  /** A blast of fuel (a tank, a derrick: `explodes.fire`) throws fire over this share of its radius. */
  blastReach: 0.6,
  /** The Behemoth's last blast and a trailer going up throw fire over this share of theirs. */
  detonationReach: 0.55,
  /**
   * Rain (a rainstorm): how wet it is runs from `between` (the ground and the woods stay wet between
   * squalls) up to 1 in a full squall. At full wetness: `spread` scales the odds of fire catching a
   * neighbor, `out` is the odds a second that it puts each fire out, and `ignite` is the share it
   * takes off a round's odds of starting a fire (a flamethrower's fuel still burns where it lands).
   * Until the user's playtest (Dec 6, 2026: "rain does not decrease fire enough") it was squalls
   * only, spread 0.2, out 0.25, and no effect on starting fires.
   */
  rain: { between: 0.2, spread: 0.1, out: 1, ignite: 0.8 },
  /**
   * Smoke: a tile that burns itself (a wood, a house) and a burning wreck pour smoke once they've
   * burned `after` seconds, over every tile within `reach` tiles; it hangs `linger` seconds after
   * the fire is out. A unit in smoke is concealed like one in a wood, and its own fire scatters `spread`×.
   * A wreck smokes far less (`wreck`): over its own tile only, thinner, and gone sooner.
   */
  smoke: { after: 0.75, reach: 1, linger: 4, spread: 1.8, wreck: { reach: 0, linger: 1.5 } },
};

/** EMP (SPEC §6 EMP emitter). Provisional. */
export const EMP = {
  /** On Auto it fires once this many working vehicles are in reach (or a bomb truck, or a missile). */
  autoMin: 2,
  /** A vehicle with less stun than this left counts as working again (Auto can renew it). */
  renew: 0.5,
  /**
   * On Auto it also fires for a swept mine lying in the hull's own path, once the nose is this
   * close to it: a pulse kills every mine in its reach.
   */
  mineAhead: 60,
};

/**
 * Oil spills (`sim/spills.ts`): a slick soaks away after `life` s if nothing lights it; alight,
 * every tile of it burns for `burn` s.
 */
export const OIL = { life: 45, burn: 9 };

export const POOL = {
  /** Seconds between damage ticks. */
  tick: 0.25,
  /**
   * The Behemoth's treads take a pool's `dps` × this while its ground box is over it. Weapon balance
   * (Dec 2026): 1.5 before, when the plasma thrower cost a battle more than an empty slot did. Its
   * pools still set off mines, so in a minefield it's the worst M weapon there is.
   */
  treads: 0.6,
  /** A hitched trailer over a pool takes `dps` × this (armor first). */
  trailer: 1,
};

// ── Enemies ─────────────────────────────────────────────────────────────────────────────────────

/**
 * Where units enter the field (`sim/spawner.ts`), for the defenders, the alert clock's waves, and
 * the last stand alike.
 */
export const SPAWNER = {
  /** How far beyond the visible frame units spawn, so threat arrows give a few seconds' warning. */
  spawnDistance: 110,
  /** `cover` spawns: how far ahead of the frame to look for forest or rubble. */
  coverBand: [20, 160] as const,
  /** `edge` spawns (field batteries): the share of the field's width at either side they dig in within. */
  edgeBand: 0.28,
  /** `hedge` spawns (hedge guns, SPEC §7.4): at least this far across the field from the Behemoth's line. */
  hedgeOffset: 50,
  /**
   * `burrow` spawns (trapdoor teams, SPEC §7.4): open sand this far across from the Behemoth's line
   * (beside the path, so it drives past them), a post's later holes within `cluster` of its first.
   */
  burrow: { offset: [45, 100] as const, cluster: 36 },
};

/** Trapdoor teams (SPEC §7.4; the lid's timings in `EnemyDef.trapdoor`). Provisional (M3). */
export const TRAPDOOR = {
  /**
   * The lid lifts once the hull is no more than this short of level with the hole: early enough
   * for a second lift before the hole drops out of the frame. Shots strike any arc (user's call),
   * about a third each front, flanks, and rear.
   */
  lead: 100,
  /**
   * They pull the lid down when they see fire coming (user's call): a player round that will pass
   * within `margin` of the hole, arriving between `react` (any sooner and it's too late) and `look`
   * seconds from now. Beams arrive at once and can't be seen coming.
   */
  duck: { react: 0.2, look: 0.8, margin: 3 },
};

/** Area fire (SPEC §7 artillery; per-weapon numbers in `WeaponDef.barrage`). Provisional (M3). */
export const BARRAGE = {
  /** Its shells hit the enemy's own units in the zone too, at this share of the damage. */
  friendlyFire: 0.5,
};

/**
 * Battle-mode objectives (SPEC §4.4; `sim/objective.ts`, per-mode numbers in content/modes.ts).
 * Provisional (M3).
 */
export const OBJECTIVE = {
  /** A target this far behind the frame's trailing edge is out of reach: lost. */
  lostBehind: 40,
  /** A convoy vehicle this far past the extraction line has escaped. */
  escapeBeyond: 16,
  /** How many rows either side of its place in the column a convoy vehicle may start, looking for open ground. */
  spawnSearch: 5,
};

/**
 * Pursuit (SPEC §4.4 "Pursuit: the Monolith"; `sim/monolith.ts`, the command post in
 * `sim/objective.ts`). The Monolith comes on behind the hull at a share of the hull's own cruise;
 * the lead is the distance from its prow to the rearmost point of the machine. First guesses for a
 * first slice (M4), none of them tuned: the measurements are in FEATURES §9 "The Monolith and Pursuit".
 */
export const PURSUIT = {
  /**
   * The Monolith's pace: this share of the cruise the hull has as the battle begins (its chassis
   * cruise × its drive's wear × its load, `speedLimits`), fixed from then on. Between cruise, which
   * loses ground, and top speed (about 1.8× cruise on every hull), which gains it.
   */
  pace: 1.35,
  /**
   * The lead its entrance ends at, in seconds of that same cruise (× it: world units), so every hull
   * faces the same clock: from there a hull that only cruises is caught `lead / (pace - 1)` seconds
   * on (5 s). A practice battle given its own lead opens there instead (`frame.open`).
   */
  lead: 1.5,
  /**
   * Its entrance (the user, Dec 14, 2026: "start with the monolith off the screen and have it drive
   * up to be visible at the start, then have it fall back to it's normal speed"). The battle opens
   * with the prow `lead` seconds of that cruise behind the hull: under the foot of the frame on
   * every hull, out of sight (a battle's frame begins with the hull at its foot). Over `over` s it
   * runs up on the hull, whatever the hull does, until the lead is the opening one (`PURSUIT.lead`;
   * fast at first, easing as it arrives), and from then on it keeps its own pace. The frame makes
   * room for it from the first step.
   */
  enter: { lead: 3.5, over: 2.5 },
  /**
   * The most the lead can be, in seconds of that cruise: at it the Monolith keeps the hull's own
   * speed, so it's never left behind. From it a cruising hull has the prow back in the frame in
   * about 23 s, and on it in `ceiling / (pace - 1)` (28 s).
   */
  ceiling: 8.5,
  /**
   * The frame and the prow (world units). While the prow is in the frame or within `near` under its
   * foot, the frame gives the rear the room it gives any threat behind the hull (`CAMERA.rearAnchor`),
   * and goes on doing so until the prow is more than `far` under the foot: two edges, so a lead
   * hovering there doesn't flick the frame back and forth. Further off, the frame sits where it would
   * with no Monolith. A battle that opens with the prow that close opens with it `open` inside the foot.
   */
  frame: { open: 8, near: 16, far: 48 },
  /** Caught (the prow on the machine): the hull is carried at no less than this share of the Monolith's pace. */
  shove: 1,
  /**
   * The grind while caught: `damage` a second, in a bite every `every` s. A trailer in tow takes
   * all of it (its armor, then its frame or a module). With none, it's a hit on the rear arc: the
   * share `drive` goes straight to the drive, the rest to the rear armor, and what the armor can't
   * take goes where any hit through the rear goes (the reactor most, the drive, the aft mounts).
   * A bite lands `ahead` of the prow line (world units), on the machine's tail where the prow
   * meets it, so what it throws up shows at the point of contact and not on the prow.
   */
  grind: { every: 0.5, damage: 9, drive: 0.35, ahead: 8 },
  post: {
    /** Where the command post stands: this share of the way from the start to the extraction line, on the lane. */
    at: 0.75,
    /** How many tiles either way along the lane to look for open, dry ground for it. */
    search: 8,
    /** Its garrison (the defenders' post nearest it) stands this far before it (world units). */
    garrison: 48,
  },
  /** Its self-destruct: every enemy unit within this far ahead of the prow goes with it. The hull is never hurt. */
  blast: 160,
  /**
   * Its batteries (SPEC §4.4 "What it does to you"; `WEAPONS.monolithShells`): every `every` s, the
   * first `first` s in, a volley marks `marks` zones of `radius` on the ground and puts `rounds`
   * shells into each, `interval` s apart. The first zone is laid where the hull will be when the
   * rounds land; the others stand beside it on one side, `gap` between their edges, never the side
   * that would leave the hull no lane out.
   *
   * **The warning is the hull's own:** the time this hull needs to slide clear of a mark it sits in
   * the middle of (the mark's radius plus half its own width, from its sideways speed, acceleration
   * and jerk as it enters the battle), × `margin`, and never under `least` s. It holds its fire
   * while the prow is on the machine (under its guns) and on a hull that can't drive. `back` and
   * `spread`: where the guns stand, behind the prow line and either side of the field's middle.
   */
  battery: { every: 9, first: 8, marks: 2, gap: 10, radius: 28, rounds: 4, interval: 0.3, margin: 1.35, least: 2, back: 120, spread: 80 },
  /**
   * Its heavy rocket (the user, Dec 14, 2026: "larger rockets with on-screen indicators from time
   * to time"; `WEAPONS.monolithRocket`): every `every` s, the first `first` s in, one rocket from its
   * deck (`back` behind the prow line, on the field's middle), marked on the ground with a zone of
   * `radius` where the hull will be when it lands. One round, one blast the size of its mark. The
   * warning is the hull's own, as a battery's is (the time to slide clear of this bigger mark ×
   * `margin`, never under `least` s). It and the batteries take turns: neither marks the ground
   * while the other's mark is still down, so there is one thing to clear at a time.
   */
  rocket: { every: 24, first: 20, radius: 40, margin: 1.35, least: 3, back: 120 },
  /**
   * Its bays (SPEC §4.4): every `every` s, the first `first` s in, the doors of its two mouths (in
   * the bow, `offset` either side of the field's middle) open, and `warn` s later a unit rolls out
   * of each, drawn from `mix` among those fast enough to get clear of it (a top speed of `outrun` ×
   * its pace). None while `max` of its units still live. A unit comes out at `launch` × its pace
   * and has `grace` s to clear the prow before it counts as rolled over; the doors stay open `hold`
   * s behind it. A rear alert wave's units come out the same way (`spawner.ts`), and the ones too
   * slow for it come in across a side.
   */
  bays: { every: 16, first: 12, warn: 1, hold: 1.2, offset: 72, max: 4, outrun: 1.1, launch: 1.5, grace: 3, mix: { hovercraft: 1, lightTank: 1 } as Partial<Record<EnemyId, number>> },
};

/**
 * Armored trains (SPEC §4.4 Intercept, §7.3; `sim/train.ts`). A train runs the battle's rail line
 * at a share of the Behemoth's own cruise speed, so it's the same fight for any build.
 */
export const TRAIN = {
  /**
   * Its pace with every engine running, as a share of the Behemoth's present **top speed** (treads
   * and load, not terrain): faster than the hull cruises, so only a full surge gains on it. With
   * engines lost it drops toward `paceFloor` of that, which is still above the hull's cruise:
   * `pace × (paceFloor + (1 − paceFloor) × running ÷ total)`. No engines: it brakes to a stop.
   */
  pace: 0.75,
  paceFloor: 0.78,
  /** How fast it changes pace (units/s²), and brakes once nothing pulls it. */
  ease: 8,
  brake: 10,
  /** It starts at rest, pulling out of its station, its tail this far ahead of the Behemoth's nose. */
  startGap: 200,
  /** The gap between two coupled vehicles (world units). */
  coupling: 4,
  /**
   * Scuttling (SPEC §7.3): what's left stranded on the rails behind a wreck is abandoned by its
   * crew. `fuse` s later its charges fire one vehicle at a time from the tail forward, `ripple` s
   * apart, each a blast of `radius` and `damage`.
   */
  scuttle: { fuse: 3, ripple: 0.25, radius: 40, damage: 50 },
  /**
   * Wrecks and pileups (SPEC §7.3). A vehicle destroyed on the rails, or one that runs into a
   * break in the line or a wreck ahead of it, leaves the rails: it comes to rest up to `scatter`
   * units off the line, turned up to `turn` degrees. Each vehicle that piles in takes `brake`
   * units/s off what's behind it, and under `stop` units/s the rest pulls up short of the pile.
   * A vehicle lost to a pileup pays `salvage` of its worth (nothing if it went into a river).
   *
   * The pile is a wreck in earnest: each vehicle rides `crumple` of its own length up into the
   * one before it and is thrown to the other side from it (an accordion); it goes up as it lands
   * (`blast`, after a moment within `fuse`), its wreck burns for `burn` s, and with odds `cookOff.odds`
   * what it carried cooks off a few seconds later (a second blast that throws fire about).
   */
  derail: {
    brake: 6,
    stop: 10,
    scatter: [10, 34] as const,
    turn: 75,
    salvage: 0.5,
    crumple: 0.4,
    blast: { radius: 34, damage: 28, fuse: [0, 0.5] as const },
    cookOff: { odds: 0.6, radius: 30, damage: 22, fuse: [1, 5] as const },
    burn: 16,
  },
  /**
   * What a wreck leaks (SPEC §7.3). A vehicle that leaves the rails may leak plasma from its
   * power cells (`plasma`, its odds; an engine's reactor leaks oftener, `engine`) or else oil
   * (`oil`, the odds of that for what doesn't leak plasma). It leaks `spots` of it (a range), one
   * every `every` s (a range), each landing `reach` units from the wreck. A plasma spot is a pool
   * like the plasma thrower's (`pool`: it burns units, tiles, and treads). An oil spot is a
   * slick `slick` units in radius (a range) that does nothing until fire reaches it (`OIL`).
   */
  leak: {
    plasma: 0.25,
    engine: 0.6,
    oil: 0.45,
    spots: [2, 4] as const,
    every: [0.4, 1.4] as const,
    reach: [14, 44] as const,
    pool: { radius: 11, duration: 9, dps: 6, tileDps: 8 },
    slick: [9, 15] as const,
  },
  /**
   * Attack trains (SPEC §7.3): short trains that come up from behind at `pace` of the Behemoth's
   * present top speed, twice what it can do (the user, Nov 2026: "should move faster than the tank
   * at full speed ... probably double"; it was 1.12, which a surging hull all but kept up with),
   * and then **stay with it** (the user: "they should not speed off, but zoom up to range to attack
   * the behemoth"): each brakes as it comes level and runs abreast of the hull at whatever speed
   * the hull is making, until it's destroyed or the battle is over.
   * - `abreast`: where its middle rides, units ahead (+) or behind (−) of the hull's, by track, so
   *   two on the two rails don't sit exactly side by side.
   * - Mostly one at a time, on either of the mode's tracks ("they should use both rails"): the
   *   next starts only when none is running, and no sooner than `respite` s after the last is
   *   gone. Now and then (`pair` of the time) a second comes up the other rail `pairGap` s behind
   *   the first, and the two ride side by side (the user: "two trains side by side only
   *   occasionally"; one to a rail all the time immobilized the autopilot's stock hull in ten
   *   Gauntlets of ten).
   * - `brake`, `accel`: how hard one slows and speeds up (units/s²). It brakes in time to arrive
   *   at the hull's speed, and never runs into the tail of a train ahead on its track (it follows
   *   `gap` units behind). Beside a hull that can't move, or once the battle is won, it runs on.
   * - One starts with its nose `behind` units behind the frame (190 since the pace doubled, was
   *   40), on a track that's clear for `clear` units back from the frame's edge and unbroken that
   *   far, and one that does run on is gone once its tail is `leave` units ahead of the frame.
   *   When each comes is the mode's (`ModeDef.train.raids`).
   */
  raid: { pace: 2, abreast: [16, -16] as const, respite: 4, pair: 0.2, pairGap: 3, brake: 70, accel: 30, gap: 12, behind: 190, clear: 60, leave: 260 },
  /** Line tiles within this many columns of a vehicle take no damage: fire at the train never cuts the track. */
  shield: 1,
  /** Once the train is stopped, or has got away off the far end, the extraction line is pulled in to this far ahead of the Behemoth. */
  extractAhead: 600,
  /** Vehicles no longer part of the running train are dropped this far behind the frame. */
  dropBehind: 200,
  /** Where along the battle its line always crosses a river (shares of the way to the extraction line). */
  rivers: [0.35, 0.7] as const,
  /** Where along the battle its line crosses to the other side of the field, through a tunnel under the lane (the same shares). */
  crossovers: [0.2, 0.53] as const,
  /**
   * Collisions (SPEC §T10). `strike`: a piece under way runs into the hull on the
   * track ahead of it. The struck armor takes `arc` (a trailer in tow takes the blow instead, and is
   * wrecked), the treads `treads`; the train's front vehicle takes `front`, and the train loses
   * `slow` of its speed (it eases back up at `ease`). The hull is shoved toward the line's wide side
   * at `shove` units/s until it's `clear` units clear of the train's path, and can't be struck again
   * for `again` s. An engine that strikes the hull goes up against it (`blast`, with fire; the hull's
   * share of it lands on the same armor the ram has just stripped, and `blast.treads` more goes to
   * the treads), a wreck where it stood, and what it pulled piles into that. `grind`: held this long (s) against
   * a wreck's face, the hull grinds through it (nothing stops it for good).
   */
  collide: { strike: { arc: 20, treads: 10, front: 90, slow: 0.3, shove: 80, clear: 8, again: 2, blast: { radius: 90, damage: 80, treads: 10 } }, grind: 2 },
  /**
   * An engine at the head of a piece under way plows through a wreck across its track that was no
   * part of its own train (another train's, thrown there): the wreck is swept off the rails, the
   * train loses `slow` of its speed (it eases back up), and the engine takes `damage` (never its last).
   * Its own train's wreck, and anything still standing on the rails, it piles into as before.
   */
  plow: { slow: 0.25, damage: 15 },
  /** A wreck comes to rest this far along the line from where it left the rails (a range, back to forward), slewed round by this share of `derail.turn` (a range). */
  wreckSlide: [-4, 6] as const,
  wreckSlew: [0.3, 1] as const,
  /** An attack train that finds something standing on its track behind the frame waits this long (s) and looks again. */
  raidRetry: 2,
};

/**
 * Encounters (SPEC §4.2, §7; `sim/encounter.ts`): a battle's enemies come from its node's threat
 * `T` (the sector map's strength) and its mix (doctrine × biome × approach). **Defenders are placed
 * by distance**: posts along the strip, each a group that drives in (or is found dug in) as the
 * frame reaches it. **Reinforcements arrive by time**: the alert clock sends escalating waves, so
 * the slower the Behemoth goes, the more of them reach it before the exit. Provisional numbers (M3).
 *
 * Sim bot reference (8 seeds, firing everything, T 7): the M1 spawner it replaces brought ~58 units
 * over ~220 s, whatever T was (its spawn interval, not its budget, was the limit).
 */
export const ENCOUNTER = {
  /** T of the opening battle (about the M1 spawner's density); the sector map adds to it as the run climbs. */
  baseThreat: 7,
  defenders: {
    /** Distance from the start to the first post, and the gap between posts (ranges). */
    first: [350, 550] as const,
    spacing: [550, 850] as const,
    /** No post this close before the extraction line. */
    clearOfExit: 250,
    /** Each post's threat is T × a roll in this range. */
    share: [0.45, 0.7] as const,
    /** A post's troops dig into cover up to this far beyond its line (falling back to open ground). */
    coverDepth: 140,
  },
  alert: {
    /** Seconds to the first wave; then the gap starts at `interval`, shrinking per wave to `minInterval`. */
    firstWave: 30,
    interval: 28,
    intervalShrink: 1.5,
    minInterval: 15,
    /** A wave's threat: T × `share` + `growth` per wave after the first. */
    share: 0.3,
    growth: 0.4,
    /** Waves hold back units while live threat is at T × this; what's held back arrives as room frees. */
    cap: 1.75,
    /** Seconds between a wave's units arriving, so a wave rolls in as a column rather than all at once. */
    trickle: 0.4,
    /**
     * Where wave vehicles come in from (weights): beyond the frame ahead or behind, or across a
     * field edge, level with somewhere on screen. Units that only fight from ahead (`spawn: 'ahead'`)
     * never come from behind; troops are dropped into cover ahead when there is some.
     */
    sides: { ahead: 3, behind: 2, left: 1.5, right: 1.5 } as Record<WaveSide, number>,
  },
};

/**
 * A river battle's boats (SPEC §W4, `sim/boat.ts`). Every number provisional (the bench prices them in
 * the river's section 5).
 * - `mix`: what a river battle adds to its defenders' mix: each boat at this share of the summed
 *   weights of the units the mix already draws, so about that share of what its posts and waves
 *   buy, whatever the doctrine. A mix that names the boat itself (`?mix=`) keeps its own weight for it.
 * - `posted`: a boat only a battle's posts field, never a wave (a deep draft: it is the river's
 *   standing defence, met where it waits, not a reinforcement), and the most of it they field: the
 *   battle's threat × this figure, what is left over of a whole one made up to one by the seed's own
 *   draw. So at the opening threat of 7 it is one, and two in about one battle in four; at 14, two
 *   or three. Never two at one post.
 * - `afloat`: the most shallow-draft boats on the water at once. A post's or a wave's boat beyond
 *   it is not fielded (such a boat keeps pace with the hull, so it is never left behind as a land
 *   unit is). A deep draft is not counted: the posts' allowance is its limit, and it is never made
 *   in a stretch that holds one.
 * - `shallows`: a deep draft's pace over shallows (a ford, a shoal, the bank strip), as a share of
 *   its speed on deep water (the user, Dec 26, 2026: "larger ships being able to traverse shallow
 *   water, but at a slower speed"). The whole boat is slowed by the tile under its middle.
 * - `stretch`: where a deep-draft boat is made: a stretch of deep water (the river between two bars:
 *   a ford, a shoal). A post's is put in the first stretch from the post's line on that the hull has
 *   not reached and that holds no other, at least `margin` columns inside either end (where the
 *   channel is at least two tiles wide), if its place there is within `ahead` columns of the line;
 *   else it is not fielded. Once made it is not held to its stretch: it follows the hull over the bars.
 * - `wreck`: a road bridge fallen into the river (the user's ruling, Dec 25, 2026: it blocks boats
 *   while it is on the screen and for a short while after). Its wreckage blocks every boat from
 *   wherever it lies ahead until it is more than `open` behind the view's trailing edge, then none.
 *   A boat it bars from its place holds `clear` rows off the wreckage, on its own side.
 * - `leash`: how much further behind the view than other units a boat that outruns the hull (the
 *   patrol boat) is kept before it is dropped, and a river battle keeps its ground. A boat held at
 *   a wreck is near the wreck when it opens, and its way on round the crossover goes across the
 *   field while the view goes on: beside a Skimmer flat out one fell 372 behind the view's
 *   trailing edge before it was back in range (over 10 grounds; beside a Class II or a Dreadnought
 *   at cruise 170), and units are dropped at 200.
 */
export const BOATS = {
  mix: { patrolBoat: 0.2, gunboat: 0.25 } as Partial<Record<EnemyId, number>>,
  posted: { gunboat: 0.18 } as Partial<Record<EnemyId, number>>,
  afloat: 3,
  shallows: 0.5,
  stretch: { margin: 2, ahead: 48 },
  wreck: { clear: 2, open: 64 },
  leash: 300,
};

/**
 * A river battle's guns on the far bank (SPEC §W4, section 4 of §W7; `sim/banks.ts`). Every number provisional.
 * - `unit`: the gun, the roster's field battery (it lobs its shells 330, and the lane is 176 to 232 across
 *   the water from the far bank).
 * - `share`: how many the defenders dig in: the battle's threat × this, what is left over of a whole one
 *   made up to one by the seed's own draw. So at the opening threat of 7 it is one, and two in about one
 *   battle in eight; at 21, three or four. Each is due at a mark spread evenly along the field and is
 *   bought by the first post at or past its mark, out of that post's share of the threat (it buys that
 *   much less of everything else). `?farbank=N` sets the number in place of this.
 * - `search`: a post's gun digs in opposite it, on the first tile column from its line on within this
 *   many that has a place: the far bank's dry open ground, the row nearest the river.
 * - `clear`: never within this many columns of a crossover's middle (its run across the field and the
 *   fords at its bends, where the far bank meets the land the lane comes to).
 * - `apart`: never nearer than this to another field battery.
 */
export const FAR_BANK = {
  unit: 'artillery' as EnemyId,
  share: 0.16,
  search: 40,
  clear: 12,
  apart: 160,
};

/**
 * Gun trucks on guard (SPEC §7.6; the user, Dec 15, 2026: "a gun truck should also be placed in
 * defence of field batteries from time to time, and for the breach wall"). Every number provisional.
 * - `battery`: the odds a field battery a defenders' post buys has a truck posted with it, paid from
 *   that post (it buys less else). Rolled from the battle seed's own stream.
 * - `wall`: the odds a Breach wall has one behind it near the middle (`objective`: a sector
 *   objective's wall), paid off the alert clock's waves. Rolled from the battle seed's own stream.
 * - `role`: what it does there (`GuardDef`); `after` is its circle once there's nothing left to
 *   cover (a light tank's).
 */
export const GUARD = {
  unit: 'gunTruck' as EnemyId,
  battery: { unit: 'artillery' as EnemyId, chance: 1 / 3 },
  wall: { chance: 0.5, objective: 1 },
  role: {
    kind: 'guard',
    rearInset: 0,
    siege: null,
    wards: ['artillery', 'gunEmplacement', 'weaponTower', 'rocketBunker', 'howitzerPit'],
    roam: 70,
    behind: 22,
    leftBehind: 40,
    after: {
      kind: 'skirmisher',
      orbit: { minRange: 70, maxRange: 120, angularSpeed: 0.35 },
      replan: { every: [3, 7], flip: 0.4 },
      lead: 0.6,
      rearInset: 0.15,
      siege: null,
    },
  } satisfies GuardDef,
};

/**
 * The siege tank that catches a braking hull (SPEC §7.14; the user's idea, Dec 22, 2026; every number
 * provisional, the director's, and the user's fill of 10 s). `sim/chaser.ts`. A battle keeps a count of
 * seconds on the brake, never shown: it rises while the brake is held (the hull mobile), falls `fall`
 * times as fast while the hull rolls at `atCruise` of its present cruise or faster, and holds between.
 * Full at `fill` s, the HUD warns, and `warning` s later a tank drives on `enterBelow` below the frame's
 * foot, behind the hull, and holds behind it in `role` (a stalker's hold) at no more than `pace` × the
 * hull's present cruise (its kind's own top speed where that is less). Left out of the frame `goneAfter`
 * s (or `dropAt` below its foot), it is gone and the count is set to `restart` of full; killed, the
 * count empties and each fill after is `shrink` of the one before, never under `floor`. The first is
 * `first`; from the first kill on each is an even draw of `kinds`. `on: false` switches it off
 * everywhere (a bench patch); `devShort` is `?chaser=short`'s fill.
 */
export const CHASER = {
  on: true,
  fill: 10,
  fall: 2,
  atCruise: 0.98,
  warning: 5,
  restart: 0.5,
  shrink: 0.75,
  floor: 5,
  first: 'siegeTank' as EnemyId,
  kinds: ['siegeTank', 'twinSiegeTank', 'barrageTank'] as EnemyId[],
  pace: 0.8,
  enterBelow: 30,
  goneAfter: 3,
  dropAt: 150,
  devShort: 2,
  // The spider walker's hold behind the tail and inset from the frame's foot (`ENEMIES.spiderWalker`).
  role: {
    kind: 'stalker',
    rearInset: 0.12,
    siege: null,
    hold: { minRange: 45, maxRange: 85 },
    replan: { every: [4, 8], flip: 0.35 },
    sideGap: 30,
    stepAside: 10,
    across: 0.5,
  } satisfies StalkerDef,
};

/**
 * The scrambler (SPEC §7.15; its own numbers, the warning among them, are its row's, `ENEMIES.scrambler`).
 * Read by the autopilot only, never by the sim: `botReaction` is the seconds a bot drives on by the
 * controls it had before it answers a switch, and again before it answers their return (a player's
 * reaction time: a bot is caught out by each for as long as a player would be).
 */
export const SCRAMBLER = { botReaction: 0.5 };

/** How enemy units fire and move, across every unit type (per-unit numbers are in `ENEMIES`). */
export const ENEMY = {
  /** A point-defense gun (`EnemyDef.pointDefense`) takes on a round whose path passes within its unit's radius plus this. */
  pdMargin: 16,
  /** Seconds a newly spawned unit waits before its first shot (range). */
  firstCooldown: [1, 2.5] as const,
  /** Each reload is the weapon's `reload` × a roll in this range, so volleys drift apart. */
  reloadJitter: [0.85, 1.25] as const,
  /** Radians the turret may be off its target and still start lining up a shot. */
  aimTolerance: 0.12,
  /** Terrain never slows a unit below this share of its top speed, so it can always get out. */
  minTerrainSpeed: 0.3,
  /** How fast a vehicle's hull swings to a new heading (rad/s). Troops on foot turn at once. */
  hullTurnRate: 4,
  /**
   * A vehicle falling back from the Behemoth backs up, keeping its front armor toward it, as long
   * as it's slower than its `reverseSpeed` (SPEC §7 "Facing armor"). It starts once its course is
   * within `start` (radians) of straight away from the Behemoth and drives forward again past
   * `stop`, or once it's going `speedSlack` × its reverse speed (the gaps keep it from flip-flopping).
   */
  reverse: { start: (60 * Math.PI) / 180, stop: (95 * Math.PI) / 180, speedSlack: 1.25 },
};

/**
 * Steering shared by every enemy behavior (`sim/ai/steer.ts`). Each behavior's own settings are per
 * unit, in content/behaviors.ts.
 */
export const STEER = {
  /** Chasing a point that moves with the Behemoth: closing speed per unit of distance (1/s), on top of matching its velocity. */
  paceGain: 1.5,
  /** Walking to a fixed point: closing speed per unit of distance (1/s), and how close counts as there. */
  arriveGain: 2,
  arrived: 1.5,
  /** Units keep this much farther inside the frame's leading and trailing edges than the edge of the screen (radius + 4). */
  frameMargin: 8,
};

/**
 * Enemy smarts (`sim/ai/smarts.ts`; SPEC §15 "Enemy AI (M3)", phase 5). One global level (user's
 * call): `smarts` scales every one of them, 0 = the AI as it was before (circling skirmishers, random
 * sides), 1 = full.
 */
export const AI = {
  smarts: 1,
  /**
   * Skirmishers work toward the best bearing round the hull, rethought every `rethink` s over
   * `candidates` bearings. A bearing scores worse inside `gunCone` of where the main gun is laid (×
   * `gun`), better the more worn the armor arc it would hit (× `weakArc`), worse inside `spreadCone`
   * of another skirmisher (× `spread` each), and worse the farther round it is from where the unit is
   * now (× `stay` per half turn).
   */
  bearing: { rethink: 0.5, candidates: 16, gun: 1.2, gunCone: (70 * Math.PI) / 180, weakArc: 1, spread: 0.8, spreadCone: (45 * Math.PI) / 180, stay: 0.6 },
  /** Hold-ahead units drift to the side of their arc in front of the weaker front armor half, once it's `weaker` (share of max) worse. */
  front: { weaker: 0.05 },
  /** A unit under `share` of its HP holds its behavior's `fallBack` farther off, but within `reach` × its fire range. */
  hurt: { share: 0.4, reach: 0.9 },
  /**
   * Bomb trucks: while farther than `until` from the hull, with the main gun laid within `cone` of
   * them, they come in `offset` to the side it isn't covering.
   */
  charge: { until: 90, cone: (60 * Math.PI) / 180, offset: 50 },
};

/**
 * Navigation (`sim/ai/nav.ts`): how every moving unit routes to where its behavior wants it.
 * Straight when the way is clear; otherwise along a route planned over the tiles (A*), costed by
 * 1 / the ground's speed for the unit, plus hazards.
 */
export const NAV = {
  /** Seconds between rethinking the route (units are staggered over `stagger` slots so they don't all plan at once). */
  replan: 0.4,
  stagger: 8,
  /** Ground slower than this (share of top speed) on the straight line makes a unit plan a route, in case going round is quicker. */
  slow: 0.6,
  /**
   * A goal on ground the unit can't enter moves to the nearest open tile within `snap` tiles, scoring
   * each by its distance from the goal, plus `snapBias` × its distance from the unit, plus `snapAway` ×
   * how much nearer the hull it is than the goal.
   */
  snap: 4,
  snapBias: 0.5,
  snapAway: 3,
  /** A replan multiplies the cost of the tiles on the unit's current route by this, so it sticks to it (not for goals that move with the hull). */
  stick: 0.6,
  /** A waypoint counts as passed within this distance. */
  reached: 6,
  /**
   * A goal that asks to brake (a convoy's): a route bending sharper than `cos` (cosine of the angle
   * between its legs) at the next waypoint is taken at `turn` px/s, slowing for it at `margin` × the
   * unit's acceleration, so a heavy vehicle makes a corner in a street instead of overshooting it.
   */
  brake: { cos: 0.7, turn: 14, margin: 0.8 },
  /** The planning window: this many columns beyond the unit and its goal, at most `maxCols` in all; at most `maxExpand` tiles searched. */
  pad: 6,
  maxCols: 48,
  maxExpand: 2500,
  /** Smoothing looks at most this many tiles ahead for a straight leg. */
  smoothReach: 16,
  /** Units this wide (radius) and up pay `edgeCost` on tiles beside anything impassable, so they keep to the middle of a gap. */
  wideAt: 7,
  edgeCost: 0.75,
  /**
   * The Behemoth's path: the hull's footprint and the ground it covers in the next `lead` s, `pad`
   * beyond a unit's radius, costs `cost` a tile to cross on the hull's line, falling to `edge` × that
   * at the zone's sides (units go round, not under the treads, and one caught in front gets out sideways).
   */
  hull: { lead: 0.75, pad: 6, cost: 25, edge: 0.2 },
  /**
   * A marked barrage zone (SPEC §7 artillery): `react` s after it's marked, units steer clear of it
   * (`pad` beyond their radius) and a goal inside it moves to its edge. Slow troops still get caught,
   * so luring a volley onto them works.
   */
  zone: { react: 0.8, pad: 6, cost: 30 },
  /** Explosive terrain still standing (fuel tanks, derricks): `cost` a tile within `share` × its blast radius. */
  blast: { share: 0.6, cost: 4 },
  /** Units push apart inside their radii plus `gap`: `gain` units/s per unit of overlap, at most `max` × their top speed. */
  sep: { gap: 2, gain: 8, max: 0.6 },
};

/** How long a hidden unit stays visible after giving itself away (SPEC §4.5). */
export const CONCEALMENT = {
  /** Seconds visible after its last shot. Lining up a shot (the telegraph) reveals it too. */
  afterFire: 2.5,
  /** Seconds visible after being hit. */
  afterHit: 1.5,
  /**
   * Minefields are swept out to this multiple of the reveal radius (SPEC §4.5): a mine shows up a
   * little before the hull is on it, even on Gen 1 sensors (user's call, Nov 2026: +15%).
   */
  mineSweep: 1.15,
};

/**
 * Conditions (SPEC §4.6; content/conditions.ts, `sim/conditions.ts`). Sight radii are world units
 * from the Behemoth's center, scaled by its sensors like auto-weapon reach (`autoReach`: damage
 * shrinks it, a higher grade stretches it). Provisional numbers (M3).
 */
export const CONDITION = {
  /** Chance a battle node (not the opening battle) has a condition; which one is weighted by biome. */
  chance: 0.3,
  /**
   * Chance a Pursuit is fought by night, in every biome (in place of `chance` and the biome's weights), so
   * the Monolith's searchlights are seen about every other Pursuit (user, Dec 28, 2026). A Pursuit not at
   * night is clear or stormy in the proportion any battle not at night is in its biome.
   */
  pursuitNight: 0.5,
  night: {
    /** How far the Behemoth sees (the light tank's gun reaches 160, the heavy's 210). */
    sight: 140,
    /**
     * How far the enemy sees the Behemoth in the dark (to its nearest edge, roughly: less half its
     * length). Farther out, a unit can't open fire unless the Behemoth's muzzle flash marks it.
     */
    enemySight: 140,
    /** Seconds the Behemoth's own muzzle flash marks it for the enemy (point defense doesn't count). */
    flashMark: 2,
  },
  storm: {
    /** Seconds to the first squall, and between one squall's end and the next (ranges). */
    first: [12, 22] as const,
    gap: [16, 28] as const,
    /** Seconds a squall lasts at full strength, and to build up or die away either side of that. */
    length: [8, 12] as const,
    ramp: 2.5,
    /**
     * Sight at full strength, for both sides (the enemy can't open fire past it either); between
     * squalls it's unlimited (it eases in from `clearSight`).
     */
    sight: 110,
    clearSight: 500,
    /** Spread on both sides' fire at full strength (the wind). */
    spread: 1.6,
    /** Hovercraft speed at full strength. */
    hover: 0.55,
  },
  /**
   * Lightning in a thunderstorm's squalls (SPEC §4.6, `sim/lightning.ts`). A strike marks a spot,
   * then lands on the nearest unit within `reach` of it (the Behemoth included), or the ground, and
   * leaps on like a tesla bolt, whoever's units they are.
   */
  lightning: {
    /** Chance a storm battle in each biome is a thunderstorm instead (drawn on its own stream). */
    chance: { temperate: 0.4, arctic: 0, industrial: 0.4, desert: 0, wasteland: 0.25 } as Record<BiomeId, number>,
    /** Strikes come only while the squall is at least this strong. */
    squall: 0.5,
    /** Seconds between strikes (a range), and from the mark to the strike landing. */
    interval: [2, 4] as const,
    /** 1 s until the user's playtest (Dec 6, 2026: "not enough time to dodge"). */
    warn: 2,
    /**
     * Where a strike is aimed (weights): the Behemoth (the tallest metal on the field: a mild pull,
     * user's call), each enemy in the frame, or open ground in the frame. The Behemoth's was 2.5
     * until the user's playtest (Dec 6, 2026: "too many that target the behemoth").
     */
    pull: { behemoth: 1.25, enemy: 1, ground: 2 },
    /** A strike lands on a unit whose body is this close to the marked spot. */
    reach: 6,
    /** The bolt: damage to what it strikes, leaps (body to body), what it keeps each leap. */
    damage: 25,
    jumps: 3,
    jumpRange: 50,
    falloff: 0.75,
    /** Damage to the tile under a ground strike (enough to set off a fuel tank or derrick). */
    tileDamage: 60,
    /** Seconds every unit in the frame shows in the flash. */
    flash: 0.3,
  },
};

/**
 * The Immobilized last stand (SPEC §5.1): the defenders and the alert clock stop and reinforcements come in
 * escalating waves, from ahead and behind, until the reactor falls. Stands in for the alert
 * clock's "continuous" phase until M3.
 */
export const LAST_STAND = {
  /** Seconds from Immobilized to the first wave. */
  firstWave: 4,
  /**
   * Seconds between waves: `interval` after the first, then each gap `intervalRatio` of the one before,
   * down to `minInterval`. They come faster and faster: 14 s, 12, 10, 8.6, 7.3... and every 3 s from the
   * eleventh wave, about 80 s in.
   */
  interval: 14,
  intervalRatio: 0.85,
  minInterval: 3,
  /** Threat spawned by the first wave, and how much more each later wave brings (half as much again as the 4 and 2 they were). */
  budget: 6,
  budgetGrowth: 3,
  /** Ceiling on live threat, so a long stand can't flood the sim. */
  maxThreat: 30,
  /**
   * Where wave units drive in from (weights): beyond the frame ahead or behind, or across either
   * edge of the field, level with somewhere on screen. Infantry use this only when there's no
   * cover to infiltrate.
   */
  sides: { ahead: 3, behind: 2, left: 2.5, right: 2.5 } as Record<WaveSide, number>,
  /** How far beyond a field edge flank arrivals start (world units). */
  flankDistance: 30,
  /** Infantry slip into concealing cover at least this far beyond the sensor reveal radius. */
  infiltrateMargin: 16,
  /** How often besiegers rethink their spot on the ring (s), and the chance they switch direction when they do. */
  replan: { every: [3, 7] as const, flip: 0.4 },
  /** Troops in the last stand look again for cover on the ring this often (s). */
  coverRecheck: 1,
  /** After a revive, units go back to their usual behavior and rethink within this many seconds. */
  release: [0.5, 2] as const,
  /**
   * Besiegers steer round the stranded hull: they keep `clearance` (plus their radius) off its corners,
   * and a path that would cross it goes via a waypoint `wayAngle` radians round the side they're on,
   * `wayOut` × that clearance from its center.
   */
  aroundHull: { clearance: 4, wayAngle: 0.8, wayOut: 1.15 },
};

// ── Terrain ─────────────────────────────────────────────────────────────────────────────────────

/** How troops pick their cover (SPEC §7: they hide in forests and buildings). */
export const COVER = {
  /**
   * How much a squad prefers better protection when choosing cover: score units (≈ world units of
   * extra walking) per point of `protection`. A building (0.6) beats an equally placed wood (0.3)
   * by 18.
   */
  preference: 60,
  /** A picked spot is jittered up to this far within its tile, so squads sharing a wood don't stack. */
  jitter: 4,
};

/**
 * Procedural terrain generation knobs shared by every biome (SPEC §4.5, §4.6). How much of each
 * feature a battle gets is per biome and approach (content/biomes.ts, content/approaches.ts).
 */
export const TERRAIN_GEN = {
  tileSize: 16,
  chunkCols: 16,
  /** Columns at the start of a battle kept clear so the player gets a moment to settle in. */
  clearStartCols: 18,
  forestBlobRadius: [1.5, 4] as const,
  townCols: [3, 7] as const,
  townRows: [2, 5] as const,
  /**
   * Settlement layouts (SPEC §4.6 "Settlements"): a town is cut into blocks by streets (a block is
   * `blockCols` × `blockRows` tiles, a street one tile), and each block is packed with structures
   * and open lots (content/structures.ts `SETTLEMENTS`). A town smaller than `townArea` tiles is a
   * village; a city's districts (`city` below) are cities. `cars` is the share of street tiles with
   * a parked car, `lotCars` of a car park's.
   */
  settlement: {
    townArea: 18,
    village: { blockCols: [2, 3] as const, blockRows: [2, 3] as const, cars: 0.03 },
    town: { blockCols: [2, 4] as const, blockRows: [2, 4] as const, cars: 0.07 },
    city: { blockCols: [3, 5] as const, blockRows: [3, 5] as const, cars: 0.1 },
    lotCars: 0.5,
  },
  /**
   * The city (the urban approach, `ApproachDef.district`; user's call, Nov 2026): the whole field is
   * built up, a district to a chunk.
   * - `boulevard`: the road down the lane, in whole tiles: one width to a district, between these
   *   two, `narrow` of the districts at its narrowest (64 units for a hull 40 wide, 56 with outboard
   *   treads: "just big enough for me"). At 5 tiles it has a planted median, at 6 a median two
   *   tiles wide, at 7 a planted verge along each curb as well (`boulevardPlan` in sim/terrain/settlements.ts).
   *   `edgeCars`: share of its curb tiles with a car parked on them, where there's no verge.
   * - Cross streets run the field's full width, one at the head of every district and more inside
   *   it (a block is `blockCols` long): the side roads the defenders come down. `mainCross`: chance
   *   a district's first is two tiles wide.
   * - Streets along the field keep their rows the whole way (a block is `blockRows` across).
   * - `outskirts`: districts at the start that are a town's (houses, low blocks), not a city's.
   * - Whole blocks given over to a park, a paved square (planted inside its paving), or a car park,
   *   by chance each; `fuelYard`: to a yard of fuel tanks, where the block is clear of the lane.
   * - Planting (user's calls, Nov 2026: "trees and shrubs and grass can line the roads, and be down
   *   the medians"; then, on seeing it, "the medians don't look very good"): mown grass with a tree
   *   on every other tile, in the boulevard's median and verges, a main cross road's median, and
   *   inside a square's paving. A median runs at least two tiles between cross streets. All of it is
   *   soft: the hull drives over it at no cost, so the whole boulevard is still the way through.
   * - Rail: a line along the field has gravel between its two tracks; `crossRail` is the chance a
   *   district has a line across the field in place of one of its cross streets, `twinRail` that
   *   it's two tracks with gravel between. `siding`: chance a district's line has the armored
   *   train's cars standing on it (one or two, off the boulevard; sim/sidings.ts).
   * - `standing` (SPEC §4.6 "Rail", §15 "City rail guns lob (Dec 22)", §16 Q89): what those cars
   *   are. Each is the train's howitzer car (`howitzer`, lobbing over the rooftops) by a draw of
   *   `howitzers`, else its gun car (`gun`, direct fire); the two standing together on a line along
   *   the field are one of each, whatever the share. The draw is a hash of where the car stands, so
   *   it moves nothing else.
   * - `railwayGun` (SPEC §4.6 "Rail", §15 "A railway gun in the city (Dec 22)", §16 Q91): the train's
   *   railway gun (`unit`) standing alone on a city's line in `share` of the city battles (never
   *   beside a train, nor in an endless world), on the nearest whole rail to `at` of the way to the
   *   extraction line within `span` of the battle's length either side, else none. It is the gun as
   *   the train carries it but for its reach, `reach`: longer than any battle (on the train 1,200),
   *   so from its first shell 4 s in it reaches the hull anywhere; its shells spare bridges, and it
   *   is silent once the hull is past it (sim/sidings.ts).
   * - `volatileClear`: rows past the lane's edge that explosive buildings and fuel yards keep off.
   * - `bridgeFlat`, `bridgeSlope`: the lane holds its row for this many columns either side of a
   *   river's middle (and a rail cutting's), so the boulevard runs straight onto its bridge, and
   *   eases back to its own course no faster than this many rows a column.
   * - `cutting` (SPEC §4.6 "Bridges that fall in a city", part 2; sim/terrain/cuttings.ts): `share`
   *   of the lines across the field run in a rail cutting (a hash of the seed and the line's column,
   *   not a draw), the boulevard over it on a girder bridge, the streets along the field on light
   *   ones, and one level crossing `crossing` rows wide (a street and a row either side) kept.
   * - `overpass` (SPEC §4.6 "Bridges that fall in a city", part 3; sim/terrain/overpasses.ts): `share`
   *   of a city's main cross roads past the outskirts are drawn to cross the boulevard on an overpass
   *   (a hash of the seed and the road's column, not a draw), laid where nothing refuses it (a river,
   *   a cutting, the lane held at either, a line, a fortress, the field's edge); each side, a ramp
   *   `ramp` rows long climbs from the street to the deck.
   */
  city: {
    boulevard: [4, 7] as const,
    narrow: 0.3,
    edgeCars: 0.05,
    blockCols: [4, 6] as const,
    blockRows: [4, 6] as const,
    mainCross: 0.5,
    outskirts: 1,
    park: 0.07,
    square: 0.05,
    carPark: 0.05,
    fuelYard: 0.03,
    bridgeFlat: 12,
    bridgeSlope: 0.25,
    crossRail: 0.25,
    twinRail: 0.5,
    siding: 0.35,
    standing: { gun: 'trainGunCar' as EnemyId, howitzer: 'trainHowitzerCar' as EnemyId, howitzers: 0.5 },
    railwayGun: { unit: 'trainRailwayGun' as EnemyId, share: 0.25, at: 2 / 3, span: 0.1, reach: 100_000 },
    volatileClear: 1,
    cutting: { share: 0.5, crossing: 3 },
    overpass: { share: 0.25, ramp: 3 },
  },
  /** Share of rock features that are ridges rather than round outcrops. */
  ridgeChance: 0.45,
  outcropRadius: [0.9, 1.9] as const,
  /** Ridges run roughly along the direction of travel so most contacts are glancing. */
  ridgeLength: [4, 10] as const,
  ridgeRadius: [0.6, 1.1] as const,
  /** Max lateral drift of a ridge per tile of length. */
  ridgeSlope: 0.5,
  /**
   * The way forward (SPEC §4.2): a lane this many tiles wide that rock never covers. Its center
   * wanders between knots spaced `laneKnotCols` apart, within `laneAmplitude` rows of mid-field.
   * 7 since Nov 2026 (was 5; the user: "sometimes it's too tight"): 112 units for a hull 40 wide,
   * 56 with outboard treads.
   */
  laneWidth: 7,
  /**
   * Gaps between rock (or rock and the field edge) narrower than this many tiles are filled in, so
   * outcrops never form notches a hull gets wedged in. Must stay below `laneWidth`. 5 since Nov
   * 2026 (was 4): any gap in the rock is at least two hulls wide.
   */
  rockMinGap: 5,
  /**
   * Columns ahead whose rock is merged when checking for a gap: the longest hull's ground box (the
   * Dreadnought's, 72 units), so no hull has its tail beside one outcrop while its nose is on the
   * next. 5 since Dec 2026 (was 3, a Class II's length: a Dreadnought was boxed in between rocks
   * four columns apart).
   */
  rockLookahead: 5,
  laneKnotCols: 24,
  laneAmplitude: 5,
  /**
   * Rivers cross the whole field. Each chunk rolls its biome's `rivers` chance for one (on its own
   * random stream, so rivers leave the other features' layout unchanged), capped at `riverMaxChance`;
   * a chunk whose predecessor also rolled one gets none, so rivers never run together. None before
   * `riverFirstChunk`.
   */
  riverMaxChance: 0.85,
  riverFirstChunk: 2,
  /**
   * Half the bank-to-bank width (tiles) and the shallows along each bank. The channel's half-width
   * (half − bank) stays at least 1.3 so every row has two or more deep tiles in a row, and the
   * meander shifts the center less than a column per row, so the channel never breaks outside a
   * ford (tracked units would slip through).
   */
  riverHalfWidth: [2.3, 3.5] as const,
  riverBank: [0.8, 1] as const,
  /** Meander: a sine across the field (amplitude in tiles, frequency per row) plus a slant. */
  riverMeander: [0.5, 2] as const,
  riverMeanderFreq: [0.15, 0.3] as const,
  riverSlant: 0.2,
  /** Fords per river and their width (rows); shallow all the way across. */
  fordsPerRiver: [1, 2] as const,
  fordWidth: [3, 5] as const,
  /**
   * Tiles beyond each bank that stay free of rock (so dead-end filling never walls off a river), and
   * along a ford, of buildings too, so tracked units can drive into it.
   */
  riverMargin: 2,
  /**
   * Crossings and the way forward (SPEC §4.2; user's call, Nov 2026: "sometimes there are rocks
   * right at the exit to a river crossing"). Every river has a ford on the lane, `laneFord` rows
   * wide, and every other ford and bridge is joined to the lane on both banks by an approach:
   * ground `width` rows wide (wider under a wider crossing) that rock never covers, running from
   * the crossing's rows at the bank over to the lane at up to `slope` rows a column, for `run`
   * columns past the bank's margin. A ford or a bridge is only built where its approach reaches the
   * lane in that run (within about 9 rows of it). An armored train's battle has its service road
   * instead.
   */
  crossing: { laneFord: 5, width: 5, slope: 0.5, run: 16 },
  /** Rows a bridge spans (a road across the river), and the share that are light road bridges. */
  bridgeWidth: 3,
  lightBridgeShare: 0.5,
  /**
   * Fortified lines, tank-trap belts, and minefields never fall in the first chunks (the start
   * area plus a little), so the battle opens on open ground.
   */
  firstDefenseChunk: 2,
  craterField: { radius: [2, 4] as const, density: 0.45 },
  minefield: { radius: [1.5, 3.2] as const, density: 0.35 },
  /**
   * A wall across the whole field with gates (rows), bunkers a couple of tiles behind it, and a belt
   * of tank traps `trapsAhead` tiles in front of it.
   */
  fortLine: { gates: [2, 3] as const, gateWidth: [3, 4] as const, bunkers: [2, 4] as const, bunkerBehind: 2, trapsAhead: 3 },
  /** Belts of dragon's teeth: 2 columns deep in a checkerboard, across part of the field. */
  trapLine: { length: [8, 21] as const, gates: [1, 2] as const, gateWidth: 3 },
  hedgerow: { length: [5, 12] as const, gap: 0.1 },
  /** Crop fields (columns × rows); `hedged` of them are boxed in by hedgerows with a few gaps. */
  farm: { cols: [5, 10] as const, rows: [4, 8] as const, hedged: 0.6, gap: 0.15, yard: 0.7, silos: 0.6 },
  /** Frozen lakes: an ice sheet whose middle (`core` of its radius) is thin ice. */
  lake: { radius: [2.2, 4.5] as const, core: 0.55 },
  /** Drifts are blown out across the field (`stretch` times longer across than along). */
  snowdrift: { radius: [1, 2.5] as const, stretch: 1.8 },
  /** Factory halls (columns × rows) ringed by a road; `walled` of them inside a compound wall. */
  factory: { cols: [3, 6] as const, rows: [3, 5] as const, walled: 0.4 },
  /** Tank farms: a grid of fuel tanks (columns × rows of tanks, a road between each). */
  tankFarm: { cols: [2, 3] as const, rows: [2, 4] as const },
  /** Rail lines run along the direction of travel for a stretch of this many chunks, 1–2 tracks. */
  railStretch: 4,
  railTracks: [1, 2] as const,
  /**
   * An armored train's line (SPEC §4.4 Intercept): a hardened double track the whole length of the
   * battle, off to one side of the field (which side is the seed's). The train runs on the track
   * nearer the middle of the field; rows and gaps here are measured from that one.
   * - `twin`: rows from the train's track to the second track, on the narrow side, with gravel
   *   between them (so 2 is a three-row line, the width of its bridges).
   * - `meanRow`: its mean row, as a share of the field's width in from its side's edge.
   * - It wanders `wander` rows either side of that between knots `knotCols` apart, level for its
   *   first `levelCols` columns (the station), never within `edge` rows of a field edge.
   * - `riverFlat`: it runs level this many columns either side of a river's center (its bridge), and
   *   bends back to its own course no steeper than `riverSlope` rows a column.
   * - `crossover`: where the line changes sides of the field (`RailLineSpec.crossovers`), it runs
   *   straight across over `cols` columns, and the lane crosses it the other way. For the middle
   *   `under` of that (as a share of the way either side of the center) the line is underground:
   *   a tunnel with a portal `portal` columns deep over the line at each end, and whatever the
   *   battlefield has there on the ground between them, with the lane's road running over it.
   * - `rockClear`: rows either side of the line rock never covers (the tile each side of it is
   *   cleared of everything: the railbed). `laneGap`: the guaranteed lane's center stays at least
   *   this many rows from the train's track, on the wide side.
   * - `serviceRoad`: rows down the lane cleared of obstacles (deep water there is a ford), a road
   *   along their center: the train outruns a cruise, so the chase is at full speed the whole way,
   *   and scenery plowed at that speed would wear the treads out before the end.
   * - `smooth`: columns the train's path takes to cross from one row to the next.
   * - `fordWidth`: rows of the ford added on the wide side where a river has none there.
   * - `station`: a platform either side of the line from column `col`, `cols` long, with a station building
   *   `depth` rows deep behind it on the narrow side, a gap every `gap` columns.
   */
  railLine: {
    meanRow: 0.27,
    twin: 2,
    wander: 1.5,
    knotCols: 24,
    levelCols: 30,
    edge: 3,
    riverFlat: 8,
    riverSlope: 1 / 3,
    crossover: { cols: 18, under: 0.5, portal: 2 },
    rockClear: 2,
    laneGap: 7,
    serviceRoad: 5,
    smooth: 3,
    fordWidth: 4,
    station: { col: 4, cols: 24, depth: 2, gap: 6 },
  },
  /**
   * A river battle's river (SPEC §W3; sim/terrain/waterway.ts): a waterway the whole length of the
   * battle, off to one side of the field as an armored train's line is (the side is the seed's, or
   * the one asked for), crossing to the other side at each crossover. Rows here are counted in from
   * the river's own side of the field.
   * - `farBank`: tiles of land between the field's edge and the river (least, most).
   * - `width`: tiles bank to bank (least, most). The tile along each bank is the biome's
   *   `waterway.bank` (shallows; ice in the arctic), the rest the channel.
   * - Its banks step a row at a time, within the limits above, so it reads as slow bends: one step
   *   comes `step` columns after the last (least, most), so a bank holds its row at least that
   *   long; a bank does not step back within `back` columns of stepping out; and a step that moves
   *   the whole river over (both banks, the width kept) is `sway` times as likely as one of a
   *   single bank (the river widening or narrowing).
   * - `laneGap`: the lane's center keeps this many rows off the near bank (least, most), following
   *   each of the bank's steps over `follow` columns either side of it (under half of `step`'s
   *   least, so two never overlap). The bank's tiles lie within half a row of that, so with a least
   *   of 5 the lane's edge (3.5 from its center) is never over the water.
   * - `bankClear`: no dune stands within this many tiles of the river (along, across, or
   *   cornerwise): the desert river's bank is green, and the drawing looks for water as far
   *   (render/views/ground.ts, `VERGE.reach`).
   * - `crossovers`: where along the battle it crosses the field (shares of the way to the extraction
   *   line), as `TRAIN.crossovers` are for a line.
   * - `crossover`: at one, the river runs straight across the field over `run` columns (at 6 on a
   *   field of 21 rows it is 5.6 tiles of water to drive across, a crossing river's 4.6 to 7).
   *   Within `taper` columns of its middle the river is at its narrowest with its least far bank,
   *   so the land the hull leaves and the land it comes to share a window of rows (7 of 21) that the
   *   bridge spans, and no rock stands there. The lane holds mid-field for `flat` columns either
   *   side of the middle (the bridge and its road), and takes `ease` more to reach its own course
   *   beside the river. `bar`: columns of each reach, at its bend, that are shallow all the way
   *   across (the crossover's fords). `road`: columns past `flat` that the bridge's road is kept
   *   open through a town standing at its end.
   * - `shoal`: the one ford each reach has besides: `cols` columns shallow all the way across
   *   (least, most), at the reach's sharpest bend, and a bar thinning along the inside bank for
   *   `tail` columns either end. A reach shorter than `minReach` columns between its crossovers'
   *   tapers gets none.
   */
  waterway: {
    farBank: [2, 3] as const,
    width: [5, 6] as const,
    step: [8, 14] as const,
    back: 14,
    sway: 2,
    laneGap: [5, 6.5] as const,
    follow: 3,
    bankClear: 2,
    crossovers: [0.3, 0.65] as const,
    crossover: { run: 6, taper: 14, flat: 6, ease: 12, bar: 8, road: 8 },
    shoal: { cols: [5, 8] as const, tail: 6, minReach: 24 },
  },
  /** Dune ridges: long across the field (rows), shallow along it (columns). */
  dune: { across: [5, 12] as const, along: [1.2, 2.2] as const },
  /** Oilfields: a square patch (tiles a side) of derricks on a 3-tile grid. */
  oilfield: { size: [5, 9] as const },
  wreckField: { radius: [2, 4] as const, density: 0.18 },
  /** Old blast sites: glass inside `core` of the radius, craters out to its edge. */
  blastSite: { radius: [2.5, 4.5] as const, core: 0.45 },
  /** Mountain-pass cliff depth wanders between knots this many columns apart. */
  cliffKnotCols: 6,
  /**
   * Country roads (cosmetic going, SPEC §4.6 "Settlements"): one winds along a stretch of `stretch`
   * chunks between knots `knotChunks` chunks apart, at most `swing` rows either side of mid-field;
   * where the stretch before or after has none, it comes in from (or leaves by) a side of the field.
   * `stretch` must be a multiple of `knotChunks`. Roads across the field reach from a side at least
   * `crossMin` rows in.
   */
  road: { stretch: 4, knotChunks: 2, swing: 5, crossMin: 6 },
};

/** Tonnage limits (SPEC §4.5 bridges, §4.6 thin ice): what an overloaded tile does under the Behemoth. */
export const BEARING = {
  /** Thin ice loses this many hit points a second per 100% overload (tons over the limit / limit). */
  crackRate: 60,
  /** Tread damage from the jolt when a bridge collapses under the hull. */
  collapseTreads: 4,
};

/** Explosive terrain (SPEC §4.6: fuel tanks, minefields) reaching the Behemoth. */
/** Skis (SPEC §7.4 ski troops; `UnitMobility` 'ski'; the weave is the behavior's, `WeaveDef`). Provisional (M3). */
export const SKI = {
  /** Off snow and ice, a skier's speed is its foot speed on that ground times this (about a squad's pace). */
  offSnow: 0.3,
};

/**
 * Evasive units (SPEC §7.4 ski troops, a behavior's `weave`): the Behemoth's fire control can't track
 * one that's weaving. Its automatic weapons hold fire until the unit has held a line for `settle`
 * seconds since its last jink, and then spread `autoSpread` times wider at it (beams too). Manual
 * fire is the player's own aim, and takes no penalty.
 */
export const EVASION = {
  settle: 0.55,
  autoSpread: 8,
};

/** Spider walkers (SPEC §7.4; `UnitMobility` 'walker', behavior `stalker`). Provisional (M3). */
export const WALKER = {
  /** Its pace over standing structures (buildings, walls, bunkers, factory halls, tanks): it clambers over. */
  climb: 0.4,
};

/**
 * A legged hull (SPEC §5.5, the Strider; sim/strider.ts). Where its feet are is a fixed pad under each
 * working leg, centered on the leg's first anchor: only what a pad covers is crushed, and a mine goes
 * off only under one. The stepping is drawn only.
 */
export const LEGS = {
  /** A foot pad's side (units), square and turned with the hull. */
  footPad: 6,
};

/** A bomb truck's bomb (SPEC §7.4; its size and damage in `EnemyDef.bomb`). Provisional (M3). */
export const BOMB = {
  /**
   * Within this far of the hull it's a contact (a truck's center is up to its radius off the hull
   * when it touches): the arc it touches takes `contact` of the damage (the ram plow first, on the
   * front) and the treads `treads`. Farther off, the hull takes a blast's usual share
   * (`TERRAIN_BLAST.hull`).
   */
  reach: 8,
  contact: 0.5,
  treads: 0.15,
  /** Within this far of the hull a charging truck's strobe quickens (the reactor fuse's last half second). */
  close: 50,
};

export const TERRAIN_BLAST = {
  /** Share of the damage at the blast's edge (full at the center). */
  edge: 0.5,
  /** Share the hull takes on the arc facing a blast beside it. */
  hull: 0.35,
  /** Share the treads take from a blast under the ground box (a mine, a tank plowed into). */
  under: 0.3,
};

// ── Trailer ─────────────────────────────────────────────────────────────────────────────────────

/**
 * Civilian traffic (SPEC §4.6; sim/civilians.ts): parked cars with someone at the wheel pull out
 * and flee as the Behemoth nears.
 * - `share`: of the parked cars that do. `alarm`: how far ahead of the hull (units) a driver takes
 *   fright, each somewhere between the two.
 * - `speed`, `accel`: faster than a cruise (36), slower than a surge (64). `cornering`: share of
 *   its speed a car keeps through a turn. `radius`: its size against the hull that runs it down.
 */
export const CIVILIANS = {
  share: 0.5,
  alarm: [110, 230] as const,
  speed: 52,
  accel: 70,
  cornering: 0.45,
  radius: 5,
};

/** The tow (SPEC §5.5). */
export const TRAILER = {
  /**
   * Where the tow bar pivots on the hull's centerline: 0 = at the hitch on its rear (as it was
   * until Nov 2026: the hull's tail swings out on every turn, and a bar pinned there whipped the
   * trailer to its limit each way when the hull weaved), 1 = under the hull's center, so the
   * trailer follows the track the hull drives and the tail swings ahead of it on a loose bar.
   */
  pivot: 1,
};

/** The combat drones in flight (SPEC §5.5 "Drone bays"); their numbers are their bays' (content/trailer.ts). */
export const DRONE_FLIGHT = {
  /**
   * Share of a drone's speed it spends going round its circle (a sentinel's round the machine, a
   * hunter's round its prey); the rest keeps it up with whatever it circles.
   */
  orbitPace: 0.5,
};

/** Jettison and the trailer's cook-off (SPEC §5.5). */
export const TRAILER_MINE = {
  /** Seconds the jettison key must be held. */
  jettisonHold: 0.5,
  /** A jettisoned trailer coasts to a stop (units/s²). */
  decel: 40,
  /** Seconds before an enemy nearby sets it off (so it doesn't go off against the hull). */
  armDelay: 1.5,
  /** An enemy this close (units, to its center) sets it off after `fuse` seconds. */
  trigger: 36,
  fuse: 0.3,
  /** It blows on its own this long after it's dropped. */
  life: 12,
  /** Share of the blast damage at its edge (full at the center). */
  edge: 0.5,
  /** Wrecked while hitched: share of the blast the Behemoth's rear takes. */
  hitched: 0.35,
};

// ── Camera ──────────────────────────────────────────────────────────────────────────────────────

/**
 * Camera-follow frame (SPEC §4.2; field meanings in `FrameConfig`, sim/frame.ts). Anchors are
 * fractions of the frame from its trailing edge; rates are per second.
 */
export const CAMERA = {
  // Low in the frame: the vertical view is short, so leave as much room ahead as possible.
  anchor: 0.25,
  rearAnchor: 0.42,
  anchorShiftRate: 0.1,
  followRate: 0.9,
  maxAnchor: 0.55,
  centerRate: 1.2,
};

// ── Light (drawing only) ────────────────────────────────────────────────────────────────────────

/**
 * The light's drawing numbers (SPEC §11.5), read only by the drawing (render/light/; worked at quality
 * full and low, `?quality`): nothing in the sim reads them, and a battle plays the same whatever they are. Light is a multiplier
 * on a surface's own colour: 1 is the colour as painted, 2 the most the picture can hold. Read live,
 * so the dev console's Tweaks change the picture as you look.
 */
export const LIGHT = {
  /** The stepped look: how many steps a surface's own colour is divided into. */
  steps: 5,
  /** How much of a light's direct light a shadow takes away (1 leaves only the sky and the other lights). */
  shadow: 0.6,
  /** The least light anywhere by day, so a unit in shadow is still seen and read (by night it is `nightLeast`). */
  least: 0.22,
  /**
   * The least light anywhere by night, with no veil over the moonlight: what a slope turned from
   * the moon in a moon shadow still takes. Under the moon's own sky (`sun.night.sky`), so the
   * moon's shadows keep their sky and stay soft and faint; a unit the sim shows in one is still
   * told from the ground (tests/render/nightSmoke.test.ts states by how much). A first guess.
   */
  nightLeast: 0.08,
  /** How many of the battle's lights throw shadows at once (the strongest); the rest glow without. */
  casters: 8,
  /**
   * At the light's quality low (`?quality=low`), how many throw shadows: the same lights, the same
   * look, fewer shadows, which are most of the light's cost on the GPU (stage 1's measure: 0.18 ms
   * a frame with the sun alone, 1.1 with eight lights throwing them). 3 leaves the hull's three
   * spotlights theirs by night; the headlights then throw none. A first guess.
   */
  lowCasters: 3,
  /**
   * The start's light check (render/light/lightChoice.ts, FEATURES §12 "The light chosen at the start"):
   * the most the light alone may take, in ms, worked once over a battle's frame at full and waited
   * for (the middle of the check's tries), for a page with no `?quality` to start with it. Over it,
   * the page starts with the light off. One frame at 60 a second: over it the light alone can never
   * hold 60. Provisional, until the Ryzen 7's `?perf` report is in (2026-12-21: 2.5 ms on the M5
   * Pro's card, about 50 in software).
   */
  tooSlow: 16.7,
  /**
   * The light's rate chosen by itself (render/light/rate.ts, FEATURES §12 "The light a frame late, or
   * every other frame"): the most the hand-over of the light's picture to the game's may take, in ms
   * (the middle of a battle's first frames timed, at every), for a page with no `?lightrate` to stay
   * at every. Over it, the page hands the picture over a frame late (late), where it no longer waits
   * for the graphics card. Provisional (2026-12-22: 0.01 ms in Chromium on the M5 Pro, 2.8 in
   * Firefox there, about 4.5 in Firefox on an M1).
   */
  slowHandOver: 1,
  /**
   * The tallest anything may stand, in game pixels over the lowest the ground goes: a picture that
   * says more is cut off there. 64 holds a city block of a dozen storeys (about 50) and the
   * Monolith's deck with room over them; nothing taller would show for it, since a shadow is cut at
   * 96 px, which a thing 39 px tall reaches under the morning's and the afternoon's sun and one
   * 72 tall under the moon. A height is held to a 65,280th of this (a thousandth of a pixel), so
   * the ground's gentlest slope is lit without steps; an underside, and what stands beneath one, to
   * a 255th (a quarter of a pixel).
   */
  top: 64,
  /**
   * With the light worked (quality full or low), how dark the night condition's old veil is drawn
   * over the moonlight: 0, none, and nothing of it worked a frame (the night is the moon and what
   * is alight). Raised in the Tweaks, the veil comes back at once at that strength, with its pool
   * of sight and its holes, to see the two together. At off it is drawn at 0.8 whatever this is.
   */
  veil: 0,
  /**
   * The sun's one arc through the sky (the user's call, Dec 20, 2026), and the moon's: it rises on
   * the right of the screen, stands due ahead (straight up the screen) at its top, and sets on the
   * left, so every shadow falls down the screen or across it, toward the player. `noon` is how
   * high its top is, in degrees over the horizon, well short of overhead: at 48 a thing's shadow at
   * noon is nine tenths as long as the thing is tall.
   */
  arc: { noon: 48 },
  /**
   * The sun at each time of day, and the moon by night. `along` is where it stands on the arc, in
   * degrees from its top: -90 is rising on the right, 0 is noon, 90 is setting on the left (60
   * from the top it is 22 degrees up, 21 degrees ahead of square across the screen). Then its
   * `color` and `strength` (what its light on open level ground adds), and `sky`, the light that
   * fills every shadow. Open ground takes `sky` + `color` × `strength`.
   */
  sun: {
    morning: { along: -60, color: [1, 0.86, 0.64], strength: 0.74, sky: [0.26, 0.3, 0.38] },
    noon: { along: 0, color: [1, 0.98, 0.93], strength: 0.72, sky: [0.3, 0.31, 0.34] },
    afternoon: { along: 60, color: [1, 0.68, 0.42], strength: 0.78, sky: [0.26, 0.27, 0.36] },
    // The moon, set for a night with no veil over it: open ground about three tenths as bright as at noon, its shadows soft and faint (they keep its sky).
    night: { along: 35, color: [0.62, 0.74, 1], strength: 0.24, sky: [0.1, 0.12, 0.18] },
  },
  /**
   * The one fixed light every picture is lit once by (SPEC §11.5 "Outside the battle", "Slow
   * machines and old browsers"): what a battle at quality off (and a browser without WebGL2) draws
   * with no light worked a frame, and what the screens outside the battle show, at every quality.
   * From the upper left, as the old art was lit: `bearing` in degrees clockwise from up the screen
   * (-45: the upper left), `elevation` in degrees over the horizon; `color`, `strength`, and `sky`
   * as a sun's (level open ground takes `sky` + `color` × `strength`, about 1: its colour as
   * painted). Read when the pictures are lit, at boot and as a battle first needs a biome's sheets:
   * a change in the Tweaks shows in what is lit after it. First guesses.
   */
  once: { bearing: -45, elevation: 45, color: [1, 0.97, 0.9], strength: 0.72, sky: [0.3, 0.31, 0.34] },
  /**
   * What the battle's own lights do (SPEC §11.5 "The lights"): each brightens what it falls on by
   * `strength` (the surface's own colour, more of it: grass goes a brighter green), and lays
   * `add` × `strength` of its own `color` over the surface besides (grass goes orange under an
   * orange blast; past 1, on toward white). So `strength` is kept low and `add` does most of the
   * work: the other way round a blast on grass is lime. 0 adds nothing; the sun and the moon
   * never add.
   *
   * An explosion: it reaches `reach` times its blast radius (at least `min` px), `z` px over what it
   * stands on, at full `strength` while the fireball swells, then fades over `after` seconds.
   */
  blast: { reach: 2.5, min: 30, z: 7, strength: 0.5, add: 0.8, after: 0.3, color: [1, 0.52, 0.2] },
  /** A muzzle flash, for as long as the flash is drawn: a main gun's (`big`), any other gun's (`small`), a rifle's. `z` px over the barrel. */
  flash: {
    z: 2,
    add: 1,
    color: [1, 0.8, 0.45],
    big: { reach: 70, strength: 0.5 },
    small: { reach: 36, strength: 0.35 },
    rifle: { reach: 20, strength: 0.25 },
  },
  /**
   * The heavy laser tower's beam: light along its length, `reach` px to either side, `z` px up (it comes down from the head to
   * the ground), beginning `clear` px out from the emitter, so the tower throws its own shadow away from its beam.
   */
  beam: { reach: 56, z: 9, clear: 5, strength: 0.4, add: 1.1, color: [1, 0.36, 0.86] },
  /** The dev console's eight test lights, in a ring `ring` px round the hull. */
  test: { ring: 74, reach: 110, z: 10, strength: 0.5, add: 0.6 },
  /**
   * The Behemoth's spotlights by night (SPEC §11.5 "Searchlights"; the user, Dec 20, 2026: "at night
   * the behemoth should send out spotlights, it's not trying to hide"): a pale, slightly cool white,
   * each lamp `strength` strong and laying `add` of its own colour over what it falls on (kept low:
   * where the three overlap they sum). `spread` and `edge` are a beam's width and its soft edge, in
   * degrees; `reach` how far it carries (px), never past what the sim lets the player see by night;
   * `z` how high the lamp stands over the ground, clear of what carries it.
   *
   * `prow`: two on the prow's shoulders, `inset` px back from the hull's front and `side` px either
   * side of its centerline, each turned `splay` degrees outward. `turret`: one on the main turret's
   * roof, `forward` and `side` px from its pivot (beside the barrel, which would shade a beam from
   * over it), following its aim.
   */
  lamps: {
    color: [0.86, 0.93, 1],
    strength: 0.7,
    add: 0.2,
    prow: { inset: 7, side: 6, splay: 6, z: 10, reach: 150, spread: 44, edge: 14 },
    turret: { forward: 8, side: 6, z: 16, reach: 170, spread: 26, edge: 10 },
  },
  /**
   * A vehicle's headlights by night (SPEC §11.5 "Headlights"; the user, Dec 20, 2026: "vehicles
   * should have headlights at night too"): a pair of short beams ahead of it, warmer, dimmer, and
   * shorter than the hull's spotlights, so those still read as the strong ones. `spread` and `edge`
   * in degrees, `reach` in px. `kinds`: the vehicles that have them (by enemy id: every wheeled,
   * tracked, and hover vehicle the enemy drives; not the spider walker), and where each one's lamps
   * are: `forward` and `side` px from its middle (one either side, at its nose), `z` px over the
   * ground, over whatever of it stands in their beams (its gun, its point defense) so it shades
   * none of its own light.
   */
  headlights: {
    color: [1, 0.84, 0.56],
    strength: 0.4,
    add: 0.15,
    reach: 52,
    spread: 38,
    edge: 18,
    kinds: {
      lightTank: { forward: 7.5, side: 2.5, z: 7 },
      commandJeep: { forward: 6.5, side: 2.5, z: 4.5 },
      heavyTank: { forward: 8.5, side: 2.5, z: 7.5 },
      apc: { forward: 9.5, side: 3, z: 4.9 },
      missileLauncher: { forward: 8.5, side: 2.5, z: 7.1 },
      mobileRadar: { forward: 8.5, side: 2.5, z: 7.1 },
      // The radar's truck: its cab, its lamps; the mast's bars turn well behind them.
      scrambler: { forward: 8.5, side: 2.5, z: 7.1 },
      siegeTank: { forward: 14.5, side: 4, z: 9.3 },
      twinSiegeTank: { forward: 14.5, side: 4, z: 9.5 },
      barrageTank: { forward: 14.5, side: 4, z: 5.2 },
      mobilePost: { forward: 13.5, side: 4, z: 4.9 },
      hauler: { forward: 10.5, side: 2.5, z: 6 },
      mineLayer: { forward: 6.5, side: 2, z: 5 },
      gunTruck: { forward: 6, side: 2, z: 8.7 },
      bombTruck: { forward: 7.5, side: 2.5, z: 6.8 },
      hovercraft: { forward: 6, side: 2.5, z: 2.9 },
      // On its front face either side of the front socket, over the front corner mounts' muzzles facing ahead.
      hedgehog: { forward: 10.5, side: 4, z: 5.6 },
      // On its bonnet's front, over the projector's nozzle facing ahead.
      scorcher: { forward: 5.5, side: 2, z: 5.4 },
      // The armored train's engine drives with its lamps on: a pair on its plow, ahead of its nose's sides. The cars behind it have none.
      trainEngine: { forward: 24, side: 3, z: 4.4 },
    },
  },
  /**
   * The civilian traffic's headlights by night (SPEC §11.5 "Headlights"; render/light/lights.ts
   * `trafficLights`): a pair ahead of each car under way, the enemy's headlights made smaller (a
   * touch paler, shorter, dimmer than a jeep's), so a town by night has small pools moving along its
   * streets. `spread` and `edge` in degrees, `reach` in px. Where the lamps are, from the parked
   * car's own picture (render/lit/terrain/roads.ts `car`: 9 px long, 5 wide, its bonnet 2.6 up):
   * `forward` px from its middle to its nose, `side` px either side, `z` px over the road. `most`:
   * how many cars at most are lit, the nearest the hull first. They throw no shadows. They are the
   * last lights to be given room: `spare` is how many of the layer's held places they leave free
   * beside what every other light takes, so they ease out before a light that outranks them needs
   * a place (render/light/pilot.ts). First guesses.
   */
  traffic: {
    color: [1, 0.87, 0.64],
    strength: 0.3,
    add: 0.12,
    reach: 40,
    spread: 34,
    edge: 16,
    forward: 4.5,
    side: 1.5,
    z: 3,
    most: 6,
    spare: 2,
  },
  /**
   * The streetlights (SPEC §11.5 "The lights" *Streetlights*; the posts: render/light/streetLamps.ts; the
   * light: render/light/streets.ts, the pools: render/light/pools.ts). `spacing`: game pixels along a
   * street from one post to the next, the sides alternating (about seven of the parked car's 9-px
   * lengths). `alight`: the wasteland's share of its posts that still light (the rest stand dead).
   *
   * Each working lamp is a light all round, hung at its post's own height over the road: `color` (a
   * paler warm than fire and than the headlights), `strength`, `add` of its colour laid over what it
   * lights, `reach` px, so the road straight under a lamp is about three times as bright as the
   * moonlit road and midway between two (half `spacing` from each) about a quarter brighter. The
   * wasteland's alight ones are `sick`: a greenish pale, a little weaker, and they flicker
   * (`flicker`: each lamp's time cut into spans about `cell` s long; a span holds, or by `dip` of
   * them dips by `depth` and comes back, or by `stutter` of them goes out one to three times, each
   * `out` s, `gap` s apart at half, and catches again over `catch` s). The `full` lamps nearest the
   * hull are full lights through the fade (the rest are cheap pools that look the same on bare
   * road): they take a shadow after the headlights, and leave `spare` of the layer's held places
   * free, as the traffic does. A felled lamp goes out over `fall` s. First guesses.
   */
  street: {
    spacing: 64,
    alight: 1 / 12,
    color: [1, 0.93, 0.78],
    strength: 0.4,
    add: 0.15,
    reach: 37,
    sick: { color: [0.8, 1, 0.7], strength: 0.32, add: 0.12 },
    flicker: { cell: 1.2, dip: 0.25, stutter: 0.15, depth: [0.25, 0.5], out: [0.05, 0.12], gap: [0.06, 0.16], catch: 0.2 },
    full: 4,
    spare: 2,
    fall: 0.2,
  },
  /**
   * The lit buildings by night (SPEC §11.5 "The lights" *Lit buildings*; render/light/litBuildings.ts places
   * them, render/light/windows.ts lights them): `share` of the buildings that could be lit have their
   * lights on, the same ones all battle (the wasteland's one in `lantern.share`). Seen from above the
   * light shows only where it gets out, each a cheap pool on the ground (never a full light, never a
   * shadow), kept to the open side of its wall:
   * - `wall`: under a window or at a door, a warm pool at the wall's foot (lamplight in a room:
   *   deeper than a streetlight's pale warm, a little yellower than fire), `reach` px out (about a
   *   car-length and a half), `z` px up, `strength`, and `add` of its colour laid over what it lights.
   *   A one-tile building has one, and by `second` a second on another wall, the first on a wall that
   *   faces a road by `door` where it has one. A longer one has a place every `pace` px of wall with
   *   ground at its foot, each lit by `lit`, never every one, at least one, `most` at most.
   * - `yard`: a lamp on the wall over a door or a yard: one wider, paler pool (about a streetlight's
   *   size at two thirds of its strength).
   * - `roof`: a soft glow on the roof (a skylight's, a lantern's, or along the roof's middle), the
   *   wall pool's colour, dimmer, kept to the building's own roof. `extra` of the lit big buildings have
   *   a yard lamp or a roof light.
   * - `lantern`: the wasteland's one in thirty: one or two small dim pools the orange of a lantern or
   *   a fire indoors, never a yard lamp or a roof light.
   * A building hurt, crushed, set alight, or come under the Monolith goes out, every pool together,
   * over `fall` s. First guesses.
   */
  building: {
    share: 0.4,
    pace: 18,
    lit: 2 / 3,
    most: 6,
    second: 0.5,
    door: 0.75,
    extra: 0.5,
    wall: { color: [1, 0.74, 0.42], strength: 0.4, add: 0.16, reach: 14, z: 3 },
    yard: { color: [1, 0.86, 0.66], strength: 0.27, add: 0.1, reach: 37, z: 6 },
    roof: { color: [1, 0.74, 0.42], strength: 0.16, add: 0.05, reach: 9, z: 4 },
    lantern: { share: 1 / 30, color: [1, 0.6, 0.26], strength: 0.18, add: 0.08, reach: 10, z: 2 },
    fall: 0.2,
  },
  /**
   * The searchlights by night (SPEC §11.5 "The lights" *Searchlights*; render/light/searchLamps.ts moves
   * them, render/light/searchlights.ts lights them): the Monolith's three and a Breach wall's, each a
   * spotlight that throws shadows, `color` a cool white bluer than the hull's lamps, laying `add` of
   * it over what it lights.
   * - The beam wanders over its own arc on its own (`wander`: from one resting place to the next,
   *   `pace` degrees a second at its fastest, eased in and out, lingering `linger` s at each); when the
   *   hull's middle comes within its kind's `find` of its reach it swings onto it and holds it, aimed
   *   where the hull was `lag` s before, until the hull is past `lose` more of its reach, then eases
   *   back. It never
   *   turns faster than `turn` degrees a second, nor gathers or sheds its turn faster than `swing`
   *   degrees a second each second, and closes on what it aims at over about `ease` s.
   * - `mono`: three on the Monolith's crest, `back` px behind its prow line, `z` px up (its deck is
   *   56 over its foot of 1.2), at its middle and `side` px either side of it (between the treads on
   *   every field, clear of its running lamps and gun ports). Each wanders `half` degrees either side of its own heading, the middle one
   *   straight ahead and the side ones `apart` degrees out; it never aims more than `most` degrees off ahead,
   *   so no beam falls on the deck beside or behind it. `reach` px (about three times the hull's turret
   *   lamp: twice its first 340 at the user's word, Dec 28, 2026, "the lights on the monolith should
   *   reach 100% further, and lockon to the behemoth that much further as well", then a quarter off that,
   *   510, at his "reduce the monolith searchlights just a little, so that the player can get to where
   *   they are in searching pattern and not on the behemoth", the most the director's brief allowed, then
   *   450 at his word on his look, Dec 29, 2026, "reduce a bit more to 450", where a Class II at the
   *   lead's ceiling is let go by the middle beam too, by under a pixel; the
   *   beam's light falls off over the whole of it, so it is brighter at every distance than at 340),
   *   `spread` and `edge` degrees wide, `strength`. `find`, left, middle, right, as shares of the reach
   *   (so they follow it: 288, 333, and 252 px, from 218, 252, and 190 at 340): the middle finds the hull
   *   first as the Monolith closes, then the left, then the right, so one beam on the hull, then two, then
   *   three, tell how close it is. Dead, they go out over `fall` s.
   * - `wall`: one on each of a Breach wall's chosen positions, `front` px out from its middle toward
   *   the approach, `z` px over the ground by what it was planned to hold (a gun emplacement, a weapon
   *   tower, a rocket bunker, a howitzer pit: just over the top of its face), wandering `half` degrees
   *   either side of straight down the approach, tilted up to `tilt` degrees by its own number. Its
   *   position destroyed, it is handed no more and goes out through the light's fade over
   *   `LIGHT.fade.seconds`, as a felled streetlight does.
   * First guesses, but the Monolith's reach, set by what it must do (docs/features/12-searchlights.md
   * "Searchlights").
   */
  search: {
    color: [0.72, 0.84, 1],
    add: 0.12,
    lose: 0.1,
    lag: 1 / 3,
    turn: 80,
    swing: 220,
    ease: 0.25,
    wander: { pace: [9, 18], linger: [0.25, 1.6] },
    mono: { back: 35, z: 59, side: 72, half: 26, apart: 20, most: 70, reach: 450, find: [0.64, 0.74, 0.56], spread: 18, edge: 8, strength: 0.45, fall: 1 },
    wall: { front: 7, z: { gunEmplacement: 5, weaponTower: 11, rocketBunker: 5, howitzerPit: 4.2 }, half: 48, tilt: 12, reach: 255, find: 0.7, spread: 22, edge: 8, strength: 0.7 },
  },
  /**
   * What burns, as light (SPEC §11.5 "The lights": fire and burning wrecks; render/light/fires.ts):
   * a burning tile (a wood, a hedge, a house, fuel on the ground, a wreck), a burning unit, a
   * burning train car. Fires near one another are gathered: every fire in a square `cell` px on a
   * side (fixed to the ground) is one light at their middle, so a burning district is a few big
   * lights; a unit and a train car, which move, are each a light of their own. However many burn,
   * the layer is handed at most `most` fire lights (and `plasma.most` of plasma), the biggest; one
   * that comes into or leaves those few eases in or out over `slot` seconds, and one already among
   * them holds its place against another until that one is `keep` times bigger.
   *
   * A light's size is the sum of what burns in it (`size`, by what it is: a building 1, a hedge a
   * third of that, as the drawn flames are; a unit by its radius in px). Its `strength` grows
   * with that sum toward `strength` and no further (`gather`: the sum at which it has come about
   * two thirds of the way), so more fires together are brighter than one and never white; its
   * colour goes from `color` (the flames' orange) toward `big` (their amber) the same way. It
   * reaches `reach` px, `grow` px more for each square root of its size, and `spread` times how
   * far its fires lie from its middle, so it lights what burns in it and a street's width round.
   * It stands `z` px over what burns (over the roofs it burns on, so its own block does not shade
   * it), climbing or sinking no faster than `climb` px a second. A fire's part comes up over
   * `rise` seconds as it catches and goes down over `fall` as it dies (fuel and a wreck over
   * their last `fall` seconds). It breathes: its strength wanders by up to `breath` of itself,
   * slowly and unevenly, never in step with another's (`pace` 1 is the speed as made; 2 twice it).
   * First guesses.
   */
  fire: {
    most: 8,
    cell: 64,
    slot: 0.8,
    keep: 1.25,
    // FLAME_RAMP's orange and amber bands (render/effects/flameField.ts), as the flames are drawn.
    color: [0.949, 0.475, 0.165],
    big: [1, 0.69, 0.227],
    strength: 0.55,
    gather: 1.6,
    add: 0.6,
    reach: 24,
    grow: 10,
    spread: 0.5,
    z: 8,
    climb: 30,
    rise: 1,
    fall: 1.2,
    breath: 0.18,
    pace: 1,
    size: { building: 1, forest: 0.7, hedgerow: 0.35, car: 0.3, fuelTank: 1.3, fuelStation: 1.2, derrick: 1.2, fuel: 0.45, wreck: 0.6, train: 0.9, unit: 0.07 },
  },
  /**
   * Plasma as light (SPEC §11.5 "The lights": plasma, burning and pooled): a pool on the ground,
   * and the plasma burning on the hull's treads or the trailer while they are over one. Its own
   * violet (`color`: the pools' as drawn, render/palette.ts `plasma`), and steadier than fire
   * (`breath`). Pools near one another are gathered as fires are (never with them), at most
   * `most` of them handed on (apart from fire's, so a burning town never leaves a pool dark); what
   * burns on the hull moves with it and is a light of its own. The numbers
   * mean what `fire`'s do: `size.pool` a px of a pool's radius (the plasma thrower's, 13 px, is
   * 0.65), `size.tread` the treads or the trailer over a pool. A pool's light goes down as its
   * picture fades. First guesses.
   */
  plasma: {
    most: 3,
    color: [0.706, 0.361, 1],
    strength: 0.45,
    gather: 1,
    add: 0.8,
    reach: 18,
    grow: 12,
    spread: 0.5,
    z: 4,
    rise: 0.4,
    fall: 0.6,
    breath: 0.05,
    pace: 1,
    size: { pool: 0.05, tread: 0.5 },
  },
  /**
   * What section 3 left unlit, as small warm lights (render/light/drawn.ts `flamesOf`, fires.ts): an
   * enemy vehicle burning at critical damage, each of the hull's own parts that burns (a part, the
   * trailer's included, at critical, at each place on it its flames come from), a flamethrower's
   * stream (the hull's, and the enemy's in its blue, `hot`) for as long as it is drawn, and the
   * Monolith's wreck along its face while its view burns it. Each is a light of its own, never
   * gathered; at most `most` of them are handed on (apart from fire's and plasma's few, and after
   * them), none throws a shadow. The numbers mean what `fire`'s do; `size` by what burns. Their
   * colour is the flames' (`fire.color`), the enemy's stream the blue flame's (`HOT_RAMP` at heat
   * 142, render/effects/flameField.ts). First guesses.
   */
  flames: {
    most: 4,
    color: [0.949, 0.475, 0.165],
    hot: [0.322, 0.722, 1],
    strength: 0.4,
    gather: 0.8,
    add: 0.6,
    reach: 16,
    grow: 10,
    spread: 0,
    z: 6,
    rise: 0.4,
    fall: 0.6,
    breath: 0.18,
    pace: 1.3,
    size: { vehicle: 0.35, part: 0.3, stream: 0.7, wreck: 0.8 },
  },
  /**
   * Every laser and energy beam as a line of light along it, for as long as it is drawn, its
   * strength the picture's own as it holds and fades (render/light/drawn.ts `beamLights`): the
   * hull's lasers by size (`pulse` S, `beam` M, `heavy` L), point defence by laser (`pd`: the
   * hull's, a sentinel drone's, a spider walker's), and the arc weapons' bolts along their legs
   * (`arc` the arc projector, `tesla` the tesla coil). Each kind its `color` (as its picture is
   * drawn: render/palette.ts `glow`, or `glowHot` for the beam laser and point defence), `reach` px
   * to either side (narrow: about a tile), `strength`, and `add`. The line starts `clear` px out
   * from the muzzle as drawn and stands `z` px over the ground there. Where it lands a light of its
   * own, `end`: its reach and strength times the line's, `z` px over what it lands on, so the beam is
   * brightest there and lights a little wider. The laser tower's beam is `beam` above, as passed.
   * First guesses.
   */
  beams: {
    clear: 3,
    z: 8,
    end: { reach: 1.6, strength: 0.8, z: 3 },
    pulse: { color: [0.373, 0.949, 1], reach: 14, strength: 0.4, add: 1 },
    beam: { color: [0.878, 1, 1], reach: 16, strength: 0.45, add: 0.9 },
    heavy: { color: [0.373, 0.949, 1], reach: 20, strength: 0.55, add: 1 },
    pd: { color: [0.878, 1, 1], reach: 12, strength: 0.35, add: 0.9 },
    arc: { color: [0.373, 0.949, 1], reach: 18, strength: 0.5, add: 1 },
    tesla: { color: [0.373, 0.949, 1], reach: 12, strength: 0.35, add: 1 },
  },
  /**
   * The reactor's glow as a light on the hull, where its glow is drawn, in its cyan (`glow`):
   * `strength` times what the picture shows (its charge and slow pulse; render/hulls/compositor.ts
   * `glowShown`), `reach` px round, `z` px over the deck; while the fuse burns, at full and `blaze`
   * times as far. No shadow. Small: by night the deck and a little ground, by day hardly seen.
   */
  reactor: { color: [0.373, 0.949, 1], strength: 0.35, add: 0.8, reach: 22, z: 2, blaze: 2 },
  /**
   * The EMP's pulse as light rolling out with its ring's front (render/effects/effects.ts `empRing`):
   * `lights` lights round the front, in the ring's cyan (`glow`), each `reach` times the gap
   * between two of them (at least `min` px), `z` px over the ground; at full while the front
   * crosses, then going down with the edge it leaves. No shadows.
   */
  emp: { lights: 8, color: [0.373, 0.949, 1], strength: 0.5, add: 1, reach: 0.75, min: 24, z: 4 },
  /**
   * The reactor's detonation, the biggest light in the game: at the hull's last place, `z` px up,
   * reaching `reach` px (the whole view and more), first among the lights and first for shadows,
   * so everything on screen throws a long hard shadow away from it (as long as the light package's
   * 96 px cut lets it). `strength` (past the noon sun's 0.72) for `hold` seconds, white-hot, then
   * down over `fall` seconds as it cools through the fireball's colours (`FLAME_RAMP`,
   * render/effects/flameField.ts). `sheet`: how strong the white sheet over the whole screen starts with the
   * light worked (it is 1 at off, as before the light).
   */
  detonation: { strength: 1.6, add: 0.4, reach: 480, z: 18, hold: 0.12, fall: 1.5, sheet: 0.25 },
  /**
   * No light pops (render/light/fade.ts): every light handed to the layer eases its place (its
   * share of its strength) and its shadow toward what the ranking wants by no more than a frame's
   * share of `seconds`. Of the layer's 32 places `flashes` are kept for flashes (a blast, a muzzle
   * flash, the detonation), so one going off never pushes another out at once. A
   * line already handed keeps its place against a stronger beam until that one is `keep` times
   * stronger.
   */
  fade: { seconds: 0.2, flashes: 8, keep: 1.25 },
  /**
   * By night, how long a unit the dark hid takes to come up from nothing to fully drawn when the
   * sim shows it, and to go out again when it hides it: the picture's only; the sim's sight and its
   * timing are untouched (the user, Dec 21: "things hidden by the dark should fade in before
   * becoming fully visible, no abrupt snap visible"). A first guess.
   */
  reveal: { seconds: 0.33 },
  /**
   * By night, a unit the sim shows because it fired (it gave itself away: `CONCEALMENT.afterFire`)
   * carries a small warm light while it is shown so, the veil's glow on it before: `strength` (and
   * `add` of its `color`) at the shot, going down as its exposure runs out, `reach` px past its
   * own radius, `z` px over its ground. No shadow; eased in and out by the fade. A first guess.
   */
  exposed: { color: [1, 0.8, 0.45], strength: 0.35, add: 0.3, reach: 14, z: 8 },
  /**
   * Smoke and the light (render/effects/smokeShade.ts, render/effects/flameLayer.ts). Thick smoke shades the ground
   * and the enemy's units under it: at most `shade` of the light taken off where it is thickest by
   * day (held so nothing under it falls below the least light: at noon all of it, in the morning
   * and the late afternoon, under a dimmer sky, less), by night the moon's share of that, hardly
   * seen. Smoke thinner than `wisp` (its density, 0 to 255, over four game pixels square) gives
   * none; it deepens to full at `thick`. The shade falls a little away from the sun, as from smoke
   * standing `lean` px over the ground. By night the smoke's own grey is `night` of itself, so away
   * from a fire it is a dark shape; over one it takes the fire's light. First guesses.
   */
  smoke: { shade: 0.25, wisp: 40, thick: 140, lean: 4, night: 0.55 },
  /**
   * A storm's overcast (SPEC §11.5 "Storms"; render/light/lights.ts `overcast`): the battle's own
   * time of day dimmed and flattened, by how hard the storm blows. `calm` is the light between
   * squalls, `squall` at a squall's height; between them it follows the squall's own build and
   * decay. In each: `sun`, the share of the clear sun's strength left (its shadows as deep as it is
   * strong); `open`, how bright open ground is as a share of the same time's clear light, made up
   * by raising the sky's light (never lowered); `least`, the least light times this; `high`, how
   * far the sun is lifted toward straight overhead, so shadows are short; `tint`, how far the sun's
   * and the sky's colour lean toward the storm's own (the haze's, render/effects/weatherView.ts `STORM`),
   * its brightness kept. `ease`: seconds the light takes to come into a storm or out of it when the
   * dev console switches the weather (a squall's own ramp is slower than this and is followed
   * exactly). `haze`: how thick the storm's haze is drawn over the light, as a share of how the
   * weather drew it before the light (1); thinner below 1. At off the haze is drawn whole whatever
   * this is. First guesses.
   */
  storm: {
    // Between squalls a thin overcast: the sun plainly there, its shadows a little fainter and shorter.
    calm: { sun: 0.8, open: 0.88, least: 1.1, high: 0.1, tint: 0.05 },
    // At a squall's height flat light: the ground in a shadow within a tenth of the open ground beside it, three fifths of a clear day.
    squall: { sun: 0.12, open: 0.6, least: 1.4, high: 0.6, tint: 0.15 },
    ease: 2,
    haze: 1,
  },
  /**
   * A lightning strike's light (SPEC §11.5 "Storms"; render/light/lights.ts `BattleLights.strike`):
   * a white with a little blue where the bolt came down, `z` px over the ground or the unit it
   * struck, low so that what stands near throws a shadow away from it along the ground, reaching
   * `reach` px (about half the field's width and more). The strongest light there is but the
   * detonation's, and first for shadows after it. For the sim's flash
   * (`CONDITION.lightning.flash`) and no longer: at full `strength` for `hold` seconds, down to
   * `dip` of it by `dipAt`, a softer second flicker back up to `again` by `againAt`, then down to
   * nothing at the flash's end. `leap`: each leg of the bolt from unit to unit, a line of light
   * (`reach` px either side, `z` px up, no shadow) that flickers with it.
   */
  strike: {
    color: [0.86, 0.92, 1],
    strength: 1.2,
    add: 0.5,
    reach: 300,
    z: 16,
    hold: 0.04,
    dip: 0.3,
    dipAt: 0.09,
    again: 0.6,
    againAt: 0.13,
    leap: { reach: 16, strength: 0.6, add: 1, z: 8 },
  },
};

/**
 * A hit on the hull's flash (drawing only; SPEC §5.7, §16 Q105). `dull`: the strength of the flash of a
 * hit the fitted armor bore (its own kind of damage, on a zone with armor), where a plain hit's is 1: a
 * struck plate goes that share of the way to white (render/hulls/compositor.ts `whiteOut`), and the HUD
 * schematic's part that grey where a plain hit draws it white (render/hud/hudSchematic.ts). Same time.
 */
export const HIT_FLASH = { dull: 0.5 };

// ── Run and depot ───────────────────────────────────────────────────────────────────────────────

/**
 * A finished run's score (`sim/scores.ts`; user request, Nov 2026: a score list on the title).
 * Points per kill, per salvage earned, per battle won, per sector objective taken, and for a
 * Directive complete. `keep` runs are saved, `shown` listed on the title.
 */
export const SCORE = { kill: 10, salvage: 1, battle: 100, objective: 250, won: 1000, keep: 10, shown: 5 };

/**
 * The world's scale (SPEC §5.0): world units to a metre. Every figure in metres the game shows or
 * keeps (the exit, the Pursuit's lead, the endless run's distance, supply lines, and score) is worked
 * from this one number; every distance the game plays by stays in world units. Two since Dec 26, 2026
 * (ten before, which made the Class II 6.4 m long): a tile is 8 m and the Class II 32 m by 20 m.
 */
export const SCALE = { unitsPerMetre: 2 };

/** Run-level tuning (SPEC §3). What a battle pays and how hard it is come from its map node. */
export const RUN = {
  /**
   * Distance from the start to the extraction line (world units). About 2.3 minutes at a healthy
   * cruise; damaged treads, rivers, and rock make it longer (SPEC §4.4: battles run 2–4 minutes).
   */
  battleLength: 5000,
  /** Salvage for reaching the extraction line, on top of what the kills bring (a plain battle node). */
  extractionBonus: 25,
  /** Salvage a new run starts with. */
  startSalvage: 0,
};

/**
 * Directives (SPEC §3; per-Directive rules in content/directives.ts). Provisional (M3).
 */
export const DIRECTIVE = {
  /** Extra actions at the next depot (the next sector's forward depot) for taking a sector's objective. */
  sectorReward: 1,
  /**
   * A sector's objective missed: the share of its extraction salvage still paid (the rest is what the
   * miss cost; the user, Dec 15, 2026: "failing objectives on a single mission should reduce the
   * payout"; the half is provisional, SPEC §16 Q62). Not the run's last objective, which pays nothing.
   */
  missedPay: 0.5,
  /** Decapitation: the command post's pad behind the fortress wall (columns behind the bunker row, and its size in tiles). */
  keep: { behind: 3, cols: 3, rows: 3 },
  /**
   * Decapitation: the share of its objective Breach battles whose command post is the mobile one
   * (SPEC §7.9, §16 Q73), drawn from each battle's own seed (`mobileCommand`, sim/run.ts), so the
   * map's intel and the battle agree. Never the Monolith's post.
   */
  mobile: 0.5,
};

/**
 * No extraction, the endless run (SPEC §3.2; `sim/endless.ts`). Every number provisional (§16 Q65).
 * The ramp starts where Easy's first sector does (`ENCOUNTER.baseThreat` × Easy's threat share: no
 * number of its own) and never stops.
 */
export const ENDLESS = {
  /** World units from one supply line to the next: 2,500 m at `SCALE`. */
  lineSpacing: 5000,
  /** Threat added at every supply line, without a cap (2.5 since Dec 22, five times the 0.5 it was built with: the user's). */
  threatStep: 2.5,
  /**
   * A stretch's posts come closer together a line at a time (§16 Q65, provisional): past line n the
   * battle's gap between posts (`ENCOUNTER.defenders.spacing`) is divided by 1 + `postDensity` × n,
   * each end no closer than a post's depth (`ENCOUNTER.defenders.coverDepth`, where two posts would
   * overlap), so a stretch holds about 1 + `postDensity` × n times the opening's posts until the
   * ground is full (both ends at the depth: line 26 at 0.2). The stretch's threat is spread over them:
   * each post is that much smaller, and the stretch lays what the ramp gives it, as before.
   */
  postDensity: 0.2,
  /** A supply line gives every part still working this share of its full integrity back. */
  repair: 0.35,
  /**
   * The score, in metres (SPEC §3.2): what a point of salvage the run banked is worth (kills score
   * nothing of their own), and what each enemy the final blast takes is worth, as a distance in world
   * units, shown in metres by `SCALE` like the distance itself: 3.75 m and 250 m at two units a metre
   * (0.75 m and 50 m on the old scale of ten). So the scale moves every term of the score alike and
   * a run is worth what it was against another.
   */
  salvage: 7.5,
  blastKill: 500,
  /** Survivors kept for it (SPEC §3.2 "Survivors"): the latest this many; one more pushes the oldest off. Provisional (§16 Q93). */
  survivors: 8,
};

/**
 * The sector map (SPEC §3, §3.1; `sim/sectorMap.ts`). Each sector is a layered route up the screen:
 * an entry node (sector 1: a battle; later sectors: a forward depot), branching layers of battles and
 * depots, a depot layer, then the sector's objective battle. Provisional numbers (M3).
 */
export const SECTOR_MAP = {
  /** Sectors in a run, unless the run setup says otherwise. */
  sectors: 3,
  /**
   * Run lengths the run setup offers (user's call, Nov 2026): one sector, the standard three, or
   * five, which is every biome once. Threat keeps climbing by `threatPerLayer`, so a longer run
   * ends against a stronger enemy (battles of threat 7 to 10 and an objective of 12 in sector 1, 12 to 14
   * and 16 in sector 3, 15 to 18 and 20 in sector 5).
   */
  sectorChoices: [1, 3, 5] as const,
  /** Nodes on any route through a sector, entry and objective included (inclusive range). */
  layers: [6, 8] as const,
  /** Lanes the branching layers spread across. */
  columns: 4,
  /** Random walks up the lanes; their union is the sector's routes (each starts in its own lane). */
  walks: 3,
  /** Chance a free node is a depot (no two depots in a row; see `maxBattleRun`). */
  depotChance: 0.3,
  /** Most battles in a row on any route before a depot is forced. */
  maxBattleRun: 2,
  /** Sector 1's biome (the baseline, and `?seed=N` keeps naming a known battlefield); null = drawn. */
  firstBiome: 'temperate' as 'temperate' | null,
  /**
   * Battle threat (on top of `ENCOUNTER.baseThreat`) per layer climbed over the whole run: about 7
   * to 9 in sector 1 and 11 to 13 in sector 3 (strong +2, objectives +3). Threat sizes every post
   * and wave (sim bot, stock Class II firing everything: 8/8 extractions at 6, 7/8 at 9, 3/8 at 12),
   * so the run's refits have to keep pace.
   */
  threatPerLayer: 0.3,
  /** A strong-defense battle: chance, extra threat, extra salvage on extraction. */
  strong: { chance: 0.3, threat: 2, salvage: 40 },
  /** The sector's objective battle: extra threat and extraction salvage. */
  objective: { threat: 3, salvage: 100 },
  /** Chance a battle node holds a supply cache: +1 action at the next depot. */
  cacheChance: 0.2,
  /**
   * Intel fog (SPEC §3.1). Far (two or more steps ahead), each field is hidden with these odds; a
   * deep-fogged field stays hidden even one step away. Gen 2 sensors see through deep fog, Gen 3
   * through all of it.
   */
  fog: { far: { approach: 0.25, doctrine: 0.6, strength: 0.4, reward: 0.5 }, deep: 0.12 },
  /**
   * Events (SPEC §8.3): chance a battle node that isn't an entry or an objective, and that only
   * battles lead into, is an event instead; and chance an event's kind is fogged two or more steps
   * away. Events don't repeat in a run until every kind has come up. The chance was 0.22 of every
   * such battle until events had to follow a battle (user's call, Nov 2026): two in three of them
   * followed a depot, so 0.22 would have left one event on a route in a run where there were
   * about two. 0.63 of the nodes still open to them keeps it at about 1.8 a route (4.6 a map).
   */
  eventChance: 0.63,
  eventFog: 0.5,
  /**
   * The river on the map (SPEC §W2; provisional, §W8 Q1): the chance a battle node that may have
   * one (an Assault that is not the run's opening battle or a sector's objective) is a river
   * battle, and the most a sector has. A chance of 0 takes rivers off the map.
   */
  river: { chance: 0.25, perSector: 2 },
};

/**
 * Events (SPEC §8.3; the events themselves are in content/mapEvents.ts).
 * - `passSalvage`: what driving on pays (user's call, Nov 2026: "if I choose nothing at the event,
 *   I should get bonus salvage"), with the difficulty's bonus like any find.
 * - `overLimit`: levels past the depot's cap an event's upgrade can take a mod track.
 * - `worn`: an option that mends a part is only offered when the part is at or below this share
 *   of its integrity (armor: of all its zones together), and one that rearms only with the
 *   munitions at or below `lowAmmo` of a full load (user's call: none should be useless, "like
 *   offering armor or tread repair when both are full").
 * - `maxOptions`: options shown beside driving on (the first that apply, in the event's order).
 */
export const EVENTS = {
  passSalvage: 30,
  overLimit: 1,
  worn: { treads: 0.85, armor: 0.8, sensors: 0.85 },
  lowAmmo: 0.7,
  maxOptions: 3,
};

/**
 * Depot tuning (SPEC §8.2; what's for sale is in content/depot.ts). Each repair, rearm, or install
 * costs salvage and one of the depot's actions; taking a part off takes no action and pays back
 * `resale` of its price. A repair restores the component fully, priced by the damage it fixes, and
 * all four armor zones are re-plated as one action. Treads and armor the salvage can't fully cover
 * are patched partway with what's left.
 *
 * Sim bot reference (M2): a battle won firing every trigger pays about 250–400 salvage and
 * typically leaves the treads at 10–65%, the front armor near zero, and the missile rack empty, so
 * patching up the usual damage costs about 260 and three actions. Raised from 3 to 5 (user's call,
 * Nov 2026): with 3, a depot was nearly all repairs and left no room to refit.
 */
export const DEPOT = {
  actions: 5,
  /** Weapons for sale per depot (inclusive range); always at least one of each hardpoint size (`openDepot`). */
  stock: [4, 5] as const,
  /** Add-ons for sale per depot (inclusive range), besides the weapons. */
  addonStock: [1, 2] as const,
  /** Trailer modules for sale per depot (inclusive range), when the Behemoth has a trailer or one is for sale. */
  moduleStock: [1, 2] as const,
  /** Higher-grade core components for sale per depot (inclusive range; SPEC §5.6). */
  gradeStock: [0, 2] as const,
  /**
   * The chance a depot offers an armor grade (SPEC §8.2a; at most one, above the armor fitted, its
   * generation by `ARMOR_GRADES` weight times the sector's odds, up to the sector's `topGen`; drawn
   * among the armors that may be offered there, so the chance holds in every sector). Provisional:
   * 0.2 puts it in about as many depots as any one core part's grade on a stock hull (about 20%).
   */
  armorStock: 0.2,
  /**
   * What a depot stocks by how far the run has got (user's call, Nov 2026: generations offered
   * rise gradually over the sectors): a row per sector (the last row serves every later one), each
   * the multiplier on the stock weight of Gen 1, Gen 2, and Gen 3 goods (`gen` in content/depot.ts;
   * a core component's grade is its generation). 0 = never offered there. It sets which weapons,
   * add-ons, and modules are stocked, the core parts' grades, and the armor's grade under `topGen`; not
   * the generation a weapon for sale is offered at (`weaponGens`).
   */
  genOdds: [
    [1, 0.4, 0],
    [1, 0.8, 0.3],
    [0.9, 1, 0.6],
    [0.7, 1, 0.9],
    [0.5, 1, 1.2],
  ] as const,
  /**
   * The highest generation the armor's grade is offered at, by sector (sector 1 first, the last for
   * every later one), and the most a weapon for sale is (`weaponGens` keeps to it): the user's (Dec 28,
   * 2026), "in map 1, gen 1 only, in map 2 and 3, up to gen 2", and Gen 3 from sector 4 on (the
   * director's reading of "in map 3 and 4, up to gen 3", provisional), so a run of three sectors is never
   * offered Gen 3. The core parts' grades, add-ons, and modules do not read it.
   */
  topGen: [1, 2, 2, 3] as const,
  /**
   * How many of a depot's weapons for sale are offered at Gen 3 and at Gen 2, by sector as `genOdds`
   * (the last row for every later one), each an inclusive range: the user's (Dec 28, 2026), "should get
   * 1-2 gen 2 weapons in sector 2, 2-3 in sector 3, 1-2 gen 3 weapons in sector 4, and 2-3 in sector 5",
   * and "the counts are per depot". Gen 2 kept at 2 or 3 in sectors 4 and on where the stock has room
   * after Gen 3 is the director's reading, provisional. Gen 3 is drawn first; the rest are Gen 1.
   */
  weaponGens: [
    { gen3: [0, 0], gen2: [0, 0] },
    { gen3: [0, 0], gen2: [1, 2] },
    { gen3: [0, 0], gen2: [2, 3] },
    { gen3: [1, 2], gen2: [2, 3] },
    { gen3: [2, 3], gen2: [2, 3] },
  ] as const,
  /**
   * Salvage for an action handed back unused (user's call, Nov 2026: "turn in an action for some
   * salvage"), by a button at the depot or, for every action still left, on rolling out. A depot's
   * five unused are 100: a third of what a battle pays. Not scaled by the difficulty.
   */
  actionSalvage: 20,
  /**
   * Salvage for one more action, by Buy action at the depot (user's request, Dec 22, 2026: "a
   * button in the depot to sell salvage to gain another action"; the price is mine, provisional,
   * SPEC §16 Q87): the first bought at a depot. Dearer than the scavengers' spare (50) and three
   * times what one trades in for, so the depot's own are still the plan. Not scaled by the difficulty.
   */
  actionPrice: 60,
  /** What each further action bought at the same depot adds to the price (60, 90, 120, …); 0 for a flat price. */
  actionPriceStep: 30,
  /** What a lent weapon costs to keep once its trial is passed (SPEC §9.2): this share of its price. */
  trialPrice: 0.5,
  /** Levels a mod track goes up to (an event's find can go `EVENTS.overLimit` past it). */
  maxModLevel: 3,
  /** Repair price: a flat fee, plus salvage per integrity point restored. */
  repairBase: 10,
  /**
   * `treads` covers add-on tread sets too; `plow` is the ram plow; `ecm` the ECM suite; `frame` is
   * the trailer's frame; trailer modules repair at the `hardpoint` rate; the trailer's armor
   * re-plates with the hull's (`armor`).
   */
  perHp: { treads: 1.5, sensors: 1, fireControl: 1, reactor: 2, magazine: 1, armor: 0.5, hardpoint: 1, plow: 0.5, panels: 1, ecm: 1, frame: 0.75 },
  /** Extra charge for bringing a destroyed hardpoint back online. */
  reactivate: 20,
  /** Rearm price: this fee for each thing rearmed, plus its rounds', loads', drones', or magazines' price. Rearm all is the sum of every spent thing's, in one action. */
  rearmBase: 10,
  /**
   * Share of a part's price paid back when it's taken off whole, scaled by the integrity it has
   * left (rounded down; a wreck is worth nothing).
   * A part an install displaces counts as taken off, so the install costs the difference.
   */
  resale: 0.65,
};

/**
 * Kinds of armor (SPEC §5.7 "The plain armor and three kinds", §16 Q105; the director's figures,
 * provisional, balanced by the user's play and never by the autopilot's numbers): an armor of a kind
 * takes less off its points from one kind of damage and never more from any. Composite, the plain
 * armor, is no kind and takes every hit whole.
 */
export const ARMOR_KIND = {
  /** By kind: the kind of damage it is strong against, and the share of that damage's points it takes (0.8: a fifth less). */
  kinds: {
    faceHardened: { against: 'kinetic', takes: 0.8 },
    reactive: { against: 'blast', takes: 0.65 },
    ablative: { against: 'heat', takes: 0.5 },
  } satisfies Record<ArmorKind, { against: DamageKind; takes: number }>,
  /**
   * Reactive armor's catch: the share of what an infantry rocket or a missile sends past the armor (to
   * the treads, or a hardpoint) that lands on the struck zone's armor instead, at reactive's figure,
   * while that zone has armor left.
   */
  catch: 0.5,
  /** Salvage an armor of a kind costs over its grade's price (`ARMOR_GRADES`): 80, 240, 360 for Gen 1, 2, 3. */
  price: 80,
};

/**
 * Weapon generations (SPEC §8.2a, the director's figures, provisional; `content/weaponGens.ts`): each
 * generation above a weapon's first is one step by its category, two steps applied twice. A step gives
 * more and costs more than it gives, in what the category lives on (the user, Dec 27, 2026: "better
 * generations of weapons should not use less power, but the curve of increasing effect vs power should
 * decrease", "same for other weapons, diminishing returns", "mass is fine for ballistic and munitions"):
 * power for an energy weapon, tonnes for a ballistic or munitions one. Each figure multiplies the one in
 * the weapon's table (1: not stepped). `damage` is every figure of harm it deals; a weapon with none steps
 * what it has in place of it by the same factor (point defense fires that much faster, the EMP stuns that
 * much longer). `price`: the depot's price, a step.
 */
export const WEAPON_GENS = {
  step: {
    ballistic: { damage: 1.15, reload: 0.9, power: 1, ammo: 1, mass: 1.4 },
    energy: { damage: 1.25, reload: 1, power: 1.4, ammo: 1, mass: 1.1 },
    munitions: { damage: 1.15, reload: 1, power: 1, ammo: 1.1, mass: 1.4 },
  } satisfies Record<WeaponCategory, { damage: number; reload: number; power: number; ammo: number; mass: number }>,
  price: 1.5,
};

/**
 * Enemy generations (SPEC §8.2a, the director's figures, provisional; `content/enemyGens.ts`): every unit a
 * battle buys from its threat is rolled a generation as it is bought, by its sector's odds. Each figure is
 * by generation, Gen 1 first, and multiplies the unit's own: `hp` its hit points, `damage` every figure of
 * harm of every weapon it fires, `pdRate` how much faster its point defence fires (it has no harm of its
 * own), `threat` what it costs the battle's budget (rounded up to a quarter, so a higher generation always
 * costs more), `salvage` what its kill pays. Speed, reach, facings, and behaviour are not stepped.
 * `hp` and `damage` a tenth over the first figures (1.3 and 1.6, 1.15 and 1.3) at the user's word (Dec 28,
 * 2026: "increase their strength by 10%"); the point defence's rate kept. `threat` and `salvage` follow
 * `hp` as they did from the first (×1.3 and ×1.6 then), so the tenth is paid for in threat: his, the same
 * day, "stronger generations cost more, so that numbers of enemies don't get huge, but get offset by
 * stronger enemies too" (the director's reading of it, provisional).
 */
export const ENEMY_GENS = {
  hp: [1, 1.43, 1.76],
  damage: [1, 1.265, 1.43],
  pdRate: [1, 1.15, 1.3],
  threat: [1, 1.43, 1.76],
  salvage: [1, 1.43, 1.76],
  /**
   * The odds by sector, sector 1 first: a weight on each generation, Gen 1 first (0: never). The last row
   * holds for sector 5 and every one after; an endless run reads the row one past its supply lines.
   */
  odds: [
    [1, 0, 0],
    [1, 0.4, 0],
    [1, 0.8, 0.3],
    [0.9, 1, 0.6],
    [0.7, 1, 0.9],
  ],
} as const;

/**
 * Gamepad (SPEC §4.3): a standard-mapping controller drives the battle twin-stick style and works
 * the menus with the D-pad and face buttons. Stick values run -1..1; speeds are in internal
 * (unzoomed) pixels per second.
 */
export const PAD = {
  /** Stick travel ignored around center (radial), so a worn stick doesn't drift. */
  deadzone: 0.2,
  /** Left stick past this (after the deadzone) surges, brakes, or steers. */
  driveThreshold: 0.35,
  /** A trigger counts as pulled past this much travel. */
  triggerThreshold: 0.3,
  /** Reticle speed at full right-stick tilt. */
  aimSpeed: 340,
  /** Tilt is raised to this power before scaling the speed: small tilts give fine aim. */
  aimCurve: 2,
  /** The depot's pad cursor speed at full left-stick tilt. */
  cursorSpeed: 220,
  /** Menus: a held direction repeats after this many seconds, then every `repeatRate` seconds. */
  repeatDelay: 0.4,
  repeatRate: 0.14,
  /** Left stick past this moves the menu selection. */
  menuThreshold: 0.5,
};

/**
 * Stereo (SPEC §11.4): where the battle's sounds sit between the two speakers. Read live, so the
 * dev console's Tweaks change it as you listen (the echoes' sides are set when a battle starts).
 */
export const STEREO = {
  /** How far to one side a sound at full offset goes: 0 is everything in the middle (mono), 1 is hard left or right. */
  pan: 0.9,
  /** The sideways offset (units) that pans that far: about half the battlefield's width. */
  span: 150,
  /**
   * What "the middle" is: 1 pans by where a sound is on the screen (the middle of the battlefield
   * is the middle of the speakers, and the Behemoth's own guns move with it), 0 pans by where it
   * is from the Behemoth (its own guns always in the middle). Between blends the two.
   */
  screen: 1,
  /** How far a close blast's big layers spread across both ears: 0 keeps every sound a single point. */
  width: 1,
};

/**
 * Trenches (SPEC §4.5 "Trenches", `sim/trenches.ts`): dug ground a tile wide across the field. Troops
 * on foot in one are hidden as in a wood, take `protection` off direct fire and `blast` off a burst (a
 * lobbed shell and fire do all of theirs), and are passed over by everything of the player's that crushes.
 */
export const TRENCH = {
  /**
   * Share of a direct hit's damage troops in a trench avoid (a wood's is 0.3, a building's 0.6): a quarter
   * gets through. Provisional, the director's reading of the user's "trenches should better protect
   * infantry" (Dec 28, 2026); it was 0.5.
   */
  protection: 0.75,
  /**
   * Share of a burst's damage troops in a trench avoid, for a burst that is not a lobbed shell's (a shell,
   * a rocket, or a missile striking near them: `'blast'`, sim/projectiles.ts): half gets through. A lobbed
   * shell, fire, a pool, and a bolt still do all of theirs, as the answers to a trench. Provisional, the
   * director's reading (Dec 28, 2026); it was 0.
   */
  blast: 0.5,
  /**
   * What a trench tile is worth to troops choosing cover, as a share of protection on `COVER.preference`'s
   * scale: over a bunker's 0.8, so it is the best cover there is (a wood is 0.3, a building 0.6).
   */
  prefer: 1,
  /** The most kinks a dug trench has (one up to this many, by a hash of its place), each a step of one column. */
  kinks: 2,
  /** The dev console's lever and `?trench`: how far past the frame's leading edge the trench is dug. */
  ahead: 48,
  /** The most squads `?trench` puts in it, and what the lever's *with squads* puts. */
  squads: { max: 8, lever: 3 },
  /** Tiles between squads put in a trench, spread either side of the one on the lane. */
  spacing: 3,
  /**
   * Who digs (SPEC §4.5 "Where they are"): the chance a post with troops on foot that start in a trench
   * (squads, heavy weapons teams, a regiment) digs one, by the defenders' doctrine, rolled on a stream of
   * its own a post at a time (`planDefenders`). Never in a run's opening battle (`battleWorldOptions`), nor
   * in the endless run's opening stretch.
   */
  dig: { entrenched: 0.85, combined: 0.35, longGuns: 0.35, armoredFist: 0, raiders: 0 } satisfies Record<DoctrineId, number>,
  /**
   * A post's trench (`digPost`): `before` tiles on the hull's side of the post's line; as long as its
   * squads need at `spacing` (or a regiment's line), with `spare` tiles more past each end; where its tile
   * on the lane can't be dug, the columns up to `search` either way are tried for one where it can.
   */
  post: { before: 2, spare: 2, search: 3 },
  /**
   * A Breach line's trench (`holdLine`, `digPost`): the troops on foot of the post planned nearest it hold
   * it, if that post is within `reach` of it (world units) and comes in while the trench is still past the
   * frame. Dug one column behind the wall's bunker row, the whole field across.
   */
  line: { reach: 600 },
};
