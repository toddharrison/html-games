import type Phaser from 'phaser';
import * as TUNING from '../content/tuning';
import { ADDONS } from '../content/addons';
import { APPROACHES } from '../content/approaches';
import { BIOMES } from '../content/biomes';
import { BOT_STYLE_IDS, BOT_STYLES, DEFAULT_BOT_STYLE, type BotStyleId } from '../content/botStyles';
import { ARMOR_ARCS, CHASSIS, type ArmorArc } from '../content/chassis';
import { COMMENDATION_IDS, COMMENDATIONS, type CommendationId } from '../content/commendations';
import { CONDITIONS, type ConditionId } from '../content/conditions';
import { DEPOT_ADDONS, DEPOT_GRADES, DEPOT_MODULES, DEPOT_WEAPONS } from '../content/depot';
import { DIRECTIVES } from '../content/directives';
import { DOCTRINES } from '../content/doctrines';
import { ENEMIES, type EnemyId, type WaveSide } from '../content/enemies';
import { MAP_EVENTS } from '../content/mapEvents';
import { MODES } from '../content/modes';
import { OBSTACLE_CLASSES } from '../content/obstacles';
import { MATERIALS } from '../content/terrain';
import { TRAILER_MODULES } from '../content/trailer';
import { ARMOR_GRADES, ARMOR_KINDS, armorName, GRADES, TRACKS, type ArmorKind, type Gen } from '../content/upgrades';
import { DAMAGE_KINDS, WEAPONS, type DamageKind, type StrikeFocus, type WeaponId } from '../content/weapons';
import { parseApcLoad, type LampKind, type LampLever, type PageSetup, type SapperSetup, type TimeOfDay } from '../config';
import { MissionBuilder } from './builder';
import { LAMP_KINDS, LIGHT_LOOKS, LIGHT_RATES, QUALITIES } from '../params';
import { startLine } from '../render/light/lightChoice';
import { handOverTime, HANDOVERS, lightPilot, lightQuality, lightStart, offBy, rateSource, setLightQuality, setLightRate } from '../render/light/lightSwitch';
import { rateLine } from '../render/light/rate';
import { lampedSpots } from '../render/light/searchLamps';
import { botDriving, setBot } from '../input/botSwitch';
import { lookFor } from '../render/looks';
import { applyHit, armorTakenLine, component, damageComponent, damageTaken, damageTreads, deckId, igniteReactor } from '../sim/behemoth';
import { devApc, devArmorKind, devBfr, devBlast, devBreakWall, devChaser, devDropSpan, devJeep, devRegiment, devTrench, devDrones, devEmp, devExtract, devFire, devJumpTroops, devKillAll, devMissileSalvo, devLaser, devLasers, devMobilePost, devMonolith, devPlasma, devRadar, devScrambler, devSmoke, devSquall, devStrike, devRearm, devRepair, devSappers, devSpawn, devSupplyLine, devWave, devWreck, scramblerStatus, setInvulnerable, type DevSide } from '../sim/dev';
import { endlessDistance } from '../sim/endless';
import { pursuitLead } from '../sim/monolith';
import { isAuthorized, isEarned } from '../sim/record';
import { countTrial } from '../sim/trials';
import { TRIAL_IDS } from '../content/trials';
import { pageRecord, setCommendation, setWeapon } from '../scenes/record';
import { bankSalvage } from '../sim/salvage';
import { sapperTargetKind } from '../sim/sappers';
import { START_X, type World } from '../sim/world';
import type { BattleDev, TopDownBattleScene } from '../scenes/TopDownBattleScene';
import { TweakStore, leaves, type TweakValue } from './tweaks';
import { button, checkbox, h, num, row, section, select } from './dom';

/**
 * The dev console: an HTML panel over the right of the page, opened with `\` (or the DEV tab).
 * On in the dev server, or anywhere with `?dev` in the URL (the page's setup's `dev`: main.ts makes
 * it then, and hands it the setup). It drives the live battle (time, the
 * Behemoth, enemies, weather), relaunches a battle with any of the practice URL params, and
 * edits the tuning and content tables live (kept in localStorage, `tweaks.ts`).
 *
 * Keys typed into the panel never reach the game: it stops them before Phaser's window listener.
 */

/** Persistent tables the Tweaks section edits (every object in tuning.ts, then the content tables). */
function tweakTables(): Record<string, object> {
  const tuning = Object.fromEntries(Object.entries(TUNING).filter(([, v]) => v && typeof v === 'object')) as Record<string, object>;
  return {
    ...tuning,
    CHASSIS,
    WEAPONS,
    ENEMIES,
    ADDONS,
    TRAILER_MODULES,
    MATERIALS,
    OBSTACLE_CLASSES,
    CONDITIONS,
    MODES,
    DOCTRINES,
    BIOMES,
    APPROACHES,
    DIRECTIVES,
    MAP_EVENTS,
    GRADES,
    ARMOR_GRADES,
    TRACKS,
    DEPOT_WEAPONS,
    DEPOT_ADDONS,
    DEPOT_MODULES,
    DEPOT_GRADES,
  };
}

/** The live Behemoth's fitted chassis: edits last for this battle only. */
const LIVE_CHASSIS = 'this battle: chassis';

const CSS = `
#dev-tab { position: fixed; top: 8px; right: 8px; z-index: 20; font: 11px/1 ui-monospace, Menlo, monospace; background: #2a2d24; color: #e8b04a; border: 1px solid #e8b04a; padding: 4px 7px; cursor: pointer; opacity: .75; }
#dev-tab:hover { opacity: 1; }
#dev { position: fixed; top: 0; right: 0; bottom: 0; width: 360px; z-index: 21; overflow-y: auto; box-sizing: border-box; padding: 8px 10px 40px;
  font: 12px/1.35 ui-monospace, Menlo, monospace; color: #d8dccf; background: rgba(15,17,13,.95); border-left: 1px solid #3c4134; }
#dev[hidden], #dev-tab[hidden] { display: none; }
body.dev-open { padding-right: 360px; box-sizing: border-box; justify-content: safe center; }
#dev h1 { font-size: 13px; margin: 0 0 4px; color: #e8b04a; display: flex; justify-content: space-between; align-items: center; }
#dev .status { white-space: pre; color: #9aa08e; font-size: 11px; margin-bottom: 6px; }
#dev details { border-top: 1px solid #3c4134; padding: 4px 0; }
#dev summary { cursor: pointer; color: #e8b04a; font-weight: bold; padding: 2px 0; }
#dev .row { display: flex; flex-wrap: wrap; gap: 4px; align-items: center; margin: 4px 0; }
#dev label { display: inline-flex; gap: 4px; align-items: center; }
#dev .grid { display: grid; grid-template-columns: 82px 1fr; gap: 3px 6px; align-items: center; margin: 4px 0; }
#dev button, #dev select, #dev input { font: inherit; color: #e6e9de; background: #23261f; border: 1px solid #4a5040; border-radius: 2px; padding: 2px 5px; }
#dev button { cursor: pointer; }
#dev button:hover { border-color: #e8b04a; }
#dev button.on { background: #e8b04a; color: #15170f; border-color: #e8b04a; }
#dev input[type=number] { width: 64px; }
#dev input[type=text], #dev .grid select { width: 100%; box-sizing: border-box; }
#dev fieldset { border: 0; padding: 0; margin: 0; min-width: 0; }
#dev fieldset:disabled { opacity: .4; }
#dev .hint { color: #7d8473; font-size: 11px; }
#dev .tweaks { max-height: 50vh; overflow-y: auto; margin-top: 4px; }
#dev .tweak { display: grid; grid-template-columns: 1fr 78px; gap: 4px; align-items: center; padding: 1px 0; }
#dev .tweak span { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
#dev .tweak.changed span { color: #e8b04a; }
#dev .tweak input[type=number] { width: 100%; box-sizing: border-box; }
#dev .checks { display: flex; flex-wrap: wrap; gap: 2px 10px; }
`;

