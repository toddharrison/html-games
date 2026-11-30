// The page: the lender's application, the clerk looking up the sector, then the run itself: the screen's
// areas, the deck canvas, the frame loop, the command queue, and the run's record. The UI only queues
// commands; they are applied here at a step boundary and recorded against the tick, so the run is its
// setup plus its command list (SPEC 17.4).

import { applyCommand } from '../sim/commands.ts';
import { getPlan } from '../sim/plans.ts';
import { newGame } from '../sim/newGame.ts';
import { presetSetup, type Setup } from '../sim/setup.ts';
import type { Command, GameState, Recorded } from '../sim/state.ts';
import { step } from '../sim/step.ts';
import { deckKey, drawDecks, shipLook } from '../render/deck.ts';
import { cameraLayout, clampCamera, FIT, type Camera, type Viewport } from '../render/camera.ts';
import { arrange, tileAtPoint, type DeckLayout } from '../render/layout.ts';
import { alertMarkers, alertTarget, drawScene, MARKER_RADIUS } from '../render/scene.ts';
import { createAlmanac } from '../ui/almanac.ts';
import { openGeneration } from '../ui/generating.ts';
import { createHud } from '../ui/hud.ts';
import { bindCamera } from '../ui/camera.ts';
import { bindInput } from '../ui/input.ts';
import { createLogbook } from '../ui/logbook.ts';
import { createMapPanel } from '../ui/mapPanel.ts';
import { openSetupForm } from '../ui/setup.ts';
import { targetAt } from '../ui/targets.ts';
import { say } from '../content/text/text.ts';
import { startLoop } from './loop.ts';
import { deleteRun, loadLastSetup, loadRun, loadView, pageStore, saveLastSetup, saveRun, saveView } from './storage.ts';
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
  const store = pageStore();
  const saved = loadRun(store);
  if (saved?.ok) {
    runScreen(root, { state: saved.state, recorded: saved.recorded }, say('save.resumed'), false);
    return;
  }
  applicationForm(root, saved ? say('save.refused', { reason: say(saved.reason, saved.slots) }) : null);
}

/** The lender's application (SPEC 4.5), remembered from last time, then the generation screen. */
function applicationForm(root: HTMLElement, notice: string | null): void {
  const store = pageStore();
  const last = loadLastSetup(store);
  const initial: Setup = last ? { ...last, seed: freshSeed() } : presetSetup(freshSeed());
  const form = openSetupForm(root, initial, {
    freshSeed,
    sign: (setup) => {
      saveLastSetup(store, setup);
      form.close();
      openGeneration(root, setup, (sector) => runScreen(root, { state: newGame(setup, sector), recorded: [] }, notice, notice !== null));
    },
  });
}

function runScreen(root: HTMLElement, session: Session, notice: string | null, warn: boolean): void {
  const store = pageStore();
  const queue: Command[] = [];
  const plan = getPlan(session.state.ship.plan);
  let marks = session.state.saveMarks;
  let stopLoop = () => {};
  let pendingLog = false;

  /** Save now; a failure is shown, never swallowed (SPEC 17.5). */
  const save = () => {
    const why = saveRun(store, session.state, session.recorded, VERSION);
    if (why) hud.notice(say('save.failed', { reason: say(why) }), true);
  };
  const onHidden = () => {
    if (document.visibilityState === 'hidden') save();
  };

  const hud = createHud(
    root,
    {
      command: (cmd) => queue.push(cmd),
      newRun: () => {
        if (!window.confirm(say('confirm.newRun'))) return;
        deleteRun(store);
        stopLoop();
        input.dispose();
        cam.dispose();
        document.removeEventListener('visibilitychange', onHidden);
        window.removeEventListener('pagehide', save);
        hud.root.remove();
        applicationForm(root, null);
      },
      focus: (alert) => {
        const n = alertTarget(plan, session.state, alert);
        if (n) cam.centre(n.deck, n.x, n.y);
      },
      panel: (what) => {
        if (what === 'map') map.isOpen() ? map.close() : map.open();
        else if (what === 'almanac') almanac.isOpen() ? almanac.close() : almanac.show('places');
        else logbookAtDesk();
      },
    },
    VERSION,
  );
  if (notice) hud.notice(notice, warn);

  // Autosave (SPEC 4.7): when the sim marks a moment (docking, undocking, an incident's end, payday), and
  // whenever the page is hidden. The first save is the run itself, as signed.
  document.addEventListener('visibilitychange', onHidden);
  window.addEventListener('pagehide', save);
  if (session.recorded.length === 0 && session.state.tick === 0) save();

  const almanac = createAlmanac(hud.root, () => session.state.sector);
  const map = createMapPanel(hud.root, () => session.state.sector, () => session.state.ship.docked ?? session.state.flight?.to ?? -1, (place) => almanac.show(`#l${place}`));
  const logbook = createLogbook(hud.root);
  /** The logbook is read at the captain's desk: walk there, then it opens (SPEC 8.11, 2.1). */
  const logbookAtDesk = () => {
    queue.push({ c: 'man', who: 1, station: 'desk' });
    pendingLog = true;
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
    plan,
    state: () => session.state,
    layout: () => layout,
    camera: cam,
    marker: (px, py) => {
      const m = alertMarkers(plan, layout, session.state).find((k) => Math.hypot(k.x - px, k.y - py) <= MARKER_RADIUS + 6);
      if (!m) return false;
      cam.centre(m.target.deck, m.target.x, m.target.y);
      return true;
    },
    command: (cmd) => queue.push(cmd),
    open: () => {
      pendingLog = true;
    },
    key: (k) => {
      if (k === 'map') map.isOpen() ? map.close() : map.open();
      else if (k === 'almanac') almanac.isOpen() ? almanac.close() : almanac.show('places');
      else {
        for (const p of [logbook, almanac, map]) if (p.isOpen()) {
          p.close();
          return true;
        }
        return false;
      }
      return true;
    },
  });

  // For scripts (npm run tour): read the run, and find a tile's centre on the canvas to click.
  (window as unknown as { deadhead: unknown }).deadhead = {
    state: () => session.state,
    recorded: () => session.recorded,
    camera: () => camera,
    tile: (deck: number, x: number, y: number) => {
      const o = layout.origins[deck]!;
      const r = canvas.getBoundingClientRect();
      return { x: r.left + o.x + (x + 0.5) * layout.scale, y: r.top + o.y + (y + 0.5) * layout.scale };
    },
  };

  stopLoop = startLoop({
    state: () => session.state,
    commands: () => {
      for (const cmd of queue.splice(0)) {
        if (applyCommand(session.state, cmd)) session.recorded.push({ at: session.state.tick, cmd });
      }
    },
    step: () => {
      step(session.state);
      if (session.state.saveMarks !== marks) {
        marks = session.state.saveMarks;
        save();
      }
    },
    draw: (alpha) => {
      const s = session.state;
      const key = deckKey(s, layout);
      if (key !== stillKey) {
        stillKey = key;
        stillCtx.setTransform(dpr, 0, 0, dpr, 0, 0);
        drawDecks(stillCtx, plan, layout, shipLook(s));
      }
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.drawImage(still, 0, 0);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      drawScene(ctx, plan, layout, s, { hover: input.hover(), alpha, now: performance.now() });
      hud.update(s, plan);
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
    },
  });
}
