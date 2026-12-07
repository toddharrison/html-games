// The page: the lender's application, the clerk looking up the sector, then the run itself: the screen's
// areas, the deck canvas, the frame loop, the command queue, and the run's record. The UI only queues
// commands; they are applied here at a step boundary and recorded against the tick, so the run is its
// setup plus its command list (SPEC 17.4).

import { fleetMarks, raided } from '../sim/fleet.ts';
import { RAIDS } from '../content/fleet.ts';
import { blockades } from '../sim/war.ts';
import { rushes } from '../sim/years.ts';
import { hear } from '../sim/hearing.ts';
import { liveSound } from './sound.ts';
import { loadLayout, loadMusic, loadSound, saveLayout, setMusic, setSound } from './storage.ts';
import { applyCommand } from '../sim/commands.ts';
import { planOf } from '../sim/plans.ts';
import { newGame } from '../sim/newGame.ts';
import { presetSetup, type Setup } from '../sim/setup.ts';
import type { Command, GameState, Recorded } from '../sim/state.ts';
import { step } from '../sim/step.ts';
import { drawDust, drawFrame, limbOf } from '../render/atmosphere.ts';
import { deckKey, drawDecks, shipLook } from '../render/deck.ts';
import { cameraLayout, clampCamera, FIT, type Camera, type Viewport } from '../render/camera.ts';
import { arrange, inBack, tileAtPoint, type DeckLayout } from '../render/layout.ts';
import { alertMarkers, alertTarget, drawScene, MARKER_RADIUS } from '../render/scene.ts';
import { createStarfield, drawMotion, motionOf } from '../render/motion.ts';
import { skyLook } from '../render/sky.ts';
import { berthAt, drawBerth } from '../render/berth.ts';
import { seedOf } from '../render/noise.ts';
import { createAlmanac } from '../ui/almanac.ts';
import { openGeneration } from '../ui/generating.ts';
import { createHud } from '../ui/hud.ts';
import { bindCamera } from '../ui/camera.ts';
import { bindInput } from '../ui/input.ts';
import { createLogbook } from '../ui/logbook.ts';
import { createLedger } from '../ui/ledger.ts';
import { createNotebook } from '../ui/notebook.ts';
import type { SceneUi } from '../tools/scenes.ts';
import { createCourseSlip } from '../ui/course.ts';
import { epitaphWords, openEnding } from '../ui/ending.ts';
import { openRegister } from '../ui/register.ts';
import { legacyOf, rollForward, withRun } from '../sim/legacy.ts';
import { startFor } from '../sim/sector/present.ts';
import type { Sector } from '../sim/sector/types.ts';
import { createEventSlip } from '../ui/event.ts';
import { createNoticePaper } from '../ui/law.ts';
import { createWayChit } from '../ui/wayChit.ts';
import { createCardTable } from '../ui/cards.ts';
import { createDrawingTable } from '../ui/table/table.ts';
import { createTroublePaper } from '../ui/trouble.ts';
import { createLoanForm } from '../ui/loan.ts';
import { createBroker } from '../ui/broker/broker.ts';
import { createPlanner } from '../ui/planner.ts';
import { createPortPanel, type PortTab, dateText } from '../ui/port.ts';
import { createSlip } from '../ui/slip.ts';
import { createPostNote } from '../ui/postNote.ts';
import { createLetterPaper, isNotice, letterFrom, letterText } from '../ui/letter.ts';
import { createContracts } from '../ui/contracts.ts';
import { createDesk, DESK_ITEMS, type DeskItem } from '../ui/desk.ts';
import { makeLoose } from '../ui/loose.ts';
import { hintFor, itemHinted, postHintFor, type Hint } from '../ui/hints.ts';
import { postStepDone, stepDone } from '../sim/firstJob.ts';
import { ashore, holdDoors, landed } from '../sim/commands.ts';
import { chartedCourse, createMapPanel } from '../ui/mapPanel.ts';
import { openSetupForm } from '../ui/setup.ts';
import { targetAt } from '../ui/targets.ts';
import { say } from '../content/text/text.ts';
import { startLoop } from './loop.ts';
import { createArticles, createPackets } from '../ui/crew.ts';
import { atMessTable } from '../sim/wages.ts';
import { BANTER } from '../content/crew.ts';
import { HOUR } from '../content/tuning.ts';
import { sayIn } from '../ui/words.ts';
import { clearLegacy, deleteRun, loadLastSetup, loadLegacy, loadRun, loadStill, loadView, pageStore, saveLastSetup, saveLegacy, saveRun, saveView } from './storage.ts';
import { VERSION } from './version.ts';

