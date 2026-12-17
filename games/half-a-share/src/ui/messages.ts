// What the player is told (SPEC 5.2, 9.2, 7.9): a flame of theirs, or one they can see, starting to gutter (once),
// going out and why, being lit; the light order's end; why an order was refused; and every line the party says, with
// who said it (by name only when the speaker can't be seen: a voice from the dark). A few quiet lines at the foot of
// the page, the newest last, the older ones fading. A flame going out (not by hand) drops running to turns, and so does
// an order given that still stands.

import { say } from '../content/text/index.ts';
import type { Event, GameState } from '../sim/state.ts';
import { nameOf } from './party.ts';

/** Lines kept on the page. */
const KEEP = 3;

/** A line told: a text key, or one with its slots. */
export type Told = string | { key: string; slots: Record<string, string> };

/**
 * The party's stops that a line said in the same breath tells for itself: an order given stopped the hireling's walk
 * or follow, or a Wait's answer ended their standing.
 */
const SAID_BY = { order: ['party.stop.order', 'party.stop.halt'], reply: ['party.stop.done'] } as const;

/** What these events tell the player, and whether running should drop to turns for them. */
export function toldOf(s: GameState, events: readonly Event[], seen: (x: number, y: number) => boolean): { lines: Told[]; drop: boolean } {
  const me = s.hireling.body;
  const lines: Told[] = [];
  let drop = false;
  const told: string[] = [];
  for (const e of events) if (e.kind === 'said') told.push(...(e.order ? SAID_BY.order : e.reply ? SAID_BY.reply : []));
  for (const e of events) {
    if (e.kind === 'stopped') {
      if (e.body === me && e.why && !told.includes(e.why)) lines.push(e.why);
      continue;
    }
    if (e.kind === 'said') {
      const b = s.bodies[e.body]!;
      lines.push({ key: seen(b.x, b.y) ? 'party.page.said' : 'party.page.heard', slots: { name: nameOf(s, e.body), line: say(e.why) } });
      // Newly given and still standing: one done in the same breath (a Follow while following) asks nothing.
      const o = s.party.order;
      if (e.order && o?.by === e.body && o.line === e.why) drop = true;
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

/** The lines on the page: `tell` adds one, and only the last few stay. */
export function createLog(el: HTMLElement): { tell(line: Told): void; lines(): string[] } {
  return {
    tell(line) {
      const p = document.createElement('p');
      p.textContent = typeof line === 'string' ? say(line) : say(line.key, line.slots);
      el.append(p);
      while (el.children.length > KEEP) el.firstElementChild!.remove();
    },
    lines: () => [...el.children].map((p) => p.textContent ?? ''),
  };
}
