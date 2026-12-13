// A run in the page: the state, its record, the frame loop, keys and the pointer turned into commands, the camera,
// the strip, hover, the papers, and (in the dev server) the hooks scenes, the tour, and throwaway checks drive it
// by (`window.rmv`). Commands are queued and applied at the next tick boundary; one applied is recorded at the
// tick it landed on.
//
// The pause is the page's, not the run's (SPEC 4.3): paused, no ticks run and no command is queued, but looking,
// scrolling, zooming, hover, and reading the papers go on. Letting go of the pause sends what the held keys say.
// The pace is the clock's (`ticksPerSecond`): the player's speed, or the night's while the scientist sleeps.
// The camera is the page's too, kept in `results-may-vary/view` with each save. A run from the form opens on the
// whole island and moves in on the scientist before the clock starts (SPEC 19.2, ui/opening.ts); any key or click
// lands it at once (that key or click does nothing else).
//
// The bench (SPEC 10.1, ui/bench/): at the workbench with no work under way there, the benchtop comes out instead of
// the workbench's paper, and the clock stops (the page's pause) until it is put away. Put away (Esc) with nothing
// filled, the pause goes back to what it was and nothing is sent; closed with the lid on, the page lets go of the
// pause and then sends the one `build` carrying the whole arrangement and its fills (put away with fills made, the
// one `fill`; an act on its sheet, its one command), then opens the workbench's paper. While it is out the page's
// keys don't act.
//
// The hand (SPEC 19.3, 7.4): its tag at the foot of the screen, F, G, and R, and what a click does with it
// (render/overlay.ts `pointing`). Cage tags hang beside the rack, the pen, and the chamber's subject. The device rack
// is reached from the workbench: a device on it is taken up with a click standing there, and any other click on the
// rack or a device hung on it is a click on the workbench.
//
// The save (SPEC 4.7, 18.7), for a run that `saves` (from the form, a file, the slot, or `?seed=`; never a scene):
// at its start, when a new day begins at 06:00, when the player pauses (the stand-in for quitting from the pause),
// and when the page is hidden or closed; a save the browser refused is told on a slip. Never once the run has ended.
//
// The ending (SPEC 4.6): the clock stops at the tick the run ended (no tick is taken after it), the save is deleted, the cutaway holds on the scientist for 3 real
// seconds, then the application's file copy drops (ui/ending.ts); *New application* opens a fresh form.

import { makeStore, startLoop } from '@html-games/core/platform';
import type { ToolId } from '../content/bench.ts';
import { USABLE } from '../content/fixtures.ts';
import { say } from '../content/text/index.ts';
import { clampView, fitView, OPENING_PPC, panBy, screenToCell, zoomAt, type Screen, type View } from '../render/camera.ts';
import { drawWorld } from '../render/draw.ts';
import { cageAt, cageOf, pointing, thingAt } from '../render/overlay.ts';
import { boxOf, feetCell, type Body } from '../sim/body.ts';
import { ticksPerSecond, timeOf } from '../sim/clock.ts';
import { harmState } from '../sim/harm.ts';
import { hearHeld, hearNoises, type Heard } from '../sim/hearing.ts';
import { applyCommand, type Command } from '../sim/commands.ts';
import { newGame } from '../sim/newGame.ts';
import type { GameState, Recorded, Setup } from '../sim/state.ts';
import { heldPieces } from '../sim/hook/pieces.ts';
import { arrange, type Arranged, type Want } from '../sim/hook/router.ts';
import type { Build } from '../sim/hook/types.ts';
import { hashState, step } from '../sim/step.ts';
import { fixtureAt, fixtureBy, standable, type Fixture } from '../sim/world.ts';
import { makeBenchtop } from '../ui/bench/index.ts';
import { makeCageTag } from '../ui/cageTag.ts';
import { makeCaptions } from '../ui/captions.ts';
import { endingView, showEnding } from '../ui/ending.ts';
import { makeHandTag } from '../ui/handTag.ts';
import { hoverName, makeHoverLabel } from '../ui/hover.ts';
import { openingView } from '../ui/opening.ts';
import { closePaper, openPaper, openPaperKind, type PaperContext, type PaperKind } from '../ui/papers/index.ts';
import { canRead, guessesOf } from '../ui/papers/pages.ts';
import { makeSlip } from '../ui/slip.ts';
import { makeStrip } from '../ui/strip.ts';
import { liveSound } from './audio.ts';
import { bindInput, type Action } from './input.ts';
import { clearRun, saveFile, saveRun, saveRunClosing } from './saves.ts';
import { VERSION } from './version.ts';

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
  /** Saved into the run's one slot (a run from the form, a file, the slot, or `?seed=`); a scene never is. */
  saves?: boolean;
  /** Open on the whole island and move in on the scientist before the clock starts (a new run from the form). */
  opening?: boolean;
  /** The benchtop out at the start: empty (null), with this arrangement laid out, or on this device opened again. */
  bench?: Build | null | { device: number };
}

