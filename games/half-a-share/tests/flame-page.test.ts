// A flame seen from above (SPEC 12.1, the user's call of 2026-12-17): the air each flame feels as it is drawn
// (render/bodies.ts `flamesAt`): none in still air held still, so it is drawn round; in a draught, the sim's strength
// the way the air runs there (render/air.ts `airWayAt`: straight along a straight gallery, turning smoothly); carried, the wind of its own carrying, behind the step; drawn on, toward the one drawing; a lantern's
// glass, none; set down, the draught's only. And the moths feeding on a held flame (`creatureAt`) sit clear of it,
// of its holder, and of the tongue the air draws it out into.

import { describe, expect, it } from 'vitest';
import { CAST_LOOK, FLAME_LOOK } from '../src/content/light.ts';
import { airWayAt } from '../src/render/air.ts';
import { creatureAt, flamesAt } from '../src/render/bodies.ts';
import type { FlameAt } from '../src/render/glow.ts';
import { addItem, type Body, inHand, type Item } from '../src/sim/body.ts';
import { addCreature, creatureOf } from '../src/sim/creatures.ts';
import { walkable } from '../src/sim/deep/level.ts';
import { newGame } from '../src/sim/newGame.ts';
import type { GameState } from '../src/sim/state.ts';

function start(): GameState {
  const s = newGame({ seed: '42', creatures: false });
  s.party.stage = 'start';
  s.party.halt = 100000;
  return s;
}

/** Put a body on a tile, standing there since before this turn. */
function put(b: Body, x: number, y: number): void {
  Object.assign(b, { x, y, px: x, py: y, moved: -1, stride: 1 });
}

/** The first walkable tile whose draught passes a test, with a walkable tile east of it. */
function tileWhere(s: GameState, want: (strength: number) => boolean): { x: number; y: number } {
  const l = s.level;
  for (let i = 0; i < l.kind.length; i++) if (walkable(l, i) && walkable(l, i + 1) && want(s.draught.strength[i]!)) return { x: i % l.w, y: Math.floor(i / l.w) };
  throw new Error('no such tile');
}

const torchOf = (s: GameState): Item => inHand(s, 0, 0)!;
const fireOf = (s: GameState, id: number, alpha = 1): FlameAt => flamesAt(s, alpha, 0, true).find((f) => f.id === id)!;
const near = (a: number, b: number) => expect(a).toBeCloseTo(b, 5);

