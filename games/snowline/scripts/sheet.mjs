// Sprite sheets drawn with the game's own code, for judging the art up close: the survivor in every
// direction (kid), trees by size (aspens), every loose thing in its variants (loose), every kind of ground (ground).
//
//   node scripts/sheet.mjs [kid|aspens|loose|ground ...]   -> renders/sheet/<name>.png (all of them if none named)

import { mkdirSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { createServer } from 'vite';
import { openBrowser, sleep } from './browser.mjs';

const root = resolve(import.meta.dirname, '..');
const SHEETS = ['kid', 'aspens', 'loose', 'ground'];
const names = process.argv.slice(2).length ? process.argv.slice(2) : SHEETS;
const unknown = names.filter((n) => !SHEETS.includes(n));
if (unknown.length) throw new Error(`no such sheet: ${unknown.join(', ')} (sheets: ${SHEETS.join(', ')})`);

const outDir = resolve(root, 'renders/sheet');
mkdirSync(outDir, { recursive: true });
const server = await createServer({ root, logLevel: 'error', server: { port: 0 } });
await server.listen();
let failed = false;
try {
  for (const name of names) {
    // A tall sheet needs a tall window: open one to fit after asking the page its size.
    let browser = await openBrowser();
    try {
      const url = `${server.resolvedUrls.local[0]}scripts/sheets/${name}.html`;
      await browser.goto(url);
      await browser.waitFor('window.done === true');
      const size = JSON.parse(await browser.evaluate('JSON.stringify(window.size ?? null)'));
      if (size) {
        await browser.close();
        browser = await openBrowser({ width: Math.max(400, size[0]), height: Math.max(300, size[1]) });
        await browser.goto(url);
        await browser.waitFor('window.done === true');
      }
      await sleep(300);
      const out = resolve(outDir, `${name}.png`);
      writeFileSync(out, await browser.screenshot());
      console.log(out);
      const sizes = await browser.evaluate('window.sizes ?? ""');
      if (sizes) console.log(`  ${sizes.replaceAll('\n', '\n  ')}`);
      if (browser.errors.length) {
        failed = true;
        console.log(browser.errors.join('\n'));
      }
    } finally {
      await browser.close();
    }
  }
} finally {
  await server.close();
}
if (failed) process.exit(1);
