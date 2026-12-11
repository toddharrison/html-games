// `@html-games/core/guard`: the checks a game's tests run over its own source, since the repo has no linter.
// Node only. Each check reads a file's text and returns what is wrong with it, as messages (none: it passes),
// so a test can `expect(problems).toEqual([])` and a failure names the file and the rule.
//
//   const pure = ['sim', 'content'].map((d) => join(src, d));
//   for (const file of pure.flatMap(sourceFiles)) {
//     const text = readFileSync(file, 'utf8');
//     expect(determinismProblems(text)).toEqual([]);
//     expect(importProblems(text, file, { dirs: pure, packages: ['@html-games/core'] })).toEqual([]);
//   }
//   for (const file of sourceFiles(join(src, 'render')))
//     expect(layerProblems(readFileSync(file, 'utf8'), file, ['sim', 'content', 'render'].map((d) => join(src, d)))).toEqual([]);
//
// The banned list is Deadhead's, the stricter of the two games'.

import { readdirSync, statSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';

/** Every `.ts` file under `dir`, sorted; none if the folder doesn't exist. */
export function sourceFiles(dir: string): string[] {
  if (!statSync(dir, { throwIfNoEntry: false })?.isDirectory()) return [];
  return readdirSync(dir)
    .sort()
    .flatMap((name) => {
      const p = join(dir, name);
      return statSync(p).isDirectory() ? sourceFiles(p) : p.endsWith('.ts') ? [p] : [];
    });
}

/**
 * The code with comments and quoted strings blanked, so prose and text may mention what code may not use.
 * Template strings are left alone: their `${...}` parts are code.
 */
export function codeOnly(text: string): string {
  return text
    .replace(/\/\*[\s\S]*?\*\//g, ' ')
    .replace(/\/\/.*$/gm, ' ')
    .replace(/'(?:\\.|[^'\\\n])*'|"(?:\\.|[^"\\\n])*"/g, "''");
}

/** What a pure folder may not use, and why. */
export const BANNED: readonly { re: RegExp; what: string }[] = [
  { re: /\bMath\.random\b/, what: 'Math.random (roll a named stream)' },
  {
    re: /\bMath\.(sin|cos|tan|asin|acos|atan|atan2|sinh|cosh|tanh|asinh|acosh|atanh|pow|exp|expm1|log|log2|log10|log1p|cbrt|hypot|sqrt|fround)\b/,
    what: 'an engine-dependent Math function (use integer maths or a table)',
  },
  { re: /\*\*/, what: 'the ** operator (engine-dependent, like Math.pow)' },
  { re: /\bDate\b/, what: 'Date (the sim has no clock but its tick)' },
  { re: /\bperformance\b/, what: 'performance' },
  {
    re: /\b(window|document|globalThis|localStorage|sessionStorage|indexedDB|navigator|requestAnimationFrame|setTimeout|setInterval|crypto|structuredClone)\b/,
    what: 'a browser API',
  },
  { re: /\bnew\s+(Set|Map|WeakMap|WeakSet)\b|\bclass\s+\w/, what: 'a class, Set, or Map (state is plain JSON; order never comes from a Set or Map)' },
];

/** What in this source breaks the determinism rules (comments and strings aside). */
export function determinismProblems(text: string): string[] {
  const code = codeOnly(text);
  return BANNED.filter((b) => b.re.test(code)).map((b) => `uses ${b.what}`);
}

/** Every module specifier a source imports: static, side-effect, dynamic, and `export ... from`. */
export function importsOf(text: string): string[] {
  const code = text.replace(/\/\*[\s\S]*?\*\//g, ' ').replace(/\/\/.*$/gm, ' ');
  const out: string[] = [];
  for (const m of code.matchAll(/\bfrom\s+['"]([^'"]+)['"]|\bimport\s*\(\s*['"]([^'"]+)['"]\s*\)|\bimport\s+['"]([^'"]+)['"]/g)) {
    out.push((m[1] ?? m[2] ?? m[3])!);
  }
  return out;
}

export interface ImportRule {
  /** Absolute folders a relative import may land in. */
  dirs: readonly string[];
  /** Package specifiers allowed as they are (`@html-games/core`); a subpath of one is not. */
  packages?: readonly string[];
}

/**
 * The import rule for a pure folder: relative imports carry `.ts` and land inside `rule.dirs`; a package import
 * is one of `rule.packages`, exactly. `file` is the source's absolute path.
 */
export function importProblems(text: string, file: string, rule: ImportRule): string[] {
  const out: string[] = [];
  for (const spec of importsOf(text)) {
    if (!spec.startsWith('.')) {
      if (!(rule.packages ?? []).includes(spec)) out.push(`imports the package ${spec}`);
      continue;
    }
    if (!spec.endsWith('.ts')) out.push(`imports ${spec} without the .ts extension`);
    if (!inside(resolve(dirname(file), spec), rule.dirs)) out.push(`imports ${spec}, outside what it may import`);
  }
  return out;
}

/**
 * The layer rule: every relative import lands inside one of `may` (absolute folders). Stylesheets are left alone;
 * package imports are not this rule's business.
 */
export function layerProblems(text: string, file: string, may: readonly string[]): string[] {
  const out: string[] = [];
  for (const spec of importsOf(text)) {
    if (!spec.startsWith('.') || spec.endsWith('.css')) continue;
    if (!inside(resolve(dirname(file), spec), may)) out.push(`imports ${spec}`);
  }
  return out;
}

function inside(target: string, dirs: readonly string[]): boolean {
  return dirs.some((d) => target.startsWith(d.endsWith('/') ? d : `${d}/`));
}
