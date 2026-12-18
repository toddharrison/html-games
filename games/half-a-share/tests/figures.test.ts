// Which bodies are drawn (SPEC 2.2, 12.1; M0 item 9's figures): the hireling always; anyone else only where the
// hireling can see them, lit and with no rock between, so neither the figure nor its shadow nor its rings give away a
// body in the dark or behind rock. A body mid-stride is drawn while either tile of its step is seen.

import { describe, expect, it } from 'vitest';
import { KINDS } from '../src/content/deep.ts';
import { SEE } from '../src/content/light.ts';
import { addItem, type Body, evenAttrs, makeBody } from '../src/sim/body.ts';
import { fieldOf, seen, sightOf } from '../src/sim/light.ts';
import { newGame } from '../src/sim/newGame.ts';
import type { GameState } from '../src/sim/state.ts';
import { shownBodies } from '../src/render/bodies.ts';

/** A run on seed 42 with bodies 1 to 3 in it (put in here until the sim places the party itself), and no creatures (fight-page.test.ts has theirs). */
function start(): GameState {
  const s = newGame({ seed: '42', creatures: false });
  for (let id = s.bodies.length; id <= 3; id++) s.bodies.push(makeBody(id, s.bodies[0]!.x, s.bodies[0]!.y, evenAttrs(5)));
  return s;
}

/** Put a body on a tile, standing there since before this turn. */
function put(b: Body, x: number, y: number): void {
  Object.assign(b, { x, y, px: x, py: y, moved: -1, stride: 1 });
}

/** The walkable tiles, by a test of the field and the hireling's sight. */
function tiles(s: GameState, want: (i: number, field: ReturnType<typeof fieldOf>, sight: Uint8Array) => boolean): { x: number; y: number }[] {
  const l = s.level;
  const field = fieldOf(s);
  const sight = sightOf(s, s.hireling.body);
  const out: { x: number; y: number }[] = [];
  for (let i = 0; i < l.kind.length; i++) if (KINDS[l.kind[i]!]!.walk && want(i, field, sight)) out.push({ x: i % l.w, y: Math.floor(i / l.w) });
  return out;
}

const ids = (s: GameState, alpha = 1) => shownBodies(s, fieldOf(s), sightOf(s, s.hireling.body), alpha).map((b) => b.id);

describe('which bodies are drawn', () => {
  it('a party body lit and in sight is drawn; one in the dark is not; the hireling always is', () => {
    const s = start();
    const me = s.bodies[0]!;
    // A tile only the hireling's torch lights.
    const lit = s.items.filter((it) => it.lit);
    for (const it of lit) it.lit = false;
    const bare = fieldOf(s);
    for (const it of lit) it.lit = true;
    const near = tiles(s, (i, f, v) => seen(f, v, i) && bare.total[i]! < SEE && i !== me.y * s.level.w + me.x);
    const dark = tiles(s, (i, f) => f.total[i]! === 0);
    expect(near.length).toBeGreaterThan(0);
    expect(dark.length).toBeGreaterThan(0);
    put(s.bodies[1]!, near[0]!.x, near[0]!.y);
    put(s.bodies[2]!, dark[0]!.x, dark[0]!.y);
    put(s.bodies[3]!, dark[dark.length - 1]!.x, dark[dark.length - 1]!.y);
    expect(ids(s)).toEqual([0, 1]);
    // The hireling in the dark, the torch put out: still drawn, and nobody else.
    for (const it of s.items) it.lit = false;
    expect(ids(s)).toEqual([0]);
  });

  it('a body lit by a flame set down, but behind rock from the hireling, is not drawn', () => {
    const s = start();
    const me = s.bodies[0]!;
    // The hireling's torch out; a torch burning on the floor far along the level.
    for (const it of s.items) it.lit = false;
    const far = tiles(s, () => true).reduce((a, b) => (b.x > a.x ? b : a));
    const before = fieldOf(s);
    addItem(s, 'torch', { on: 'floor', x: far.x, y: far.y }, false, true);
    const hidden = tiles(s, (i, f, v) => f.total[i]! >= SEE && before.total[i]! < SEE && v[i] === 0);
    expect(hidden.length, 'a lit tile behind rock').toBeGreaterThan(0);
    for (const id of [1, 2, 3]) put(s.bodies[id]!, hidden[0]!.x, hidden[0]!.y);
    expect(ids(s)).toEqual([me.id]);
    // Brought round into sight of the hireling, on a tile the floor's torch lights, they are.
    const open = tiles(s, (i, f, v) => seen(f, v, i));
    if (open.length > 0) {
      put(s.bodies[2]!, open[0]!.x, open[0]!.y);
      expect(ids(s)).toEqual([0, 2]);
    }
  });

  it('a body stepping out of the light is drawn until its step is done, and one stepping in from its start', () => {
    const s = start();
    const w = s.level.w;
    // A pair of side-by-side walkable tiles, the first seen and the second not.
    const field = fieldOf(s);
    const sight = sightOf(s, s.hireling.body);
    let pair: [number, number, number, number] | null = null;
    for (const t of tiles(s, (i, f, v) => seen(f, v, i))) {
      for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]] as const) {
        const j = (t.y + dy) * w + t.x + dx;
        if (!pair && KINDS[s.level.kind[j]!]!.walk && !seen(field, sight, j)) pair = [t.x, t.y, t.x + dx, t.y + dy];
      }
    }
    expect(pair, 'a lit tile beside an unseen one').not.toBeNull();
    const [ax, ay, bx, by] = pair!;
    const b = s.bodies[1]!;
    for (const id of [2, 3]) put(s.bodies[id]!, s.bodies[0]!.x, s.bodies[0]!.y);
    s.turn = 10;
    // Out: from the seen tile to the unseen one, taken this turn.
    Object.assign(b, { px: ax, py: ay, x: bx, y: by, moved: s.turn - 1, stride: 2 });
    expect(ids(s, 0.5)).toContain(1);
    s.turn += 2;
    expect(ids(s, 0)).not.toContain(1);
    // In: from the unseen tile to the seen one.
    Object.assign(b, { px: bx, py: by, x: ax, y: ay, moved: s.turn - 1, stride: 2 });
    expect(ids(s, 0)).toContain(1);
  });
});
