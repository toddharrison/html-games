// The customs paper (SPEC 13.6, 18.6): after an arrest, a notice of seizure: what was found in the hold,
// the charges on the sheet, the fine, and any days in the cells. The game waits until it is read; reading
// it serves the days (the `noted` command).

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

const marks = (n: number) => Math.round(n).toLocaleString('en-GB');

export interface NoticePaper {
  root: HTMLElement;
  /** Show the state's customs notice, or hide when there is none. */
  update(s: GameState): void;
}

export function createNoticePaper(host: HTMLElement, command: (cmd: Command) => void): NoticePaper {
  const root = el('div', 'overlay event-overlay notice-overlay', host);
  root.hidden = true;
  const paper = el('div', 'sheet customs-notice', root);
  let shown = -1;
  return {
    root,
    update(s) {
      const n = s.law.notice;
      if (!n) {
        root.hidden = true;
        shown = -1;
        return;
      }
      if (shown === n.t) return;
      shown = n.t;
      paper.replaceChildren();
      el('div', 'stamp-mark big seized', paper, say('notice.title'));
      el('p', '', paper, sayIn(s, 'notice.place', { place: `#l${n.place}`, gov: `#g${n.polity}` }));
      if (n.found.length) {
        const lines = n.found.map((f) => sayIn(s, 'notice.foundRow', { tons: f.tons, good: `@good.${f.good}` })).join(', ');
        el('p', '', paper, say('notice.found', { lines }));
      } else el('p', '', paper, say('notice.nothing'));
      el('p', '', paper, say('notice.charges', { sum: n.sum }));
      el('p', '', paper, say('notice.fine', { fine: marks(n.fine) }));
      if (n.days > 0) el('p', 'warn', paper, say('notice.cell', { days: n.days }));
      const b = el('button', 'sign', paper, n.days > 0 ? say('notice.serve', { days: n.days }) : say('notice.ok'));
      b.addEventListener('click', () => command({ c: 'noted' }));
      root.hidden = false;
    },
  };
}
