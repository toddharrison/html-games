// The ending (SPEC 4.6; until the paper and the abstract are built, provisional, Q65): after the cutaway has held on
// the scientist, the grant application's file copy drops onto the screen, the ending's stamp struck over REJECTED
// (TERMINATED when killed, WITHDRAWN when fled), with the day and hour the file was closed and the notebook's last
// line. *New application* on it opens a fresh form. No summary, no confirmation.

import { say } from '../content/text/index.ts';
import { sayLine } from '../sim/hook/notebook.ts';
import type { GameState, Setup } from '../sim/state.ts';
import { head, returned } from './form.ts';
import { el } from './papers/draw.ts';
import { when } from './papers/pages.ts';

/** What the file copy shows, from the state alone. */
export interface EndingView {
  /** The stamp struck over REJECTED. */
  stamp: string;
  applicant: string;
  reference: string;
  /** "Day 3, 14:20." */
  closed: string;
  /** The notebook's last line, or null if it has none. */
  last: string | null;
}

/** The file copy of a run that has ended; null while it goes on. */
export function endingView(s: GameState): EndingView | null {
  if (!s.ending) return null;
  const last = s.known.lines[s.known.lines.length - 1];
  return {
    stamp: say(`papers.ending.${s.ending.kind}`),
    applicant: s.applicant,
    reference: s.setup.seed,
    closed: when(s.ending.tick),
    last: last ? sayLine(last) : null,
  };
}

/** Drop the file copy onto the screen. `onNew` opens a fresh form. */
export function showEnding(root: HTMLElement, v: EndingView, setup: Setup, version: string, onNew: () => void): void {
  const desk = el('div', 'ending', root);
  const sheet = el('div', 'rf-sheet application returned file-copy', desk);
  sheet.dataset.paper = 'ending';
  el('div', 'copy-mark', sheet, say('papers.ending.copy'));
  head(sheet, version);
  returned(sheet, v.applicant, setup);

  el('p', 'closed', sheet, say('papers.ending.closed', { when: v.closed }));
  el('p', 'small', sheet, say('papers.ending.last'));
  el('p', 'last-line', sheet, v.last ?? say('papers.ending.none'));

  const stamps = el('div', 'stamps', sheet);
  const rejected = el('div', 'stamp struck', stamps);
  el('div', 'stamp-word', rejected, say('papers.stamp.rejected'));
  el('div', 'stamp-date', rejected, say('papers.stamp.date'));
  const ended = el('div', 'stamp over', stamps);
  el('div', 'stamp-word', ended, v.stamp);
  el('div', 'stamp-date', ended, v.closed);

  const acts = el('div', 'acts', sheet);
  const again = el('button', 'proceed', acts, say('papers.ending.new'));
  again.type = 'button';
  again.dataset.act = 'new';
  again.addEventListener('click', onNew);
}
