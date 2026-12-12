// Hovering names a thing as the scientist would (SPEC 19.2): a body by its name, a device lying on the floor by its
// number, a fixture or a room by what it is, rock and water by kind, all from the text table. Never what an unknown
// thing does. A thing the table has no line for (open air, a kind nobody has named yet) gets no label.

import { CELL_KINDS, solidKind } from '../content/cells.ts';
import { say, TEXT } from '../content/text/index.ts';
import { thingAt } from '../render/overlay.ts';
import type { Body } from '../sim/body.ts';
import type { GameState } from '../sim/state.ts';

/** The line for `key` with its slots filled, or '' if the table has none. */
function line(key: string, slots: Record<string, string | number> = {}): string {
  return key in TEXT ? say(key, slots) : '';
}

/** A body by the name it goes by: the applicant's name, *Rat 3*, *Boar 1*. */
export function bodyName(s: GameState, b: Body): string {
  const key = `core.body.${b.species}` in TEXT ? `core.body.${b.species}` : `scientist.body.${b.species}`;
  return line(key, { n: b.num, name: s.applicant });
}

/** The name of what is at the point (x, y) in cells, or ''. */
export function hoverName(s: GameState, x: number, y: number): string {
  const t = thingAt(s, x, y);
  if ('body' in t) return bodyName(s, t.body);
  if ('device' in t) return line('hook.device', { n: t.device.n });
  if ('fixture' in t) return line(`base.fixture.${t.fixture.kind}`);
  if ('room' in t) return line(`base.room.${t.room.kind}`);
  const kind = CELL_KINDS[t.cell];
  if (!kind) return '';
  if (kind === 'sea') return line('island.sea');
  return solidKind(t.cell) ? line(`island.rock.${kind}`) : '';
}

/** The label that follows the pointer. */
export function makeHoverLabel(root: HTMLElement): { show(text: string, px: number, py: number): void; hide(): void } {
  const el = document.createElement('div');
  el.className = 'hover';
  el.hidden = true;
  root.appendChild(el);
  return {
    show(text, px, py) {
      if (!text) {
        el.hidden = true;
        return;
      }
      if (el.textContent !== text) el.textContent = text;
      el.hidden = false;
      // Beside the pointer, kept on the screen.
      const w = el.offsetWidth;
      const left = px + 14 + w > root.clientWidth ? px - 10 - w : px + 14;
      el.style.transform = `translate(${Math.round(left)}px, ${Math.round(py + 16)}px)`;
    },
    hide() {
      el.hidden = true;
    },
  };
}
