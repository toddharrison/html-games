import { DETONATION, LIGHT, TRAILER_MINE } from '../content/tuning';
import { frameSteps } from '@html-games/core/platform';
import Phaser from 'phaser';
import { TRAIN_CARS } from '../content/trainCars';
import { BattleAudio } from '../audio/battleAudio';
import { toggleMute } from '../audio/mute';
import {
  attractFromUrl,
  discoveriesFromUrl,
  battleLayout,
  battleLengthFromUrl,
  conditionFromUrl,
  cookOffAtFromUrl,
  DEV_ENABLED,
  devSwitchesFromUrl,
  doctrineFromUrl,
  endlessFromUrl,
  guardFromUrl,
  postFromUrl,
  cityGunFromUrl,
  laserFromUrl,
  apcFromUrl,
  regimentFromUrl,
  fireFromUrl,
  squallFromUrl,
  jeepFromUrl,
  chaserFromUrl,
  immobilizeAtFromUrl,
  jumpTroopsFromUrl,
  lookFromUrl,
  mixFromUrl,
  modeFromUrl,
  monolithFromUrl,
  paceFromUrl,
  PERF,
  radarFromUrl,
  recipeFromUrl,
  RESOLUTION,
  sappersFromUrl,
  spawnFromUrl,
  strengthFromUrl,
  threatFromUrl,
  trainFromUrl,
  type BattleLayout,
} from '../config';
import { loadDiscoveries, saveDiscoveries } from '../save/discoveries';
import { Controls } from '../input/controls';
import { keyLabel, usingPad } from '../input/gamepad';
import { GroundMarks } from '../render/compositor';
import { hullArt } from '../render/hulls';
import type { Ground, HullView } from '../render/hulls/types';
import { Effects, MONOLITH_BLAST } from '../render/effects';
import { MonolithView } from '../render/monolithView';
import { Hud, type HudRun } from '../render/hud';
import { capturePose, Interp, pose } from '../render/interp';
import { LaserView } from '../render/laserView';
import { PinnedLines } from '../render/pinnedLines';
import { RailView } from '../render/railView';
import { FireView } from '../render/fireView';
import { FlameLayer } from '../render/flameLayer';
import { ENEMY_ART, TILE, TR, TRAIN_ART } from '../render/placeholder';
import { CivilianViews } from '../render/civilianView';
import { TerrainView } from '../render/terrainView';
import { PostView } from '../render/postView';
import { LitBuildings } from '../render/litBuildings';
import { StreetPosts } from '../render/streetLamps';
import { Searchlights } from '../render/searchlights';
import { SearchlightView } from '../render/searchlightView';
import { ThreatIndicators } from '../render/threatIndicators';
import { TrailerView } from '../render/trailerView';
import { DroneViews } from '../render/droneView';
import { OilViews, PoolViews } from '../render/poolView';
import { SalvageMotes } from '../render/salvageView';
import { LockViews } from '../render/lockView';
import { RadarTraces } from '../render/radarView';
import { CommandView } from '../render/commandView';
import { LaserLanes } from '../render/laserLanes';
import type { BattleLight } from '../render/light/pilot';
import { lightPilot, lightQuality } from '../render/lightSwitch';
import type { Drawn } from '../render/light/drawn';
import { BarrageViews } from '../render/barrageView';
import { MineRings } from '../render/mineView';
import { ChargeViews } from '../render/sapperView';
import { markerAlpha } from '../render/jumpView';
import { byNight, onBeat, revealed, stepReveal } from '../render/reveal';
import { WeatherView } from '../render/weatherView';
import { CONDITIONS, conditionName } from '../content/conditions';
import { sightRadius } from '../sim/conditions';
import { UnitViews } from '../render/unitViews';
import { ComponentFx, componentAnchors, hullToSim, trailerPartAt, UnitFx, type UnitStatus } from '../render/statusFx';
import { baySites, type BehemothState, canSelfDestruct, damageComponent, damageTreads, firingBinding, hitched, mountPosition, treadIntegrity } from '../sim/behemoth';
import { SIM_HZ } from '../sim/loop';
import { createWorld, START_X, stepWorld, type World } from '../sim/world';
import { OBSTACLE_CLASSES } from '../content/obstacles';
import { isWet, MATERIALS } from '../content/terrain';
import { TRIAL_IDS, TRIALS } from '../content/trials';
import { WEAPONS, type WeaponId } from '../content/weapons';
import { IDLE_COMMAND, type PlayerCommand } from '../sim/behemoth';
import { missileLockTarget, swarmTargets } from '../sim/weapons';
import { roundSpec } from '../sim/projectiles';
import { viewX, viewY } from '../viewTransform';
import { battlePar, completeBattle, directiveAsk, isFinalBattle, isObjectiveBattle, recipeName, requiredTargets, summarizeRun, type RunSummary } from '../sim/run';
import { battleWorldOptions } from '../sim/battleSetup';
import { endlessWorldOptions } from '../sim/endless';
import { DIRECTIVES } from '../content/directives';
import { ENEMIES, type EnemyId } from '../content/enemies';
import { MODES } from '../content/modes';
import { isCommandPost, objectiveBonus, objectiveComplete, objectivePercent } from '../sim/objective';
import { FONT_KEY, fontText } from '../render/pixelFont';
import { updateText, uiText } from '../render/uiText';
import { hex, PAL } from '../render/palette';
import { checkpoint, endRun, enterNode, randomSeed, recordRun, showSummary, type RunContext } from './flow';
import { TrainView } from '../render/trainView';
import { CAPTION_MARGIN, createDemoWorld, DEMO, demoCaption, demoCaptionLines, demoClip, demoRun, prerollDemo, type DemoClip } from './demo';
import { demoCommand } from '../input/demoBot';
import { BotPace, botDriving, botLine, botLog, commandFor } from '../input/botSwitch';
import type { ConditionId } from '../content/conditions';
import { COMMENDATION_IDS, type CommendationId } from '../content/commendations';
import { devApc, devChaserSetup, devFire, devJeep, devPlasma, devRegiment, devCondition, devJumpTroops, devLaser, devRadar, devSappers, devSpawn, devSquall, devWreck, setInvulnerable } from '../sim/dev';
import { announceLines, trialLines } from '../sim/record';
import { fitCamera } from './screen';
import { BattleRecord, battleSetting, countsAsReal, realFor, runAuthorized, runEarned } from './recordHooks';
import { endEndless, endlessRunLine, supplyLineCall, type EndlessSummary } from './endless';
import { shownMode } from './record';

/** The dev console's levers on the battle scene (`src/dev/console.ts`): the sim world itself, plus the scene's own state. */
export interface BattleDev {
  readonly world: World;
  paused: boolean;
  /** Sim speed multiplier (1 = real time). */
  timeScale: number;
  /** The debug readout (backtick). */
  debug: boolean;
  /** Runs one sim step (1/60 s) while paused. */
  step(): void;
  /** Switches the condition, veil and weather included. */
  setCondition(id: ConditionId | null): void;
  /** Starts this battle over from its start. */
  restart(): void;
  /** Puts a commendation's call on the banner, in its turn (`callQueue`), as if it had just been earned. */
  announce(id: CommendationId): void;
  /** The light's live levers (at every quality: the light's battle is made at off too): the time of day, the look, the eight test lights, and the lamps' levers, one a kind (render/light/lamps.ts: the hull's spotlights, the enemy's headlights, the traffic's); null on a page without the light's pilot. */
  readonly light: Pick<BattleLight, 'time' | 'look' | 'tests' | 'lamps'> | null;
}

/** Seconds the battle keeps running after extraction before the depot opens. */
const OUTRO_TIME = 2.5;
/** Blasts at least this wide (a ballistic missile's) get the big explosion and a heavy shake. */
const BIG_BLAST = 40;

/**
 * Top-down battle (SPEC §4.1), scrolling vertically: the Behemoth drives up a centered column
 * with HUD panels on both sides. Owns no game rules: it turns input into commands, steps the sim
 * at a fixed 60 Hz, renders the sim state, and turns sim events into effects.
 */
/** How long a banner call holds (s). */
const BANNER_TIME = 3;
/** The banner when a battle's mobile command post pulls out to run (SPEC §7.9). */
const POST_RUNNING_CALL = 'Command post on the move\nRun it down before it escapes';
/** A command jeep destroyed (SPEC §7.13): its units' fire slows at once. */
const COMMAND_LOST_CALL = 'Command jeep destroyed\nTheir fire slows';
/** The radius (sim units) a set charge's blast is drawn at on the deck: a hit's, not a shell's in the open. */
const CHARGE_BLAST_LOOK = 14;

/** A part's name for a call: a mount by its slot's ("Turret", "Left flank"), the core parts by theirs. */
function partName(b: BehemothState, id: string): string {
  return b.hardpoints.find((h) => h.slot.id === id)?.slot.name ?? (id === 'reactor' ? 'Reactor' : id === 'sensors' ? 'Sensors' : id);
}
/** A Pursuit's "caught" call comes at most once in this many seconds (s), however often the prow catches the hull. */
const CAUGHT_CALL_GAP = 6;

/** The unit kinds already met, for the world (`?discoveries=` overrides the save). */
function discoveredFor(asked: 'fresh' | 'all' | undefined): { discovered?: EnemyId[] } {
  if (asked === 'all') return {};
  return { discovered: asked === 'fresh' ? [] : loadDiscoveries() };
}

export class TopDownBattleScene extends Phaser.Scene {
  private world!: World;
  /** The fraction of a sim step carried from frame to frame (`frameSteps`): how far the picture is between the last two steps. */
  private carry = 0;
  private controls!: Controls;
  private terrainView!: TerrainView;
  /** The battle's lamp posts (render/streetLamps.ts): placed as the ground comes in, felled at each sim step; and their view. */
  private posts!: StreetPosts;
  /** The battle's lit buildings (render/litBuildings.ts): placed as the ground comes in (from the posts' ground as made), put out at each sim step. */
  private buildings!: LitBuildings;
  /** The battle's searchlights (render/searchlights.ts): the Monolith's and a Breach wall's, turned at each sim step; and their lenses. */
  private search!: Searchlights;
  private searchView!: SearchlightView;
  private postView!: PostView;
  private behemothView!: HullView;
  private trailerView: TrailerView | null = null;
  /** Track marks and footprints, and the ground the hull's view leaves them on (`HullView.ground`). */
  private marks!: GroundMarks;
  private ground!: Ground;
  private units!: UnitViews;
  private trainView!: TrainView;
  /** A Pursuit's Monolith: its prow at the frame's foot (null in any other mode). */
  private monolithView: MonolithView | null = null;
  /** Whether the Monolith's heavy rocket has been called out this battle (the first one is). */
  private rocketCalled = false;
  /** Whether the Monolith had the hull last frame, and when it was last called out (sim time). */
  private wasCaught = false;
  private caughtShownAt: number | null = null;
  private drones!: DroneViews;
  private pools!: PoolViews;
  private oil!: OilViews;
  /** Salvage flying to the hull: the HUD counts it as it lands. */
  private salvage!: SalvageMotes;
  /** Heavy weapons teams' lock-ons: the designator, the team's ring, the brackets on the hull. */
  private locks!: LockViews;
  private traces!: RadarTraces;
  private command!: CommandView;
  private lanes!: LaserLanes;
  private barrages!: BarrageViews;
  private civilians!: CivilianViews;
  private mineRings!: MineRings;
  /** Sappers' charges (SPEC §7.5): laid on the ground with their rings, set on the hull. */
  private charges!: ChargeViews;
  /** The condition's veil and weather (SPEC §4.6); null for a clear battle. */
  private weather: WeatherView | null = null;
  private fx!: Effects;
  private lasers!: LaserView;
  private rails!: RailView;
  private pinned!: PinnedLines;
  /** The slot of the last bolt fired (its `fire` event comes just before its `arc` event). */
  private boltSlot: string | null = null;
  private fires!: FireView;
  private flames!: FlameLayer;
  /** This battle's light (SPEC §11.5): worked each frame at full and low, idle at off (its lights only age), so the console's quality lever can bring it back; null only without a pilot. */
  private light: BattleLight | null = null;
  /** Where each ballistic missile in flight will come down. */
  private landing!: Phaser.GameObjects.Graphics;
  private status!: ComponentFx;
  private unitFx!: UnitFx;
  /** Null in the title's attract mode. */
  private hud: Hud | null = null;
  private audio: BattleAudio | null = null;
  private threats: ThreatIndicators | null = null;
  private reticle!: Phaser.GameObjects.Image;
  /** Missile lock brackets, one per unit locked on to (a swarm pod locks on to several). */
  private lockMarks: Phaser.GameObjects.Image[] = [];
  private lastCmd: PlayerCommand = IDLE_COMMAND;
  private layout!: BattleLayout;
  private paused = false;
  private showDebug = false;
  /** Dev console: sim speed multiplier, and a single step asked for while paused. */
  private devTimeScale = 1;
  private devStep = false;
  private readonly interp = new Interp();
  private smokeTimer = 0;
  /** Sim time the latest last-stand wave was announced. */
  private waveShownAt: number | null = null;
  /** Sim time the alert clock's latest reinforcement wave was announced. */
  private alertShownAt: number | null = null;
  /** The latest objective call (a target destroyed or lost, the objective done) and when (sim time). */
  private objectiveShown: { at: number; text: string } | null = null;
  /** A Pursuit's opening call, held back until the Monolith's entrance while it is unidentified (`shownMode`). */
  private withheld: string | null = null;
  /** When the condition is called at the start, once a withheld call has pushed it back; null: as usual. */
  private conditionAt: number | null = null;
  /** Sighting callouts waiting for the banner (each gets it once the one before has had its time). */
  private callQueue: string[] = [];
  /** When the latest squall began building (sim time), for its banner. */
  private squallShownAt: number | null = null;
  /** When the drones' revive worked or failed (sim time), for the message over the field. */
  private reviveShown: { at: number; ok: boolean } | null = null;
  /** The magazine's cook-off, called out for a few seconds (`statusMessage`). */
  private cookOffShown: { at: number; vented: boolean } | null = null;
  private stackTimer = 0;
  /** By night, each engine's part of a puff of stack smoke (render/reveal.ts `onBeat`). */
  private readonly stackCarry = new Map<number, number>();
  private ctx!: RunContext;
  /** Set once the Behemoth extracts: the run with this battle won, and seconds until the depot. */
  private won: RunContext | null = null;
  private outro = 0;
  /** Texture key of the still frame taken as the reactor went, for the run summary; null until then. */
  private shot: string | null = null;
  /** Scene time (ms) the reactor went; the death message waits until the still is taken. */
  private detonatedAt: number | null = null;
  /** The run as it ended in the blast, summed up and put on the score list right then (so closing the tab keeps it). */
  private final: { summary: RunSummary; rank: number | null } | null = null;
  /** The title's attract mode (`DemoBattleScene`): the clip being shown, and seconds left of it. */
  protected demo: DemoClip | null = null;
  private demoLeft = 0;
  /** While a playtest bot drives (dev, `input/botSwitch.ts`): the tag naming it at the field's top left, on a dark backing. */
  private botTag: { text: Phaser.GameObjects.BitmapText; bg: Phaser.GameObjects.Rectangle } | null = null;
  /** The bot's pause before it goes on from a destroyed Behemoth to the run summary. */
  private botPace = new BotPace();
  /** This battle's part in the service record (`scenes/recordHooks.ts`); null in the attract mode, which tells it nothing. */
  private record: BattleRecord | null = null;
  /** Commendations called after the extraction call, each for `BANNER_TIME`, before the outro ends. */
  private outroCalls: string[] = [];
  /** An endless run (SPEC §3.2): summed up, and offered to the endless best, at the detonation; null until then. */
  private endlessEnd: EndlessSummary | null = null;
  /** Every moment of this battle so far has counted as a real run's (`countsAsReal`): an endless run's best needs it. */
  private counted = true;
  /** An endless run's supply lines on the field: the one ahead, and the last one crossed until it scrolls away. */
  private supplyMarks: { g: Phaser.GameObjects.Graphics; label: Phaser.GameObjects.BitmapText }[] = [];
  /** World x of the last supply line crossed in this attempt; null before the first. */
  private crossedX: number | null = null;

