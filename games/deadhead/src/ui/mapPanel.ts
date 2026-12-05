// The map as a panel over the deck (SPEC 4.2, 18.2, 18.3): the sector chart, and a system's chart when a
// system is clicked. Hovering says what's there; clicking a port opens it in the gazetteer.

import { say } from '../content/text/text.ts';
import { nameAt } from '../sim/sector/tell.ts';
import type { Sector } from '../sim/sector/types.ts';
import { routeBetween } from '../sim/course.ts';
import type { GameState } from '../sim/state.ts';
import type { HullMark } from '../sim/fleet.ts';
import { wayMark } from '../render/map.ts';
import { FLEET } from '../content/fleet.ts';
import { approachMark, drawSector, drawSystem, hullAt, polityColour, portAt, sectorFrame, sectorHulls, systemAt, systemFrame, systemHulls, type Charted, type RaidMarks } from '../render/map.ts';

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
}

/** `course` is the laid-in course to pencil on the chart (SPEC 10.1), or null; `hulls` the sector's shipping under way (SPEC 6.9.5). */
export function createMapPanel(host: HTMLElement, sector: () => Sector, here: () => number, openPort: (place: number) => void, course: () => Charted | null = () => null, hulls: () => HullMark[] = () => [], raids: () => RaidMarks | undefined = () => undefined): MapPanel {
  const root = el('div', 'overlay map-panel', host);
  root.hidden = true;
  const sheet = el('div', 'sheet chart', root);
  const head = el('div', 'book-head', sheet);
  const title = el('h1', '', head);
  const back = el('button', 'small', head, say('map.back'));
  const close = el('button', 'small close', head, say('map.close'));
  const wrap = el('div', 'chart-wrap', sheet);
  const canvas = el('canvas', '', wrap);
  const ctx = canvas.getContext('2d')!;
  const tip = el('div', 'tip', wrap);
  tip.hidden = true;
  const key = el('div', 'map-key', sheet);
  let system = -1;
  let hover = -1;
  /** The hull the pointer is on, by her number, or -1. */
  let hoverHull = -1;
  let w = 0;
  let h = 0;

  const drawKey = () => {
    const s = sector();
    key.replaceChildren();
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
    if (system < 0) drawSector(ctx, s, w, h, { hover, here: here(), course: course(), hulls: hulls(), hoverHull, raids: raids() });
    else drawSystem(ctx, s, system, w, h, { hover, here: here(), course: course(), hulls: hulls(), hoverHull });
    title.textContent = system < 0 ? say('map.title') : say('map.system', { system: s.systems[system]!.name });
    back.hidden = system < 0;
  };

  canvas.addEventListener('mousemove', (e) => {
    const s = sector();
    const r = canvas.getBoundingClientRect();
    const x = e.clientX - r.left;
    const y = e.clientY - r.top;
    const was = hover;
    const wasHull = hoverHull;
    hover = system < 0 ? systemAt(s, sectorFrame(w, h), x, y) : portAt(s, system, systemFrame(w, h), x, y);
    // A hull under the pointer, where no system or port is.
    const on = hover >= 0 ? null : hullAt(system < 0 ? sectorHulls(s, sectorFrame(w, h), hulls()) : systemHulls(s, system, systemFrame(w, h), hulls()), x, y);
    hoverHull = on ? on.mark.hull : -1;
    if (on) {
      const m = on.mark;
      tip.textContent = say('map.hoverHull', {
        ship: m.name, cls: say(`class.${m.cls}`), master: m.master, from: nameAt(s, `#l${m.from}`), to: nameAt(s, `#l${m.to}`),
        cargo: m.tons > 0 ? say('map.hullCargo', { tons: m.tons, good: say(`good.${m.good}`) }) : say('map.hullLight'),
      });
      tip.hidden = false;
      tip.style.left = `${Math.min(x + 14, w - tip.offsetWidth - 6)}px`;
      tip.style.top = `${Math.min(y + 16, h - tip.offsetHeight - 6)}px`;
    } else if (hover >= 0) {
      if (system < 0) {
        const ports = s.ports.filter((p) => s.places[p.place]!.system === hover).length;
        tip.textContent = say('map.hoverSystem', { system: s.systems[hover]!.name, ports });
      } else {
        const port = s.ports.find((p) => p.place === hover)!;
        const owner = s.places[hover]!.owner;
        tip.textContent = say('map.hoverPort', { place: nameAt(s, `#l${hover}`), approach: say(`approachShort.${port.approach}`), size: port.size, owner: owner >= 0 ? say('map.hoverOwner', { polity: nameAt(s, `#g${owner}`) }) : '' });
      }
      tip.hidden = false;
      tip.style.left = `${Math.min(x + 14, w - tip.offsetWidth - 6)}px`;
      tip.style.top = `${Math.min(y + 16, h - tip.offsetHeight - 6)}px`;
    } else tip.hidden = true;
    if (was !== hover || wasHull !== hoverHull) draw();
  });
  canvas.addEventListener('mouseleave', () => {
    hover = -1;
    hoverHull = -1;
    tip.hidden = true;
    draw();
  });
  canvas.addEventListener('click', () => {
    if (hover < 0) return;
    if (system < 0) {
      system = hover;
      hover = -1;
      tip.hidden = true;
      draw();
    } else openPort(hover);
  });
  back.addEventListener('click', () => {
    system = -1;
    draw();
  });
  close.addEventListener('click', () => (root.hidden = true));
  new ResizeObserver(draw).observe(wrap);

  return {
    root,
    open(sys = -1) {
      root.hidden = false;
      system = sys;
      drawKey();
      draw();
    },
    close: () => (root.hidden = true),
    isOpen: () => !root.hidden,
    draw,
  };
}
