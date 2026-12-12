// Keys and the pointer, for the run (SPEC 19.3, 18.4). Held keys are commands, edge-triggered (Snowline's rules,
// through the package's `trackKeys`): A and D walk, W and S climb; pressing one sends its command, letting it go
// sends the one still held or `stop`, and nothing is sent while a key stays held. Every other key is an action
// for the page: among them the hand's, F fire, G take up or set down at the feet, R turn the dial (SPEC 19.3), and O
// switch an emitter on or off (in hand, else lying in reach). The pointer, through the package's `bindPointer`: a
// click, the wheel, a drag that pans (right or middle anywhere, left only from where `pans` says), a double-click, and
// the pointer's moves for hover.

import { bindPointer, trackKeys } from '@html-games/core/platform';
import type { Command } from '../sim/commands.ts';

export type Action = 'use' | 'fire' | 'take' | 'dial' | 'switch' | 'pause' | 'speed1' | 'speed2' | 'speed4' | 'notebook' | 'follow' | 'fit' | 'left' | 'right' | 'up' | 'down' | 'zoomIn' | 'zoomOut';

const HELD: Record<string, { c: 'move' | 'climb'; dir: -1 | 1 }> = {
  KeyA: { c: 'move', dir: -1 },
  KeyD: { c: 'move', dir: 1 },
  KeyW: { c: 'climb', dir: -1 },
  KeyS: { c: 'climb', dir: 1 },
};

const ACTIONS: Record<string, Action> = {
  KeyE: 'use',
  KeyF: 'fire',
  KeyG: 'take',
  KeyR: 'dial',
  KeyO: 'switch',
  Space: 'pause',
  Digit1: 'speed1',
  Digit2: 'speed2',
  Digit3: 'speed4',
  KeyN: 'notebook',
  KeyC: 'follow',
  Home: 'fit',
  ArrowLeft: 'left',
  ArrowRight: 'right',
  ArrowUp: 'up',
  ArrowDown: 'down',
  Equal: 'zoomIn',
  NumpadAdd: 'zoomIn',
  Minus: 'zoomOut',
  NumpadSubtract: 'zoomOut',
};

interface InputHandlers {
  /** A held key's command (the page drops it while paused). */
  send(cmd: Command): void;
  action(a: Action): void;
  click(px: number, py: number): void;
  /** A double-click. */
  double(px: number, py: number): void;
  pan(dx: number, dy: number): void;
  zoom(factor: number, px: number, py: number): void;
  /** The pointer is over (px, py), or has left the canvas (null). */
  hover(p: { x: number; y: number } | null): void;
  /** May a left drag that starts here pan? */
  pans(px: number, py: number): boolean;
}

/** Listen for the run's keys and pointer. `resync` sends what the held keys say now (after a pause). */
export function bindInput(canvas: HTMLCanvasElement, on: InputHandlers): { resync(): void } {
  // The held direction keys, oldest first: the newest is the one that drives.
  let held: string[] = [];
  const drive = () => {
    const top = held[held.length - 1];
    on.send(top ? HELD[top]! : { c: 'stop' });
  };

  trackKeys(window, {
    down(code, e) {
      if (HELD[code]) {
        held = [...held.filter((c) => c !== code), code];
        drive();
        return;
      }
      const a = ACTIONS[code];
      if (!a) return;
      e.preventDefault();
      on.action(a);
    },
    up(code) {
      if (!held.includes(code)) return;
      held = held.filter((c) => c !== code);
      drive();
    },
  });

  // A left press that starts on something (a room, a fixture, a body) never pans.
  let leftHolds = false;
  canvas.addEventListener('pointerdown', (e) => {
    const r = canvas.getBoundingClientRect();
    leftHolds = e.button === 0 && !on.pans(e.clientX - r.left, e.clientY - r.top);
  });
  // A middle press would start the browser's autoscroll.
  canvas.addEventListener('mousedown', (e) => {
    if (e.button === 1) e.preventDefault();
  });
  canvas.addEventListener('dblclick', (e) => {
    const r = canvas.getBoundingClientRect();
    on.double(e.clientX - r.left, e.clientY - r.top);
  });
  bindPointer(canvas, {
    click: (x, y) => on.click(x, y),
    pan: (dx, dy) => {
      if (!leftHolds) on.pan(dx, dy);
    },
    zoom: on.zoom,
    move: (x, y) => on.hover({ x, y }),
    leave: () => on.hover(null),
  });

  return { resync: drive };
}
