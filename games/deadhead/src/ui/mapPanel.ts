// The map as a panel over the deck (SPEC 4.2, 18.2, 18.3): the sector chart, and a system's chart when a
// system is clicked. Hovering says what's there; clicking a port opens it in the gazetteer, and clicking a hull, a
// lane, a named piece of sky, or a world pins a note of what she knows of it. The wheel zooms about the pointer
// and a drag slides the sheet; the key's boxes leave a layer off (the user, 2026-12-05).

import { say } from '../content/text/text.ts';
import { nameAt, tell } from '../sim/sector/tell.ts';
import type { Sector } from '../sim/sector/types.ts';
import { routeBetween } from '../sim/course.ts';
import type { GameState } from '../sim/state.ts';
import type { HullMark } from '../sim/fleet.ts';
import { wayMark } from '../render/map.ts';
import { looksKey, worldKind } from '../render/worlds.ts';
import { FLEET } from '../content/fleet.ts';
import { approachMark, bodyAt, CHART_LAYERS, drawSector, drawSystem, hullAt, laneAt, polityColour, portAt, regionAt, sectorFrame, sectorHulls, SHOW_ALL, systemAt, systemFrame, systemHulls, WHOLE, type Charted, type ChartShow, type ChartView, type RaidMarks } from '../render/map.ts';

/** The course to pencil on the chart (SPEC 10.1): the one she is flying, with how far along, or the one plotted in port. */
export function chartedCourse(s: GameState): Charted | null {
  const f = s.flight;
  if (f) {
    const route = routeBetween(s.sector, f.from, f.to);
    return route ? { route, along: f.need > 0 ? Math.max(0.001, f.done / f.need) : 0.001 } : null;
  }
  if (s.course && s.ship.docked !== null) {
    const route = routeBetween(s.sector, s.ship.docked, s.course.to);
    return route ? { route, along: 0 } : null;
  }
  return null;
}

function el<K extends keyof HTMLElementTagNameMap>(tag: K, cls: string, parent?: HTMLElement, text?: string): HTMLElementTagNameMap[K] {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (text !== undefined) e.textContent = text;
  parent?.appendChild(e);
  return e;
}

export interface MapPanel {
  root: HTMLElement;
  open(system?: number): void;
  close(): void;
  isOpen(): boolean;
  draw(): void;
  /**
   * Called every frame: the chart is drawn again when `now` (what is pencilled on it: the course, where she is)
   * changes, and at most twice a second as `moving` does (the hour: her place along it, the other hulls).
   */
  refresh(now: string, moving: number): void;
}

