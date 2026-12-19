// A person from a roll: a recipe picked out of a game's parts by the fit rule (`fit.ts`). A person is only ever
// picked from parts that fit their build, never with two that don't go together, and only in colours that have every
// step their parts are painted in; the build's measures inside their `pick` ranges. Whole numbers, on a stream the
// caller hands over.

import { chance, nextRange, pick, type RngState } from '@html-games/core';
import { apart, fits } from './fit.ts';
import type { FaceSet, Part, Recipe } from './parts.ts';

/** Of `ramps` (ids of `colour`'s), those with every step `part` is painted in. */
function rampsFor(set: FaceSet, part: Part, colour: string, ramps: readonly string[]): string[] {
  const steps: string[] = [];
  for (const pieces of [part.shape ?? [], ...Object.values(part.shows ?? {})]) {
    for (const piece of pieces) {
      for (const row of piece.rows) {
        for (const c of row) {
          const ink = part.inks?.[c] ?? set.inks[c];
          if (ink?.ramp === colour && ink.step !== undefined && !steps.includes(ink.step)) steps.push(ink.step);
          if (ink?.toward?.ramp === colour && !steps.includes(ink.toward.step)) steps.push(ink.toward.step);
        }
      }
    }
  }
  return ramps.filter((id) => steps.every((s) => set.ramps[colour]![id]![s]));
}

/**
 * A person picked from `set` on `r`. A build; then, kind by kind in the set's order, one of the parts that fit it,
 * when any does (or none, as often as the set's `without` says for that kind); the marks their parts need, and each other mark that fits with odds `mark` (`[n, d]`: n in d);
 * then a ramp for each colour; last, each of the build's measures within its `pick` (0 without one) and within
 * what each part taken keeps it to (`within`), and the recipe has `measures` only when its build has some. A part or mark is passed over when no ramp of some colour would be
 * left with every step it and the parts already picked are painted in, or when it, or a mark it needs, never goes
 * with something already taken. The same stream, the same person.
 */
export function pickPerson(set: FaceSet, r: RngState, mark: readonly [number, number]): Recipe {
  const [first, ...others] = set.kinds;
  const build = pick(r, Object.keys(set.parts[first!]!));
  const recipe: Recipe = { parts: { [first!]: build }, marks: [], colours: {} };
  let open: Record<string, string[]> = Object.fromEntries(Object.entries(set.ramps).map(([colour, ramps]) => [colour, Object.keys(ramps)]));
  /** The ramps left with `part` on, or nothing when some colour would have none. */
  const left = (part: Part) => {
    const next = Object.fromEntries(Object.entries(open).map(([colour, ramps]) => [colour, rampsFor(set, part, colour, ramps)]));
    return Object.values(next).every((ramps) => ramps.length) ? next : undefined;
  };
  open = left(set.parts[first!]![build]!) ?? open;
  const needed = [...(set.parts[first!]![build]!.needs ?? [])];
  /** Whether `id` of `kind`, and every mark it needs, goes with all that is taken so far, the marks needed among it. */
  const goes = (kind: string, id: string) => {
    const taken = [...Object.entries(recipe.parts), ...[...needed, ...recipe.marks].map((m) => [set.marks, m] as const)];
    return [[kind, id] as const, ...(set.parts[kind]![id]!.needs ?? []).map((m) => [set.marks, m] as const)].every((a) => taken.every((b) => !apart(set, a, b)));
  };
  for (const kind of others) {
    if (kind === set.marks) continue;
    const able = Object.keys(set.parts[kind] ?? {}).filter((id) => fits(set, kind, id, build) && left(set.parts[kind]![id]!) && goes(kind, id));
    if (!able.length) continue;
    // A kind a face is whole without is left out this often (rolled only for such a kind).
    const bare = set.without?.[kind];
    if (bare && chance(r, bare[0], bare[1])) continue;
    const id = pick(r, able);
    recipe.parts[kind] = id;
    open = left(set.parts[kind]![id]!)!;
    needed.push(...(set.parts[kind]![id]!.needs ?? []));
  }
  for (const [id, part] of Object.entries(set.parts[set.marks] ?? {})) {
    const must = needed.includes(id);
    if (!must && !(fits(set, set.marks, id, build) && left(part) && goes(set.marks, id) && chance(r, mark[0], mark[1]))) continue;
    recipe.marks.push(id);
    open = left(part) ?? open;
  }
  for (const [colour, ramps] of Object.entries(open)) recipe.colours[colour] = pick(r, ramps);
  const measures = Object.entries(set.parts[first!]![build]!.measures ?? {});
  // Each measure within its pick, and within what every part and mark taken keeps it to (nought, when those leave nothing).
  const taken = [...Object.entries(recipe.parts), ...recipe.marks.map((m) => [set.marks, m] as const)].map(([kind, id]) => set.parts[kind]![id]!);
  const span = (name: string, [least, most]: readonly [number, number]) => {
    for (const part of taken) {
      const within = part.within?.[name];
      if (within) [least, most] = [Math.max(least, within[0]), Math.min(most, within[1])];
    }
    return least <= most ? nextRange(r, least, most) : 0;
  };
  if (measures.length) recipe.measures = Object.fromEntries(measures.map(([name, m]) => [name, m.pick ? span(name, m.pick) : 0]));
  return recipe;
}
