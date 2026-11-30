// The service book (SPEC 12.5, 18.6): a hand's CV, drawn as their papers. On the left page a photograph, their
// name, birth and particulars, their skills in their own words, and what they ask; on the right their service,
// ship by ship with years, berths, and captains from the chronicle, a past showing only as a gap or a line
// struck out; and the letters clipped inside. The same book is their record aboard.

import { SKILLS } from '../content/start.ts';
import { say } from '../content/text/text.ts';
import { drawPortrait } from '../render/portrait.ts';
import type { Book, GameState, Look, Skill } from '../sim/state.ts';
import { sayIn } from './words.ts';

function el<K extends keyof HTMLElementTagNameMap>(tag: K, cls: string, parent?: HTMLElement, text?: string): HTMLElementTagNameMap[K] {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (text !== undefined) e.textContent = text;
  parent?.appendChild(e);
  return e;
}

export interface BookView {
  id: number;
  given: string;
  family: string;
  born: number;
  age: number;
  home: number;
  look: Look;
  skills: Record<Skill, number>;
  /** The trait that shows (SPEC 12.5: one at hiring; more as they are learned). */
  shown: string[];
  book: Book;
  /** Terms asked (in the hall) or held (aboard). */
  wage: number;
  share: number;
  prefers: 'wage' | 'share' | '';
  former: boolean;
}

/** The look in words, for the particulars line. */
function lookWords(look: Look): string {
  return say('look.line', {
    build: `@look.build.${look.build}`, skin: `@look.skin.${look.skin}`, hair: `@look.hair.${look.hair}`, hairTone: `@look.hairTone.${look.hairTone}`,
    mark: `@look.mark.${look.mark}`, wear: `@look.wear.${look.wear}`,
  });
}

/** Their skills in their own words: never numbers (SPEC 12.5). */
function roughSkills(skills: Record<Skill, number>): string[] {
  const out = [...SKILLS].filter((k) => skills[k] >= 2).sort((a, b) => skills[b] - skills[a]).map((k) => say(`rough.${k}.${skills[k]}`));
  return out.length ? out : [say('rough.none')];
}

/** Draw a book open on the table into `parent`. `foot` gets the buttons. */
export function renderBook(s: GameState, parent: HTMLElement, v: BookView): HTMLElement {
  const open = el('div', 'service-book', parent);
  const left = el('div', 'book-page left-page', open);
  const right = el('div', 'book-page right-page', open);
  el('div', 'book-cover-title', left, say('book.title'));
  el('div', 'book-no', left, say('book.no', { n: 4000 + v.id * 37 }));
  const photo = el('canvas', 'portrait', left);
  photo.width = 96;
  photo.height = 120;
  const ctx = photo.getContext('2d');
  if (ctx) drawPortrait(ctx, v.look, 0, 0, 96, 120);
  el('div', 'book-name', left, `${v.given} ${v.family}`);
  el('div', 'book-born', left, sayIn(s, 'book.born', { year: v.born, place: `#l${v.home}`, age: v.age }));
  el('div', 'book-look', left, say('book.look', { look: lookWords(v.look) }));
  if (v.former) el('div', 'book-former', left, say('book.former'));
  el('h3', '', left, say('book.says'));
  const ul = el('ul', 'book-skills', left);
  for (const w of roughSkills(v.skills)) el('li', '', ul, w);
  for (const t of v.shown) el('div', 'book-seems', left, say(`trait.${t}.seems`));
  el('h3', '', left, say('book.asks'));
  el('div', `book-terms${v.prefers === 'wage' ? ' prefers' : ''}`, left, say('book.wage', { wage: v.wage.toLocaleString('en-GB') }));
  el('div', `book-terms${v.prefers === 'share' ? ' prefers' : ''}`, left, say('book.share', { share: v.share }));
  if (v.prefers) el('div', 'note', left, say('book.prefers', { terms: `@terms.${v.prefers}` }));
  el('h3', '', right, say('book.service'));
  const table = el('table', 'book-service', right);
  for (const l of v.book.lines) {
    const tr = el('tr', l.struck ? 'struck' : '', table);
    el('td', 'num', tr, l.to < 0 ? say('book.lineNow', { from: l.from }) : say('book.line', { from: l.from, to: l.to }));
    el('td', '', tr, l.ship >= 0 ? sayIn(s, 'book.ship', { ship: `#s${l.ship}` }) : say('book.unnamed', { ship: l.name }));
    el('td', '', tr, say(`berth.${l.berth}`));
    el('td', 'note', tr, l.captain >= 0 ? sayIn(s, 'book.under', { captain: `#p${l.captain}` }) : '');
  }
  el('h3', '', right, say('book.refs'));
  if (!v.book.refs.length) el('p', 'note', right, say('book.noRefs'));
  for (const r of v.book.refs) {
    const slip = el('div', `ref-letter ${r.kind}`, right);
    el('p', '', slip, say(`ref.${r.kind}.${r.tone}`, { given: v.given }));
    el('div', 'ref-from', slip, r.from >= 0 && r.ship >= 0 ? sayIn(s, 'ref.from', { captain: `#p${r.from}`, ship: `#s${r.ship}`, year: r.year }) : r.ship >= 0 ? sayIn(s, 'ref.fromUnnamed', { ship: `#s${r.ship}`, year: r.year }) : say('ref.fromUnnamed', { ship: r.name, year: r.year }));
  }
  return el('div', 'book-foot', open);
}