/** A fresh seed for a new sector: Math.random may be used here, outside the sim. */
export function freshSeed(): string {
  return Math.floor(Math.random() * 36 ** 6).toString(36).padStart(6, '0');
}

export interface Session {
  state: GameState;
  recorded: Recorded[];
}

/** Start the page: resume the saved run if there is one that can be carried on, else the application form. */
export function startApp(root: HTMLElement): void {
  // Dev server only: a jump-to scene (`?scene=<name>&seed=<seed>`, platform/dev.ts) replaces the saved run.
  if (import.meta.env.DEV) {
    const q = new URLSearchParams(location.search);
    const scene = q.get('scene');
    if (scene) {
      void import('./dev.ts').then((dev) => dev.openScene(root, scene, q.get('seed'), (session, notice, ui, name) => runScreen(root, session, notice, false, { fresh: true, scene: name, ui })));
      return;
    }
  }
  const store = pageStore();
  const saved = loadRun(store);
  if (saved?.ok) {
    runScreen(root, { state: saved.state, recorded: saved.recorded }, say('save.resumed'), false, { fresh: false, scene: null, ui: null });
    return;
  }
  applicationForm(root, saved ? say('save.refused', { reason: say(saved.reason, saved.slots) }) : null);
}

/** The lender's application (SPEC 4.5), remembered from last time, then the generation screen. */
function applicationForm(root: HTMLElement, notice: string | null): void {
  const store = pageStore();
  const last = loadLastSetup(store);
  // Every new form is the form as printed, with a new reference (SPEC 4.5): only the shipper's instructions, kept
  // or skipped, are remembered (4.5.1).
  const initial: Setup = { ...presetSetup(freshSeed()), help: { ...(last?.help ?? presetSetup('').help) } };
  const legacy = loadLegacy(store);
  const form = openSetupForm(root, initial, {
    freshSeed,
    version: VERSION,
    legacy: { unlocks: legacy.unlocks, runs: legacy.runs.length, same: legacy.sector !== null && legacy.carry !== null },
    // The register of captains (SPEC 16): read from the form; cleared with a confirmation (SPEC 16.4).
    register: () =>
      openRegister(root, loadLegacy(store), {
        close: () => {},
        clear: () => {
          clearLegacy(store);
          form.close();
          applicationForm(root, say('register.cleared'));
        },
      }),
    sign: (setup) => {
      saveLastSetup(store, { ...setup, tales: undefined });
      form.close();
      const start = (sector: Sector, said: string | null) => runScreen(root, { state: newGame(setup, sector), recorded: [] }, said, said !== null && said === notice, { fresh: true, scene: null, ui: null });
      // The same sector, years later (SPEC 16.3): the register's, rolled on from the new seed.
      if (setup.again === 'same' && legacy.sector && legacy.carry) {
        const sector = rollForward(legacy.sector, legacy.carry, setup.seed);
        if (startFor(sector, setup.applicant.shipClass) || sector.start) {
          start(sector, say('legacy.yearsLater', { years: sector.year - legacy.sector.year }));
          return;
        }
        setup.again = 'fresh';
      }
      // A fresh sector: only stories travel (SPEC 16.3), the register's captains told of in its bars.
      if (legacy.runs.length) setup.tales = legacy.runs.slice(0, 5).map((r) => ({ captain: r.captain, ship: r.ship, ending: r.ending, years: Math.max(1, Math.round(r.days / 360)) }));
      openGeneration(root, setup, (sector) => start(sector, notice));
    },
  });
}

/** How the run screen was come to, for the dev panel (platform/dev.ts): a new run or a resumed one, from a scene or not. */
interface Opening {
  fresh: boolean;
  scene: string | null;
  ui: SceneUi;
}

/** The ship's sound (SPEC 18.5), one for the page; muted as the player last left it (`deadhead/sound`). */
let liveShip: ReturnType<typeof liveSound> | null = null;
function sounds(): ReturnType<typeof liveSound> {
  if (!liveShip) {
    liveShip = liveSound(document);
    liveShip.setMuted(!soundIsOn());
    liveShip.setMusic(loadMusic(pageStore()));
  }
  return liveShip;
}
function soundIsOn(): boolean {
  return loadSound(pageStore());
}

