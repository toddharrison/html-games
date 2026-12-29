import { frameSteps } from '@html-games/core/platform';
import Phaser from 'phaser';
import { TRAIN_CARS } from '../content/trainCars';
import { BattleAudio } from '../audio/battleAudio';
import { toggleMute } from '../audio/mute';
import { battleLayout, RESOLUTION, type BattleLayout } from '../config';
import { loadDiscoveries, loadGensSeen, loadOverpassSeen, loadTrenchSeen, saveDiscoveries, saveGenSeen, saveOverpassSeen, saveTrenchSeen } from '../save/discoveries';
import { Controls } from '../input/controls';
import { GroundMarks } from '../render/hulls/compositor';
import { hullArt } from '../render/hulls';
import type { Ground, HullView } from '../render/hulls/types';
import { Effects } from '../render/effects/effects';
import { drawEvent, type EffectContext } from '../render/effects/eventEffects';
import { MonolithView } from '../render/views/monolithView';
import { Hud, type HudRun } from '../render/hud/hud';
import { capturePose, Interp, pose } from '../render/interp';
import { LaserView } from '../render/views/laserView';
import { PinnedLines } from '../render/effects/pinnedLines';
import { RailView } from '../render/views/railView';
import { FireView } from '../render/views/fireView';
import { FlameLayer } from '../render/effects/flameLayer';
import { TILE, TR, TRAIN_ART } from '../render/oldPictures/placeholder';
import { CivilianViews } from '../render/views/civilianView';
import { TerrainView } from '../render/views/terrainView';
import { PostView } from '../render/views/postView';
import { LitBuildings } from '../render/light/litBuildings';
import { StreetPosts } from '../render/light/streetLamps';
import { Searchlights } from '../render/light/searchLamps';
import { SearchlightView } from '../render/light/searchlightView';
import { ThreatIndicators } from '../render/hud/threatIndicators';
import { TrailerView } from '../render/views/trailerView';
import { DroneViews } from '../render/views/droneView';
import { OilViews, PoolViews } from '../render/views/poolView';
import { SalvageMotes } from '../render/views/salvageView';
import { LockViews } from '../render/views/lockView';
import { RadarTraces } from '../render/views/radarView';
import { ScramblerLines } from '../render/views/scramblerView';
import { CommandView } from '../render/views/commandView';
import { LaserLanes } from '../render/views/laserLanes';
import type { BattleLight } from '../render/light/pilot';
import { lightPilot } from '../render/light/lightSwitch';
import type { Drawn } from '../render/light/drawn';
import { BarrageViews } from '../render/views/barrageView';
import { MineRings } from '../render/views/mineView';
import { ChargeViews } from '../render/views/sapperView';
import { markerAlpha } from '../render/views/jumpView';
import { byNight, onBeat, revealed, stepReveal } from '../render/reveal';
import { WeatherView } from '../render/effects/weatherView';
import { conditionName } from '../content/conditions';
import { sightRadius } from '../sim/conditions';
import { UnitViews } from '../render/views/unitViews';
import { ComponentFx, UnitFx, type UnitStatus } from '../render/effects/statusFx';
import { damageComponent, damageTreads, firingBinding, hitched, mountPosition, treadIntegrity } from '../sim/behemoth';
import { SIM_HZ } from '../sim/loop';
import type { SimEvent } from '../sim/events';
import { createWorld, START_X, stepWorld, type World } from '../sim/world';
import { isWet } from '../content/terrain';
import { IDLE_COMMAND, type PlayerCommand } from '../sim/behemoth';
import { missileLockTarget, swarmTargets } from '../sim/weapons';
import { roundSpec } from '../sim/projectiles';
import { viewX, viewY } from '../viewTransform';
import { battlePar, completeBattle, isObjectiveBattle, recipeName, requiredTargets, summarizeRun, type RunSummary } from '../sim/run';
import { battleWorldOptions } from '../sim/battleSetup';
import { endlessWorldOptions } from '../sim/endless';
import { DIRECTIVES, type DirectiveGoal } from '../content/directives';
import { ENEMIES, type EnemyId } from '../content/enemies';
import type { Gen } from '../content/upgrades';
import { FONT_KEY, fontText } from '../render/text/pixelFont';
import { updateText, uiText } from '../render/text/uiText';
import { hex, PAL } from '../render/palette';
import { checkpoint, endRun, enterNode, randomSeed, recordRun, showSummary, type RunContext } from './flow';
import { TrainView } from '../render/views/trainView';
import { CAPTION_MARGIN, createDemoWorld, DEMO, demoCaption, demoCaptionLines, demoClip, demoRun, prerollDemo, type DemoClip } from './demo';
import { demoCommand } from '../input/demoBot';
import { BotPace, botDriving, botLine, botLog, commandFor } from '../input/botSwitch';
import type { ConditionId } from '../content/conditions';
import type { CommendationId } from '../content/commendations';
import { practiceDrift } from '../sim/practice';
import { devApc, devChaserSetup, devFire, devJeep, devPlasma, devRegiment, devTrench, devCondition, devJumpTroops, devLaser, devRadar, devSappers, devScrambler, devSpawn, devSquall, devWreck, setInvulnerable } from '../sim/dev';
import { fitCamera } from './screen';
import { page } from './page';
import { BattleRecord, battleSetting, countsAsReal, realFor, runAuthorized, runEarned } from './recordHooks';
import { endEndless, type EndlessSummary } from './endless';
import { shownMode } from './record';
import { bannerState, carriedCalls, caughtCall, commendationCall, eventCall, messageOnTop, monolithCall, nextCall, objectiveCall, openingCall, scramblerWarning, startOutro, statusMessage, type BannerState, type Shown } from './battleBanner';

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

