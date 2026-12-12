// The hand's tag (SPEC 19.3, 7.4; provisional, Q65): a manila tag tied on with string at the foot of the screen, in
// the papers' look, saying what is in hand: a device's number, its core's look, its charges as pips, and its dial
// (1, 2, 3, set by a click here, or R); or a body's name. *Set down* puts what is held down at the feet (G). While the
// hands are at work, what they are doing and how far. Nothing on it says what a device does: not its principle, not
// its modifiers, not even once the notebook has inked them (that is the notebook's to say).
//
// It is the driven body's hand: driving a body with no hands (a swap, SPEC 7.7), the tag is put away. The sim keeps
// what was held in `scientist.hand` all the while (not dropped, and no command can use it, sim/hook/held.ts
// `canAct`); it is in hand again when the scientist is back in a body with hands.

import { HOOK } from '../content/hook.ts';
import { SPECIES } from '../content/species.ts';
import { say } from '../content/text/index.ts';
import type { Command } from '../sim/commands.ts';
import { bodyInHand } from '../sim/hook/held.ts';
import { deviceInHand } from '../sim/scientist.ts';
import type { GameState } from '../sim/state.ts';
import { bodyName } from './hover.ts';
import { button, el, swatch } from './papers/draw.ts';
import { lookWord } from './papers/pages.ts';

/** What the hand's tag shows: a device, a body, or (a take under way) only the work. */
export type HandTagView =
  | { kind: 'device'; n: number; core: string; look: string; pips: boolean[]; dial: 1 | 2 | 3; job: string | null }
  | { kind: 'body'; name: string; job: string | null }
  | { kind: 'empty'; job: string };

/** The hand's tag, worked out from the state; null when the hand is empty and idle, or the driven body has none. */
export function handTag(s: GameState): HandTagView | null {
  if (SPECIES[s.bodies[s.scientist.body]!.species].plan !== 'upright') return null;
  const job = s.hook.hand ? say(`papers.hand.job.${s.hook.hand.job}`) : null;
  const n = deviceInHand(s.scientist);
  const d = n === null ? null : (s.hook.devices.find((x) => x.n === n) ?? null);
  if (d) {
    const pips = Array.from({ length: HOOK.charges }, (_, i) => i < d.charges);
    return { kind: 'device', n: d.n, core: d.core, look: lookWord(d.core), pips, dial: d.dial, job };
  }
  const b = bodyInHand(s);
  if (b) return { kind: 'body', name: bodyName(s, b), job };
  return job ? { kind: 'empty', job } : null;
}

/** The tag on the page. `update` each frame redraws it only when what it shows changes. */
export function makeHandTag(root: HTMLElement, send: (cmd: Command) => void): { update(s: GameState, paused: boolean): void } {
  const tag = el('div', 'hand-tag', root);
  tag.hidden = true;
  tag.dataset.tag = 'hand';
  // A button pressed here never takes the keyboard's focus (Space is the pause).
  tag.addEventListener('mousedown', (e) => e.preventDefault());
  let sig = '';
  let fill: HTMLElement | null = null;

  return {
    update(s, paused) {
      const v = handTag(s);
      const j = s.hook.hand;
      const next = JSON.stringify([v, paused]);
      if (next !== sig) {
        sig = next;
        tag.replaceChildren();
        fill = null;
        tag.hidden = v === null;
        if (!v) return;
        el('div', 'string', tag);
        el('div', 'eyelet', tag);
        const card = el('div', 'card', tag);
        if (v.kind === 'device') {
          el('div', 'printed', card, say('hook.device', { n: v.n }));
          const look = el('div', 'look', card);
          look.appendChild(swatch(v.core));
          el('span', 'hand', look, v.look);
          const pips = el('div', 'pips', card);
          el('span', 'label', pips, say('papers.hand.charges'));
          for (const on of v.pips) el('span', on ? 'pip on' : 'pip', pips);
          const dial = el('div', 'hand-dial', card);
          el('span', 'label', dial, say('papers.hand.dial'));
          for (const n of [1, 2, 3] as const) {
            const b = button(dial, String(n), 'dial', !paused && v.dial !== n && !j, () => send({ c: 'dial', n }));
            b.dataset.dial = String(n);
            b.classList.toggle('on', v.dial === n);
            b.setAttribute('aria-pressed', String(v.dial === n));
          }
        } else if (v.kind === 'body') el('div', 'printed', card, v.name);
        if (v.kind !== 'empty') button(card, say('papers.hand.drop'), 'drop', !paused && !j, () => send({ c: 'drop' }));
        if (v.job) {
          el('div', 'job hand', card, v.job);
          fill = el('div', '', el('div', 'work', card));
        }
      }
      if (fill && j) fill.style.width = `${Math.floor((j.done * 100) / j.need)}%`;
    },
  };
}
