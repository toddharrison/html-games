// The browser app: screens, the loop, input, saves, and the run. URL parameters (SPEC 11.5):
//   ?seed=...       start straight into that valley (candidate 0 unless ?candidate=N)
//   ?debug=1        the debug overlay; backquote hides and shows it
//   ?ff=HH:MM       with debug, fast-forward (by running ticks, never skipping) to that time
//   ?at=X,Y         with debug, start at that tile (a logged teleport, so replays still hold)
//   ?check=1        the golden replay check page (platform/check.ts)

import { DAY, HOUR, MIN, SCREEN_H, SCREEN_W, TILE } from '../content/balance.ts';
import { TEXT } from '../content/text.ts';
import { Renderer } from '../render/renderer.ts';
import { availableActions, itemActions } from '../sim/actions.ts';
import { itemName } from '../sim/food.ts';
import { candidate, type Protagonist } from '../sim/protagonist.ts';
import { DEFAULT_SEED } from '../sim/newGame.ts';
import { decodeRun } from '../sim/runCode.ts';
import type { GameState, SimEvent, RunOptions, StoreKind } from '../sim/state.ts';
import { clock } from '../sim/time.ts';
import { runTo, stateHash, valley } from '../tools/runner.ts';
import { restOptions } from '../ui/actionsUi.ts';
import type { Beside, SortMove } from '../ui/pack.ts';
import { canReachStore } from '../sim/stores.ts';
import { canLetGo, count, stashAt } from '../sim/inventory.ts';
import { shelterAt } from '../sim/surroundings.ts';
import { skyNow } from '../sim/weather.ts';
import { insightText } from '../ui/insight.ts';
import { notePage, type Note } from '../ui/note.ts';
import { wakingPage } from '../ui/waking.ts';
import { wakingPages, type WakingPage } from '../content/waking.ts';
import { who as whoOf } from '../content/messages.ts';
import type { MakeEntry } from '../sim/craft.ts';
import { fireSiteProblem } from '../sim/fire.ts';
import { buildDef, buildSiteProblem } from '../sim/craft.ts';
import { standFor } from '../sim/reach.ts';
import { idx, inBounds } from '../sim/world.ts';
import { canEnter } from '../sim/step.ts';
import { DX4, DY4 } from '../sim/worldgen/grid.ts';
import { interestingPlaces } from '../tools/places.ts';
import { DebugPanel } from '../ui/debug.ts';
import { h, settings } from '../ui/dom.ts';
import { Hud } from '../ui/hud.ts';
import { journal, JOURNAL_TABS, type JournalTab } from '../ui/journal.ts';
import { MapScreen } from '../ui/mapScreen.ts';
import { lookAt, lookHint, offered, type Look } from '../ui/look.ts';
import type { Reach } from '../sim/reach.ts';
import { ListMenu } from '../ui/menu.ts';
import { selectScreen } from '../ui/select.ts';
import { summaryScreen } from '../ui/summary.ts';
import { randomSeed, titleScreen } from '../ui/title.ts';
import { loadPrefs, settingsScreen, type Prefs } from '../ui/settings.ts';
import { Captions } from '../ui/captions.ts';
import { hear, type Hearing } from '../sim/hearing.ts';
import { installListenHook } from './listenHook.ts';
import { Sound } from './audio.ts';
import { Input, type Action } from './input.ts';
import { download, parseReplay, toReplay } from './replay.ts';
import { deleteRun, loadRun, migrate, parseSave, restore, saveRun, toRecord, type SaveRecord } from './saves.ts';
import { Loop, Session } from './session.ts';

type Modal = 'title' | 'loading' | 'select' | 'map' | 'pause' | 'menu' | 'journal' | 'summary' | 'settings' | 'note' | 'waking' | null;

/**
 * A note can't be closed this soon after it shows (ms), so a key or click already on its way doesn't skip it
 * unread (2026-11-29, the user: "have a minimum display time so if i was clicking at the same time the click
 * is cancelled and i still see the notification"; was 400). Its "click to carry on" line fades in as this
 * ends (`.paper-note .keys` in the stylesheet: keep the two together).
 */
const NOTE_GUARD = 900;

/** The notebook's tabs that a key opens straight to; J opens the last of the others that was read. */
const KEY_TAB: Partial<Record<Action, JournalTab>> = { inventory: 'pack', craft: 'make', map: 'map' };

/** The most device pixels the canvas draws to a game pixel: past it, a high-density screen gets the window's own scale (a 4K canvas costs too much a frame). */
const MAX_DEVICE_SCALE = 8;

/** Game minutes pass this many times faster while the survivor sleeps (SPEC 5.1: by running ticks). */
const SLEEP_SPEED = 180;
/** Game minutes pass this many times faster while the survivor is busy with a task (SPEC 5.1). */
const TASK_SPEED = 16;
/** Events that drop a fast-forwarded task back to normal speed for the rest of it: the player should see them. */
const STEADY_ON = new Set<SimEvent['type']>(['animal', 'storm', 'slide', 'aircraft', 'sick', 'weather', 'lightning', 'notice', 'over']);

/** The tile the survivor faces. */
const faced = (st: GameState) => ({ x: st.player.x + DX4[st.player.facing]!, y: st.player.y + DY4[st.player.facing]! });

