// The kid's notebook (SPEC 8.1, 6.6, 12.4): every page the game has, behind index tabs (2026-11-29, the user:
// "combine all the interfaces: inventory is just a tab in the journal"). What I've got and what's on the
// ground here (I), things to make with what the kid can do (C), what they've found and know of the valley,
// the diary, the map (M), and how the kid feels. J opens it where it was last read. Only what the survivor
// knows (GameState.known), never the deal. (The valley notes and "What I can do" pages were folded into
// Finds and Make on 2026-11-29.)

import type { MakeEntry } from '../sim/craft.ts';
import { makePage } from './make.ts';
import { packKeys, packPage, type Beside, type SortMove } from './pack.ts';
import { findsPage } from './finds.ts';
import type { GameState } from '../sim/state.ts';
import { clock, formatClock } from '../sim/time.ts';
import { partOfDay } from '../content/text.ts';
import { diaryLine } from '../content/diary.ts';
import { firstEntry } from '../content/waking.ts';
import { h } from './dom.ts';
import { feelPage } from './feeling.ts';
import { notebookWear, type NotebookWear } from '../sim/notebook.ts';
import { rh } from '../render/tiles.ts';
import { KID_MAP_SIZE, drawKidMap, spotAt } from '../render/kidMap.ts';
import type { World } from '../sim/world.ts';

export type JournalTab = 'pack' | 'make' | 'found' | 'log' | 'map' | 'body';

/** The tabs in order, with the words on each. */
export const JOURNAL_TABS: readonly [JournalTab, string][] = [
  ['pack', "What I've got"],
  ['make', 'Make'],
  ['found', 'Finds'],
  ['log', 'Diary'],
  ['map', 'My map'],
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

/**
 * Tide marks, one for each soaking (up to seven), where the water dried on the page: each page its own,
 * placed by the page (2026-11-29, the user: "each page of the journal should have different water damage
 * marks"), so turning the page shows other marks, and the same page the same ones every time.
 */
function stains(wear: NotebookWear, page: number): HTMLElement[] {
  const out: HTMLElement[] = [];
  const p = page * 97;
  for (let k = 0; k < Math.min(7, wear.soakings); k++) {
    // Some pages took more of the water than others.
    if (k > 0 && rh(k, p, 615) < 0.3) continue;
    const size = 6 + rh(k, p + 1, 611) * 9;
    const turn = Math.round((rh(k, p + 5, 616) - 0.5) * 70);
    out.push(h('span', { class: 'stain', style: `left:${Math.round(rh(k, p + 2, 612) * 85)}%;top:${Math.round(rh(k, p + 3, 613) * 80)}%;width:${size.toFixed(1)}em;height:${(size * (0.7 + rh(k, p + 4, 614) * 0.4)).toFixed(1)}em;transform:rotate(${turn}deg)` }));
  }
  return out;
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
  // The same thing done again in the same stretch of the day is written once, with how many times
  // (2026-11-29, the user: "do not repeat the same actions in the journal over and over").
  let again = new Map<string, { el: HTMLElement; n: number }>();
  for (const l of lines) {
    const c = clock(l.t);
    const when = `day ${c.day}, ${partOfDay(c.minute)}`;
    if (when !== last) {
      // With a watch, the time of the last thing written in that stretch.
      out.push(h('p', { class: 'when' + blot(wear, l.t, 1) }, watch ? `${when} (${formatClock(c)})` : when));
      again = new Map();
    }
    last = when;
    const text = diaryLine(l.text, s.protagonist.name, s.protagonist.gender);
    const seen = again.get(text);
    if (seen) {
      seen.n++;
      seen.el.querySelector('.times')!.textContent = ` (×${seen.n})`;
      continue;
    }
    const el = h('p', { class: blot(wear, l.t, l.text.length).trim() }, text, h('span', { class: 'times' }));
    again.set(text, { el, n: 1 });
    out.push(el);
  }
  // The first page, written on waking: always the oldest entry, so it comes last.
  out.push(h('p', { class: 'when' + blot(wear, 0, 1) }, 'day 1, after the crash'));
  for (const [k, line] of firstEntry(s.protagonist.background).entries()) {
    // A part of the notebook named at the start of a line is underlined, like its tab.
    const part = /^(What I've got|Make|Finds|Diary|How I feel):/.exec(line);
    const text = part ? [h('u', {}, part[1]!), line.slice(part[1]!.length)] : [line];
    out.push(h('p', { class: `${k ? '' : 'first '}${blot(wear, 0, line.length)}`.trim() }, ...text));
  }
  if (hints) out.push(h('p', { class: 'keys' }, "J opens this notebook any time; I at what I've got, C at things to make, M at the map."));
  return h('div', { class: 'log' }, ...out);
}

/** The kid's map as a page of the notebook (2026-11-28): the same drawing as M shows (render/kidMap.ts). */
function mapPage(s: GameState, w: World): HTMLElement {
  const c = document.createElement('canvas');
  c.width = c.height = KID_MAP_SIZE;
  c.className = 'kid-map';
  const spots = drawKidMap(c.getContext('2d')!, s, w);
  // The mouse over something on the map says what it is (2026-11-29), on a scrap of the same paper.
  const tip = h('div', { class: 'tip map-tip', hidden: true }, h('span', {}));
  c.addEventListener('mousemove', (e) => {
    const k = c.width / c.clientWidth;
    const sp = spotAt(spots, e.offsetX * k, e.offsetY * k);
    tip.hidden = !sp;
    if (!sp) return;
    tip.firstChild!.textContent = sp.text;
    tip.style.left = `${e.offsetX + 14}px`;
    tip.style.top = `${e.offsetY + 12}px`;
  });
  c.addEventListener('mouseleave', () => (tip.hidden = true));
  return h('div', { class: 'map-sheet' }, c, tip);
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
          ? findsPage(s, (t, salt) => blot(wear, t, salt))
          : [tab === 'log' ? log(s, wear, hints) : feelPage(s)];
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
    map ? h('div', { class: 'page map-page' }, mapPage(s, w)) : h('div', { class: `page${wear.damp > 25 ? ' damp' : ''}` }, ...stains(wear, JOURNAL_TABS.findIndex(([t]) => t === tab)), ...content),
    h('p', { class: 'keys' }, `${keys ? `${keys} · ` : ''}← → to turn the page · Esc, or a click outside, to close`),
  );
  return { el, entries: made?.entries ?? [] };
}
