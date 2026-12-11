// A run in the page: the state, its record, the frame loop, keys and the pointer turned into commands, the camera,
// the strip, hover, the papers, and (in the dev server) the hooks scenes, the tour, and throwaway checks drive it
// by (`window.rmv`). Commands are queued and applied at the next tick boundary; one applied is recorded at the
// tick it landed on.
//
// The pause is the page's, not the run's (SPEC 4.3): paused, no ticks run and no command is queued, but looking,
// scrolling, zooming, hover, and reading the papers go on. Letting go of the pause sends what the held keys say.
// The pace is the clock's (`ticksPerSecond`): the player's speed, or the night's while the scientist sleeps.
// The camera is the page's too, kept only for the run (never stored).

import { startLoop } from '@html-games/core/platform';
import { USABLE } from '../content/fixtures.ts';
import { clampView, fitView, panBy, screenToCell, zoomAt, type Screen, type View } from '../render/camera.ts';
import { drawWorld } from '../render/draw.ts';
import { thingAt } from '../render/overlay.ts';
import { boxOf, feetCell } from '../sim/body.ts';
import { ticksPerSecond } from '../sim/clock.ts';
import { applyCommand, type Command } from '../sim/commands.ts';
import { newGame } from '../sim/newGame.ts';
import type { GameState, Recorded, Setup } from '../sim/state.ts';
import { step } from '../sim/step.ts';
import { fixtureAt, fixtureBy, standable, type Fixture } from '../sim/world.ts';
import { hoverName, makeHoverLabel } from '../ui/hover.ts';
import { closePaper, openPaper, openPaperKind, type PaperContext, type PaperKind } from '../ui/papers/index.ts';
import { makeStrip } from '../ui/strip.ts';
import { bindInput, type Action } from './input.ts';

export interface RunOptions {
  setup: Setup;
  /** Start from this state instead of a new game (its record, if any, in `record`). */
  state?: GameState;
  record?: Recorded[];
  /** The starting view, or `fit` (the default): the whole island. */
  view?: View | 'fit';
  /** A paper open at the start. */
  paper?: { kind: PaperKind; page?: string };
  paused?: boolean;
}

/** The dev server's hooks on a run (`window.rmv`). */
export interface DevHooks {
  state(): GameState;
  /** Queue a command for the next tick boundary (dropped while paused, as the player's are). */
  send(cmd: Command): void;
  /** Run this many ticks now, the queue applied first; paused or not. */
  advance(ticks: number): void;
  view(v: View | 'fit'): void;
  paper(kind: PaperKind | null, page?: string): void;
  pause(on: boolean): void;
  /** Hold every animation (for still screenshots). */
  still(on: boolean): void;
  /** Replace the state: for throwaway checks only; scenes never use it. */
  setState(s: GameState): void;
}

declare global {
  interface Window {
    rmv?: DevHooks;
  }
}

/** Screen pixels an arrow key scrolls, and the zoom a + or − key gives *(tuning)*. */
const KEY_PAN = 96;
const KEY_ZOOM = 1.25;

/** The workbench and the console open their own papers. */
const STATION_PAPER: Partial<Record<Fixture['kind'], PaperKind>> = { workbench: 'workbench', console: 'console' };

