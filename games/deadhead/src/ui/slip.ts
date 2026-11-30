// The shipper's slip (SPEC 4.5.1, 18.6): the first job's consignment note, pinned up under the roster, with the
// steps of the trip in the clerk's hand. Each ticks in pencil as the sim sees it done; the next one carries a
// line on how. Put in a pocket, it leaves a corner showing to take it out by (the captain's desk has it too).
// The place's name opens the chart at it. Every button is a command, or opens the chart.

import { SLIP_STEPS } from '../content/tutorial.ts';
import { say } from '../content/text/text.ts';
import { nextStep, stepDone } from '../sim/firstJob.ts';
import type { Command, GameState } from '../sim/state.ts';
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
  root: HTMLElement;
  update(s: GameState): void;
}

export function createSlip(host: HTMLElement, on: { command(cmd: Command): void; chart(place: number): void }): SlipPaper {
  const root = el('div', 'slip-host', host);
  let key = '';

  const draw = (s: GameState) => {
    root.replaceChildren();
    const f = s.first;
    const slip = f?.slip;
    if (!f || !slip) return;
    const j = f.job;
    const place = `#l${j.to}`;
    if (slip.away) {
      const pocket = el('button', 'slip-pocket', root, say('slip.out'));
      pocket.title = say('slip.outNote');
      pocket.addEventListener('click', () => on.command({ c: 'slip', away: false }));
      return;
    }
    const paper = el('div', 'shipper-slip', root);
    el('div', 'slip-head', paper, say('slip.head'));
    el('p', 'slip-what', paper, j.kind === 'haul' ? sayIn(s, 'slip.cargo', { tons: j.tons, good: `@good.${j.good}`, place }) : sayIn(s, 'slip.packet', { place }));
    el('p', 'slip-terms', paper, sayIn(s, 'slip.terms', { pay: j.pay.toLocaleString('en-GB'), place, deadline: dateText(s, j.deadline) }));
    el('p', 'slip-from', paper, sayIn(s, 'slip.from', { giver: j.giver, ship: s.ship.name }));
    if (f.handed) el('div', 'stamp-mark small slip-stamp', paper, say('slip.handed'));
    else if (s.ship.docked !== null && s.ship.docked !== j.to && !stepDone(s, 'plot')) {
      const chart = el('button', 'slip-link', paper, sayIn(s, 'slip.chart', { place }));
      chart.addEventListener('click', () => on.chart(j.to));
    }
    const list = el('ol', 'slip-steps', paper);
    const next = nextStep(s);
    SLIP_STEPS.forEach((step, i) => {
      const done = slip.done[i]!;
      const li = el('li', done ? 'done' : step === next ? 'next' : '', list);
      li.title = sayIn(s, `slip.step.${step}`, { place });
      el('span', 'tick', li, done ? '✓' : '');
      el('span', 'line', li, sayIn(s, `slip.step.${step}`, { place }));
      if (step === next) el('div', 'slip-hint', li, say(`slip.hint.${step}`));
    });
    // The panel scrolls: keep the line to do next in view.
    list.querySelector<HTMLElement>('li.next')?.scrollIntoView({ block: 'nearest' });
    el('p', 'slip-sign', paper, next ? say('slip.sign') : say('slip.done'));
    const away = el('button', 'small slip-away', paper, say('slip.away'));
    away.addEventListener('click', () => on.command({ c: 'slip', away: true }));
  };

  return {
    root,
    update(s) {
      const f = s.first;
      const k = f?.slip ? `${f.slip.done.join('')}|${f.slip.away}|${f.handed}|${s.ship.docked}|${s.ship.name}|${s.course?.to}` : '';
      if (k === key) return;
      key = k;
      draw(s);
    },
  };
}
