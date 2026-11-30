// Going through a store of things (SPEC 7.8, 12.4; 2026-11-28, the user: "i should pick what I'm picking
// up, how many i'm setting down"): a pile on the ground, the covered woodpile, the hanging cache. The page
// (ui/pack.ts) moves one kind at a time, as many as asked, either way. Each move is a command (`fetch`,
// `stow`) checked here again, so a stale page can never do what the rules don't allow.

import { WOODPILE_HOLDS } from '../content/balance.ts';
import { itemDef } from '../content/items.ts';
import { TERRAIN } from '../content/terrain.ts';
import { frontTile } from './actionKit.ts';
import { buildAt, pileCount } from './camp.ts';
import { addTo, canLetGo, drop, give, stashAt, takeFromSlot, tidyStashes } from './inventory.ts';
import type { GameState, Item, SimEvent, StoreKind } from './state.ts';
import { idx, type World } from './world.ts';

/** What's in the store at `tile`, or null if there's no such store there (a woodpile not built, say). A ground pile with nothing in it is []. */
export function storeItems(s: GameState, store: StoreKind, tile: number): Item[] | null {
  if (store === 'ground') return stashAt(s, tile % 256, Math.floor(tile / 256))?.items ?? [];
  const b = buildAt(s, tile, store);
  return b ? (b.items ?? []) : null;
}

/** Whether a store takes this kind of thing: the woodpile only firewood, the cache only food. */
export function storeTakes(store: StoreKind, k: string): boolean {
  if (store === 'woodpile') return k === 'firewood';
  if (store === 'cache') return !!itemDef(k).food;
  return true;
}

/** Standing at it or facing it, awake, with nothing else in hand. */
export function canReachStore(s: GameState, w: World, store: StoreKind, tile: number): boolean {
  if (s.over || s.sleep || s.task) return false;
  const here = idx(s.player.x, s.player.y);
  if (tile !== here && tile !== frontTile(s)) return false;
  if (storeItems(s, store, tile) === null) return false;
  if (store !== 'ground' || tile === here || stashAt(s, tile % 256, Math.floor(tile / 256))) return true;
  // An emptied pile in front: things can go back down there, if it's ground to set them on.
  const t = TERRAIN[w.terrain[tile]!]!;
  return t.passable && !t.water;
}

/** How many more of `k` the store would take (the woodpile holds `WOODPILE_HOLDS`). */
export function storeRoom(s: GameState, store: StoreKind, tile: number, k: string): number {
  if (!storeTakes(store, k)) return 0;
  if (store === 'woodpile') {
    const b = buildAt(s, tile, 'woodpile');
    return b ? Math.max(0, WOODPILE_HOLDS - pileCount(b)) : 0;
  }
  return Infinity;
}

/** Take up to `n` of a kind (and data) from the store into the pockets. Returns how many were taken. */
export function fetchFrom(s: GameState, w: World, store: StoreKind, tile: number, k: string, d: number | undefined, n: number, ev: SimEvent[]): number {
  if (n <= 0 || !canReachStore(s, w, store, tile)) return 0;
  const items = storeItems(s, store, tile)!;
  const it = items.find((i) => i.k === k && i.d === d);
  if (!it) return 0;
  const got = give(s, it.k, Math.min(n, it.n), it.d, it.t);
  if (got <= 0) return 0;
  it.n -= got;
  if (store === 'ground') tidyStashes(s);
  else {
    const b = buildAt(s, tile, store)!;
    b.items = items.filter((i) => i.n > 0);
  }
  ev.push({ type: 'pickup' });
  return got;
}

/** Put up to `n` from a carried slot into the store. Returns how many went in. */
export function stowInto(s: GameState, w: World, store: StoreKind, tile: number, slot: number, n: number, ev: SimEvent[]): number {
  if (n <= 0 || !canReachStore(s, w, store, tile)) return 0;
  const it = s.inventory[slot];
  if (!it) return 0;
  const put = Math.min(n, canLetGo(s, slot), storeRoom(s, store, tile, it.k));
  if (put <= 0) return 0;
  const moved = takeFromSlot(s, slot, put)!;
  if (store === 'ground') {
    drop(s, tile % 256, Math.floor(tile / 256), moved);
  } else {
    const b = buildAt(s, tile, store)!;
    addTo((b.items ??= []), moved);
  }
  ev.push({ type: 'pickup' });
  return put;
}