/** The unit kinds already met, whether a trench and an overpass have been seen, and the enemy's generations seen, for the world (`?discoveries=` overrides the save). */
function discoveredFor(asked: 'fresh' | 'all' | undefined): { discovered?: EnemyId[]; trenchSeen?: boolean; overpassSeen?: boolean; gensSeen?: Gen[] } {
  if (asked === 'all') return {};
  if (asked === 'fresh') return { discovered: [] };
  return { discovered: loadDiscoveries(), trenchSeen: loadTrenchSeen(), overpassSeen: loadOverpassSeen(), gensSeen: loadGensSeen() };
}

/**
 * Top-down battle (SPEC §4.1), scrolling vertically: the Behemoth drives up a centered column
 * with HUD panels on both sides. Owns no game rules: it turns input into commands, steps the sim
 * at a fixed 60 Hz, renders the sim state, and walks the sim's events through the effects' table
 * (`render/effects/eventEffects.ts`).
 */
export class TopDownBattleScene extends Phaser.Scene {
  private world!: World;
  /** The fraction of a sim step carried from frame to frame (`frameSteps`): how far the picture is between the last two steps. */
  private carry = 0;
  private controls!: Controls;
  private terrainView!: TerrainView;
  /** The battle's lamp posts (render/light/streetLamps.ts): placed as the ground comes in, felled at each sim step; and their view. */
  private posts!: StreetPosts;
  /** The battle's lit buildings (render/light/litBuildings.ts): placed as the ground comes in (from the posts' ground as made), put out at each sim step. */
  private buildings!: LitBuildings;
  /** The battle's searchlights (render/light/searchLamps.ts): the Monolith's and a Breach wall's, turned at each sim step; and their lenses. */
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
  private drones!: DroneViews;
  private pools!: PoolViews;
  private oil!: OilViews;
  /** Salvage flying to the hull: the HUD counts it as it lands. */
  private salvage!: SalvageMotes;
  /** Heavy weapons teams' lock-ons: the designator, the team's ring, the brackets on the hull. */
  private locks!: LockViews;
  private traces!: RadarTraces;
  private scramblerLines!: ScramblerLines;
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
  /** Practice (`?immobilize=N`, `?cookoff=N`): seconds into the battle at which the treads, and the magazine, are destroyed; null for neither. Read as the battle is made. */
  private wreckAt: number | null = null;
  private cookAt: number | null = null;
  private readonly interp = new Interp();
  private smokeTimer = 0;
  /** The latest call on the banner (a target destroyed or lost, the objective done, a sighting) and when (sim time); the text audit sets it by name. */
  private objectiveShown: Shown | null = null;
  /** Calls waiting for the banner (each gets it once the one before has had its time, `nextCall`); the text audit empties it by name. */
  private callQueue: string[] = [];
  /** The moments the banner's words read (`scenes/battleBanner.ts`): a fresh one each start. */
  private banner: BannerState = bannerState();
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
  /** An endless run (SPEC §3.2): summed up, and offered to the endless best, at the detonation; null until then. */
  private endlessEnd: EndlessSummary | null = null;
  /** Every moment of this battle so far has counted as a real run's (`countsAsReal`): an endless run's best needs it. */
  private counted = true;
  /** An endless run's supply lines on the field: the one ahead, and the last one crossed until it scrolls away. */
  private supplyMarks: { g: Phaser.GameObjects.Graphics; label: Phaser.GameObjects.BitmapText }[] = [];
  /** World x of the last supply line crossed in this attempt; null before the first. */
  private crossedX: number | null = null;
  /** What the effects' handlers reach (`effectContext`): one object for the scene's life. */
  private readonly eventCtx: EffectContext = this.effectContext();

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
    this.banner = bannerState();
    this.endlessEnd = null;
    this.counted = true;
    this.crossedX = null;
    this.callQueue = carriedCalls(this.callQueue);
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
    // What the page's address asks of every battle (its setup, read once here); the attract mode takes only its light's lamps and sun.
    const { values: v, recipe, monolith } = page();
    this.wreckAt = v.immobilize;
    this.cookAt = v.cookoff;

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
      const over = { behemoth: run.behemoth, biome: recipe.biome, condition: v.condition, startLine: v.endless ?? 0, dig: v.dig, enemyGen: v.enemygen };
      this.world = createWorld({ ...endlessWorldOptions(run.seed, run.behemoth.chassis, height, this.layout.fieldTiles, over), ...discoveredFor(v.discoveries) });
      this.applyUrlSetup();
    } else {
      const opts = battleWorldOptions(run, height, this.layout.fieldTiles, {
        recipe,
        mix: v.mix,
        threat: v.threat,
        doctrine: v.doctrine,
        battleLength: v.exit ?? undefined,
        alertPace: v.pace,
        mode: v.mode,
        strength: v.strength,
        train: v.train,
        monolith,
        post: v.post,
        cityGun: v.citygun,
        cutting: v.cutting,
        overpass: v.overpass,
        river: v.river,
        condition: v.condition,
        dig: v.dig,
        sector: v.sector ?? undefined,
        enemyGen: v.enemygen,
        ...discoveredFor(v.discoveries),
      });
      // Practice: the gun trucks on guard forced on or off (SPEC §7.6), a laser tower on every Breach wall (SPEC §7.11), and a river battle's far-bank guns and boats (SPEC §W4).
      const guard = v.guard;
      const wall = v.laser === 'wall';
      const banked = { ...opts, ...(v.farbank !== undefined && { farBank: v.farbank }), ...(v.boats && { boats: v.boats }) };
      this.world = createWorld((guard || wall) && banked.objective ? { ...banked, objective: { ...banked.objective, ...(guard && { guard }), ...(wall && { laser: 'on' as const }) } } : banked);
      this.applyUrlSetup();
    }
    this.carry = 0;
    if (!demo) this.controls = new Controls(this);
    this.terrainView = new TerrainView(this, this.world.terrain, demo ? undefined : v.look);
    // The lit pictures onto the terrain's sheets, just made if this is the first battle on them: as they are where the light is worked, lit once at off.
    const pilot = lightPilot();
    pilot?.swap(this.textures);
    this.light = pilot?.battle(this, this.layout, this.world, { lamps: v.lamps, sun: v.sun }) ?? null;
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
    this.drones = new DroneViews(this);
    this.pools = new PoolViews(this);
    this.oil = new OilViews(this);
    this.salvage = new SalvageMotes(this, this.world.terrain.height);
    this.locks = new LockViews(this);
    this.traces = new RadarTraces(this);
    this.scramblerLines = new ScramblerLines(this);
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
    this.audio = demo ? null : BattleAudio.create(this, { music: v.music, heat: v.heat, desk: v.desk, bake: v.bake, latency: v.latency });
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
    // The battle's opening call (SPEC §3, §4.4), and a weapon on trial's after it (SPEC §9.2).
    const open = openingCall(this.world, { run, objectiveBattle: this.objectiveBattle(), shown: shownMode(this.world.objective.mode, run.directive) }, this.banner, this.callQueue);
    this.objectiveShown = open === null ? null : { at: 0, text: open };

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
      const { wreckAt, cookAt } = this;
      for (let i = 0; i < steps; i++) {
        this.capture();
        // Once: a revive by the drones must not be undone straight away.
        if (wreckAt !== null && this.world.time >= wreckAt && !this.world.behemoth.immobilized && !this.world.revived) {
          damageTreads(this.world.behemoth, Infinity, this.world.events, 'none');
        }
        if (cookAt !== null && this.world.time >= cookAt && this.world.behemoth.magazine.hp > 0) {
          damageComponent(this.world.behemoth, 'magazine', Infinity, this.world.events, 'none');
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
    const top = messageOnTop(this.world, this.paused, this.objectiveShown, this.banner);
    hud.message(this.statusMessage(), top);
    hud.scrambler(scramblerWarning(this.world));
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
   * The page's setup that acts on the built world (`?spawn`), and the dev console's switches from the
   * start (`?god&freeze&nospawns&debug&speed`, only with the console on, or on the performance
   * report's page, `?perf`, which plays with `god`). The console keeps them on from then (it starts
   * from the same setup).
   */
  private applyUrlSetup(): void {
    const w = this.world;
    const { values: v, apc, dev: consoleOn, switches: dev } = page();
    practiceDrift(w.behemoth, v.drift);
    for (const [id, n] of Object.entries(v.spawn)) for (let i = 0; i < n; i++) devSpawn(w, id as EnemyId, 'near');
    if (v.sappers) devSappers(w, v.sappers.state, v.sappers.component);
    if (v.jumptroops) devJumpTroops(w, v.jumptroops);
    if (v.radar) devRadar(w, v.radar);
    for (let i = 0; i < (v.scrambler ?? 0); i++) devScrambler(w);
    if (v.laser === 'near' || v.laser === 'far') devLaser(w, v.laser);
    if (apc) devApc(w, apc.how, apc.load);
    if (v.regiment) devRegiment(w, v.regiment);
    if (v.trench !== undefined) devTrench(w, v.trench);
    if (v.jeep) devJeep(w, v.jeep);
    if (v.chaser) devChaserSetup(w, v.chaser);
    const alight = { ahead: devFire, wreck: devWreck, plasma: devPlasma };
    for (const a of v.fire) alight[a](w);
    if (v.squall) devSquall(w, 'now');
    if (!consoleOn && !v.perf) return;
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

  /** The message over the field (`battleBanner.ts`); `update` calls it through `this`, which the text audit replaces on the instance. */
  private statusMessage(): string | null {
    // The death message waits for the summary's still, by the scene's clock.
    const blastHeld = this.detonatedAt !== null && this.time.now - this.detonatedAt < SHOT_DELAY_MS + 200;
    return statusMessage(this.world, { paused: this.paused, blastHeld, run: this.ctx.run, real: realFor(this.ctx), won: this.won?.run ?? null, outro: this.outro, shown: this.objectiveShown, state: this.banner });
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

  /** The banner for an objective event (SPEC §4.4) in this battle (`battleBanner.ts`). Not private: only the text audit calls it, by name. */
  objectiveCall(what: 'destroyed' | 'lost', done: boolean, enemy: EnemyId, stranded = 0): string {
    return objectiveCall(this.world, this.directiveGoal(), what, done, enemy, stranded);
  }

  /** The Directive's goal, in a sector's objective battle of a real run; null otherwise. */
  private directiveGoal(): DirectiveGoal | null {
    return this.objectiveBattle() ? DIRECTIVES[this.ctx.run.directive].goal : null;
  }

  /** Whether a sim point is in a river (shallows or deep water). */
  private wet(x: number, y: number): boolean {
    const t = this.world.terrain.tileAt(x, y);
    return t !== undefined && isWet(t.mat);
  }

  private readonly wetAt = (x: number, y: number): boolean => this.wet(x, y);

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
      // Its prow back in the frame after it had been left behind, and its entrance where the opening didn't name it.
      this.showCall(monolithCall(w, this.banner, back, this.monolithView.seen));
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
    this.scramblerLines.update(w, this.interp, w.time);
    this.command.update(w, this.interp);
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
    this.weather?.handle(w.events);
    // The service record: what came into view and what was destroyed; a commendation earned takes its turn on the banner.
    const real = countsAsReal(battleSetting(realFor(this.ctx), w));
    this.counted &&= real;
    const earned = this.record?.frame(w, real, this.monolithView?.seen ?? false) ?? [];
    for (const id of earned) this.callQueue.push(commendationCall(id));
    const goal = this.directiveGoal();
    for (const ev of w.events) {
      // What the event says (`battleBanner.ts`): its moments noted, a call queued, or one up at once.
      this.showCall(eventCall(ev, w, this.banner, this.callQueue, goal));
      // What it means to the run (the scene's own), then what it draws (`render/effects/eventEffects.ts`).
      this.noteEvent(ev);
      drawEvent(ev, this.eventCtx);
    }
    w.events.length = 0;
    // A Pursuit's prow catching the hull, then the next call waiting its turn.
    this.showCall(caughtCall(w, this.banner));
    this.showCall(nextCall(w, this.objectiveShown, this.callQueue));
  }

  /** The scene as the effects' handlers reach it: every view by a getter (a restart makes them anew, and the trailer's, the Monolith's, the light, and the HUD may be none), and the bolt's slot, kept from battle to battle. */
  private effectContext(): EffectContext {
    const scene = this;
    return {
      get world() {
        return scene.world;
      },
      get cam() {
        return scene.cameras.main;
      },
      get interp() {
        return scene.interp;
      },
      get fx() {
        return scene.fx;
      },
      get hull() {
        return scene.behemothView;
      },
      get trailer() {
        return scene.trailerView;
      },
      get units() {
        return scene.units;
      },
      get monolith() {
        return scene.monolithView;
      },
      get lasers() {
        return scene.lasers;
      },
      get rails() {
        return scene.rails;
      },
      get pinned() {
        return scene.pinned;
      },
      get fires() {
        return scene.fires;
      },
      get salvage() {
        return scene.salvage;
      },
      get light() {
        return scene.light;
      },
      get hud() {
        return scene.hud;
      },
      wet: (x, y) => scene.wet(x, y),
      boltSlot: null,
    };
  }

  /** The scene's own part in an event, where `render/` may not reach (`scenes/`, `save/`, the bot's log): the battle won, the run's end in the blast, a supply line crossed, a discovery saved. */
  private noteEvent(ev: SimEvent): void {
    const w = this.world;
    switch (ev.type) {
      case 'extracted':
        if (this.demo) break;
        this.won = { ...this.ctx, run: completeBattle(this.ctx.run, w) };
        // Saved the moment the line is crossed, so closing the tab during the outro keeps the win.
        checkpoint(this.won);
        // The record too; the commendations its end earned, with those still waiting, have the outro (`startOutro`).
        this.outro = startOutro(this.banner, this.callQueue, this.record?.extracted(w.objective.mode, this.won.run) ?? [], this.won.run.next);
        botLog('battle', `extracted, ${this.battleTally()}`);
        break;
      case 'detonation':
        if (this.demo) break;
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
        break;
      case 'supplyLine':
        // No extraction (SPEC §3.2): the line just crossed stays drawn behind, the next one ahead.
        this.crossedX = ev.x;
        this.placeSupplyLines();
        botLog('battle', `supply line ${ev.line} at ${Math.round(w.time)} s: ${ev.rearmed} rearmed, ${ev.repaired} repaired, threat ${ev.threat}`);
        break;
      case 'sighted':
        // A discovery is saved at once (never by the performance report's page); its call is queued.
        if (ENEMIES[ev.enemy].callout?.per === 'first' && !page().values.perf) saveDiscoveries([ev.enemy]);
        break;
      case 'trenchSighted':
        // The trench's banner is a first sighting too (SPEC §4.5): saved at once, so it is made once ever.
        if (!page().values.perf) saveTrenchSeen();
        break;
      case 'overpassSighted':
        // So is an overpass's (SPEC §4.6 "Bridges that fall in a city").
        if (!page().values.perf) saveOverpassSeen();
        break;
      case 'genSighted':
        // So is a generation's (SPEC §8.2a): saved at once, so each is made once ever.
        if (!page().values.perf) saveGenSeen(ev.gen);
        break;
    }
  }

  /** A call up on the banner at once, over whatever it holds; nothing for null. */
  private showCall(text: string | null): void {
    if (text !== null) this.objectiveShown = { at: this.world.time, text };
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
    const clip = demoClip(DemoBattleScene.next++, randomSeed(), page().values.attract);
    super.init({ run: demoRun(clip), persist: false, demo: clip });
  }
}

/** The run summary's still of the blast: its texture key, and how long after the detonation it's taken. */
/** The most sim steps one frame runs, whatever time has passed. */
const MAX_STEPS = 5;
const SHOT_KEY = 'summary_shot';
const SHOT_DELAY_MS = 450;