export class App {
  private readonly stage = h('div', { class: 'stage' });
  /** The left button held down on the scene: the tile it last sent the walk to, and when. */
  private held: { x: number; y: number; at: number } | null = null;
  private readonly canvas = h('canvas', { width: SCREEN_W, height: SCREEN_H, class: 'view' });
  private readonly overlay = h('div', { class: 'overlay' });
  private readonly renderer = new Renderer(this.canvas);
  private readonly hud = new Hud();
  private readonly map = new MapScreen();
  private readonly debug: DebugPanel | null;
  private readonly input: Input;
  private readonly loop: Loop;
  private readonly params: URLSearchParams;
  private session: Session | null = null;
  private modal: Modal = null;
  private menu: ListMenu | null = null;
  /** The notebook's page showing (or last shown). */
  private journalTab: JournalTab = 'log';
  /** The last page read that no key of its own opens: where J opens the notebook. */
  private readTab: JournalTab = 'log';
  /** The store being gone through (a pile, the woodpile, the cache), its page up or waiting behind a note. */
  private sorting: { store: StoreKind; tile: number } | null = null;
  /** The kid has settled in a shelter or on a bed (`rest` event): the rest menu, up or waiting behind a note. */
  private resting: string | null = null;
  /** Where Esc (or a click outside) on the menu showing goes back to, if not to play. */
  private menuBack: (() => void) | null = null;
  private speed = 1;
  /** Something happened during the current task, so it runs at normal speed until it ends. */
  private steadied = false;
  /** Choosing where to lay a fire (from the Make page): the tile under the mouse shows a preview. */
  private placing: MakeEntry | null = null;
  /** The Make page's entries, for its number keys (empty on any other page). */
  private makeEntries: MakeEntry[] = [];
  private scale = 1;
  /** The valley behind the title, kept to draw again when a resize clears the canvas. */
  private backdrop: GameState | null = null;
  private hover: { x: number; y: number } | null = null;
  /** The mouse in stage pixels, for the label beside it. */
  private mouse: { x: number; y: number } | null = null;
  private readonly tip = h('div', { class: 'tip', hidden: true }, h('div', { class: 'name' }), h('div', { class: 'do' }));
  private look: Look | null = null;
  private lookKey = '';
  private camera = { x: 0, y: 0 };
  private taskLabel = '';
  private overShown = false;
  /** Thoughts and insights waiting to be shown as notes, each pausing the game (SPEC 12.2). */
  private notes: Note[] = [];
  private noteAt = 0;
  /** The opening scene's pages still to read (a new run only). */
  private waking: WakingPage[] = [];
  readonly sound = new Sound();

  constructor(root: HTMLElement, params: URLSearchParams) {
    this.params = params;
    this.debug = params.get('debug') === '1' ? this.makeDebug() : null;
    this.input = new Input(
      (c) => this.session?.queue(c),
      (a) => this.onAction(a),
    );
    this.loop = new Loop(
      () => this.onTick(),
      (alpha, now) => this.onFrame(alpha, now),
    );
    // The slip in the corner opens the "How I feel" page, when nothing else is up.
    this.hud.onSlip = (idle) => {
      if (!this.session || this.modal !== null) return;
      // The notebook mark opens the journal where it was left; the slip of needs, at "How I feel".
      this.openJournal(idle ? this.readTab : 'body');
    };
    this.stage.append(this.canvas, this.hud.el, this.captions.el, this.tip, this.overlay);
    root.append(this.stage);
    if (this.debug) root.append(this.debug.el);
    addEventListener('resize', () => this.fit());
    document.addEventListener('visibilitychange', () => {
      if (document.hidden) this.autosave();
    });
    this.canvas.addEventListener('mousemove', (e) => {
      this.pointAt(e);
      this.followHeld();
    });
    this.canvas.addEventListener('mouseleave', () => {
      this.hover = null;
      this.mouse = null;
      this.held = null;
    });
    // Holding the left button down keeps the walk heading for the mouse, wherever it's moved.
    addEventListener('mouseup', (e) => {
      if (e.button === 0) this.held = null;
    });
    // The mouse (SPEC 12.4): a left click walks there; a right click does what there is to do there, asking
    // first whenever there's more than one thing. On a Mac, Ctrl and a click is a right click, not a walk.
    const mac = /Mac/.test(navigator.platform);
    this.canvas.addEventListener('mousedown', (e) => {
      this.pointAt(e);
      if (e.button === 0 && !(mac && e.ctrlKey)) {
        this.walkClick();
        if (!this.placing && this.hover) this.held = { ...this.hover, at: performance.now() };
      }
    });
    this.canvas.addEventListener('contextmenu', (e) => {
      e.preventDefault();
      this.pointAt(e);
      this.actClick();
    });
    this.overlay.addEventListener('mousedown', (e) => {
      if (this.modal === 'note') this.closeNote();
      else if (this.modal === 'waking') this.nextWaking();
      // A click outside whatever's open closes it (2026-11-29, the user: "clicking off the journal should close the journal too").
      else if (e.target === this.overlay && (this.modal === 'menu' || this.modal === 'journal' || this.modal === 'map' || this.modal === 'pause')) this.onAction('pause');
    });
    this.overlay.addEventListener('contextmenu', (e) => e.preventDefault());
    this.applyPrefs(loadPrefs());
    const wakeSound = () => this.sound.start();
    addEventListener('keydown', wakeSound);
    addEventListener('pointerdown', wakeSound);
    this.fit();
  }

  private applyPrefs(p: Prefs): void {
    this.stage.style.setProperty('--text', String(p.textSize));
    this.renderer.reduceFlashes = p.reduceFlashes;
    this.hints = p.hints;
    this.captions.on = p.captions;
  }

  /** Sound captions (Prefs.captions). */
  private readonly captions = new Captions();
  /** What the kid can hear, worked out a few times a second for the audio and the captions. */
  private heard: { at: number; tick: number; h: Hearing } | null = null;

  /** Show the how-to line under a thought (Prefs.hints). */
  private hints = true;

  /** The settings screen, from the title or the pause menu; `back` returns there. */
  private openSettings(back: () => void): void {
    this.setModal(
      'settings',
      settingsScreen({
        prefs: loadPrefs(),
        volume: this.sound.volume,
        muted: this.sound.muted,
        levels: this.sound.levels,
        apply: (p) => this.applyPrefs(p),
        setVolume: (v) => this.sound.setVolume(v),
        setMuted: (m) => this.sound.setMuted(m),
        setLevel: (part, v) => this.sound.setLevel(part, v),
        rebind: (k) => this.input.rebind(k),
        back,
      }),
    );
  }

