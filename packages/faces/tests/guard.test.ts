// The rule of the package's folders: every `.ts` file directly in `src/` is the root entry, held to the determinism
// rules (`@html-games/core/guard`) and importing only its neighbours in `src/` and the root entry of
// `@html-games/core`; any other entry is a folder under `src/`.

import { readdirSync, readFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { determinismProblems, importProblems, importsOf } from '@html-games/core/guard';
import { describe, expect, it } from 'vitest';

const root = resolve(import.meta.dirname, '..');
const src = join(root, 'src');

describe('the root entry', () => {
  const files = readdirSync(src).filter((f) => f.endsWith('.ts'));

  it('is every file directly in src/, index.ts among them', () => {
    expect(files).toContain('index.ts');
  });

  for (const f of files) {
    it(`${f} passes the determinism and import rules`, () => {
      const file = join(src, f);
      const text = readFileSync(file, 'utf8');
      expect(determinismProblems(text)).toEqual([]);
      expect(importProblems(text, file, { dirs: [src], packages: ['@html-games/core'] })).toEqual([]);
      // Its neighbours only, never a file in another entry's folder.
      const deeper = importsOf(text).filter((s) => s.startsWith('.') && dirname(resolve(src, s)) !== src);
      expect(deeper).toEqual([]);
    });
  }
});

describe('the entries', () => {
  it('are the root, and otherwise each a folder under src/', () => {
    const { exports } = JSON.parse(readFileSync(join(root, 'package.json'), 'utf8')) as { exports: Record<string, string> };
    expect(exports['.']).toBe('./src/index.ts');
    for (const [name, path] of Object.entries(exports)) if (name !== '.') expect(path, name).toMatch(/^\.\/src\/[^/]+\/index\.ts$/);
  });
});
