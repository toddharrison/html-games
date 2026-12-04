// The postmaster's note (SPEC 18.6, 7.6): the second note with the first job, teaching the mail on the same trip.
// On the desk its face shows what it is for, how many steps are done, and the one to do next; picked up, it is a
// loose paper (ui/loose.ts) with the steps in the postmaster's hand, ticked in pencil as the sim sees them done, the
// next with a line on how. Put away in the drawer or the bin, its hints stop. The slip's twin (ui/slip.ts).

import { POST_STEPS } from '../content/tutorial.ts';
import { say } from '../content/text/text.ts';
import { nextPostStep } from '../sim/firstJob.ts';
import { postOf, postRef } from '../sim/mail.ts';
import type { GameState } from '../sim/state.ts';
import { sayIn } from './words.ts';

function el<K extends keyof HTMLElementTagNameMap>(tag: K, cls: string, parent?: HTMLElement, text?: string): HTMLElementTagNameMap[K] {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (text !== undefined) e.textContent = text;
  parent?.appendChild(e);
  return e;
}

export interface PostNotePaper {
  root: HTMLElement;
  paper: HTMLElement;
  update(s: GameState): void;
  open(): void;
  close(): void;
  isOpen(): boolean;
}

/** `face`: where it is drawn on the desk. `host`: what its paper lies over. Whether it is picked up is the screen's. */
export function createPostNote(face: HTMLElement, host: HTMLElement, on: { picked(open: boolean): void; isPicked(): boolean }): PostNotePaper {
  const root = el('div', 'overlay slip-overlay post-note-overlay', host);
  root.hidden = true;
  const paper = el('div', 'shipper-slip post-note', root);
  let key = '';
  let last: GameState | null = null;

  const draw = (s: GameState) => {
    face.replaceChildren();
    paper.replaceChildren();
    const f = s.first;
    const post = f?.post;
    root.hidden = !f || !post || post.away || !on.isPicked();
    if (!f || !post) return;
    const where = `#l${f.job.to}`;
    const next = nextPostStep(s);
    const what = sayIn(s, 'postNote.what', { place: where });

    face.title = say('slip.read');
    el('div', 'slip-head', face, say('postNote.head'));
    el('div', 'slip-what', face, what);
    el('div', 'slip-progress', face, say('slip.progress', { done: post.done.filter(Boolean).length, all: POST_STEPS.length }));
    el('div', 'slip-card-next', face, next ? sayIn(s, `postNote.step.${next}`, { place: where }) : say('postNote.done'));
    if (root.hidden) return;

    const ref = postRef(postOf(s, f.job.from));
    el('div', 'slip-head', paper, say('postNote.head'));
    el('p', 'slip-what', paper, what);
    el('p', 'slip-from', paper, sayIn(s, 'postNote.from', { post: sayIn(s, ref.key, ref.slots), ship: s.ship.name, place: where }));
    const list = el('ol', 'slip-steps', paper);
    POST_STEPS.forEach((step, i) => {
      const done = post.done[i]!;
      const li = el('li', done ? 'done' : step === next ? 'next' : '', list);
      el('span', 'tick', li, done ? '✓' : '');
      el('span', 'line', li, sayIn(s, `postNote.step.${step}`, { place: where }));
      if (step === next) el('div', 'slip-hint', li, sayIn(s, `postNote.hint.${step}`, { place: where }));
    });
    el('p', 'slip-terms', paper, say('postNote.terms'));
    el('p', 'slip-sign', paper, next ? say('postNote.sign') : say('postNote.done'));
  };

  const redraw = () => {
    key = '';
    if (last) draw(last);
  };

  return {
    root,
    paper,
    update(s) {
      last = s;
      const p = s.first?.post;
      const k = p ? `${p.done.join('')}|${p.away}|${s.ship.name}|${on.isPicked()}` : '';
      if (k === key) return;
      key = k;
      draw(s);
    },
    open: () => {
      on.picked(true);
      redraw();
    },
    close: () => {
      on.picked(false);
      redraw();
    },
    isOpen: () => !root.hidden,
  };
}