  constructor(key = 'battle') {
    super(key);
  }

  init(data: RunContext & { demo?: DemoClip }): void {
    this.ctx = data;
    this.demo = data.demo ?? null;
    this.won = null;
    this.outro = 0;
    this.shot = null;
    this.detonatedAt = null;
    this.final = null;
    this.botPace = new BotPace();
    this.outroCalls = [];
    this.endlessEnd = null;
    this.counted = true;
    this.crossedX = null;
    // No commendation call is carried from one start of this scene to the next: not from an attempt
    // abandoned with R (its kills are dropped, so nothing in it was earned), nor from a battle won
    // (its calls had the outro). Discovery calls still wait their turn, as they always have.
    this.callQueue = this.callQueue.filter((c) => !isRecordCall(c) && !isTrialCall(c));
  }

  create(): void {
    // Layout is in game pixels; the camera zooms them up to whole screen pixels.
    const { height } = RESOLUTION;
    const demo = this.demo;
    // The attract mode fills the screen with battlefield: no HUD panels.
    this.layout = demo ? fullWidthLayout() : battleLayout(RESOLUTION, TILE);
    fitCamera(this);
    const run = this.ctx.run;
    const endless = !demo && !!this.ctx.endless;
    this.record = demo ? null : new BattleRecord(run.seed, run.difficulty, endless ? { endless: true } : null);

    // The sim's frame runs along the direction of travel (screen height); its lateral rows span
    // the battlefield column.
    if (demo) {
      this.world = createDemoWorld(demo, height, this.layout.fieldTiles);
      // Its posts, lit buildings, and searchlights are stepped through the run-ahead too, so it opens with those the hull has passed already flat or dark, and a wall's beams where they have got to.
      this.posts = new StreetPosts(this.world.terrain);
      this.buildings = new LitBuildings(this.world.terrain, this.posts.ground);
      this.search = new Searchlights(this.world);
      prerollDemo(this.world, demo, this.posts, this.buildings, this.search);
    } else if (endless) {
      // No extraction (SPEC §3.2): the run's hull as it starts, on the seed's ground and weather, or a practice URL's, from its supply line.
      const over = { behemoth: run.behemoth, biome: recipeFromUrl().biome, condition: conditionFromUrl(), startLine: endlessFromUrl() ?? 0 };
      this.world = createWorld({ ...endlessWorldOptions(run.seed, run.behemoth.chassis, height, this.layout.fieldTiles, over), ...discoveredFor(discoveriesFromUrl()) });
      this.applyUrlSetup();
    } else {
      const opts = battleWorldOptions(run, height, this.layout.fieldTiles, {
        recipe: recipeFromUrl(),
        mix: mixFromUrl(),
        threat: threatFromUrl(),
        doctrine: doctrineFromUrl(),
        battleLength: battleLengthFromUrl() ?? undefined,
        alertPace: paceFromUrl(),
        mode: modeFromUrl(),
        strength: strengthFromUrl(),
        train: trainFromUrl(),
        monolith: monolithFromUrl(),
        post: postFromUrl(),
        cityGun: cityGunFromUrl(),
        condition: conditionFromUrl(),
        ...discoveredFor(discoveriesFromUrl()),
      });
      // Practice: the gun trucks on guard forced on or off (SPEC §7.6), and a laser tower on every Breach wall (SPEC §7.11).
      const guard = guardFromUrl();
      const wall = laserFromUrl() === 'wall';
      this.world = createWorld((guard || wall) && opts.objective ? { ...opts, objective: { ...opts.objective, ...(guard && { guard }), ...(wall && { laser: 'on' as const }) } } : opts);
      this.applyUrlSetup();
    }
    this.carry = 0;
    if (!demo) this.controls = new Controls(this);
    this.terrainView = new TerrainView(this, this.world.terrain, demo ? undefined : lookFromUrl());
    // The lit pictures onto the terrain's sheets, just made if this is the first battle on them: as they are where the light is worked, lit once at off.
    const pilot = lightPilot();
    pilot?.swap(this.textures);
    this.light = pilot?.battle(this, this.layout, this.world) ?? null;
    if (!demo) {
      this.posts = new StreetPosts(this.world.terrain);
      this.buildings = new LitBuildings(this.world.terrain, this.posts.ground);
      this.search = new Searchlights(this.world);
    }
    this.posts.step(this.world);
    this.buildings.step(this.world);
    this.postView = new PostView(this, this.posts);
    this.behemothView = hullArt(this.world.behemoth.chassis.id).view(this, this.world.behemoth);
    this.behemothView.root.setDepth(5);
    const trailer = this.world.behemoth.trailer;
    this.trailerView = trailer ? new TrailerView(this, trailer) : null;
    this.trailerView?.root.setDepth(4.5);
    this.marks = new GroundMarks(this, Math.ceil((height + 120) / 3) * 2);
    this.ground = {
      wet: this.wetAt,
      mark: (x, y, heading, key) => this.marks.stamp(x, y, heading, key),
      dust: (x, y) => this.fx.treadDust(x, y),
      spray: (x, y) => this.fx.wake(x, y),
    };
    this.units = new UnitViews(this);
    this.trainView = new TrainView(this);
    this.monolithView = this.world.monolith ? new MonolithView(this, this.world.terrain.height, !!this.world.monolith.enter) : null;
    this.searchView = new SearchlightView(this, this.search);
    this.rocketCalled = false;
    this.wasCaught = false;
    this.caughtShownAt = null;
    this.drones = new DroneViews(this);
    this.pools = new PoolViews(this);
    this.oil = new OilViews(this);
    this.salvage = new SalvageMotes(this, this.world.terrain.height);
    this.locks = new LockViews(this);
    this.traces = new RadarTraces(this);
    this.command = new CommandView(this);
    this.lanes = new LaserLanes(this);
    this.barrages = new BarrageViews(this);
    this.civilians = new CivilianViews(this, this.terrainView.overlaySheet);
    this.mineRings = new MineRings(this);
    this.charges = new ChargeViews(this);
    this.weather = WeatherView.create(this, this.layout, this.world);
    this.flames = new FlameLayer(this, this.layout);
    this.fx = new Effects(this, this.flames, this.light?.lights);
    this.lasers = new LaserView(this, this.fx);
    this.rails = new RailView(this, this.layout);
    this.pinned = new PinnedLines(this, this.fx);
    this.fires = new FireView(this.flames);
    this.landing = this.add.graphics().setDepth(5);
    // The attract mode is silent: the title shouldn't blare before anyone has asked to play.
    this.audio = demo ? null : BattleAudio.create(this);
    this.status = new ComponentFx();
    this.unitFx = new UnitFx();
    this.hud = demo
      ? null
      : new Hud(this, this.layout, this.world.behemoth, {
          battle: run.battle + 1,
          salvage: run.salvage,
          where: recipeName(this.world.terrain.recipe),
          callsign: run.callsign,
          ...(this.world.condition ? { condition: conditionName(this.world.condition.id, this.world.terrain.recipe.biome) } : {}),
          ...(this.objectiveBattle() ? { directive: this.directiveInfo() } : {}),
          ...(this.world.monolith ? { pursuit: true } : {}),
          ...(this.world.trial ? { trial: true } : {}),
        });
    if (this.world.endless) this.drawSupplyLines();
    else this.drawExtractionLine();
    this.threats = demo ? null : new ThreatIndicators(this, this.layout);
    this.reticle = this.add.image(0, 0, 'reticle').setScrollFactor(0).setDepth(200).setVisible(!demo);
    if (!demo) {
      // The reticle stands in for the system cursor in battle; the menus get it back.
      this.input.setDefaultCursor('none');
      this.events.once('shutdown', () => this.input.setDefaultCursor('default'));
      // Below the strip along the top edge where the threat arrows for what's ahead sit (y 0 to 6), so it never covers one.
      const x = this.layout.fieldX + 3;
      this.botTag = {
        bg: this.add.rectangle(x - 2, 8, 4, 11, hex(PAL.hudBg), 0.75).setOrigin(0, 0).setScrollFactor(0).setDepth(149).setVisible(false),
        text: uiText(this, x, 10, '', { color: PAL.amber, width: this.layout.fieldW - 6, lines: 1 }).setScrollFactor(0).setDepth(150).setVisible(false),
      };
      const e = this.world.endless;
      botLog('battle', e ? `starts an endless run at supply line ${e.startLine}, ${this.world.terrain.recipe.biome}, ${this.world.behemoth.chassis.id}` : `starts battle ${run.battle + 1}, sector ${(run.at?.sector ?? 0) + 1}, ${this.world.objective.mode}, ${this.world.behemoth.chassis.id}`);
    } else {
      this.startDemo(demo);
    }
    this.lockMarks = [];
    this.paused = false;
    this.waveShownAt = null;
    this.alertShownAt = null;
    this.squallShownAt = null;
    this.reviveShown = null;
    this.cookOffShown = null;
    // The mode's goal, called at the start (SPEC §4.4); a sector's objective, the Directive's ask (SPEC §3).
    const mode = MODES[this.world.objective.mode];
    this.objectiveShown = this.world.objective.total > 0 ? { at: 0, text: `${mode.name}\n${mode.goal}` } : null;
    // A Pursuit names what's behind (its prow is already in the frame).
    if (this.world.monolith) this.objectiveShown = { at: 0, text: 'The Monolith is behind you\nOutrun it: destroy its command post ahead' };
    const head = isFinalBattle(run) ? 'Final objective' : `Sector ${(run.at?.sector ?? 0) + 1} objective`;
    if (this.objectiveBattle()) {
      // A Directive that ends on the Monolith names both: what's behind, and the ask ahead.
      this.objectiveShown = {
        at: 0,
        text: this.world.monolith
          ? `${head}: the Monolith is behind you\nOutrun it: destroy the high command ahead`
          : `${head}\n${directiveAsk(run.directive, run.behemoth.chassis, this.par(), this.world.objective.mode, !!this.world.objective.command?.mobile)}`,
      };
    }
    // Until the Monolith is identified, a Pursuit opens as its Directive's own objective would, and
    // the call above waits for the Monolith's entrance (`shownMode`).
    const shown = shownMode(this.world.objective.mode, run.directive);
    this.withheld = null;
    this.conditionAt = null;
    if (shown !== this.world.objective.mode) {
      this.withheld = this.objectiveShown?.text ?? null;
      const ask = this.objectiveBattle() ? `${head}\n${directiveAsk(run.directive, run.behemoth.chassis, this.par(), shown, !!this.world.objective.command?.mobile)}` : `${MODES[shown].name}\nDestroy the command post ahead`;
      this.objectiveShown = { at: 0, text: ask };
    }
    // No extraction: what it is, called at the start (from a later line, which one).
    const e = this.world.endless;
    if (e) this.objectiveShown = { at: 0, text: `No extraction${e.startLine > 0 ? `: from supply line ${e.startLine}` : ''}\nA supply line every 500 m` };

    // A weapon on trial (SPEC §9.2): its goal, after the battle's own call.
    const trial = this.world.trial;
    if (trial) this.callQueue.push(trialCall(trial.weapon));

    this.game.events.on(Phaser.Core.Events.BLUR, this.onBlur, this);
    this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => this.game.events.off(Phaser.Core.Events.BLUR, this.onBlur, this));