  start(): void {
    const seed = this.params.get('seed');
    if (seed) this.begin(seed, candidate(seed, Number(this.params.get('candidate') ?? 0)));
    else this.showTitle();
  }

  /** Scale the logical screen by the largest whole number that fits the window (SPEC 6.1). */
  private fit(): void {
    this.scale = Math.max(1, Math.floor(Math.min(innerWidth / SCREEN_W, innerHeight / SCREEN_H)));
    this.stage.style.width = `${SCREEN_W * this.scale}px`;
    this.stage.style.height = `${SCREEN_H * this.scale}px`;
    this.stage.style.setProperty('--k', String(this.scale));
    // Draw at the screen's own pixels (on a high-density screen too, unless that's a huge canvas), so the
    // camera can move by less than a game pixel and the land glides.
    const dense = this.scale * Math.max(1, Math.round(devicePixelRatio || 1));
    this.renderer.resize(dense <= MAX_DEVICE_SCALE ? dense : this.scale);
    // A new size clears the canvas; in a run the loop draws the next frame, but the title's valley is drawn once.
    if (this.modal === 'title' && this.backdrop) this.renderer.draw(this.backdrop, 0, performance.now());
  }

  private setModal(m: Modal, content?: HTMLElement): void {
    this.modal = m;
    if (m !== 'menu') {
      this.menu = null;
      this.menuBack = null;
    }
    if (m !== 'journal') this.makeEntries = [];
    // Whatever opens takes the mouse: a held walk ends.
    if (m !== null) this.held = null;
    this.overlay.replaceChildren(...(content ? [content] : []));
    this.overlay.classList.toggle('ctx', !!content?.classList.contains('context'));
    this.overlay.classList.toggle('noting', m === 'note');
    this.overlay.classList.toggle('waking', m === 'waking');
    // The dev panel stands aside while the map is up, so the whole map can be clicked.
    this.debug?.el.classList.toggle('aside', m === 'map');
    this.overlay.hidden = !content;
    this.input.playing = m === null;
    if (m !== null) this.input.release();
    this.loop.paused = m !== null || this.speed === 0;
    (this.overlay.querySelector('[autofocus]') as HTMLElement | null)?.focus();
  }

  // ---- Screens before and after a run ----

  private showTitle(): void {
    this.loop.stop();
    this.session = null;
    this.notes = [];
    this.hud.el.hidden = true;
    this.renderer.clear('#14161a');
    // Behind the title, the first valley at dusk.
    setTimeout(() => {
      if (this.modal !== 'title') return;
      const { rules, world } = valley(DEFAULT_SEED);
      const s = new Session(DEFAULT_SEED, candidate(DEFAULT_SEED, 0), world, rules);
      s.state.animals = [];
      for (let n = 0; n < 250 * MIN; n++) s.tick();
      this.renderer.setWorld(world);
      this.backdrop = s.state;
      if (this.modal === 'title') this.renderer.draw(s.state, 0, performance.now());
    }, 50);
    const screen = titleScreen({
      start: (seedOrCode) => {
        const run = decodeRun(seedOrCode);
        if (run) this.begin(run.seed, run.protagonist);
        else this.showSelect(seedOrCode);
      },
      continue: () => this.continueSaved(),
      settings: () => this.openSettings(() => this.showTitle()),
      importSave: (file) =>
        file
          .text()
          .then((t) => this.resume(parseSave(t)))
          .catch((e) => alert(`Could not load that save: ${(e as Error).message}`)),
    });
    this.setModal('title', screen);
    void loadRun().then((r) => {
      if (r && this.modal === 'title') screen.dispatchEvent(new CustomEvent('saved', { detail: r }));
    });
  }

  private showSelect(seed: string): void {
    this.setModal('select', selectScreen(seed, (p) => this.begin(seed, p), () => this.showTitle()));
  }

  private continueSaved(): void {
    void loadRun().then((r) => {
      if (!r) return;
      try {
        this.resume(migrate(r));
      } catch (e) {
        alert((e as Error).message);
      }
    });
  }

  private resume(r: SaveRecord): void {
    this.begin(r.seed, r.state.protagonist, undefined, r);
  }

  /** Build the valley (a moment's work) and start a run in it, or carry on a saved one. */
  private begin(seed: string, who: Protagonist, then?: (s: Session) => void, saved?: SaveRecord): void {
    this.setModal('loading', h('div', { class: 'screen loading' }, h('p', {}, 'Finding the valley…')));
    setTimeout(() => {
      const { rules, world } = valley(seed);
      // A new run takes the options chosen on the title screen (a saved one keeps its own, restored below).
      const s = new Session(seed, who, world, rules, settings.get<RunOptions>('runOptions', {}));
      if (saved) s.state = restore(saved, rules);
      this.session = s;
      // In debug, the running session for scripts that drive the game (renders/kidmap).
      if (this.debug) {
        (window as unknown as { __snowline: Session }).__snowline = s;
        installListenHook(() => this.session);
      }
      this.overShown = false;
      this.notes = [];
      this.sound.newRun();
      this.heard = null;
      this.renderer.setWorld(world);
      then?.(s);
      const at = this.debug ? /^(\d+),(\d+)$/.exec(this.params.get('at') ?? '') : null;
      if (at) s.queue({ c: 'debug-teleport', x: Number(at[1]), y: Number(at[2]) });
      this.fastForward(s);
      this.hud.reset(s.state);
      this.hud.el.hidden = false;
      this.setModal(null);
      this.loop.stop();
      this.loop.start();
      // A new run opens on the kid waking (not when debug starts it somewhere, or at some time, for a script).
      const scripted = this.debug && (this.params.has('ff') || this.params.has('at'));
      if (s.state.tick === 0 && !scripted) this.wakeUp(s.state.protagonist);
    }, 30);
  }

