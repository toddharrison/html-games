// Standing room (SPEC 9.1; the user, 2026-12-05): people walk past each other, and nobody ends a walk on a tile
// somebody else is standing on or walking to. Someone sent to a taken tile stops on the nearest free one; two who
// come to rest on the same tile anyway (a post each was sent to, a refuge) are parted, the one with nothing that
// holds them there stepping aside. A station's use spot holds whoever works it, so two at the same work share it.

import { STAND } from '../content/tuning.ts';
import { canStand, index, isOutside, tileAt, type Plan } from './deck.ts';
import { neighbours } from './path.ts';
import type { GameState, Node, Person, Walker } from './state.ts';
import { sendTo } from './walk.ts';

const same = (a: Node, b: Node): boolean => a.deck === b.deck && a.x === b.x && a.y === b.y;

/** Where a walker is when their walk is done. */
export function endOf(w: Walker): Node {
  return w.path.length > 0 ? w.path[w.path.length - 1]! : w.at;
}

/** Everyone who takes up a tile aboard: her people, and a party come aboard. */
function everyone(s: GameState): Walker[] {
  return [...s.people, ...(s.law.inspection?.party ?? [])];
}

/** Is this tile somebody else's: stood on, or where their walk ends. */
export function taken(s: GameState, n: Node, me: Walker | null): boolean {
  return everyone(s).some((w) => w !== me && same(endOf(w), n));
}

/**
 * The nearest tile to `to` that nobody else stands on or is walking to: `to` if it is free, else outward from it a
 * tile at a time in pathfinding's order. Never a doorway or a ladder (nobody waits in one). `to` if there is none
 * within reach.
 */
export function freeNear(s: GameState, plan: Plan, to: Node, me: Walker | null): Node {
  if (!taken(s, to, me) || isOutside(plan, to)) return to;
  const seen: boolean[] = [];
  seen[index(plan, to)] = true;
  let ring = [to];
  for (let d = 0; d < STAND.reach && ring.length > 0; d++) {
    const next: Node[] = [];
    for (const n of ring) {
      for (const [m] of neighbours(plan, n)) {
        const i = index(plan, m);
        if (seen[i]) continue;
        seen[i] = true;
        if (!canStand(plan, m)) continue;
        next.push(m);
        const tile = tileAt(plan, m);
        if (tile !== 'door' && tile !== 'ladder' && tile !== 'lift' && !taken(s, m, me)) return m;
      }
    }
    ring = next;
  }
  return to;
}

/** Send a walker to `to`, or to the nearest free tile if it is somebody else's. False if there is no way. */
export function sendNear(s: GameState, plan: Plan, w: Walker, to: Node): boolean {
  const near = freeNear(s, plan, to, w);
  return sendTo(plan, w, near) || (!same(near, to) && sendTo(plan, w, to));
}

/** Is someone else at work on this tile, or asleep on it: it is theirs, and nobody takes it from them. */
export function heldBy(s: GameState, n: Node, me: Person): boolean {
  return s.people.some((q) => q !== me && same(endOf(q), n) && (q.task !== null || q.dozing));
}

const settled = (w: Walker): boolean => w.path.length === 0 && w.along === 0;

/**
 * How ready a person is to step aside: 2 with nothing to do, 1 at work that can be done from the next tile (a
 * part worked on from inside), 0 held where they are (a station's spot, asleep, outside).
 */
function gives(plan: Plan, p: Person): number {
  if (p.dozing || isOutside(plan, p.at)) return 0;
  const t = p.task;
  if (!t) return 2;
  return (t.kind === 'repair' || t.kind === 'maintain') && !t.out ? 1 : 0;
}

/**
 * Each step, before anyone walks: two at rest on one tile are parted. The readier of them steps to the nearest
 * free tile (the later in the list, if they are as ready as each other), their work going with them. A party come
 * aboard stands where it is; her people step round it.
 */
export function standStep(s: GameState, plan: Plan): void {
  const party = s.law.inspection?.party ?? [];
  for (let b = 0; b < s.people.length; b++) {
    const q = s.people[b]!;
    if (!settled(q)) continue;
    const gq = gives(plan, q);
    if (gq === 0) continue;
    let move = party.some((w) => settled(w) && same(w.at, q.at));
    for (let a = 0; a < s.people.length && !move; a++) {
      const p = s.people[a]!;
      if (a === b || !settled(p) || !same(p.at, q.at)) continue;
      const gp = gives(plan, p);
      // The readier steps aside; as ready as each other, the later in the list.
      move = gq > gp || (gq === gp && b > a);
    }
    if (!move) continue;
    const near = freeNear(s, plan, q.at, q);
    if (same(near, q.at) || !sendTo(plan, q, near)) continue;
    const t = q.task;
    if (t && (t.kind === 'repair' || t.kind === 'maintain')) {
      t.at = near;
      t.doing = false;
    }
  }
}
