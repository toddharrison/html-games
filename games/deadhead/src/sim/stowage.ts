// Where the open hold's cargo stands (SPEC 8.2, 13.4): what is aboard in the open hold takes the share of the
// cargo floor that its tons are of her hold, filled in rows from the far end of the hold towards its cargo doors,
// the first good aboard deepest. Worked out from the lots alone (the state keeps tons, not places), so the
// drawing (render/cargo.ts) and the inspectors who walk to it (sim/inspection.ts) agree on where each good is.

import type { Good } from '../content/goods.ts';
import { MAIL } from '../content/mail.ts';
import { shipClass } from './course.ts';
import { index, inside, nodeAt, type Plan } from './deck.ts';
import type { GameState, Node } from './state.ts';

/** A quarter of a tile: what stands there; `mail:` and a government's id (or -1) is a mail sack of its post (SPEC 7.6). */
export type Quarter = Good | `mail:${number}` | null;

/**
 * How big a good's units are (SPEC 8.2): most come in units a quarter of a tile; machinery, ship's parts, and ore
 * bins take a whole tile each; a beast's pen takes two tiles side by side. What doesn't make a whole unit is
 * drawn in quarters.
 */
export const UNIT_SIZE: Record<Good, 'quarter' | 'tile' | 'pair'> = {
  grain: 'quarter', livestock: 'pair', rations: 'quarter', ice: 'quarter', ore: 'tile', fuel: 'quarter', chemicals: 'quarter',
  metals: 'quarter', machinery: 'tile', electronics: 'quarter', textiles: 'quarter', shipParts: 'tile', medicine: 'quarter',
  liquor: 'quarter', luxuries: 'quarter', arms: 'quarter', narcotics: 'quarter',
};

/**
 * The bays' tiles in the order they fill: the rows farthest from where cargo comes in (the hull's cargo doors
 * into a hold, or its doorways if it has none) first, a row port to starboard, so each good lies in a band.
 */
export function bayOrder(plan: Plan): Node[] {
  const tiles = plan.bay.flatMap((b, i) => (b ? [i] : []));
  const ins: Record<number, number[]> = {};
  for (const i of tiles) {
    const r = plan.roomOf[i]!;
    if (ins[r]) continue;
    const room = plan.rooms[r]!;
    const edge = (k: 'hatch' | 'door') => {
      const ys: number[] = [];
      for (let y = room.y - 1; y <= room.y + room.h; y++) for (let x = room.x - 1; x <= room.x + room.w; x++) {
        const n = { deck: room.deck, x, y };
        if (inside(plan, n) && plan.tiles[index(plan, n)] === k) ys.push(y);
      }
      return ys;
    };
    const hatches = edge('hatch');
    ins[r] = hatches.length ? hatches : edge('door');
  }
  const far = (i: number) => {
    const y = nodeAt(plan, i).y;
    const ys = ins[plan.roomOf[i]!]!;
    return ys.length ? Math.min(...ys.map((v) => Math.abs(y - v))) : 0;
  };
  tiles.sort((a, b) => far(b) - far(a) || nodeAt(plan, b).y - nodeAt(plan, a).y || a - b);
  return tiles.map((i) => nodeAt(plan, i));
}

/**
 * What stands on each quarter of the bays, four to a tile in `slots` order (null: bare floor): each good its
 * share of the bays by its tons over the hold (at least a quarter), in the order it came aboard, the mail last.
 */
export function stowQuarters(slots: readonly Node[], cargo: readonly { good: Good; tons: number }[], hold: number, mail: readonly { post: number; tons: number }[] = []): Quarter[] {
  const total = slots.length * 4;
  const out: Quarter[] = new Array<Quarter>(total).fill(null);
  if (!slots.length || hold <= 0) return out;
  const goods: { good: Exclude<Quarter, null>; tons: number }[] = [];
  for (const lot of cargo) {
    if (lot.tons <= 0) continue;
    const g = goods.find((x) => x.good === lot.good);
    if (g) g.tons += lot.tons;
    else goods.push({ good: lot.good, tons: lot.tons });
  }
  // The mail last, nearest the doors: loaded last, out first (SPEC 7.6), a band of sacks for each post.
  for (const m of mail) {
    if (m.tons <= 0) continue;
    const key = `mail:${m.post}` as const;
    const g = goods.find((x) => x.good === key);
    if (g) g.tons += m.tons;
    else goods.push({ good: key, tons: m.tons });
  }
  let q = 0;
  for (const g of goods) {
    // Big freight starts on a fresh tile, so its whole units stand on whole tiles (the rest of the last tile stays bare).
    if (g.good in UNIT_SIZE && UNIT_SIZE[g.good as Good] !== 'quarter' && q % 4 !== 0) q = Math.min(total, q + 4 - (q % 4));
    const n = Math.min(total - q, Math.max(1, Math.round((g.tons * total) / hold)));
    for (let k = 0; k < n; k++, q++) out[q] = g.good;
  }
  return out;
}

