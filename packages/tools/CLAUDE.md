# @html-games/tools

What every game's Node scripts need, in one place instead of copied script to script: **a headless browser** that is killed however its script ends, **a Vite dev server on a game** (`serve`), **a game's TypeScript loaded in Node** (`loadGame`, with the game's own stand-ins for what can't load there), **tables printed** (`printTable`, `printColumns`), and **`sleep`**. A tour, a screenshot or shots script, a sound render, the text audit, the picture desk, and the root's smoke test all open their browser here; a bench or a measuring script loads the game's source here. Node only: nothing here runs in a page or a test of a game's code.

This is a workspace in the html-games monorepo, beside the games. The repo-wide rules are in the root [CLAUDE.md](../../CLAUDE.md). **Paths here are relative to `packages/tools/`.**

## Starting a session
1. [docs/TODO.md](docs/TODO.md): the hand-off notes and what is open.
2. The [docs/FEATURES.md](docs/FEATURES.md) entries for what you touch: names, shapes, gotchas.

## One entry
| Import | Holds | Where it may run |
|---|---|---|
| `@html-games/tools` (`src/index.mjs`) | `openBrowser`, `findShell`, `sleep` (`src/browser.mjs`); `serve` (`src/serve.mjs`); `loadGame` (`src/loader.mjs`); `printTable`, `printColumns` (`src/table.mjs`) | Node: a game's or a package's `scripts/`, the root's `scripts/` |

## What goes here, and what stays in a game
- **Here:** a job two or more games' scripts do the same way, with nothing of any game in it.
- **In the game:** its tours, shots, and checks, what each presses and looks at, and anything that names its engine or pages (Snowline's `scripts/browser.mjs` wraps `openBrowser` with its own `clearNotes`; Behemoth's `scripts/phaser-stand-in.mjs` is the Phaser its scripts hand `loadGame`). **The package names no engine:** a stand-in is the game's file, handed in by the script. What is about sound (the WAV's numbers, the spectrogram, the bench report, the DAW plugin's releases) is `@html-games/sound/tools`'s.
- The package never imports from a game, not even in its tests.

## Rules
- **A headless browser never outlives the script that started it** (the user's rule, Dec 2026: orphaned `chrome-headless-shell` processes had been running for days). `close()` ends it; and if the script exits with it still open, however it exits (`process.exit`, a throw, or SIGINT, SIGTERM, or SIGHUP, each turned into an exit), `openBrowser` kills it. Nothing can catch SIGKILL. `tests/browser.test.ts` checks every one of those with a stand-in browser; keep it passing, and never start a browser any other way.
- **The browser is found the same way everywhere:** `CHROME_HEADLESS` if it is set, then Playwright's cached headless shell (`~/Library/Caches/ms-playwright`, then `~/.cache/ms-playwright`, the newest `chromium_headless_shell-*` first). Nothing is added to the lockfile and CI downloads nothing.
- **A change here changes every game's scripts.** Its flags, helpers, and the server's settings are what every script's output was made with: change them only on purpose, and say so in the games' docs.
- Plain `.mjs` that Node runs as it is; no build. `tsconfig.json` checks it as JavaScript (`checkJs`, with implicit `any` allowed: the code carries no type annotations), with the tests in TypeScript.

## Commands
- `npm test -w @html-games/tools`, `npm run typecheck -w @html-games/tools`. The root `npm test` and `npm run typecheck` include them; there is nothing to build.

## Task tracking
As in the other packages: [docs/TODO.md](docs/TODO.md) holds open work and the hand-off; [docs/FEATURES.md](docs/FEATURES.md) lists what's built, with gotchas.
