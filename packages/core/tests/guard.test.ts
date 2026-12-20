import { readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { codeOnly, determinismProblems, importProblems, importsOf, layerProblems, sourceFiles } from '../src/guard/index.ts';

const src = resolve(import.meta.dirname, '../src');

describe('the determinism scan', () => {
  it('catches each banned thing', () => {
    const cases = [
      'const x = Math.random();',
      'const r = Math.sqrt(2);',
      'const c = Math.cos(a);',
      'const p = 2 ** 3;',
      'const t = Date.now();',
      'const t = performance.now();',
      'const w = window.innerWidth;',
      'const g = globalThis.x;',
      'const c = structuredClone(s);',
      'setTimeout(f, 1);',
      'const seen = new Set();',
      'const m = new Map();',
      'class Thing {}',
      'const s = `${Math.random()}`;',
    ];
    for (const c of cases) expect(determinismProblems(c), c).not.toEqual([]);
  });

  it('ignores prose and strings', () => {
    const fine = [
      '// Math.random is fine in a comment',
      '/* new Set() and Date, in a block comment */',
      "const y = 'Date';",
      'const z = "window ** class Foo";',
      'const n = Math.floor(Math.imul(a, b) / 2);',
      'const subclass = 1; const classy = 2;',
    ];
    for (const c of fine) expect(determinismProblems(c), c).toEqual([]);
    expect(codeOnly("const x = Math.random(); // Math.random\nconst y = 'Date';")).not.toContain('Date');
  });

  it("passes the package's own root entry", () => {
    const files = sourceFiles(src).filter((f) => !f.includes('/platform/') && !f.includes('/guard/'));
    expect(files.map((f) => f.slice(src.length + 1))).toEqual(['hash.ts', 'index.ts', 'math.ts', 'path.ts', 'rng.ts', 'save.ts']);
    for (const f of files) {
      const text = readFileSync(f, 'utf8');
      expect(determinismProblems(text), f).toEqual([]);
      expect(importProblems(text, f, { dirs: [src] }), f).toEqual([]);
    }
  });
});

describe('the import rule for pure folders', () => {
  const pure = [join('/g/src', 'sim'), join('/g/src', 'content')];
  const file = '/g/src/sim/step.ts';

  it('reads every kind of import', () => {
    const text = "import a from './a.ts';\nimport type { B } from '../content/b.ts';\nimport './c.ts';\nexport { d } from './d.ts';\nconst e = await import('./e.ts');";
    expect(importsOf(text)).toEqual(['./a.ts', '../content/b.ts', './c.ts', './d.ts', './e.ts']);
    expect(importsOf("// import x from './commented.ts'")).toEqual([]);
  });

  it('allows relative .ts imports inside the pure folders, and the named packages exactly', () => {
    const ok = "import { x } from './world.ts';\nimport { y } from '../content/cells.ts';\nimport { hashValue } from '@html-games/core';";
    expect(importProblems(ok, file, { dirs: pure, packages: ['@html-games/core'] })).toEqual([]);
  });

  it('refuses a missing extension, an import upward, and any other package or subpath', () => {
    expect(importProblems("import { x } from './world';", file, { dirs: pure })).toHaveLength(1);
    expect(importProblems("import { d } from '../render/draw.ts';", file, { dirs: pure })).toHaveLength(1);
    expect(importProblems("import { s } from '@html-games/core/platform';", file, { dirs: pure, packages: ['@html-games/core'] })).toHaveLength(1);
    expect(importProblems("import { s } from 'vitest';", file, { dirs: pure })).toHaveLength(1);
  });
});

describe('the layer rule', () => {
  it('allows imports into the named folders, and stylesheets', () => {
    const may = ['/g/src/sim', '/g/src/content', '/g/src/render'];
    const text = "import { a } from '../sim/state.ts';\nimport './page.css';\nimport { b } from './camera.ts';\nimport { c } from '@html-games/core';";
    expect(layerProblems(text, '/g/src/render/draw.ts', may)).toEqual([]);
    expect(layerProblems("import { u } from '../ui/form.ts';", '/g/src/render/draw.ts', may)).toEqual(['imports ../ui/form.ts']);
  });

  it('does not take a folder for one whose name it begins', () => {
    expect(layerProblems("import { x } from '../simple/x.ts';", '/g/src/render/a.ts', ['/g/src/sim'])).toHaveLength(1);
  });
});
