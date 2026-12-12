// The papers over the cutaway (SPEC 19.5): the workbench's sheet, the console's clipboard, and the notebook. DOM
// sheets that look like paper, a clipboard, a bound book; one out at a time. Put down with Esc or a click outside
// (a press and release outside that doesn't move, watched on the window, so the canvas's own handling plays no
// part); dragged by any part that isn't a control, and left where they were dragged for the page's life. The
// cutaway goes on behind them. They read the state and `known`, never the deal, and act only by sending commands,
// which do nothing while paused; reading and pencilling go on.
//
// A paper redraws when what it shows changes (each sheet's `sig`), and between redraws updates its work-left lines
// in place (`live`), so a button under the pointer is not replaced mid-click.

import type { Command } from '../../sim/commands.ts';
import type { GameState } from '../../sim/state.ts';
import { CONSOLE } from './console.ts';
import { NOTEBOOK } from './notebook.ts';
import './papers.css';
import { WORKBENCH } from './workbench.ts';

export type PaperKind = 'workbench' | 'console' | 'notebook';

export interface PaperContext {
  /** The state as it is now. */
  state(): GameState;
  /** Send a command (queued for the next tick boundary; dropped while paused). */
  send(cmd: Command): void;
  paused(): boolean;
  /** Offer the run as a file (the notebook's fair copy, SPEC 18.7): the save, as it stands now. */
  fileCopy(): void;
  /** Open the benchtop (ui/bench/), from the workbench's paper. */
  bench(): void;
  /** The papers' layer, over the canvas. */
  layer: HTMLElement;
}

/** A kind of paper: what it shows, drawn into its root. */
export interface Sheet {
  /** What it shows, as a string: a change redraws it. Work left is not in it (that is `live`'s). */
  sig(ctx: PaperContext): string;
  /** Draw it; `redraw` asks for a fresh drawing (after a change of the paper's own, a choice or a page turned). Returns the in-place updater. */
  draw(ctx: PaperContext, root: HTMLElement, redraw: () => void): (() => void) | void;
  /** The notebook's page to open on. */
  turnTo?(page: string): void;
}

const SHEETS: Readonly<Record<PaperKind, Sheet>> = { workbench: WORKBENCH, console: CONSOLE, notebook: NOTEBOOK };

/** How often an open paper looks at the state, ms. */
const LOOK_MS = 150;
/** A press that moves more than this is a drag, not a click outside. */
const SLOP = 5;
/** What a press on starts no drag. */
const CONTROLS = 'button, a, input, select, textarea, [data-click]';

interface Open {
  kind: PaperKind;
  ctx: PaperContext;
  root: HTMLElement;
  sig: string;
  live: (() => void) | void;
  timer: number;
}

let open: Open | null = null;
/** Where each paper was left, for the page's life. */
const places: Partial<Record<PaperKind, { x: number; y: number }>> = {};

/** Keep a paper in its layer and put it where it was left (or where it first lies). */
function place(o: Open): void {
  const lw = o.ctx.layer.clientWidth;
  const lh = o.ctx.layer.clientHeight;
  const w = o.root.offsetWidth;
  const h = o.root.offsetHeight;
  const p = (places[o.kind] ??= o.kind === 'notebook' ? { x: (lw - w) / 2, y: (lh - h) / 2 } : { x: lw - w - 28, y: 16 });
  p.x = Math.round(Math.max(60 - w, Math.min(lw - 60, p.x)));
  p.y = Math.round(Math.max(0, Math.min(lh - 60, p.y)));
  o.root.style.left = `${p.x}px`;
  o.root.style.top = `${p.y}px`;
}

function redraw(): void {
  const o = open;
  if (!o) return;
  o.sig = SHEETS[o.kind].sig(o.ctx) + (o.ctx.paused() ? '|paused' : '');
  o.root.replaceChildren();
  o.live = SHEETS[o.kind].draw(o.ctx, o.root, redraw);
}

