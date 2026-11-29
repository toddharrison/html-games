// What I've got (I, SPEC 7.8, 12.4): two pages of the kid's notebook (ui/journal.ts), an inventory they
// keep themselves. What they're carrying, each thing sketched in pencil with a note in their words and what
// they've learned about it, beside what's on the ground where they stand (or the pile, woodpile, or cache
// they're going through), to move things across; and what they've found in the valley so far, sketched the
// same way. Built from what the state knows (GameState.known), never from the deal.

import { PLANTS } from '../content/decks.ts';
import { carryLimit, hasRoom, load, maxSlots } from '../sim/inventory.ts';
import { buildAt, pileCount } from '../sim/camp.ts';
import { storeItems, storeRoom, storeTakes } from '../sim/stores.ts';
import { itemDef } from '../content/items.ts';
import { ITEM_NOTES } from '../content/itemNotes.ts';
import { TOOLS } from '../content/protagonists.ts';
import { itemName } from '../sim/food.ts';
import { fact, lookName, ROWS, type Row } from '../sim/knowledge.ts';
import type { Fact, GameState, Item, StoreKind } from '../sim/state.ts';
import { sketchCopy, type SketchOf } from '../render/sketch.ts';
import { h } from './dom.ts';
import { MIN, WOODPILE_HOLDS } from '../content/balance.ts';

/** What a learned value means, as the kid wrote it beside the sketch. */
const KNOWN: Record<string, string> = {
  sparks: 'It throws sparks off steel!',
  edge: 'It flakes to a sharp edge.',
  crumbles: 'It just crumbles.',
  inert: 'Nothing happens when I strike it.',
  catches: 'It catches a spark.',
  slow: 'It catches, but slowly.',
  fails: "It won't catch.",
  'long-burning': 'It burns long and slow.',
  smoky: 'It burns smoky.',
  quick: 'It burns up fast.',
  plain: 'It burns okay.',
  drill: 'It works for the bow drill.',
  'not for the drill': 'No good for the bow drill.',
  safe: 'Safe to eat.',
  nourishing: 'Good food.',
  poor: 'Not much food in it.',
  sickening: "It made me sick. Don't eat it.",
  deadly: 'Poison! Never eat this.',
  insects: 'It keeps the insects off.',
  irritant: 'It stings. No good.',
  nothing: 'It does nothing.',
};

/** The row a carried dealt thing belongs to. */
function rowOf(k: string): Row | null {
  return k === 'plant' ? 'plant' : k === 'herb' ? 'remedy' : k === 'stone' ? 'stone' : k === 'firewood' ? 'wood' : k === 'tinder' ? 'tinder' : null;
}

function knownLine(f: Fact | null): string {
  if (!f) return "I don't know what it does yet.";
  const said = KNOWN[f.value] ?? `${f.value[0]!.toUpperCase()}${f.value.slice(1)}.`;
  return f.level === 'known' ? said : `${said.replace(/[.!]$/, '')}, I think.`;
}

function sketchOf(row: Row, i: number): SketchOf {
  if (row === 'plant') return { k: 'plant', plant: { kind: PLANTS[i]!.kind, tint: PLANTS[i]!.tint } };
  if (row === 'remedy') return { k: 'herb' };
  if (row === 'stone') return { k: 'stone' };
  if (row === 'wood') return { k: 'firewood' };
  return { k: 'tinder' };
}

const art = (of: SketchOf) => sketchCopy(of, 'sketch');

/** A carried (or stored) thing's pencil sketch. */
export function itemArt(it: Item): HTMLCanvasElement {
  return art({ k: it.k, ...(it.k === 'plant' && it.d !== undefined ? { plant: { kind: PLANTS[it.d]!.kind, tint: PLANTS[it.d]!.tint } } : {}) });
}

/** The kid's note on a carried thing: what it is to them, and what they've learned of it. */
export function noteOn(s: GameState, it: Item): string {
  const row = rowOf(it.k);
  if (row && it.d !== undefined) {
    const f = fact(s, row, it.d);
    return f || row === 'plant' || row === 'remedy' ? knownLine(f) : (ITEM_NOTES[it.k] ?? '');
  }
  const tool = TOOLS.find((t) => t.id === it.k);
  if (tool) return ITEM_NOTES[it.k] ?? `Good for ${tool.strong}.`;
  return ITEM_NOTES[it.k] ?? '';
}

