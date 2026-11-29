// Going through a pile, the woodpile, or the hanging cache (SPEC 12.4; 2026-11-28, the user: "i should pick
// what I'm picking up, how many i'm setting down"). A notebook page in two columns: what's in the store and
// what's carried. A click moves one of a thing across, "all" (or a Shift-click) the whole of it. Each move is
// a command the sim checks again (sim/stores.ts); the page is drawn again from the state after each.

import { itemName } from '../sim/food.ts';
import { carryLimit, hasRoom, load, maxSlots } from '../sim/inventory.ts';
import { pileCount, buildAt } from '../sim/camp.ts';
import { storeItems, storeRoom, storeTakes } from '../sim/stores.ts';
import type { GameState, Item, StoreKind } from '../sim/state.ts';
import { WOODPILE_HOLDS } from '../content/balance.ts';
import { itemArt } from './pack.ts';
import { h } from './dom.ts';

/** A move asked for: `take` from the store (by kind and data), or put from a carried `slot`; `n` of it. */
export type SortMove = { take: true; k: string; d?: number; n: number } | { take: false; slot: number; n: number };

const TITLE: Record<StoreKind, string> = {
  ground: 'On the ground',
  woodpile: 'On the woodpile',
  cache: 'In the hanging cache',
};

const PUT_ALL: Record<StoreKind, string> = {
  ground: 'Put everything down',
  woodpile: 'Stack all the firewood',
  cache: 'Hang up all the food',
};

const WONT: Record<StoreKind, string> = {
  ground: '',
  woodpile: 'only firewood goes here',
  cache: 'only food goes up',
};

/** One thing's row: its sketch, name, and count (a click moves one, Shift-click all), and "all" beside it. */
function row(s: GameState, it: Item, key: string, why: string, move: (all: boolean) => void): HTMLElement {
  const off = why !== '';
  return h(
    'div',
    { class: `sort-row${off ? ' off' : ''}` },
    h(
      'button',
      { class: 'thing', 'data-key': key, disabled: off, title: off ? why : 'click for one · Shift-click for all', onclick: (e: Event) => move((e as MouseEvent).shiftKey) },
      itemArt(it),
      h('span', { class: 'what' }, h('b', {}, itemName(s, it), it.n > 1 ? h('span', { class: 'count' }, ` ×${it.n}`) : null), off ? h('span', { class: 'note' }, why) : null),
    ),
    it.n > 1 && !off ? h('button', { class: 'all', 'data-key': `${key}:all`, onclick: () => move(true) }, 'all') : null,
  );
}

/**
 * The page for the store at `tile`. `move` sends a move (or several, for the buttons under each column);
 * the page is drawn again by the caller afterward.
 */
export function sortPage(s: GameState, store: StoreKind, tile: number, move: (m: SortMove[]) => void): HTMLElement {
  const there = storeItems(s, store, tile) ?? [];
  const carried = s.inventory;
  const takeRows = there.map((it, i) =>
    row(s, it, `take:${i}`, hasRoom(s, it.k, it.d) ? '' : 'no room to carry it', (all) => move([{ take: true, k: it.k, ...(it.d !== undefined ? { d: it.d } : {}), n: all ? it.n : 1 }])),
  );
  const putRows = carried.map((it, slot) =>
    row(s, it, `put:${slot}`, !storeTakes(store, it.k) ? WONT[store] : storeRoom(s, store, tile, it.k) <= 0 ? 'no more room' : '', (all) => move([{ take: false, slot, n: all ? it.n : 1 }])),
  );
  const woodpile = store === 'woodpile' ? buildAt(s, tile, 'woodpile') : null;
  const storeHead = woodpile ? `${pileCount(woodpile)} of ${WOODPILE_HOLDS} pieces.` : !there.length ? 'Nothing here now.' : store === 'cache' ? 'Up out of reach.' : 'Left here for later.';
  const takeAll = there.filter((it) => hasRoom(s, it.k, it.d)).map((it): SortMove => ({ take: true, k: it.k, ...(it.d !== undefined ? { d: it.d } : {}), n: it.n }));
  // Slots shift as they empty, so the last first.
  const putAll = carried
    .map((it, slot): SortMove | null => (storeTakes(store, it.k) ? { take: false, slot, n: it.n } : null))
    .filter((m): m is SortMove => m !== null)
    .reverse();
  const heavy = load(s) > carryLimit(s) * 0.85;
  return h(
    'div',
    { class: 'screen pack sort notebook' },
    h(
      'div',
      { class: 'page' },
      h(
        'div',
        { class: 'sort-cols' },
        h(
          'div',
          { class: 'side' },
          h('h3', {}, TITLE[store]),
          h('p', { class: 'keys' }, storeHead),
          ...takeRows,
          takeAll.length ? h('button', { class: 'bulk', 'data-key': 'take-all', onclick: () => move(takeAll) }, 'Take everything') : null,
        ),
        h(
          'div',
          { class: 'side' },
          h('h3', {}, "What I'm carrying"),
          h('p', { class: 'keys' }, `${carried.length} of ${maxSlots(s)} full. Weight ${load(s).toFixed(1)} of ${carryLimit(s)}${heavy ? ', heavy!' : '.'}`),
          ...(carried.length ? putRows : [h('p', { class: 'empty' }, 'Nothing.')]),
          putAll.length ? h('button', { class: 'bulk', 'data-key': 'put-all', onclick: () => move(putAll) }, PUT_ALL[store]) : null,
        ),
      ),
    ),
    h('p', { class: 'keys' }, 'Click a thing to move one across · "all" or Shift-click for all of it · Esc or E when done'),
  );
}
