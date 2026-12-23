// The layers (SPEC §2, §12; CLAUDE.md "Tech stack and architecture rules"), checked over the source
// with `@html-games/core/guard`: the repo has no linter, so this is what keeps the sim free of
// Phaser and the browser, each part of `src/` importing only what it may, and the page's address
// read only where it is meant to be.

import { readdirSync, readFileSync, statSync } from 'node:fs';
import { dirname, join, relative, resolve } from 'node:path';
import { codeOnly, importsOf, sourceFiles } from '@html-games/core/guard';
import { describe, expect, it } from 'vitest';

const src = resolve(import.meta.dirname, '../src');

/**
 * What each part of `src/` may import from, beside itself. A part is a folder, or a file at the top
 * of `src/` named without `.ts`; every one has a row (a new folder or file without one fails below).
 * `may` names folders, and single files (no extension) where a part reaches a folder through three
 * files or fewer. `packages`: whether it may import a package at all.
 * The sim and the content tables are pure; the save reads and writes them; what shows or hears a
 * battle (render, input, audio) reads the sim and never the scenes that run it. The params table
 * (params.ts, on urlParams.ts) and the page's setup (config.ts) read only the content and the sim,
 * so the layers that read config.ts never reach, through it, into one another.
 */
const LAYERS: Record<string, { may: string[]; packages: boolean }> = {
  content: { may: [], packages: false },
  sim: { may: ['content'], packages: false },
  save: { may: ['sim', 'content'], packages: true },
  audio: { may: ['sim', 'content', 'save', 'config', 'viewTransform'], packages: true },
  input: { may: ['sim', 'content', 'config', 'viewTransform'], packages: true },
  render: { may: ['sim', 'content', 'config', 'viewTransform', 'input/gamepad'], packages: true },
  // What runs the game: the scenes, the dev console and its benches, the performance report, the start-up screen.
  scenes: { may: ['sim', 'content', 'save', 'render', 'input', 'config', 'viewTransform', 'version', 'audio/mute', 'audio/battleAudio', 'startup/screen', 'startup/warm'], packages: true },
  dev: { may: ['sim', 'content', 'save/store', 'params', 'config', 'render', 'input/demoBot', 'input/botRun', 'input/botSwitch', 'scenes/demo', 'scenes/record', 'scenes/TopDownBattleScene', 'audio/music/bake'], packages: true },
  perf: { may: ['sim/world', 'config', 'render', 'audio/context', 'audio/battleAudio', 'scenes/TopDownBattleScene'], packages: true },
  startup: { may: ['config'], packages: true },
  // The files at the top: the page's start, its setup and the params table, and the pages of their own.
  main: { may: ['config', 'version', 'audio', 'scenes', 'render', 'dev/console', 'dev/textAudit', 'startup/screen', 'perf/tour'], packages: true },
  config: { may: ['content', 'sim/apc', 'sim/monolith', 'sim/practice', 'params'], packages: false },
  params: { may: ['content', 'sim/apc', 'urlParams'], packages: false },
  urlParams: { may: [], packages: false },
  viewTransform: { may: [], packages: false },
  version: { may: [], packages: false },
  pictureDesk: { may: ['content/biomes', 'config', 'render/lit/desk', 'render/looks'], packages: true },
  soundCheck: { may: ['audio', 'content/sound', 'version'], packages: true },
  soundDesk: { may: ['audio/desk'], packages: true },
};

/**
 * Who may read an address, by part (CLAUDE.md "The layers are a test"): the page's is read once, in
 * main.ts, into the page's setup (config.ts `pageSetup`), which is handed down. A file named here
 * may, for the reason given: `table`, the params table's readers (`paramValue`, `paramValues`,
 * `pageSetup`, `pageParams`, `isPractice`) and `URLSearchParams`, on params of its own or the
 * setup's; `address`, the page's `location` as well. Every other file names none of them, and a file
 * named here must still use what it is allowed (else its line goes).
 */
