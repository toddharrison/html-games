// The captain's notebook (SPEC 7.2, 14.2, 14.3, 18.6, M5a): a pocket book of squared paper, in pencil. The
// people she knows (where, how met, how they stand with her), what she has heard (who said it, when, where,
// and once she has seen for herself, how it turned out: never the truth before), and the tales she has been told.

import { say } from '../content/text/text.ts';
import { natureKnown, trustWord } from '../sim/trust.ts';
import { storyText } from '../sim/stories.ts';
import type { GameState, Rumour } from '../sim/state.ts';
import { dateText } from './port.ts';
import { nameWord, postRef } from '../sim/mail.ts';
import { sayIn } from './words.ts';

function el<K extends keyof HTMLElementTagNameMap>(tag: K, cls: string, parent?: HTMLElement, text?: string): HTMLElementTagNameMap[K] {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (text !== undefined) e.textContent = text;
  parent?.appendChild(e);
  return e;
}

/** What a rumour says, in words (never how true it is). */
export function rumourText(s: GameState, r: Rumour): string {
  const c = r.claim;
  const more = r.told === 'exaggerated' ? '.more' : '';
  switch (c.k) {
    case 'price':
      return sayIn(s, 'rumour.price', { place: `#l${c.place}`, price: c.price, good: `@good.${c.good}` });
    case 'patrol':
      return sayIn(s, `rumour.patrol${more}`, { gov: `#g${c.polity}`, system: `#y${c.system}` });
    case 'pirates':
      return sayIn(s, `rumour.pirates${more}`, { band: `#o${c.band}`, system: `#y${c.system}` });
    case 'wreck':
      return sayIn(s, `rumour.wreck${more}`, { ship: `#s${c.ship}`, system: `#y${c.system}` });
    case 'work':
      return sayIn(s, `rumour.work${more}`, { person: `#p${c.person}`, place: `#l${c.place}` });
    case 'politics':
      return sayIn(s, `rumour.politics.${c.what}`, { a: `#g${c.a}`, b: `#g${c.b}` });
  }
}

/** Who told her, and where. */
function sourceText(s: GameState, r: Rumour): string {
  return sayIn(s, `notebook.from.${r.via}`, { person: r.source || '@rumour.via.bar', place: `#l${r.place}` });
}

export interface Notebook {
  root: HTMLElement;
  open(s: GameState, page?: 'contacts' | 'rumours' | 'stories'): void;
  close(): void;
  isOpen(): boolean;
}

type Page = 'contacts' | 'rumours' | 'stories' | 'post';

export function createNotebook(host: HTMLElement): Notebook {
  const root = el('div', 'overlay notebook', host);
  root.hidden = true;
  const book = el('div', 'sheet notebook-page', root);
  const head = el('div', 'book-head', book);
  el('h1', '', head, say('notebook.title'));
  const close = el('button', 'small close', head, say('alm.close'));
  close.addEventListener('click', () => (root.hidden = true));
  const tabs = el('div', 'tabs', book);
  const body = el('div', 'page', book);
  let at: Page = 'contacts';
  let last: GameState | null = null;
  const PAGES: Page[] = ['contacts', 'rumours', 'stories', 'post'];
  const buttons = PAGES.map((p) => {
    const b = el('button', 'tab', tabs, say(`notebook.${p}`));
    b.addEventListener('click', () => {
      at = p;
      if (last) draw(last);
    });
    return b;
  });

  /** The post (SPEC 7.6): her runs, the sacks aboard, and how each post's clerks know her. */
  const post = (s: GameState) => {
    el('h2', '', body, say('notebook.runs'));
    if (!s.mailContracts.length) el('p', 'note', body, say('notebook.noRuns'));
    for (const c of s.mailContracts) {
      const row = el('div', 'entry', body);
      el('div', '', row, sayIn(s, 'notebook.run', { from: `#l${c.from}`, place: `#l${c.to}`, retainer: c.retainer }));
      el('div', 'pencil', row, say('notebook.runNote', { out: say(c.out ? 'post.done' : 'post.notYet'), back: say(c.back ? 'post.done' : 'post.notYet'), missed: c.missed }));
    }
    el('h2', '', body, say('notebook.sacks'));
    if (!s.ship.mail.length) el('p', 'note', body, say('notebook.noSacks'));
    for (const b of s.ship.mail) {
      const j = s.contracts.find((x) => x.id === b.job);
      const row = el('div', 'entry', body);
      el('div', '', row, sayIn(s, 'notebook.bag', { n: b.n, from: `#l${b.from}`, place: `#l${b.to}` }));
      el('div', 'pencil', row, (j ? say('notebook.bagBy', { date: dateText(s, j.deadline) }) : '') + (b.hidden ? ` ${say('notebook.bagHidden', { tons: b.hidden.tons, good: say(`good.${b.hidden.good}`) })}` : ''));
    }
    el('h2', '', body, say('notebook.posts'));
    if (!s.postNames.length) el('p', 'note', body, say('notebook.noPosts'));
    for (const x of s.postNames) {
      const ref = postRef(x.post);
      el('div', 'entry', body, say(`post.word.${nameWord(s, x.post)}`, { post: sayIn(s, ref.key, ref.slots) }));
    }
  };

  const draw = (s: GameState) => {
    last = s;
    buttons.forEach((b, i) => b.classList.toggle('on', PAGES[i] === at));
    body.replaceChildren();
    if (at === 'contacts') {
      if (!s.contacts.length) el('p', 'note', body, say('notebook.noContacts'));
      for (const a of s.contacts) {
        const row = el('div', `entry contact${a.burned ? ' burned' : ''}`, body);
        el('div', '', row, sayIn(s, 'notebook.contact', { person: `#p${a.note}`, kind: `@contact.${a.kind}`, place: `#l${a.place}` }));
        el('div', 'pencil', row, sayIn(s, 'notebook.contactNote', { trust: `@trust.${trustWord(a)}`, how: sayIn(s, `how.${a.how}`, { by: `#p${a.by}` }), done: a.done, failed: a.failed }));
        // What an hour's talk at the bar has told her of them (SPEC 7.2).
        const nature = natureKnown(s, a);
        if (nature.length) el('div', 'pencil', row, say('bar.nature', { list: nature.map((t) => say(`nature.${t}`)).join('; ') }));
      }
      return;
    }
    if (at === 'rumours') {
      if (!s.rumours.length) el('p', 'note', body, say('notebook.noRumours'));
      for (const r of [...s.rumours].reverse()) {
        const row = el('div', `entry rumour${r.checked ? ` ${r.checked}` : ''}`, body);
        el('div', '', row, rumourText(s, r));
        el('div', 'pencil', row, `${dateText(s, r.t)}, ${sourceText(s, r)}${r.checked ? ` · ${say(`rumour.checked.${r.checked}`)}` : ''}`);
      }
      return;
    }
    if (at === 'post') {
      post(s);
      return;
    }
    if (!s.stories.length) el('p', 'note', body, say('notebook.noStories'));
    for (const h of [...s.stories].reverse()) {
      const t = storyText(s, h);
      const row = el('div', 'entry story', body);
      el('div', '', row, sayIn(s, t.key, t.slots));
      el('div', 'pencil', row, sayIn(s, 'notebook.told', { date: dateText(s, h.t), teller: h.teller || '@story.stranger', place: `#l${h.place}` }));
    }
  };

  return {
    root,
    open(s, page) {
      if (page) at = page;
      root.hidden = false;
      draw(s);
    },
    close: () => (root.hidden = true),
    isOpen: () => !root.hidden,
  };
}
