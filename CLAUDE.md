# HTML Games

A monorepo of browser games and the code they share, published to GitHub Pages at https://toddharrison.github.io/html-games/ (repo: https://github.com/toddharrison/html-games).

## Layout
- `games/<slug>/`: one game per folder (npm workspace), with its own `package.json`, `index.html`, `src/`, `tests/`, `docs/`, `README.md`, and **its own `CLAUDE.md` with that game's rules. Read it before working on the game.** Paths in a game's docs are relative to that game's folder. A game stands on its own apart from what it imports from `packages/`.
- `packages/<name>/`: code more than one game uses (npm workspace), with its own `CLAUDE.md`, `docs/`, and tests. A game lists it in `devDependencies` and Vite bundles what it imports; a package never imports from a game. It isn't a game: it has no page, and the site doesn't list it.
- `site/index.html`: landing page template. `scripts/build-site.mjs` fills in the `<!-- GAMES -->` marker with one card per game, using `title`, `version`, and `description` from the game's `package.json`. Each card opens its game in a new tab.
- `.github/workflows/deploy.yml`: on every push to `main`, runs typecheck, tests, and build, then deploys `dist/` to GitHub Pages.

## Games
An entry here is a few lines: what the game is, its state in a phrase, and where its docs are. What has been built goes in the game's own docs, never in this list: every session in every game loads this file.
- [games/behemoth-protocol/](games/behemoth-protocol/) (see its [CLAUDE.md](games/behemoth-protocol/CLAUDE.md)): a roguelike about driving a giant war machine. Phaser 4, TypeScript 7, Vite 8, Vitest 5.
- [games/snowline/](games/snowline/) (see its [CLAUDE.md](games/snowline/CLAUDE.md)): a top-down survival RPG about a teenager alone in a mountain valley. M0–M6 are built; M7 (seeing and touching) is in progress. Design index in [docs/SPEC.md](games/snowline/docs/SPEC.md). No framework: TypeScript 7, Vite 8, Vitest 5, Canvas 2D.
- [games/deadhead/](games/deadhead/) (see its [CLAUDE.md](games/deadhead/CLAUDE.md)): *Don't Be a Deadhead*, a roguelike about the captain of a worn freighter in a generated sector. **In development:** the deck, the sector and its simulated history, the trade, crew, upkeep, debt, the law and death, trouble in transit, a living sector, the mail, the sky, the living lanes, the card table, ten ship classes, refits, and the ship trade are built (by milestone, with the files each lives in: [docs/MAP.md](games/deadhead/docs/MAP.md)); it is a workspace and the site lists it, with an in-development notice (ready to come off when the user says). Design index in [docs/SPEC.md](games/deadhead/docs/SPEC.md); the next step is in [docs/TODO.md](games/deadhead/docs/TODO.md). Same stack as Snowline.

- [games/results-may-vary/](games/results-may-vary/) (see its [CLAUDE.md](games/results-may-vary/CLAUDE.md)): *Results May Vary*, a roguelike about a scientist the academy threw out, splicing specimens and testing unexplained devices under an island seen in side-on cutaway. **In development:** the early look and M0's first pass (the bench: a device built, carried, fired, and tested; harm, fights, and endings; the save; sound; the bot and the dev panel) and the hands-on bench (a device built by hand in a case) are built; the user's playtest of the bench is next; it is a workspace and the site lists it, with an in-development notice. What is built, by file: [docs/MAP.md](games/results-may-vary/docs/MAP.md). Design index in [docs/SPEC.md](games/results-may-vary/docs/SPEC.md); the next step is in [docs/TODO.md](games/results-may-vary/docs/TODO.md). Same stack as Snowline, on `@html-games/core`.

