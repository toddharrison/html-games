// The almanac, as the gazetteer (SPEC 5.8, 18.6): what the captain would know. Ports and their
// descriptions, each government's kind and published laws, and the well-known entries of the chronicle,
// browsable by place, polity, person, ship, and concern. Every entry's causes are a click away; causes too
// obscure for the gazetteer are marked as such (they are learned in play, and the whole chronicle opens
// when the run ends). Strictness and corruption are not printed: they are learned by experience.

import { say } from '../content/text/text.ts';
import { describe, life, nameAt, tell } from '../sim/sector/tell.ts';
import type { Entry, Sector } from '../sim/sector/types.ts';
import { parseRef } from '../sim/sector/world.ts';
import { ageWords, starWords } from './sky.ts';

/** Entries at least this well known are in the gazetteer (SPEC 5.8). */
export const KNOWN = 2;
/** Causes at least this well known are told when asked why; others are only hinted at. */
export const TOLD = 1;

function el<K extends keyof HTMLElementTagNameMap>(tag: K, cls: string, parent?: HTMLElement, text?: string): HTMLElementTagNameMap[K] {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (text !== undefined) e.textContent = text;
  parent?.appendChild(e);
  return e;
}

function esc(text: string): string {
  return text.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
}

type Tab = 'places' | 'governments' | 'people' | 'ships' | 'orgs' | 'sky';

export interface Almanac {
  root: HTMLElement;
  /** Open at a page: a reference ('#l12'), or a tab's list. */
  show(what: string): void;
  close(): void;
  isOpen(): boolean;
}

/**
 * What the run has learned beyond the gazetteer (SPEC 5.8, M5a): entries learned in play, her notes on each
 * government, and whether the whole chronicle is open (the run has ended).
 */
interface Learned {
  learned: readonly number[];
  notes: readonly { polity: number; berths: number; checks: number; bribes: number }[];
  all: boolean;
}

