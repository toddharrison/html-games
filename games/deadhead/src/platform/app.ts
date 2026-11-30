// The page: the screen's areas, the deck canvas, the frame loop, the command queue, and the run's record.
// The UI only queues commands; they are applied here at a step boundary and recorded against the tick, so
// the run is its seed plus its command list (SPEC 17.4).

import { applyCommand } from '../sim/commands.ts';
import { getPlan } from '../sim/deck.ts';
import { newGame } from '../sim/newGame.ts';
import type { Command, GameState, Recorded } from '../sim/state.ts';
import { step } from '../sim/step.ts';
import { deckKey, drawDecks } from '../render/deck.ts';
import { layoutDecks, type DeckLayout } from '../render/layout.ts';
import { drawScene } from '../render/scene.ts';
import { createHud } from '../ui/hud.ts';
import { bindInput } from '../ui/input.ts';
import { say } from '../content/text/text.ts';
import { startLoop } from './loop.ts';
import { deleteRun, loadRun, pageStore, saveRun } from './storage.ts';
import { VERSION } from './version.ts';

/** A fresh seed for a new run: the wall clock and Math.random may be used here, outside the sim. */
export function freshSeed(): string {
  return Math.floor(Math.random() * 36 ** 6).toString(36).padStart(6, '0');
}

export interface Session {
  state: GameState;
  recorded: Recorded[];
}

/** Start the page: resume the saved run if there is one that can be carried on, else a new run. */
export function startApp(root: HTMLElement): void {
  const store = pageStore();
  const saved = loadRun(store);
  const session: Session = saved?.ok ? { state: saved.state, recorded: saved.recorded } : { state: newGame(freshSeed()), recorded: [] };
  const queue: Command[] = [];
  let plan = getPlan(session.state.ship.plan);
  let marks = session.state.saveMarks;

  /** Save now; a failure is shown, never swallowed (SPEC 17.5). */
  const save = () => {
    const why = saveRun(store, session.state, session.recorded, VERSION);
    if (why) hud.notice(say('save.failed', { reason: say(why) }), true);
  };

  const hud = createHud(
    root,
    {
      command: (cmd) => queue.push(cmd),
      newRun: () => {
        if (!window.confirm(say('confirm.newRun'))) return;
        deleteRun(store);
        session.state = newGame(freshSeed());
        marks = session.state.saveMarks;
        hud.notice(null);
        session.recorded = [];
        queue.length = 0;
        plan = getPlan(session.state.ship.plan);
      },
    },
    VERSION,
  );

  if (saved?.ok) hud.notice(say('save.resumed'));
  else if (saved) hud.notice(say('save.refused', { reason: say(saved.reason, saved.slots) }), true);

  // Autosave (SPEC 4.7): when the sim marks a moment (docking, undocking, an incident's end, payday), and
  // whenever the page is hidden.
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'hidden') save();
  });
  window.addEventListener('pagehide', save);

  const canvas = document.createElement('canvas');
  hud.canvasHost.appendChild(canvas);
  const ctx = canvas.getContext('2d')!;
  const still = document.createElement('canvas');
  const stillCtx = still.getContext('2d')!;
  let stillKey = '';
  let layout: DeckLayout = layoutDecks(plan, 1, 1);
  let dpr = 1;

  const resize = () => {
    const w = hud.canvasHost.clientWidth;
    const h = hud.canvasHost.clientHeight;
    dpr = Math.min(2, window.devicePixelRatio || 1);
    canvas.width = Math.round(w * dpr);
    canvas.height = Math.round(h * dpr);
    still.width = canvas.width;
    still.height = canvas.height;
    layout = layoutDecks(plan, w, h);
    stillKey = '';
  };
  new ResizeObserver(resize).observe(hud.canvasHost);
  resize();

  const input = bindInput({
    canvas,
    host: hud.canvasHost,
    plan,
    state: () => session.state,
    layout: () => layout,
    command: (cmd) => queue.push(cmd),
  });

  // For scripts (npm run tour): read the run, and find a tile's centre on the canvas to click.
  (window as unknown as { deadhead: unknown }).deadhead = {
    state: () => session.state,
    recorded: () => session.recorded,
    tile: (deck: number, x: number, y: number) => {
      const o = layout.origins[deck]!;
      const r = canvas.getBoundingClientRect();
      return { x: r.left + o.x + (x + 0.5) * layout.scale, y: r.top + o.y + (y + 0.5) * layout.scale };
    },
  };

  startLoop({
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
        drawDecks(stillCtx, plan, layout, s);
      }
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.drawImage(still, 0, 0);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      drawScene(ctx, plan, layout, s, { hover: input.hover(), alpha, now: performance.now() });
      hud.update(s, plan);
      input.refresh();
    },
  });
}
