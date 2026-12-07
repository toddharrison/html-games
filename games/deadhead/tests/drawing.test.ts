// The pencil at the yard's drawing table (SPEC 8.12): steps drawn, undone, and redone, a stroke the yard won't
// draw refused whole, and what differs between her plan and the plan drawn.

import { describe, expect, it } from 'vitest';
import { REFIT } from '../src/content/refit.ts';
import { fixtureCells } from '../src/sim/deck.ts';
import { changed, draw, pencil, redo, rubOut, undo } from '../src/sim/drawing.ts';
import { newGame } from '../src/sim/newGame.ts';
import { planOf } from '../src/sim/plans.ts';
import { planRefit } from '../src/sim/refit.ts';
import type { GameState, RefitChange } from '../src/sim/state.ts';
import { goAshore, quietShip } from './helpers.ts';

const copy = <T>(v: T): T => JSON.parse(JSON.stringify(v)) as T;

/** A Dray ashore at a yard. */
function atYard(): GameState {
  const s = newGame('refit-1');
  s.ship.docked = s.sector.ports.find((p) => p.yard)!.place;
  goAshore(s);
  return quietShip(s);
}

/** A bulkhead put up across the mess. */
const WALL: RefitChange = { k: 'tile', deck: 0, x: 12, y: 13, to: 'wall' };
/** The cabin's outer bulkhead: the hull's skin. */
const SKIN: RefitChange = { k: 'tile', deck: 0, x: 5, y: 7, to: 'floor' };
const LOCKER: RefitChange = { k: 'add', kind: 'locker', deck: 0, x: 14, y: 4 };

describe('the pencil at the drawing table (SPEC 8.12)', () => {
  it('a step is drawn, undone, and redone', () => {
    const s = atYard();
    const p0 = pencil();
    const { pencil: p1, refused } = draw(p0, s, [WALL]);
    expect(refused).toBeNull();
    expect(p1).toEqual({ now: [WALL], past: [[]], future: [] });
    expect(p0).toEqual(pencil());
    const p2 = undo(p1);
    expect(p2).toEqual({ now: [], past: [], future: [[WALL]] });
    expect(undo(p2)).toBe(p2);
    const p3 = redo(p2);
    expect(p3).toEqual(p1);
    expect(redo(p3)).toBe(p3);
    // A step drawn after an undo clears what could be redone.
    expect(draw(p2, s, [LOCKER]).pencil).toEqual({ now: [LOCKER], past: [[]], future: [] });
  });

  it('a step the yard won\'t draw is refused whole with its reason, and the pencil is as it was', () => {
    const s = atYard();
    const before = copy(s);
    const p = draw(pencil(), s, [LOCKER]).pencil;
    const skin = draw(p, s, [SKIN]);
    expect(skin.pencil).toBe(p);
    expect(skin.refused).toMatchObject({ rule: 'refit.skin', deck: 0, x: 5, y: 7 });
    // One good tile and one of the skin: neither is drawn.
    const both = draw(p, s, [WALL, SKIN]);
    expect(both.pencil).toBe(p);
    expect(both.refused?.rule).toBe('refit.skin');
    expect(p.now).toEqual([LOCKER]);
    expect(s).toEqual(before);
  });

  it('a step that changes nothing on the drawing leaves no step', () => {
    const s = atYard();
    const p = draw(pencil(), s, [WALL]).pencil;
    // Floor pencilled on the mess's floor: the same drawing.
    const floor = draw(p, s, [{ k: 'tile', deck: 0, x: 14, y: 14, to: 'floor' }]);
    expect(floor).toEqual({ pencil: p, refused: null });
    expect(floor.pencil).toBe(p);
    expect(draw(p, s, []).pencil).toBe(p);
    expect(draw(pencil(), s, []).refused).toBeNull();
  });

  it('the sheet is full at REFIT.most', () => {
    const s = atYard();
    const p = draw(pencil(new Array(REFIT.most - 1).fill(LOCKER)), s, [LOCKER]);
    expect(p.refused).toBeNull();
    expect(p.pencil.now).toHaveLength(REFIT.most);
    const full = draw(p.pencil, s, [LOCKER]);
    expect(full.pencil).toBe(p.pencil);
    expect(full.refused).toEqual({ rule: 'refit.most', ...planOf(s).start });
  });

  it('rubbing out is one step, and is undone', () => {
    const s = atYard();
    const empty = pencil();
    expect(rubOut(empty)).toBe(empty);
    const p = draw(draw(empty, s, [WALL]).pencil, s, [LOCKER]).pencil;
    const out = rubOut(p);
    expect(out).toEqual({ now: [], past: [[], [WALL], [WALL, LOCKER]], future: [] });
    expect(undo(out)).toEqual({ now: [WALL, LOCKER], past: [[], [WALL]], future: [[]] });
  });

  it('what changed: bulkheads, fittings moved, out, and new, rooms redrawn and new', () => {
    const s = atYard();
    const before = planOf(s);
    expect(changed(before, before)).toEqual({ tiles: [], fixtures: [], ghosts: [], rooms: [] });
    const after = planRefit(s, [
      // The bulkhead between the cabin and the corridor cut through.
      { k: 'tile', deck: 0, x: 10, y: 6, to: 'floor' },
      // The breakers across the bridge.
      { k: 'move', id: 'breakers', deck: 0, x: 14, y: 4 },
      { k: 'remove', id: 'bunkStar' },
      { k: 'add', kind: 'bunk', deck: 0, x: 14, y: 8 },
      { k: 'room', id: 'quarters', kind: 'hold', deck: 0, x: 13, y: 6, w: 6, h: 3 },
      { k: 'room', id: 'den', kind: 'cabin', deck: 0, x: 12, y: 12, w: 2, h: 2 },
    ]).plan;
    const c = changed(before, after);
    expect(c.tiles).toEqual([{ deck: 0, x: 10, y: 6 }]);
    const added = after.fixtures.find((f) => !before.fixtures.some((x) => x.id === f.id))!;
    expect(added.kind).toBe('bunk');
    expect(c.fixtures).toEqual(['breakers', added.id]);
    const ghosts = before.fixtures
      .filter((f) => f.id === 'breakers' || f.id === 'bunkStar')
      .map((f) => ({ id: f.id, deck: f.deck, cells: fixtureCells(f).map(({ x, y }) => ({ x, y })) }));
    expect(c.ghosts).toEqual(ghosts);
    expect(c.ghosts.map((g) => g.id).sort()).toEqual(['breakers', 'bunkStar']);
    expect(c.rooms).toEqual(['quarters', 'den']);
  });
});
