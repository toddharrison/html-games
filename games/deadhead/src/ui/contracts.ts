// The contracts (SPEC 7.1, 18.6): every job taken is its slip, unpinned from the board and kept. On the desk they are
// a bundle in a clip, its face saying how many and the one due soonest; a new one lands on top of the desk. Picked
// up, the clip is a loose paper (ui/loose.ts) with each slip as it was on the board, and how long is left. The job
// board draws its pinned slips with the same `contractSlip`.

import { say } from '../content/text/text.ts';
import { DAY } from '../content/tuning.ts';
import { calendar } from '../sim/clock.ts';
import { routeBetween } from '../sim/course.ts';
import type { GameState, Job } from '../sim/state.ts';
import { sayIn } from './words.ts';

function el<K extends keyof HTMLElementTagNameMap>(tag: K, cls: string, parent?: HTMLElement, text?: string): HTMLElementTagNameMap[K] {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (text !== undefined) e.textContent = text;
  parent?.appendChild(e);
  return e;
}

const marks = (n: number) => Math.round(n).toLocaleString('en-GB');
const dateOf = (s: GameState, t: number) => say('top.date', { ...calendar(t, s.year) });

/** A job in a line: what, and where to. */
export function jobLine(s: GameState, j: Job): string {
  return j.kind === 'haul'
    ? sayIn(s, 'jobs.haul', { tons: j.tons, good: `@good.${j.good}`, place: `#l${j.to}` })
    : j.kind === 'courier'
      ? sayIn(s, 'jobs.courier', { place: `#l${j.to}` })
      : j.kind === 'mail'
        ? sayIn(s, 'jobs.mail', { n: j.sacks ?? 0, place: `#l${j.to}` })
        : sayIn(s, 'jobs.fare', { place: `#l${j.to}`, who: `@${j.who}` });
}

/** A job's slip: what, the terms, the penalty, who gives it. */
export function contractSlip(parent: HTMLElement, s: GameState, j: Job): HTMLElement {
  const slip = el('div', `slip ${j.kind}`, parent);
  el('div', 'what', slip, jobLine(s, j));
  const r = routeBetween(s.sector, j.from, j.to);
  const trip = r ? say('jobs.trip', { days: (r.hours / 24).toFixed(1) }) : '';
  el('div', '', slip, say('jobs.terms', { pay: marks(j.pay), deadline: dateOf(s, j.deadline), days: Math.floor((j.deadline - s.time) / DAY), trip }));
  if (j.penalty) el('div', 'note', slip, say('jobs.penalty', { penalty: marks(j.penalty) }));
  if (j.danger) el('div', 'note danger', slip, say('jobs.danger', { n: j.danger }));
  el('div', 'note', slip, sayIn(s, 'jobs.giver', { giver: j.giver }));
  return slip;
}

/** How long a contract has left, in words: days, today, or late. */
function left(s: GameState, j: Job): string {
  const days = Math.floor((j.deadline - s.time) / DAY);
  return days < 0 ? say('contracts.late', { n: -days }) : days === 0 ? say('contracts.today') : say('contracts.left', { n: days });
}

export interface ContractsPaper {
  root: HTMLElement;
  paper: HTMLElement;
  update(s: GameState): void;
  open(): void;
  close(): void;
  isOpen(): boolean;
}

/** `face`: where the clip is drawn on the desk. `host`: what its paper lies over. Whether it is picked up is the screen's. */
export function createContracts(face: HTMLElement, host: HTMLElement, on: { picked(open: boolean): void; isPicked(): boolean }): ContractsPaper {
  const root = el('div', 'overlay slip-overlay contracts-overlay', host);
  root.hidden = true;
  const paper = el('div', 'shipper-slip contracts', root);
  let key = '';
  let last: GameState | null = null;

  const draw = (s: GameState) => {
    face.replaceChildren();
    paper.replaceChildren();
    const held = [...s.contracts].sort((a, b) => a.deadline - b.deadline);
    root.hidden = !held.length || !on.isPicked();
    if (!held.length) return;
    face.title = say('contracts.read');
    el('div', 'slip-head', face, say('contracts.head'));
    el('div', 'slip-what', face, say('contracts.count', { n: held.length }));
    el('div', 'slip-card-next', face, say('contracts.next', { what: jobLine(s, held[0]!), left: left(s, held[0]!) }));
    if (root.hidden) return;
    el('div', 'slip-head', paper, say('contracts.head'));
    const list = el('div', 'slips contract-slips', paper);
    for (const j of held) {
      const slip = contractSlip(list, s, j);
      el('div', `contract-left${j.deadline < s.time ? ' late' : ''}`, slip, left(s, j));
    }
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
      const k = `${s.contracts.map((j) => j.id).join(',')}|${Math.floor(s.time / DAY)}|${on.isPicked()}`;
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