export class DevConsole {
  private readonly panel: HTMLDivElement;
  private readonly tab: HTMLDivElement;
  private readonly status: HTMLDivElement;
  private readonly battleOnly: HTMLFieldSetElement[] = [];
  private readonly tweaks: TweakStore;
  /** Sticky switches, put back on every new battle: as the page's setup has them at the start (`?god`, `?freeze`, `?nospawns`). */
  private god: boolean;
  private frozen: boolean;
  private noSpawns: boolean;
  private builder: MissionBuilder | null = null;
  private world: World | null = null;
  private liveChassis: TweakStore | null = null;
  private refreshTweaks: () => void = () => {};
  private refreshParts: () => void = () => {};
  /** The parts a sapper team can be put on, from the live hull. */
  private refreshSapperParts: () => void = () => {};
  private readonly syncs: (() => void)[] = [];
  private timer: number | null = null;
  private frames = 0;
  private fps = 0;
  private fpsAt = performance.now();
  private game!: Phaser.Game;

  /** Applies the saved tweaks right away, before the game is made; call `attach` once it is. `setup`: the page's. */
  constructor(private readonly setup: PageSetup) {
    this.god = setup.switches.god;
    this.frozen = setup.switches.freeze;
    this.noSpawns = setup.switches.nospawns;
    this.tweaks = new TweakStore(tweakTables(), safeStorage());
    this.tweaks.apply();
    document.head.append(h('style', {}, CSS));
    this.status = h('div', { class: 'status' });
    this.tab = h('div', { id: 'dev-tab', title: 'Dev console (\\)', onclick: () => this.toggle(true) }, 'DEV');
    this.panel = h('div', { id: 'dev', hidden: true });
    document.body.append(this.tab, this.panel);
    this.updateTab();
  }

  attach(game: Phaser.Game): void {
    this.game = game;
    this.build();
    // Keys typed into the panel stay out of the game (Phaser listens on the window).
    for (const type of ['keydown', 'keyup', 'keypress']) {
      this.panel.addEventListener(type, (e) => {
        e.stopPropagation();
        if (type === 'keydown' && (e as KeyboardEvent).key === 'Escape') this.toggle(false);
      });
    }
    window.addEventListener('keydown', (e) => {
      if (e.code !== 'Backslash') return;
      // Shift+\ is the mission builder; \ alone, this panel.
      if (e.shiftKey) this.openBuilder();
      else this.toggle(this.panel.hidden !== false);
    });
    game.events.on('step', () => this.frames++);
  }

  private toggle(open: boolean): void {
    this.panel.hidden = !open;
    // The game moves over to make room (index.html centers it in the body).
    document.body.classList.toggle('dev-open', open);
    this.updateTab();
    if (open && this.timer === null) {
      this.tick();
      this.timer = window.setInterval(() => this.tick(), 250);
    } else if (!open && this.timer !== null) {
      window.clearInterval(this.timer);
      this.timer = null;
    }
  }

  private updateTab(): void {
    const n = this.tweaks.count();
    this.tab.hidden = !this.panel.hidden;
    this.tab.textContent = n > 0 ? `DEV · ${n} tweak${n === 1 ? '' : 's'}` : 'DEV';
  }

  private battle(): BattleDev | null {
    const scene = this.game.scene.getScene('battle') as TopDownBattleScene | null;
    return scene?.devHooks() ?? null;
  }

  /** Every 250 ms while open: the status line, the sticky switches, and controls that mirror the game. */
  private tick(): void {
    const now = performance.now();
    if (now - this.fpsAt >= 1000) {
      this.fps = Math.round((this.frames * 1000) / (now - this.fpsAt));
      this.frames = 0;
      this.fpsAt = now;
    }
    const scenes = this.game.scene
      .getScenes(true)
      .map((s) => s.sys.settings.key)
      .join(', ');
    const dev = this.battle();
    for (const f of this.battleOnly) f.disabled = !dev;
    if (!dev) {
      this.world = null;
      this.status.textContent = `${scenes}  ${this.fps} fps\nNo battle running: battle controls are off.`;
      return;
    }
    const w = dev.world;
    if (w !== this.world) {
      this.world = w;
      this.liveChassis = new TweakStore({ [LIVE_CHASSIS]: w.behemoth.chassis }, null);
      this.refreshParts();
      this.refreshSapperParts();
      this.refreshTweaks();
    }
    setInvulnerable(w, this.god);
    w.dev.frozen = this.frozen;
    if (this.noSpawns) w.encounter.off = true;
    const b = w.behemoth;
    const live = w.enemies.filter((e) => e.alive).length;
    const a = w.encounter.alert;
    this.status.textContent =
      `${scenes}  ${this.fps} fps  t ${w.time.toFixed(2)}s  ×${dev.timeScale}${dev.paused ? '  PAUSED' : ''}\n` +
      `seed ${w.seed}  ${w.terrain.recipe.biome}${w.terrain.recipe.approach ? '/' + w.terrain.recipe.approach : ''}  ${lookFor(w.terrain.recipe.biome, w.terrain.seed, this.setup.values.look).id}  ${w.objective.mode}  ${w.condition?.id ?? 'clear'}\n` +
      `${this.distanceLine(w)}  ${Math.round(b.vx)} u/s  enemies ${live}  threat ${w.threat}\n` +
      `alert wave ${a.wave}, next ${a.cut ? 'cut' : a.next.toFixed(1) + 's'}  kills ${w.stats.kills}  salvage ${w.stats.salvage}\n` +
      // What the armor has lost this battle, by kind, as the map's report will say it (SPEC §5.7).
      (armorTakenLine(damageTaken(b).armor) ?? 'Armor took nothing yet') +
      this.armorKindLine(b) +
      this.monolithLine(w);
    for (const s of this.syncs) s();
  }

  /** With an armor of a kind fitted (SPEC §5.7), a line under the count: its name, what its kind has saved this battle, and for reactive what it caught. */
  private armorKindLine(b: World['behemoth']): string {
    const fit = b.upgrades.armorFit;
    if (!fit?.kind) return '';
    const t = damageTaken(b);
    return `\n${armorName(fit.gen, fit.kind)}: saved ${Math.round(t.saved)}${fit.kind === 'reactive' ? `, caught ${Math.round(t.caught)}` : ''}`;
  }

  /** How far the hull has come: of the battle's length, or in an endless run the distance, the last supply line, and the next one's distance. */
  private distanceLine(w: World): string {
    const e = w.endless;
    const m = TUNING.SCALE.unitsPerMetre;
    if (!e) return `${Math.round((w.behemoth.x - START_X) / m)} m of ${Math.round((w.exitX - START_X) / m)}`;
    return `${endlessDistance(w)} m  line ${e.line}, next in ${Math.max(0, Math.ceil((e.nextX - w.behemoth.x) / m))} m`;
  }

