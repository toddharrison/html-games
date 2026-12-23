# Features

What's built in `@html-games/tools`. See [../CLAUDE.md](../CLAUDE.md) for the rules and [TODO.md](TODO.md) for what's next. Tag line: commit or `uncommitted` · tests.

## 1. The package
`uncommitted` · n/a

A workspace at `packages/tools`, named `@html-games/tools`, private, version 0.0.0, with `test` and `typecheck` scripts (the root runs both in every workspace without `--if-present`). A workspace whose scripts use it lists it in `devDependencies` as `"*"`: Behemoth, Deadhead, Half a Share, Results May Vary, Snowline, and the light package. The root's `scripts/smoke.mjs` uses it through the workspace link, with no dependency listed. One export, `.` → `src/index.mjs`, plain JavaScript that Node runs as it is.
- Moved here on Dec 23 (Behemoth's cleanup, step 4a) from the sound package (`scripts/browser.mjs` and `serve` in `scripts/tools.mjs`), word for word. `@html-games/sound/tools` no longer hands out any of it.
- **Gotcha:** `tsconfig.json` checks the `.mjs` with `checkJs` but allows implicit `any`, since the moved code has no annotations; the one null it can't see past (`server.resolvedUrls` after `listen`) carries a `@ts-expect-error`.

## 2. The headless browser (`src/browser.mjs`)
`uncommitted` · `tests/browser.test.ts`

`openBrowser({ width = 1152, height = 648, args = [], name = 'html-games', missingFiles = false })` starts the browser with a throwaway profile (`<tmp>/<name>-browser-…`, removed by `close()`) and opens one page; it returns `goto`, `evaluate`, `waitFor`, `key` (a key code, with the `key` and legacy `keyCode` Phaser reads), `screenshot` (PNG bytes), `errors`, `send`, `on`, and `close`. `findShell()` is `CHROME_HEADLESS`, or Playwright's cached `chrome-headless-shell` (the Mac's cache, then Linux's, the newest version first), or an error saying how to get one. `sleep(ms)`.
- **Kill on exit:** the browser is sent SIGKILL when the script exits, and SIGINT, SIGTERM, and SIGHUP are turned into an exit (code 1). The test runs a script (`tests/opener.mjs`) that opens a stand-in browser (`tests/standin-browser.mjs`, which speaks enough of the DevTools protocol for `openBrowser` to come up) and ends each way, then checks the stand-in is gone. It needs no real browser, so it runs in CI. SIGKILL of the script can't be caught by anything.
- **`send`, `on`, and the keys** (from the sound package's entry, where the helper was until Dec 23): `send(method, params)` (the DevTools protocol itself, on the page) and `on(listener)` (every event the page sends, as it comes: console lines of any kind, exceptions), added Dec 15, 2026 (`933ac83`) so Behemoth's playtest and text audit could stop launching browsers of their own. `keyEvent(code)` is what `key()` sends: `code`, the key's real name (`Enter`, `ArrowLeft`, `Shift`; a letter in lower case), and `windowsVirtualKeyCode`, which a page reading `keyCode` needs (Phaser does). `close()` waits for the browser to exit before it removes the profile. From Snowline's `scripts/browser.mjs`, which is now a wrapper that adds `clearNotes`; Behemoth's `render-music.mjs` had its own copy.
- **`missingFiles`:** `openBrowser({ missingFiles: true })` (added 2026-12-18 for Half a Share's tour, screen, and play scripts): a request for a file that isn't there (a status of 400 or more, or a failed request) goes into `errors` as `missing file: 404 <url>` (a failure's reason in place of the status); off, nothing changes. A dev server serves its page in place of a missing file unless it is started with `appType: 'mpa'`.
- **Gotcha:** the exit path kills the browser but leaves its profile folder in the system's temp folder; only `close()` removes it.
- **Gotcha:** `close()` waits up to 2 s for the browser to go, and its timer runs out the 2 s even when the browser is gone at once: a script that closes its browser and then runs out ends about 2 s later (seen in the test's first case).
- **Gotcha:** what `evaluate` returns comes as one message: a long render's bytes are too big for it (the call never returns). Keep renders in the page and fetch them one at a time.

## 3. The dev server (`src/serve.mjs`)
`uncommitted` · `tests/serve.test.ts`

`serve(root)`: a Vite dev server on the folder (`logLevel: 'error'`, any free port), `{ url, close }`.
