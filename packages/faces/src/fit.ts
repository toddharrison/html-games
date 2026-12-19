// The fit rule, the game's data held here: which part may go on which build (by the builds a part lists, or by the
// seams it fits), which parts never go together, and how far a build lets a measure go. `refused` says in words what
// the rule refuses in a recipe. It isn't the wholeness check (`Head.faults`): a refused face is still drawn.

import type { FaceSet, Recipe } from './parts.ts';

/**
 * Whether the fit rule lets `id` of `kind` go on `build`: a build fits itself; any other part fits the builds its
 * `fits` lists, and a build with one of the values its `fitsSeams` lists on every seam it names.
 */
export function fits(set: FaceSet, kind: string, id: string, build: string): boolean {
  if (kind === set.kinds[0]) return id === build;
  const part = set.parts[kind]?.[id];
  if (!part) return false;
  if (part.fits?.includes(build)) return true;
  const seams = set.parts[set.kinds[0]!]?.[build]?.seams;
  return !!part.fitsSeams && Object.entries(part.fitsSeams).every(([seam, values]) => seams?.[seam] !== undefined && values.includes(seams[seam]));
}

/** Whether two parts (each a kind and an id) never go on one face: either one's saying so is enough. */
export function apart(set: FaceSet, [kindA, idA]: readonly [string, string], [kindB, idB]: readonly [string, string]): boolean {
  return !!set.parts[kindA]?.[idA]?.notWith?.[kindB]?.includes(idB) || !!set.parts[kindB]?.[idB]?.notWith?.[kindA]?.includes(idA);
}

/**
 * What the fit rule refuses in `recipe`, each in a few plain words: a part or mark its build doesn't fit, two that
 * never go together, a measure outside its build's range or outside what a part on the face keeps it `within`. Empty when the rule allows all of it. A part, a build, or a
 * measure that isn't there, or a measure that isn't a whole number, is a fault (`headOf`), not a refusal: passed over.
 */
export function refused(set: FaceSet, recipe: Recipe): string[] {
  const [first, ...others] = set.kinds;
  const buildId = recipe.parts[first!] ?? '';
  const build = set.parts[first!]?.[buildId];
  const on: [string, string][] = build ? [[first!, buildId]] : [];
  for (const kind of others) {
    const ids = kind === set.marks ? recipe.marks : recipe.parts[kind] === undefined ? [] : [recipe.parts[kind]!];
    for (const id of ids) if (set.parts[kind]?.[id]) on.push([kind, id]);
  }
  const words: string[] = [];
  if (build) {
    for (const [kind, id] of on.slice(1)) {
      if (fits(set, kind, id, buildId)) continue;
      const part = set.parts[kind]![id]!;
      const why: string[] = [];
      if (part.fits?.length) why.push(`${id} fits ${part.fits.join(' or ')}`);
      for (const [seam, values] of Object.entries(part.fitsSeams ?? {})) {
        const value = build.seams?.[seam];
        if (value === undefined) why.push(`${id} fits ${seam} ${values.join(' or ')}, ${buildId} names no ${seam}`);
        else if (!values.includes(value)) why.push(`${id} fits ${seam} ${values.join(' or ')}, ${buildId}'s ${seam} is ${value}`);
      }
      words.push(`${kind} ${id} doesn't fit ${buildId}: ${why.length ? why.join('; ') : `${id} names nothing it fits`}`);
    }
  }
  on.forEach((a, i) => {
    for (const b of on.slice(i + 1)) if (apart(set, a, b)) words.push(`${a[0]} ${a[1]} doesn't go with ${b[0]} ${b[1]}`);
  });
  for (const [name, v] of Object.entries(recipe.measures ?? {})) {
    const range = build?.measures?.[name]?.range;
    if (range && Number.isInteger(v) && (v < range[0] || v > range[1])) words.push(`${name}: ${v} is outside ${buildId}'s ${range[0]} to ${range[1]}`);
  }
  // A measure of the build's past what a part on the face keeps it within (a measure not set is at 0).
  for (const [kind, id] of on.slice(1)) {
    for (const [name, [least, most]] of Object.entries(set.parts[kind]![id]!.within ?? {})) {
      if (!build?.measures?.[name]) continue;
      const v = recipe.measures?.[name] ?? 0;
      if (Number.isInteger(v) && (v < least || v > most)) words.push(`${name}: ${v} is outside ${kind} ${id}'s ${least} to ${most}`);
    }
  }
  return words;
}