    this.syncCamera();
    this.render(0);
    this.light?.update(0, this.world, this.drawn());
  }

  private onBlur(): void {
    this.paused = true;
  }

  /** A sector's objective battle in a real run (not the attract mode). */
  private objectiveBattle(): boolean {
    return !this.demo && !this.ctx.endless && isObjectiveBattle(this.ctx.run);
  }

  /** The battle's par (Breakthrough), from its actual length (a practice `?exit` changes it). */
  private par(): number | null {
    return battlePar(this.ctx.run, this.world.exitX - START_X);
  }

  /** The Directive's ask for the HUD. */
  private directiveInfo(): NonNullable<HudRun['directive']> {
    const goal = DIRECTIVES[this.ctx.run.directive].goal;
    const total = this.world.objective.total;
    return { goal, par: this.par(), need: goal.kind === 'share' && total > 0 ? requiredTargets(goal.share, total) : null };
  }

  /** The run summary for a destroyed run: the run so far plus this battle, and the blast's still. */
  private toSummary(): void {
    if (this.ctx.endless) {
      showSummary(this, { endless: this.endEndless(), shot: this.shot, earned: runEarned(this.ctx) });
      return;
    }
    const final = this.final ?? { summary: this.blastSummary(), rank: null };
    showSummary(this, { summary: final.summary, shot: this.shot, rank: final.rank, earned: runEarned(this.ctx), authorized: runAuthorized(this.ctx) });
  }

  /** An endless run's end, once: summed up, and offered to the endless best if every moment of it counted. */
  private endEndless(): EndlessSummary {
    return (this.endlessEnd ??= endEndless(this.ctx.run, this.world, this.counted && realFor(this.ctx)));
  }

  /** The run summed up with the battle the reactor went up in. */
  private blastSummary(): RunSummary {
    const w = this.world;
    const stand = w.lastStand ? { time: w.lastStand.time, wave: w.lastStand.wave } : null;
    return summarizeRun(this.ctx.run, { stats: w.stats, time: w.time, stand });
  }

  /** A still of the battlefield column as the blast fills it (SPEC §5.1: the summary's replay frame). */
  private takeShot(): void {
    const scale = this.cameras.main.zoom;
    const { fieldX, fieldW, height } = this.layout;
    try {
      this.game.renderer.snapshotArea(Math.round(fieldX * scale), 0, Math.round(fieldW * scale), Math.round(height * scale), (img) => {
        if (!(img instanceof HTMLImageElement) || !this.sys.isActive()) return;
        const add = () => {
          if (this.textures.exists(SHOT_KEY)) this.textures.remove(SHOT_KEY);
          this.textures.addImage(SHOT_KEY, img);
          this.shot = SHOT_KEY;
        };
        // The image decodes asynchronously; the summary just goes without a still if it never does.
        if (img.complete) add();
        else img.onload = add;
      });
    } catch {
      // No still on a renderer that can't take one.
    }
  }

  /**
   * An endless run's supply lines (SPEC §3.2): a band across the field in the HUD's glow, two rules
   * with a dashed line between them (not the extraction line's hazard stripes), and its number over
   * its left end. Two are drawn, and moved as lines are crossed: the next one ahead, and the last one crossed.
   */
  private drawSupplyLines(): void {
    const fieldW = this.world.terrain.height;
    this.supplyMarks = [0, 1].map(() => {
      const g = this.add.graphics().setDepth(1.5);
      g.fillStyle(hex(PAL.outline), 0.55).fillRect(0, -4, fieldW, 8);
      g.fillStyle(hex(PAL.glowDim)).fillRect(0, -3, fieldW, 1).fillRect(0, 2, fieldW, 1);
      g.fillStyle(hex(PAL.glow));
      for (let x = 2; x < fieldW; x += 8) g.fillRect(x, -1, 4, 2);
      // At the field's left edge, where the hull (mid-field as often as not) doesn't cover it as it crosses.
      const label = this.add.bitmapText(4, -6, FONT_KEY, '').setOrigin(0, 1).setTint(hex(PAL.glow)).setDepth(1.5);
      return { g, label };
    });
    this.placeSupplyLines();
  }

  /** The supply line marks where the lines are now: the next one, and the last one crossed (none before the first). */
  private placeSupplyLines(): void {
    const e = this.world.endless!;
    const at: [number, number | null][] = [
      [e.line + 1, e.nextX],
      [e.line, this.crossedX],
    ];
    this.supplyMarks.forEach(({ g, label }, i) => {
      const [line, x] = at[i]!;
      g.setVisible(x !== null);
      label.setVisible(x !== null);
      if (x === null) return;
      g.setY(viewY(x));
      label.setText(fontText(`Supply line ${line}`)).setY(viewY(x) - 6);
    });
  }

  /** Hazard stripes across the field at the extraction line, with a label. */
  private drawExtractionLine(): void {
    const w = this.world;
    const y = viewY(w.exitX);
    const fieldW = w.terrain.height;
    const g = this.add.graphics().setDepth(1.5);
    g.fillStyle(hex(PAL.outline), 0.6).fillRect(0, y - 3, fieldW, 6);
    for (let x = 0; x < fieldW; x += 8) {
      g.fillStyle(hex(PAL.amber)).fillRect(x, y - 2, 4, 4);
      g.fillStyle(hex(PAL.steelDark)).fillRect(x + 4, y - 2, 4, 4);
    }
    this.add.bitmapText(fieldW / 2, y - 6, FONT_KEY, fontText('Extraction')).setOrigin(0.5, 1).setTint(hex(PAL.amber)).setDepth(1.5);
  }

  override update(_time: number, deltaMs: number): void {
    if (this.demo) {
      this.updateDemo(deltaMs / 1000);
      return;
    }
    const cam = this.cameras.main;
    const hull = this.world.behemoth;
    const { fieldX, fieldW, height } = this.layout;
    this.controls.update(deltaMs / 1000, { x: viewX(hull.x, hull.y) - cam.scrollX, y: viewY(hull.x) - cam.scrollY }, { x: fieldX, y: 0, w: fieldW, h: height });
    // A bot at the controls goes on to the summary as the player's key does, once the blast has been seen.
    if (this.world.behemoth.destroyed && (this.controls.summaryPressed() || this.botPace.due(deltaMs / 1000, 1))) {
      this.toSummary();
      return;
    }
    if (this.controls.restartPressed()) {
      // After the reactor goes, a real run is over: on to its summary. Otherwise R retries this
      // battle from its start (playtest convenience, like resuming a save mid-battle).
      if (this.world.behemoth.destroyed && realFor(this.ctx)) this.toSummary();
      else if (!this.won) this.scene.restart(this.ctx);
      return;
    }
    if (this.won && !this.paused) {
      this.outro -= deltaMs / 1000;
      if (this.outro <= 0) {
        enterNode(this, this.won);
        return;
      }
    }
    if (this.controls.pausePressed()) this.paused = !this.paused;
    if (this.controls.debugPressed()) this.showDebug = !this.showDebug;
    if (this.controls.mutePressed()) toggleMute(this.sound);
    this.audio?.setPaused(this.paused);

    // While a bot drives, the reticle shows where it aims.
    const last = this.lastCmd;
    const aim = botDriving() ? { x: viewX(last.aimX, last.aimY) - cam.scrollX, y: viewY(last.aimX) - cam.scrollY } : this.controls.reticle();
    this.reticle.setPosition(Math.round(aim.x), Math.round(aim.y));

    const dt = deltaMs / 1000;
    const stepOnce = this.paused && this.devStep;
    this.devStep = false;
    if (!this.paused || stepOnce) {
      const steps = stepOnce ? 1 : this.advance(deltaMs, this.simTimeScale());
      const player = this.controls.command(this.cameras.main);
      if (!botDriving()) this.lastCmd = player;
      const wreckAt = immobilizeAtFromUrl();
      const cookAt = cookOffAtFromUrl();
      for (let i = 0; i < steps; i++) {
        this.capture();
        // Once: a revive by the drones must not be undone straight away.
        if (wreckAt !== null && this.world.time >= wreckAt && !this.world.behemoth.immobilized && !this.world.revived) {
          damageTreads(this.world.behemoth, Infinity, this.world.events);
        }
        if (cookAt !== null && this.world.time >= cookAt && this.world.behemoth.magazine.hp > 0) {
          damageComponent(this.world.behemoth, 'magazine', Infinity, this.world.events);
        }
        // A bot at the controls (dev) commands every step, whatever the player is doing.
        const cmd = commandFor(this.world, player);
        this.lastCmd = cmd;
        stepWorld(this.world, cmd);
        this.posts.step(this.world);
        this.buildings.step(this.world);
        this.search.step(this.world);
        // One-shot inputs apply once, however many sim steps this frame runs.
        player.toggleAuto = null;
      }
      this.interp.alpha = this.carry;
      this.syncCamera();
      this.audio?.handle(this.world.events, this.world, this.wetAt);
      this.audio?.update(this.world, this.lastCmd, this.wetAt);
      this.handleEvents();
      this.render(dt);
    } else {
      this.carry = 0;
    }
    // After every view has drawn, and while paused too (the console's levers show at once): the frame's light.
    this.light?.update(this.paused && !stepOnce ? 0 : dt, this.world, this.drawn());

    const hud = this.hud!;
    hud.update(this.world, this.paused ? 0 : dt, this.salvage.inFlight());
    // The last stand's messages, and the alert banner, sit at the top of the field, out of the fight's way.
    const top =
      (this.world.lastStand !== null || this.chaserBanner() !== null || this.alertBanner() !== null || this.objectiveBanner() !== null || this.conditionBanner() !== null) &&
      !this.world.behemoth.destroyed &&
      !this.paused;
    hud.message(this.statusMessage(), top);
    hud.setDebug(this.showDebug ? this.debugLines() : null);
    this.showBotTag();
  }

  /** How a battle ended for the bot's log line: when, what it killed and earned, and the drive it had left. */
  private battleTally(): string {
    const w = this.world;
    return `${Math.round(w.time)} s, ${w.stats.kills} kills, +${w.stats.salvage} salvage, ${w.behemoth.chassis.drive.noun.toLowerCase()} ${Math.round(treadIntegrity(w.behemoth) * 100)}%`;
  }

  /** The tag over the field's top left while a bot drives (the dev console can hand over or take back at any moment). */
  private showBotTag(): void {
    const tag = this.botTag!;
    const line = botLine(null);
    tag.text.setVisible(line !== '');
    tag.bg.setVisible(line !== '');
    if (line === '') return;
    updateText(tag.text, line);
    tag.bg.setSize(tag.text.width + 4, 11);
  }

  // ── Attract mode (the title's background) ─────────────────────────────────────────────────────

  /** The clip's caption and fade-in; the scene sits below the title. */
  private startDemo(clip: DemoClip): void {
    this.demoLeft = clip.length;
    this.scene.sendToBack();
    const { width, height } = this.layout;
    // Top left, above the title's menu band: clear of the menu, the run setup and its band, the score
    // list, and the version stamp at every resolution. A long line wraps; past what fits above the band
    // it runs on along the last line, clipped. A dark backing keeps it readable over the fight ahead.
    const caption = uiText(this, CAPTION_MARGIN, CAPTION_MARGIN, demoCaption(clip), { width: Math.floor(width * DEMO.captionW), lines: demoCaptionLines(height) }).setScrollFactor(0).setDepth(150);
    const pad = 3;
    this.add.rectangle(CAPTION_MARGIN - pad, CAPTION_MARGIN - pad, caption.width + 2 * pad, caption.height + 2 * pad, hex(PAL.hudBg), 0.6).setOrigin(0, 0).setScrollFactor(0).setDepth(149);
    this.cameras.main.fadeIn(DEMO.fade * 1000);
  }

  /**
   * How many sim steps this frame runs: its real time at 60 steps a second times `scale` (the dev
   * console's speed), the fraction of a step carried to the next frame. A long stall (a tab switch,
   * a breakpoint) runs `MAX_STEPS` and drops the rest, so it never spirals catching up.
   */
  private advance(elapsedMs: number, scale = 1): number {
    const plan = frameSteps(this.carry, elapsedMs, SIM_HZ * scale, MAX_STEPS);
    this.carry = plan.carry;
    return plan.steps;
  }

  /** The autopilot plays the clip; when it's done (or the battle ends), fade to the next one. */
  private updateDemo(dt: number): void {
    const w = this.world;
    const steps = this.advance(dt * 1000);
    for (let i = 0; i < steps; i++) {
      this.capture();
      const cmd = demoCommand(w);
      this.lastCmd = cmd;
      stepWorld(w, cmd);
      this.posts.step(w);
      this.buildings.step(w);
      this.search.step(w);
    }
    this.interp.alpha = this.carry;
    this.syncCamera();
    this.handleEvents();
    this.render(dt);
    this.light?.update(dt, this.world, this.drawn());
    const before = this.demoLeft;
    this.demoLeft -= dt;
    // An extraction ends the clip early (the line would scroll by into empty ground); a detonation
    // plays out first.
    if (w.extractedAt !== null && this.demoLeft > DEMO.fade + 1) this.demoLeft = DEMO.fade + 1;
    if (before > DEMO.fade && this.demoLeft <= DEMO.fade) {
      this.cameras.main.fadeOut(DEMO.fade * 1000);
      this.cameras.main.once(Phaser.Cameras.Scene2D.Events.FADE_OUT_COMPLETE, () => this.scene.restart());
    }
  }

  /**
   * The practice URL's setup that acts on the built world (`?spawn`), and the dev console's switches
   * from the start (`?god&freeze&nospawns&debug&speed`, only with the console on, or on the
   * performance report's page, `?perf`, which plays with `god`). The console keeps them on from then
   * (it starts from the same params).
   */
  private applyUrlSetup(): void {
    const w = this.world;
    for (const [id, n] of Object.entries(spawnFromUrl())) for (let i = 0; i < n; i++) devSpawn(w, id as EnemyId, 'near');
    const sappers = sappersFromUrl();
    if (sappers) devSappers(w, sappers.state, sappers.component);
    const jump = jumpTroopsFromUrl();
    if (jump) devJumpTroops(w, jump);
    const radar = radarFromUrl();
    if (radar) devRadar(w, radar);
    const laser = laserFromUrl();
    if (laser === 'near' || laser === 'far') devLaser(w, laser);
    const apc = apcFromUrl();
    if (apc) devApc(w, apc.how, apc.load);
    const regiment = regimentFromUrl();
    if (regiment) devRegiment(w, regiment);
    const jeep = jeepFromUrl();
    if (jeep) devJeep(w, jeep);
    const chaser = chaserFromUrl();
    if (chaser) devChaserSetup(w, chaser);
    const alight = { ahead: devFire, wreck: devWreck, plasma: devPlasma };
    for (const a of fireFromUrl()) alight[a](w);
    if (squallFromUrl()) devSquall(w, 'now');
    if (!DEV_ENABLED && !PERF) return;
    const dev = devSwitchesFromUrl();
    // Only what's asked for: a readout or speed set from the console carries on into the next battle.
    if (dev.god) setInvulnerable(w, true);
    if (dev.freeze) w.dev.frozen = true;
    if (dev.nospawns) w.encounter.off = true;
    if (dev.debug) this.showDebug = true;
    if (dev.speed !== 1) this.devTimeScale = dev.speed;
  }

  /** Slow-motion beat in the last moments before the reactor goes (SPEC §5.1). */
  private simTimeScale(): number {
    const fuse = this.world.behemoth.reactorFuse;
    return (fuse !== null && fuse < 0.5 ? 0.3 : 1) * this.devTimeScale;
  }

  /** The dev console's handle on this battle; null in the attract mode or before the battle is built. */
  devHooks(): BattleDev | null {
    if (this.demo || !this.world || !this.sys.isActive()) return null;
    const scene = this;
    return {
      get world() {
        return scene.world;
      },
      get paused() {
        return scene.paused;
      },
      set paused(on) {
        scene.paused = on;
      },
      get timeScale() {
        return scene.devTimeScale;
      },
      set timeScale(k) {
        scene.devTimeScale = k;
      },
      get debug() {
        return scene.showDebug;
      },
      set debug(on) {
        scene.showDebug = on;
      },
      step: () => {
        this.devStep = true;
      },
      setCondition: (id) => {
        devCondition(this.world, id);
        this.weather?.destroy();
        this.weather = WeatherView.create(this, this.layout, this.world);
      },
      restart: () => this.scene.restart(this.ctx),
      announce: (id) => void this.callQueue.push(commendationCall(id)),
      get light() {
        return scene.light;
      },
    };
  }

  private statusMessage(): string | null {
    const w = this.world;
    const b = w.behemoth;
    if (this.paused) return `Paused - ${keyLabel('Esc', 'Start')} to resume`;
    const ls = w.lastStand;
    if (b.destroyed) {
      // Kept off the field until the summary's still has been taken.
      if (this.detonatedAt !== null && this.time.now - this.detonatedAt < SHOT_DELAY_MS + 200) return null;
      const n = w.stats.blastKills;
      const stand = ls ? `\nHeld out ${Math.floor(ls.time)}s against ${ls.wave} ${ls.wave === 1 ? 'wave' : 'waves'}` : '';
      const battles = this.ctx.run.battle;
      const run = w.endless ? `\n${endlessRunLine(w)}` : `\nRun over after ${battles} ${battles === 1 ? 'battle' : 'battles'} won`;
      return `Reactor detonated\n${this.ctx.run.callsign} is lost\n${n} destroyed in the blast${stand}${run}\n${keyLabel('Enter', 'A')} - run summary${realFor(this.ctx) || usingPad() ? '' : '   R - restart'}`;
    }
    if (this.won) {
      const call = this.outroCall();
      if (call) return call;
      const r = this.won.run;
      const taken = r.lastBattle?.taken;
      // Over the line with the Monolith still coming (a Pursuit's post missed), it's an escape.
      const out = w.monolith?.alive ? 'Escaped the Monolith' : 'Extracted';
      // What a sector objective missed cost in extraction salvage (SPEC §3).
      const forfeit = r.lastBattle?.forfeit ? `: -${r.lastBattle.forfeit} salvage` : '';
      const head =
        r.next === 'won'
          ? `${out}\nDirective complete`
          : r.next === 'failed'
            ? `${out}\nDirective failed`
            : taken !== undefined
              ? `${out}\nSector objective ${taken ? 'taken' : `missed${forfeit}`}`
              : `${out}\nBattle ${r.battle} won`;
      const o = r.lastBattle?.objective;
      // The run's last battle pays no shares (SPEC §3): its report carries no figure, and the banner names none.
      const paid = o?.salvage !== undefined ? `: +${o.salvage}` : '';
      if (o && w.monolith) return `${head}\n${o.destroyed > 0 ? `Command post destroyed${paid}` : w.objective.unpaid ? 'Command post missed' : 'Command post missed: no bonus'}`;
      const names = MODES[w.objective.mode].target;
      return o && names ? `${head}\n${o.destroyed} of ${o.total} ${names[1]} destroyed (${objectivePercent(o)}%)${paid}` : head;
    }
    const blink = Math.floor(w.time * 6) % 2 === 0;
    if (b.reactorFuse !== null) return blink ? 'Reactor critical!' : ' ';
    const sinceRevive = this.reviveShown ? w.time - this.reviveShown.at : Infinity;
    if (this.reviveShown?.ok && sinceRevive < 2.5) return 'Drones revived the treads\nGet moving!';
    if (this.cookOffShown && w.time - this.cookOffShown.at < 3) {
      return this.cookOffShown.vented ? 'Magazine cooked off\nBlowout panels vented it\nAll ammo lost' : 'Magazine cooked off!\nAll ammo lost';
    }
    const t = hitched(b);
    if (t && t.jettisonHeld > 0) {
      const n = 12;
      const filled = Math.round((t.jettisonHeld / TRAILER_MINE.jettisonHold) * n);
      return `Jettison trailer\n${'#'.repeat(filled)}${'-'.repeat(n - filled)}`;
    }
    if (canSelfDestruct(b)) {
      let head = 'Reactor critical';
      if (ls) {
        // Announce each wave for a few seconds as it comes in.
        const sinceWave = this.waveShownAt === null ? Infinity : w.time - this.waveShownAt;
        if (w.revive) {
          // The drones are on it: the work bar instead of the wave call.
          const reviver = baySites(b).find((site) => site.live && site.bay?.def.kind === 'drones' && site.bay.integrity.hp > 0)?.bay;
          const need = reviver?.def.kind === 'drones' ? reviver.def.revive.work : 1;
          const n = 12;
          const filled = Math.min(n, Math.round((w.revive.work / need) * n));
          head = `Immobilized - drones reviving\n${'#'.repeat(filled)}${'-'.repeat(n - filled)}`;
        } else if (this.reviveShown && !this.reviveShown.ok && sinceRevive < 2.5) head = 'Drones lost - revive failed';
        else if (ls.time < 3) head = 'Immobilized - last stand';
        else if (sinceWave < 2.5) head = blink ? `Wave ${ls.wave} incoming` : ' ';
        else head = `Last stand - wave ${ls.wave}`;
      } else if (b.immobilized && w.monolith?.alive) {
        // A Pursuit: no last stand while the Monolith lives. It rolls over the stopped hull.
        head = 'Immobilized under the Monolith';
      }
      const n = 12;
      const filled = Math.round((b.selfDestructHeld / DETONATION.selfDestructHold) * n);
      const progress = b.selfDestructHeld > 0 ? `\n${'#'.repeat(filled)}${'-'.repeat(n - filled)}` : '';
      return `${head}\nHold X - final protocol${progress}`;
    }
    return this.chaserBanner() ?? this.objectiveBanner() ?? this.alertBanner() ?? this.conditionBanner();
  }

  /**
   * The condition (SPEC §4.6), called at the start (after the objective's call, if there is one),
   * and each squall as it builds.
   */
  private conditionBanner(): string | null {
    const w = this.world;
    const c = w.condition;
    if (!c || w.lastStand || w.extractedAt !== null) return null;
    const start = this.conditionAt ?? (this.objectiveShown?.at === 0 ? 3 : 0);
    const name = conditionName(c.id, w.terrain.recipe.biome);
    if (w.time >= start && w.time < start + 3) return c.id === 'night' ? CONDITIONS.night.banner : `${name}\n${CONDITIONS[c.id].banner}`;
    if (this.squallShownAt !== null && w.time - this.squallShownAt < 2.5) return `${name}: squall\n${c.lightning ? 'Steer off the glow' : 'Sight closing in'}`;
    return null;
  }

  /** For a few seconds after an objective call: the goal at the start, each target, the outcome. */
  private objectiveBanner(): string | null {
    const w = this.world;
    const o = this.objectiveShown;
    if (!o || w.time - o.at > BANNER_TIME || w.lastStand || w.extractedAt !== null) return null;
    return o.text;
  }

  /** An armored train's engines under way pour smoke from their stacks; one left behind a wreck has let its fire go. By night as much of it as the engine is drawn: none from one the dark hides. */
  private trainSmoke(w: World, dt: number): void {
    const tr = w.train;
    this.stackTimer -= dt;
    if (!tr || this.stackTimer > 0) return;
    this.stackTimer = 0.06;
    for (const e of w.enemies) {
      if (!e.alive || e.def.id !== TRAIN_CARS.engine.enemy || e.ai.charging || e.ai.under || Math.abs(e.x - w.behemoth.x) > this.layout.height) continue;
      if (byNight(w) && !onBeat(this.stackCarry, e.id, revealed(e))) continue;
      const at = pose(this.interp, e);
      const x = at.x + Math.cos(at.heading) * TRAIN_ART.engine.stack;
      const y = at.y + Math.sin(at.heading) * TRAIN_ART.engine.stack;
      if (Math.random() < 0.35) this.fx.heavySmoke(x, y);
      else this.fx.smokePuff(x, y);
    }
  }

  /** The banner for an objective event (SPEC §4.4). */
  private objectiveCall(what: 'destroyed' | 'lost', done: boolean, enemy: EnemyId, stranded = 0): string {
    const o = this.world.objective;
    const names = MODES[o.mode].target ?? ['target', 'targets'];
    if (isCommandPost(enemy) && this.world.monolith) {
      // A Pursuit's post (the mobile one since Dec 22, 2026; the static one in practice): the Monolith was run from it.
      if (what === 'destroyed') return `Command post destroyed${o.unpaid ? '' : `: +${objectiveBonus(o, this.world.salvageScale)}`}\nThe Monolith destroys itself`;
      return `${o.command?.mobile?.state === 'escaped' ? 'Mobile command post escaped' : 'Command post missed'}\nThe Monolith keeps coming: make for the extraction line`;
    }
    if (enemy === 'commandPost') return what === 'destroyed' ? 'Command post destroyed\nReinforcements cut off' : 'Command post bypassed\nObjective missed';
    // The mobile one (SPEC §7.9): got away over the extraction line, or left behind.
    if (enemy === 'mobilePost') {
      if (what === 'destroyed') return 'Mobile command post destroyed\nReinforcements cut off';
      return o.command?.mobile?.state === 'escaped' ? 'Mobile command post escaped\nObjective missed' : 'Mobile command post bypassed\nObjective missed';
    }
    // A sector objective's share of the convoy (Interdiction): the moment it's taken.
    const goal = this.objectiveBattle() ? DIRECTIVES[this.ctx.run.directive].goal : null;
    if (what === 'destroyed' && goal?.kind === 'share' && o.destroyed === requiredTargets(goal.share, o.total) && !done) {
      const left = o.total - o.destroyed - o.lost;
      return `Convoy stopped\nObjective taken - ${left} ${left === 1 ? names[0] : names[1]} left`;
    }
    // The objective is a share (SPEC §4.4): each target down raises the percentage and pays its part.
    const pct = objectivePercent(o);
    // What the shares have paid, in the three places a banner says it; nothing in the run's last battle, which pays none (SPEC §3).
    const sum = objectiveBonus(o, this.world.salvageScale);
    const paid = o.unpaid ? '' : `: +${sum}`;
    const gain = (then: string): string => (o.unpaid ? `${then[0]!.toUpperCase()}${then.slice(1)}` : `+${sum} salvage - ${then}`);
    const banked = o.unpaid ? '' : `\n+${sum} salvage`;
    if (o.mode === 'intercept') {
      const left = o.total - o.destroyed - o.lost;
      if (what === 'lost') return left > 0 ? `An engine got through\n${left} ${left === 1 ? names[0] : names[1]} left on the field` : `The train got through\n${o.destroyed} of ${o.total} engines destroyed${paid}`;
      // Left behind a wreck (SPEC §7.3): out of the fight, and counted.
      const fate = stranded > 0 ? (stranded === 1 ? 'Engine stranded' : `${stranded} engines stranded`) : 'Engine destroyed';
      if (done && objectiveComplete(o)) return `${stranded > 0 ? fate : 'Last engine destroyed'} - 100%\nThe train is stopped${paid}`;
      return `${fate} - ${pct}%\n${gain('the train slows')}`;
    }
    if (done) {
      if (objectiveComplete(o)) {
        if (o.mode === 'gauntlet') return `Line cleared - 100%\nEvery raider destroyed${paid}`;
        return o.mode === 'breach' ? `Fortress breached - 100%\nEvery gun silenced${paid}` : `Convoy destroyed - 100%\nNothing got away${paid}`;
      }
      const whole = o.mode === 'breach' ? 'Fortress' : o.mode === 'gauntlet' ? 'Raiders' : 'Convoy';
      return o.destroyed === 0 ? `Objective failed\nNo ${names[1]} destroyed` : `${whole} ${pct}% destroyed${banked}`;
    }
    const left = o.total - o.destroyed - o.lost;
    const tail = `${left} ${left === 1 ? names[0] : names[1]} left`;
    if (what === 'destroyed') return `${names[0][0]!.toUpperCase()}${names[0].slice(1)} destroyed - ${pct}%\n${gain(tail)}`;
    return o.mode === 'chase' || o.mode === 'gauntlet' ? `A ${names[0]} got away\n${tail}` : `A ${names[0]} left behind\n${tail}`;
  }

  /** After the extraction call has had `OUTRO_TIME`, each commendation the battle earned has the banner for `BANNER_TIME`. */
  private outroCall(): string | null {
    // The outro began at OUTRO_TIME + BANNER_TIME × calls: this is how long since the extraction's call ended.
    const since = BANNER_TIME * this.outroCalls.length - this.outro;
    return since >= 0 ? (this.outroCalls[Math.floor(since / BANNER_TIME)] ?? null) : null;
  }

  /** While the brake's tank is on its way (SPEC §7.14, `sim/chaser.ts`): the kind, and what brought it. It ends as the tank drives on. */
  private chaserBanner(): string | null {
    const c = this.world.chaser.warning;
    return c ? `${ENEMIES[c.kind].name} closing\nToo long on the brake` : null;
  }

  /** For a few seconds after the alert clock sends a wave (SPEC §4.2): it's on its way. */
  private alertBanner(): string | null {
    const w = this.world;
    if (this.alertShownAt === null || w.time - this.alertShownAt > 2.5 || w.lastStand || w.extractedAt !== null) return null;
    return `Enemy reinforcements\nWave ${w.encounter.alert.wave}`;
  }

  /**
   * Screen shake with its amplitude in game pixels. Phaser's intensity is a fraction of the
   * camera size, applied with zoom twice over, so it's converted here to stay the same on every
   * render scale.
   */
  /** Whether a sim point is in a river (shallows or deep water). */
  private wet(x: number, y: number): boolean {
    const t = this.world.terrain.tileAt(x, y);
    return t !== undefined && isWet(t.mat);
  }

  private readonly wetAt = (x: number, y: number): boolean => this.wet(x, y);

  private shake(ms: number, gamePx: number): void {
    const cam = this.cameras.main;
    cam.shake(ms, gamePx / (cam.width * cam.zoom));
  }

  /** Troops on foot falling: a hit and a puff, and the body left on the ground for those who leave one (`EnemyArt.fallen`), lying as he faced. */
  private troopDown(fallen: string | undefined, id: number, x: number, y: number): void {
    this.fx.impact(x, y);
    this.fx.smokePuff(x, y);
    if (fallen && !this.wet(x, y)) this.units.addDecal(fallen, x, y, this.units.enemyHeading(id), 1.6);
  }

  /** Remember what's drawn before a sim step, for render interpolation. */
  private capture(): void {
    const w = this.world;
    this.interp.capture(w.frame, [w.frame.left]);
    capturePose(this.interp, w.behemoth);
    for (const t of w.behemoth.turrets) this.interp.capture(t, [t.angle]);
    for (const h of w.behemoth.hardpoints) this.interp.capture(h, [h.angle]);
    if (w.behemoth.trailer) capturePose(this.interp, w.behemoth.trailer);
    for (const m of w.mines) capturePose(this.interp, m);
    for (const c of w.civilians) capturePose(this.interp, c);
    for (const d of w.drones) capturePose(this.interp, d);
    for (const e of w.enemies) capturePose(this.interp, e, e.turret);
    for (const p of w.projectiles) capturePose(this.interp, p);
    if (w.monolith) this.interp.capture(w.monolith, [w.monolith.x]);
  }

  private syncCamera(): void {
    // View y = -sim x, so the frame's trailing edge (sim x = left) lands on the bottom of the screen.
    // Scroll moves in whole *screen* pixels, so everything placed on whole game pixels (tiles,
    // trees, decals) stays locked together while the view glides.
    const cam = this.cameras.main;
    const { fieldX, height } = this.layout;
    const left = this.interp.lerp(this.world.frame, 0, this.world.frame.left);
    cam.setScroll(-fieldX, Math.round((-left - height) * cam.zoom) / cam.zoom);
  }

  private render(dt: number): void {
    const w = this.world;
    const b = w.behemoth;
    // By night, how much of each unit is drawn, once a frame before anything is (render/reveal.ts): every view and light reads it.
    stepReveal(w, dt);
    // Under the light, the ground is drawn a shadow's length further ahead: what stands there throws its shadow into the view.
    this.terrainView.update(w.frame.left, this.layout.height + (this.light?.reach ?? 0), w.time);
    this.postView.update(w.frame.left, this.layout.height + (this.light?.reach ?? 0));
    const bp = pose(this.interp, b);
    const rings = b.turrets.map((t) => this.interp.lerpAngle(t, 0, t.angle));
    const mounts = b.hardpoints.map((h) => this.interp.lerpAngle(h, 0, h.angle));
    this.behemothView.update(b, bp, rings, mounts, dt, w.time, w.drones);
    this.lasers.update(dt, (slot) => this.behemothView.drawnMuzzle(b, slot));
    this.rails.update(dt, (slot) => this.behemothView.drawnMuzzle(b, slot), this.cameras.main);
    this.trailerView?.update(b, w.mines, this.interp, dt, w.time);
    this.units.update(w, this.interp, dt, w.frame.left - 64);
    this.trainView.update(w.train, w.terrain, w.time, dt, this.fx);
    this.trainSmoke(w, dt);
    const m = w.monolith;
    if (m && this.monolithView) {
      const left = this.interp.lerp(w.frame, 0, w.frame.left);
      const back = this.monolithView.update(m, this.interp.lerp(m, 0, m.x), left, this.layout.height, w.time, dt, this.fx);
      // Its prow back in the frame after it had been left behind.
      if (back && m.alive && !b.destroyed) this.objectiveShown = { at: w.time, text: 'Monolith closing in\nSpeed up to pull away' };
      // Its entrance, where the opening didn't name it: what's behind, and the ask, as they are called once it is known.
      if (this.withheld && this.monolithView.seen) {
        this.objectiveShown = { at: w.time, text: this.withheld };
        this.withheld = null;
        // The weather's call, not made yet, waits for it.
        if (w.time < BANNER_TIME) this.conditionAt = w.time + BANNER_TIME;
      }
    }
    // The searchlights' lenses, the Monolith's on its prow as drawn, each at the place the light gave its beam last frame.
    this.searchView.update(m ? this.interp.lerp(m, 0, m.x) : null, (key) => this.light?.fade.stateOf(key)?.place ?? 0);
    // Damaged vehicles spark, smoke, and burn. Hidden units give nothing away; by night one the dark hid gives off as much as it is drawn.
    const damaged: UnitStatus[] = [];
    for (const e of w.enemies) {
      const shown = revealed(e);
      if (!e.alive || shown <= 0 || e.ai.under || e.def.mobility === 'foot') continue;
      const at = pose(this.interp, e, e.turret);
      damaged.push({ id: e.id, x: at.x, y: at.y, frac: e.hp / e.def.hp, radius: e.def.radius, shown });
    }
    this.unitFx.update(damaged, dt, this.fx);
    this.drones.update(w.behemoth, w.drones, this.interp, dt, w.time, this.fx);
    // After the hull, units, and drones are drawn: the lines start where they are now.
    this.pinned.update(dt);
    this.pools.update(w.pools, dt, w.time, this.fx);
    this.oil.update(w.spills);
    this.fires.update(
      w,
      this.interp,
      dt,
      this.fx,
      (slot) => this.behemothView.drawnMuzzle(b, slot),
      (x, y) => this.units.addDecal('char', x, y, Math.random() * Math.PI * 2, 1.5, 0.8 + Math.random() * 0.5),
    );
    this.flames.update(dt, this.cameras.main);
    this.barrages.update(w.barrages, w.time);
    this.civilians.update(w.civilians, this.interp);
    this.mineRings.update(w.terrain, w.frame.left, this.layout.height, w.time);
    this.charges.update(w, bp, w.time);
    this.traces.update(w, this.interp, w.time);
    this.command.update(w, this.interp, w.time);
    this.lanes.update(w.lanes, w.time, (x, y) => this.units.addDecal('char', x, y, Math.random() * Math.PI * 2, 1.5, 0.9 + Math.random() * 0.4));
    this.locks.update(w.enemies, b, this.interp, w.time);
    // Salvage flies to the hull (a gone hull: it scatters and fades).
    const landed = this.salvage.update(dt, b.destroyed ? null : bp);
    if (landed > 0) this.audio?.pickup(landed);
    this.weather?.update(w, this.interp, this.cameras.main, dt);
    // A Pursuit's post is marked from the start, before it stands.
    const post = w.monolith && w.objective.command?.state === 'waiting' ? w.objective.command : null;
    this.threats?.update(w.enemies, w.frame, w.time, post, w.lanes);
    this.updateLockMark();
    this.landing.clear();
    for (const p of w.projectiles) {
      if (!p.alive) continue;
      const spec = p.weapon.projectile;
      const look = spec.kind === 'shell' ? spec.look : undefined;
      if (look === 'bfr' || look === 'heavyRocket') {
        const at = pose(this.interp, p);
        this.fx.bfrTrail(at.x, at.y, Math.atan2(p.vy, p.vx));
        // The Monolith's heavy rocket still under the frame's foot: an arrow at the foot, where it will come up.
        const foot = this.interp.lerp(w.frame, 0, w.frame.left);
        if (look === 'heavyRocket' && at.x < foot) this.barrages.inbound(viewX(foot, at.y), viewY(foot), w.time);
      } else if ((p.kind === 'missile' || look === 'rocket' || look === 'ballistic') && Math.random() < 0.7) {
        const at = pose(this.interp, p);
        this.fx.missileTrail(at.x, at.y);
        if (look === 'ballistic') this.fx.missileTrail(at.x, at.y);
      }
      // A ballistic missile marks where it will come down, closing in as it falls.
      if (look === 'ballistic' && spec.kind === 'shell') {
        const left = Math.max(0, p.fuse - p.traveled);
        const speed = Math.hypot(p.vx, p.vy) || 1;
        const lx = p.x + (p.vx / speed) * left;
        const ly = p.y + (p.vy / speed) * left;
        const t = Math.min(1, p.traveled / Math.max(1, p.fuse));
        this.landing.lineStyle(1, hex(PAL.bad), 0.5 + 0.4 * Math.sin(w.time * 18));
        this.landing.strokeCircle(viewX(lx, ly), viewY(lx), spec.blastRadius * (1.4 - 0.4 * t));
        this.landing.strokeCircle(viewX(lx, ly), viewY(lx), 2);
      }
      // The BFR's, at the blast's true size, with a second ring closing on it as it falls.
      if (look === 'bfr' && spec.kind === 'shell') {
        const left = Math.max(0, p.fuse - p.traveled);
        const speed = Math.hypot(p.vx, p.vy) || 1;
        this.bfrMark(p.x + (p.vx / speed) * left, p.y + (p.vy / speed) * left, spec.blastRadius, 1 - Math.min(1, p.traveled / Math.max(1, p.fuse)));
      }
    }
    // A BFR burning on its cradle: smoke and flame off the bay, and its mark already down.
    for (const h of b.hardpoints) {
      const spec = h.weapon?.projectile;
      if (!h.ignition || spec?.kind !== 'shell') continue;
      // In a deck bay, off its pad on the hull.
      const bay = h.slot.position === 'deck' ? mountPosition(b, h) : this.trailerView?.bayAt(Number(h.slot.id.slice(3)));
      if (bay) {
        // At the rocket's tail: it lies the length of its bay.
        const back = TR.module.w / 2;
        const heading = h.slot.position === 'deck' ? b.heading : this.trailerView!.heading;
        this.fx.ignite(bay.x - Math.cos(heading) * back, bay.y - Math.sin(heading) * back);
      }
      this.bfrMark(h.ignition.x, h.ignition.y, spec.blastRadius, 1);
    }

    if (b.destroyed) return;
    // Damage shows on the machine itself (SPEC §11.3): each damaged component sparks, smokes, or
    // burns where it sits; the whole hull pours smoke once the reactor is going.
    const towed = hitched(b);
    this.status.update(b, bp, dt, this.fx, towed ? pose(this.interp, towed) : undefined);
    this.smokeTimer -= dt;
    if (b.reactorFuse !== null && this.smokeTimer <= 0) {
      this.smokeTimer = 0.03;
      this.fx.smokePuff(b.x - 8 + Math.random() * 16, b.y - 6 + Math.random() * 12);
    }
    // What the hull leaves on the ground and throws up from it (track marks and dust, spray in a river).
    this.behemothView.ground(b, dt, this.ground);
  }

  /** The BFR's mark where it will land: a red ring at the blast's true size, an inner one closing as `left` (1 to 0) runs out, a cross. */
  private bfrMark(x: number, y: number, radius: number, left: number): void {
    const [vx, vy] = [viewX(x, y), viewY(x)];
    const pulse = 0.55 + 0.35 * Math.sin(this.world.time * 14);
    this.landing.lineStyle(2, hex(PAL.bad), pulse);
    this.landing.strokeCircle(vx, vy, radius);
    this.landing.lineStyle(1, hex(PAL.bad), 0.6);
    if (left > 0.02) this.landing.strokeCircle(vx, vy, radius * left);
    this.landing.lineBetween(vx - 4, vy, vx + 4, vy);
    this.landing.lineBetween(vx, vy - 4, vx, vy + 4);
  }

  /**
   * Missile lock brackets: on the unit a salvo would lock on to (while a rack on a trigger is
   * ready), or on the one a salvo in flight is locked on to. A swarm pod brackets every unit its
   * missiles would be shared out over. Racks on Auto pick their own.
   */
  private updateLockMark(): void {
    const w = this.world;
    const b = w.behemoth;
    const racks = b.hardpoints.filter((h) => h.weapon?.projectile.kind === 'missile' && h.integrity.hp > 0 && firingBinding(b, h) !== 'auto');
    const rack = racks.find((h) => h.salvo) ?? racks.find((h) => h.cooldown <= 0 && (h.ammo ?? 1) > 0) ?? racks[0];
    let ids: number[] = [];
    if (rack?.salvo) ids = rack.salvo.targets ?? (rack.salvo.targetId === null ? [] : [rack.salvo.targetId]);
    else if (rack?.weapon && rack.cooldown <= 0 && (rack.ammo ?? 1) > 0 && !w.behemoth.destroyed) {
      const spec = roundSpec(rack.weapon);
      if (spec.kind === 'missile') {
        const lock = missileLockTarget(w, this.lastCmd.aimX, this.lastCmd.aimY, spec.lockRadius);
        if (spec.swarm) ids = swarmTargets(w, lock?.x ?? this.lastCmd.aimX, lock?.y ?? this.lastCmd.aimY, rack.weapon.salvo?.count ?? 1).map((e) => e.id);
        else if (lock) ids = [lock.id];
      }
    }
    // A salvo keeps homing on a unit that slips back into the trees, but the bracket mustn't show where (by night it goes out with the unit, `markerAlpha`).
    const shown = ids.map((id) => w.enemies.find((en) => en.id === id && en.alive && revealed(en) > 0)).filter((e) => e !== undefined);
    while (this.lockMarks.length < shown.length) this.lockMarks.push(this.add.image(0, 0, 'lock').setDepth(9));
    const pulse = rack?.salvo ? 1 : 0.6 + 0.4 * Math.sin(w.time * 10);
    this.lockMarks.forEach((mark, i) => {
      const e = shown[i];
      if (!e) {
        mark.setVisible(false);
        return;
      }
      const at = pose(this.interp, e);
      // As strong as the unit is drawn, and dimmed on a soldier in the air (a salvo's missiles let go of it there).
      mark.setPosition(viewX(at.x, at.y), viewY(at.x)).setAlpha(pulse * markerAlpha(e)).setVisible(true);
    });
  }

  private handleEvents(): void {
    const w = this.world;
    const cam = this.cameras.main;
    const ts = w.terrain.tileSize;
    this.weather?.handle(w.events);
    // The service record: what came into view and what was destroyed; a commendation earned takes its turn on the banner.
    const real = countsAsReal(battleSetting(realFor(this.ctx), w));
    this.counted &&= real;
    const earned = this.record?.frame(w, real, this.monolithView?.seen ?? false) ?? [];
    for (const id of earned) this.callQueue.push(commendationCall(id));
    for (const ev of w.events) {
      switch (ev.type) {
        case 'fire': {
          const role = WEAPONS[ev.weapon].role;
          if (ev.owner === 'player') this.behemothView.onFire(ev.slot ?? '', ev.weapon);
          const spec = WEAPONS[ev.weapon].projectile;
          const kind = spec.kind;
          const launched = spec.kind === 'shell' && (spec.look === 'rocket' || spec.look === 'ballistic');
          // Lasers, flames, slugs, lightning, and the EMP make no muzzle flash here: their own events draw
          // them, and a slug's flash rides the barrel it left (`RailView`).
          if (kind === 'beam' || kind === 'rail' || kind === 'arc') {
            if (role === 'main') this.shake(kind === 'rail' ? 120 : 50, kind === 'rail' ? 1.5 : 0.5);
            if (kind === 'rail' && ev.slot) this.rails.flash(ev.slot, WEAPONS[ev.weapon]);
            if (kind === 'arc') this.boltSlot = ev.slot ?? null;
          } else if (kind === 'flame' || kind === 'pulse') {
            // Drawn by the flame and emp events.
          } else if (launched) {
            // Rockets and missiles leave the rails in a puff of smoke.
            this.fx.smokePuff(ev.x, ev.y);
            if (spec.kind === 'shell' && spec.look === 'ballistic') this.shake(150, 1);
          } else if (spec.kind === 'shell' && spec.look === 'bfr') {
            this.fx.bfrLaunch(ev.x, ev.y);
            this.shake(260, 3);
          } else if (ev.owner === 'player' && role === 'main') {
            const m = (ev.slot && this.behemothView.muzzle(w.behemoth, ev.slot)) || ev;
            this.fx.muzzle(m.x, m.y, m.angle, true);
            this.shake(80, 1);
          } else if (role === 'missile') {
            this.fx.smokePuff(ev.x, ev.y);
          } else if (ev.weapon === 'rifle') {
            this.fx.riflePop(ev.x, ev.y, ev.angle);
          } else {
            this.fx.muzzle(ev.x, ev.y, ev.angle, false);
          }
          break;
        }
        // A gun's point defense fires tracer rounds; a laser's, a beam.
        case 'intercept':
          if (WEAPONS[ev.weapon].category === 'ballistic') this.fx.tracers(ev.x0, ev.y0, ev.x, ev.y, ev.hit);
          else this.pinned.pdLine({ x: ev.x, y: ev.y }, ev.hit, this.interceptRoot(ev), { x: ev.x0, y: ev.y0 });
          break;
        // A convoy hauler's ECM broke a missile's lock: a crackle on the missile, a small pulse off the jammer.
        // The Behemoth's own ECM: the same, off its radome as drawn each frame.
        case 'jammed':
          this.fx.jam(ev.x0, ev.y0, ev.x, ev.y, ev.own ? () => this.behemothView.radomeAt() : undefined);
          break;
        case 'beam':
          // Drawn from the barrel as it's drawn each frame, so it pivots with the mount.
          this.lasers.pulse(ev.slot, WEAPONS[ev.weapon], ev);
          break;
        case 'plasmaBurn':
          this.fx.plasmaBurn(ev.x, ev.y);
          break;
        case 'flame':
          this.fires.jet(ev);
          break;
        case 'emp':
          this.fx.empRing(ev.x, ev.y, ev.radius);
          this.shake(160, 2);
          break;
        case 'mineFried':
          // Its fuze burnt out: a crackle, and the dead lid left lying (under the treads' marks).
          this.fx.sparks(ev.x, ev.y);
          this.units.addDecal('mine_dud', ev.x, ev.y, 0, 0.5);
          break;
        case 'rail':
          this.rails.wake(WEAPONS[ev.weapon], ev.x0, ev.y0, ev.x1, ev.y1);
          this.fx.railHits(ev.hits, WEAPONS[ev.weapon].size === 'L');
          break;
        case 'arc': {
          // Its first leg starts at the barrel as drawn each frame.
          const slot = this.boltSlot;
          this.pinned.bolt(ev.points, WEAPONS[ev.weapon].size === 'L', ev.hit, () => (slot ? this.behemothView.drawnMuzzle(w.behemoth, slot) : null));
          break;
        }
        case 'lightning': {
          // From the sky: a bolt from the very top of the screen down onto where it struck (slanting
          // a little), then its leaps. View y = -sim x, so the top edge is -scrollY (`syncCamera`).
          const at = ev.points[0]!;
          const sky = { x: Math.max(at.x, -cam.scrollY + 2), y: at.y + (Math.random() - 0.5) * 60 };
          this.pinned.bolt([sky, ...ev.points], true, true);
          // With the light worked, a light where it came down and along its leaps (none at off: nothing is worked).
          this.light?.lights.strike(ev.points);
          if (!ev.hit) this.units.addDecal('scorch', at.x, at.y, Math.random() * Math.PI * 2, 1.5, 0.6);
          this.shake(140, 1.5);
          break;
        }
        case 'explosion':
          // A shell landing in a river splashes; nothing to scorch.
          if (this.wet(ev.x, ev.y)) {
            this.fx.splash(ev.x, ev.y, ev.radius);
            break;
          }
          if (ev.plasma) this.fx.plasmaBurst(ev.x, ev.y, ev.radius);
          else if (ev.fire) this.fx.fireball(ev.x, ev.y, ev.radius);
          else if (ev.huge) {
            // The BFR coming down: the biggest blast short of the reactor, and below it.
            this.fx.bfrBlast(ev.x, ev.y, ev.radius);
            for (let i = 0; i < 40; i++) {
              const a = Math.random() * Math.PI * 2;
              const d = ev.radius * 0.8 * Math.sqrt(Math.random()) * (i < 12 ? 0.35 : 1);
              this.units.addDecal('scorch', ev.x + Math.cos(a) * d, ev.y + Math.sin(a) * d, Math.random() * Math.PI * 2, 1.5, i < 12 ? 1.8 : 1);
            }
            this.shake(700, 8);
          } else if (ev.radius >= BIG_BLAST) {
            // A ballistic missile coming down: the biggest blast short of the reactor.
            this.fx.bigExplosion(ev.x, ev.y);
            this.fx.explosion(ev.x, ev.y, ev.radius);
            this.shake(400, 3);
          } else this.fx.explosion(ev.x, ev.y, ev.radius);
          this.units.addDecal('scorch', ev.x, ev.y, Math.random() * Math.PI * 2, 1.5);
          break;
        case 'impact':
          this.fx.impact(ev.x, ev.y);
          break;
        case 'groundHit':
          this.fx.groundHit(ev.x, ev.y);
          break;
        case 'facingHit':
          this.fx.weakSpot(ev.x, ev.y, ev.facing === 'rear');
          break;
        case 'behemothHit':
          this.behemothView.onHit(ev.arc);
          this.fx.hullHit(ev.x, ev.y, ev.damage);
          this.hud?.flash(ev.arc);
          break;
        case 'componentDamaged':
          this.hud?.flash(ev.component);
          break;
        case 'componentDestroyed': {
          // Blows up where the part sits (one of the pods, for the treads; on the trailer, for its parts).
          const b = w.behemoth;
          const anchors = componentAnchors(b, ev.component);
          const at =
            trailerPartAt(b, ev.component) ??
            hullToSim({ x: b.x, y: b.y, heading: b.heading, turret: 0 }, anchors[Math.floor(Math.random() * anchors.length)]!);
          this.fx.bigExplosion(at.x, at.y);
          this.shake(200, 4);
          break;
        }
        case 'cookOff': {
          // At the magazine: vented, a jet out of the deck; otherwise the hull is torn open from inside.
          const b = w.behemoth;
          const at = hullToSim({ x: b.x, y: b.y, heading: b.heading, turret: 0 }, componentAnchors(b, 'magazine')[0]!);
          if (ev.vented) {
            this.fx.vent(at.x, at.y);
            this.shake(300, 5);
          } else {
            // The rounds going up across the hull, one after another (render-only randomness).
            const pose = { x: b.x, y: b.y, heading: b.heading, turret: 0 };
            const { length, width } = b.chassis;
            const pops = Array.from({ length: 10 }, () => hullToSim(pose, { x: (Math.random() - 0.5) * length * 0.8, y: (Math.random() - 0.5) * width * 0.7 }));
            this.fx.cookOff(at.x, at.y, pops);
            this.shake(900, 10);
          }
          this.cookOffShown = { at: w.time, vented: ev.vented };
          this.hud?.flash('magazine');
          break;
        }
        case 'trailerHit':
          this.trailerView?.onHit();
          this.fx.hullHit(ev.x, ev.y, ev.damage);
          this.hud?.flash('trailerArmor');
          break;
        case 'trailerLost':
          if (ev.how === 'jettisoned') this.trailerView?.onJettison(ev.mine);
          break;
        case 'trailerBlast': {
          const view = this.trailerView;
          // The burnt-out bed stays where it went up, in a ring of scorch.
          if (view) this.units.addDecal(view.wreckKey, ev.x, ev.y, view.heading, 2);
          view?.onGone();
          this.fx.bigExplosion(ev.x, ev.y);
          for (let i = 0; i < 24; i++) {
            const a = Math.random() * Math.PI * 2;
            const d = ev.radius * 0.8 * Math.sqrt(Math.random());
            this.units.addDecal('scorch', ev.x + Math.cos(a) * d, ev.y + Math.sin(a) * d, Math.random() * Math.PI * 2, 1.5);
          }
          this.shake(500, 6 + ev.radius / 20);
          break;
        }
        case 'reloaded':
          this.hud?.flash(ev.slot);
          break;
        case 'droneLost':
          this.fx.explosion(ev.x, ev.y, 6);
          this.fx.smokePuff(ev.x, ev.y);
          break;
        case 'revived':
          this.reviveShown = { at: w.time, ok: true };
          for (let i = 0; i < 12; i++) this.fx.sparks(ev.x + (Math.random() - 0.5) * 50, ev.y + (Math.random() - 0.5) * 40);
          cam.flash(200, 120, 255, 230);
          this.shake(300, 4);
          break;
        case 'reviveFailed':
          this.reviveShown = { at: w.time, ok: false };
          break;
        case 'barrage':
          // The Monolith's heavy rocket, called out the first time: its mark is the larger, amber one.
          if (ev.heavy && !this.rocketCalled) {
            this.rocketCalled = true;
            this.objectiveShown = { at: w.time, text: 'Heavy rocket inbound\nGet clear of its mark' };
          }
          break;
        case 'monolithDestroyed': {
          // Its self-destruct: seen at the foot of the frame if the prow is in it, felt if it isn't.
          const B = MONOLITH_BLAST;
          if (this.monolithView?.seen) {
            this.fx.monolithBlast(ev.x, w.terrain.height);
            // The ground ahead of it scorched (behind its line is under the wreck).
            for (let i = 0; i < 30; i++) this.units.addDecal('scorch', ev.x + Math.random() * 50, Math.random() * w.terrain.height, Math.random() * Math.PI * 2, 1.5, 1 + Math.random());
            cam.flash(B.flash, 255, 255, 255);
            this.shake(B.shakeMs, B.shakePx);
          } else {
            cam.flash(B.feltFlash, 255, 190, 120);
            this.shake(B.feltShakeMs, B.feltShakePx);
          }
          // Destroyed by the dev console, with its post still standing: its end called on its own.
          if (w.objective.command?.state !== 'destroyed') this.objectiveShown = { at: w.time, text: 'The Monolith destroys itself' };
          break;
        }
        case 'reactorCritical':
          this.shake(ev.fuse * 1000, 2);
          break;
        case 'extracted':
          if (this.demo) break;
          this.won = { ...this.ctx, run: completeBattle(this.ctx.run, w) };
          // Saved the moment the line is crossed, so closing the tab during the outro keeps the win.
          checkpoint(this.won);
          // The record too. The commendations still waiting for the banner, and those the battle's end
          // earned, are called after the extraction's own call, the outro held long enough for each;
          // after the run's last battle its summary lists them instead, straight after the usual outro.
          const ended = (this.record?.extracted(w.objective.mode, this.won.run) ?? []).map(commendationCall);
          const waiting = this.callQueue.filter(isRecordCall);
          this.outroCalls = this.won.run.next === 'map' ? [...waiting, ...ended] : [];
          this.outro = OUTRO_TIME + BANNER_TIME * this.outroCalls.length;
          botLog('battle', `extracted, ${this.battleTally()}`);
          break;
        case 'detonation':
          if (!this.demo) {
            botLog('battle', `reactor detonated, ${this.battleTally()}`);
            // What it earned is on the run summary (the death message holds the field until then).
            this.record?.detonated(ev.kills, this.ctx.run);
            if (this.ctx.endless) {
              // An endless run is never saved and never on the top runs: its score is offered to the endless best, right then (so closing the tab keeps it).
              const end = this.endEndless();
              botLog('battle', `endless run over: ${end.distance} m, ${end.lines} supply lines, score ${end.score.total}${end.best.beaten ? ', a new best' : ''}`);
            } else {
              endRun(this.ctx);
              const summary = this.blastSummary();
              this.final = { summary, rank: recordRun(this.ctx, summary) };
            }
            this.detonatedAt = this.time.now;
            // Nothing left to aim: the reticle goes, and stays out of the summary's still.
            this.reticle.setVisible(false);
            // Once the flash has faded and the fireball fills the field.
            this.time.delayedCall(SHOT_DELAY_MS, () => this.takeShot());
          }
          this.fx.detonation(ev.x, ev.y, ev.radius);
          // A scorched crater: dense at the center, thinning out toward the blast's edge.
          for (let i = 0; i < 70; i++) {
            const a = Math.random() * Math.PI * 2;
            const d = ev.radius * 0.85 * Math.sqrt(Math.random()) * (i < 20 ? 0.35 : 1);
            this.units.addDecal('scorch', ev.x + Math.cos(a) * d, ev.y + Math.sin(a) * d, Math.random() * Math.PI * 2, 1.5, i < 20 ? 2 : 1);
          }
          // The white sheet: with the light worked, as strong as `LIGHT.detonation.sheet` (the detonation's light does the work); at off as before.
          if (lightQuality() !== 'off') {
            cam.flashEffect.alpha = LIGHT.detonation.sheet;
            cam.once(Phaser.Cameras.Scene2D.Events.FLASH_COMPLETE, () => (cam.flashEffect.alpha = 1));
          }
          cam.flash(250, 255, 255, 255);
          this.shake(900, 14);
          break;
        // A unit a laser tower's beam killed (SPEC §7.11) goes up as any does; it is only no kill of the player's.
        case 'enemyBurned':
        case 'enemyDestroyed': {
          const wreck = ENEMY_ART[ev.enemy].wreck;
          if (ENEMY_ART[ev.enemy].hulk) {
            // A train's vehicle: the fireball; its wreck lies where it left the rails (`TrainView`).
            this.fx.bigExplosion(ev.x, ev.y);
            this.shake(140, ev.cause === 'crushed' ? 2 : 3);
            break;
          }
          if (!wreck) {
            // Infantry: no wreck, no fireball; a rifleman leaves his body.
            this.troopDown(ENEMY_ART[ev.enemy].fallen, ev.id, ev.x, ev.y);
            break;
          }
          if (this.wet(ev.x, ev.y)) this.fx.splash(ev.x, ev.y, 24);
          else this.units.addDecal('scorch', ev.x, ev.y, Math.random() * Math.PI * 2, 1.5);
          this.units.addDecal(wreck, ev.x, ev.y, this.units.enemyHeading(ev.id), 2);
          this.fx.bigExplosion(ev.x, ev.y);
          this.shake(120, ev.cause === 'crushed' ? 1.5 : 2.5);
          break;
        }
        // A rifleman of a regiment not its last (SPEC §7.12): he falls as any of them does.
        case 'riflemanDown':
          this.troopDown(ENEMY_ART.infantryRegiment.fallen, ev.id, ev.x, ev.y);
          break;
        case 'tileChanged': {
          const x = (ev.col + 0.5) * ts;
          const y = (ev.row + 0.5) * ts;
          const down = ev.state === 'destroyed' || ev.state === 'flattened';
          // Bridges have their own effect, once for the whole span (bridgeCollapse).
          if (MATERIALS[ev.mat].bearing?.give === 'span') break;
          const debris = MATERIALS[ev.mat].debris;
          if (debris === 'wood') ev.state === 'destroyed' ? this.fx.forestBurnt(x, y) : this.fx.forestFlattened(x, y);
          else if (debris === 'ice' && ev.state === 'destroyed') this.fx.splash(x, y, 10);
          else if (debris && debris !== 'ice' && down) this.fx.buildingCollapse(x, y);
          break;
        }
        case 'bridgeCollapse': {
          // A footbridge goes with a splash, not a jolt.
          const slight = MATERIALS[ev.mat].bearing?.quiet;
          this.fx.buildingCollapse(ev.x, ev.y);
          this.fx.splash(ev.x, ev.y, (slight ? 8 : 18) + ev.tiles * 1.5);
          if (!slight) this.shake(220, 3);
          break;
        }
        case 'civilian':
          // A car run down leaves its mark on the road.
          if (ev.what === 'crushed') this.units.addDecal('scorch', ev.x, ev.y, Math.random() * Math.PI * 2, 0.8);
          break;
        case 'collision': {
          const shake = OBSTACLE_CLASSES[ev.obstacle].shake;
          this.fx.plow(ev.x, ev.y, ev.obstacle === 'heavy' || ev.obstacle === 'medium' || ev.obstacle === 'rock');
          // The trailer's own contact jolts the trailer, not the plow.
          if (ev.trailer) {
            this.trailerView?.onHit();
            this.hud?.flash('trailerArmor');
          } else {
            this.behemothView.onRam();
          }
          if (shake > 0) this.shake(140, 3.5 * shake);
          break;
        }
        case 'scrape':
          this.fx.scrape(ev.x, ev.y);
          break;
        case 'immobilized':
          this.shake(400, 5);
          break;
        case 'wave':
          // Late in a stand a wave can find the field full and bring nothing: nothing to announce.
          if (ev.units > 0) this.waveShownAt = w.time;
          break;
        case 'alert':
          this.alertShownAt = w.time;
          break;
        case 'squall':
          if (ev.rising) this.squallShownAt = w.time;
          break;
        case 'objective':
          this.objectiveShown = { at: w.time, text: this.objectiveCall(ev.what, ev.done, ev.enemy, ev.stranded) };
          break;
        case 'supplyLine':
          // No extraction (SPEC §3.2): the line just crossed stays drawn behind, the next one ahead; the banner says what it gave.
          this.crossedX = ev.x;
          this.placeSupplyLines();
          this.objectiveShown = { at: w.time, text: supplyLineCall(ev) };
          botLog('battle', `supply line ${ev.line} at ${Math.round(w.time)} s: ${ev.rearmed} rearmed, ${ev.repaired} repaired, threat ${ev.threat}`);
          break;
        case 'mineLaid':
        case 'lidOpen':
        case 'lidDuck':
          this.fx.smokePuff(ev.x, ev.y);
          break;
        case 'salvage':
          this.salvage.add(ev.x, ev.y, ev.amount, ev.source);
          break;
        case 'cityGun':
          // A railway gun standing in the city (SPEC §4.6 "Rail"): called after the battle's own call, as a trial's is.
          this.callQueue.push('Railway gun up the line\nWatch the red rings');
          break;
        case 'trainStart':
          this.objectiveShown = { at: w.time, text: `Armored train ahead\nDestroy its ${ev.engines} engines${ev.gun ? '\nRailway gun: watch the red rings' : ''}` };
          break;
        case 'trainStrike':
          this.fx.buildingCollapse(ev.x, ev.y);
          if (ev.blast !== null) {
            // The engine going up against the hull: the biggest fireball a train makes.
            this.fx.bigExplosion(ev.x, ev.y);
            this.fx.fireball(ev.x, ev.y, ev.blast);
            for (let i = 0; i < 8; i++) this.fx.sparks(ev.x + (Math.random() - 0.5) * 50, ev.y + (Math.random() - 0.5) * 50);
            this.units.addDecal('scorch', ev.x, ev.y, Math.random() * Math.PI * 2, 3);
          }
          this.shake(ev.blast !== null ? 520 : 300, ev.blast !== null ? 8 : 5);
          this.objectiveShown = { at: w.time, text: ev.blast !== null ? 'An engine blows up against the hull\nGet clear of the pileup' : 'Rammed by the train\nGet off the track' };
          break;
        case 'trainPlow':
          // An engine through a wreck on its track: plate and sparks thrown aside.
          this.fx.plow(ev.x, ev.y, true);
          this.fx.buildingCollapse(ev.x, ev.y);
          for (let i = 0; i < 5; i++) this.fx.sparks(ev.x + (Math.random() - 0.5) * 30, ev.y + (Math.random() - 0.5) * 30);
          this.shake(160, 2.5);
          break;
        case 'unmask': {
          // The side panels blown off toward the hull, along the car's length.
          for (const along of [-12, 0, 12]) {
            const x = ev.x + Math.cos(ev.heading) * along;
            const y = ev.y + Math.sin(ev.heading) * along + ev.side * 10;
            this.fx.smokePuff(x, y);
            this.fx.sparks(x, y + ev.side * 6);
          }
          this.fx.plow(ev.x, ev.y + ev.side * 14, false);
          this.shake(120, 2);
          this.objectiveShown = { at: w.time, text: 'Ambush\nA boxcar drops its sides: guns' };
          break;
        }
        case 'hullBurn':
          // The projector's blue flame, where it plays on the armor.
          this.fx.flame(ev.x, ev.y, true);
          if (Math.random() < 0.3) this.fx.ember(ev.x, ev.y);
          break;
        case 'mineFlung':
          this.fx.smokePuff(ev.x0, ev.y0);
          break;
        case 'trainAbandoned':
          this.objectiveShown = { at: w.time, text: `${ev.cars} ${ev.cars === 1 ? 'car' : 'cars'} abandoned behind the wreck\nScuttling charges set: get clear` };
          break;
        case 'trainScuttle':
          this.shake(120, 2.5);
          break;
        case 'trainBroken':
          // Blown off the rails: a fireball, the wreck's scar, and what was coupled behind it coming on.
          this.fx.bigExplosion(ev.x, ev.y);
          this.fx.fireball(ev.x, ev.y, 26);
          this.fx.buildingCollapse(ev.x, ev.y);
          this.units.addDecal('scorch', ev.x, ev.y, ev.heading, 2);
          if (ev.behind > 0) {
            this.shake(260, 4);
            this.objectiveShown = { at: w.time, text: `The train is cut in two\n${ev.behind} ${ev.behind === 1 ? 'car piles' : 'cars pile'} into the wreck` };
          }
          break;
        case 'trainDerail':
          if (ev.sunk) this.fx.splash(ev.x, ev.y, 30);
          else {
            // Each one that piles in goes up: fire, flying plate, a scar under it.
            this.fx.bigExplosion(ev.x, ev.y);
            this.fx.fireball(ev.x, ev.y, 30);
            this.fx.buildingCollapse(ev.x, ev.y);
            for (let i = 0; i < 4; i++) this.fx.sparks(ev.x + (Math.random() - 0.5) * 30, ev.y + (Math.random() - 0.5) * 30);
            this.units.addDecal('scorch', ev.x, ev.y, ev.heading, 2.2);
          }
          this.shake(320, 5);
          if (ev.first) this.objectiveShown = { at: w.time, text: ev.sunk ? 'The bridge is down\nThe train goes into the river' : 'Track cut\nThe train is coming off the rails' };
          break;
        case 'trainRaid': {
          // Which side of the armored train's track it's on: beyond it from the lane, or this side.
          const where = w.train?.main ? (ev.track === 1 ? 'On the far track' : 'On the near track') : 'Coming up the line';
          this.objectiveShown = { at: w.time, text: `Attack train behind\n${where}` };
          break;
        }
        case 'trainTunnel':
          if (!ev.raid) this.objectiveShown = { at: w.time, text: 'The train is in a tunnel\nIt comes out on your other side' };
          break;
        case 'raidsOver':
          this.objectiveShown = { at: w.time, text: 'The line is quiet\nMake for the extraction line' };
          break;
        case 'oilIgnite':
          this.fx.fireball(ev.x, ev.y, ev.radius + 6);
          break;
        case 'shieldBlock':
          this.fx.sparks(ev.x, ev.y);
          this.fx.impact(ev.x, ev.y);
          break;
        case 'trainStopped':
          this.objectiveShown = { at: w.time, text: `${ev.derailed ? 'Train derailed' : 'Train stopped'} - objective taken\n${w.objective.unpaid ? 'Make' : `+${objectiveBonus(w.objective, w.salvageScale)} salvage - make`} for the extraction line` };
          break;
        case 'convoyAlarm':
          this.objectiveShown = { at: w.time, text: MODES.chase.convoy?.alarm.call ?? '' };
          break;
        // The battle's mobile command post pulling out (SPEC §7.9): called, and its treads throw up dust.
        case 'postRunning':
          if (ev.objective) this.objectiveShown = { at: w.time, text: POST_RUNNING_CALL };
          for (let i = 0; i < 6; i++) this.fx.treadDust(ev.x + (Math.random() - 0.5) * 24, ev.y + (Math.random() - 0.5) * 20);
          break;
        // Sappers (SPEC §7.5): the calls go up at once, over whatever the banner holds.
        case 'boarded':
          this.objectiveShown = { at: w.time, text: `Boarders on the hull\n${partName(w.behemoth, ev.component)}` };
          break;
        case 'chargeSet':
          this.objectiveShown = { at: w.time, text: `Charge set\n${partName(w.behemoth, ev.component)}: blast in ${Math.round(ev.fuse)} s` };
          break;
        case 'chargeBlast':
          // On the deck where it was set; the part's loss, if it goes, is called as any loss is (`componentDestroyed`).
          this.fx.explosion(ev.x, ev.y, CHARGE_BLAST_LOOK);
          this.fx.hullHit(ev.x, ev.y, 30);
          this.behemothView.onHit('top');
          this.shake(250, 4);
          break;
        // Only the battle's first charge laid ahead is called (SPEC §7.5); the rest show by their mark.
        case 'chargeLaid':
          if (ev.first) this.objectiveShown = { at: w.time, text: 'Charge laid ahead\nSteer round it or shoot it' };
          this.fx.smokePuff(ev.x, ev.y);
          break;
        // An EMP killed a charge (SPEC §7.5): its fuze burnt out with a crackle, as a mine's; one on the ground lies dead, one aboard is gone.
        case 'chargeFried':
          this.fx.sparks(ev.x, ev.y);
          break;
        // A command jeep destroyed (SPEC §7.13): its ring and marks are already out; the call.
        case 'commandLost':
          this.objectiveShown = { at: w.time, text: COMMAND_LOST_CALL };
          break;
        case 'sapperClear':
        case 'sapperFell':
          this.fx.treadDust(ev.x, ev.y);
          break;
        // Jump troops (SPEC §7.7): the jets kick up dust going up, and the landing throws it.
        case 'jumpTakeOff':
        case 'jumpLand':
          this.fx.treadDust(ev.x, ev.y);
          break;
        // An APC (SPEC §7.10): its ramp slams down, and each team out of it kicks up dust.
        case 'apcDrop':
        case 'apcUnload':
          this.fx.treadDust(ev.x, ev.y);
          break;
        case 'trialPassed':
          this.callQueue.push(passedCall(ev.weapon));
          break;
        case 'sighted': {
          // Queued, so units met together are each called in turn (a discovery is saved at once; never by the performance report's page).
          const call = ENEMIES[ev.enemy].callout;
          if (call?.per === 'first' && !PERF) saveDiscoveries([ev.enemy]);
          this.callQueue.push(call?.text ?? ENEMIES[ev.enemy].name);
          break;
        }
      }
    }
    w.events.length = 0;
    this.callCaught();
    const shown = this.objectiveShown;
    if (this.callQueue.length && (!shown || w.time - shown.at > BANNER_TIME)) this.objectiveShown = { at: w.time, text: this.callQueue.shift()! };
  }

  /** A Pursuit: the moment the Monolith's prow catches a hull that can still drive, called out (at most every `CAUGHT_CALL_GAP` s). */
  private callCaught(): void {
    const w = this.world;
    const caught = !!w.monolith?.caught && !w.behemoth.immobilized;
    if (caught && !this.wasCaught && (this.caughtShownAt === null || w.time - this.caughtShownAt > CAUGHT_CALL_GAP)) {
      this.caughtShownAt = w.time;
      this.objectiveShown = { at: w.time, text: 'The Monolith has you\nSpeed up to break free' };
    }
    this.wasCaught = caught;
  }

  /** What the views drew this frame that the light follows (render/light/drawn.ts): the beams, the reactor's glow, the flamethrowers' streams, the Monolith's burning wreck, the lamp posts, the lit buildings, the searchlights. */
  private drawn(): Drawn {
    const m = this.world.monolith;
    return {
      beams: [...this.lasers.drawn, ...this.pinned.drawn],
      reactor: this.behemothView.reactorAt(),
      streams: this.fires.streams,
      wreck: m && this.monolithView ? this.monolithView.burningAt(m, this.world.time) : null,
      street: this.posts,
      buildings: this.buildings,
      search: this.search,
    };
  }

  /**
   * Where a point-defense laser's line starts as drawn each frame. The event only says where the shot
   * came from, so this finds what fired it there: one of the hull's mounts (its muzzle), a unit's
   * point-defense gun, or a sentinel drone. Null from the getter once it's gone.
   */
  private interceptRoot(ev: { weapon: string; x0: number; y0: number }): () => { x: number; y: number } | null {
    const w = this.world;
    const b = w.behemoth;
    // What fired is where the event says, give or take the sim steps run since in this frame.
    let best = 12;
    let root: () => { x: number; y: number } | null = () => null;
    const consider = (p: { x: number; y: number }, get: typeof root) => {
      const d = Math.hypot(p.x - ev.x0, p.y - ev.y0);
      if (d < best) [best, root] = [d, get];
    };
    for (const h of b.hardpoints) {
      const slot = h.slot.id;
      if (h.weapon?.id === ev.weapon) consider(mountPosition(b, h), () => this.behemothView.drawnMuzzle(b, slot));
    }
    for (const e of w.enemies) {
      const id = e.id;
      if (e.alive && e.def.pointDefense === ev.weapon) consider(e, () => this.units.pdMuzzle(id));
    }
    for (const d of w.drones) {
      const id = d.id;
      if (d.alive) consider(d, () => {
        const drone = this.world.drones.find((q) => q.id === id && q.alive);
        return drone ? pose(this.interp, drone) : null;
      });
    }
    return root;
  }

  private debugLines(): string[] {
    const w = this.world;
    const b = w.behemoth;
    const rel = (b.x - w.frame.left) / this.layout.height;
    return [
      `FPS ${Math.round(this.game.loop.actualFps)}`,
      `SEED ${w.seed} ${w.terrain.recipe.biome.toUpperCase()} ${(w.terrain.recipe.approach ?? 'mix').toUpperCase()} ${this.terrainView.look.name.toUpperCase()}`,
      `VX ${b.vx.toFixed(1)} VY ${b.vy.toFixed(1)}`,
      `FRAME ${rel.toFixed(2)}`,
      `ENEMIES ${w.enemies.length} HIDDEN ${w.enemies.filter((e) => e.hidden).length}`,
      `SHOTS ${w.projectiles.length}`,
      `ALERT ${w.encounter.alert.wave} NEXT ${w.encounter.alert.next.toFixed(1)} Q ${w.encounter.alert.queue.toFixed(1)}`,
      `POSTS ${w.encounter.posts.length} THREAT ${w.threat.toFixed(1)}`,
      ...(this.audio?.musicStatus() ? [this.audio.musicStatus()!] : []),
      ...(this.audio?.bakeStatus() ? [this.audio.bakeStatus()!] : []),
      ...(this.audio?.audioStatus() ?? []),
      ...(w.condition ? [`${w.condition.id.toUpperCase()} SIGHT ${sightRadius(w)?.toFixed(0) ?? '-'} SQUALL ${w.condition.squall.toFixed(2)}`] : []),
      `MODE ${w.objective.mode.toUpperCase()} ${w.objective.destroyed}/${w.objective.total} LOST ${w.objective.lost}`,
      ...(w.lastStand ? [`WAVE ${w.lastStand.wave} NEXT ${w.lastStand.nextWave.toFixed(1)}`] : []),
    ];
  }
}