function freshness(s: GameState, it: Item): string {
  const food = itemDef(it.k).food;
  if (!food?.spoils || it.t === undefined) return '';
  const left = food.spoils - (s.tick - it.t) / MIN;
  return left < 240 ? 'going off!' : left < 1440 ? 'eat soon' : '';
}

/** A move asked for: `take` from the store (by kind and data), or put from a carried `slot`; `n` of it. */
export type SortMove = { take: true; k: string; d?: number; n: number } | { take: false; slot: number; n: number };

/** What's beside the kid to move things to and from: the ground at their feet, a pile, the woodpile, the cache. */
export interface Beside {
  store: StoreKind;
  tile: number;
  /** The ground where the kid stands (not a pile faced). */
  feet: boolean;
}

const TITLE: Record<StoreKind, string> = {
  ground: 'In the pile',
  woodpile: 'On the woodpile',
  cache: 'In the hanging cache',
};

/** The small button that puts one of a carried thing in the store. */
const PUT: Record<StoreKind, string> = { ground: 'drop', woodpile: 'stack', cache: 'hang' };

const PUT_ALL: Record<StoreKind, string> = {
  ground: 'Put everything down',
  woodpile: 'Stack all the firewood',
  cache: 'Hang up all the food',
};

const WONT: Record<StoreKind, string> = {
  ground: '',
  woodpile: 'only firewood goes there',
  cache: 'only food goes up',
};

/**
 * What I'm carrying (the left of the page): each thing with its note; a click (or its number) opens what
 * can be done with it. With somewhere beside to put things (`beside`), each has a small button to put one
 * there, and "all".
 */
function carrying(s: GameState, beside: Beside | null, use: (slot: number) => void, move: (m: SortMove[]) => void): HTMLElement {
  const inv = s.inventory;
  const heavy = load(s) > carryLimit(s) * 0.85;
  const head = h('p', { class: 'keys' }, `Pockets and hands: ${inv.length} of ${maxSlots(s)} full. Weight: ${load(s).toFixed(1)} of ${carryLimit(s)}${heavy ? ', heavy!' : '.'}`);
  const rows = inv.map((it, i) => {
    const fresh = freshness(s, it);
    const why = !beside ? '' : !storeTakes(beside.store, it.k) ? WONT[beside.store] : storeRoom(s, beside.store, beside.tile, it.k) <= 0 ? 'no more room there' : '';
    const put = (all: boolean) => move([{ take: false, slot: i, n: all ? it.n : 1 }]);
    return h(
      'div',
      { class: 'sort-row' },
      h(
        'button',
        { class: 'thing', 'data-key': `use:${i}`, title: 'what I can do with it', onclick: () => use(i), ...(i === 0 ? { autofocus: true } : {}) },
        h('span', { class: 'num' }, i < 9 ? String(i + 1) : ''),
        itemArt(it),
        h(
          'span',
          { class: 'what' },
          h('b', {}, itemName(s, it), it.n > 1 ? h('span', { class: 'count' }, ` ×${it.n}`) : null, fresh ? h('span', { class: 'fresh' }, ` ${fresh}`) : null),
          h('span', { class: 'note' }, noteOn(s, it)),
        ),
      ),
      beside && !why ? h('button', { class: 'all', 'data-key': `put:${i}`, title: `${PUT[beside.store]} one`, onclick: () => put(false) }, PUT[beside.store]) : null,
      beside && !why && it.n > 1 ? h('button', { class: 'all', 'data-key': `put:${i}:all`, title: `${PUT[beside.store]} all ${it.n}`, onclick: () => put(true) }, 'all') : null,
    );
  });
  // Slots shift as they empty, so the last first.
  const putAll = beside
    ? inv
        .map((it, slot): SortMove | null => (storeTakes(beside.store, it.k) ? { take: false, slot, n: it.n } : null))
        .filter((m): m is SortMove => m !== null)
        .reverse()
    : [];
  return h(
    'div',
    { class: 'side' },
    h('h3', {}, "What I'm carrying"),
    head,
    ...(inv.length ? rows : [h('p', { class: 'empty' }, 'Nothing. Not even a pocket of lint.')]),
    beside && putAll.length ? h('button', { class: 'bulk', 'data-key': 'put-all', onclick: () => move(putAll) }, PUT_ALL[beside.store]) : null,
  );
}