/** The lots in the open hold: not those in a hidden compartment. */
export function openHold(s: GameState): { good: Good; tons: number }[] {
  return s.ship.cargo.filter((l) => l.hidden === undefined);
}

/** The mail aboard by its post's government, in the order it came aboard, tons by `MAIL.perTon`. */
export function mailAboard(s: GameState): { post: number; tons: number }[] {
  const out: { post: number; tons: number }[] = [];
  for (const b of s.ship.mail) {
    const post = s.sector.places[b.from]?.owner ?? -1;
    const x = out.find((m) => m.post === post);
    if (x) x.tons += b.n / MAIL.perTon;
    else out.push({ post, tons: b.n / MAIL.perTon });
  }
  return out;
}

/**
 * Where to stand to look at each thing in the open hold (SPEC 13.4), deepest first: for each good's band (and
 * each post's sacks) the lane tile nearest the middle of it. Empty if nothing is aboard or the hold has no bays.
 */
export function holdStands(s: GameState, plan: Plan): Node[] {
  const slots = bayOrder(plan);
  const quarters = stowQuarters(slots, openHold(s), shipClass(s).hold, mailAboard(s));
  const bands: { what: Exclude<Quarter, null>; tiles: Node[] }[] = [];
  quarters.forEach((what, q) => {
    if (what === null) return;
    const tile = slots[Math.floor(q / 4)]!;
    let b = bands.find((x) => x.what === what);
    if (!b) bands.push((b = { what, tiles: [] }));
    if (b.tiles[b.tiles.length - 1] !== tile) b.tiles.push(tile);
  });
  const out: Node[] = [];
  for (const b of bands) {
    const mid = b.tiles[Math.floor(b.tiles.length / 2)]!;
    const at = laneBeside(plan, mid);
    if (at) out.push(at);
  }
  return out;
}

/** The walkable tile of `n`'s room nearest to it (the lane beside a bay), the lowest tile index on a tie; null if the room has none. */
function laneBeside(plan: Plan, n: Node): Node | null {
  const room = plan.roomOf[index(plan, n)]!;
  let best = -1;
  let bestD = 0;
  for (let i = 0; i < plan.walkable.length; i++) {
    if (!plan.walkable[i] || plan.roomOf[i] !== room) continue;
    const m = nodeAt(plan, i);
    if (m.deck !== n.deck) continue;
    const d = Math.abs(m.x - n.x) + Math.abs(m.y - n.y);
    if (best < 0 || d < bestD) {
      best = i;
      bestD = d;
    }
  }
  return best < 0 ? null : nodeAt(plan, best);
}

/**
 * Somewhere along the hold's sides to sound the panels for compartment `k` (SPEC 13.4): a lane tile with a wall
 * beside it, a different one for each compartment. Null if the hold has none.
 */
export function panelStand(plan: Plan, k: number): Node | null {
  const sides: number[] = [];
  const holds: Record<number, 1> = {};
  plan.bay.forEach((b, i) => {
    if (b) holds[plan.roomOf[i]!] = 1;
  });
  for (let i = 0; i < plan.walkable.length; i++) {
    if (!plan.walkable[i] || !holds[plan.roomOf[i]!]) continue;
    const n = nodeAt(plan, i);
    const walled = [[1, 0], [-1, 0], [0, 1], [0, -1]].some(([dx, dy]) => {
      const m = { deck: n.deck, x: n.x + dx!, y: n.y + dy! };
      return inside(plan, m) && plan.tiles[index(plan, m)] === 'wall';
    });
    if (walled) sides.push(i);
  }
  return sides.length ? nodeAt(plan, sides[(k * 7 + 3) % sides.length]!) : null;
}
