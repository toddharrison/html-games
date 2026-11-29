// The kid's notebook (SPEC 8.1, 6.6, 12.4): every page the game has, behind index tabs (2026-11-29, the user:
// "combine all the interfaces: inventory is just a tab in the journal"). What I've got and what's on the
// ground here (I), things to make (C), what I've found, the valley notes chart, the diary, the map (M), the
// techniques learned, and how the kid feels. J opens it where it was last read. The notes show only what the
// survivor knows (GameState.known), never the deal.

import {
  BOLDNESS_DECK,
  DETERRENT_DECK,
  PLANT_DECK,
  REMEDY_DECK,
  SIGN_DECK,
  STONE_DECK,
  TINDER_DECK,
  WATER_DECK,
  WOOD_DECK,
  type Deck,
} from '../content/decks.ts';
import { DANGER_ANIMALS } from '../content/decks.ts';
import { ANIMALS, KINDS } from '../content/animals.ts';
import { ANIMAL_NOTES } from '../content/animalText.ts';
import { TECHNIQUES } from '../content/insights.ts';
import { sawAnimal } from '../sim/animals.ts';
import type { MakeEntry } from '../sim/craft.ts';
import { makePage } from './make.ts';
import { foundPage, packKeys, packPage, type Beside, type SortMove } from './pack.ts';
import { ROWS, type Row } from '../sim/knowledge.ts';
import { level, SKILLS } from '../sim/skills.ts';
import type { GameState } from '../sim/state.ts';
import { clock, formatClock } from '../sim/time.ts';
import { partOfDay } from '../content/text.ts';
import { diaryLine } from '../content/diary.ts';
import { firstEntry } from '../content/waking.ts';
import { h } from './dom.ts';
import { feelPage } from './feeling.ts';
import { notebookWear, type NotebookWear } from '../sim/notebook.ts';
import { rh } from '../render/tiles.ts';
import { KID_MAP_SIZE, drawKidMap } from '../render/kidMap.ts';
import type { World } from '../sim/world.ts';

const DECKS: Record<Row, Deck<string>[]> = {
  plant: [PLANT_DECK],
  remedy: [REMEDY_DECK],
  stone: [STONE_DECK],
  wood: [WOOD_DECK],
  tinder: [TINDER_DECK],
  water: [WATER_DECK],
  temper: [BOLDNESS_DECK, DETERRENT_DECK],
  sign: [SIGN_DECK],
};

export type JournalTab = 'pack' | 'make' | 'found' | 'notes' | 'log' | 'map' | 'skills' | 'body';

/** The tabs in order, with the words on each. */
export const JOURNAL_TABS: readonly [JournalTab, string][] = [
  ['pack', "What I've got"],
  ['make', 'Make'],
  ['found', 'Finds'],
  ['notes', 'Valley notes'],
  ['log', 'Diary'],
  ['map', 'My map'],
  ['skills', 'What I can do'],
  ['body', 'How I feel'],
];

/** What the pages that do things need from the app: the others only show. */
export interface JournalDoes {
  /** What's beside the kid to move things to and from (null: nothing can be moved just now). */
  beside: Beside | null;
  /** Open a carried thing's uses. */
  use: (slot: number) => void;
  /** Move things between the pockets and what's beside. */
  move: (m: SortMove[]) => void;
  /** Start making, or placing, an entry of the Make page. */
  make: (e: MakeEntry) => void;
}

/**
 * Water damage on what was written at tick `t` (SPEC 8.1): only writing from before the last soaking,
 * and then by chance (by hash, the same every time) as the damage grows: smudged, or washed half away.
 */
function blot(wear: NotebookWear, t: number, salt: number): string {
  if (wear.soakedAt < 0 || t > wear.soakedAt || wear.damage <= 0) return '';
  const r = rh(salt, t, 610);
  if (r < Math.max(0, (wear.damage - 25) / 120)) return ' washed';
  if (r < Math.min(0.85, wear.damage / 30)) return ' smudged';
  return '';
}

/** Tide marks, one for each soaking (up to seven), where the water dried on the page. */
function stains(wear: NotebookWear): HTMLElement[] {
  const out: HTMLElement[] = [];
  for (let k = 0; k < Math.min(7, wear.soakings); k++) {
    const size = 6 + rh(k, 1, 611) * 9;
    out.push(h('span', { class: 'stain', style: `left:${Math.round(rh(k, 2, 612) * 85)}%;top:${Math.round(rh(k, 3, 613) * 80)}%;width:${size.toFixed(1)}em;height:${(size * (0.7 + rh(k, 4, 614) * 0.4)).toFixed(1)}em` }));
  }
  return out;
}

/** What turned out badly, written in red in the notes; anything else known is written in green. */
const BAD = new Set(['deadly', 'sickening', 'foul', 'irritant', 'crumbles', 'fails', 'inert', 'nothing', 'bold']);

