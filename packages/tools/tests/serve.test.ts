import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { expect, it } from 'vitest';
import { serve } from '../src/index.mjs';

it('serves a folder by Vite on a free port, until closed', { timeout: 30000 }, async () => {
  const root = mkdtempSync(join(tmpdir(), 'tools-serve-'));
  try {
    writeFileSync(join(root, 'index.html'), '<!doctype html><title>a page</title><p>served</p>');
    const game = await serve(root);
    expect(game.url).toMatch(/^http:\/\/localhost:\d+\/$/);
    const page = await (await fetch(game.url)).text();
    expect(page).toContain('<p>served</p>');
    expect(page).toContain('/@vite/client');
    await game.close();
    await expect(fetch(game.url)).rejects.toThrow();
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});
