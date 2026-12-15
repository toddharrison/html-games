// A smoke test of the built site: every page of every game in dist/ is opened in a headless browser,
// and the run fails if a page throws, logs an error, or asks for a file that isn't there.
//
//   npm run build && npm run smoke
//   npm run smoke -- --wait 8        seconds each page is left to run (default 5)
//   npm run smoke -- --only deadhead one game's pages
//
// It is the build that is checked, as the public site serves it (relative paths under /<slug>/), not
// the dev server: a bad asset path or a module that only breaks once bundled shows here and nowhere
// in the unit tests. The browser is the shared helper's, which kills it however this ends.

import { existsSync, readdirSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { openBrowser, sleep } from '@html-games/sound/tools';
import { preview } from 'vite';

const root = resolve(import.meta.dirname, '..');
const dist = join(root, 'dist');
const args = process.argv.slice(2);
const arg = (name) => (args.includes(name) ? args[args.indexOf(name) + 1] : undefined);
const wait = Number(arg('--wait') ?? 5);
const only = arg('--only');

if (!existsSync(join(dist, 'index.html'))) {
  console.error('No dist/ to check: run `npm run build` first.');
  process.exit(2);
}

/** The landing page, then every .html at the top of each game's folder (a game can have more than one page). */
const pages = only ? [] : [''];
for (const entry of readdirSync(dist, { withFileTypes: true })) {
  if (!entry.isDirectory() || (only && entry.name !== only)) continue;
  for (const file of readdirSync(join(dist, entry.name)).sort()) {
    if (file.endsWith('.html')) pages.push(file === 'index.html' ? `${entry.name}/` : `${entry.name}/${file}`);
  }
}
if (pages.length === 0) {
  console.error(`No pages found in dist/${only ?? ''}.`);
  process.exit(2);
}

// `mpa`: a file that isn't there is a 404, as on the public site, not the landing page served in its place.
const server = await preview({ root, logLevel: 'error', appType: 'mpa', build: { outDir: 'dist' }, preview: { port: 0, strictPort: false } });
const base = server.resolvedUrls.local[0];
// Software WebGL, so a game that draws with it starts as it does in a real browser; no sound out loud.
const FLAGS = ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--enable-webgl', '--ignore-gpu-blocklist', '--autoplay-policy=no-user-gesture-required', '--mute-audio'];
const browser = await openBrowser({ width: 1152, height: 648, args: FLAGS, name: 'smoke' });
let failed = 0;
try {
  const missing = [];
  const requests = new Map();
  browser.on((msg) => {
    if (msg.method === 'Network.requestWillBeSent') requests.set(msg.params.requestId, msg.params.request.url);
    if (msg.method === 'Network.responseReceived' && msg.params.response.status >= 400) missing.push(`${msg.params.response.status} ${msg.params.response.url}`);
    if (msg.method === 'Network.loadingFailed' && !msg.params.canceled) missing.push(`${msg.params.errorText} ${requests.get(msg.params.requestId) ?? ''}`);
  });
  await browser.send('Network.enable');
  for (const page of pages) {
    const seen = browser.errors.length;
    missing.length = 0;
    await browser.goto(base + page);
    await sleep(wait * 1000);
    // A page that never drew anything is broken however quiet it is.
    const blank = await browser.evaluate('document.body.children.length === 0');
    const problems = [...browser.errors.slice(seen), ...missing, ...(blank ? ['the page is empty'] : [])];
    console.log(`${problems.length ? 'FAIL' : 'ok  '}  /${page}`);
    for (const p of problems) console.log(`      ${String(p).split('\n')[0]}`);
    if (problems.length) failed++;
  }
} finally {
  await browser.close();
  await new Promise((done) => server.httpServer.close(done));
}
console.log(failed ? `\n${failed} of ${pages.length} pages failed.` : `\nAll ${pages.length} pages loaded clean.`);
process.exit(failed ? 1 : 0);
