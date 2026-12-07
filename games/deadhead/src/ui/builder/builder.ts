// The ship builder's screen (SPEC 8.12), a dev tool: paint tiles, draw rooms, place and shape fixtures, set
// the start, and add, move, resize, and remove decks, with the checks shown live on the plan, undo and redo,
// and save to the ship's file. The plan is drawn by render/, as in play; every edit is a sim/builder.ts
// function; the checks are sim/plan.ts's.

import { COMPONENTS, NEEDS_FIXTURES } from '../../content/ships/components.ts';
import { EXTERNAL_KINDS, INTERIOR_KINDS, type DeckPlanData, type FixtureKind, type RoomKind } from '../../content/ships/format.ts';
import { say } from '../../content/text/text.ts';
import * as B from '../../sim/builder.ts';
import { compilePlan, fixtureAt, index, inside, LEGEND, roomAt, type Plan, type Problem } from '../../sim/deck.ts';
import { checkPlan } from '../../sim/plan.ts';
import type { Node } from '../../sim/state.ts';
import { cameraLayout, centreOn, clampCamera, FIT, type Camera, type Viewport } from '../../render/camera.ts';
import { drawDecks, type ShipLook } from '../../render/deck.ts';
import { arrange, tileAtPoint, type DeckLayout } from '../../render/layout.ts';
import { bindCamera } from '../camera.ts';
import { drawOverlay } from './overlay.ts';

export interface ShipIO {
  list(): Promise<string[]>;
  load(id: string): Promise<{ name: string; data: DeckPlanData }>;
  save(id: string, source: string): Promise<void>;
}

type Tool = 'tiles' | 'rooms' | 'fixtures' | 'start' | 'decks';
type Mode = 'shape' | 'use' | 'move';

const TOOLS: Tool[] = ['tiles', 'rooms', 'fixtures', 'start', 'decks'];
const TILES = [' ', '#', '.', '+', 'O', 'H', 'L', '=', '~', '%'];
const ROOM_KINDS: RoomKind[] = ['bridge', 'cabin', 'quarters', 'mess', 'galley', 'stateroom', 'gallery', 'mailRoom', 'brig', 'magazine', 'medbay', 'head', 'corridor', 'workshop', 'suitRoom', 'airlock', 'sensorBay', 'hold', 'plant', 'engine', 'stores'];
const KINDS: FixtureKind[] = [...INTERIOR_KINDS, ...EXTERNAL_KINDS];
/** Tiles of margin shown round the frame, to paint into. */
const MARGIN = 3;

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

function select<T extends string>(parent: HTMLElement, options: { value: T; label: string }[], value: T, on: (v: T) => void): HTMLSelectElement {
  const s = el('select', '', parent);
  for (const o of options) {
    const opt = el('option', '', s, o.label);
    opt.value = o.value;
  }
  s.value = value;
  s.addEventListener('change', () => on(s.value as T));
  return s;
}

function labelled(parent: HTMLElement, label: string): HTMLElement {
  const row = el('label', 'row', parent);
  el('span', '', row, label);
  return row;
}

function numberInput(parent: HTMLElement, value: number, on: (v: number) => void): HTMLInputElement {
  const i = el('input', 'num', parent);
  i.type = 'number';
  i.value = String(value);
  i.addEventListener('change', () => {
    const v = Number(i.value);
    if (Number.isInteger(v)) on(v);
  });
  return i;
}

/** The builder draws a ship stocked: full tanks and stores, the racks full of used spares. */
const LOOK = (name: string): ShipLook => ({
  name,
  wear: () => null,
  cargo: [],
  hold: 0,
  mail: [],
  supplies: { fuel: 1, reserve: 0, rations: 1, spares: Array.from({ length: 14 }, () => 'used' as const), racks: 14, medical: 1, casks: 0.5 },
});