## Packages
- [packages/core/](packages/core/) (see its [CLAUDE.md](packages/core/CLAUDE.md)): `@html-games/core`, what every game's core needs, shared instead of copied: seeded named random streams, integer maths, the state hash, and the save envelope (the root entry, pure, safe in a sim); the frame loop, keys, pointer, and a namespaced store (`/platform`); the determinism and layer checks for a game's tests (`/guard`). Built from Deadhead's and Snowline's own versions and gives their numbers. Results May Vary uses it; the other games don't yet (what each could take, and what must hold first: its [docs/REVIEW.md](packages/core/docs/REVIEW.md)).
- [packages/sound/](packages/sound/) (see its [CLAUDE.md](packages/sound/CLAUDE.md)): `@html-games/sound`, the sound engine the games share, built out of both games' sound systems: the tooling (offline rendering, measuring, comparing, and benchmarking sound), the core (noise, reverb tails, placement, the master chain, scheduling, held sounds that rest when silent, layered one-shots and their voice pool), and music (`@html-games/sound/music`: scores as data, a director, a bus for a game's own instruments, a player). It also holds **Bandstand** (`plugin/`), the games' instruments as a VST3 and Audio Unit for a DAW: C++, built by its own scripts, each game's instruments ported in `games/<slug>/band/`. **Read it before working on either game's sound.**

## Commands (from the repo root)
- `npm install` installs every workspace. There's one lockfile, at the root.
- `npm run dev -w <slug>` starts a game's dev server. `cd games/<slug> && npm run dev` also works.
- `npm test`, `npm run typecheck`, `npm run build` run across all games and packages (a package has nothing to build). `build` also assembles the Pages site in `dist/` (`dist/<slug>/` plus the landing page). `npm run preview` serves it.

## Every game must
- Define `build` (output in `games/<slug>/dist/`), `test`, and `typecheck` scripts, plus `title`, `description`, and `"license": "UNLICENSED"` in its `package.json`. The repo is all rights reserved ([LICENSE](LICENSE)): public to read, not to reuse. Never add an open-source license or license header to anything in it.
- Build with relative asset paths (Vite `base: './'`). The site is served from the `/html-games/<slug>/` subpath.
- Namespace its `localStorage` keys with its slug (e.g. `behemoth-protocol/run`). Every game shares the `toddharrison.github.io` origin.
- Be an original game. Homages are fine; recreating a specific existing game's name, characters, art, or terminology isn't.
- Roll its sound's randomness through one `dice()` from `@html-games/sound`, never `Math.random` directly, so its offline renders are seeded and repeat (see [packages/sound/CLAUDE.md](packages/sound/CLAUDE.md)). The sim's own seeded randomness is a separate thing.

## Adding a game
Create `games/<slug>/` with the scripts and fields above, run `npm install` at the root, and add it to the list here and in [README.md](README.md). The landing page and the deploy pick it up automatically.

## Workflow
- Leave changes **uncommitted** so the user can review diffs in VS Code. Commit only when asked.
- **Version numbers are semantic, and change only at a release.** Each game's `package.json` `version` follows semver: **patch** for fixes, tuning, and polish; **minor** for new features or content (a mode, a unit, a weapon, a system); **major** for a change that breaks saves or remakes how the game plays. Before 1.0 a breaking change is a minor bump. **Don't bump it with ordinary work or commits.** Bump it once when getting ready to push a release (a push to `main` deploys): the largest kind of change since the last released version decides. Run `npm install` at the root so the lockfile follows.
- **A headless browser never outlives the script that started it** (user's rule, Dec 2026: orphaned `chrome-headless-shell` processes had been running for days). A script that needs one, a throwaway screenshot script included, opens it with `openBrowser` from [packages/sound/scripts/browser.mjs](packages/sound/scripts/browser.mjs) (extra flags go in `args`), which kills its browser however the script ends; don't `spawn` one yourself. After any headless run, and before you finish, `pgrep -fl chrome-headless-shell` must show none of yours: kill what you started, and any orphan (parent process 1).
- When asked to commit while on `main`: create a branch, commit, then fast-forward merge to `main`. Once a branch is merged, delete it without asking. Pushing to `main` deploys the public site.