  /** A Pursuit's Monolith for the status readout: its lead, pace, and whether it's on the machine. */
  private monolithLine(w: World): string {
    const m = w.monolith;
    if (!m) return '';
    const lead = pursuitLead(w);
    return `\nmonolith ${lead === null ? 'destroyed' : `lead ${Math.round(lead / TUNING.SCALE.unitsPerMetre)} m of ${Math.round(m.ceiling / TUNING.SCALE.unitsPerMetre)}  ${m.pace.toFixed(1)} u/s${m.caught ? '  CAUGHT' : ''}  volley ${isFinite(m.volleyIn) ? `${Math.max(0, m.volleyIn).toFixed(0)} s (warns ${m.warning.toFixed(1)})` : 'off'}  rocket ${isFinite(m.rocketIn) ? `${Math.max(0, m.rocketIn).toFixed(0)} s (warns ${m.rocketWarning.toFixed(1)})` : 'off'}  bays ${isFinite(m.bayIn) ? `${Math.max(0, m.bayIn).toFixed(0)} s` : 'off'}`}  post ${w.objective.command?.state ?? 'none'}`;
  }

  // ── Panel ───────────────────────────────────────────────────────────────────────────────────

  private build(): void {
    this.panel.append(
      h('h1', {}, 'Dev console', button('×', () => this.toggle(false), 'Close (Esc or \\)')),
      this.status,
      this.timeSection(),
      this.botSection(),
      this.recordSection(),
      this.behemothSection(),
      this.enemySection(),
      this.weatherSection(),
      this.lightSection(),
      this.missionSection(),
      this.tweakSection(),
    );
  }

  /** Battle-only controls, greyed out when there's no battle. */
  private battleFields(...kids: Node[]): HTMLFieldSetElement {
    const f = h('fieldset', {}, ...kids);
    this.battleOnly.push(f);
    return f;
  }

  private act(fn: (dev: BattleDev, w: World) => void): () => void {
    return () => {
      const dev = this.battle();
      if (dev) fn(dev, dev.world);
      this.tick();
    };
  }

  /** Damage asked for from the console lands even in god mode. */
  private hurt(fn: (w: World) => void): () => void {
    return this.act((_, w) => {
      const b = w.behemoth;
      const god = b.invulnerable;
      b.invulnerable = false;
      fn(w);
      b.invulnerable = god;
    });
  }

  private timeSection(): HTMLElement {
    const pause = checkbox('Paused', (on) => this.act((d) => (d.paused = on))());
    const debug = checkbox('Debug readout', (on) => this.act((d) => (d.debug = on))());
    const speeds = [0.1, 0.25, 0.5, 1, 2, 4];
    const speedButtons = speeds.map((k) => button(`×${k}`, this.act((d) => (d.timeScale = k))));
    this.syncs.push(() => {
      const d = this.battle();
      if (!d) return;
      pause.box.checked = d.paused;
      debug.box.checked = d.debug;
      speedButtons.forEach((btn, i) => btn.classList.toggle('on', speeds[i] === d.timeScale));
    });
    return section(
      'Time',
      true,
      this.battleFields(
        row(pause.el, button('Step 1/60 s', this.act((d) => ((d.paused = true), d.step()))), debug.el),
        row(...speedButtons),
        row(button('Restart battle', this.act((d) => d.restart()))),
      ),
    );
  }

  /**
   * The bot lever: hands the controls to a playtest bot of the chosen style, or takes them back. One
   * switch for the page (`input/botSwitch.ts`), so it works between battles too: the bot carries on
   * through the map, depots, events, and summaries until it's taken back.
   */
  private botSection(): HTMLElement {
    const style = select(BOT_STYLE_IDS.map((id) => [id, BOT_STYLES[id].name] as const), botDriving() ?? DEFAULT_BOT_STYLE);
    const state = h('span', { class: 'hint' });
    const line = h('div', { class: 'hint' });
    const hand = button('Hand over', () => (setBot(style.value as BotStyleId), show()), 'A bot of this style takes the controls: the battle, then the map, depots, and events');
    const take = button('Take back', () => (setBot(null), show()), 'The controls are yours again');
    const show = () => {
      const on = botDriving();
      state.textContent = on ? `${BOT_STYLES[on].name} driving` : 'you drive';
      hand.classList.toggle('on', on === style.value);
      line.textContent = BOT_STYLES[style.value as BotStyleId].line;
    };
    style.addEventListener('change', show);
    show();
    return section('Bot', true, row(style, hand, take, state), line, h('div', { class: 'hint' }, 'Its choices are logged to the browser console, each line starting [bot <style>].'));
  }

  /**
   * The service record (SPEC §9.1): grants a commendation or takes it back, for the page's life
   * (`setCommendation`). Granted in a running battle, its call goes up on the banner in its turn.
   */
  private recordSection(): HTMLElement {
    const which = select(COMMENDATION_IDS.map((id) => [id, COMMENDATIONS[id].name] as const), 'skirtChaser');
    const state = h('span', { class: 'hint' });
    const id = () => which.value as CommendationId;
    const show = () => (state.textContent = isEarned(pageRecord(), id()) ? 'earned' : 'not earned');
    const grant = button('Grant', () => (setCommendation(id(), true), this.battle()?.announce(id()), show()), 'Earned on this page; in a battle its banner goes up');
    const take = button('Take back', () => (setCommendation(id(), false), show()), 'Not earned on this page, and not earned again on it');
    which.addEventListener('change', show);
    this.syncs.push(show);
    show();
    // Field trials (SPEC §9.2): a weapon authorized or not, and the running battle's trial moved on.
    const gun = select(TRIAL_IDS.map((w) => [w, WEAPONS[w].name] as const), TRIAL_IDS[0]!);
    const gunState = h('span', { class: 'hint' });
    const weapon = () => gun.value as WeaponId;
    const showGun = () => (gunState.textContent = isAuthorized(pageRecord(), weapon()) ? 'authorized' : 'on trial');
    const open = button('Authorize', () => (setWeapon(weapon(), true), showGun()), "The next run's depots sell it");
    const shut = button('Back on trial', () => (setWeapon(weapon(), false), showGun()), 'Closed again, with nothing counted');
    const step = (n: number) => () => {
      const w = this.world;
      if (w) countTrial(w, n);
    };
    gun.addEventListener('change', showGun);
    this.syncs.push(showGun);
    showGun();
    return section(
      'Service record',
      false,
      row(which, grant, take, state),
      row(gun, open, shut, gunState),
      row(h('span', {}, "This battle's trial"), button('+1', step(1), 'Count one toward it'), button('Pass', step(Infinity), 'Meet its goal')),
      h('div', { class: 'hint' }, "For this page only: from the first grant or take-back, nothing is saved to the record (as ?commend=). The mission builder's Service record and Commendations set it from the start. Granting First extraction or Deep strike here also opens the Directive held back behind it (Interdiction, Breakthrough)."),
    );
  }

