// The determinism guard (SPEC 13.3) and the layers (SPEC 13.2), through `@html-games/core/guard`. The repo has no
// linter: this enforces the rules that keep the sim the same on every machine and the layers apart.

import { readFileSync } from 'node:fs';
import { join, relative, resolve } from 'node:path';
import { determinismProblems, importProblems, layerProblems, sourceFiles } from '@html-games/core/guard';
import { describe, expect, it } from 'vitest';

const src = resolve(import.meta.dirname, '../src');
const dir = (d: string) => join(src, d);

describe('determinism guard (SPEC 13.3)', () => {
  const files = [...sourceFiles(dir('sim')), ...sourceFiles(dir('content'))];

  it('finds the pure source files', () => {
    expect(files.length).toBeGreaterThan(5);
  });

  for (const file of files) {
    const name = relative(src, file);
    const text = readFileSync(file, 'utf8');
    it(`${name} uses nothing non-deterministic`, () => {
      expect(determinismProblems(text)).toEqual([]);
    });
    // content/ imports only content/; sim/ imports sim/ and content/; both may import the packages' root entries.
    const dirs = file.startsWith(dir('content') + '/') ? [dir('content')] : [dir('sim'), dir('content')];
    it(`${name} imports only what its layer may`, () => {
      expect(importProblems(text, file, { dirs, packages: ['@html-games/core', '@html-games/faces', '@html-games/light'] })).toEqual([]);
    });
  }
});

describe('layers (SPEC 13.2)', () => {
  const rules: [string, string[]][] = [
    ['render', ['sim', 'content', 'render']],
    ['ui', ['sim', 'content', 'render', 'ui']],
    ['tools', ['sim', 'content', 'tools']],
  ];
  for (const [layer, may] of rules) {
    for (const file of sourceFiles(dir(layer))) {
      it(`${relative(src, file)} imports only from ${may.join(', ')}`, () => {
        expect(layerProblems(readFileSync(file, 'utf8'), file, may.map(dir))).toEqual([]);
      });
    }
  }
});