  /** `?ff=HH:MM` (debug only): run ticks until the clock reads that time. */
  private fastForward(s: Session): void {
    const ff = this.debug ? this.params.get('ff') : null;
    const m = ff ? /^(\d{1,2}):(\d{2})$/.exec(ff) : null;
    if (!m) return;
    const target = Number(m[1]) * 60 + Number(m[2]);
    for (let n = 0; n < DAY + HOUR && clock(s.state.tick).minute !== target; n++) s.tick();
  }

  private showSummary(): void {
    const s = this.session!;
    this.setModal(
      'summary',
      summaryScreen(s.state, {
        newValley: () => this.showSelect(randomSeed()),
        again: () => this.begin(s.seed, s.protagonist),
        title: () => this.showTitle(),
      }),
    );
  }

  private autosave(): void {
    const s = this.session;
    if (s && !s.state.over) void saveRun(s.state);
  }

  // ---- The loop ----

  private onTick(): void {
    const s = this.session;
    if (!s || s.state.over) return;
    const events = s.tick();
    if (events.length) this.onEvents(events);
  }

  private onEvents(events: SimEvent[]): void {
    for (const e of events) this.sound.event(e, this.session?.state);
    for (const e of events) {
      if (e.type === 'task-start') this.steadied = false;
      else if (STEADY_ON.has(e.type)) this.steadied = true;
      if (e.type === 'viewpoint') {
        this.hud.say([e.index === 0 ? TEXT.viewpointKnoll : e.index === 1 ? TEXT.viewpointWreck : TEXT.viewpoint]);
      } else if (e.type === 'thought') {
        this.notes.push({ kind: 'thought', text: e.text, hint: this.hints ? e.hint : '' });
        if (e.at) this.renderer.markSeen(e.at.x, e.at.y, performance.now());
      } else if (e.type === 'seen' || e.type === 'notice') {
        // Where the kid saw it: marked on the screen a moment, so the player sees it too.
        this.renderer.markSeen(e.x, e.y, performance.now());
      } else if (e.type === 'discovery' && this.session) {
        const card = insightText(this.session.state, e.key);
        if (card) this.notes.push({ kind: 'insight', ...card });
      } else if (e.type === 'sleep') {
        this.autosave();
      } else if (e.type === 'sort') {
        this.sorting = { store: e.store, tile: e.tile };
      } else if (e.type === 'rest') {
        this.resting = e.place;
      } else if (e.type === 'lightning') {
        this.renderer.lightning(performance.now());
      } else if (e.type === 'over') {
        void deleteRun();
      }
    }
    this.next();
  }

  /**
   * What's waiting to be shown, when nothing is up: the next thought or insight, then the store being gone
   * through, then the rest menu. A note waits for the task in hand to end (2026-11-29, the user: "don't
   * interrupt what i'm doing if i'm crafting, wait till after the action to give inspiration notices").
   */
  private next(): void {
    const s = this.session;
    if (!s || this.modal !== null) return;
    if (this.notes.length) {
      if (!s.state.task) this.showNote();
    } else if (this.sorting) this.openJournal('pack');
    else if (this.resting) this.openRest();
  }

  /** A new run opens on the kid lying by the wreck: what happened, read a page at a time, then they get up. */
  private wakeUp(p: Protagonist): void {
    this.waking = wakingPages(whoOf(p), p.background);
    this.renderer.lying = true;
    this.hud.el.hidden = true;
    this.noteAt = performance.now();
    this.nextWaking(true);
  }

  /** The next page of the opening, or up and into play. */
  private nextWaking(first = false): void {
    if (!first && performance.now() - this.noteAt < NOTE_GUARD) return;
    const page = this.waking.shift();
    if (!page) return this.endWaking();
    this.noteAt = performance.now();
    this.overlay.classList.toggle('dark', page.dark);
    this.setModal('waking', wakingPage(page, this.waking.length === 0));
  }

  private endWaking(): void {
    this.waking = [];
    this.renderer.lying = false;
    this.overlay.classList.remove('dark');
    this.hud.el.hidden = false;
    // Up, and the first thing: the notebook, open at its first page, which says what it's for.
    this.openJournal('log', true);
  }

  /** Pause on the next thought or insight, on a notebook slip. */
  private showNote(): void {
    const n = this.notes.shift();
    if (!n) {
      this.setModal(null);
      return this.next();
    }
    this.noteAt = performance.now();
    this.setModal('note', notePage(n, this.notes.length));
  }

  /** Done reading: the next note, or back to play. */
  private closeNote(): void {
    if (performance.now() - this.noteAt < NOTE_GUARD) return;
    this.showNote();
  }

  private onFrame(alpha: number, now: number): void {
    const s = this.session;
    if (!s) return;
    const st = s.state;
    this.loop.speed = (this.speed || 1) * (st.sleep ? SLEEP_SPEED : st.task && !this.steadied ? TASK_SPEED : 1);
    this.stage.classList.toggle('asleep', !!st.sleep && !st.sleep.awake);
    // A note held back while the kid was busy comes once they're done (or have broken off).
    if (this.notes.length && this.modal === null && !st.task) this.showNote();
    this.updateLook(st);
    const mark = this.look && this.modal === null && this.look.options.length ? { x: this.look.x, y: this.look.y } : null;
    // A note about something seen keeps its mark up while it's read.
    if (this.modal === 'note') this.renderer.holdMarks(now);
    this.camera = this.renderer.draw(st, alpha, now, this.debug && !this.debug.el.hidden ? this.hover : null, this.placing ? null : mark, this.ghost(st));
    this.hud.update(st, this.taskLabel, s.world, shelterAt(st, s.world, st.player.x, st.player.y).rain >= 0.5);
    this.debug?.update(s, this.hover, now, this.heard?.h ?? null);
    if (!this.heard || (now - this.heard.at > 120 && this.heard.tick !== st.tick)) this.heard = { at: now, tick: st.tick, h: hear(st, s.world) };
    const listening = this.modal === null || this.modal === 'menu';
    this.sound.update(listening ? st : null, this.loop.speed, this.heard.h);
    this.captions.update(listening && !st.over && !(st.sleep && !st.sleep.awake) ? this.heard.h : null);
    if (st.over && !this.overShown && this.modal === null) {
      this.overShown = true;
      setTimeout(() => this.showSummary(), 2500);
    }
  }

