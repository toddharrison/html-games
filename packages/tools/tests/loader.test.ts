import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, expect, it } from 'vitest';
import { loadGame } from '../src/index.mjs';

// A game in a scratch folder: TypeScript that imports a bare id no package of which is installed, and the game's own
// file standing for it.
const scratch: string[] = [];
function game(): string {
  const root = mkdtempSync(join(tmpdir(), 'tools-loader-'));
  scratch.push(root);
  mkdirSync(join(root, 'src'));
  mkdirSync(join(root, 'scripts'));
  writeFileSync(
    join(root, 'src', 'main.ts'),
    [
      "import Engine from 'an-engine-not-installed';",
      'export const sum = (a: number, b: number): number => a + b;',
      'export const mode: string = Engine.Modes.ADD;',
      'export const made = {};',
    ].join('\n'),
  );
  writeFileSync(join(root, 'scripts', 'engine-stand-in.mjs'), "export default { Modes: { ADD: 'add' } };");
  return root;
}
afterEach(() => {
  for (const dir of scratch.splice(0)) rmSync(dir, { recursive: true, force: true });
});

it('loads a game’s TypeScript in Node, a stand-in in place of a package not installed, until closed', { timeout: 30000 }, async () => {
  const loaded = await loadGame(game(), { 'an-engine-not-installed': '/scripts/engine-stand-in.mjs' });
  const main = await loaded.load('/src/main.ts');
  expect(main.sum(2, 3)).toBe(5);
  expect(main.mode).toBe('add');
  // Loaded again, the same module; forgotten, a fresh one.
  expect((await loaded.load('/src/main.ts')).made).toBe(main.made);
  loaded.forget();
  expect((await loaded.load('/src/main.ts')).made).not.toBe(main.made);
  await loaded.close();
});

it('fails to load what imports a package not installed, with no stand-in for it', { timeout: 30000 }, async () => {
  const loaded = await loadGame(game());
  try {
    await expect(loaded.load('/src/main.ts')).rejects.toThrow(/an-engine-not-installed/);
  } finally {
    await loaded.close();
  }
});
