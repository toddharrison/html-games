// The crew's papers (SPEC 12, 18.6): the ship's articles, signed by everyone aboard, with what the captain
// knows of each (in words, never numbers) and their service book; and the pay packets on the mess table, an
// envelope each, paid by hand while the captain sits there. Every button is a command or opens a page.

import { say } from '../content/text/text.ts';
import { fatigueOf } from '../sim/body.ts';
import { bondOf } from '../sim/crew.ts';
import { calendar } from '../sim/clock.ts';
import { loyaltyWord, moodWord } from '../sim/mood.ts';
import { talkRefused, toldOf } from '../sim/talk.ts';
import { gearKey, gearSection } from './gear.ts';
import type { Command, GameState, Person } from '../sim/state.ts';
import { payCrewRefused } from '../sim/wages.ts';
import { renderBook } from './book.ts';
import { sayIn } from './words.ts';
import { getPlan } from '../sim/plans.ts';
import { fixture } from '../sim/deck.ts';

function el<K extends keyof HTMLElementTagNameMap>(tag: K, cls: string, parent?: HTMLElement, text?: string): HTMLElementTagNameMap[K] {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (text !== undefined) e.textContent = text;
  parent?.appendChild(e);
  return e;
}

const marks = (n: number) => Math.round(n).toLocaleString('en-GB');

export interface Paper {
  root: HTMLElement;
  open(s: GameState): void;
  close(): void;
  isOpen(): boolean;
  refresh(s: GameState): void;
}

export function fatigueWord(p: Person): string {
  const f = fatigueOf(p);
  return f >= 100 || p.dozing ? 'asleep' : f >= 90 ? 'exhausted' : f >= 70 ? 'tired' : 'fresh';
}

/** What the captain knows of someone, in words (SPEC 12.2): the traits learned, and what talks have told. */
function known(s: GameState, p: Person): string[] {
  const c = p.crew!;
  const out: string[] = [];
  const traits = c.traits.filter((_, i) => i === 0 || c.known.includes(`trait${i + 1}`)).map((t) => say(`trait.${t}`));
  out.push(say('articles.known', { traits: traits.join(', ') }));
  for (const part of ['lines', 'want', 'past']) {
    if (!c.known.includes(part)) continue;
    const t = toldOf(s, p, part);
    out.push(sayIn(s, t.key, t.slots));
  }
  return out;
}

export function createArticles(host: HTMLElement, command: (cmd: Command) => void, select: (who: number) => void): Paper {
  const root = el('div', 'overlay articles', host);
  root.hidden = true;
  const sheet = el('div', 'sheet articles-sheet', root);
  let key = '';
  let showing = -1;
  let last: GameState | null = null;

  const draw = (s: GameState) => {
    last = s;
    sheet.replaceChildren();
    const head = el('div', 'book-head', sheet);
    el('h1', '', head, say('articles.title'));
    const close = el('button', 'small close', head, say('port.close'));
    close.addEventListener('click', () => (root.hidden = true));
    const me = s.people[0]!;
    el('p', '', sheet, sayIn(s, 'articles.captain', { name: `#p${me.note}`, background: `@background.${s.setup.applicant.background}` }));
    if (s.captain.past) {
      const t = { key: `pastSelf.${s.captain.past.id}`, slots: s.captain.past.slots };
      el('p', 'note', sheet, say('articles.captainPast', { past: sayIn(s, t.key, t.slots) }));
    }
    if (s.captain.contact >= 0) {
      const c = s.sector.people[s.captain.contact]!;
      el('p', 'note', sheet, sayIn(s, 'articles.contact', { person: `#p${c.id}`, kind: `@contact.${s.captain.contactKind}`, place: `#l${c.home}` }));
    }
    const crew = s.people.filter((p) => p.role === 'crew');
    if (!crew.length) el('p', 'note', sheet, say('articles.none'));
    for (const p of crew) {
      const c = p.crew!;
      const card = el('div', 'article-card', sheet);
      el('h2', '', card, sayIn(s, 'roster.crew', { name: `#p${p.note}` }) + ` — ${say(`trade.${c.trade}`)}`);
      el('p', '', card, c.terms === 'wage' ? say('articles.terms.wage', { wage: marks(c.wage), owed: marks(c.owed) }) : say('articles.terms.share', { share: c.share }));
      el('p', '', card, say('articles.mood', { mood: `@mood.${moodWord(c.mood)}`, loyalty: `@loyalty.${loyaltyWord(c.loyalty)}` }) + ' ' + say('articles.fatigue', { fatigue: `@fatigue.${fatigueWord(p)}` }));
      const plan = getPlan(s.ship.plan);
      el('p', 'note', card, say('articles.post', { post: say(`fixture.${fixture(plan, c.post)?.kind}`), berth: say(`fixture.${fixture(plan, c.berth.station)?.kind}`) }));
      for (const line of known(s, p)) el('p', 'note', card, line);
      if (c.known.length < 2 + c.traits.length) el('p', 'note', card, say('articles.unknown'));
      const friends = crew.filter((q) => q.id !== p.id && bondOf(s, p.id, q.id) >= 30).map((q) => sayIn(s, 'roster.crew', { name: `#p${q.note}` }));
      const foes = crew.filter((q) => q.id !== p.id && bondOf(s, p.id, q.id) <= -30).map((q) => sayIn(s, 'roster.crew', { name: `#p${q.note}` }));
      if (friends.length) el('p', 'note', card, say('articles.friends', { names: friends.join(', ') }));
      if (foes.length) el('p', 'note', card, say('articles.friction', { names: foes.join(', ') }));
      if (c.leaving) el('p', 'warn', card, say('articles.leaving', { why: `@${c.leaving}` }));
      const row = el('div', 'button-row', card);
      const give = el('button', 'small', row, sayIn(s, 'roster.give', { name: `#p${p.note}` }));
      give.addEventListener('click', () => {
        select(p.id);
        root.hidden = true;
      });
      const why = talkRefused(s, p.id);
      const talk = el('button', 'small', row, say('articles.talk'));
      talk.disabled = why !== null;
      if (why) talk.title = say(why);
      talk.addEventListener('click', () => {
        command({ c: 'talk', who: p.id });
        root.hidden = true;
      });
      const book = el('button', `small${showing === p.id ? ' on' : ''}`, row, say('articles.book'));
      book.addEventListener('click', () => {
        showing = showing === p.id ? -1 : p.id;
        key = '';
        draw(s);
      });
      if (showing === p.id) {
        const sp = s.sector.people[p.note]!;
        const year = calendar(s.time, s.year).year;
        renderBook(s, card, {
          id: p.id, given: sp.given, family: sp.family, born: sp.born, age: year - sp.born, home: sp.home, look: c.look, skills: p.skills,
          shown: c.traits.filter((_, i) => i === 0 || c.known.includes(`trait${i + 1}`)), book: c.book, wage: c.wage, share: c.share, prefers: '', former: false,
        });
      }
    }
    // The gear aboard and who carries it (SPEC 11.6): handed on from here.
    gearSection(s, sheet, command);
  };
  const keyOf = (s: GameState) => `${gearKey(s)}|${showing}|${s.people.map((p) => `${p.id}:${p.crew?.mood}:${p.crew?.loyalty}:${p.crew?.owed}:${p.crew?.known.length}:${fatigueWord(p)}`).join(',')}|${s.talking?.who}`;
  return {
    root,
    open(s) {
      root.hidden = false;
      key = keyOf(s);
      draw(s);
    },
    close: () => (root.hidden = true),
    isOpen: () => !root.hidden,
    refresh(s) {
      if (root.hidden) return;
      const k = keyOf(s);
      if (k !== key) {
        key = k;
        draw(s);
      }
      void last;
    },
  };
}