export function createAlmanac(host: HTMLElement, sector: () => Sector, learnedOf: () => Learned = () => ({ learned: [], notes: [], all: false })): Almanac {
  const root = el('div', 'overlay almanac', host);
  root.hidden = true;
  const book = el('div', 'sheet book', root);
  const head = el('div', 'book-head', book);
  el('h1', '', head, say('alm.title'));
  el('span', 'note', head, say('alm.note'));
  const tabs = el('div', 'tabs', book);
  const close = el('button', 'small close', head, say('alm.close'));
  close.addEventListener('click', () => (root.hidden = true));
  const page = el('div', 'page', book);
  const history: string[] = [];

  const TABS: Tab[] = ['places', 'governments', 'people', 'ships', 'orgs', 'sky'];
  const tabButtons = TABS.map((t) => {
    const b = el('button', 'tab', tabs, say(`alm.${t}`));
    b.addEventListener('click', () => go(t));
    return b;
  });

  const link = (r: string, name: string) => {
    const p = parseRef(r);
    return p && 'plgos'.includes(p.kind) ? `<a href="#" data-ref="${r}">${esc(name)}</a>` : esc(name);
  };
  const told = (s: Sector, e: Entry) => tell(s, e, (r, n) => `\u0001${r}\u0002${n}\u0003`);
  /** A told line with its names made into links, as HTML. */
  const html = (s: Sector, e: Entry) => esc(told(s, e)).replace(/\u0001([^\u0002]*)\u0002([^\u0003]*)\u0003/g, (_m, r: string, n: string) => link(r, n.replace(/&#\d+;/g, (x) => String.fromCharCode(Number(x.slice(2, -1))))));

  /** Is an entry in the gazetteer: well known, learned in play, or the run over and all of it open. */
  const isKnown = (e: Entry, at = KNOWN) => {
    const k = learnedOf();
    return k.all || e.fame >= at || k.learned.includes(e.id);
  };
  /**
   * An entry with its "why?" and, when asked, its causes, back as far as the gazetteer knows. The causes are written
   * the first time and shown or hidden after; `above` is the chain of entries this one was asked from, never repeated.
   */
  const entryRow = (s: Sector, e: Entry, parent: HTMLElement, depth = 0, above: readonly number[] = []) => {
    const learned = e.fame < KNOWN && learnedOf().learned.includes(e.id);
    const row = el('div', `entry depth${Math.min(depth, 6)}${learned ? ' learned' : ''}`, parent);
    row.innerHTML = `<span class="num">${e.year}</span> ${html(s, e)}${learned ? ` <span class="pencil">${esc(say('alm.learned'))}</span>` : ''}`;
    if (e.causes.length === 0) return;
    const btn = el('button', 'why', row, say('alm.why'));
    const kids = el('div', 'causes', parent);
    kids.hidden = true;
    let written = false;
    btn.addEventListener('click', () => {
      if (!kids.hidden) {
        kids.hidden = true;
        return;
      }
      if (!written) {
        written = true;
        const chain = [...above, e.id];
        let hidden = false;
        for (const c of e.causes) {
          const ce = s.chronicle[c]!;
          if (!isKnown(ce, TOLD)) {
            hidden = true;
            continue;
          }
          if (!chain.includes(c)) entryRow(s, ce, kids, depth + 1, chain);
        }
        if (hidden) el('div', `entry depth${Math.min(depth + 1, 6)} obscure`, kids, say('alm.nothingKnown'));
      }
      kids.hidden = false;
    });
  };

  const known = (s: Sector, r: string, parent: HTMLElement) => {
    el('h2', '', parent, say('alm.known'));
    const es = life(s, r).filter((e) => isKnown(e));
    if (!es.length) el('p', 'note', parent, say('alm.nothingKnown'));
    for (const e of es) entryRow(s, e, parent);
  };

  const list = (items: { r: string; label: string; note: string }[]) => {
    const ul = el('ul', 'index', page);
    for (const it of items) {
      const li = el('li', '', ul);
      li.innerHTML = `${link(it.r, it.label)} <span class="note">${esc(it.note)}</span>`;
    }
  };

  const render = (what: string) => {
    const s = sector();
    page.replaceChildren();
    page.scrollTop = 0;
    tabButtons.forEach((b, i) => b.classList.toggle('on', TABS[i] === what));
    if (learnedOf().all) el('p', 'note', page, say('alm.allOpen'));
    if (history.length > 1) {
      const back = el('button', 'small back', page, say('alm.back'));
      back.addEventListener('click', () => {
        history.pop();
        render(history[history.length - 1]!);
      });
    }
    if (what === 'places') {
      const ports = [...s.ports].sort((a, b) => s.places[a.place]!.system - s.places[b.place]!.system || a.place - b.place);
      list(ports.map((p) => ({ r: `#l${p.place}`, label: nameAt(s, `#l${p.place}`), note: `${s.systems[s.places[p.place]!.system]!.name}, ${say(`approachShort.${p.approach}`)}, ${s.places[p.place]!.owner >= 0 ? nameAt(s, `#g${s.places[p.place]!.owner}`) : say('map.free')}` })));
      return;
    }
    if (what === 'governments') {
      list(s.governments.map((g) => ({ r: `#g${g.polity}`, label: nameAt(s, `#g${g.polity}`), note: say(`kind.${s.polities[g.polity]!.kind}`) })));
      return;
    }
    const knownIn = (r: string) => s.chronicle.some((e) => isKnown(e) && e.refs.includes(r));
    if (what === 'people') {
      const ps = s.people.filter((p) => knownIn(`#p${p.id}`)).sort((a, b) => (a.died < 0 ? 0 : 1) - (b.died < 0 ? 0 : 1) || a.family.localeCompare(b.family) || a.id - b.id);
      list(ps.map((p) => ({ r: `#p${p.id}`, label: `${p.given} ${p.family}`, note: p.died < 0 ? say(`trade.${p.trade}`) : `${say(`trade.${p.trade}`)}, ${p.born}-${p.died}` })));
      return;
    }
    if (what === 'ships') {
      const ss = s.ships.filter((x) => knownIn(`#s${x.id}`)).sort((a, b) => (a.lost < 0 ? 0 : 1) - (b.lost < 0 ? 0 : 1) || a.id - b.id);
      list(ss.map((x) => ({ r: `#s${x.id}`, label: nameAt(s, `#s${x.id}`), note: `${say(`class.${x.cls}`)}, ${x.built}${x.lost >= 0 ? `-${x.lost}` : ''}` })));
      return;
    }
    if (what === 'orgs') {
      const os = s.orgs.filter((o) => knownIn(`#o${o.id}`)).sort((a, b) => (a.ended < 0 ? 0 : 1) - (b.ended < 0 ? 0 : 1) || a.id - b.id);
      list(os.map((o) => ({ r: `#o${o.id}`, label: nameAt(s, `#o${o.id}`), note: `${o.founded}${o.ended >= 0 ? `-${o.ended}` : ''}` })));
      return;
    }
    if (what === 'sky') {
      // Each charted system's star; each region named between the systems that she knows of (SPEC 5.10.6).
      el('h2', '', page, say('alm.stars'));
      for (const y of s.systems) if (y.charted >= 0 && y.star) el('p', '', page, say('alm.star', { system: y.name, star: starWords(y.star), age: ageWords(y.star) }));
      el('h2', '', page, say('alm.regions'));
      const regions = (s.sky?.regions ?? []).filter((g) => g.charted >= 0 && isKnown(s.chronicle[g.charted]!));
      if (!regions.length) el('p', 'note', page, say('alm.noRegions'));
      for (const g of regions) {
        el('p', '', page, say('alm.region', { name: g.name, kind: say(`sky.kind.${g.kind}`), effect: say(`sky.effect.${g.kind}`) }));
        entryRow(s, s.chronicle[g.charted]!, page);
      }
      return;
    }
    const r = parseRef(what);
    if (!r) return;
    el('h1', 'page-title', page, nameAt(s, what));
    const facts = el('div', 'facts', page);
    const para = (text: string) => el('p', '', facts, text);
    if (r.kind === 'l') {
      const port = s.ports.find((p) => p.place === r.id);
      if (port) para(describe(s, port));
    } else if (r.kind === 'g') {
      const g = s.polities[r.id]!;
      para(`${say(`kind.${g.kind}`)}. ${say('alm.capital', { place: nameAt(s, `#l${g.capital}`), year: g.founded })}`);
      if (g.fell < 0 && g.leader >= 0) para(say('alm.leader', { person: nameAt(s, `#p${g.leader}`) }));
      if (g.fell < 0) {
        para(say('alm.holds', { places: s.places.filter((p) => p.abandoned < 0 && p.owner === g.id).map((p) => nameAt(s, `#l${p.id}`)).join(', ') }));
        el('h2', '', facts, say('alm.laws'));
        const laws = g.laws.filter((l) => !['legal', 'open', 'free'].includes(l.status));
        for (const l of laws) {
          const e = s.chronicle[l.entry]!;
          const sub = l.subject === 'carry' || l.subject === 'guns' || l.subject === 'gaming' ? say(`lawSubject.${l.subject}`) : say(`good.${l.subject}`);
          const st = l.subject === 'carry' || l.subject === 'guns' ? say(`status.${l.subject}.${l.status}`) : say(`status.${l.status}`);
          const row = el('div', 'law', facts, say('alm.law', { subject: sub.charAt(0).toUpperCase() + sub.slice(1), status: st }));
          const why = el('div', '', row);
          entryRow(s, e, why);
        }
        el('p', 'note', facts, say('alm.allLegal'));
        // Her own notes (SPEC 5.8): strictness and corruption are learned by experience, never printed.
        const n = learnedOf().notes.find((x) => x.polity === g.id);
        el('p', 'pencil', facts, n ? say('alm.notes', { berths: n.berths, checks: n.checks, bribes: n.bribes }) : say('alm.noNotes'));
        const gov = s.governments.find((x) => x.polity === g.id);
        if (gov && gov.relations.length) {
          el('h2', '', facts, say('alm.relations'));
          for (const rel of gov.relations) {
            const row = el('div', 'law', facts);
            row.innerHTML = esc(say('alm.relation', { word: say(`rel.${rel.word}`), polity: '\u0004' })).replace('\u0004', link(`#g${rel.other}`, nameAt(s, `#g${rel.other}`)));
            const c = s.chronicle[rel.causes[0]!];
            if (c && isKnown(c, TOLD)) entryRow(s, c, row);
          }
        }
      }
    } else if (r.kind === 'p') {
      const p = s.people[r.id]!;
      para(say(p.died < 0 ? 'alm.person' : 'alm.personDied', { trade: say(`trade.${p.trade}`), born: p.born, place: nameAt(s, `#l${p.home}`), died: p.died }));
    } else if (r.kind === 's') {
      const x = s.ships[r.id]!;
      para(say(x.lost < 0 ? 'alm.ship' : 'alm.shipLost', { cls: say(`class.${x.cls}`), year: x.built, yard: x.yard >= 0 ? nameAt(s, `#l${x.yard}`) : say('alm.yardBeyond'), lost: x.lost, names: x.names.map((n) => n.name).join(', ') }));
    } else if (r.kind === 'o') {
      const o = s.orgs[r.id]!;
      para(say(o.ended < 0 ? 'alm.org' : 'alm.orgEnded', { year: o.founded, place: nameAt(s, `#l${o.base}`), ended: o.ended }));
    }
    known(s, what, page);
  };

  const go = (what: string) => {
    history.push(what);
    render(what);
  };

  page.addEventListener('click', (e) => {
    const a = (e.target as HTMLElement).closest('a[data-ref]');
    if (!a) return;
    e.preventDefault();
    go(a.getAttribute('data-ref')!);
  });

  return {
    root,
    show(what) {
      root.hidden = false;
      history.length = 0;
      go(what);
    },
    close: () => (root.hidden = true),
    isOpen: () => !root.hidden,
  };
}
