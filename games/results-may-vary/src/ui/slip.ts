// A typed slip dropped at the top of the cutaway, in the papers' look (not the strip): a save that failed, a run
// that could not be cleared, a notebook that couldn't be read. It stays a while, or until clicked away.

import { el } from './papers/draw.ts';

/** How long a slip stays, ms. */
const SLIP_MS = 8000;

export function makeSlip(root: HTMLElement): { show(text: string): void } {
  const slip = el('div', 'slip', root);
  slip.hidden = true;
  slip.dataset.slip = '';
  let timer = 0;
  slip.addEventListener('click', () => (slip.hidden = true));
  return {
    show(text) {
      slip.textContent = text;
      slip.hidden = false;
      window.clearTimeout(timer);
      timer = window.setTimeout(() => (slip.hidden = true), SLIP_MS);
    },
  };
}