export async function openBuilder(root: HTMLElement, io: ShipIO, first: string): Promise<void> {
  const screen = el('div', 'builder', root);
  const left = el('aside', 'tools', screen);
  const centre = el('main', 'plan', screen);
  const right = el('aside', 'side', screen);
  el('h1', '', left, say('b.title'));

  const shipRow = el('div', 'ship-row', left);
  const shipSelect = el('select', '', shipRow);
  const status = el('div', 'status', left);
  const historyRow = el('div', 'buttons', left);
  const toolRow = el('div', 'buttons tools-row', left);
  const help = el('p', 'help', left);
  const panel = el('div', 'panel', left);
  const hoverInfo = el('div', 'hover-info', right);
  const checksHead = el('h2', '', right);
  const checks = el('ol', 'problems', right);

  const canvas = el('canvas', '', centre);
  const ctx = canvas.getContext('2d')!;

  let id = first;
  let name = B.constName(first);
  let h = B.history(B.blankPlan(first));
  let saved = '';
  let tool: Tool = 'tiles';
  let paint = '#';
  let roomKind: RoomKind = 'hold';
  let fixtureKind: FixtureKind = 'locker';
  let placing = false;
  let mode: Mode = 'shape';
  let chosenFixture: string | null = null;
  let chosenRoom: string | null = null;
  let plan: Plan = compilePlan(h.now);
  let problems: Problem[] = [];
  let camera: Camera = FIT;
  let viewport: Viewport = { a: arrange(plan, 1, 1), width: 1, height: 1 };
  let layout: DeckLayout = cameraLayout(viewport, camera);
  let hover: Node | null = null;
  let stroke: { pushed: boolean; last: string } | null = null;
  let rect: { deck: number; x0: number; y0: number; x1: number; y1: number } | null = null;
  let dpr = 1;

  const bounds = () => Array.from({ length: plan.decks }, () => ({ x0: -MARGIN, y0: -MARGIN, w: plan.w + 2 * MARGIN, h: plan.h + 2 * MARGIN }));

  const relayout = () => {
    const w = centre.clientWidth;
    const hgt = centre.clientHeight;
    const a = arrange(plan, w, hgt, bounds());
    if (a.arrangement !== viewport.a.arrangement) camera = FIT;
    viewport = { a, width: w, height: hgt };
    camera = clampCamera(viewport, camera);
    layout = cameraLayout(viewport, camera);
  };

  const draw = () => {
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    drawDecks(ctx, plan, layout, LOOK(id));
    drawOverlay(ctx, plan, layout, { tool, chosenFixture, chosenRoom, problems, hover, start: plan.start, rect });
  };

  const showStatus = () => {
    const dirty = JSON.stringify(h.now) !== saved;
    status.textContent = dirty ? say('b.unsaved') : say('b.clean');
    status.classList.toggle('dirty', dirty);
  };

  /** Everything after the plan changed: compile, check, lay out, redraw, rebuild the panels. */
  const changed = (panels = true) => {
    plan = compilePlan(h.now);
    problems = checkPlan(plan, NEEDS_FIXTURES);
    relayout();
    draw();
    showStatus();
    renderChecks();
    if (panels) renderPanel();
  };

  const edit = (fn: (d: DeckPlanData) => void, panels = true) => {
    h = B.apply(h, fn);
    changed(panels);
  };

  /** A drag that paints many tiles is one step to undo. */
  const strokeEdit = (fn: (d: DeckPlanData) => void) => {
    if (stroke?.pushed) {
      fn(h.now);
      changed(false);
    } else {
      const before = h.past.length;
      edit(fn, false);
      if (stroke) stroke.pushed = h.past.length > before;
    }
  };

  const renderChecks = () => {
    checksHead.textContent = `${say('b.checks')} (${problems.length})`;
    checks.replaceChildren();
    if (problems.length === 0) el('li', 'ok', checks, say('b.checksNone'));
    for (const p of problems.slice(0, 200)) {
      const li = el('li', '', checks, `${say(`check.${p.rule}`, p.slots ?? {})} (${plan.deckIds[p.deck] ?? p.deck} ${p.x},${p.y})`);
      li.addEventListener('click', () => {
        camera = centreOn(viewport, camera, p.deck, p.x, p.y);
        layout = cameraLayout(viewport, camera);
        draw();
      });
    }
  };

  const renderHover = () => {
    if (!hover) {
      hoverInfo.textContent = '';
      return;
    }
    const n = hover;
    const lines: string[] = [];
    const ok = inside(plan, n);
    const t = ok ? plan.tiles[index(plan, n)]! : 'void';
    const roof = ok && plan.roof[index(plan, n)];
    lines.push(say('b.hover', { deck: plan.deckIds[n.deck] ?? n.deck, x: n.x, y: n.y, tile: roof ? say('b.hoverRoof') : say(`tile.${t}`) }));
    const r = ok ? roomAt(plan, n) : null;
    if (r) lines.push(say('b.hoverRoom', { room: r.id }));
    const f = ok ? fixtureAt(plan, n) : null;
    if (f) lines.push(say('b.hoverFixture', { id: f.id, kind: f.kind }));
    hoverInfo.textContent = lines.join(' ');
  };

  const renderPanel = () => {
    for (const b of toolRow.querySelectorAll('button')) b.classList.toggle('on', b.dataset.tool === tool);
    help.textContent = say(`b.help.${tool === 'fixtures' && chosenFixture && !placing ? mode : tool === 'fixtures' ? 'fixtures' : tool}`);
    panel.replaceChildren();
    const d = h.now;
    if (tool === 'tiles') {
      const grid = el('div', 'palette', panel);
      for (const ch of TILES) {
        const b = button(grid, `${ch === ' ' ? '␣' : ch}  ${say(`tile.${LEGEND[ch]}`)}`, () => {
          paint = ch;
          renderPanel();
        });
        b.classList.toggle('on', ch === paint);
      }
    } else if (tool === 'rooms') {
      select(labelled(panel, say('b.kind')), ROOM_KINDS.map((k) => ({ value: k, label: say(`room.${k}`) })), roomKind, (v) => (roomKind = v));
      const r = d.rooms.find((x) => x.id === chosenRoom);
      if (r) {
        el('h3', '', panel, r.id);
        const idIn = el('input', '', labelled(panel, say('b.id')));
        idIn.value = r.id;
        idIn.addEventListener('change', () => {
          const next = idIn.value.trim();
          if (!next || d.rooms.some((x) => x.id === next)) return;
          edit((x) => B.updateRoom(x, r.id, { id: next }));
          chosenRoom = next;
          renderPanel();
        });
        select(labelled(panel, say('b.kind')), ROOM_KINDS.map((k) => ({ value: k, label: say(`room.${k}`) })), r.kind, (v) => edit((x) => B.updateRoom(x, r.id, { kind: v })));
        button(panel, say('b.delete'), () => {
          edit((x) => B.removeRoom(x, r.id));
          chosenRoom = null;
          renderPanel();
        }, 'danger');
      } else el('p', 'dim', panel, say('b.chosenNone'));
    } else if (tool === 'fixtures') {
      const kindRow = labelled(panel, say('b.kind'));
      select(kindRow, KINDS.map((k) => ({ value: k, label: `${k}: ${say(`fixture.${k}`)}` })), fixtureKind, (v) => (fixtureKind = v));
      const place = button(panel, say('b.place'), () => {
        placing = !placing;
        renderPanel();
      });
      place.classList.toggle('on', placing);
      const f = d.fixtures.find((x) => x.id === chosenFixture);
      if (f) {
        el('h3', '', panel, f.id);
        const idIn = el('input', '', labelled(panel, say('b.id')));
        idIn.value = f.id;
        idIn.addEventListener('change', () => {
          const next = idIn.value.trim();
          if (!next || d.fixtures.some((x) => x.id === next)) return;
          edit((x) => B.updateFixture(x, f.id, { id: next }));
          chosenFixture = next;
          renderPanel();
        });
        select(labelled(panel, say('b.kind')), KINDS.map((k) => ({ value: k, label: k })), f.kind, (v) => edit((x) => B.updateFixture(x, f.id, { kind: v })));
        select(
          labelled(panel, say('b.component')),
          [{ value: '', label: say('b.none') }, ...COMPONENTS.map((c) => ({ value: c, label: say(`component.${c}`) }))],
          f.component ?? '',
          (v) => edit((x) => B.updateFixture(x, f.id, { component: v === '' ? undefined : (v as typeof f.component) })),
        );
        const ext = el('input', '', labelled(panel, say('b.external')));
        ext.type = 'checkbox';
        ext.checked = !!f.external;
        ext.addEventListener('change', () => edit((x) => B.updateFixture(x, f.id, { external: ext.checked })));
        const modes = el('div', 'buttons', panel);
        for (const m of ['shape', 'use', 'move'] as Mode[]) {
          const b = button(modes, say(`b.mode.${m}`), () => {
            mode = m;
            placing = false;
            renderPanel();
          });
          b.classList.toggle('on', mode === m && !placing);
        }
        el('pre', 'shape', panel, `${f.shape.join('\n')}\n\nuse ${f.use.map((u) => `${u.x},${u.y} ${u.facing}`).join('  ') || '-'}`);
        button(panel, say('b.delete'), () => {
          edit((x) => B.removeFixture(x, f.id));
          chosenFixture = null;
          renderPanel();
        }, 'danger');
      } else el('p', 'dim', panel, say('b.chosenNone'));
    } else if (tool === 'decks') {
      d.decks.forEach((k, i) => {
        const box = el('div', 'deck', panel);
        const idIn = el('input', '', labelled(box, `${i}`));
        idIn.value = k.id;
        idIn.addEventListener('change', () => edit((x) => (x.decks[i]!.id = idIn.value.trim() || k.id)));
        const pos = labelled(box, 'x, y');
        numberInput(pos, k.x, (v) => edit((x) => B.moveDeck(x, i, v - k.x, 0)));
        numberInput(pos, k.y, (v) => edit((x) => B.moveDeck(x, i, 0, v - k.y)));
        const size = labelled(box, say('b.size'));
        const w = Math.max(0, ...k.rows.map((r) => r.length));
        numberInput(size, w, (v) => edit((x) => B.resizeDeck(x, i, v, k.rows.length)));
        numberInput(size, k.rows.length, (v) => edit((x) => B.resizeDeck(x, i, w, v)));
        const row = el('div', 'buttons', box);
        button(row, say('b.trim'), () => edit((x) => B.trimDeck(x, i)));
        if (d.decks.length > 1) button(row, say('b.remove'), () => edit((x) => B.removeDeck(x, i)), 'danger');
      });
      const row = el('div', 'buttons', panel);
      button(row, say('b.deckAbove'), () => edit((x) => B.addDeck(x, B.freshId(x, 'deck'), 0)));
      button(row, say('b.deckBelow'), () => edit((x) => B.addDeck(x, B.freshId(x, 'deck'), x.decks.length)));
    }
  };

  for (const t of TOOLS) {
    const b = button(toolRow, say(`b.tool.${t}`), () => {
      tool = t;
      placing = false;
      changed();
    });
    b.dataset.tool = t;
  }
  button(historyRow, say('b.undo'), () => {
    h = B.undo(h);
    changed();
  });
  button(historyRow, say('b.redo'), () => {
    h = B.redo(h);
    changed();
  });

  const save = async () => {
    try {
      await io.save(id, B.planSource(h.now, name));
      saved = JSON.stringify(h.now);
      showStatus();
      status.textContent = say('b.saved', { id });
    } catch (e) {
      status.textContent = say('b.saveFailed', { why: String(e) });
    }
  };
  const saveButton = button(shipRow, say('b.save'), () => void save());
  void saveButton;

  const load = async (which: string) => {
    try {
      const r = await io.load(which);
      id = which;
      name = r.name;
      h = B.history(r.data);
      saved = JSON.stringify(h.now);
      chosenFixture = null;
      chosenRoom = null;
      camera = FIT;
      shipSelect.value = which;
      const url = new URL(window.location.href);
      url.searchParams.set('ship', which);
      window.history.replaceState(null, '', url);
      changed();
    } catch (e) {
      status.textContent = say('b.loadFailed', { id: which, why: String(e) });
    }
  };

  const fillList = async (pick: string) => {
    const ids = await io.list();
    shipSelect.replaceChildren();
    for (const s of [...new Set([...ids, pick])].sort()) {
      const o = el('option', '', shipSelect, s);
      o.value = s;
    }
    shipSelect.value = pick;
  };
  shipSelect.addEventListener('change', () => {
    if (JSON.stringify(h.now) !== saved && !window.confirm(say('b.discard'))) {
      shipSelect.value = id;
      return;
    }
    void load(shipSelect.value);
  });
  button(shipRow, say('b.new'), () => {
    const next = window.prompt(say('b.newPrompt'))?.trim();
    if (!next || !/^[a-z][a-zA-Z0-9]*$/.test(next)) return;
    id = next;
    name = B.constName(next);
    h = B.history(B.blankPlan(next));
    saved = '';
    camera = FIT;
    void fillList(next);
    changed();
  });

  // The canvas: the camera's wheel, middle and right drag, and keys; the left button is the tool's.
  const resize = () => {
    dpr = Math.min(2, window.devicePixelRatio || 1);
    canvas.width = Math.round(centre.clientWidth * dpr);
    canvas.height = Math.round(centre.clientHeight * dpr);
    relayout();
    draw();
  };
  new ResizeObserver(resize).observe(centre);
  const cam = bindCamera({
    canvas,
    viewport: () => viewport,
    camera: () => camera,
    set: (c) => {
      camera = clampCamera(viewport, c);
      layout = cameraLayout(viewport, camera);
      draw();
    },
    empty: () => false,
  });

  const local = (e: MouseEvent) => {
    const r = canvas.getBoundingClientRect();
    return { x: e.clientX - r.left, y: e.clientY - r.top };
  };
  const tileUnder = (e: MouseEvent) => {
    const p = local(e);
    return tileAtPoint(layout, p.x, p.y);
  };

  canvas.addEventListener('pointerdown', (e) => {
    if (e.button !== 0) return;
    const n = tileUnder(e);
    if (!n) return;
    canvas.setPointerCapture(e.pointerId);
    if (tool === 'tiles') {
      stroke = { pushed: false, last: '' };
      paintAt(n);
    } else if (tool === 'rooms') {
      rect = { deck: n.deck, x0: n.x, y0: n.y, x1: n.x, y1: n.y };
      draw();
    } else if (tool === 'fixtures') {
      fixtureClick(n);
    } else if (tool === 'start') {
      edit((d) => B.setStart(d, n));
    }
  });

  const paintAt = (n: Node) => {
    const key = `${n.deck}:${n.x}:${n.y}`;
    if (!stroke || stroke.last === key) return;
    stroke.last = key;
    strokeEdit((d) => B.setTile(d, n.deck, n.x, n.y, paint));
  };

  const fixtureClick = (n: Node) => {
    const under = inside(plan, n) ? fixtureAt(plan, n) : null;
    if (placing) {
      let made = '';
      edit((d) => (made = B.addFixture(d, fixtureKind, n.deck, n.x, n.y)));
      chosenFixture = made;
      placing = false;
      mode = 'shape';
      renderPanel();
      draw();
      return;
    }
    const f = h.now.fixtures.find((x) => x.id === chosenFixture);
    if (!f || f.deck !== n.deck || (under && under.id !== f.id && mode !== 'use')) {
      chosenFixture = under?.id ?? null;
      renderPanel();
      draw();
      return;
    }
    if (mode === 'shape') edit((d) => B.cycleCell(d, f.id, n.x, n.y));
    else if (mode === 'use') edit((d) => B.cycleUse(d, f.id, n.x, n.y));
    else edit((d) => B.moveFixture(d, f.id, n.x - f.x, n.y - f.y));
  };

  canvas.addEventListener('pointermove', (e) => {
    const n = tileUnder(e);
    const moved = JSON.stringify(n) !== JSON.stringify(hover);
    hover = n;
    if (moved) renderHover();
    if (n && stroke && e.buttons & 1) paintAt(n);
    if (n && rect && e.buttons & 1 && n.deck === rect.deck) {
      rect.x1 = n.x;
      rect.y1 = n.y;
    }
    if (moved) draw();
  });

  const finish = () => {
    if (stroke) {
      stroke = null;
      renderPanel();
    }
    if (rect) {
      const r = rect;
      rect = null;
      if (r.x0 === r.x1 && r.y0 === r.y1) {
        chosenRoom = h.now.rooms.find((x) => x.deck === r.deck && r.x0 >= x.x && r.x0 < x.x + x.w && r.y0 >= x.y && r.y0 < x.y + x.h)?.id ?? null;
        renderPanel();
        draw();
      } else {
        let made = '';
        edit((d) => (made = B.addRoom(d, roomKind, r.deck, r.x0, r.y0, r.x1, r.y1)));
        chosenRoom = made;
        renderPanel();
      }
    }
  };
  canvas.addEventListener('pointerup', finish);
  canvas.addEventListener('pointercancel', finish);
  canvas.addEventListener('pointerleave', () => {
    hover = null;
    renderHover();
    draw();
  });

  window.addEventListener('keydown', (e) => {
    if (e.target instanceof HTMLInputElement || e.target instanceof HTMLSelectElement) return;
    const mod = e.metaKey || e.ctrlKey;
    if (mod && e.key.toLowerCase() === 'z') {
      e.preventDefault();
      h = e.shiftKey ? B.redo(h) : B.undo(h);
      changed();
      return;
    }
    if (mod && e.key.toLowerCase() === 'y') {
      e.preventDefault();
      h = B.redo(h);
      changed();
      return;
    }
    if (mod && e.key.toLowerCase() === 's') {
      e.preventDefault();
      void save();
      return;
    }
    if (mod) return;
    const f = tool === 'fixtures' ? h.now.fixtures.find((x) => x.id === chosenFixture) : undefined;
    const nudge: Record<string, [number, number]> = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] };
    if (f && nudge[e.key]) {
      e.preventDefault();
      const [dx, dy] = nudge[e.key]!;
      edit((d) => B.moveFixture(d, f.id, dx, dy));
      return;
    }
    if (e.key === 'Escape') {
      chosenFixture = null;
      chosenRoom = null;
      placing = false;
      renderPanel();
      draw();
      return;
    }
    if ((e.key === 'Delete' || e.key === 'Backspace') && (f || chosenRoom)) {
      if (f) edit((d) => B.removeFixture(d, f.id));
      else if (chosenRoom) edit((d) => B.removeRoom(d, chosenRoom!));
      chosenFixture = null;
      chosenRoom = null;
      renderPanel();
      return;
    }
    if (cam.key(e)) e.preventDefault();
  });
  window.addEventListener('beforeunload', (e) => {
    if (JSON.stringify(h.now) !== saved) e.preventDefault();
  });

  // For scripts: the plan being edited and its problems.
  (window as unknown as { builder: unknown }).builder = { data: () => h.now, problems: () => problems };

  await fillList(first);
  await load(first);
  resize();
}