const ADDRESS: Record<string, Record<string, ['table' | 'address', string]>> = {
  content: {},
  sim: {},
  save: {},
  audio: {},
  input: {},
  render: {},
  scenes: {
    'scenes/page.ts': ['table', "holds the page's setup; before a page is opened, the setup of an address with nothing in it"],
    'scenes/TerrainPreviewScene.ts': ['address', "the terrain preview's seed, biome, approach, mode, col, and zoom, off its own address, which it writes back"],
  },
  dev: {
    'dev/builder.ts': ['address', "the mission builder's starting state, its From page button, and its launch, which carries the page's own params over"],
    'dev/console.ts': ['address', 'keeps ?dev on its Title reload, and its Relaunch reloads the page'],
    'dev/scenario.ts': ['table', "the builder's model: a scenario is params of its own, read through the table"],
  },
  perf: {},
  startup: {},
  main: { 'main.ts': ['address', "reads the page's address once, into the page's setup"] },
  config: { 'config.ts': ['address', '`RESOLUTION`, read through its row as the file loads (every layer lays itself out by it); and the page\'s setup, made from params it is handed'] },
  params: { 'params.ts': ['table', 'the table itself'] },
  urlParams: { 'urlParams.ts': ['table', "the table's machinery: a row reads a URLSearchParams"] },
  viewTransform: {},
  version: {},
  pictureDesk: { 'pictureDesk.ts': ['address', 'a page of its own (pictures.html), on an address of its own, which it writes back'] },
  soundCheck: { 'soundCheck.ts': ['address', 'a page of its own (soundcheck.html): ?run'] },
  soundDesk: {},
};

/** What a pure folder's code may not name: the sim has no clock but its step, and no dice but its seeded `Rng`. */
const BANNED: [RegExp, string][] = [
  [/\bMath\.random\b/, 'Math.random'],
  [/\bDate\b/, 'Date'],
  [/\bperformance\b/, 'performance'],
  [/\b(window|document|localStorage|sessionStorage|navigator|requestAnimationFrame|setTimeout|setInterval)\b/, 'a browser API'],
];

/** A part's files: a folder's, or the one file at the top of `src/`. */
const filesOf = (part: string): string[] => (statSync(join(src, part), { throwIfNoEntry: false })?.isDirectory() ? sourceFiles(join(src, part)) : [`${join(src, part)}.ts`].filter((f) => statSync(f, { throwIfNoEntry: false })?.isFile()));

/** A part as a path: `render/`, `main.ts`. */
const named = (part: string): string => (statSync(join(src, part), { throwIfNoEntry: false })?.isDirectory() ? `${part}/` : `${part}.ts`);

describe('layers', () => {
  it('every folder and file of src/ has a row', () => {
    const parts = readdirSync(src)
      .filter((name) => statSync(join(src, name)).isDirectory() || name.endsWith('.ts'))
      .map((name) => name.replace(/\.ts$/, ''));
    expect(parts.filter((p) => !Object.hasOwn(LAYERS, p)).map((p) => `${p} has no row in LAYERS`)).toEqual([]);
  });

  for (const [layer, rule] of Object.entries(LAYERS)) {
    const files = filesOf(layer);
    it(`${named(layer)} has source files`, () => {
      expect(files.length).toBeGreaterThan(0);
    });
    const allowed = [layer, ...rule.may].map((p) => join(src, p));
    it(`${named(layer)} imports only from ${[layer, ...rule.may].join(', ')}${rule.packages ? '' : ', and no package'}`, () => {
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

  it("the page's address, and the params table, are read only where ADDRESS says, by every part of src/", () => {
    expect(Object.keys(ADDRESS)).toEqual(Object.keys(LAYERS));
    const LOCATION = /\blocation\b/;
    const TABLE = /\b(URLSearchParams|paramValues?|pageSetup|pageParams|isPractice)\b/;
    const problems: string[] = [];
    for (const [part, allowed] of Object.entries(ADDRESS)) {
      const files = new Set(filesOf(part).map((f) => relative(src, f)));
      for (const named of Object.keys(allowed)) if (!files.has(named)) problems.push(`${named}, named for ${part}, is not one of its files`);
      for (const file of files) {
        const code = codeOnly(readFileSync(join(src, file), 'utf8'));
        const may = allowed[file]?.[0];
        if (LOCATION.test(code) && may !== 'address') problems.push(`${file} uses the page's address (location)`);
        if (TABLE.test(code) && may === undefined) problems.push(`${file} uses ${code.match(TABLE)![0]} (the params table or a URLSearchParams)`);
        if (may === 'address' && !LOCATION.test(code)) problems.push(`${file} is allowed the page's address but reads none: its line in ADDRESS goes`);
        if (may === 'table' && !TABLE.test(code)) problems.push(`${file} is allowed the params table but uses none: its line in ADDRESS goes`);
      }
    }
    expect(problems).toEqual([]);
  });

  it('sim/ and content/ use no clock, no browser, and no dice but the seeded Rng', () => {
    const problems: string[] = [];
    for (const file of [...sourceFiles(join(src, 'sim')), ...sourceFiles(join(src, 'content'))]) {
      const code = codeOnly(readFileSync(file, 'utf8'));
      for (const [re, what] of BANNED) if (re.test(code)) problems.push(`${relative(src, file)} uses ${what}`);
    }
    expect(problems).toEqual([]);
  });
});