describe('the air a flame feels', () => {
  it('held still in still air: none, so it is drawn round', () => {
    const s = start();
    const at = tileWhere(s, (k) => k === 0);
    put(s.bodies[0]!, at.x, at.y);
    const f = fireOf(s, torchOf(s).id);
    expect(f.air).toEqual({ x: 0, y: 0 });
    expect(f.wind).toEqual({ x: 0, y: 0 });
  });

  it('carried: the wind of its carrying, behind the step, while the step is under way; then none', () => {
    const s = start();
    const at = tileWhere(s, (k) => k === 0);
    const me = s.bodies[0]!;
    Object.assign(me, { x: at.x + 1, y: at.y, px: at.x, py: at.y, moved: s.turn - 1, stride: 1 });
    const mid = fireOf(s, torchOf(s).id, 0.5);
    near(mid.air.x, -FLAME_LOOK.trail);
    near(mid.air.y, 0);
    // The smoke and sparks go with the air itself, which is still.
    expect(mid.wind).toEqual({ x: 0, y: 0 });
    expect(fireOf(s, torchOf(s).id, 1).air).toEqual({ x: 0, y: 0 });
  });

  it("in a draught: the way the air runs where the flame is, at the sim's strength; set down, half of it and never the carrying", () => {
    const s = start();
    const at = tileWhere(s, (k) => k > 0);
    const me = s.bodies[0]!;
    put(me, at.x, at.y);
    const k = s.draught.strength[at.y * s.level.w + at.x]! / 100;
    const held = fireOf(s, torchOf(s).id);
    const way = airWayAt(s, held.x, held.y);
    near(held.air.x, way.x * k);
    near(held.air.y, way.y * k);
    expect(held.wind).toEqual(held.air);
    const down = addItem(s, 'torch', { on: 'floor', x: at.x, y: at.y }, false, true);
    Object.assign(me, { x: at.x + 1, px: at.x, moved: s.turn - 1 });
    const set = fireOf(s, down.id, 0.5);
    const there = airWayAt(s, at.x + 0.5, at.y + 0.5);
    near(set.air.x, there.x * k * 0.5);
    near(set.air.y, there.y * k * 0.5);
  });

  it('the air runs straight along a straight gallery toward the mouth, and turns smoothly from tile to tile, never back on itself', () => {
    const s = start();
    const l = s.level;
    // Seed 42's gallery runs straight east from the mouth, two tiles high, for its first five tiles.
    for (const y of [l.mouth.y, l.mouth.y + 1]) {
      for (let x = 0; x < 5; x++) {
        const w = airWayAt(s, x + 0.5, y + 0.5);
        expect(Math.abs(Math.atan2(w.y, w.x))).toBeGreaterThan(Math.PI - 0.05);
      }
    }
    // Everywhere the air moves: neighbours differ by less than a diagonal, and none points away from the mouth.
    const moves = (i: number) => walkable(l, i) && s.draught.strength[i]! > 0;
    for (let i = 0; i < l.kind.length; i++) {
      if (!moves(i)) continue;
      const x = i % l.w;
      const y = Math.floor(i / l.w);
      const w = airWayAt(s, x + 0.5, y + 0.5);
      for (const j of [i + 1, i + l.w]) {
        if (j >= l.kind.length || !moves(j)) continue;
        const v = airWayAt(s, (j % l.w) + 0.5, Math.floor(j / l.w) + 0.5);
        expect(Math.acos(Math.max(-1, Math.min(1, w.x * v.x + w.y * v.y)))).toBeLessThan(Math.PI / 4);
      }
    }
  });

  it("a lantern's glass keeps its flame round, carried in a draught", () => {
    const s = start();
    const at = tileWhere(s, (k) => k > 0);
    const me = s.bodies[0]!;
    Object.assign(me, { x: at.x + 1, y: at.y, px: at.x, py: at.y, moved: s.turn - 1, stride: 1 });
    const lantern = s.items.find((it) => it.kind === 'lantern' && it.at.on !== 'floor' && it.at.body === 0)!;
    lantern.at = { on: 'hand', body: 0, hand: 1 };
    lantern.lit = true;
    expect(fireOf(s, lantern.id, 0.5).air).toEqual({ x: 0, y: 0 });
  });

  it('drawn on, it leans toward the one drawing', () => {
    const s = start();
    const at = tileWhere(s, (k) => k === 0);
    put(s.bodies[0]!, at.x, at.y);
    put(s.bodies[3]!, at.x + 1, at.y);
    const torch = torchOf(s);
    s.cast.drawing = { by: 3, spell: 'spill', items: [torch.id], target: 0, at: s.turn, power: 6 };
    const f = fireOf(s, torch.id);
    const to = { x: at.x + 1.5 - f.x, y: at.y + 0.5 - f.y };
    const n = Math.hypot(to.x, to.y);
    near(f.air.x, (to.x / n) * CAST_LOOK.lean);
    near(f.air.y, (to.y / n) * CAST_LOOK.lean);
    expect(f.wind).toEqual({ x: 0, y: 0 });
  });
});

describe('moths on a held flame', () => {
  it('sit clear of the flame, its holder, and the tongue the air draws it into, whichever way the air goes', () => {
    const s = start();
    const at = tileWhere(s, (k) => k === 0);
    const me = s.bodies[0]!;
    put(me, at.x, at.y);
    const torch = torchOf(s);
    const moths = [0, 1, 2].map(() => addCreature(s, 'moth', at.x, at.y));
    for (const m of moths) creatureOf(s, m.id)!.on = torch.id;
    const base = fireOf(s, torch.id);
    for (let k = 0; k < 8; k++) {
      const a = (k * Math.PI) / 4;
      const fire: FlameAt = { ...base, air: { x: Math.cos(a), y: Math.sin(a) } };
      const holder = { x: at.x + 0.5, y: at.y + 0.5 };
      for (const m of moths) {
        const p = creatureAt(s, m, creatureOf(s, m.id)!, [fire], 1, 0, true);
        const off = { x: p.x - fire.x, y: p.y - fire.y };
        const d = Math.hypot(off.x, off.y);
        expect(d).toBeGreaterThan(0.4);
        // Not over the tongue: well away from straight downwind.
        expect((off.x * fire.air.x + off.y * fire.air.y) / d).toBeLessThan(0.5);
        // Further from the holder than the flame is.
        expect(Math.hypot(p.x - holder.x, p.y - holder.y)).toBeGreaterThan(Math.hypot(fire.x - holder.x, fire.y - holder.y));
      }
    }
  });
});