/** A commendation earned, as the banner calls it. */
function commendationCall(id: CommendationId): string {
  return announceLines(id).join('\n');
}

/** A call that the record has something new: a commendation earned, or a weapon's field trial passed. */
function isRecordCall(call: string): boolean {
  return COMMENDATION_IDS.some((id) => commendationCall(id) === call) || TRIAL_IDS.some((id) => passedCall(id) === call);
}

/** The opening call for a weapon on trial: its goal. */
function trialCall(weapon: WeaponId): string {
  return `On trial: ${WEAPONS[weapon].name}\n${TRIALS[weapon]!.ask}`;
}

function isTrialCall(call: string): boolean {
  return TRIAL_IDS.some((id) => trialCall(id) === call);
}

function passedCall(weapon: WeaponId): string {
  return trialLines(weapon).join('\n');
}

/** The attract mode's layout: the battlefield across the whole screen, in whole tiles. */
function fullWidthLayout(): BattleLayout {
  const { width, height } = RESOLUTION;
  const fieldTiles = Math.ceil(width / TILE);
  const fieldW = fieldTiles * TILE;
  return { width, height, fieldTiles, fieldW, fieldX: Math.floor((width - fieldW) / 2) };
}

/** Plays behind the title screen (SPEC §10): short clips of the autopilot fighting in each biome. */
export class DemoBattleScene extends TopDownBattleScene {
  /** The next clip to show; carries on where the last visit to the title left off. */
  private static next = 0;

  constructor() {
    super('demo');
  }

  override init(): void {
    // `?attract=` holds the show on one hull (for testing); otherwise the hulls take turns.
    const clip = demoClip(DemoBattleScene.next++, randomSeed(), attractFromUrl());
    super.init({ run: demoRun(clip), persist: false, demo: clip });
  }
}

/** The run summary's still of the blast: its texture key, and how long after the detonation it's taken. */
/** The most sim steps one frame runs, whatever time has passed. */
const MAX_STEPS = 5;
const SHOT_KEY = 'summary_shot';
const SHOT_DELAY_MS = 450;