  // ---- Keys ----

  private onAction(key: Action): void {
    if (key === 'debug') {
      if (this.debug) this.debug.el.hidden = !this.debug.el.hidden;
      return;
    }
    // Space: in play, the pause menu at once (what's in hand waits, unlike Esc, which first stops it); with
    // anything open, the same as Esc: close it, and so unpause.
    if (key === 'togglePause' && this.modal === null && this.session && !this.session.state.over && !this.placing) return this.openPause();
    const a: Action = key === 'togglePause' ? 'pause' : key;
    if (this.modal === 'note') {
      if (a === 'act' || a === 'confirm' || a === 'pause') this.closeNote();
      return;
    }
    if (this.modal === 'waking') {
      if (a === 'pause') this.endWaking();
      else if (a === 'act' || a === 'confirm') this.nextWaking();
      return;
    }
    if (this.modal === 'menu' && this.menu) {
      if (a === 'pause') this.closeMenu();
      else this.menu.key(a);
      return;
    }
    if (this.modal === 'journal') {
      const to = a === 'journal' ? this.readTab : KEY_TAB[a];
      if (a === 'pause') this.closeJournal();
      // A page's own key closes the notebook from that page, and turns to it from any other.
      else if (to) to === this.journalTab ? this.closeJournal() : this.openJournal(to);
      else if (a === 'left' || a === 'right') this.turnPage(a === 'right' ? 1 : -1);
      // Up and down look up and down a page taller than the view (the map).
      else if (a === 'up' || a === 'down') this.overlay.querySelector('.journal .page')?.scrollBy({ top: (a === 'down' ? 1 : -1) * 120, behavior: 'smooth' });
      else if (a.startsWith('slot') && this.journalTab === 'pack') this.openItem(Number(a.slice(4)) - 1, () => this.openJournal());
      else if (a.startsWith('slot') && this.journalTab === 'make') {
        const e = this.makeEntries[Number(a.slice(4)) - 1];
        if (e && (!e.missing || e.where === 'placed')) this.chooseMake(e);
      }
      return;
    }
    if (this.modal === 'map') {
      if (a === 'map' || a === 'pause') this.setModal(null);
      return;
    }
    if (this.modal === 'pause') {
      if (a === 'pause') this.setModal(null);
      return;
    }
    if (this.modal === 'settings') return;
    if (this.modal !== null) return;
    const s = this.session;
    if (!s || s.state.over) return;
    if (s.state.sleep) {
      if (a === 'act' || a === 'confirm' || a === 'pause' || a === 'rest') s.queue({ c: 'wake' });
      return;
    }
    if (this.placing) {
      if (a === 'pause' || a === 'craft') return this.stopPlacing();
      if (a === 'act' || a === 'confirm') {
        const at = faced(s.state);
        return this.place(at.x, at.y);
      }
    }
    switch (a) {
      case 'act':
        return this.openActions();
      case 'inventory':
      case 'craft':
      case 'map':
        return this.openJournal(KEY_TAB[a]);
      case 'journal':
        return this.openJournal(this.readTab);
      case 'rest':
        return this.openRest();
      case 'listen':
        return this.queueAct({ action: 'listen', tile: idx(s.state.player.x, s.state.player.y), label: 'Listening' });
      case 'pause':
        if (s.state.task || s.state.player.route) s.queue({ c: 'cancel' });
        else this.openPause();
        return;
      default:
        if (a.startsWith('slot')) this.openItem(Number(a.slice(4)) - 1);
    }
  }

  /** Esc on a menu: back to where it was opened from (the notebook), or to play. */
  private closeMenu(): void {
    const back = this.menuBack;
    this.setModal(null);
    back?.();
  }

  private openList(title: string, items: { label: string; hint?: string; disabled?: boolean; run: () => void }[], note?: string, at?: { x: number; y: number }, back?: () => void): void {
    this.menu = new ListMenu(
      title,
      items,
      (i) => {
        const it = items[i]!;
        this.setModal(null);
        it.run();
      },
      note ?? 'Number keys, or arrows and Enter · Esc to close',
    );
    // In play, a menu is a slip torn from the kid's notebook.
    this.menu.el.classList.add('slip');
    if (at) {
      // A small menu beside the cursor, kept on the screen.
      const el = this.menu.el;
      el.classList.add('context');
      el.style.left = `${Math.min(at.x + 6, SCREEN_W * this.scale * 0.62)}px`;
      el.style.top = `${Math.min(at.y + 6, SCREEN_H * this.scale * 0.55)}px`;
    }
    this.setModal('menu', this.menu.el);
    this.menuBack = back ?? null;
  }

  private queueAct(o: { action: string; tile: number; label: string }): void {
    this.taskLabel = o.label;
    this.session!.queue({ c: 'act', action: o.action, tile: o.tile });
  }

  // ---- The mouse ----

  private pointAt(e: MouseEvent): void {
    const r = this.canvas.getBoundingClientRect();
    const x = Math.floor(((e.clientX - r.left) / this.scale + this.camera.x) / TILE);
    const y = Math.floor(((e.clientY - r.top) / this.scale + this.camera.y) / TILE);
    this.hover = { x, y };
    const sr = this.stage.getBoundingClientRect();
    this.mouse = { x: e.clientX - sr.left, y: e.clientY - sr.top };
  }