/** The dev server's hooks on a run (`window.rmv`). */
interface DevHooks {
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
  /** Pin open the cage tag of the cage this body is in (the rack, the pen, the chamber), or put it away (null). */
  tag(body: number | null): void;
  /** The state's hash now. */
  hash(): string;
  /** The run's command record (the live list: read it, don't change it). */
  record(): readonly Recorded[];
  /** The dev panel's pace: the clock's own ticks a second times this (1, the default, is the clock's own). */
  rate(times: number): void;
  /** Stop saving, empty the slot, and open a fresh form (the dev panel's reset). */
  reset(): void;
  /**
   * Bring the benchtop out empty (null), with an arrangement laid out, or on a device opened again (`{ device }`: in
   * hand or lying on the bench); or put it away without building (false: as PUT IT AWAY, the fills made sent).
   */
  bench(arrangement: Build | null | false | { device: number }): void;
  /** Put a source on a tool at the benchtop, as a drop there would: a vial's or pack's id (from the stores, the case, or a tool), or the grip on the case. */
  onTool(tool: ToolId, source: number | 'grip'): void;
  /** An arrangement of the pieces and sources held that does what `want` asks, with its fills (sim/hook/router.ts), or null: for scripts. */
  arrange(want: Want): Arranged | null;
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

/** At an ending, how long the cutaway holds on the scientist before the file copy drops, ms *(tuning)*; and how close. */
const HOLD_MS = 3000;
const HOLD_PPC = 24;

/** The page's own store: the camera (`results-may-vary/view`). */
export const pageStore = makeStore('results-may-vary');

export function startRun(root: HTMLElement, opts: RunOptions): void {
  const canvas = root.querySelector<HTMLCanvasElement>('canvas.view')!;
  const stripEl = root.querySelector<HTMLElement>('.strip')!;
  const layer = root.querySelector<HTMLElement>('.papers')!;
  const ctx = canvas.getContext('2d')!;
  // Sound (SPEC 19.6): heard from the sim, played once the player has clicked or pressed a key, and captioned.
  const audio = liveSound(document);
  const strip = makeStrip(stripEl, audio);
  const captions = makeCaptions(root);
  const label = makeHoverLabel(root);
  const slip = makeSlip(root);
  const cageTag = makeCageTag(root);

  let s = opts.state ?? newGame(opts.setup);
  const record: Recorded[] = [...(opts.record ?? [])];
  let queue: Command[] = [];
  let paused = opts.paused ?? false;
  let still = false;
  /** The dev panel's pace, times the clock's (1 outside the dev server). */
  let times = 1;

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
  /** The view centred on a body, at this zoom. */
  const centredOn = (b: Body, ppc: number): View => clampView(s.world, screen(), { cx: b.x / 1000, cy: b.y / 1000 - boxOf(b.species, b.mass).h / 2, ppc });
  /** The view centred on the body the scientist drives, at this zoom. */
  const onScientist = (ppc: number): View => centredOn(s.bodies[s.scientist.body]!, ppc);
  const followView = () => (view = onScientist(view.ppc));

  // The opening: its start (the first frame's time) while under way; null once landed, or for a run without one.
  let opening: { start: number | null } | null = opts.opening ? { start: null } : null;
  const land = () => {
    opening = null;
    fit = false;
    follow = true;
    view = onScientist(OPENING_PPC);
    input.resync();
  };
  const skipOpening = (e: Event) => {
    if (!opening) return;
    e.stopPropagation();
    land();
  };
  window.addEventListener('keydown', skipOpening, true);
  window.addEventListener('pointerdown', skipOpening, true);

  const resize = () => {
    const dpr = window.devicePixelRatio || 1;
    canvas.width = Math.round(canvas.clientWidth * dpr);
    canvas.height = Math.round(canvas.clientHeight * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    view = fit ? fitView(s.world, screen()) : clampView(s.world, screen(), view);
  };
  resize();
  window.addEventListener('resize', resize);

  // Each tick's noises, as heard then, gathered until the frame draws. Once the run has ended no tick is taken.
  let once: Heard[] = [];
  const tick = () => {
    if (s.ending) return;
    step(s);
    once.push(...hearNoises(s));
  };

  const applyQueued = () => {
    for (const cmd of queue) if (applyCommand(s, cmd)) record.push({ at: s.tick, cmd });
    queue = [];
  };
  const send = (cmd: Command) => {
    if (!paused && !s.ending && !opening) queue.push(cmd);
  };
  const handTag = makeHandTag(root, send);

  /**
   * Save the run and the camera, unless it doesn't save or has ended; a refusal is told on a slip. Closing (a
   * reload, a closed tab), the store's write would be abandoned with the page, so it is kept at once instead.
   */
  const save = (closing = false) => {
    if (!opts.saves || s.ending) return;
    pageStore.set('view', fit ? 'fit' : view);
    if (closing) saveRunClosing(s, record, guessesOf(s.setup.seed));
    else void saveRun(s, record, guessesOf(s.setup.seed)).then((ok) => ok || slip.show(say('save.failed')));
  };
  let day = timeOf(s.tick).day;
  document.addEventListener('visibilitychange', () => document.visibilityState === 'hidden' && save());
  window.addEventListener('pagehide', () => save(true));

  const paperCtx: PaperContext = { state: () => s, send, paused: () => paused, fileCopy: () => saveFile(s, record, guessesOf(s.setup.seed)), layer, bench: () => benchtop.open() };
  if (opts.paper) openPaper(opts.paper.kind, paperCtx, opts.paper.page);
  // The benchtop: the pause it found when it came out, given back when it is put away with nothing sent.
  let pausedBefore = false;
  const benchtop = makeBenchtop(root, {
    state: () => s,
    opened() {
      pausedBefore = paused;
      closePaper();
      cageTag.pin(null);
      pause(true);
    },
    closed(cmd) {
      if (!cmd) return pause(pausedBefore);
      pause(false);
      send(cmd);
      openPaper('workbench', paperCtx);
    },
  });
  /** A station's own screen: the benchtop at a workbench with nothing under way there, else the station's paper. */
  const openStation = (kind: PaperKind) => {
    if (kind === 'workbench' && !s.hook.bench) benchtop.open();
    else openPaper(kind, paperCtx);
  };
  // A station's paper opens when the scientist starts working there (`at` set), by E, a click, or a walk's end.
  let lastAt = s.scientist.at;
  const watchStation = () => {
    const at = s.scientist.at;
    if (at === lastAt) return;
    lastAt = at;
    const station = fixtureBy(s, at);
    const kind = station ? STATION_PAPER[station.kind] : undefined;
    if (kind) openStation(kind);
  };
  /** The station the scientist is working at, if it is this fixture (or any, when none is given). */
  const workingAt = (f?: Fixture) => {
    const at = s.scientist.at;
    return f === undefined || f.id === at ? fixtureBy(s, at) : null;
  };

  // The pointer: the point in cells under it (a body is found by its drawn figure), and what a click there means.
  let pointer: { x: number; y: number } | null = null;
  const pointAt = (px: number, py: number) => screenToCell(view, screen(), px, py);
  /** Where a click on this cell sends the scientist: the cell, the floor under it, or the place above rock. */
  const standingPlace = (x: number, y: number) => {
    const b = s.bodies[s.scientist.body]!;
    const h = boxOf(b.species, b.mass).h;
    for (const dy of [0, 1, 2, -1]) if (standable(s, x, y + dy, h)) return { x, y: y + dy };
    return null;
  };
  const click = (px: number, py: number) => {
    if (paperAtPress) return;
    cageTag.pin(null);
    const at = pointAt(px, py);
    const c = { x: Math.floor(at.x), y: Math.floor(at.y) };
    const t = thingAt(s, at.x, at.y);
    // The scientist stands in the cell of what they work at, in front of it: a click on them is a click on it.
    const behind = 'body' in t && t.body.id === s.scientist.body ? fixtureAt(s, c.x, c.y) : null;
    // The rack is the workbench's: a hung device taken up there, else a click on the workbench.
    const hung = 'device' in t && t.device.where === 'rack';
    if (hung) {
      const p = pointing(s, at.x, at.y);
      if (p?.act === 'pickup') return send({ c: 'pickup', device: p.device });
    }
    const onRack = hung || ('fixture' in t && t.fixture.kind === 'deviceRack');
    const f = onRack ? (s.fixtures.find((x) => x.kind === 'workbench') ?? null) : 'fixture' in t ? t.fixture : behind;
    if (f && f.use && USABLE.includes(f.kind)) {
      const paper = STATION_PAPER[f.kind];
      if (paper && workingAt(f)) return openStation(paper);
      const here = feetCell(s.bodies[s.scientist.body]!);
      if (here.x === f.use!.x && here.y === f.use!.y) return send({ c: 'use', fixture: f.id });
      return send({ c: 'goto', x: f.use!.x, y: f.use!.y, use: f.id });
    }
    // The hand: fire, take up, exchange, set down; or a cage's tag.
    const p = pointing(s, at.x, at.y);
    if (p?.act === 'tag') return cageTag.pin(p.cage);
    if (p?.act === 'fire') return send({ c: 'fire', at: p.at });
    if (p?.act === 'exchange') return send({ c: 'exchange', device: p.device });
    if (p?.act === 'drop') return send({ c: 'drop' });
    if (p?.act === 'take') return send(p.device !== undefined ? { c: 'take', device: p.device } : { c: 'take', body: p.body! });
    const to = standingPlace(c.x, c.y);
    if (to) send({ c: 'goto', x: to.x, y: to.y });
  };
  /** Open sky or rock: a left drag there scrolls, a double-click there fits. */
  const empty = (px: number, py: number) => {
    const at = pointAt(px, py);
    return 'cell' in thingAt(s, at.x, at.y);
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
    if (benchtop.isOpen()) return;
    const sc = screen();
    const mid = { x: sc.w / 2, y: sc.top + (sc.h - sc.top) / 2 };
    switch (a) {
      case 'use': {
        const station = workingAt();
        const paper = station && STATION_PAPER[station.kind];
        if (paper) openStation(paper);
        else send({ c: 'use' });
        return;
      }
      case 'fire':
        return send({ c: 'fire' });
      case 'take':
        return send(s.scientist.hand ? { c: 'drop' } : { c: 'take' });
      case 'dial':
        return send({ c: 'dial' });
      case 'switch':
        return send({ c: 'switch' });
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
        else if (canRead(s)) openPaper('notebook', paperCtx);
        else slip.show(say('papers.book.unreadable'));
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
    if (on) {
      queue = [];
      save();
    } else input.resync();
  };

  // The ending: the clock stopped, the save deleted, the camera on the scientist, and after the hold the file copy.
  let ended = false;
  const end = () => {
    ended = true;
    queue = [];
    closePaper();
    cageTag.pin(null);
    if (opts.saves) void clearRun().then((ok) => ok || slip.show(say('save.notCleared')));
    // The scientist where they lie: their own body if it is the one that died, else the body they drive.
    const own = s.bodies[0]!;
    const b = harmState(own) === 'dead' ? own : s.bodies[s.scientist.body]!;
    moveView(centredOn(b, Math.max(view.ppc, HOLD_PPC)));
    const v = endingView(s)!;
    window.setTimeout(() => showEnding(root, v, s.setup, VERSION, () => location.assign(location.pathname)), HOLD_MS);
  };

  save();
  if (opts.bench !== undefined) benchtop.open(opts.bench);
  startLoop({
    perSecond: () => (paused || s.ending || opening ? 0 : ticksPerSecond(s.clock, s.tick) * times),
    before: applyQueued,
    step: () => {
      const rate = ticksPerSecond(s.clock, s.tick);
      tick();
      return s.ending !== null || ticksPerSecond(s.clock, s.tick) !== rate;
    },
    draw: (alpha, now) => {
      if (s.ending && !ended) end();
      if (opening) {
        opening.start ??= now;
        const v = openingView(fitView(s.world, screen()), onScientist(OPENING_PPC), now - opening.start);
        if (v) view = v;
        else land();
      }
      watchStation();
      if (follow) followView();
      // A new day has begun (the scientist woke at 06:00, or worked through it): the dawn's save.
      const today = timeOf(s.tick).day;
      if (today !== day) {
        day = today;
        save();
      }
      if (openPaperKind() === 'notebook' && !canRead(s)) closePaper();
      strip.update(s, paused, benchtop.isOpen());
      handTag.update(s, paused);
      const hover = pointer && pointAt(pointer.x, pointer.y);
      const tagged = cageTag.update(s, hover ? cageAt(s, hover.x, hover.y) : null, view, screen());
      if (pointer && hover && !tagged) label.show(hoverName(s, hover.x, hover.y), pointer.x, pointer.y);
      else label.hide();
      drawWorld(ctx, s, view, screen(), { alpha, now: still ? 0 : now, still, hover });
      const held = hearHeld(s);
      audio.update(held, once);
      captions.update(held, once, view, screen(), now);
      once = [];
    },
  });

  if (import.meta.env.DEV) {
    window.rmv = {
      state: () => s,
      send,
      advance(ticks) {
        applyQueued();
        for (let i = 0; i < ticks; i++) tick();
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
      tag(id) {
        const b = s.bodies.find((x) => x.id === id);
        cageTag.pin(b ? cageOf(s, { body: b }) : null);
      },
      hash: () => hashState(s),
      record: () => record,
      rate(n) {
        times = n;
      },
      reset() {
        opts.saves = false;
        void clearRun().then(() => location.assign(location.pathname));
      },
      bench(arrangement) {
        if (arrangement === false) benchtop.away();
        else benchtop.open(arrangement);
      },
      onTool: (tool, source) => benchtop.onTool(tool, source),
      arrange: (want) => arrange(heldPieces(s), want, s.hook.sources),
    };
  }
}
