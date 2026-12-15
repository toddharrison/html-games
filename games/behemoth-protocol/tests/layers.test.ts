// The layers (SPEC §2, §12; CLAUDE.md "Tech stack and architecture rules"), checked over the source
// with `@html-games/core/guard`: the repo has no linter, so this is what keeps the sim free of
// Phaser and the browser, and each folder importing only what it may.

import { readFileSync } from 'node:fs';
import { dirname, join, relative, resolve } from 'node:path';
import { codeOnly, importsOf, sourceFiles } from '@html-games/core/guard';
import { describe, expect, it } from 'vitest';

const src = resolve(import.meta.dirname, '../src');

/**
 * What each folder may import from, beside itself: folders of `src/`, and single files (no
 * extension) where one file is all it may reach. `packages`: whether it may import a package at all.
 * The sim and the content tables are pure; the save reads and writes them; what shows or hears a
 * battle (render, input, audio) reads the sim and never the scenes that run it.
 */
const LAYERS: Record<string, { may: string[]; packages: boolean }> = {
  content: { may: [], packages: false },
  sim: { may: ['content'], packages: false },
  save: { may: ['sim', 'content'], packages: true },
  audio: { may: ['sim', 'content', 'save', 'config', 'viewTransform'], packages: true },
  input: { may: ['sim', 'content', 'config', 'viewTransform'], packages: true },
  render: { may: ['sim', 'content', 'config', 'viewTransform', 'input/gamepad'], packages: true },
};

/** What a pure folder's code may not name: the sim has no clock but its step, and no dice but its seeded `Rng`. */
const BANNED: [RegExp, string][] = [
  [/\bMath\.random\b/, 'Math.random'],
  [/\bDate\b/, 'Date'],
  [/\bperformance\b/, 'performance'],
  [/\b(window|document|localStorage|sessionStorage|navigator|requestAnimationFrame|setTimeout|setInterval)\b/, 'a browser API'],
];

describe('layers', () => {
  for (const [layer, rule] of Object.entries(LAYERS)) {
    const files = sourceFiles(join(src, layer));
    it(`${layer}/ has source files`, () => {
      expect(files.length).toBeGreaterThan(0);
    });
    const allowed = [layer, ...rule.may].map((p) => join(src, p));
    it(`${layer}/ imports only from ${[layer, ...rule.may].join(', ')}${rule.packages ? '' : ', and no package'}`, () => {
      const problems: string[] = [];
      for (const file of files) {
        for (const spec of importsOf(readFileSync(file, 'utf8'))) {
          if (!spec.startsWith('.')) {
            if (!rule.packages) problems.push(`${relative(src, file)} imports the package ${spec}`);
            continue;
          }
          const target = resolve(dirname(file), spec).replace(/\.ts$/, '');
          if (!allowed.some((a) => target === a || target.startsWith(`${a}/`))) problems.push(`${relative(src, file)} imports ${spec}`);
        }
      }
      expect(problems).toEqual([]);
    });
  }

  it('sim/ and content/ use no clock, no browser, and no dice but the seeded Rng', () => {
    const problems: string[] = [];
    for (const file of [...sourceFiles(join(src, 'sim')), ...sourceFiles(join(src, 'content'))]) {
      const code = codeOnly(readFileSync(file, 'utf8'));
      for (const [re, what] of BANNED) if (re.test(code)) problems.push(`${relative(src, file)} uses ${what}`);
    }
    expect(problems).toEqual([]);
  });
});