  /** What's under the mouse, worked out again only when the tile or the moment changes. */
  private updateLook(st: GameState): void {
    const s = this.session;
    const hv = this.modal === null && s && !st.over ? this.hover : null;
    const key = hv ? `${hv.x},${hv.y},${st.tick},${st.inventory.length}` : '';
    if (key !== this.lookKey) {
      this.lookKey = key;
      this.look = hv && s ? lookAt(st, s.world, hv.x, hv.y) : null;
      const l = this.look;
      if (this.placing && hv && s) {
        const why = this.placeProblem(hv.x, hv.y);
        this.canvas.dataset.cursor = why ? 'none' : 'hand';
        this.tip.hidden = false;
        (this.tip.firstChild as HTMLElement).textContent = why ? `Not here: ${why}` : this.placing.id === 'fire' ? 'Lay the fire here' : `${this.placing.label} here`;
        (this.tip.lastChild as HTMLElement).textContent = 'click to choose · Esc to stop';
        return;
      }
      // Ground not seen yet can still be walked toward (`walkUnseen`).
      this.canvas.dataset.cursor = l ? l.cursor : hv && inBounds(hv.x, hv.y) ? 'walk' : 'none';
      this.tip.hidden = !l;
      if (l) {
        (this.tip.firstChild as HTMLElement).textContent = l.name;
        (this.tip.lastChild as HTMLElement).textContent = lookHint(l);
      }
    }
    if (this.look && this.mouse) {
      // Beside the cursor, or on its other side near the stage's right or bottom edge, so it stays in view.
      const tw = this.tip.offsetWidth;
      const th = this.tip.offsetHeight;
      const sw = this.stage.clientWidth;
      const sh = this.stage.clientHeight;
      const x = this.mouse.x + 14 + tw > sw - 4 ? this.mouse.x - 8 - tw : this.mouse.x + 14;
      const y = this.mouse.y + 10 + th > sh - 4 ? this.mouse.y - 6 - th : this.mouse.y + 10;
      this.tip.style.left = `${Math.max(4, x)}px`;
      this.tip.style.top = `${Math.max(4, y)}px`;
    }
  }

  private send(l: Look, r: Reach | null): void {
    const s = this.session!;
    const p = s.state.player;
    this.taskLabel = r ? r.label : '';
    const here = l.x === p.x && l.y === p.y;
    if (!r) {
      // Onto the tile, or up to it and facing it if it can't be stood on (a tree, a rock, deep water).
      if (!here) s.queue({ c: 'goto', x: l.x, y: l.y, onto: l.walk, action: null, at: 'front' });
      return;
    }
    s.queue({ c: 'goto', x: l.x, y: l.y, onto: here || !!r.onto, action: r.action, at: r.at });
  }

  /** What's under the mouse now, for a click; null if a click can't do anything just now (a menu up, the run over). */
  private clicked(): Look | null {
    const s = this.session;
    if (!s || this.modal !== null || s.state.over) return null;
    if (s.state.sleep) {
      s.queue({ c: 'wake' });
      return null;
    }
    this.lookKey = '';
    this.updateLook(s.state);
    return this.look;
  }

  /** A left click: walk there, and nothing else (or put down what's being placed). */
  private walkClick(): void {
    if (this.placing && this.session && this.modal === null && !this.session.state.sleep) {
      if (this.hover) this.place(this.hover.x, this.hover.y);
      return;
    }
    const l = this.clicked();
    if (l) return this.send(l, null);
    this.walkUnseen();
  }

  /**
   * A left click on ground not seen yet (in the dark, or beyond sight): head that way all the same, onto
   * it if it can be stood on, else up to it. The route keeps to known ground where it can (`routeCost`).
   */
  private walkUnseen(): void {
    const s = this.session;
    const hv = this.hover;
    if (!s || !hv || this.modal !== null || s.state.over || s.state.sleep || !inBounds(hv.x, hv.y)) return;
    const p = s.state.player;
    if (hv.x === p.x && hv.y === p.y) return;
    this.taskLabel = '';
    s.queue({ c: 'goto', x: hv.x, y: hv.y, onto: canEnter(s.state, s.world, hv.x, hv.y), action: null, at: 'front' });
  }

  /** The left button held down: when the mouse reaches another tile, walk on toward it (a few times a second at most). */
  private followHeld(): void {
    const h = this.held;
    const hv = this.hover;
    if (!h || !hv || (hv.x === h.x && hv.y === h.y)) return;
    const now = performance.now();
    if (now - h.at < 150) return;
    this.held = { ...hv, at: now };
    this.walkClick();
  }

  /**
   * A right click: do what there is to do there. The one thing, if there's only one; otherwise a small menu
   * at the cursor of everything, what can't be done just now greyed out with why (2026-11-29, the user: "it
   * should always prompt for the action to take ... don't require alt click at all"). Something that undoes
   * work (`careful`) is never done without asking.
   */
  private actClick(): void {
    if (this.placing) return;
    const l = this.clicked();
    if (!l) return;
    if (!l.options.length) return this.hud.say(['Nothing to do there.'], 1500);
    if (l.only) return this.send(l, l.only);
    this.openList(
      l.name,
      l.options.map((o) => ({ ...offered(o), run: () => this.send(l, o) })),
      'Click, or a number key · Esc to close',
      this.mouse ?? undefined,
    );
  }

  private openActions(): void {
    const s = this.session!;
    const opts = availableActions(s.state, s.world);
    if (opts.length === 0) {
      this.hud.say(['Nothing to do here.'], 1500);
      return;
    }
    if (opts.length === 1 && !opts[0]!.spent && !opts[0]!.careful) return this.queueAct(opts[0]!);
    this.openList(
      'Do what?',
      opts.map((o) => ({ ...offered(o), run: () => this.queueAct(o) })),
    );
  }