  private behemothSection(): HTMLElement {
    const god = checkbox('God mode', (on) => ((this.god = on), this.tick()));
    god.box.checked = this.god;
    const part = h('select');
    this.refreshParts = () => {
      const w = this.world;
      if (!w) return;
      const b = w.behemoth;
      const ids = [...b.chassis.drive.sets.map((d) => d.id), 'sensors', 'fireControl', 'magazine', 'reactor', ...b.hardpoints.filter((hp) => hp.weapon).map((hp) => hp.slot.id), ...b.addons.filter((a) => a.integrity).map((a) => a.def.id)];
      if (b.trailer) b.trailer.bays.forEach((bay, i) => bay && ids.push(`bay${i}`));
      // Deck modules (a pod's is listed with the hardpoints).
      b.deck.forEach((bay, i) => bay && !ids.includes(deckId(i)) && ids.push(deckId(i)));
      const was = part.value;
      part.replaceChildren(...ids.map((id) => h('option', { value: id }, id)));
      if (ids.includes(was)) part.value = was;
    };
    const amount = num(20, 5, 0);
    const arc = select(ARMOR_ARCS);
    // The kinds by the words the readout uses (none is "other").
    const kind = select(DAMAGE_KINDS.map((k) => [k, k === 'none' ? 'other' : k] as const));
    const hit = num(60, 10, 0);
    // The armor's kind (SPEC §5.7), named as the game names it at the live hull's grade; composite by that word.
    const armorKind = select([['composite', 'composite'], ...ARMOR_KINDS.map((k) => [k, armorName(1, k)] as const)]);
    armorKind.addEventListener('change', this.act((_, w) => devArmorKind(w, armorKind.value === 'composite' ? null : (armorKind.value as ArmorKind))));
    this.syncs.push(() => {
      const fit = this.world?.behemoth.upgrades.armorFit;
      for (const o of armorKind.options) if (o.value !== 'composite') o.textContent = armorName(fit?.gen ?? 1, o.value as ArmorKind);
      if (document.activeElement !== armorKind) armorKind.value = fit?.kind ?? 'composite';
    });
    // A rocket or a missile whose share past the armor reactive armor catches (`WeaponDef.caughtByReactive`).
    const warheadArc = select(ARMOR_ARCS);
    const warhead = select((Object.keys(WEAPONS) as WeaponId[]).filter((id) => WEAPONS[id].caughtByReactive).map((id) => [id, WEAPONS[id].name] as const));
    const salvage = num(100, 50, 0);
    const partLine = h('span', { class: 'hint' });
    const drones = h('span', { class: 'hint' });
    const bfrAhead = num(220, 10, 0);
    const bfrLine = h('span', { class: 'hint' });
    // An endless run (SPEC §3.2) has no extraction line: its lever is the next supply line instead.
    const extract = button('Extract now', this.act((_, w) => devExtract(w)));
    const supply = button('Next supply line', this.act((_, w) => devSupplyLine(w)), 'No extraction: the next supply line comes to the hull, crossed at once (rearm, repair, the threat up a step); the stretch after it is laid again from there');
    supply.hidden = true;
    this.syncs.push(() => {
      const endless = !!this.world?.endless;
      extract.hidden = endless;
      supply.hidden = !endless;
    });
    this.syncs.push(() => {
      const w = this.world;
      const c = w && part.value ? component(w.behemoth, part.value) : null;
      // To a tenth where it isn't whole (a Skimmer's skirt section holds 37.5).
      const tenths = (n: number) => String(Math.round(n * 10) / 10);
      partLine.textContent = c ? `${tenths(c.hp)}/${tenths(c.max)}` : '';
    });
    return section(
      'Behemoth',
      true,
      this.battleFields(
        row(
          god.el,
          button('Repair all', this.act((_, w) => devRepair(w))),
          button('Rearm', this.act((_, w) => devRearm(w)), 'Ammo to full loads, capacitor charged'),
        ),
        row(
          button('Immobilize', this.hurt((w) => damageTreads(w.behemoth, Infinity, w.events, 'none'))),
          button('Reactor critical', this.act((_, w) => igniteReactor(w.behemoth, w.events))),
          extract,
          supply,
        ),
        row('Damage', part, amount, button('Hit', this.hurt((w) => damageComponent(w.behemoth, part.value, Number(amount.value), w.events, 'none'))), partLine),
        row(
          'Shot on',
          arc,
          kind,
          hit,
          button(
            'Fire',
            this.hurt((w) => {
              const b = w.behemoth;
              applyHit(b, arc.value as ArmorArc, Number(hit.value), w.rng, w.events, b.x, b.y, kind.value as DamageKind);
            }),
            'A hit of that kind on that armor arc: what gets through strikes a component, like enemy fire',
          ),
        ),
        row('Armor', armorKind),
        row(
          'Warhead on',
          warheadArc,
          warhead,
          button(
            'Fire',
            this.hurt((w) => {
              const b = w.behemoth;
              const weapon = WEAPONS[warhead.value as WeaponId];
              const spec = weapon.projectile as { damage: number; strike?: StrikeFocus };
              applyHit(b, warheadArc.value as ArmorArc, spec.damage, w.rng, w.events, b.x, b.y, weapon.damageKind, spec.strike, weapon.caughtByReactive);
            }),
            "One of that weapon's rounds on that armor arc, at its damage, with its share past the armor (to the treads or a weapon): reactive armor catches part of it",
          ),
        ),
        row('Salvage', salvage, button('Add', this.act((_, w) => bankSalvage(w, w.behemoth.x, w.behemoth.y, Number(salvage.value), 'unit')))),
        ...(['sentinels', 'hunters'] as const).map((kind) =>
          row(
            kind === 'sentinels' ? 'Sentinels' : 'Hunters',
            button('Launch', this.act((_, w) => void (drones.textContent = `${devDrones(w, kind, 'launch')} out`)), `Key ${kind === 'sentinels' ? 2 : 3} on, every docked drone out now`),
            button('Recall', this.act((_, w) => {
              devDrones(w, kind, 'recall');
              drones.textContent = 'going home';
            }), `Key ${kind === 'sentinels' ? 2 : 3} off: they fly home and stay`),
          ),
        ),
        row(drones),
        row(
          'BFR',
          bfrAhead,
          button('Fire ahead', this.act((_, w) => void (bfrLine.textContent = devBfr(w, Number(bfrAhead.value)) ? 'lit' : 'no cradle')), 'Reload the BFR and light it, aimed this far past the nose straight ahead'),
          bfrLine,
        ),
      ),
    );
  }

