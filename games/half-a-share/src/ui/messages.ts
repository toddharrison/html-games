// What the player is told (SPEC 5.2, 9.2): a flame of theirs, or one they can see, starting to gutter (once), going out
// and why, being lit; the light order's end; and why an order was refused. A few quiet lines at the foot of the page,
// the newest last, the older ones fading. A flame going out (not by hand) drops running to turns.

import { say } from '../content/text/index.ts';
import type { Event, GameState } from '../sim/state.ts';

/** Lines kept on the page. */
const KEEP = 3;

/** What these events tell the player (text keys), and whether running should drop to turns for them. */
export function toldOf(s: GameState, events: readonly Event[], seen: (x: number, y: number) => boolean): { lines: string[]; drop: boolean } {
  const me = s.hireling.body;
  const lines: string[] = [];
  let drop = false;
  for (const e of events) {
    if (e.kind === 'stopped') {
      if (e.body === me && e.why) lines.push(e.why);
      continue;
    }
    if (e.kind !== 'gutter' && e.kind !== 'out' && e.kind !== 'lit') continue;
    // Theirs, or one they can see.
    const at = s.items[e.item]!.at;
    const holder = e.body === null ? null : s.bodies[e.body]!;
    const visible = e.body === me || (at.on === 'floor' ? seen(at.x, at.y) : holder !== null && seen(holder.x, holder.y));
    if (!visible) continue;
    lines.push(e.why);
    if (e.kind === 'out' && e.cause !== 'hand') drop = true;
  }
  return { lines, drop };
}

/** The lines on the page: `tell` adds one (a text key), and only the last few stay. */
export function createLog(el: HTMLElement): { tell(key: string): void; lines(): string[] } {
  return {
    tell(key) {
      const p = document.createElement('p');
      p.textContent = say(key);
      el.append(p);
      while (el.children.length > KEEP) el.firstElementChild!.remove();
    },
    lines: () => [...el.children].map((p) => p.textContent ?? ''),
  };
}