export function startRun(root: HTMLElement, opts: RunOptions): void {
  const canvas = root.querySelector<HTMLCanvasElement>('canvas.view')!;
  const stripEl = root.querySelector<HTMLElement>('.strip')!;
  const layer = root.querySelector<HTMLElement>('.papers')!;
  const ctx = canvas.getContext('2d')!;
  const strip = makeStrip(stripEl);
  const label = makeHoverLabel(root);

  let s = opts.state ?? newGame(opts.setup);
  const record: Recorded[] = [...(opts.record ?? [])];
  let queue: Command[] = [];
  let paused = opts.paused ?? false;
  let still = false;

  // The camera: fitted (refitted on a resize), following the scientist, or where the player left it.
  const screen = (): Screen => ({ w: canvas.clientWidth, h: canvas.clientHeight, top: stripEl.offsetHeight });
  let fit = !opts.view || opts.view === 'fit';
  let follow = false;
  let view: View = fit ? fitView(s.world, screen()) : clampView(s.world, screen(), opts.view as View);
  const setView = (v: View | 'fit') => {
    fit = v === 'fit';
    follow = false;
    view = v === 'fit' ? fitView(s.world, screen()) : clampView(s.world, screen(), v);
  };
  const followView = () => {
    const b = s.bodies[s.scientist.body]!;
    const h = boxOf(b.species, b.mass).h;
    view = clampView(s.world, screen(), { cx: b.x / 1000, cy: b.y / 1000 - h / 2, ppc: view.ppc });
  };

  const resize = () => {
    const dpr = window.devicePixelRatio || 1;
    canvas.width = Math.round(canvas.clientWidth * dpr);
    canvas.height = Math.round(canvas.clientHeight * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    view = fit ? fitView(s.world, screen()) : clampView(s.world, screen(), view);
  };
  resize();
  window.addEventListener('resize', resize);

  const applyQueued = () => {
    for (const cmd of queue) if (applyCommand(s, cmd)) record.push({ at: s.tick, cmd });
    queue = [];
  };
  const send = (cmd: Command) => {
    if (!paused) queue.push(cmd);
  };

  const paperCtx: PaperContext = { state: () => s, send, paused: () => paused, layer };
  if (opts.paper) openPaper(opts.paper.kind, paperCtx, opts.paper.page);
  // A station's paper opens when the scientist starts working there (`at` set), by E, a click, or a walk's end.
  let lastAt = s.scientist.at;
  const watchStation = () => {
    const at = s.scientist.at;
    if (at === lastAt) return;
    lastAt = at;
    const station = fixtureBy(s, at);
    const kind = station ? STATION_PAPER[station.kind] : undefined;
    if (kind) openPaper(kind, paperCtx);
  };
  /** The station the scientist is working at, if it is this fixture (or any, when none is given). */
  const workingAt = (f?: Fixture) => {
    const at = s.scientist.at;
    return f === undefined || f.id === at ? fixtureBy(s, at) : null;
  };

  // The pointer: the cell under it, and what a click there means.
  let pointer: { x: number; y: number } | null = null;
  const cellAt = (px: number, py: number) => {
    const c = screenToCell(view, screen(), px, py);
    return { x: Math.floor(c.x), y: Math.floor(c.y) };
  };
  /** Where a click on this cell sends the scientist: the cell, the floor under it, or the place above rock. */
  const standingPlace = (x: number, y: number) => {
    const b = s.bodies[s.scientist.body]!;
    const h = boxOf(b.species, b.mass).h;
    for (const dy of [0, 1, 2, -1]) if (standable(s, x, y + dy, h)) return { x, y: y + dy };
    return null;
  };
  const click = (px: number, py: number) => {
    if (paperAtPress) return;
    const c = cellAt(px, py);
    const t = thingAt(s, c.x, c.y);
    // The scientist stands in the cell of what they work at, in front of it: a click on them is a click on it.
    const behind = 'body' in t && t.body.id === s.scientist.body ? fixtureAt(s, c.x, c.y) : null;
    const f = 'fixture' in t ? t.fixture : behind;
    if (f && f.use && USABLE.includes(f.kind)) {
      const paper = STATION_PAPER[f.kind];
      if (paper && workingAt(f)) return openPaper(paper, paperCtx);
      const here = feetCell(s.bodies[s.scientist.body]!);
      if (here.x === f.use!.x && here.y === f.use!.y) return send({ c: 'use', fixture: f.id });
      return send({ c: 'goto', x: f.use!.x, y: f.use!.y, use: f.id });
    }
    const to = standingPlace(c.x, c.y);
    if (to) send({ c: 'goto', x: to.x, y: to.y });
  };
  /** Open sky or rock: a left drag there scrolls, a double-click there fits. */
  const empty = (px: number, py: number) => {
    const c = cellAt(px, py);
    return 'cell' in thingAt(s, c.x, c.y);
  };
  // Clicks outside a paper are the papers module's: one that starts while a paper is open is not a walk.
  let paperAtPress = false;
  window.addEventListener('pointerdown', () => (paperAtPress = openPaperKind() !== null), true);

  const moveView = (v: View) => {
    fit = false;
    follow = false;
    view = v;
  };
  const action = (a: Action) => {
    const sc = screen();
    const mid = { x: sc.w / 2, y: sc.top + (sc.h - sc.top) / 2 };
    switch (a) {
      case 'use': {
        const station = workingAt();
        const paper = station && STATION_PAPER[station.kind];
        if (paper) openPaper(paper, paperCtx);
        else send({ c: 'use' });
        return;
      }
      case 'pause':
        return pause(!paused);
      case 'speed1':
        return send({ c: 'speed', n: 1 });
      case 'speed2':
        return send({ c: 'speed', n: 2 });
      case 'speed4':
        return send({ c: 'speed', n: 4 });
      case 'notebook':
        if (openPaperKind() === 'notebook') closePaper();
        else openPaper('notebook', paperCtx);
        return;
      case 'follow':
        follow = true;
        fit = false;
        return;
      case 'fit':
        return setView('fit');
      case 'left':
        return moveView(panBy(s.world, sc, view, KEY_PAN, 0));
      case 'right':
        return moveView(panBy(s.world, sc, view, -KEY_PAN, 0));
      case 'up':
        return moveView(panBy(s.world, sc, view, 0, KEY_PAN));
      case 'down':
        return moveView(panBy(s.world, sc, view, 0, -KEY_PAN));
      case 'zoomIn':
      case 'zoomOut': {
        // Zooming by key keeps following: it zooms on the middle of the picture.
        const keep = follow;
        moveView(zoomAt(s.world, sc, view, a === 'zoomIn' ? KEY_ZOOM : 1 / KEY_ZOOM, mid.x, mid.y));
        follow = keep;
        return;
      }
    }
  };

  const input = bindInput(canvas, {
    send,
    action,
    click,
    double: (px, py) => {
      if (empty(px, py)) setView('fit');
    },
    pan: (dx, dy) => moveView(panBy(s.world, screen(), view, dx, dy)),
    zoom: (factor, px, py) => moveView(zoomAt(s.world, screen(), view, factor, px, py)),
    hover: (p) => (pointer = p),
    pans: empty,
  });

  const pause = (on: boolean) => {
    if (on === paused) return;
    paused = on;
    if (on) queue = [];
    else input.resync();
  };

  startLoop({
    perSecond: () => (paused ? 0 : ticksPerSecond(s.clock, s.tick)),
    before: applyQueued,
    step: () => {
      const rate = ticksPerSecond(s.clock, s.tick);
      step(s);
      return ticksPerSecond(s.clock, s.tick) !== rate;
    },
    draw: (alpha, now) => {
      watchStation();
      if (follow) followView();
      strip.update(s, paused);
      const hover = pointer && cellAt(pointer.x, pointer.y);
      if (pointer && hover) label.show(hoverName(s, hover.x, hover.y), pointer.x, pointer.y);
      else label.hide();
      drawWorld(ctx, s, view, screen(), { alpha, now: still ? 0 : now, still, hover });
    },
  });

  if (import.meta.env.DEV) {
    window.rmv = {
      state: () => s,
      send,
      advance(ticks) {
        applyQueued();
        for (let i = 0; i < ticks; i++) step(s);
      },
      view: setView,
      paper(kind, page) {
        if (kind) openPaper(kind, paperCtx, page);
        else closePaper();
      },
      pause,
      still(on) {
        still = on;
      },
      setState(next) {
        s = next;
        lastAt = s.scientist.at;
      },
    };
  }
}