/** What's beside the kid (the right of the page): a click takes one of a thing, "all" (or a Shift-click) the lot. */
function besideSide(s: GameState, beside: Beside, move: (m: SortMove[]) => void): HTMLElement {
  const { store, tile } = beside;
  const there = storeItems(s, store, tile) ?? [];
  const rows = there.map((it, i) => {
    const off = !hasRoom(s, it.k, it.d);
    const take = (all: boolean) => move([{ take: true, k: it.k, ...(it.d !== undefined ? { d: it.d } : {}), n: all ? it.n : 1 }]);
    return h(
      'div',
      { class: `sort-row${off ? ' off' : ''}` },
      h(
        'button',
        { class: 'thing', 'data-key': `take:${i}`, disabled: off, title: off ? 'no room to carry it' : 'click to take one · Shift-click for all', onclick: (e: Event) => take((e as MouseEvent).shiftKey) },
        itemArt(it),
        h('span', { class: 'what' }, h('b', {}, itemName(s, it), it.n > 1 ? h('span', { class: 'count' }, ` ×${it.n}`) : null), off ? h('span', { class: 'note' }, 'no room to carry it') : null),
      ),
      it.n > 1 && !off ? h('button', { class: 'all', 'data-key': `take:${i}:all`, title: `take all ${it.n}`, onclick: () => take(true) }, 'all') : null,
    );
  });
  const woodpile = store === 'woodpile' ? buildAt(s, tile, 'woodpile') : null;
  const head = woodpile ? `${pileCount(woodpile)} of ${WOODPILE_HOLDS} pieces.` : !there.length ? (beside.feet ? 'Nothing here.' : 'Nothing here now.') : store === 'cache' ? 'Up out of reach.' : beside.feet ? 'Lying where I stand.' : 'Left here for later.';
  const takeAll = there.filter((it) => hasRoom(s, it.k, it.d)).map((it): SortMove => ({ take: true, k: it.k, ...(it.d !== undefined ? { d: it.d } : {}), n: it.n }));
  return h(
    'div',
    { class: 'side' },
    h('h3', {}, beside.feet ? 'On the ground here' : TITLE[store]),
    h('p', { class: 'keys' }, head),
    ...rows,
    takeAll.length ? h('button', { class: 'bulk', 'data-key': 'take-all', onclick: () => move(takeAll) }, 'Take everything') : null,
  );
}

/**
 * The page of what the kid has (2026-11-29, the user: "inventory is just a tab in the journal ... move what i
 * have to the left and what's on the ground to the right ... show both my stuff and the stuff on the ground"):
 * what's carried on the left, and on the right what's beside them: the ground at their feet, or the pile,
 * woodpile, or cache they're going through. `use` opens a carried thing's uses; `move` sends moves (each a
 * command the sim checks again, sim/stores.ts), and the caller draws the page again after.
 */
export function packPage(s: GameState, beside: Beside | null, use: (slot: number) => void, move: (m: SortMove[]) => void): HTMLElement[] {
  return [h('div', { class: 'sort-cols' }, carrying(s, beside, use, move), beside ? besideSide(s, beside, move) : null)];
}

/** The line under the page. */
export function packKeys(beside: Beside | null): string {
  const moving = beside ? ` · "${PUT[beside.store]}" and "all" put it ${beside.store === 'ground' ? 'down' : 'there'} · click a thing on the right to take it` : '';
  return `Click a thing I carry, or its number, for what I can do with it${moving}`;
}

/** Every thing the kid has come across that can be picked up, by kind, with what they know of it. */
export function foundPage(s: GameState): HTMLElement[] {
  const out: HTMLElement[] = [h('p', { class: 'keys' }, "Everything I've found here so far, and what I know about it.")];
  for (const r of ROWS) {
    if (!['plant', 'remedy', 'stone', 'wood', 'tinder'].includes(r.row)) continue;
    // Seen somewhere, or in the pockets now.
    const carried = (i: number) => s.inventory.some((it) => rowOf(it.k) === r.row && it.d === i);
    const seen = r.things.map((_, i) => i).filter((i) => s.known.seen.includes(`${r.row}:${i}`) || carried(i));
    if (!seen.length) continue;
    out.push(h('h3', {}, r.title));
    for (const i of seen) {
      const f = fact(s, r.row, i);
      out.push(
        h(
          'div',
          { class: `thing found${f ? ` ${f.level}` : ''}` },
          art(sketchOf(r.row, i)),
          h('span', { class: 'what' }, h('b', {}, lookName(r.row, i)), h('span', { class: 'note' }, knownLine(f)), f ? h('span', { class: 'how' }, `(${f.how})`) : null),
        ),
      );
    }
  }
  if (out.length === 1) out.push(h('p', { class: 'empty' }, 'Nothing yet. I should look around.'));
  return out;
}

