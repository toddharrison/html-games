// The event slip (SPEC 14.1, 11.2): an event's text, its choices, and each check's chance shown before the
// player commits. The game is paused until a choice is made.

import { eventById, choiceRefused } from '../sim/events.ts';
import { say } from '../content/text/text.ts';
import type { Command, GameState } from '../sim/state.ts';
import { sayIn } from './words.ts';

function el<K extends keyof HTMLElementTagNameMap>(tag: K, cls: string, parent?: HTMLElement, text?: string): HTMLElementTagNameMap[K] {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (text !== undefined) e.textContent = text;
  parent?.appendChild(e);
  return e;
}

export interface EventSlip {
  root: HTMLElement;
  /** Show the state's event, or hide when there is none. */
  update(s: GameState): void;
}

export function createEventSlip(host: HTMLElement, command: (cmd: Command) => void): EventSlip {
  const root = el('div', 'overlay event-overlay event-first', host);
  root.hidden = true;
  const slip = el('div', 'sheet event-slip', root);
  let shown = '';
  return {
    root,
    update(s) {
      const now = s.event;
      const key = now ? `${now.id}|${s.tick}` : '';
      if (!now) {
        root.hidden = true;
        shown = '';
        return;
      }
      if (shown && shown.startsWith(`${now.id}|`)) return;
      shown = key;
      const e = eventById(now.id)!;
      slip.replaceChildren();
      const text = sayIn(s, e.text, now.slots);
      el('p', 'event-text', slip, text.charAt(0).toUpperCase() + text.slice(1));
      e.choices.forEach((c, i) => {
        const why = choiceRefused(s, i);
        const b = el('button', 'event-choice', slip, sayIn(s, c.label, now.slots));
        if (c.check) el('span', 'odds', b, say('event.chance', { chance: now.odds[i]!, skill: `@skill.${c.check.skill}` }));
        b.disabled = why !== null;
        if (why) b.title = say(why);
        b.addEventListener('click', () => command({ c: 'choose', choice: i }));
      });
      root.hidden = false;
    },
  };
}