  /** A carried thing's uses, as a menu; `back`, where Esc returns to (the notebook, when opened from it). */
  private openItem(slot: number, back?: () => void): void {
    const s = this.session!;
    const it = s.state.inventory[slot];
    if (!it) return;
    const opts = itemActions(s.state, s.world, slot);
    const rows = opts.map((o) => ({
      label: o.label,
      hint: o.minutes > 2 ? `${o.minutes} min` : '',
      run: () => {
        this.taskLabel = o.label;
        s.queue({ c: 'use', action: o.action, slot });
      },
    }));
    // Some of a stack: the notebook's page of what's carried, at once (from the notebook, its "drop" is right
    // there). It used to kneel a minute first and then open the page, popping up after the menu had gone.
    if (!back && canLetGo(s.state, slot) > 1) rows.push({ label: 'Put some down…', hint: '', run: () => this.openJournal('pack') });
    this.openList(`${itemName(s.state, it)}${it.n > 1 ? ` ×${it.n}` : ''}`, rows, undefined, undefined, back);
  }

  /**
   * What's beside the kid to move things to and from, on the page of what they've got: the store being gone
   * through (a pile faced, the woodpile, the cache) while it can be reached, else the ground at their feet;
   * null while nothing can be moved (a task in hand).
   */
  private beside(): Beside | null {
    const s = this.session!;
    const at = this.sorting;
    const here = idx(s.state.player.x, s.state.player.y);
    if (at && canReachStore(s.state, s.world, at.store, at.tile)) return { ...at, feet: at.store === 'ground' && at.tile === here };
    this.sorting = null;
    return canReachStore(s.state, s.world, 'ground', here) ? { store: 'ground', tile: here, feet: true } : null;
  }

  /**
   * The notebook, at a page (the one last shown, if none is named). Drawn from the state now; a focused
   * button keeps the focus when the page is drawn again after a move.
   */
  private openJournal(tab: JournalTab = this.journalTab, opening = false): void {
    const s = this.session!;
    this.journalTab = tab;
    if (!Object.values(KEY_TAB).includes(tab)) this.readTab = tab;
    const focused = this.modal === 'journal' ? (document.activeElement as HTMLElement | null)?.dataset?.key : undefined;
    const { el, entries } = journal(
      s.state,
      s.world,
      tab,
      (t) => this.openJournal(t),
      {
        beside: tab === 'pack' ? this.beside() : null,
        use: (slot) => this.openItem(slot, () => this.openJournal()),
        move: (moves) => this.sortMove(moves),
        make: (e) => this.chooseMake(e),
      },
      this.hints,
      opening,
    );
    this.setModal('journal', el);
    this.makeEntries = entries;
    if (focused) el.querySelector<HTMLElement>(`[data-key="${focused}"]:not([disabled])`)?.focus();
  }

  private closeJournal(): void {
    this.sorting = null;
    this.setModal(null);
    this.next();
  }

  private turnPage(d: number): void {
    const tabs = JOURNAL_TABS.map(([t]) => t);
    this.openJournal(tabs[(tabs.indexOf(this.journalTab) + d + tabs.length) % tabs.length]!);
  }

  /** Moves on the page: sent to the sim and run at once (one tick, the game paused round it), then the page again. */
  private sortMove(moves: SortMove[]): void {
    const s = this.session;
    const at = this.beside();
    if (!s || !at) return;
    for (const m of moves) {
      if (m.take) s.queue({ c: 'fetch', store: at.store, tile: at.tile, k: m.k, ...(m.d !== undefined ? { d: m.d } : {}), n: m.n });
      else s.queue({ c: 'stow', store: at.store, tile: at.tile, slot: m.slot, n: m.n });
    }
    // The page stays on this store, even emptied (things can go back).
    this.sorting = { store: at.store, tile: at.tile };
    this.onTick();
    if (this.modal === 'journal') this.openJournal();
  }

  /**
   * Chosen on the Make page. Something placed (the fire, a build) first takes up what it needs of what's lying
   * at the kid's feet, as far as they can carry it (2026-11-29, the user: "if i have to build something
   * somewhere, i would pick them up (if i can) go there and craft it"), then asks where it goes.
   */
  private chooseMake(e: MakeEntry): void {
    const s = this.session!;
    this.setModal(null);
    if (e.where === 'placed') {
      this.takeUpFor(e);
      this.placing = e;
      this.lookKey = '';
      this.hud.say([e.id === 'fire' ? 'Where should the fire go? Somewhere open, near where I sleep.' : buildDef(e.id.slice(6))!.ask], 4000);
      return;
    }
    this.taskLabel = e.label;
    s.queue({ c: 'craft', recipe: e.id });
  }

  /** Pick up, from the ground at the feet, what an entry's parts still want beyond what's carried. */
  private takeUpFor(e: MakeEntry): void {
    const s = this.session!;
    const st = s.state;
    const pile = stashAt(st, st.player.x, st.player.y);
    if (!pile || st.task || st.sleep) return;
    const here = idx(st.player.x, st.player.y);
    let asked = false;
    for (const p of e.parts) {
      let want = p.n - count(st, p.k, p.d);
      for (const it of pile.items) {
        if (want <= 0) break;
        if (it.k !== p.k || (p.d !== undefined && it.d !== p.d)) continue;
        const n = Math.min(want, it.n);
        s.queue({ c: 'fetch', store: 'ground', tile: here, k: it.k, ...(it.d !== undefined ? { d: it.d } : {}), n });
        want -= n;
        asked = true;
      }
    }
    // Picked up now (one tick), so where it can go is judged with it in hand.
    if (asked) this.onTick();
  }

  private stopPlacing(): void {
    this.placing = null;
    this.lookKey = '';
  }

  /** Why what's being placed can't go at (x, y), or null. */
  private placeProblem(x: number, y: number): string | null {
    const s = this.session!;
    const e = this.placing!;
    const tile = idx(x, y);
    const why = e.id === 'fire' ? fireSiteProblem(s.state, s.world, tile) : buildSiteProblem(s.state, s.world, buildDef(e.id.slice(6))!, tile);
    if (why) return why;
    return standFor(s.state, s.world, x, y) ? null : "can't get beside it";
  }

