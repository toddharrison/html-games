// The register of captains (SPEC 16, 18.6, M5b): the harbour office's ledger of everyone who signed for a ship
// here before, as the legacy record keeps it. A line a run (the captain, the ship, how it ended, the year, what
// the file said), the unlocks each earned stamped beside it, and what the rest would take. Clearing it is offered
// with a confirmation (SPEC 16.4). It reads the record the platform hands it and changes nothing else.

import { UNLOCKS } from '../content/legacy.ts';
import { say } from '../content/text/text.ts';
import type { Legacy } from '../sim/legacy.ts';

function el<K extends keyof HTMLElementTagNameMap>(tag: K, cls: string, parent?: HTMLElement, text?: string): HTMLElementTagNameMap[K] {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (text !== undefined) e.textContent = text;
  parent?.appendChild(e);
  return e;
}

export function openRegister(host: HTMLElement, legacy: Legacy, on: { close(): void; clear(): void }): HTMLElement {
  const root = el('div', 'overlay register-overlay', host);
  const book = el('div', 'sheet register', root);
  const head = el('div', 'book-head', book);
  el('h1', '', head, say('register.title'));
  el('span', 'note', head, say('register.note'));
  const close = el('button', 'small close', head, say('register.close'));
  close.addEventListener('click', () => {
    root.remove();
    on.close();
  });
  const page = el('div', 'page', book);
  if (!legacy.runs.length) el('p', 'note', page, say('register.empty'));
  for (const r of legacy.runs) {
    const row = el('div', 'register-row', page);
    el('div', `register-stamp ${r.ending}`, row, say(`end.${r.ending}`));
    el('div', 'register-name', row, say('register.line', { captain: r.captain, ship: r.ship, cls: say(`class.${r.cls}`), year: r.year, days: r.days }));
    el('div', 'note', row, say('register.sub', { mode: say(`mode.${r.mode}`), background: say(`background.${r.background}`), trips: r.trips, jobs: r.jobs, custom: r.custom ? say('register.custom') : '', fate: say(r.to?.yard ? 'register.fate.sold.yard' : `register.fate.${r.fate}`, { to: r.to?.name ?? '' }) }));
    if (r.epitaph[0]) el('div', 'pencil', row, r.epitaph[0]);
    if (r.hands.length) el('div', 'note', row, say('register.hands', { hands: r.hands.join(', ') }));
    if (r.unlocked.length) el('div', 'pencil', row, say('register.earned', { list: r.unlocked.map((u) => say(`unlock.${u}`)).join('; ') }));
  }
  el('h2', '', page, say('register.unlocks'));
  const ul = el('ul', 'register-unlocks', page);
  for (const u of UNLOCKS) {
    const got = legacy.unlocks.includes(u.id);
    el('li', got ? 'got' : '', ul, `${say(`unlock.${u.id}`)}: ${say(got ? 'register.got' : `unlock.${u.id}.how`)}`);
  }
  el('p', 'note', page, say('register.rules'));
  const foot = el('div', 'button-row', page);
  const clear = el('button', 'small', foot, say('register.clear'));
  let armed = false;
  clear.addEventListener('click', () => {
    if (!armed) {
      armed = true;
      clear.textContent = say('register.clearSure');
      return;
    }
    root.remove();
    on.clear();
  });
  return root;
}
