// The yard's drawing table (SPEC 8.12, 18.6): her plan on a sheet, pencilled on, and the yard's estimate beside
// it. The pencil's list is sim/drawing.ts; the yard's rules and prices are sim/refit.ts; signing is the command
// `refit`.

import { FIT as PRICE, PATTERNS, ROOM_KINDS } from '../../content/refit.ts';
import type { FixtureKind, RoomKind } from '../../content/ships/format.ts';
import { say } from '../../content/text/text.ts';
import { freshId } from '../../sim/builder.ts';
import { ashore } from '../../sim/commands.ts';
import { cargoTons } from '../../sim/course.ts';
import { fixtureAt, roomAt } from '../../sim/deck.ts';
import { changed, draw, pencil, redo, rubOut, undo, type Changed, type Pencil } from '../../sim/drawing.ts';
import { planOf } from '../../sim/plans.ts';
import { movable, planRefit, refitRefused, skinOf, type RefitPlan } from '../../sim/refit.ts';
import type { Command, GameState, Node, RefitChange } from '../../sim/state.ts';
import { yardHere } from '../../sim/yard.ts';
import { cameraLayout, clampCamera, FIT, type Camera, type Viewport } from '../../render/camera.ts';
import { drawDecks, type ShipLook } from '../../render/deck.ts';
import { arrange, tileAtPoint, type DeckLayout } from '../../render/layout.ts';
import { bindCamera } from '../camera.ts';
import { sayIn } from '../words.ts';
import { drawEstimate, type EstimateAsk } from './estimate.ts';
import { drawMarks, type TableTool } from './marks.ts';

export interface DrawingTable {
  root: HTMLElement;
  /** Go up to the table. `changes` starts the sheet with a list already pencilled (a scene); without it, the sheet is as she left it. */
  open(s: GameState, changes?: readonly RefitChange[]): void;
  close(): void;
  isOpen(): boolean;
  /** Each frame: redraw if what it shows has changed, and put the pencil down if she is no longer ashore at a yard. */
  update(s: GameState): void;
}

type WallTo = 'wall' | 'floor' | 'door';
type TileChange = Extract<RefitChange, { k: 'tile' }>;

const TOOLS: TableTool[] = ['walls', 'fittings', 'rooms'];
const WALLS: WallTo[] = ['wall', 'floor', 'door'];

function el<K extends keyof HTMLElementTagNameMap>(tag: K, cls: string, parent?: HTMLElement, text?: string): HTMLElementTagNameMap[K] {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (text !== undefined) e.textContent = text;
  parent?.appendChild(e);
  return e;
}

function button(parent: HTMLElement, label: string, on: () => void, cls = ''): HTMLButtonElement {
  const b = el('button', cls, parent, label);
  b.addEventListener('click', on);
  return b;
}

/** A drawing, as the builder draws a ship: her name, no wear, no cargo. */
const LOOK = (name: string): ShipLook => ({
  name,
  wear: () => null,
  cargo: [],
  hold: 0,
  mail: [],
  supplies: { fuel: 1, reserve: 0, rations: 1, spares: Array.from({ length: 14 }, () => 'used' as const), racks: 14, medical: 1, casks: 0.5 },
});

/** The plan on the sheet: in port where, and as she is. */
const sheetOf = (s: GameState): string => `${s.ship.docked}|${s.ship.decksKey}`;
/** Everything else the estimate and the red pencil read from the game. */
const watchOf = (s: GameState): string => `${sheetOf(s)}|${s.money}|${s.yardUntil}|${cargoTons(s)}|${s.people.length}|${s.alerts.length}|${s.event !== null}`;
const sameTile = (a: Node | null, b: Node | null): boolean => a === b || (!!a && !!b && a.deck === b.deck && a.x === b.x && a.y === b.y);