  private ghost(st: GameState): { x: number; y: number; ok: boolean; kind: string } | null {
    if (!this.placing || this.modal !== null) return null;
    const at = this.hover ?? faced(st);
    return { ...at, ok: !this.placeProblem(at.x, at.y), kind: this.placing.id.replace(/^build:/, '') };
  }

  /** Place it at (x, y): walk beside the spot, set it out, and put in what's carried (building it, if that's everything). */
  private place(x: number, y: number): void {
    const e = this.placing!;
    const why = this.placeProblem(x, y);
    if (why) {
      this.hud.say([`Not there: ${why}.`], 2000);
      return;
    }
    this.stopPlacing();
    this.taskLabel = e.id === 'fire' ? 'Clearing a spot and laying a fire' : e.label;
    this.session!.queue({ c: 'goto', x, y, onto: false, action: e.id === 'fire' ? 'place:fire' : `place:${e.id.slice(6)}`, at: 'front' });
  }

  /**
   * How long to rest or sleep: from R, or on settling in a shelter or on a bed (`resting`, its place in the
   * title). Under cover while it rains or snows, the first choice is to wait it out (2026-11-29, the user: "i
   * need to be able to make a choice to stay out of the rain").
   */
  private openRest(): void {
    const s = this.session!;
    const st = s.state;
    const place = this.resting;
    this.resting = null;
    if (st.task || st.sleep || st.over) return;
    const covered = shelterAt(st, s.world, st.player.x, st.player.y).rain >= 0.5;
    const wait = covered && skyNow(st).wet ? [{ label: 'Stay under cover until it stops', minutes: 6 * 60, awake: true, dry: true }] : [];
    this.openList(
      place ? `Rest ${place}` : covered ? 'Rest, under cover' : 'Rest',
      [...wait, ...restOptions(st).map((o) => ({ ...o, dry: false }))].map((o) => ({
        label: o.label,
        run: () => {
          this.taskLabel = '';
          s.queue({ c: 'sleep', minutes: o.minutes, awake: o.awake, ...(o.dry ? { dry: true } : {}) });
        },
      })),
    );
  }

  /** The dev panel's accurate map (the kid's own is a page of the notebook). */
  private openMap(): void {
    const s = this.session!;
    this.map.draw(s.state, s.world, {
      revealAll: this.debug?.revealMap ?? false,
      accurate: !!this.debug,
      onPick: this.debug
        ? (x, y) => {
            s.queue({ c: 'debug-teleport', x, y });
            this.setModal(null);
          }
        : undefined,
    });
    this.setModal('map', this.map.el);
  }

  private openPause(): void {
    const s = this.session!;
    const who = s.protagonist;
    this.setModal(
      'pause',
      h(
        'div',
        { class: 'screen pause' },
        h('h2', {}, 'Paused'),
        h('p', {}, `${who.name}, ${who.age}. Valley: ${s.seed}`),
        h(
          'div',
          { class: 'menu' },
          h('button', { onclick: () => this.setModal(null), autofocus: true }, 'Carry on'),
          h('button', { onclick: () => void saveRun(s.state).then(() => this.showTitle()) }, 'Save and leave'),
          h('button', { onclick: () => download(`snowline-save-${s.seed}-day${clock(s.state.tick).day}.json`, JSON.stringify(toRecord(s.state))) }, 'Save to a file'),
          h('button', { onclick: () => this.openSettings(() => this.openPause()) }, 'Settings'),
        ),
        h('p', { class: 'keys' }, 'The game saves itself whenever you sleep. Death is final.'),
      ),
    );
  }

  private makeDebug(): DebugPanel {
    return new DebugPanel({
      setSpeed: (speed) => {
        this.speed = speed;
        this.loop.paused = this.modal !== null || speed === 0;
      },
      fire: () => this.session?.queue({ c: 'debug-fire' }),
      give: (k, d, n) => this.session?.queue({ c: 'debug-give', k, d, n }),
      vital: (vital, value) => this.session?.queue({ c: 'debug-vital', vital, value }),
      toggleMap: () => (this.modal === 'map' ? this.setModal(null) : this.modal === null && this.session && this.openMap()),
      safe: (on) => {
        this.session?.queue({ c: 'debug-safe', on });
        // Nothing waiting to be read either.
        if (on) this.notes = [];
      },
      free: (on) => this.session?.queue({ c: 'debug-free', on }),
      strike: () => this.session?.queue({ c: 'debug-strike' }),
      jumpMap: () => {
        if (!this.session || (this.modal !== null && this.modal !== 'map')) return;
        this.debug!.revealMap = true;
        this.openMap();
      },
      jump: (x, y) => this.session?.queue({ c: 'debug-teleport', x, y }),
      places: () => (this.session ? interestingPlaces(this.session.world) : []),
      weather: (w, ahead) => this.session?.queue({ c: 'debug-weather', w, ahead }),
      sky: (set) => this.session?.queue({ c: 'debug-sky', sky: set }),
      skip: (minutes) => this.session?.queue({ c: 'debug-skip', minutes }),
      exportReplay: () => {
        const s = this.session;
        if (s) download(`snowline-${s.seed}-t${s.state.tick}.json`, JSON.stringify(toReplay(s)));
      },
      importReplay: (file) => {
        void file.text().then((text) => {
          try {
            const r = parseReplay(text);
            this.begin(r.seed, r.protagonist, (s) => {
              runTo(s.state, s.world, r.commands, r.tick);
              s.log.push(...r.commands);
              const match = stateHash(s.state) === r.stateHash;
              setTimeout(() => this.hud.say([match ? `Replay loaded at tick ${r.tick}; the state matches.` : `Replay loaded, but the state differs (${r.version}).`]), 50);
            });
          } catch (e) {
            this.hud.say([`Not a replay: ${(e as Error).message}`]);
          }
        });
      },
    });
  }
}

/** How fresh food is, in words. */
