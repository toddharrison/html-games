// Her post (SPEC 18.6; 7.3, 7.5, 7.6): a letter picked up at a port lies on the desk in its envelope (ui/desk.ts),
// the lender's bills, a creditor's demands, a postmaster's word about a contract, a postcard. Opened, it is a loose
// paper (ui/loose.ts): who it is from, where and when it was posted, and what it says. One letter is up at a time;
// which one is the screen's. What a letter says is the sim's (`GameState.post`); nothing here changes it.

import { say } from '../content/text/text.ts';
import type { GameState, Letter } from '../sim/state.ts';
import { sayIn } from './words.ts';

function el<K extends keyof HTMLElementTagNameMap>(tag: K, cls: string, parent?: HTMLElement, text?: string): HTMLElementTagNameMap[K] {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (text !== undefined) e.textContent = text;
  parent?.appendChild(e);
  return e;
}

const marks = (n: number) => Math.round(n).toLocaleString('en-GB');
/** The slots of a letter that are sums of marks. */
const SUMS = ['due', 'principal', 'owed', 'sum', 'installment'];
/** The letters that are notices: a red rule on the envelope and the page. */
const NOTICES = ['letter.lien', 'letter.repossessed', 'letter.collectors', 'letter.credit.demand', 'letter.credit.default', 'letter.contractEnded'];

/** What a letter says. */
export function letterText(s: GameState, l: Letter): string {
  const sums = Object.fromEntries(SUMS.map((k) => [k, marks(Number(l.slots[k] ?? 0))]));
  return sayIn(s, l.key, { ...l.slots, ...sums });
}

/** A letter's kind, as a class: `bill`, `lien`, `credit-late`, `postcard`. */
export const letterKind = (l: Letter): string => l.key.replace('letter.', '').replace('.', '-');

/** Who a letter is from: the lender, a creditor, a postmaster, someone she knows. */
export function letterFrom(s: GameState, l: Letter): string {
  const who = l.key.startsWith('letter.credit.') ? 'creditor' : l.key === 'letter.postcard' ? 'person' : l.key.startsWith('letter.contract') ? 'post' : 'lender';
  const text = sayIn(s, `letterFrom.${who}`, l.slots);
  return text.charAt(0).toUpperCase() + text.slice(1);
}

export const isNotice = (l: Letter): boolean => NOTICES.includes(l.key);

export interface LetterDeps {
  /** A letter is picked up (its number in the run's post), or put down (-1). */
  picked(n: number): void;
  which(): number;
  date(s: GameState, t: number): string;
}

export interface LetterPaper {
  root: HTMLElement;
  paper: HTMLElement;
  update(s: GameState): void;
  open(n: number): void;
  close(): void;
  isOpen(): boolean;
}

/** `host`: what the paper lies over. */
export function createLetterPaper(host: HTMLElement, on: LetterDeps): LetterPaper {
  const root = el('div', 'overlay slip-overlay letter-overlay', host);
  root.hidden = true;
  const paper = el('div', 'shipper-slip letter-paper', root);
  let key = '';
  let last: GameState | null = null;

  const draw = (s: GameState) => {
    const n = on.which();
    const l = n >= 0 ? s.post[n] : undefined;
    // A letter that isn't hers yet (another run's number) is nothing to read.
    root.hidden = !l || !l.read;
    paper.replaceChildren();
    if (!l || root.hidden) return;
    paper.className = `shipper-slip letter-paper loose-paper ${letterKind(l)}${isNotice(l) ? ' notice' : ''}`;
    el('div', 'slip-head', paper, letterFrom(s, l));
    el('p', 'letter-posted', paper, l.from >= 0 ? sayIn(s, 'letter.postedAt', { place: `#l${l.from}`, date: on.date(s, l.t) }) : say('letter.byHand', { date: on.date(s, l.t) }));
    el('p', 'letter-body', paper, letterText(s, l));
    el('p', 'letter-foot', paper, say('letter.keep'));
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
      const k = `${on.which()}|${s.post.length}|${s.post[on.which()]?.read ?? ''}`;
      if (k === key) return;
      key = k;
      draw(s);
    },
    open: (n) => {
      on.picked(n);
      redraw();
    },
    close: () => {
      on.picked(-1);
      redraw();
    },
    isOpen: () => !root.hidden,
  };
}