function runScreen(root: HTMLElement, session: Session, notice: string | null, warn: boolean, opening: Opening): void {
  const store = pageStore();
  const queue: Command[] = [];
  /** Apply the queued commands at a step boundary, recording the ones the sim takes (SPEC 17.4). */
  const flush = () => {
    for (const cmd of queue.splice(0)) {
      if (applyCommand(session.state, cmd)) session.recorded.push({ at: session.state.tick, cmd });
    }
  };
  /** The dev panel's extra speeds (dev server only): steps a second, or null for the clock's own. */
  let devRate: () => number | null = () => null;
  let stopDev = () => {};
  /** Her plan as the deck view draws it: followed when a refit or a trade changes it (`followPlan`). */
  let plan = planOf(session.state);
  let marks = session.state.saveMarks;
  let stopLoop = () => {};
  let pendingLog = false;
  let pendingPackets = false;
  /** Who deck clicks give orders to (SPEC 9.4): the UI's choice, not the sim's state. */
  let selected = 1;
  const select = (who: number) => {
    selected = session.state.people.some((p) => p.id === who) ? who : 1;
  };

  /** Save now; a failure is shown, never swallowed (SPEC 17.5). */
  const save = () => {
    // A run that has ended in repossession or a sentence is over: nothing to carry on (SPEC 4.7).
    if (session.state.ending && session.state.ending.kind !== 'free') return;
    const why = saveRun(store, session.state, session.recorded, VERSION);
    if (why) hud.notice(say('save.failed', { reason: say(why) }), true);
  };
  const onHidden = () => {
    if (document.visibilityState === 'hidden') save();
  };

  // The screen's layout (SPEC 18.2): the player's, for the page; a narrow window starts with the panels folded.
  const screenLayout = loadLayout(store, window.innerWidth < 1100, session.state.seed);
  const keepLayout = () => saveLayout(store, screenLayout);
  const hud = createHud(
    root,
    {
      command: (cmd) => queue.push(cmd),
      newRun: () => {
        if (!window.confirm(say('confirm.newRun'))) return;
        startAgain();
      },
      sound: () => {
        const on = !soundIsOn();
        setSound(store, on);
        sounds().setMuted(!on);
        return on;
      },
      soundOn: () => soundIsOn(),
      music: () => {
        const on = !loadMusic(store);
        setMusic(store, on);
        sounds().setMusic(on);
        return on;
      },
      musicOn: () => loadMusic(store),
      layout: screenLayout,
      keepLayout,
      focus: (alert) => {
        const n = alertTarget(plan, session.state, alert);
        if (n) cam.centre(n.deck, n.x, n.y);
      },
      ashore: () => portBy('lock'),
      selected: () => selected,
      select,
    },
    VERSION,
  );
  if (notice) hud.notice(notice, warn);

  // Autosave (SPEC 4.7): when the sim marks a moment (docking, undocking, an incident's end, payday), and
  // whenever the page is hidden. The first save is the run itself, as signed.
  document.addEventListener('visibilitychange', onHidden);
  window.addEventListener('pagehide', save);
  if (session.recorded.length === 0 && session.state.tick === 0) save();

  // The shipper's slip and its hints (SPEC 18.6): what the next step points at, worked out each frame.
  let hint: Hint | null = null;
  const almanac = createAlmanac(hud.root, () => session.state.sector, () => {
    const s = session.state;
    return { learned: s.learned, notes: s.lawSeen, all: s.ending !== null && !s.ending.flyOn };
  });
  const map = createMapPanel(
    hud.root,
    () => session.state.sector,
    () => session.state.ship.docked ?? session.state.flight?.to ?? -1,
    (place) => course.open(session.state, place),
    () => chartedCourse(session.state),
    () => fleetMarks(session.state),
    () => ({ counts: raided(session.state), shunAt: RAIDS.shunAt, blockaded: blockades(session.state).map((b) => b.system), rush: rushes(session.state).map((x) => session.state.sector.places[x.place]!.system) }),
  );
  const course = createCourseSlip(map.root, (cmd) => queue.push(cmd), (place) => almanac.show(`#l${place}`), (to) => hint?.step === 'plot' && to === session.state.first?.job.to);
  const logbook = createLogbook(hud.root);
  const ledger = createLedger(hud.root, (cmd) => queue.push(cmd), dateText);
  const notebook = createNotebook(hud.root);
  let boardAsked = false;
  let postAsked = false;
  const port = createPortPanel(
    hud.root,
    (cmd) => queue.push(cmd),
    () => (hint?.control === 'jobs' || hint?.control === 'hall' || hint?.control === 'post' ? (hint.control as PortTab) : null),
    (tab) => {
      // The job board read ashore: the slip's to tick (a command, so the sim sees it).
      const s = session.state;
      if (tab === 'jobs' && !boardAsked && s.first?.slip && !stepDone(s, 'board')) {
        boardAsked = true;
        queue.push({ c: 'readBoard' });
      }
      // The pigeonholes read: the postmaster's note's to tick.
      if (tab === 'post' && !postAsked && s.first?.post && !postStepDone(s, 'counter')) {
        postAsked = true;
        queue.push({ c: 'readPost' });
      }
    },
    () => drawingTable.open(session.state),
    (paper) => broker.open(session.state, paper),
  );
  const planner = createPlanner(hud.root, (cmd) => queue.push(cmd), () => hint?.step === 'bill');
  // The desk (SPEC 18.6): the papers she keeps lie on it, picked up as loose papers over the screen.
  const desk = createDesk({
    panel: hud.deskHost,
    beside: hud.canvasHost,
    layout: screenLayout.desk,
    keep: keepLayout,
    open: (item) => {
      const s = session.state;
      if (item === 'chart') map.open();
      else if (item === 'gazetteer') almanac.show('places');
      else if (item === 'notebook') notebook.open(s);
      else if (item === 'logbook') logbook.open(s);
      else if (item === 'ledger') ledger.open(s);
      else if (item === 'articles') articles.open(s);
      else if (item === 'bill') planner.open(s);
      else if (item === 'postnote') postNote.open();
      else if (item === 'contracts') contracts.open();
      else slip.open();
    },
    canOpen: (item, s) => item !== 'bill' || s.flight !== null,
    isOpen: (item) => paperOf(item).isOpen(),
    close: (item) => paperOf(item).close(),
    command: (cmd) => queue.push(cmd),
    openLetter: (n) => letter.open(n),
    closeLetter: () => letter.close(),
    letterUp: () => (letter.isOpen() ? screenLayout.letter : -1),
    letterFace: (s, n) => {
      const l = s.post[n]!;
      return { from: letterFrom(s, l), date: dateText(s, l.t), text: letterText(s, l), notice: isNotice(l) };
    },
  });
  // Her post (SPEC 18.6): a letter off the desk, read as a loose paper; one at a time.
  const letter = createLetterPaper(hud.root, {
    picked: (n) => {
      screenLayout.letter = n;
      keepLayout();
    },
    which: () => screenLayout.letter,
    date: dateText,
  });
  makeLoose(letter.root, letter.paper, {
    screen: hud.root,
    deck: () => hud.deckBox(),
    place: (screenLayout.papers.letter ??= { x: -1, y: -1 }),
    keep: keepLayout,
    dropOn: (where) => desk.putLetter(where),
    putDown: () => letter.close(),
  });
  const slip = createSlip(desk.slipFace, hud.root, {
    picked: (open) => {
      screenLayout.slip = open;
      keepLayout();
    },
    isPicked: () => screenLayout.slip,
    contracts: () => contracts.open(),
    chart: (place) => {
      map.open(session.state.sector.places[place]!.system);
      course.open(session.state, place);
    },
  });
  // The postmaster's note (SPEC 18.6, 7.6): the mail on the first trip, hers to take or leave.
  const postNote = createPostNote(desk.postFace, hud.root, {
    picked: (open) => {
      screenLayout.postNote = open;
      keepLayout();
    },
    isPicked: () => screenLayout.postNote,
  });
  // The contracts held (SPEC 7.1, 18.6): every job taken is its slip, in a clip on the desk.
  const contracts = createContracts(desk.contractsFace, hud.root, {
    picked: (open) => {
      screenLayout.contracts = open;
      keepLayout();
    },
    isPicked: () => screenLayout.contracts,
  });
  let pendingSlip = false;
  const events = createEventSlip(hud.root, (cmd) => queue.push(cmd));
  const customsPaper = createNoticePaper(hud.root, (cmd) => queue.push(cmd));
  // Trouble (SPEC 10.7, 15.1): the contact report, whoever is alongside, a fight.
  const troublePaper = createTroublePaper(hud.root, (cmd) => queue.push(cmd));
  const wayChit = createWayChit(hud.root, (cmd) => queue.push(cmd));
  const cardTable = createCardTable(hud.root, (cmd) => queue.push(cmd));
  const articles = createArticles(hud.root, (cmd) => queue.push(cmd), select);
  const packets = createPackets(hud.root, (cmd) => queue.push(cmd));
  const paperOf = (item: DeskItem): { isOpen(): boolean; close(): void } =>
    ({ chart: map, gazetteer: almanac, notebook, logbook, ledger, articles, bill: planner, slip, postnote: postNote, contracts })[item];
  const overlayOf = (item: DeskItem): HTMLElement =>
    item === 'slip' ? slip.root : item === 'postnote' ? postNote.root : item === 'contracts' ? contracts.root : hud.root.querySelector<HTMLElement>(`.overlay.${{ chart: 'map-panel', gazetteer: 'almanac', notebook: 'notebook', logbook: 'logbook', ledger: 'ledger-book', articles: 'articles', bill: 'planner' }[item as 'chart']}`)!;
  for (const item of DESK_ITEMS) {
    const root = overlayOf(item);
    makeLoose(root, root.firstElementChild as HTMLElement, {
      screen: hud.root,
      deck: () => hud.deckBox(),
      place: (screenLayout.papers[item] ??= { x: -1, y: -1 }),
      keep: keepLayout,
      dropOn: (where) => desk.put(item, where),
      putDown: () => paperOf(item).close(),
    });
  }
  // The yard's drawing table (SPEC 8.12), up from the yard's work sheet.
  const drawingTable = createDrawingTable(hud.root, (cmd) => queue.push(cmd));
  // The broker's papers (SPEC 8.10): a hull's survey and the bill of sale, over the port's papers, up from the board.
  const broker = createBroker(hud.root, (cmd) => queue.push(cmd));
  // The application for an advance (SPEC 7.3) lies over everything while it is out, the port's papers too.
  const loanForm = createLoanForm(hud.root, (cmd) => queue.push(cmd));
  let pendingPort = false;
  /** The port's papers are read at the airlock, or landed at the cargo doors: walk there, then they open (SPEC 4.2, 2.1). */
  const portBy = (way: 'lock' | 'hold') => {
    if (session.state.ship.docked === null) return;
    if (ashore(session.state)) port.open(session.state);
    else {
      const doors = way === 'hold' ? holdDoors(plan) : null;
      queue.push({ c: 'man', who: 1, station: doors ?? 'lock' });
      pendingPort = true;
    }
  };
  let wasFlying = session.state.flight !== null;
  let replanShown = false;
  let ended: HTMLElement | null = null;
  /** The run into the register (SPEC 16.1): its line, the file's words, its unlocks, and its sector to roll on from. */
  const keepRun = (s: GameState) => {
    const { run, carry } = legacyOf(s);
    run.epitaph = epitaphWords(s);
    const why = saveLegacy(store, withRun(loadLegacy(store), run, carry, s.sector));
    if (why) hud.notice(say(why), true);
  };
  const startAgain = () => {
    deleteRun(store);
    stopLoop();
    stopDev();
    input.dispose();
    cam.dispose();
    document.removeEventListener('visibilitychange', onHidden);
    window.removeEventListener('pagehide', save);
    hud.root.remove();
    applicationForm(root, null);
  };

  const canvas = document.createElement('canvas');
  hud.canvasHost.appendChild(canvas);
  const ctx = canvas.getContext('2d')!;
  const still = document.createElement('canvas');
  const stillCtx = still.getContext('2d')!;
  let stillKey = '';
  let dpr = 1;

  // The camera (SPEC 18.2): fitted by default, kept per run in deadhead/view.
  const viewRun = session.state.seed;
  let camera: Camera = loadView(store, viewRun) ?? FIT;
  let viewport: Viewport = { a: arrange(plan, 1, 1), width: 1, height: 1 };
  let layout: DeckLayout = cameraLayout(viewport, camera);
  let viewSaved = 0;
  let viewDirty = false;
  const setCamera = (c: Camera) => {
    camera = clampCamera(viewport, c);
    layout = cameraLayout(viewport, camera);
    viewDirty = true;
  };
  const saveViewNow = () => {
    if (!viewDirty) return;
    viewDirty = false;
    viewSaved = performance.now();
    saveView(store, viewRun, camera);
  };

  const resize = () => {
    const w = hud.canvasHost.clientWidth;
    const h = hud.canvasHost.clientHeight;
    dpr = Math.min(2, window.devicePixelRatio || 1);
    canvas.width = Math.round(w * dpr);
    canvas.height = Math.round(h * dpr);
    still.width = canvas.width;
    still.height = canvas.height;
    const a = arrange(plan, w, h);
    // Side by side and stacked are different worlds: a camera from one means nothing in the other.
    if (a.arrangement !== viewport.a.arrangement && viewport.width > 1) camera = FIT;
    viewport = { a, width: w, height: h };
    camera = clampCamera(viewport, camera);
    layout = cameraLayout(viewport, camera);
    stillKey = '';
  };
  new ResizeObserver(resize).observe(hud.canvasHost);
  resize();
  /**
   * Her plan changed under the view: a refit out of the yard, or another hull by trade (SPEC 8.10, 8.12). The deck
   * view is arranged for the new plan and drawn again; another hull is fitted to the screen afresh (SPEC 2.2), a
   * refit of the same hull keeps where the camera was.
   */
  let hullShown = session.state.ship.note;
  const followPlan = (s: GameState) => {
    if (s.ship.decksKey === plan.id && s.ship.note === hullShown) return;
    plan = planOf(s);
    if (s.ship.note !== hullShown) {
      hullShown = s.ship.note;
      camera = FIT;
      viewDirty = true;
    }
    resize();
  };
  window.addEventListener('pagehide', saveViewNow);

  const cam = bindCamera({
    canvas,
    viewport: () => viewport,
    camera: () => camera,
    set: setCamera,
    empty: (px, py) => {
      const n = tileAtPoint(layout, px, py);
      return !n || targetAt(session.state, plan, n) === null;
    },
  });

  const input = bindInput({
    canvas,
    host: hud.canvasHost,
    get plan() {
      return plan;
    },
    state: () => session.state,
    layout: () => layout,
    camera: cam,
    marker: (px, py) => {
      // Outside at a berth: the boarding tube, or a ramp down from the hold (SPEC 4.2).
      const way = berthAt(session.state, plan, layout, px, py);
      if (way) {
        portBy(way);
        return true;
      }
      const m = alertMarkers(plan, layout, session.state).find((k) => Math.hypot(k.x - px, k.y - py) <= MARKER_RADIUS + 6);
      if (!m) return false;
      cam.centre(m.target.deck, m.target.x, m.target.y);
      return true;
    },
    command: (cmd) => queue.push(cmd),
    selected: () => selected,
    select,
    hinted: (item) => itemHinted(session.state, plan, hint, item),
    open: (what) => {
      if (what === 'logbook') pendingLog = true;
      else if (what === 'slip') pendingSlip = true;
      else if (what === 'port') pendingPort = true;
      else if (what === 'packets') pendingPackets = true;
      else map.open(session.state.sector.places[session.state.ship.docked ?? session.state.flight?.to ?? 0]!.system);
    },
    key: (k) => {
      if (k === 'drawerLeft' || k === 'drawerRight' || k === 'shutLeft' || k === 'shutRight') {
        // The desk's drawer, or the crew's off the ship's board (SPEC 18.3): it shows only while its panel is open.
        const side = k === 'drawerLeft' || k === 'shutLeft' ? 'left' : 'right';
        const out = side === 'left' ? screenLayout.desk.drawer : screenLayout.crew;
        const pull = side === 'left' ? desk.toggleDrawer : hud.crew;
        if (k === 'shutLeft' || k === 'shutRight') {
          if (!out || screenLayout[side]) return false;
          pull();
          return true;
        }
        if (screenLayout[side]) hud.fold(side);
        if (!out) pull();
      } else if (k === 'crew') hud.crew();
      else if (k === 'foldLeft') hud.fold('left');
      else if (k === 'foldRight') hud.fold('right');
      else if (k === 'map') map.isOpen() ? map.close() : map.open();
      else if (k === 'almanac') almanac.isOpen() ? almanac.close() : almanac.show('places');
      else if (k === 'notebook') notebook.isOpen() ? notebook.close() : notebook.open(session.state);
      else {
        for (const p of [course, planner, broker, port, logbook, ledger, almanac, notebook, map, articles, packets, slip, postNote, contracts, letter]) if (p.isOpen()) {
          p.close();
          return true;
        }
        return false;
      }
      return true;
    },
  });

  const stepOnce = () => {
    step(session.state);
    if (session.state.saveMarks !== marks) {
      marks = session.state.saveMarks;
      save();
    }
  };
  // The ship's motion runs on real time, held still at 0 for reduced motion or the tour (checked now and then).
  const reduced = window.matchMedia?.('(prefers-reduced-motion: reduce)');
  const stars = createStarfield();
  let stillUntil = 0;
  let held = false;
  const motionNow = () => {
    const now = performance.now();
    if (now >= stillUntil) {
      stillUntil = now + 200;
      held = !!reduced?.matches || loadStill(pageStore());
    }
    return held ? 0 : now;
  };
  stopLoop = startLoop({
    state: () => session.state,
    commands: flush,
    step: stepOnce,
    rate: () => devRate(),
    draw: (alpha) => {
      const s = session.state;
      followPlan(s);
      // Making way, the stars go by under a still layer drawn without its space.
      const now = motionNow();
      const burn = motionOf(s).burn;
      const backdrop = landed(s) ? (s.sector.ports.find((p) => p.place === s.ship.docked)?.approach === 'entry' ? 'field' : 'ground') : burn > 0 ? 'clear' : 'space';
      const key = deckKey(s, layout, backdrop);
      if (key !== stillKey) {
        stillKey = key;
        stillCtx.setTransform(dpr, 0, 0, dpr, 0, 0);
        drawDecks(stillCtx, plan, layout, shipLook(s), backdrop, backdrop === 'space' ? limbOf(s) : null);
      }
      if (backdrop === 'clear') {
        ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
        stars(ctx, layout, seedOf(s.ship.name), now, burn, skyLook(s));
      }
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.drawImage(still, 0, 0);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      if (backdrop === 'field') inBack(ctx, layout.back, () => drawDust(ctx, layout.back, seedOf(s.ship.name), now / 1000));
      drawMotion(ctx, plan, layout, s, now);
      const pt = input.mouse();
      drawBerth(ctx, plan, layout, s, now, pt ? berthAt(s, plan, layout, pt.x, pt.y) : null);
      if (!s.people.some((p) => p.id === selected)) selected = 1;
      // A slip still sealed in its envelope points at nothing yet. The postmaster's note points only while it is
      // in hand: the mail is optional, and the slip leads otherwise.
      hint = (postNote.isOpen() ? postHintFor(s, plan) : null) ?? (desk.sealed() ? null : hintFor(s, plan));
      const bubbles = s.said.filter((x) => s.tick - x.tick < BANTER.bubbleTicks).map((x) => ({ who: x.who, text: sayIn(s, x.key, x.slots) }));
      sounds().update(hear(s, plan));
      drawScene(ctx, plan, layout, s, { hover: input.hover(), alpha, now: performance.now(), selected, bubbles, hint: hint?.fixtures ?? [] });
      drawFrame(ctx, layout);
      const control = hint?.control === 'fill' && s.flight && !planner.isOpen() ? 'bill' : hint?.control ?? null;
      hud.update(s, plan, control);
      slip.update(s);
      postNote.update(s);
      letter.update(s);
      contracts.update(s);
      ledger.update(s);
      desk.update(s, control);
      input.refresh();
      if (viewDirty && performance.now() - viewSaved > 500) saveViewNow();
      // The captain has sat down at the desk: the logbook opens.
      const t = s.people[0]?.task;
      if (pendingLog && t?.kind === 'man' && t.station === 'desk' && t.doing) {
        pendingLog = false;
        logbook.open(s);
      } else if (pendingLog && (!t || t.kind !== 'man' || t.station !== 'desk')) {
        pendingLog = queue.length > 0;
      }
      // The shipper's slip comes out of the desk's drawer once the captain is sat there (SPEC 18.6).
      if (pendingSlip && t?.kind === 'man' && t.station === 'desk' && t.doing) {
        pendingSlip = false;
        queue.push({ c: 'slip', away: false });
      } else if (pendingSlip && (!t || t.kind !== 'man' || t.station !== 'desk')) pendingSlip = queue.length > 0;
      // Ashore: the port's papers open at the lock, and close when the captain walks away or she leaves.
      if (pendingPort && ashore(s)) {
        pendingPort = false;
        port.open(s);
      } else if (pendingPort && (!t || t.kind !== 'man' || (t.station !== 'lock' && t.station !== holdDoors(plan))) && queue.length === 0) pendingPort = false;
      if (port.isOpen() && !ashore(s)) port.close();
      port.refresh(s);
      // The pay packets are made up at the mess table, and put away when the captain gets up (SPEC 18.6).
      if (pendingPackets && atMessTable(s)) {
        pendingPackets = false;
        packets.open(s);
      } else if (pendingPackets && (!t || t.kind !== 'man') && queue.length === 0) pendingPackets = false;
      if (packets.isOpen() && !atMessTable(s)) packets.close();
      packets.refresh(s);
      articles.refresh(s);
      // The chart shows a course as soon as it is plotted or put away, and her place along it as the hours go.
      map.refresh(`${s.course?.to ?? -1}:${s.course?.burn ?? ''}:${s.course?.stops ? 1 : 0}/${s.flight ? `${s.flight.from}>${s.flight.to}` : ''}/${s.ship.docked ?? -1}`, Math.floor(s.time / HOUR));
      events.update(s);
      // An event is answered before any paper (the sim takes nothing else while one waits): the papers step aside for it.
      hud.root.classList.toggle('event-waiting', s.event !== null);
      customsPaper.update(s);
      troublePaper.update(s);
      wayChit.update(s);
      cardTable.update(s);
      drawingTable.update(s);
      broker.update(s);
      loanForm.update(s);
      // The watch bill comes up as she casts off, and again when an incident has broken the plan (SPEC 10.3, 10.4).
      const flying = s.flight !== null;
      if (flying && !wasFlying && !s.plan) planner.open(s);
      wasFlying = flying;
      const broken = s.plan?.broken === true && s.alerts.length === 0 && !s.event && s.scope.slip < 0 && !s.boarding && !s.fight && !s.law.inspection && !s.flight?.along?.chit;
      if (broken && !replanShown && !planner.isOpen()) planner.open(s);
      replanShown = broken;
      if (planner.isOpen() && !flying) planner.close();
      // The run's end: the file, closed (SPEC 4.6). Repossession or a sentence ends the run, and its save goes.
      if (s.ending && !s.ending.flyOn && !ended) {
        // The register of captains keeps the run (SPEC 16.1), before its save goes.
        keepRun(s);
        if (s.ending.kind !== 'free') deleteRun(store);
        else save();
        ended = openEnding(hud.root, s, {
          flyOn: () => {
            queue.push({ c: 'flyOn' });
            ended = null;
          },
          again: startAgain,
        });
      }
    },
  });
  // The playtest kit (SPEC 17.6): the dev panel, scenes' openings, and `window.deadhead` for the tour. Dev
  // server only, so a built page can't change its run outside the commands.
  if (import.meta.env.DEV) {
    void import('./dev.ts').then((dev) => {
      stopDev = dev.attachDev({
        session,
        get plan() {
          return plan;
        },
        version: VERSION, fresh: opening.fresh, scene: opening.scene, ui: opening.ui, host: hud.root,
        flush, step: stepOnce, save, canvas,
        notice: (text, w = false) => hud.notice(text, w),
        openPort: (tab) => port.open(session.state, tab),
        openTable: (changes) => drawingTable.open(session.state, changes),
        openBroker: (paper) => broker.open(session.state, paper),
        panel: (what) => (what === 'notebook' ? notebook.open(session.state, 'rumours') : almanac.show('governments')),
        course: (place) => {
          map.open(session.state.sector.places[place]!.system);
          course.open(session.state, place);
        },
        camera: () => camera,
        layout: () => layout,
        rate: (f) => (devRate = f),
      });
    });
  }
}
