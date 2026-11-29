// A locally installed headless Chromium for the scripts that need a real browser (check-browser.mjs,
// shots.mjs, listen.mjs...). The browser itself is the shared one (packages/sound/scripts/browser.mjs:
// Playwright's cached headless shell, or CHROME_HEADLESS); this adds what only Snowline's pages need.

import { openBrowser as open, sleep } from '@html-games/sound/tools';

export { sleep } from '@html-games/sound/tools';

/**
 * Start the browser and open one page. Returns helpers: `goto(url)`, `evaluate(js)`, `waitFor(js)`,
 * `key(code)`, `clearNotes()`, `screenshot()` (PNG bytes), the page `errors` seen so far, and `close()`.
 */
export async function openBrowser({ width = 1152, height = 648 } = {}) {
  const b = await open({ width, height, name: 'snowline' });
  return {
    ...b,
    /** Thoughts and insights pause the game as notes, and a new run opens on pages of the waking scene and then the notebook: read away any that are up (each can't be closed for 900 ms). */
    async clearNotes() {
      for (let k = 0; k < 30 && (await b.evaluate("!!document.querySelector('.paper-note, .waking-page')")); k++) {
        await sleep(950);
        await b.evaluate("document.querySelector('.overlay').dispatchEvent(new MouseEvent('mousedown', { bubbles: true }))");
      }
      // The opening ends with the notebook open at its first page: close it too.
      if (await b.evaluate("!!document.querySelector('.notebook.opening')")) {
        await b.evaluate("dispatchEvent(new KeyboardEvent('keydown', { code: 'Escape' })); dispatchEvent(new KeyboardEvent('keyup', { code: 'Escape' }))");
        await sleep(200);
      }
    },
  };
}
