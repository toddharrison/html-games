// The known guard (SPEC 18.6): the screens show only what is known. No code in render/ or ui/ names the deal
// (`laws`, or `genes` once splicing is built) or imports sim/laws.ts. Comments may speak of them; code, and the
// strings in it, may not.

import { readFileSync } from 'node:fs';
import { dirname, join, relative, resolve } from 'node:path';
import { importsOf, sourceFiles } from '@html-games/core/guard';
import { describe, expect, it } from 'vitest';

const src = resolve(import.meta.dirname, '../src');
const LAWS = join(src, 'sim/laws.ts');

/** The source with comments blanked; strings are kept, so `s['laws']` is caught too. */
function withoutComments(text: string): string {
  return text.replace(/\/\*[\s\S]*?\*\//g, ' ').replace(/\/\/.*$/gm, ' ');
}

describe('the known guard (SPEC 18.6)', () => {
  const files = [...sourceFiles(join(src, 'render')), ...sourceFiles(join(src, 'ui'))];

  it('finds the screens', () => {
    expect(files.length).toBeGreaterThan(5);
  });

  for (const file of files) {
    const name = relative(src, file);
    it(`${name} never reads the deal`, () => {
      const text = readFileSync(file, 'utf8');
      expect(withoutComments(text).match(/\b(laws|genes)\b/g) ?? [], `${name} names the deal`).toEqual([]);
      for (const spec of importsOf(text)) {
        expect(spec.startsWith('.') && resolve(dirname(file), spec) === LAWS, `${name} imports ${spec}`).toBe(false);
      }
    });
  }

  it('catches a read of the deal, and lets a comment speak of it', () => {
    expect(withoutComments('const d = s.laws.cores;')).toMatch(/\blaws\b/);
    expect(withoutComments("const d = s['genes'];")).toMatch(/\bgenes\b/);
    expect(withoutComments('// the laws are never read here\nconst x = 1;')).not.toMatch(/\blaws\b/);
  });
});