  private enemySection(): HTMLElement {
    const ids = Object.keys(ENEMIES) as EnemyId[];
    const unit = select(
      ids.map((id) => [id, `${ENEMIES[id].name}${ENEMIES[id].biome ? ` (${ENEMIES[id].biome})` : ''}${ENEMIES[id].spawn === 'objective' ? ' [obj]' : ''}`] as [string, string]),
      'lightTank',
    );
    const count = num(1, 1, 1);
    // The generation it is spawned at (SPEC §8.2a): a regiment's riflemen and a jump pair all at it.
    const gen = select([['1', 'Gen 1'], ['2', 'Gen 2'], ['3', 'Gen 3']], '1');
    const side = select(['near', 'auto', 'ahead', 'behind', 'left', 'right'], 'near');
    const salvo = num(6, 1, 1);
    const salvoSide = select(['ahead', 'behind', 'left', 'right'], 'ahead');
    const freeze = checkbox('Freeze enemies', (on) => ((this.frozen = on), this.tick()));
    freeze.box.checked = this.frozen;
    const stop = checkbox('No spawns', (on) => {
      this.noSpawns = on;
      const w = this.battle()?.world;
      if (w) w.encounter.off = on;
    });
    stop.box.checked = this.noSpawns;
    const threat = num(0, 1, 0);
    const pace = num(1, 0.25, 0);
    const result = h('span', { class: 'hint' });
    // Sappers (SPEC §7.5): a team put on the hull in a state, on a part picked from the live hull.
    const sapState = select(['climb', 'aboard', 'set', 'laid'], 'aboard');
    const sapPart = h('select');
    this.refreshSapperParts = () => {
      const b = this.world?.behemoth;
      if (!b) return;
      const ids = [...b.hardpoints.map((hp) => hp.slot.id), 'sensors', 'reactor'].filter((id) => sapperTargetKind(b, id));
      const was = sapPart.value;
      sapPart.replaceChildren(h('option', { value: '' }, 'their pick'), ...ids.map((id) => h('option', { value: id }, id)));
      if (ids.includes(was)) sapPart.value = was;
    };
    // Jump troops (SPEC §7.7): a pair beside the hull if none is alive, then every soldier in a state.
    const jumpLine = h('span', { class: 'hint' });
    const jump = (state: Parameters<typeof devJumpTroops>[1], tip: string) => button(state, this.act((_, w) => void (jumpLine.textContent = devJumpTroops(w, state))), tip);
    // The mobile radar (SPEC §7.8): one put down ahead, beside a gun it serves or alone, tracking if it can.
    const radarLine = h('span', { class: 'hint' });
    const radar = (beside: Parameters<typeof devRadar>[1], tip: string) => button(beside, this.act((_, w) => void (radarLine.textContent = devRadar(w, beside))), tip);
    // The scrambler (SPEC §7.15): one put down ahead, taking its lock if it can; its line says what the locks are doing, kept up while the console is open.
    const scramblerLine = h('span', { class: 'hint' });
    const scramblerSaid = h('span', { class: 'hint' });
    this.syncs.push(() => void (scramblerLine.textContent = this.world ? scramblerStatus(this.world) : ''));
    // The heavy laser tower (SPEC §7.11): one put down in view or far ahead, laying its lane at once.
    const laserLine = h('span', { class: 'hint' });
    const laser = (where: Parameters<typeof devLaser>[1], tip: string) => button(where, this.act((_, w) => void (laserLine.textContent = devLaser(w, where))), tip);
    // The command jeep (SPEC §7.13): one in view ahead, behind units for it to command, or alone.
    const jeepLine = h('span', { class: 'hint' });
    const jeep = (beside: Parameters<typeof devJeep>[1], tip: string) => button(beside, this.act((_, w) => void (jeepLine.textContent = devJeep(w, beside))), tip);
    // The tank the brake brings (SPEC §7.14): its warning now, naming the kind, and the tank behind the hull 5 s later.
    const chaserLine = h('span', { class: 'hint' });
    const chaser = (kind: EnemyId, label: string) =>
      button(label, this.act((_, w) => void (chaserLine.textContent = devChaser(w, kind))), `As when the brake's count fills: the warning now, and a ${ENEMIES[kind].name.toLowerCase()} driving on at the frame's foot behind the hull 5 s later (one at a time)`);
    // The infantry regiment (SPEC §7.12): its line put down across the field ahead, in view or at the post line.
    const regimentLine = h('span', { class: 'hint' });
    const regiment = (where: Parameters<typeof devRegiment>[1], tip: string) => button(where, this.act((_, w) => void (regimentLine.textContent = devRegiment(w, where))), tip);
    // A trench (SPEC §4.5 "Trenches"): dug across the field just past the frame's leading edge, empty or with squads in it.
    const trenchLine = h('span', { class: 'hint' });
    const trench = (label: string, squads: number, tip: string) => button(label, this.act((_, w) => void (trenchLine.textContent = devTrench(w, squads))), tip);
    // The mobile command post (SPEC §7.9): the battle's own (or a bare one) parked in view, or every parked one set running.
    const postLine = h('span', { class: 'hint' });
    const post = (order: Parameters<typeof devMobilePost>[1], tip: string) => button(order, this.act((_, w) => void (postLine.textContent = devMobilePost(w, order))), tip);
    // The APC (SPEC §7.10): one put down on its run or at its drop point, with the load written (blank: drawn).
    const apcLine = h('span', { class: 'hint' });
    const apcLoad = h('input', { type: 'text', placeholder: 'sappers,infantry/jumpTroops', size: '24' });
    const apc = (how: Parameters<typeof devApc>[1], tip: string) =>
      button(
        how,
        this.act((_, w) => {
          const load = parseApcLoad(apcLoad.value);
          apcLine.textContent = apcLoad.value.trim() && !load ? 'Load not understood (teams inside, then /riders)' : devApc(w, how, load);
        }),
        tip,
      );
    const wallLine = h('span', { class: 'hint' });
    const spanLine = h('span', { class: 'hint' });
    const dropSpan = (where: Parameters<typeof devDropSpan>[1]) => this.act((_, w) => void (spanLine.textContent = devDropSpan(w, where)));
    const monolith = (order: Parameters<typeof devMonolith>[1], done: string) => this.act((_, w) => void (result.textContent = devMonolith(w, order) ? done : 'no live Monolith (mode Pursuit)'));
    threat.addEventListener('change', this.act((_, w) => void (Number.isFinite(Number(threat.value)) && (w.threat = Number(threat.value)))));
    pace.addEventListener('change', this.act((_, w) => void (Number(pace.value) > 0 && (w.encounter.alert.pace = Number(pace.value)))));
    this.syncs.push(() => {
      const w = this.world;
      if (!w) return;
      if (document.activeElement !== threat) threat.value = String(w.threat);
      if (document.activeElement !== pace) pace.value = String(w.encounter.alert.pace);
    });
    return section(
      'Enemies',
      true,
      this.battleFields(
        row(unit),
        row(
          count,
          gen,
          side,
          button(
            'Spawn',
            this.act((_, w) => {
              let n = 0;
              for (let i = 0; i < Number(count.value); i++) if (devSpawn(w, unit.value as EnemyId, side.value as DevSide, Number(gen.value) as Gen)) n++;
              result.textContent = n > 0 ? `spawned ${n}` : ENEMIES[unit.value as EnemyId].spawn === 'water' ? 'no water in view for it' : 'no ground for it';
            }),
            'At the generation picked. near = on screen ahead; auto = the way the alert clock sends it; or from one side, off screen',
          ),
          result,
        ),
        row(button('Kill all', this.act((_, w) => void (result.textContent = `killed ${devKillAll(w)}`))), button('Alert wave now', this.act((_, w) => devWave(w)))),
        row(
          'Missiles',
          salvo,
          salvoSide,
          button('Fire at hull', this.act((_, w) => void (result.textContent = `${devMissileSalvo(w, Number(salvo.value), salvoSide.value as WaveSide)} missiles`)), 'An enemy missile salvo homing on the hull, from that side'),
        ),
        row(
          'Sappers',
          sapState,
          sapPart,
          button(
            'Put on',
            this.act((_, w) => void (result.textContent = devSappers(w, sapState.value as SapperSetup['state'], sapPart.value || undefined))),
            "climb: at the hull's right side (it falls off above the boarding speed unless enemies are frozen); aboard: on deck, crossing to the part; set: the charge set on it, its fuse running (their pick: the main gun); laid: a charge on the hull's line ahead (the part is ignored)",
          ),
        ),
        row(
          'Jump troops',
          jump('leap', 'Let every hold go: they leapfrog as in play (a pair added beside the hull if none is alive)'),
          jump('air', 'One of each pair held at the top of a leap, riding beside the hull; the other held on the ground'),
          jump('ground', 'Every soldier held on the ground (one in the air comes down where it is); they still turn and fire'),
          jumpLine,
        ),
        row(
          'Radar',
          radar('battery', "A field battery 100 off the hull's line ahead, and a radar beside it (each press adds one)"),
          radar('launcher', "A missile launcher 100 off the hull's line ahead, and a radar beside it (each press adds one)"),
          radar('none', "A radar alone 130 off the hull's line ahead, where it has a view of the hull (each press adds one)"),
          radarLine,
        ),
        row(
          'Scrambler',
          button('put down', this.act((_, w) => void (scramblerSaid.textContent = devScrambler(w))), `A scrambler 130 off the hull's line ahead, where it has a view of the hull: it takes its lock for ${ENEMIES.scrambler.scrambler!.warning} s, then switches surge and brake, left and right, while it holds it (each press adds one)`),
          scramblerSaid,
          scramblerLine,
        ),
        row(
          'Laser tower',
          laser('near', "A heavy laser tower in view ahead, 70 off the hull's line, laying its lane at once (each press adds one)"),
          laser('far', 'A heavy laser tower 800 ahead, past the frame: its lane on screen and its edge arrow (each press adds one)'),
          laserLine,
        ),
        row(
          'Regiment',
          regiment('near', "An infantry regiment's line across the field 150 ahead of the hull, in view, coming into reach (each press adds one)"),
          regiment('post', "An infantry regiment's line just past the frame's leading edge, where a post's units come on (each press adds one)"),
          regimentLine,
        ),
        row(
          'Trench',
          trench('empty', 0, "A trench across the field just past the frame's leading edge, with no one in it (each press digs one)"),
          trench('squads', TUNING.TRENCH.squads.lever, `A trench across the field just past the frame's leading edge, with ${TUNING.TRENCH.squads.lever} infantry squads in it, hidden until the sensors reach them (each press digs one)`),
          trenchLine,
        ),
        row(
          'Command jeep',
          jeep('guns', 'A command jeep in view ahead, behind a gun emplacement, a light tank, and an infantry squad off the hull\'s line: they reload a quarter faster within its reach (each press adds one)'),
          jeep('regiment', "A command jeep behind an infantry regiment's line 150 ahead of the hull (each press adds one)"),
          jeep('alone', 'A command jeep alone, ahead and off the hull\'s line (each press adds one)'),
          jeepLine,
        ),
        row('Brake chaser', chaser('siegeTank', 'siege'), chaser('twinSiegeTank', 'twin'), chaser('barrageTank', 'barrage'), chaserLine),
        row(
          'Mobile post',
          post('here', "The battle's mobile command post, still to be placed, parked in view ahead (in another battle, a bare one that is no objective)"),
          post('run', 'Every parked mobile command post pulls out and runs, as when the hull comes'),
          postLine,
        ),
        row(
          'APC',
          apcLoad,
          apc('run', "An APC in view near the frame's leading edge, off the hull's line, making for its drop point as in play (each press adds one)"),
          apc('drop', 'An APC at its drop point ahead of the hull and off its line, stopping to unload at once (each press adds one)'),
          apcLine,
        ),
        row(freeze.el, stop.el),
        row('Threat', threat, 'Alert pace', pace),
        row(
          'Monolith',
          button('Bring up', monolith('up', 'prow on the machine'), "A Pursuit's Monolith: its prow onto the machine's rear (caught)"),
          button('Push back', monolith('back', "out at the lead's ceiling"), "Out to the lead's ceiling"),
          button('Volley', monolith('volley', 'its batteries fire'), 'Its batteries mark the ground and fire now (once the prow is off the machine)'),
          button('Rocket', monolith('rocket', 'its heavy rocket is away'), 'Its heavy rocket launches now, its mark on the ground (once the prow is off the machine and no volley is falling)'),
          button('Bays', monolith('bays', 'its bays open'), 'Its bays open and a unit rolls out of each mouth'),
          button('Kill', monolith('kill', 'it destroys itself'), 'It destroys itself, as if its command post had fallen'),
        ),
        row(
          'Wall',
          button('Break a lamp', this.act((_, w) => void (wallLine.textContent = devBreakWall(w, lampedSpots(w)))), "A Breach wall's position that carries a searchlight, the standing one nearest the hull, destroyed as if shot (counted as a target taken): its searchlight goes out, and the positions beside it stand"),
          wallLine,
        ),
        row(
          'Bridge',
          button('Drop ahead', dropSpan('ahead'), "The nearest standing road bridge ahead of the hull's middle (girder or light, within 1200), over a river or a city's rail cutting, or a city's overpass across the boulevard, falls as if shot out. Into water, its wreckage blocks every boat until it is well behind the view, and a boat under it is lost; onto a dry bed, ice, a cutting's floor, or the boulevard (what was under an overpass lost with it), it lies there, and the line says which"),
          button('Drop behind', dropSpan('behind'), "The nearest standing road bridge behind the hull's middle, the same: boats following are held at the wreckage, and go on after the hull once it is well behind the view"),
          spanLine,
        ),
      ),
    );
  }

