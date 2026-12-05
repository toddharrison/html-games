// Mouse and keys on the deck (SPEC 18.3): click a floor tile to walk, click a fixture for its short menu,
// hover anything to hear what it is and what a click does. Space pauses, 1-3 set the speed, L toggles lapse
// (an M0 stand-in until the planner, SPEC 10.3), Esc closes the menu. Zoom and pan are the camera's
// (camera.ts), which sees keys first. Only commands leave here.

import { say } from '../content/text/text.ts';
import type { Plan } from '../sim/deck.ts';
import type { Command, GameState, Node } from '../sim/state.ts';
import { tileAtPoint, type DeckLayout } from '../render/layout.ts';
import type { CameraControl } from './camera.ts';
import { clickFor, hoverText, targetAt, type MenuItem } from './targets.ts';

/** `[` or `]` held this long (ms) pulls its drawer out; let go sooner, it is a press. */
const HOLD = 300;

export interface InputDeps {
  canvas: HTMLCanvasElement;
  host: HTMLElement;
  plan: Plan;
  state(): GameState;
  layout(): DeckLayout;
  camera: CameraControl;
  /** A click on an edge marker (SPEC 18.2): true if there was one under the point, and it was handled. */
  marker(px: number, py: number): boolean;
  command(cmd: Command): void;
  /** A menu item asked for a panel once its command is done (or at once, for the chart). */
  open(what: 'logbook' | 'port' | 'map' | 'packets' | 'slip'): void;
  /** Is this menu item the one the shipper's slip points at (SPEC 18.6)? It is marked in pencil. */
  hinted?(item: MenuItem): boolean;
  /** Who takes orders from deck clicks (SPEC 9.4), and choosing them. */
  selected(): number;
  select(who: number): void;
  /** Keys for the panels: M the map, A the gazetteer, N the notebook. */
  /**
   * `drawerLeft` / `drawerRight`: `[` / `]` held, the panel's drawer pulled out (the panel opened if folded).
   * `shutLeft` / `shutRight`: shut that drawer if it is out and showing; false if it wasn't.
   */
  key(k: 'map' | 'almanac' | 'notebook' | 'escape' | 'foldLeft' | 'foldRight' | 'drawerLeft' | 'drawerRight' | 'shutLeft' | 'shutRight' | 'crew'): boolean;
}

export interface Input {
  /** The tile under the mouse, for drawing. */
  hover(): Node | null;
  /** The mouse over the canvas, in its pixels, or null. */
  mouse(): { x: number; y: number } | null;
  /** Refresh the hover text (the state under the mouse may have changed). */
  refresh(): void;
  /** Stop listening for keys (the run is over). */
  dispose(): void;
}