function look(): void {
  const o = open;
  if (!o) return;
  if (!o.root.isConnected) return closePaper();
  const sig = SHEETS[o.kind].sig(o.ctx) + (o.ctx.paused() ? '|paused' : '');
  if (sig !== o.sig) redraw();
  else o.live?.();
}

/**
 * Open a paper. For the notebook, `page` is `method`, `kind:<component kind>`, or `device:<number>` (by default
 * the page it was last open at). Opening the paper already out brings it to that page.
 */
export function openPaper(kind: PaperKind, ctx: PaperContext, page?: string): void {
  listen();
  if (page) SHEETS[kind].turnTo?.(page);
  if (open && open.kind === kind && open.ctx === ctx) {
    redraw();
    return;
  }
  closePaper();
  const root = document.createElement('div');
  root.className = `paper paper-${kind}`;
  root.dataset.paper = kind;
  ctx.layer.appendChild(root);
  open = { kind, ctx, root, sig: '', live: undefined, timer: window.setInterval(look, LOOK_MS) };
  redraw();
  place(open);
  grab(open);
}

export function closePaper(): void {
  if (!open) return;
  window.clearInterval(open.timer);
  open.root.remove();
  open = null;
}

/** The paper open now, or null. */
export function openPaperKind(): PaperKind | null {
  return open?.kind ?? null;
}

/** Dragging a paper by any part that isn't a control; a button pressed never takes the keyboard's focus (Space is the pause). */
function grab(o: Open): void {
  let press: { id: number; x: number; y: number; dx: number; dy: number; moving: boolean } | null = null;
  o.root.addEventListener('mousedown', (e) => {
    if ((e.target as Element).closest('button')) e.preventDefault();
  });
  o.root.addEventListener('pointerdown', (e) => {
    if (e.button !== 0 || (e.target as Element).closest(CONTROLS)) return;
    const p = places[o.kind]!;
    press = { id: e.pointerId, x: e.clientX, y: e.clientY, dx: e.clientX - p.x, dy: e.clientY - p.y, moving: false };
    // Held from the press, so its release reaches the paper wherever the pointer has gone by then.
    try {
      o.root.setPointerCapture(e.pointerId);
    } catch {
      // A synthetic pointer the page can't hold: the drag follows it while it is over the paper.
    }
  });
  o.root.addEventListener('pointermove', (e) => {
    if (!press || e.pointerId !== press.id) return;
    // A mouse moving with no button down has been let go somewhere the release never reached: not a drag.
    if (e.pointerType === 'mouse' && e.buttons === 0) {
      press = null;
      o.root.classList.remove('held');
      return;
    }
    if (!press.moving) {
      if (Math.abs(e.clientX - press.x) + Math.abs(e.clientY - press.y) < SLOP) return;
      press.moving = true;
      o.root.classList.add('held');
    }
    places[o.kind] = { x: e.clientX - press.dx, y: e.clientY - press.dy };
    place(o);
  });
  const end = (e: PointerEvent) => {
    if (!press || e.pointerId !== press.id) return;
    press = null;
    o.root.classList.remove('held');
  };
  o.root.addEventListener('pointerup', end);
  o.root.addEventListener('pointercancel', end);
}

let listening = false;
/** Esc and a click outside put the paper down; listened for on the window, once. */
function listen(): void {
  if (listening) return;
  listening = true;
  let outside: { x: number; y: number } | null = null;
  window.addEventListener('keydown', (e) => {
    if (e.code === 'Escape' && open) closePaper();
  });
  window.addEventListener(
    'pointerdown',
    (e) => {
      outside = open && !open.root.contains(e.target as Node) ? { x: e.clientX, y: e.clientY } : null;
    },
    true,
  );
  window.addEventListener(
    'pointerup',
    (e) => {
      const o = outside;
      outside = null;
      if (o && open && Math.abs(e.clientX - o.x) + Math.abs(e.clientY - o.y) < SLOP) closePaper();
    },
    true,
  );
  window.addEventListener('resize', () => open && place(open));
}