/** What a row's deck can hold: each outcome with its possible count, and how many are pinned. */
function deckLine(row: Row, size: number, s: GameState): HTMLElement {
  const parts: HTMLElement[] = [];
  for (const deck of DECKS[row]) {
    const outcomes = [...new Set([...deck.core, ...deck.spares])];
    for (const o of outcomes) {
      const core = deck.core.filter((x) => x === o).length;
      const spare = deck.spares.filter((x) => x === o).length;
      const max = Math.min(core + spare, size - (deck.core.length - core));
      const pinned = s.known.facts.filter((f) => f.key.startsWith(`${row}:`) && f.level === 'known' && f.value.startsWith(o)).length;
      const range = core === max ? `${core}` : `${core}–${max}`;
      const done = pinned >= max;
      parts.push(h('span', { class: `outcome${done ? ' done' : pinned ? ' some' : ''}` }, `${o} ${range}`, pinned ? ` (${pinned} found)` : ''));
    }
  }
  return h('div', { class: 'deck' }, ...parts);
}

function notes(s: GameState, wear: NotebookWear): HTMLElement {
  const blocks: HTMLElement[] = [];
  for (const r of ROWS) {
    if (r.row === 'temper') {
      blocks.push(animals(s, wear));
      continue;
    }
    const seen = r.things.map((_, i) => i).filter((i) => s.known.seen.includes(`${r.row}:${i}`));
    const rows = seen.map((i) => {
      const f = s.known.facts.find((x) => x.key === `${r.row}:${i}`);
      const status = !f ? '?' : f.level === 'known' ? f.value : `${f.value}?`;
      const verdict = f && f.level === 'known' ? (BAD.has(f.value.split(' ')[0]!) ? ' bad' : ' good') : '';
      return h(
        'tr',
        { class: (f ? f.level : 'unknown') + verdict + blot(wear, f ? f.tick : 0, i * 7 + r.row.length) },
        h('td', {}, r.things[i]!.name),
        h('td', { class: 'status' }, status),
        h('td', { class: 'how' }, f ? f.how : ''),
      );
    });
    blocks.push(
      h(
        'section',
        {},
        h('h3', {}, r.title, h('span', { class: 'count' }, ` ${seen.length} of ${r.things.length} found`)),
        deckLine(r.row, r.things.length, s),
        rows.length ? h('table', {}, ...rows) : h('p', { class: 'empty' }, 'None found yet.'),
      ),
    );
  }
  return h('div', { class: 'notes' }, h('p', { class: 'keys' }, 'What this valley is made of, as far as I can tell. The lists say what each kind of thing can turn out to be.'), ...blocks);
}

/**
 * Every kind of animal the kid has seen (2026-11-29, the user: "valley notes should show all the animals i've
 * spotted, not just dangerous ones"), each with a note; the three with a temper also with what's been learned
 * of it here, from the deal's list. No "of how many": the kid can't know what else lives here.
 */
function animals(s: GameState, wear: NotebookWear): HTMLElement {
  const rows: HTMLElement[] = [];
  for (const kind of KINDS) {
    const i = ANIMALS[kind].danger;
    if (!sawAnimal(s, kind) && !(i !== undefined && s.known.seen.includes(`temper:${i}`))) continue;
    const f = i === undefined ? undefined : s.known.facts.find((x) => x.key === `temper:${i}`);
    const status = i === undefined ? '' : !f ? '?' : f.level === 'known' ? f.value : `${f.value}?`;
    const verdict = f && f.level === 'known' ? (BAD.has(f.value.split(' ')[0]!) ? ' bad' : ' good') : '';
    rows.push(
      h(
        'tr',
        { class: (i === undefined ? 'seen' : f ? f.level : 'unknown') + verdict + blot(wear, f ? f.tick : 0, kind.length * 7 + 6) },
        h('td', {}, ANIMALS[kind].name),
        h('td', { class: 'status' }, status),
        h('td', { class: 'how' }, f ? f.how : (ANIMAL_NOTES[kind] ?? '')),
      ),
    );
  }
  return h(
    'section',
    {},
    h('h3', {}, 'Animals', h('span', { class: 'count' }, rows.length ? ` ${rows.length} seen so far` : '')),
    deckLine('temper', DANGER_ANIMALS.length, s),
    rows.length ? h('table', {}, ...rows) : h('p', { class: 'empty' }, 'None seen yet.'),
  );
}

/**
 * The diary: newest first, under a heading for each stretch of a day ("day 2, early morning"), as the
 * kid would write it: they have no clock, so the part of the day (the time only with a watch); each
 * line in the first person and their own words (content/diary.ts).
 */
