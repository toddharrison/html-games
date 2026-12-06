// The shipper's slip (SPEC 4.5.1, 18.6): the first job's consignment note. On the desk (ui/desk.ts) its face shows
// what it is for, how many steps are done, and the step to do next in pencil; picked up, it is a loose paper
// (ui/loose.ts) with the steps of the trip in the clerk's hand, each ticked in pencil as the sim sees it done, the
// next with a line on how. The place's name opens the chart at it. Put away in the drawer or the bin, the hints stop.

import { SLIP_STEPS } from '../content/tutorial.ts';
import { say } from '../content/text/text.ts';
import { nextStep, stepDone } from '../sim/firstJob.ts';
import type { GameState } from '../sim/state.ts';
import { dateText } from './port.ts';
import { sayIn } from './words.ts';

function el<K extends keyof HTMLElementTagNameMap>(tag: K, cls: string, parent?: HTMLElement, text?: string): HTMLElementTagNameMap[K] {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (text !== undefined) e.textContent = text;
  parent?.appendChild(e);
  return e;
}

export interface SlipPaper {
  /** The overlay and the paper in it, to be made loose. */
  root: HTMLElement;
  paper: HTMLElement;
  update(s: GameState): void;
  open(): void;
  close(): void;
  isOpen(): boolean;
}

/**
 * `face`: where it is drawn on the desk. `host`: what its paper lies over. Whether it is picked up is the screen's
 * layout (`picked`, `isPicked`).
 */
export function createSlip(face: HTMLElement, host: HTMLElement, on: { chart(place: number): void; contracts(): void; picked(open: boolean): void; isPicked(): boolean }): SlipPaper {
  const root = el('div', 'overlay slip-overlay', host);
  root.hidden = true;
  const paper = el('div', 'shipper-slip', root);
  let key = '';
  let last: GameState | null = null;

  const redraw = () => {
    key = '';
    if (last) draw(last);
  };

  const draw = (s: GameState) => {
    face.replaceChildren();
    paper.replaceChildren();
    const f = s.first;
    const slip = f?.slip;
    root.hidden = !f || !slip || slip.away || !on.isPicked();
    if (!f || !slip) return;
    const j = f.job;
    const where = `#l${j.to}`;
    const next = nextStep(s);
    const what = j.kind === 'haul' ? sayIn(s, 'slip.cargo', { tons: j.tons, good: `@good.${j.good}`, place: where }) : sayIn(s, 'slip.packet', { place: where });

    // On the desk: the head, what it is for, and the step to do next in pencil.
    face.title = say('slip.read');
    el('div', 'slip-head', face, say('slip.head'));
    el('div', 'slip-what', face, what);
    el('div', 'slip-progress', face, say('slip.progress', { done: slip.done.filter(Boolean).length, all: SLIP_STEPS.length }));
    el('div', 'slip-card-next', face, next ? sayIn(s, `slip.step.${next}`, { place: where }) : say('slip.done'));
    if (root.hidden) return;

    // Picked up: the whole of it.
    el('div', 'slip-head', paper, say('slip.head'));
    el('p', 'slip-what', paper, what);
    // The terms are the contract's, in the clip with the others she holds (SPEC 7.1, 18.6): the note points there
    // and doesn't say them over. Once it is signed for there is no contract to point at: the note says what it paid.
    if (f.handed) el('p', 'slip-terms', paper, sayIn(s, 'slip.terms', { pay: j.pay.toLocaleString('en-GB'), place: where, deadline: dateText(s, j.deadline) }));
    else {
      const terms = el('p', 'slip-terms', paper, say('slip.contract'));
      const clip = el('button', 'slip-link to-contracts', terms, say('slip.contractLink'));
      clip.addEventListener('click', () => on.contracts());
    }
    el('p', 'slip-from', paper, sayIn(s, 'slip.from', { giver: j.giver, ship: s.ship.name }));
    if (f.handed) el('div', 'stamp-mark small slip-stamp', paper, say('slip.handed'));
    else if (s.ship.docked !== null && s.ship.docked !== j.to && !stepDone(s, 'plot')) {
      const chart = el('button', 'slip-link', paper, sayIn(s, 'slip.chart', { place: where }));
      chart.addEventListener('click', () => on.chart(j.to));
    }
    const list = el('ol', 'slip-steps', paper);
    SLIP_STEPS.forEach((step, i) => {
      const done = slip.done[i]!;
      const li = el('li', done ? 'done' : step === next ? 'next' : '', list);
      li.title = sayIn(s, `slip.step.${step}`, { place: where });
      el('span', 'tick', li, done ? '✓' : '');
      el('span', 'line', li, sayIn(s, `slip.step.${step}`, { place: where }));
      if (step === next) el('div', 'slip-hint', li, say(`slip.hint.${step}`));
    });
    el('p', 'slip-sign', paper, next ? say('slip.sign') : say('slip.done'));
  };

  return {
    root,
    paper,
    update(s) {
      last = s;
      const f = s.first;
      const k = f?.slip ? `${f.slip.done.join('')}|${f.slip.away}|${f.handed}|${s.ship.docked}|${s.ship.name}|${s.course?.to}|${on.isPicked()}` : '';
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
