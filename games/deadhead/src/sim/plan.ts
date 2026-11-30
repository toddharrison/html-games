// The checks a deck plan must pass (SPEC 8.12), as pure functions: the tests run them over every ship, and
// the ship builder shows them live on the plan. Each problem is a rule, a tile, and slots for its line
// (`check.<rule>` in the text table).

import type { ComponentId } from '../content/ships/format.ts';
import { canStand, fixtureCells, index, inside, isFloor, isHull, nodeAt, spots, tileAt, type Plan, type Problem, type TileKind } from './deck.ts';
import { findPath, reachable } from './path.ts';

const AROUND: [number, number][] = [
  [0, -1],
  [1, 0],
  [0, 1],
  [-1, 0],
  [1, -1],
  [1, 1],
  [-1, 1],
  [-1, -1],
];

/** Outside the hull, as far as the inside is concerned: nothing, superstructure, or the roof below. */
function outside(t: TileKind): boolean {
  return t === 'void' || t === 'super';
}

/** Every problem with a plan: what compiling found, then each rule. `components` are those it must carry. */
export function checkPlan(plan: Plan, components: readonly ComponentId[]): Problem[] {
  const out: Problem[] = [...plan.problems];
  const per = plan.w * plan.h;
  const push = (rule: string, i: number, slots?: Problem['slots']) => {
    const n = nodeAt(plan, i);
    out.push(slots ? { rule, ...n, slots } : { rule, ...n });
  };

  // The hull is sealed: nothing walkable or open touches the outside, even across a corner. (A fixture that
  // blocks can stand in the hull's line, as the drive passes through the aft bulkhead.)
  for (let i = 0; i < plan.tiles.length; i++) {
    const t = plan.tiles[i]!;
    if (!(plan.walkable[i] || t === 'open')) continue;
    const n = nodeAt(plan, i);
    if (AROUND.some(([dx, dy]) => outside(tileAt(plan, { deck: n.deck, x: n.x + dx, y: n.y + dy })))) push('unsealed', i);
  }

  // Ladders and lifts meet the same tile on a deck above or below.
  for (let i = 0; i < plan.tiles.length; i++) {
    const t = plan.tiles[i]!;
    if (t !== 'ladder' && t !== 'lift') continue;
    const n = nodeAt(plan, i);
    const meets = [-1, 1].some((dd) => tileAt(plan, { ...n, deck: n.deck + dd }) === t);
    if (!meets) push('ladderUnmet', i, { tile: t === 'ladder' ? '@check.ladder' : '@check.lift' });
  }

  // Fixtures: inside ones on floor, outside ones outside; ids unique. An outside fixture is held by the hull,
  // superstructure, or the roof, or by another outside fixture that is (a thruster on a wingtip).
  const ids: Record<string, number> = {};
  const held: boolean[] = plan.fixtures.map(() => false);
  const cellsOf = plan.fixtures.map((f) => fixtureCells(f).filter((c) => inside(plan, { deck: f.deck, x: c.x, y: c.y })));
  plan.fixtures.forEach((f, fi) => {
    ids[f.id] = (ids[f.id] ?? 0) + 1;
    for (const c of cellsOf[fi]!) {
      const i = index(plan, { deck: f.deck, x: c.x, y: c.y });
      const t = plan.tiles[i]!;
      if (!f.external && !isFloor(t)) push('fixtureOnWall', i, { fixture: f.id, tile: `@tile.${t}` });
      if (f.external && !outside(t)) push('externalInside', i, { fixture: f.id });
    }
    held[fi] = cellsOf[fi]!.some((c) =>
      [[0, 0] as [number, number], ...AROUND].some(([dx, dy]) => {
        const m = { deck: f.deck, x: c.x + dx, y: c.y + dy };
        if (!inside(plan, m)) return false;
        const j = index(plan, m);
        return plan.roof[j] || plan.tiles[j] === 'super' || (isHull(plan.tiles[j]!) && !(dx === 0 && dy === 0));
      }),
    );
  });
  for (let changed = true; changed; ) {
    changed = false;
    plan.fixtures.forEach((f, fi) => {
      if (held[fi] || !f.external) return;
      const touches = cellsOf[fi]!.some((c) =>
        AROUND.some(([dx, dy]) => {
          const m = { deck: f.deck, x: c.x + dx, y: c.y + dy };
          if (!inside(plan, m)) return false;
          const other = plan.fixtureOn[index(plan, m)]!;
          return other >= 0 && other !== fi && held[other] === true && plan.fixtures[other]!.external === true;
        }),
      );
      if (touches) held[fi] = changed = true;
    });
  }
  plan.fixtures.forEach((f, fi) => {
    const first = cellsOf[fi]![0];
    if (f.external && first && !held[fi]) push('externalLoose', index(plan, { deck: f.deck, x: first.x, y: first.y }), { fixture: f.id });
  });
  for (const f of plan.fixtures) {
    if (ids[f.id]! > 1) push('idTwice', index(plan, { deck: f.deck, x: Math.max(0, f.x), y: Math.max(0, f.y) }), { fixture: f.id });
    ids[f.id] = 0;
  }

  // Superstructure is joined to the hull or the roof, through other superstructure.
  const seen = new Array<boolean>(plan.tiles.length).fill(false);
  for (let i = 0; i < plan.tiles.length; i++) {
    if (plan.tiles[i] !== 'super' || seen[i]) continue;
    const group: number[] = [i];
    seen[i] = true;
    let joined = false;
    for (let k = 0; k < group.length; k++) {
      const n = nodeAt(plan, group[k]!);
      for (const [dx, dy] of AROUND) {
        const m = { deck: n.deck, x: n.x + dx, y: n.y + dy };
        if (!inside(plan, m)) continue;
        const j = index(plan, m);
        const t = plan.tiles[j]!;
        if (plan.roof[j] || plan.roof[group[k]!] || (isHull(t) && t !== 'super')) joined = true;
        if (t === 'super' && !seen[j] && dx * dy === 0) {
          seen[j] = true;
          group.push(j);
        }
      }
      // Over the next deck's hull, a strut stands on the roof.
      if (n.deck + 1 < plan.decks && isHull(plan.tiles[group[k]! + per]!)) joined = true;
    }
    if (!joined) push('superLoose', i);
  }

  // The start stands; every walkable tile and every inside use spot can be reached from it.
  const start = plan.start;
  if (!canStand(plan, start)) {
    out.push({ rule: 'startBad', ...start });
  } else {
    const can = reachable(plan, start);
    for (let i = 0; i < plan.tiles.length; i++) if (plan.walkable[i] && !can[i]) push('unreachable', i);
    for (const f of plan.fixtures) {
      if (f.external) continue;
      for (const s of spots(f)) {
        if (!inside(plan, s)) {
          out.push({ rule: 'useOff', deck: s.deck, x: Math.max(0, s.x), y: Math.max(0, s.y), slots: { fixture: f.id } });
          continue;
        }
        const i = index(plan, s);
        if (!plan.walkable[i] && !plan.useOnly[i]) push('useBlocked', i, { fixture: f.id });
        else if (!can[i] && !findPath(plan, start, s)) push('useUnreached', i, { fixture: f.id });
      }
    }
  }

  // Every component it carries has its fixtures.
  for (const c of components) {
    if (!plan.fixtures.some((f) => f.component === c)) out.push({ rule: 'componentMissing', deck: 0, x: plan.start.x, y: plan.start.y, slots: { component: `@component.${c}` } });
  }
  return out;
}