  private weatherSection(): HTMLElement {
    const buttons = (['clear', 'night', 'storm', 'thunderstorm'] as const).map((id) =>
      button(id, this.act((d) => d.setCondition(id === 'clear' ? null : (id as ConditionId)))),
    );
    this.syncs.push(() => {
      const id = this.world?.condition?.id ?? 'clear';
      buttons.forEach((btn) => btn.classList.toggle('on', btn.textContent === id));
    });
    // A storm's squalls and lightning on the sim's own schedule and lightning (`devSquall`, `devStrike`), to see its light come and go.
    const said = h('span', { class: 'hint' });
    const storm = (label: string, set: (w: World) => string, tip: string) => button(label, this.act((_, w) => void (said.textContent = set(w))), tip);
    return section(
      'Weather (live)',
      true,
      this.battleFields(
        row(...buttons),
        row(
          'Storm',
          storm('Squall in', (w) => devSquall(w, 'in'), 'A squall blows in now, building on its own ramp from where the storm stands and holding about 10 s (a storm or a thunderstorm only)'),
          storm('Squall out', (w) => devSquall(w, 'out'), 'The squall blowing dies away now on its own ramp, from where it stands'),
          storm('Strike ahead', (w) => devStrike(w, 'ahead'), "Lightning marks the ground 120 ahead of where the hull will be, on its line, and lands 2 s later as any strike does (a thunderstorm only)"),
          storm('Strike hull', (w) => devStrike(w, 'hull'), 'Lightning marks the hull where it will be, and lands on it 2 s later (a thunderstorm only)'),
          said,
        ),
        h(
          'div',
          { class: 'hint' },
          "With the light worked a storm is overcast: the sun fades and shadows go faint and short as a squall blows in, and come back as it dies (LIGHT.storm: calm is between squalls, squall its height; sun, open, least, high, tint; ease, how long switching the weather here takes to reach the storm's light). The haze over it is LIGHT.storm.haze (1: as before the light; lower it in Tweaks to thin it). A strike is a light where it lands, throwing shadows, and no white sheet is drawn (LIGHT.strike: strength, reach, z, colour, its flicker, and leap, the light along each leg it leaps); at off the sheet is back. ?squall=now opens a storm battle in a squall.",
        ),
        h('div', { class: 'hint' }, 'Terrain, biome, mode, and doctrine need a new battle: see below.'),
      ),
    );
  }

