// The determinism guard (SPEC 17.3). The repo has no linter, so this test enforces the rules that keep the
// sim the same on every machine: no clock, no Math.random, no engine-dependent maths, no browser API, and
// no imports from outside sim/ and content/.

import { readFileSync, readdirSync, statSync } from 'node:fs';
import { dirname, join, relative, resolve } from 'node:path';
import { describe, expect, it } from 'vitest';

const src = resolve(import.meta.dirname, '../src');
const PURE = ['sim', 'content'].map((d) => join(src, d));

function files(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const p = join(dir, name);
    return statSync(p).isDirectory() ? files(p) : p.endsWith('.ts') ? [p] : [];
  });
}

/**
 * The code with comments and quoted strings blanked, so prose can mention what code may not use.
 * Template strings are left alone: their `${...}` parts are code.
 */
function codeOnly(text: string): string {
  return text
    .replace(/\/\*[\s\S]*?\*\//g, ' ')
    .replace(/\/\/.*$/gm, ' ')
    .replace(/'(?:\\.|[^'\\\n])*'|"(?:\\.|[^"\\\n])*"/g, "''");
}

const BANNED: [RegExp, string][] = [
  [/\bMath\.random\b/, 'Math.random (use a stream from sim/rng.ts)'],
  [
    /\bMath\.(sin|cos|tan|asin|acos|atan|atan2|sinh|cosh|tanh|asinh|acosh|atanh|pow|exp|expm1|log|log2|log10|log1p|cbrt|hypot|sqrt|fround)\b/,
    'an engine-dependent Math function (use integer maths or a table in sim/math.ts)',
  ],
  [/\*\*/, 'the ** operator (engine-dependent, like Math.pow)'],
  [/\bDate\b/, 'Date (the sim has no clock but its step)'],
  [/\bperformance\b/, 'performance'],
  [
    /\b(window|document|globalThis|localStorage|sessionStorage|indexedDB|navigator|requestAnimationFrame|setTimeout|setInterval|crypto|structuredClone)\b/,
    'a browser API',
  ],
  [/\bnew\s+(Set|Map|WeakMap|WeakSet)\b|\bclass\s+\w/, 'a class, Set, or Map (state is plain JSON; order must never come from a Set or Map)'],
];

describe('determinism guard (SPEC 17.3)', () => {
  const all = PURE.flatMap(files);

  it('finds the pure source files', () => {
    expect(all.length).toBeGreaterThan(3);
  });

  for (const file of all) {
    const name = relative(src, file);
    it(`${name} uses nothing non-deterministic`, () => {
      const code = codeOnly(readFileSync(file, 'utf8'));
      for (const [re, what] of BANNED) {
        expect(re.test(code), `${name} uses ${what}`).toBe(false);
      }
    });

    it(`${name} imports only from sim/ and content/ (content/ from content/ alone)`, () => {
      const text = readFileSync(file, 'utf8');
      const allowed = file.startsWith(join(src, 'content') + '/') ? [join(src, 'content')] : PURE;
      for (const m of text.matchAll(/\bfrom\s+'([^']+)'|\bimport\s*\(\s*'([^']+)'\s*\)|\bimport\s+'([^']+)'/g)) {
        const spec = m[1] ?? m[2] ?? m[3]!;
        expect(spec.startsWith('.'), `${name} imports the package ${spec}`).toBe(true);
        expect(spec.endsWith('.ts'), `${name} imports ${spec} without the .ts extension`).toBe(true);
        const target = resolve(dirname(file), spec);
        expect(
          allowed.some((d) => target.startsWith(d + '/')),
          `${name} imports ${spec}, outside what its layer may import (SPEC 17.2)`,
        ).toBe(true);
      }
    });
  }

  it('catches a violation, and ignores prose', () => {
    const bad = codeOnly("const x = Math.random(); // Math.random is fine in a comment\nconst y = 'Date';");
    expect(BANNED[0]![0].test(bad)).toBe(true);
    expect(BANNED[3]![0].test(bad)).toBe(false);
    expect(BANNED[0]![0].test(codeOnly('const s = `${Math.random()}`;'))).toBe(true);
    expect(BANNED[2]![0].test(codeOnly('const p = 2 ** 3;'))).toBe(true);
    expect(BANNED[1]![0].test(codeOnly('const r = Math.sqrt(2);'))).toBe(true);
    expect(BANNED[6]![0].test(codeOnly('const seen = new Set();'))).toBe(true);
  });
});

describe('layers (SPEC 17.2)', () => {
  const layer = (d: string) => (statSync(join(src, d), { throwIfNoEntry: false }) ? files(join(src, d)) : []);
  const rules: [string, string[]][] = [
    ['render', ['sim', 'content', 'render']],
    ['ui', ['sim', 'content', 'render', 'ui']],
    ['tools', ['sim', 'content', 'tools']],
  ];
  it('has the six layer folders', () => {
    for (const d of ['sim', 'content', 'render', 'ui', 'platform', 'tools']) {
      expect(statSync(join(src, d), { throwIfNoEntry: false })?.isDirectory(), `src/${d}/`).toBe(true);
    }
  });
  for (const [d, may] of rules) {
    for (const file of layer(d)) {
      const name = relative(src, file);
      it(`${name} imports only from ${may.join(', ')}`, () => {
        const text = readFileSync(file, 'utf8');
        for (const m of text.matchAll(/\bfrom\s+'(\.[^']+)'|\bimport\s+'(\.[^']+)'/g)) {
          const spec = m[1] ?? m[2]!;
          const target = resolve(dirname(file), spec);
          if (target.endsWith('.css')) continue;
          expect(
            may.some((l) => target.startsWith(join(src, l) + '/')),
            `${name} imports ${spec}`,
          ).toBe(true);
        }
      });
    }
  }
});