export function createDrawingTable(host: HTMLElement, command: (cmd: Command) => void): DrawingTable {
  const root = el('div', 'overlay drawing-table', host);
  root.hidden = true;
  const pencils = el('aside', 'pencils slip', root);
  const sheet = el('main', 'sheet', root);
  const canvas = el('canvas', '', sheet);
  const ctx = canvas.getContext('2d')!;
  const block = el('div', 'title-block', sheet);
  const title = el('div', 'name', block);
  const sub = el('div', 'sub', block);
  const estimate = el('aside', 'estimate slip', root);

  let last: GameState | null = null;
  let sheetKey = '';
  let watched = '';
  let p: Pencil = pencil();
  let tool: TableTool = 'walls';
  let wallTo: WallTo = 'floor';
  let fitKind: FixtureKind | null = null;
  let roomKind: RoomKind = 'hold';
  let chosenFixture: string | null = null;
  let chosenRoom: string | null = null;
  let hover: Node | null = null;
  let rect: { deck: number; x0: number; y0: number; x1: number; y1: number } | null = null;
  let note = '';
  /** A stroke of bulkheads while the button is held: the pencil before it and the tiles drawn. */
  let stroke: { base: Pencil; tiles: TileChange[] } | null = null;
  /** A fitting dragged: the pencil before it, where it was pressed, and where on it. */
  let drag: { base: Pencil; id: string; from: Node; grab: { x: number; y: number } } | null = null;
  let r: RefitPlan | null = null;
  let refused: string | null = null;
  let ch: Changed = { tiles: [], fixtures: [], ghosts: [], rooms: [] };
  let skin: boolean[] = [];
  let camera: Camera = FIT;
  let viewport: Viewport = { a: { arrangement: 'side', decks: [], w: 1, h: 1 }, width: 1, height: 1 };
  let layout: DeckLayout = cameraLayout(viewport, camera);
  let dpr = 1;

  const relayout = () => {
    if (!r) return;
    const w = sheet.clientWidth;
    const h = sheet.clientHeight;
    const a = arrange(r.plan, w, h);
    if (a.arrangement !== viewport.a.arrangement) camera = FIT;
    viewport = { a, width: w, height: h };
    camera = clampCamera(viewport, camera);
    layout = cameraLayout(viewport, camera);
  };

  const drawSheet = () => {
    if (!r || !last) return;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    drawDecks(ctx, r.plan, layout, LOOK(last.ship.name), 'clear');
    drawMarks(ctx, r.plan, layout, { tool, changed: ch, problems: r.problems, skin, chosenFixture, chosenRoom, hover, rect });
  };

  const ask: EstimateAsk = {
    sign: () => {
      command({ c: 'refit', changes: p.now });
      close();
    },
    away: () => close(),
    find: (problem) => cam.centre(problem.deck, problem.x, problem.y),
  };

  /** Everything after the pencil or the game changed: the plan drawn, its red pencil and estimate, and what is chosen. */
  const recompute = () => {
    const s = last!;
    r = planRefit(s, p.now);
    refused = refitRefused(s, p.now);
    const before = planOf(s);
    ch = changed(before, r.plan);
    skin = skinOf(s.ship.plan, before);
    if (!r.plan.fixtures.some((f) => f.id === chosenFixture)) chosenFixture = null;
    if (!r.plan.rooms.some((x) => x.id === chosenRoom)) chosenRoom = null;
    title.textContent = say('table.title');
    sub.textContent = sayIn(s, 'table.sub', { ship: s.ship.name, place: `#l${s.ship.docked}` });
    drawEstimate(estimate, s, r, refused, ask);
    relayout();
  };

  /** `more` drawn after `from` as one step. A refusal is the note, and nothing is drawn. True if drawn. */
  const put = (more: RefitChange[], from = p): boolean => {
    const res = draw(from, last!, more);
    if (res.refused) {
      note = say('check.' + res.refused.rule, res.refused.slots ?? {});
      return false;
    }
    p = res.pencil;
    note = '';
    recompute();
    return true;
  };

  const show = () => {
    renderPencils();
    drawSheet();
  };

  const turnPage = (next: Pencil) => {
    p = next;
    note = '';
    recompute();
    show();
  };

  const turn = () => {
    const f = r?.plan.fixtures.find((x) => x.id === chosenFixture);
    if (f) put([{ k: 'move', id: f.id, deck: f.deck, x: f.x, y: f.y, turn: 1 }]);
    show();
  };

  const takeOut = () => {
    if (chosenFixture && put([{ k: 'remove', id: chosenFixture }])) chosenFixture = null;
    show();
  };

  const strike = () => {
    if (chosenRoom && put([{ k: 'unroom', id: chosenRoom }])) chosenRoom = null;
    show();
  };

  const pickKind = (kind: RoomKind) => {
    roomKind = kind;
    const room = r?.plan.rooms.find((x) => x.id === chosenRoom);
    if (room) put([{ k: 'room', id: room.id, kind, deck: room.deck, x: room.x, y: room.y, w: room.w, h: room.h }]);
    show();
  };

  const setTool = (t: TableTool) => {
    tool = t;
    note = '';
    stroke = null;
    drag = null;
    rect = null;
    show();
  };

  const renderPencils = () => {
    pencils.replaceChildren();
    const tools = el('div', 'row', pencils);
    for (const t of TOOLS) button(tools, say(`table.tool.${t}`), () => setTool(t), t === tool ? 'on' : '');
    el('p', 'help', pencils, say(`table.help.${tool}`));
    if (note) el('p', 'warn', pencils, note);

    if (tool === 'walls') {
      const row = el('div', 'row', pencils);
      for (const w of WALLS) {
        button(row, say(`table.wall.${w}`), () => {
          wallTo = w;
          show();
        }, w === wallTo ? 'on' : '');
      }
    } else if (tool === 'fittings') {
      const row = el('div', 'row', pencils);
      button(row, say('table.turn'), turn).disabled = !chosenFixture;
      button(row, say('table.out'), takeOut).disabled = !chosenFixture;
      el('div', 'what', pencils, say('table.new'));
      const list = el('div', 'kinds', pencils);
      for (const kind of Object.keys(PATTERNS) as FixtureKind[]) {
        const w = PRICE[kind]!;
        const b = button(list, say('fixture.' + kind), () => {
          fitKind = fitKind === kind ? null : kind;
          show();
        }, kind === fitKind ? 'on' : '');
        el('span', 'price', b, say('table.price', { price: w.price, hours: w.hours }));
      }
    } else {
      el('div', 'what', pencils, say('table.kinds'));
      const list = el('div', 'kinds', pencils);
      for (const kind of ROOM_KINDS) button(list, say('room.' + kind), () => pickKind(kind), kind === roomKind ? 'on' : '');
      button(pencils, say('table.strike'), strike).disabled = !chosenRoom;
    }

    const foot = el('div', 'row foot', pencils);
    button(foot, say('table.undo'), () => turnPage(undo(p))).disabled = p.past.length === 0;
    button(foot, say('table.redo'), () => turnPage(redo(p))).disabled = p.future.length === 0;
    button(foot, say('table.clear'), () => turnPage(rubOut(p))).disabled = p.now.length === 0;
  };

  // The canvas: the camera's wheel, middle and right drag, a left drag off the decks, and keys; the left button
  // on a deck is the pencil's.
  const resize = () => {
    if (root.hidden) return;
    dpr = Math.min(2, window.devicePixelRatio || 1);
    canvas.width = Math.round(sheet.clientWidth * dpr);
    canvas.height = Math.round(sheet.clientHeight * dpr);
    relayout();
    drawSheet();
  };
  new ResizeObserver(resize).observe(sheet);
  const cam = bindCamera({
    canvas,
    viewport: () => viewport,
    camera: () => camera,
    set: (c) => {
      camera = clampCamera(viewport, c);
      layout = cameraLayout(viewport, camera);
      drawSheet();
    },
    empty: (px, py) => tileAtPoint(layout, px, py) === null,
  });

  const tileUnder = (e: MouseEvent) => {
    const b = canvas.getBoundingClientRect();
    return tileAtPoint(layout, e.clientX - b.left, e.clientY - b.top);
  };

  const strokeAt = (n: Node) => {
    if (!stroke || stroke.tiles.some((t) => sameTile(t, n))) return;
    const t: TileChange = { k: 'tile', deck: n.deck, x: n.x, y: n.y, to: wallTo };
    if (put([...stroke.tiles, t], stroke.base)) stroke.tiles.push(t);
  };

  const dragTo = (n: Node) => {
    if (!drag) return;
    if (sameTile(n, drag.from)) {
      p = drag.base;
      note = '';
      recompute();
    } else put([{ k: 'move', id: drag.id, deck: n.deck, x: n.x - drag.grab.x, y: n.y - drag.grab.y }], drag.base);
  };

  const fittingAt = (n: Node) => {
    if (fitKind) {
      const had = r!.plan.fixtures.map((f) => f.id);
      if (put([{ k: 'add', kind: fitKind, deck: n.deck, x: n.x, y: n.y }])) {
        chosenFixture = r!.plan.fixtures.find((f) => !had.includes(f.id))?.id ?? null;
        fitKind = null;
      }
      return;
    }
    const f = fixtureAt(r!.plan, n);
    chosenFixture = null;
    if (!f) return;
    if (!movable(f)) note = say('check.refit.fixedFixture', { fixture: '@fixture.' + f.kind });
    else {
      chosenFixture = f.id;
      drag = { base: p, id: f.id, from: n, grab: { x: n.x - f.x, y: n.y - f.y } };
    }
  };

  const roomBox = (b: { deck: number; x0: number; y0: number; x1: number; y1: number }) => {
    const plan = r!.plan;
    if (b.x0 === b.x1 && b.y0 === b.y1) {
      const room = roomAt(plan, { deck: b.deck, x: b.x0, y: b.y0 });
      chosenRoom = room?.id ?? null;
      if (room) roomKind = room.kind;
      return;
    }
    const box = { deck: b.deck, x: Math.min(b.x0, b.x1), y: Math.min(b.y0, b.y1), w: Math.abs(b.x1 - b.x0) + 1, h: Math.abs(b.y1 - b.y0) + 1 };
    const room = plan.rooms.find((x) => x.id === chosenRoom);
    const id = room?.id ?? freshId(r!.decks, roomKind);
    if (put([{ k: 'room', id, kind: room?.kind ?? roomKind, ...box }])) chosenRoom = id;
  };

  canvas.addEventListener('pointerdown', (e) => {
    if (e.button !== 0 || !r) return;
    const n = tileUnder(e);
    if (!n) return;
    canvas.setPointerCapture(e.pointerId);
    if (tool === 'walls') {
      stroke = { base: p, tiles: [] };
      strokeAt(n);
    } else if (tool === 'fittings') fittingAt(n);
    else rect = { deck: n.deck, x0: n.x, y0: n.y, x1: n.x, y1: n.y };
    show();
  });

  canvas.addEventListener('pointermove', (e) => {
    const n = tileUnder(e);
    if (sameTile(n, hover)) return;
    hover = n;
    if (n && e.buttons & 1) {
      if (stroke) strokeAt(n);
      else if (drag) dragTo(n);
      else if (rect && n.deck === rect.deck) {
        rect.x1 = n.x;
        rect.y1 = n.y;
      }
      if (stroke || drag) renderPencils();
    }
    drawSheet();
  });

  const finish = () => {
    stroke = null;
    drag = null;
    if (rect) {
      const b = rect;
      rect = null;
      roomBox(b);
      show();
    }
  };
  canvas.addEventListener('pointerup', finish);
  canvas.addEventListener('pointercancel', finish);
  canvas.addEventListener('pointerleave', () => {
    hover = null;
    drawSheet();
  });

  // Keys while the table is open, taken before the game's own (input.ts) hears them; the dev panel's still passes.
  window.addEventListener(
    'keydown',
    (e) => {
      if (root.hidden || e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement || e.key === '`' || e.code === 'Backquote') return;
      e.stopPropagation();
      const mod = e.metaKey || e.ctrlKey;
      if (mod && e.key.toLowerCase() === 'z') {
        e.preventDefault();
        turnPage(e.shiftKey ? redo(p) : undo(p));
      } else if (mod) return;
      else if (e.key === '1' || e.key === '2' || e.key === '3') setTool(TOOLS[Number(e.key) - 1]!);
      else if (e.key === 'r' || e.key === 'R') turn();
      else if (e.key === 'Delete' || e.key === 'Backspace') {
        e.preventDefault();
        if (tool === 'fittings') takeOut();
        else if (tool === 'rooms') strike();
      } else if (e.key === 'Escape') close();
      else if (cam.key(e)) e.preventDefault();
    },
    true,
  );

  function close() {
    root.hidden = true;
    stroke = null;
    drag = null;
    rect = null;
    hover = null;
  }

  /** A different sheet: a fresh pencil, and nothing chosen. */
  const fresh = (s: GameState, changes?: readonly RefitChange[]) => {
    sheetKey = sheetOf(s);
    p = pencil(changes);
    chosenFixture = null;
    chosenRoom = null;
    note = '';
    stroke = null;
    drag = null;
    rect = null;
  };

  return {
    root,
    open(s, changes) {
      last = s;
      if (changes || sheetOf(s) !== sheetKey) fresh(s, changes);
      watched = watchOf(s);
      camera = FIT;
      root.hidden = false;
      recompute();
      resize();
      renderPencils();
    },
    close,
    isOpen: () => !root.hidden,
    update(s) {
      if (root.hidden) return;
      if (!ashore(s) || !yardHere(s)) return close();
      last = s;
      if (sheetOf(s) !== sheetKey) fresh(s);
      const w = watchOf(s);
      if (w === watched) return;
      watched = w;
      recompute();
      show();
    },
  };
}