  /** The light's levers (SPEC §11.5): its quality (full, low, off, live), the time of day, the look, eight test lights, a lever for each kind of lamp (the hull's spotlights, the enemy's headlights, the traffic's, the streetlights: as the battle has it, on, or off), a shell's blast ahead to fell a lamp post, something set burning ahead to see fire and plasma as lights, thick smoke laid ahead to see its shade and how it takes the light, and the hull's lasers and an EMP pulse for their light. Its numbers are the Tweaks' `LIGHT` table. */
  private lightSection(): HTMLElement {
    // The quality, live, all three: off puts the pictures lit once in the battle's textures and stops working the light; full or
    // low from off brings it back (making its layer, on a page that began at off). Without WebGL2 the page stays at off.
    let refused = false;
    const qualities = QUALITIES.map((q) =>
      button(q, () => {
        if (q === lightQuality()) return;
        refused = setLightQuality(q, this.game.textures) !== q;
        this.tick();
      }),
    );
    // How often the light is worked and shown (render/light/rate.ts), live: the next frame is worked and shown at once, then goes on at the new rate.
    // By itself: as the page chose (every or late, by the hand-over's time), or timed afresh where it has not chosen yet.
    const RATE_TIPS = {
      every: 'The light worked and its picture shown every frame',
      late: "The light worked every frame, but the picture shown is the one worked the frame before, laid on the ground it was worked for (in Firefox the hand-over then doesn't wait for the graphics card)",
      half: 'The light worked and shown every other frame; between, the picture stays where it lies',
    } as const;
    const rates = [null, ...LIGHT_RATES].map((r) => {
      const btn = button(
        r ?? 'by itself',
        () => {
          setLightRate(r);
          this.tick();
        },
        r ? RATE_TIPS[r] : `As the page chose with no ?lightrate: late where handing the light's picture to the game's took over LIGHT.slowHandOver ms (the middle of a battle's first frames timed), else every`,
      );
      btn.dataset.rate = r ?? '';
      return btn;
    });
    const times = (Object.keys(TUNING.LIGHT.sun) as TimeOfDay[]).map((time) => button(time, this.act((d) => d.light && (d.light.time = time))));
    const looks = LIGHT_LOOKS.map((look) => button(look, this.act((d) => d.light && (d.light.look = look))));
    const tests = checkbox('Eight test lights', (on) => this.act((d) => d.light && (d.light.tests = on))());
    // A lever for each kind of lamp (`LAMP_KINDS`): as the battle has it (by night), on whatever the time and weather, or off; live, through the light's fade.
    const LEVERS: readonly [LampLever, string][] = [['battle', 'as battle'], ['on', 'on'], ['off', 'off']];
    const lamps = (Object.keys(LAMP_KINDS) as LampKind[]).map((kind) => ({
      kind,
      buttons: LEVERS.map(([lever, label]) => {
        const btn = button(label, this.act((d) => d.light && (d.light.lamps.levers[kind] = lever)));
        btn.dataset.lever = lever;
        return btn;
      }),
    }));
    // What burns as light: a fire, a burning wreck, and a plasma pool set ahead of the hull (`?fire=`), as the sim would.
    const fireLine = h('span', { class: 'hint' });
    const alight = (label: string, set: (w: World) => string, tip: string, line = fireLine) => button(label, this.act((_, w) => void (line.textContent = set(w))), tip);
    // The battle's own lights the console has no other lever for: a beam from the hull and an EMP pulse.
    const shineLine = h('span', { class: 'hint' });
    // A blast at a place, to fell a lamp post without a fight.
    const streetLine = h('span', { class: 'hint' });
    const state = h('div', { class: 'hint' });
    this.syncs.push(() => {
      const light = this.battle()?.light;
      qualities.forEach((btn) => btn.classList.toggle('on', btn.textContent === lightQuality()));
      const source = rateSource();
      rates.forEach((btn) => btn.classList.toggle('on', btn.dataset.rate === (source.by === 'lever' || source.by === 'address' ? source.rate : '')));
      times.forEach((btn) => btn.classList.toggle('on', btn.textContent === light?.time));
      looks.forEach((btn) => btn.classList.toggle('on', btn.textContent === light?.look));
      if (light) tests.box.checked = light.tests;
      for (const { kind, buttons } of lamps) buttons.forEach((btn) => btn.classList.toggle('on', !!light && btn.dataset.lever === (light.lamps.levers[kind] ?? 'battle')));
      const start = lightStart();
      const took = handOverTime();
      const rated = ` ${rateLine(source, TUNING.LIGHT.slowHandOver)}${
        lightQuality() !== 'off'
          ? ` The hand-over now: ${took === null ? 'not timed yet' : `${took.toFixed(2)} ms`} (the middle of the last ${HANDOVERS}; by night with the pools laid in, where the wait falls). ?lightrate=every, late, or half asks for one; ?lightratecheck=slow or fast pretends the timing.`
          : ' Not in force at off: no light is worked.'
      }`;
      state.textContent = `${lightQuality() !== 'off'
        ? `Full, low, and off change at once (low: no more than ${TUNING.LIGHT.lowCasters} lights throw shadows, for ${TUNING.LIGHT.casters}; off: no light worked, every picture lit once by a fixed light from the upper left, the veil, the haze, and the lightning's white sheet as before the light). The sun's arc (how high it stands at noon, and how far along it each time of day is), what each of the battle's lights adds of its own colour, the spotlights' and the headlights' reach, spread, strength, and colour (lamps, headlights), what burns (fire and plasma: how many lights at most, how they gather, their strength, reach, colour, and breath), the beams' light by kind (beams), the reactor's glow (reactor), the EMP's (emp), the detonation's and its white sheet (detonation), the flames on damaged vehicles, the hull, a flamethrower's stream, and the Monolith's wreck (flames), the fade's length and the places kept for flashes (fade), steps, shadow, and the least light are LIGHT in Tweaks below: they show as you change them. Soft is the game's look; stepped and smooth are for comparison.`
        : !lightPilot()?.layer && (this.setup.quality !== 'off' || refused)
          ? 'Off: this browser has no WebGL2, so the light cannot be worked. Every picture is lit once by a fixed light from the upper left.'
          : `Off${offBy() ? ' by itself at the start (below; the title said why)' : ''}: no light worked a frame; every picture lit once by a fixed light from the upper left (LIGHT.once in Tweaks, for what is lit after a change), the veil, the haze, and the white sheet as before the light. Full or low bring the light back at once.`}${start ? ` ${startLine(start)} Its limit is LIGHT.tooSlow in Tweaks; ?lightcheck=software, slow, or nowebgl2 pretends each cause.` : ''}${rated}`;
    });
    return section(
      'Light (live)',
      true,
      this.battleFields(
        row('Quality', ...qualities),
        row('Rate', ...rates),
        row('Time of day', ...times),
        row('Look', ...looks),
        row(tests.el, 'round the hull, each throwing shadows'),
        ...lamps.map(({ kind, buttons }) => row(LAMP_KINDS[kind], ...buttons)),
        h('div', { class: 'hint' }, "Lamps: as battle lights each kind by night only (a night battle, ?sun=night, or Time of day night above), never in a storm by day; on lights it whatever the time or weather, off puts it out by night. A lamp the Monolith's body covers is out. ?lamps=traffic:on,street:off,building:off,search:on sets them from the start. Their numbers are LIGHT.lamps, headlights, traffic (how many cars at most are lit, the nearest the hull first), street (the streetlights: their colour, strength, reach, and what they add; sick, the wasteland's flickering few, and flicker, how they flicker; full, how many nearest the hull are full lights that throw shadows, the rest cheap pools; fall, how fast a felled lamp goes out), and building (the lit buildings: share, how many of those that could be lit are; wall (a window's or a door's), yard, roof, and lantern, each pool's colour, strength, reach, and what it adds; pace, lit, and most, a long wall's windows; extra, the big ones' yard lamps and roof lights; fall, how fast a hurt building goes out; all but fall are read as a building comes onto the field, so a change shows on ground still to come, or in a new battle), and search (the searchlights: their colour and what they add; lag, how far behind the hull a held beam aims; turn, swing, and ease, how fast a beam turns; lose, how much further than it finds the hull a beam holds it; wander, how fast and how long they rest as they search; mono, the Monolith's three, and wall, a Breach wall's: where each stands, its reach, find (how near the hull must come to be found), width, and strength, and the Monolith's fall, how fast they go out when it dies) in Tweaks. Lit buildings: Fire ahead below sets a house alight, and its lights go out as it catches; the hull driving into one, or a fight, puts out what it hurts. Searchlights: the Monolith's three go out over a second when it is dead (Enemies' Monolith Kill); a Breach wall's goes out with its position (Enemies' Wall Break a lamp, or shoot it)."),
        row(
          'Street',
          alight('Blast ahead', devBlast, "A shell's blast (the heavy cannon's HE) 100 ahead of the hull on its line, through the sim's own blast: a lamp post it reaches is knocked flat and its light goes out (drive the hull over one to fell it too)", streetLine),
          streetLine,
        ),
        row(
          'Alight',
          alight('Fire ahead', devFire, 'What burns round the house, wood, or hedge nearest a point 150 ahead of the hull catches, and other ground there burns a few seconds (each press sets more)'),
          alight('Burning wreck', devWreck, 'A light tank brewed up on open ground ahead, off the hull\'s line: its wreck burns 7 s (each press adds one)'),
          alight('Plasma pool', devPlasma, "The plasma thrower's pool on the hull's line 80 ahead, burning 3 s: the hull drives into it (each press adds one)"),
          alight('Smoke ahead', devSmoke, "Thick smoke over 5 by 5 tiles on the hull's line 150 ahead, hanging 12 s with nothing burning under it: it hides what stands in it, as smoke does (each press tops it up)"),
          fireLine,
        ),
        row(
          'Shine',
          alight('Lasers once', devLasers, "Every working laser fitted fires one shot where its mount points (no power or reload spent): a beam's light; with none fitted, says so", shineLine),
          alight('EMP pulse', devEmp, "An EMP pulse from the emitter, or from the hull's middle without one, whatever the loadout: its light rolls out with the ring (it stuns and kills mines as in play)", shineLine),
          shineLine,
        ),
        h('div', { class: 'hint' }, "The other new lights have levers already: the detonation is Behemoth's Reactor critical (or Immobilize, then the self-destruct key); an enemy's beam is Enemies' Laser tower, and a spider walker's point defence a spawned spider walker; the reactor's glow follows its charge (Rearm fills it), its damage (Damage on reactor), and its fuse."),
        h(
          'div',
          { class: 'hint' },
          "By night the dark is the moon and what is alight: LIGHT.veil is 0, so the old veil is not drawn; raise it in Tweaks and the veil comes back over the moonlight at that strength, with its pool of sight and its holes. The night's numbers: the moon (sun.night), the night's least light (nightLeast), the light on a unit given away by firing (exposed), and how long a unit the dark hid takes to come up into sight and go out of it (reveal). Smoke's: smoke.shade (how much light thick smoke takes off the ground under it by day), smoke.wisp and smoke.thick (how thin smoke gives none, and from how thick it gives all), smoke.lean (how far its shade falls away from the sun), and smoke.night (its grey by night).",
        ),
        state,
      ),
    );
  }

  /** The mission builder (every URL param, `builder.ts`), made the first time it's opened. */
  private openBuilder(): void {
    this.builder ??= new MissionBuilder();
    this.builder.toggle(true);
  }

  /** New battles: the mission builder, a relaunch, and the title. */
  private missionSection(): HTMLElement {
    const title = () => {
      const keep = new URLSearchParams(window.location.search).has('dev') ? '?dev' : '';
      window.location.href = `${window.location.pathname}${keep}`;
    };
    return section(
      'Mission',
      true,
      h('div', { class: 'hint' }, 'Set up any run, battle, loadout, weather, music, and dev switch, then launch it. Every URL param is in it.'),
      row(button('Mission builder… (Shift+\\)', () => this.openBuilder()), button('Relaunch', () => window.location.reload(), 'Reload this page: the same scenario'), button('Title (clear all)', title)),
    );
  }

  private tweakSection(): HTMLElement {
    const names = [...Object.keys(this.tweaks.tables), LIVE_CHASSIS];
    const table = select(names, 'MOVEMENT');
    const filter = h('input', { type: 'text', placeholder: 'filter paths (e.g. hp, lightTank.)' });
    const onlyChanged = checkbox('changed only', () => render());
    const list = h('div', { class: 'tweaks' });
    const info = h('span', { class: 'hint' });

    const storeFor = (name: string) => (name === LIVE_CHASSIS ? this.liveChassis : this.tweaks);
    const render = () => {
      const name = table.value;
      const store = storeFor(name);
      const changedCount = this.tweaks.count();
      info.textContent = `${changedCount} saved tweak${changedCount === 1 ? '' : 's'}`;
      this.updateTab();
      if (!store) {
        list.replaceChildren(h('div', { class: 'hint' }, 'Start a battle to edit its chassis.'));
        return;
      }
      const q = filter.value.trim().toLowerCase();
      const changed = new Set(store.changed(name));
      const rows = leaves(store.tables[name]!).filter((l) => (!q || l.path.toLowerCase().includes(q)) && (!onlyChanged.box.checked || changed.has(l.path)));
      const shown = rows.slice(0, 400);
      list.replaceChildren(
        ...shown.map((l) => tweakRow(store, name, l.path, l.value, changed.has(l.path), render)),
        ...(rows.length > shown.length ? [h('div', { class: 'hint' }, `…${rows.length - shown.length} more: filter to narrow`)] : []),
        ...(rows.length === 0 ? [h('div', { class: 'hint' }, 'Nothing matches.')] : []),
      );
    };
    this.refreshTweaks = render;
    table.addEventListener('change', render);
    filter.addEventListener('input', render);
    render();
    return section(
      'Tweaks (tuning and content)',
      false,
      h('div', { class: 'hint' }, 'Live edits, kept across reloads until reset (the DEV tab counts them). The battle chassis edits last for this battle only. A few values are read once at load and need a reload.'),
      row(table),
      row(filter),
      row(
        onlyChanged.el,
        button('Reset table', () => (storeFor(table.value)?.reset(table.value), render())),
        button('Reset all', () => (this.tweaks.reset(), render())),
        info,
      ),
      list,
    );
  }
}

function tweakRow(store: TweakStore, table: string, path: string, value: TweakValue, changed: boolean, rerender: () => void): HTMLElement {
  const def = store.defaultOf(table, path);
  const title = `${table}.${path}  (default ${def})`;
  const input =
    typeof value === 'boolean'
      ? h('input', { type: 'checkbox', checked: value, onchange: (e) => (store.set(table, path, (e.target as HTMLInputElement).checked), rerender()) })
      : h('input', {
          type: 'number',
          value,
          step: stepFor(value),
          onchange: (e) => {
            const v = Number((e.target as HTMLInputElement).value);
            if (Number.isFinite(v)) store.set(table, path, v);
            rerender();
          },
        });
  return h('div', { class: changed ? 'tweak changed' : 'tweak', title }, h('span', {}, path), input);
}

/** A spinner step that suits the number's size. */
function stepFor(v: number): number {
  const a = Math.abs(v);
  if (a === 0) return 0.1;
  if (Number.isInteger(v) && a >= 1) return a >= 100 ? 10 : 1;
  return a >= 1 ? 0.1 : a >= 0.1 ? 0.01 : 0.001;
}

function safeStorage(): Storage | null {
  try {
    return window.localStorage;
  } catch {
    return null;
  }
}
