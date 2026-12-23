# @html-games/tools

What the Node scripts of every game in this repository need, written once: a headless Chromium to open a game's page in (found in Playwright's cache, or named by `CHROME_HEADLESS`), killed however the script ends so it never runs on after it; a Vite dev server on a game's folder; and a sleep.

- `openBrowser({ width, height, args, name, missingFiles })`: one page, with `goto`, `evaluate`, `waitFor`, `key`, `screenshot`, the page's `errors`, `send` and `on` for the DevTools protocol itself, and `close`.
- `serve(root)`: `{ url, close }`, the game's own source served by Vite on any free port.
- `findShell()`, `sleep(ms)`.

Rules, and what goes here versus in a game, are in [CLAUDE.md](CLAUDE.md).