/** The pay packets on the mess table (SPEC 12.4, 18.6): open while the captain sits there. */
export function createPackets(host: HTMLElement, command: (cmd: Command) => void): Paper {
  const root = el('div', 'overlay packets', host);
  root.hidden = true;
  const sheet = el('div', 'sheet packets-sheet', root);
  let key = '';
  const draw = (s: GameState) => {
    sheet.replaceChildren();
    const head = el('div', 'book-head', sheet);
    el('h1', '', head, say('packets.title'));
    const close = el('button', 'small close', head, say('port.close'));
    close.addEventListener('click', () => (root.hidden = true));
    el('p', 'note', sheet, say('packets.note'));
    el('p', '', sheet, say('packets.cash', { money: marks(s.money) }));
    const table = el('div', 'envelopes', sheet);
    for (const p of s.people.filter((q) => q.role === 'crew')) {
      const c = p.crew!;
      const env = el('div', `envelope${c.owed > 0 ? ' fat' : ' empty'}`, table);
      el('div', 'env-name', env, sayIn(s, 'roster.crew', { name: `#p${p.note}` }));
      if (c.terms === 'share') {
        el('div', 'note', env, say('packets.share'));
        continue;
      }
      el('div', 'env-sum num', env, marks(c.owed));
      if (c.missed > 0) el('div', 'warn', env, say('packets.missed', { n: c.missed }));
      const why = payCrewRefused(s, p.id);
      const b = el('button', 'small', env, say('packets.pay', { owed: marks(c.owed) }));
      b.disabled = why !== null;
      if (why) b.title = say(why);
      b.addEventListener('click', () => command({ c: 'payCrew', who: p.id }));
    }
    const all = el('button', 'sign', sheet, say('packets.payAll'));
    const why = payCrewRefused(s, -1);
    all.disabled = why !== null;
    if (why) all.title = say(why);
    all.addEventListener('click', () => command({ c: 'payCrew', who: -1 }));
  };
  const keyOf = (s: GameState) => `${s.money}|${s.people.map((p) => `${p.id}:${p.crew?.owed}`).join(',')}`;
  return {
    root,
    open(s) {
      root.hidden = false;
      key = keyOf(s);
      draw(s);
    },
    close: () => (root.hidden = true),
    isOpen: () => !root.hidden,
    refresh(s) {
      if (root.hidden) return;
      const k = keyOf(s);
      if (k !== key) {
        key = k;
        draw(s);
      }
    },
  };
}