export function bindInput(d: InputDeps): Input {
  let hover: Node | null = null;
  let mouse: { x: number; y: number } | null = null;
  const tip = document.createElement('div');
  tip.className = 'tip';
  tip.hidden = true;
  d.host.appendChild(tip);
  const menu = document.createElement('div');
  menu.className = 'menu';
  menu.hidden = true;
  d.host.appendChild(menu);

  const local = (e: MouseEvent) => {
    const r = d.canvas.getBoundingClientRect();
    return { x: e.clientX - r.left, y: e.clientY - r.top };
  };

  const closeMenu = () => {
    menu.hidden = true;
    menu.replaceChildren();
  };

  const openMenu = (items: MenuItem[], at: { x: number; y: number }) => {
    menu.replaceChildren();
    for (const item of items) {
      const b = document.createElement('button');
      b.textContent = item.label;
      if (item.why) {
        const why = document.createElement('span');
        why.className = 'why';
        why.textContent = say(item.why);
        b.appendChild(why);
      }
      b.disabled = item.cmd === null && !item.ok;
      if (d.hinted?.(item)) b.classList.add('hinted');
      b.addEventListener('click', (e) => {
        e.stopPropagation();
        if (item.cmd) d.command(item.cmd);
        if (item.open) d.open(item.open);
        if (item.select !== undefined) d.select(item.select);
        closeMenu();
      });
      menu.appendChild(b);
    }
    const close = document.createElement('button');
    close.className = 'close';
    close.textContent = say('menu.close');
    close.addEventListener('click', (e) => {
      e.stopPropagation();
      closeMenu();
    });
    menu.appendChild(close);
    menu.hidden = false;
    const hostW = d.host.clientWidth;
    const hostH = d.host.clientHeight;
    menu.style.left = `${Math.min(at.x + 12, hostW - menu.offsetWidth - 8)}px`;
    menu.style.top = `${Math.min(at.y + 12, hostH - menu.offsetHeight - 8)}px`;
    tip.hidden = true;
  };

  const showTip = () => {
    if (!mouse || !hover || !menu.hidden) {
      tip.hidden = true;
      return;
    }
    const t = targetAt(d.state(), d.plan, hover);
    if (!t) {
      tip.hidden = true;
      return;
    }
    tip.textContent = hoverText(d.state(), d.plan, t);
    tip.hidden = false;
    tip.style.left = `${Math.min(mouse.x + 16, d.host.clientWidth - tip.offsetWidth - 8)}px`;
    tip.style.top = `${Math.min(mouse.y + 18, d.host.clientHeight - tip.offsetHeight - 8)}px`;
  };

  d.canvas.addEventListener('mousemove', (e) => {
    mouse = local(e);
    hover = tileAtPoint(d.layout(), mouse.x, mouse.y);
    showTip();
  });
  d.canvas.addEventListener('mouseleave', () => {
    mouse = null;
    hover = null;
    tip.hidden = true;
  });
  d.canvas.addEventListener('click', (e) => {
    const at = local(e);
    if (d.camera.swallowClick()) return;
    if (!menu.hidden) {
      closeMenu();
      return;
    }
    if (d.marker(at.x, at.y)) return;
    const n = tileAtPoint(d.layout(), at.x, at.y);
    const t = n ? targetAt(d.state(), d.plan, n) : null;
    if (!t) return;
    const what = clickFor(d.state(), d.plan, t, d.selected());
    if (!what) return;
    if ('cmd' in what) d.command(what.cmd);
    else openMenu(what.menu, at);
  });

  /** `[` and `]` down, by the key's code: its side, and the hold's timer (0 once it has pulled the drawer). */
  const down = new Map<string, { left: boolean; timer: number }>();
  const onKey = (e: KeyboardEvent) => {
    if (e.target instanceof HTMLInputElement || e.metaKey || e.ctrlKey || e.altKey) return;
    const s = d.state();
    if (d.camera.key(e)) {
      e.preventDefault();
      return;
    }
    if (e.code === 'Space') {
      e.preventDefault();
      d.command({ c: 'pause', on: !s.clock.paused });
    } else if (e.key === '1' || e.key === '2' || e.key === '3') {
      d.command({ c: 'speed', speed: (Number(e.key) - 1) as 0 | 1 | 2 });
    } else if (e.key === 'l' || e.key === 'L') {
      d.command({ c: 'pace', pace: s.clock.pace === 'lapse' ? 'action' : 'lapse' });
    } else if (e.key === 'm' || e.key === 'M') {
      d.key('map');
    } else if (e.key === 'a' || e.key === 'A') {
      d.key('almanac');
    } else if (e.key === 'n' || e.key === 'N') {
      d.key('notebook');
    } else if (e.key === 'c' || e.key === 'C') {
      d.key('crew');
    } else if (e.key === '[' || e.key === ']') {
      // Held, the drawer comes out (the panel opened first if folded); a press is told apart when it is let go.
      if (e.repeat || down.has(e.code)) return;
      const k = { left: e.key === '[', timer: 0 };
      k.timer = window.setTimeout(() => {
        k.timer = 0;
        d.key(k.left ? 'drawerLeft' : 'drawerRight');
      }, HOLD);
      down.set(e.code, k);
    } else if (e.key === 'Escape') {
      if (menu.hidden) d.key('escape');
      closeMenu();
    }
  };
  const onKeyUp = (e: KeyboardEvent) => {
    const k = down.get(e.code);
    if (!k) return;
    down.delete(e.code);
    if (k.timer === 0) return;
    // A press (SPEC 18.3): shuts the drawer if it is out, or else folds the panel (or opens it).
    window.clearTimeout(k.timer);
    if (!d.key(k.left ? 'shutLeft' : 'shutRight')) d.key(k.left ? 'foldLeft' : 'foldRight');
  };
  // Focus lost with a key down: no press, no hold.
  const onBlur = () => {
    for (const k of down.values()) window.clearTimeout(k.timer);
    down.clear();
  };
  window.addEventListener('keydown', onKey);
  window.addEventListener('keyup', onKeyUp);
  window.addEventListener('blur', onBlur);

  return {
    hover: () => hover,
    mouse: () => mouse,
    refresh: () => {
      // The camera may have moved the deck under a still mouse.
      hover = mouse ? tileAtPoint(d.layout(), mouse.x, mouse.y) : null;
      showTip();
    },
    dispose: () => {
      window.removeEventListener('keydown', onKey);
      window.removeEventListener('keyup', onKeyUp);
      window.removeEventListener('blur', onBlur);
      onBlur();
    },
  };
}