/** `course` is the laid-in course to pencil on the chart (SPEC 10.1), or null; `hulls` the sector's shipping under way (SPEC 6.9.5). */
export function createMapPanel(host: HTMLElement, sector: () => Sector, here: () => number, openPort: (place: number) => void, course: () => Charted | null = () => null, hulls: () => HullMark[] = () => [], raids: () => RaidMarks | undefined = () => undefined): MapPanel {
  const root = el('div', 'overlay map-panel', host);
  root.hidden = true;
  const sheet = el('div', 'sheet chart', root);
  const head = el('div', 'book-head', sheet);
  const title = el('h1', '', head);
  const back = el('button', 'small', head, say('map.back'));
  const whole = el('button', 'small', head, say('map.whole'));
  const close = el('button', 'small close', head, say('map.close'));
  const wrap = el('div', 'chart-wrap', sheet);
  const canvas = el('canvas', '', wrap);
  const ctx = canvas.getContext('2d')!;
  const tip = el('div', 'tip', wrap);
  tip.hidden = true;
  // What she knows of the thing last clicked, pinned in the corner of the sheet until put down.
  const note = el('div', 'chart-note', wrap);
  note.hidden = true;
  const key = el('div', 'map-key', sheet);
  let system = -1;
  let hover = -1;
  let view: ChartView = { ...WHOLE };
  const show: ChartShow = { ...SHOW_ALL };
  /** What is under the pointer besides a system, a port, or a hull: a lane, a region of sky, a body. */
  let over: { kind: 'lane' | 'region' | 'body'; id: number } | null = null;
  /** What the note is about. */
  let pin: { kind: 'lane' | 'region' | 'body' | 'hull'; id: number } | null = null;
  const MOST = 6;
  const clampView = () => {
    view.k = Math.min(MOST, Math.max(1, view.k));
    const mx = ((view.k - 1) * w) / 2 + (view.k > 1 ? 60 : 0);
    const my = ((view.k - 1) * h) / 2 + (view.k > 1 ? 60 : 0);
    view.x = Math.min(mx, Math.max(-mx, view.x));
    view.y = Math.min(my, Math.max(-my, view.y));
  };

  const line = (text: string, cls = '') => el('p', cls, note, text);
  /** The note for what is pinned (SPEC 18.3): what a master would know from her charts and the talk. */
  const drawNote = () => {
    note.replaceChildren();
    note.hidden = !pin;
    if (!pin) return;
    const s = sector();
    const shut = el('button', 'small close', note, say('map.note.close'));
    shut.addEventListener('click', () => {
      pin = null;
      drawNote();
      draw();
    });
    if (pin.kind === 'lane') {
      const l = s.lanes[pin.id]!;
      el('h3', '', note, say('map.lane.head', { a: s.systems[l.a]!.name, b: s.systems[l.b]!.name }));
      line(say('map.lane.days', { days: l.days }));
      if ((l.slow ?? 0) > 0) line(say('map.lane.slow', { n: l.slow! }));
      if ((l.bend ?? 0) > 0) line(say('map.lane.bend', { n: l.bend! }));
      const crossed = [...new Set((l.stretches ?? []).map((st) => st.region))].map((id) => s.sky?.regions[id]).filter((g) => g && g.charted >= 0);
      for (const g of crossed) line(say('map.lane.crosses', { name: g!.name, kind: say(`sky.kind.${g!.kind}`), effect: say(`sky.effect.${g!.kind}`) }));
      if (!crossed.length) line(say('map.lane.clear'), 'note');
      const r = raids();
      const n = r?.counts[`l${l.id}`] ?? 0;
      line(n > 0 ? say(n >= r!.shunAt ? 'map.lane.shunned' : 'map.lane.raided', { n }) : say('map.lane.quiet'), n > 0 ? 'warn' : 'note');
      if (FLEET.wayStations) line(say('map.lane.way'));
      const on = hulls().filter((m) => m.where.lane === l.id).length;
      if (on) line(say('map.lane.hulls', { n: on }), 'note');
    } else if (pin.kind === 'region') {
      const g = s.sky!.regions[pin.id]!;
      el('h3', '', note, say('map.region.head', { name: g.name }));
      line(say('map.region.kind', { kind: say(`sky.kind.${g.kind}`), effect: say(`sky.effect.${g.kind}`) }));
      const e = s.chronicle[g.charted];
      if (e) line(say('map.region.named', { year: e.year, entry: tell(s, e) }), 'note');
      const through = s.lanes.filter((l) => l.charted >= 0 && (l.stretches ?? []).some((st) => st.region === g.id)).map((l) => `${s.systems[l.a]!.name} – ${s.systems[l.b]!.name}`);
      line(through.length ? say('map.region.lanes', { list: through.join('; ') }) : say('map.region.noLanes'), 'note');
    } else if (pin.kind === 'body') {
      const b = s.bodies[pin.id]!;
      el('h3', '', note, say('map.body.head', { name: b.name }));
      const kind = b.kind === 'world' ? 'looks' : b.kind === 'moon' && worldKind(b) === 'ice' ? 'iceMoon' : b.kind;
      line(say(`map.body.kind.${kind}`, { parent: b.parent >= 0 ? s.bodies[b.parent]!.name : '', looks: say(looksKey(b)) }) + '.');
      if (b.kind === 'world' || b.kind === 'moon') {
        line(say(`map.body.quality.${b.quality}`));
        line(say(b.atmosphere ? 'map.body.air' : 'map.body.noAir'));
      }
      if (b.why) line(say(`map.body.why.${b.why}`), 'note');
      const has = (['arable', 'ore', 'ice', 'gas'] as const).filter((k) => b[k] > 0).map((k) => say(`map.body.has.${k}`));
      line(b.surveyed >= 0 ? say('map.body.surveyed', { what: has.length ? has.join(', ') : say('map.body.has.none') }) : say('map.body.unsurveyed'), 'note');
      const ports = s.ports.filter((q) => s.places[q.place]!.body === b.id && s.places[q.place]!.abandoned < 0);
      if (!ports.length) line(say('map.body.noPorts'), 'note');
      for (const q of ports) {
        const go = el('button', 'slip-link', note, say('map.hull.from', { place: nameAt(s, `#l${q.place}`) }));
        go.addEventListener('click', () => openPort(q.place));
      }
    } else {
      const m = hulls().find((x) => x.hull === pin!.id);
      if (!m) {
        // She has made port since: nothing on the chart to point at.
        pin = null;
        note.hidden = true;
        return;
      }
      el('h3', '', note, say('map.hull.head', { ship: m.name }));
      line(say('map.hull.what', { cls: say(`class.${m.cls}`), master: m.master }));
      line(say('map.hull.run', { from: nameAt(s, `#l${m.from}`), to: nameAt(s, `#l${m.to}`), cargo: m.tons > 0 ? say('map.hullCargo', { tons: m.tons, good: say(`good.${m.good}`) }) : say('map.hullLight') }));
      for (const place of [m.from, m.to]) {
        const go = el('button', 'slip-link', note, say('map.hull.from', { place: nameAt(s, `#l${place}`) }));
        go.addEventListener('click', () => openPort(place));
      }
    }
  };
  /** The hull the pointer is on, by her number, or -1. */
  let hoverHull = -1;
  let w = 0;
  let h = 0;

  const drawKey = () => {
    const s = sector();
    key.replaceChildren();
    // What to show (SPEC 18.3): a box a layer.
    const layers = el('div', 'map-layers', key);
    el('span', 'note', layers, say('map.show'));
    for (const layer of CHART_LAYERS) {
      if (layer === 'ways' && !FLEET.wayStations) continue;
      const label = el('label', 'map-layer', layers);
      const box = el('input', '', label);
      box.type = 'checkbox';
      box.checked = show[layer];
      box.addEventListener('change', () => {
        show[layer] = box.checked;
        draw();
      });
      label.append(say(`map.layer.${layer}`));
    }
    for (const g of s.governments) {
      const k = el('span', 'key-item', key);
      const sw = el('span', 'swatch', k);
      sw.style.background = polityColour(g.polity);
      k.append(nameAt(s, `#g${g.polity}`));
    }
    const free = el('span', 'key-item', key);
    el('span', 'swatch', free).style.background = polityColour(-1);
    free.append(say('map.free'));
    for (const a of ['entry', 'powered', 'dock'] as const) {
      const k = el('span', 'key-item', key);
      const c = el('canvas', 'mark', k);
      c.width = 16;
      c.height = 16;
      approachMark(c.getContext('2d')!, a, 8, 8, 5, '#c9e2c4');
      k.append(say(`map.key.${a}`));
    }
    const hk = el('span', 'key-item', key);
    const hc = el('canvas', 'mark', hk);
    hc.width = 16;
    hc.height = 16;
    const g = hc.getContext('2d')!;
    g.fillStyle = '#f0e2c0';
    g.beginPath();
    g.moveTo(14, 8);
    g.lineTo(3, 3.5);
    g.lineTo(6, 8);
    g.lineTo(3, 12.5);
    g.closePath();
    g.fill();
    hk.append(say('map.key.hull'));
    const rk = el('span', 'key-item', key);
    const rc = el('canvas', 'mark', rk);
    rc.width = 16;
    rc.height = 16;
    const rg = rc.getContext('2d')!;
    rg.strokeStyle = 'rgba(232, 58, 48, 0.95)';
    rg.lineWidth = 3;
    rg.setLineDash([4, 3]);
    rg.beginPath();
    rg.moveTo(1, 8);
    rg.lineTo(15, 8);
    rg.stroke();
    rk.append(say('map.key.raided'));
    const bk = el('span', 'key-item', key);
    const bc = el('canvas', 'mark', bk);
    bc.width = 16;
    bc.height = 16;
    const bg = bc.getContext('2d')!;
    bg.strokeStyle = 'rgba(240, 236, 220, 0.9)';
    bg.lineWidth = 2;
    bg.setLineDash([3, 3]);
    bg.beginPath();
    bg.arc(8, 8, 6, 0, Math.PI * 2);
    bg.stroke();
    bk.append(say('map.key.blockade'));
    const uk = el('span', 'key-item', key);
    const uc = el('canvas', 'mark', uk);
    uc.width = 16;
    uc.height = 16;
    const ug = uc.getContext('2d')!;
    ug.fillStyle = '#f2c94c';
    ug.beginPath();
    for (let k = 0; k < 8; k++) {
      const rad = k % 2 === 0 ? 7 : 2.2;
      const a = (k * Math.PI) / 4 - Math.PI / 2;
      ug.lineTo(8 + Math.cos(a) * rad, 8 + Math.sin(a) * rad);
    }
    ug.closePath();
    ug.fill();
    uk.append(say('map.key.rush'));
    if (FLEET.wayStations) {
      const wk = el('span', 'key-item', key);
      const wc = el('canvas', 'mark', wk);
      wc.width = 16;
      wc.height = 16;
      wayMark(wc.getContext('2d')!, 8, 8, 5);
      wk.append(say('map.key.way'));
    }
    el('span', 'note', key, say('map.hint'));
  };

  /** What the chart last drawn showed, for `refresh`. */
  let drawnNow = '';
  let drawnMoving = -1;
  let drawnAt = 0;
  const draw = () => {
    if (root.hidden) return;
    const s = sector();
    const r = wrap.getBoundingClientRect();
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    w = Math.max(200, Math.floor(r.width));
    h = Math.max(150, Math.floor(r.height));
    canvas.width = Math.round(w * dpr);
    canvas.height = Math.round(h * dpr);
    canvas.style.width = `${w}px`;
    canvas.style.height = `${h}px`;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    clampView();
    const lane = pin?.kind === 'lane' ? pin.id : over?.kind === 'lane' ? over.id : -1;
    if (system < 0) drawSector(ctx, s, w, h, { hover, here: here(), course: course(), hulls: hulls(), hoverHull, raids: raids(), view, show, lane });
    else drawSystem(ctx, s, system, w, h, { hover, here: here(), course: course(), hulls: hulls(), hoverHull, view, show });
    title.textContent = system < 0 ? say('map.title') : say('map.system', { system: s.systems[system]!.name });
    back.hidden = system < 0;
    whole.hidden = view.k === 1 && view.x === 0 && view.y === 0;
    if (pin?.kind === 'hull') drawNote();
  };

  /** A drag slides the sheet: where it began, and whether the pointer has moved far enough to be one. */
  let drag: { x: number; y: number; vx: number; vy: number; moved: boolean } | null = null;
  const placeTip = (x: number, y: number) => {
    tip.hidden = false;
    tip.style.left = `${Math.min(x + 14, w - tip.offsetWidth - 6)}px`;
    tip.style.top = `${Math.min(y + 16, h - tip.offsetHeight - 6)}px`;
  };
  canvas.addEventListener('mousedown', (e) => {
    if (e.button !== 0) return;
    drag = { x: e.clientX, y: e.clientY, vx: view.x, vy: view.y, moved: false };
  });
  window.addEventListener('mouseup', () => {
    // The click that ends a drag is the drag's, not a pick: `moved` is read by the click, then cleared.
    if (drag && !drag.moved) drag = null;
  });
  canvas.addEventListener('mousemove', (e) => {
    const s = sector();
    const r = canvas.getBoundingClientRect();
    const x = e.clientX - r.left;
    const y = e.clientY - r.top;
    if (drag && (e.buttons & 1) === 1) {
      const dx = e.clientX - drag.x;
      const dy = e.clientY - drag.y;
      if (drag.moved || dx * dx + dy * dy > 16) {
        drag.moved = true;
        view.x = drag.vx + dx;
        view.y = drag.vy + dy;
        tip.hidden = true;
        canvas.style.cursor = 'grabbing';
        draw();
        return;
      }
    }
    const was = hover;
    const wasHull = hoverHull;
    const wasOver = over;
    const sf = sectorFrame(w, h, view);
    const yf = systemFrame(w, h, view);
    hover = system < 0 ? systemAt(s, sf, x, y) : portAt(s, system, yf, x, y);
    // A hull under the pointer, where no system or port is.
    const on = hover >= 0 || !show.hulls ? null : hullAt(system < 0 ? sectorHulls(s, sf, hulls()) : systemHulls(s, system, yf, hulls()), x, y);
    hoverHull = on ? on.mark.hull : -1;
    // Else a lane, a named piece of sky, or a world.
    over = null;
    if (hover < 0 && !on) {
      if (system < 0) {
        const l = laneAt(s, sf, x, y);
        const g = l >= 0 || !show.sky ? -1 : regionAt(s, sf, x, y);
        over = l >= 0 ? { kind: 'lane', id: l } : g >= 0 ? { kind: 'region', id: g } : null;
      } else {
        const b = bodyAt(s, system, yf, x, y);
        over = b >= 0 ? { kind: 'body', id: b } : null;
      }
    }
    canvas.style.cursor = hover >= 0 || on || over ? 'pointer' : view.k > 1 ? 'grab' : '';
    if (on) {
      const m = on.mark;
      tip.textContent = say('map.hoverHull', {
        ship: m.name, cls: say(`class.${m.cls}`), master: m.master, from: nameAt(s, `#l${m.from}`), to: nameAt(s, `#l${m.to}`),
        cargo: m.tons > 0 ? say('map.hullCargo', { tons: m.tons, good: say(`good.${m.good}`) }) : say('map.hullLight'),
      });
      placeTip(x, y);
    } else if (hover >= 0) {
      if (system < 0) {
        const ports = s.ports.filter((p) => s.places[p.place]!.system === hover).length;
        tip.textContent = say('map.hoverSystem', { system: s.systems[hover]!.name, ports });
      } else {
        const port = s.ports.find((p) => p.place === hover)!;
        const owner = s.places[hover]!.owner;
        tip.textContent = say('map.hoverPort', { place: nameAt(s, `#l${hover}`), approach: say(`approachShort.${port.approach}`), size: port.size, owner: owner >= 0 ? say('map.hoverOwner', { polity: nameAt(s, `#g${owner}`) }) : '' });
      }
      placeTip(x, y);
    } else if (over) {
      if (over.kind === 'lane') {
        const l = s.lanes[over.id]!;
        tip.textContent = say('map.hoverLane', { a: s.systems[l.a]!.name, b: s.systems[l.b]!.name, days: l.days });
      } else if (over.kind === 'region') tip.textContent = say('map.hoverRegion', { name: s.sky!.regions[over.id]!.name });
      else tip.textContent = say('map.hoverBody', { name: s.bodies[over.id]!.name, looks: say(looksKey(s.bodies[over.id]!)) });
      placeTip(x, y);
    } else tip.hidden = true;
    if (was !== hover || wasHull !== hoverHull || wasOver?.kind !== over?.kind || wasOver?.id !== over?.id) draw();
  });
  canvas.addEventListener('mouseleave', () => {
    hover = -1;
    hoverHull = -1;
    over = null;
    tip.hidden = true;
    draw();
  });
  // The wheel zooms about the pointer: what is under it stays under it.
  canvas.addEventListener('wheel', (e) => {
    e.preventDefault();
    const r = canvas.getBoundingClientRect();
    const px = e.clientX - r.left - w / 2;
    const py = e.clientY - r.top - h / 2;
    const k = Math.min(MOST, Math.max(1, view.k * (e.deltaY < 0 ? 1.2 : 1 / 1.2)));
    view.x = px - ((px - view.x) * k) / view.k;
    view.y = py - ((py - view.y) * k) / view.k;
    view.k = k;
    if (k === 1) {
      view.x = 0;
      view.y = 0;
    }
    tip.hidden = true;
    draw();
  }, { passive: false });
  const setSystem = (sys: number) => {
    system = sys;
    view = { ...WHOLE };
    hover = -1;
    over = null;
    pin = null;
    tip.hidden = true;
    drawNote();
    draw();
  };
  canvas.addEventListener('click', () => {
    if (drag?.moved) {
      drag = null;
      canvas.style.cursor = '';
      return;
    }
    drag = null;
    if (hover >= 0) {
      if (system < 0) setSystem(hover);
      else openPort(hover);
      return;
    }
    // Anything else: a note of what she knows of it, or the note put down.
    pin = hoverHull >= 0 ? { kind: 'hull', id: hoverHull } : over ? { ...over } : null;
    drawNote();
    draw();
  });
  whole.addEventListener('click', () => {
    view = { ...WHOLE };
    draw();
  });
  back.addEventListener('click', () => setSystem(-1));
  close.addEventListener('click', () => (root.hidden = true));
  new ResizeObserver(draw).observe(wrap);

  return {
    root,
    open(sys = -1) {
      root.hidden = false;
      drawKey();
      setSystem(sys);
    },
    close: () => (root.hidden = true),
    isOpen: () => !root.hidden,
    draw,
    refresh(now, moving) {
      if (root.hidden) return;
      const t = performance.now();
      if (now === drawnNow && (moving === drawnMoving || t - drawnAt < 500)) return;
      drawnNow = now;
      drawnMoving = moving;
      drawnAt = t;
      draw();
    },
  };
}