function log(s: GameState, wear: NotebookWear, hints: boolean): HTMLElement {
  const lines = s.log.slice(-120).reverse();
  const watch = s.inventory.some((i) => i.k === 'watch');
  const out: HTMLElement[] = [];
  let last = '';
  for (const l of lines) {
    const c = clock(l.t);
    const when = watch ? `day ${c.day}, ${formatClock(c)}` : `day ${c.day}, ${partOfDay(c.minute)}`;
    if (when !== last) out.push(h('p', { class: 'when' + blot(wear, l.t, 1) }, when));
    last = when;
    out.push(h('p', { class: blot(wear, l.t, l.text.length).trim() }, diaryLine(l.text, s.protagonist.name, s.protagonist.gender)));
  }
  // The first page, written on waking: always the oldest entry, so it comes last.
  out.push(h('p', { class: 'when' + blot(wear, 0, 1) }, 'day 1, after the crash'));
  for (const [k, line] of firstEntry(s.protagonist.background).entries()) {
    // A part of the notebook named at the start of a line is underlined, like its tab.
    const part = /^(What I've got|Valley notes|Diary|What I can do|How I feel):/.exec(line);
    const text = part ? [h('u', {}, part[1]!), line.slice(part[1]!.length)] : [line];
    out.push(h('p', { class: `${k ? '' : 'first '}${blot(wear, 0, line.length)}`.trim() }, ...text));
  }
  if (hints) out.push(h('p', { class: 'keys' }, "J opens this notebook any time; I at what I've got, C at things to make, M at the map."));
  return h('div', { class: 'log' }, ...out);
}

function skills(s: GameState): HTMLElement {
  const known = TECHNIQUES.filter((t) => s.known.techniques.includes(t.id));
  return h(
    'div',
    { class: 'skills' },
    h('h3', {}, 'What I can do'),
    h('table', {}, ...SKILLS.map((k) => h('tr', {}, h('td', {}, k), h('td', {}, '●'.repeat(level(s, k)) + '○'.repeat(5 - level(s, k)))))),
    h('h3', {}, 'What I have worked out'),
    known.length ? h('ul', {}, ...known.map((t) => h('li', {}, h('b', {}, t.name), ': ', t.text))) : h('p', { class: 'empty' }, 'Nothing yet.'),
  );
}

/** The kid's map as a page of the notebook (2026-11-28): the same drawing as M shows (render/kidMap.ts). */
function mapPage(s: GameState, w: World): HTMLElement {
  const c = document.createElement('canvas');
  c.width = c.height = KID_MAP_SIZE;
  c.className = 'kid-map';
  drawKidMap(c.getContext('2d')!, s, w);
  return c;
}

export function journal(s: GameState, w: World, tab: JournalTab, choose: (t: JournalTab) => void, does: JournalDoes, hints = true, opening = false): { el: HTMLElement; entries: MakeEntry[] } {
  // The kid's notebook: the same paper and hand as their map (render/kidMap.ts), with index tabs, and
  // whatever the water has done to it.
  const wear = notebookWear(s);
  // The map is a whole page of its own (2026-11-28, the user: "not a page in a page"): its drawing is the
  // page, as wide as the notebook and scrolled up and down. It stays dry (no stains: the kid keeps it safe).
  const map = tab === 'map';
  const made = tab === 'make' ? makePage(s, w, does.make) : null;
  const content: HTMLElement[] =
    tab === 'pack'
      ? packPage(s, does.beside, does.use, does.move)
      : made
        ? made.els
        : tab === 'found'
          ? foundPage(s)
          : [tab === 'notes' ? notes(s, wear) : tab === 'log' ? log(s, wear, hints) : tab === 'skills' ? skills(s) : feelPage(s)];
  // The pages of things (carried, made, found) keep their own look (`pack`, `sort`, `make` in the stylesheet).
  const look = tab === 'pack' ? ' pack sort' : tab === 'found' ? ' pack' : tab === 'make' ? ' make' : '';
  const keys =
    tab === 'pack'
      ? packKeys(does.beside)
      : tab === 'make'
        ? 'Click, or a number key'
        : map
          ? '↑ ↓ or the wheel to look up and down the map'
          : '';
  const el = h(
    'div',
    { class: `screen journal notebook${look}${opening ? ' opening' : ''}` },
    h('div', { class: 'tabs' }, ...JOURNAL_TABS.map(([t, name]) => h('button', { class: t === tab ? 'on' : '', onclick: () => choose(t) }, name))),
    map ? h('div', { class: 'page map-page' }, mapPage(s, w)) : h('div', { class: `page${wear.damp > 25 ? ' damp' : ''}` }, ...stains(wear), ...content),
    h('p', { class: 'keys' }, `${keys ? `${keys} · ` : ''}← → to turn the page · Esc, or a click outside, to close`),
  );
  return { el, entries: made?.entries ?? [] };
}
