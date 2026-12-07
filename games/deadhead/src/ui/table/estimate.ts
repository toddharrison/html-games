// The yard's estimate on the drawing table (SPEC 8.12, 18.6): the right-hand paper. The priced lines and the
// total, when she comes out, the cash in hand, her numbers as she is and as drawn, the red pencil, and the two
// buttons. Drawn afresh from its arguments each time the pencilled list or the game changes.

import { REFIT } from '../../content/refit.ts';
import { say, TEXT } from '../../content/text/text.ts';
import { HOUR } from '../../content/tuning.ts';
import type { Problem } from '../../sim/deck.ts';
import { statsOf } from '../../sim/plans.ts';
import type { RefitPlan } from '../../sim/refit.ts';
import type { GameState } from '../../sim/state.ts';
import { dateText } from '../port.ts';

export interface EstimateAsk {
  sign(): void;
  away(): void;
  /** A red-pencil line clicked: show where it is on the sheet. */
  find(p: Problem): void;
}

function el<K extends keyof HTMLElementTagNameMap>(tag: K, cls: string, parent?: HTMLElement, text?: string): HTMLElementTagNameMap[K] {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (text !== undefined) e.textContent = text;
  parent?.appendChild(e);
  return e;
}

const marks = (n: number) => Math.round(n).toLocaleString('en-GB');

/** A table row of cells; the first a label, the rest numbers. */
function row(table: HTMLElement, cls: string, cells: string[]): HTMLTableRowElement {
  const tr = el('tr', cls, table);
  cells.forEach((c, i) => el('td', i > 0 ? 'num' : '', tr, c));
  return tr;
}

/**
 * A red-pencil line as the yard writes it. The plan checks' own lines are the ship builder's, a fitting named by
 * its id: where the yard has words for a rule (`table.red.<rule>`) it uses them, the fitting named by its kind.
 */
function redLine(r: RefitPlan, p: Problem): string {
  const key = `table.red.${p.rule}`;
  if (TEXT[key] === undefined) return say(`check.${p.rule}`, p.slots ?? {});
  const slots: Record<string, string | number> = {};
  for (const [k, v] of Object.entries(p.slots ?? {})) {
    const f = r.plan.fixtures.find((x) => x.id === v);
    slots[k] = f ? `@fixture.${f.kind}` : v;
  }
  return say(key, slots);
}

/** The yard's estimate for a refit as pencilled, drawn into `host` (emptied first). `refused` is `refitRefused`'s text key, or null. */
export function drawEstimate(host: HTMLElement, s: GameState, r: RefitPlan, refused: string | null, ask: EstimateAsk): void {
  host.replaceChildren();
  el('div', 'what', host, say('table.est.title'));

  const est = r.estimate;
  if (est.lines.length === 0) el('p', 'note', host, say('table.est.none', { survey: marks(REFIT.survey.price) }));
  else {
    const lines = el('table', 'lines', host);
    row(lines, 'head', ['', say('table.est.marks'), say('table.est.hours')]);
    for (const l of est.lines) row(lines, '', [say(l.key, l.slots), marks(l.price), String(l.hours)]);
    row(lines, 'total', [say('table.est.total'), marks(est.price), String(est.hours)]);
    el('p', '', host, say('table.est.out', { hours: est.hours, when: dateText(s, Math.max(s.yardUntil, s.time) + est.hours * HOUR) }));
  }
  el('p', est.price > s.money ? 'warn' : '', host, say('table.est.cash', { cash: marks(s.money) }));

  el('div', 'what', host, say('table.n.title'));
  const is = statsOf(s);
  const numbers = el('table', 'numbers', host);
  row(numbers, 'head', ['', say('table.n.is'), say('table.n.drawn')]);
  for (const k of ['hold', 'berths', 'stores', 'tank'] as const) row(numbers, is[k] !== r.stats[k] ? 'changed' : '', [say(`table.n.${k}`), String(is[k]), String(r.stats[k])]);

  if (r.problems.length > 0) {
    el('div', 'what', host, say('table.red'));
    const red = el('ol', 'red', host);
    const seen = new Set<string>();
    for (const p of r.problems) {
      if (seen.size >= 50) break;
      const text = redLine(r, p);
      if (seen.has(text)) continue;
      seen.add(text);
      el('li', '', red, text).addEventListener('click', () => ask.find(p));
    }
  }

  const foot = el('div', 'foot', host);
  const sign = el('button', '', foot, say('table.sign'));
  sign.disabled = refused !== null;
  sign.addEventListener('click', () => ask.sign());
  if (refused !== null) el('p', 'note', foot, say(refused));
  el('button', '', foot, say('table.away')).addEventListener('click', () => ask.away());
}
