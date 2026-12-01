# HTML Games

A monorepo of browser games and the code they share, published to GitHub Pages at https://toddharrison.github.io/html-games/ (repo: https://github.com/toddharrison/html-games).

## Layout
- `games/<slug>/`: one game per folder (npm workspace), with its own `package.json`, `index.html`, `src/`, `tests/`, `docs/`, `README.md`, and **its own `CLAUDE.md` with that game's rules. Read it before working on the game.** Paths in a game's docs are relative to that game's folder. A game stands on its own apart from what it imports from `packages/`.
- `packages/<name>/`: code more than one game uses (npm workspace), with its own `CLAUDE.md`, `docs/`, and tests. A game lists it in `devDependencies` and Vite bundles what it imports; a package never imports from a game. It isn't a game: it has no page, and the site doesn't list it.
- `site/index.html`: landing page template. `scripts/build-site.mjs` fills in the `<!-- GAMES -->` marker with one card per game, using `title` and `description` from the game's `package.json`.
- `.github/workflows/deploy.yml`: on every push to `main`, runs typecheck, tests, and build, then deploys `dist/` to GitHub Pages.

## Games
- [games/behemoth-protocol/](games/behemoth-protocol/) (see its [CLAUDE.md](games/behemoth-protocol/CLAUDE.md)): a roguelike about driving a giant war machine. Phaser 4, TypeScript 7, Vite 8, Vitest 5.
- [games/snowline/](games/snowline/) (see its [CLAUDE.md](games/snowline/CLAUDE.md)): a top-down survival RPG about a teenager alone in a mountain valley. M0–M6 are built; M7 (seeing and touching) is in progress. Design index in [docs/SPEC.md](games/snowline/docs/SPEC.md). No framework: TypeScript 7, Vite 8, Vitest 5, Canvas 2D.
- [games/deadhead/](games/deadhead/) (see its [CLAUDE.md](games/deadhead/CLAUDE.md)): *Don't Be a Deadhead*, a roguelike about the captain of a worn freighter in a generated sector. **In development:** M0 (the deck), M1a (the sector: a simulated history, the application form, the chart, the gazetteer), M1s (the ships: redrawn plans, a zoomable deck view, a dev-only ship builder), M1b (the trade: markets, courses, the planner, port screens, jobs, the mortgage, history in play, events, a bot), M1b's follow-up (wires from any port, a bunkering reserve, bot v2 and a freight retune, the back room, sheets, customs, fines, cells, the long sentence), and M2 (crew: hands from the sector with service books in a hiring hall, wages and shares paid by hand, the watch bill with crew, fatigue, skills, mood and loyalty, talks, banter, crew events, bot v3), the first job (an integrated tutorial: a set first contract to a port with work, and the shipper's slip of steps ticked as they're done), the playtest kit, M3 (upkeep: wear, faults with tells, repairs by spares grade, jury-rigs, maintenance, EVA, fire, vacuum, doors, adrift and the tow, yards, the Whippet and the Bullock, the ship's quirks and finds, sound, bot v4), new debt (the application for an advance when she can't pay, creditors from the sector on their own terms, bills paid by hand, falling behind, their jobs), and M4a (the law and death: port, system, and government sheets with charges that travel, the declaration and inspectors walking the hold, bluffs and bribes, permits, forgeries, hidden compartments, the impound, wanted notices, collectors, wounds and treatment, death and the epitaph), and M4b (trouble in transit: other ships on the scope, the contact report, chases, running from the law, a patrol's inspection under way, pirates with reasons, collectors and hunters alongside, text fights, gear and the outfitter's, crew getting out of fire and thin air), and M5 (a living sector: contacts and trust, smuggling, salvage, and bad-idea jobs, rumours and stories, politics each month, the almanac, the full event set, Open Sky, the register of captains and its unlocks, starting again in the same sector years later or a fresh one), and M5+ (the mail: post offices posting by the sector's ties, sacks carried for pay and on contracts, a name with each post, the news and her letters travelling in the mail, contraband in the sacks, mail events) are built; it is a workspace and the site lists it, with an in-development notice (ready to come off when the user says). Design index in [docs/SPEC.md](games/deadhead/docs/SPEC.md); the next step is in [docs/TODO.md](games/deadhead/docs/TODO.md). Same stack as Snowline.

## Packages
- [packages/sound/](packages/sound/) (see its [CLAUDE.md](packages/sound/CLAUDE.md)): `@html-games/sound`, the sound engine the games share, built out of both games' sound systems: the tooling (offline rendering, measuring, comparing, and benchmarking sound), the core (noise, reverb tails, placement, the master chain, scheduling, held sounds that rest when silent, layered one-shots and their voice pool), and music (`@html-games/sound/music`: scores as data, a director, a bus for a game's own instruments, a player). **Read it before working on either game's sound.**

## Commands (from the repo root)
- `npm install` installs every workspace. There's one lockfile, at the root.
- `npm run dev -w <slug>` starts a game's dev server. `cd games/<slug> && npm run dev` also works.
- `npm test`, `npm run typecheck`, `npm run build` run across all games and packages (a package has nothing to build). `build` also assembles the Pages site in `dist/` (`dist/<slug>/` plus the landing page). `npm run preview` serves it.

## Every game must
- Define `build` (output in `games/<slug>/dist/`), `test`, and `typecheck` scripts, plus `title` and `description` in its `package.json`.
- Build with relative asset paths (Vite `base: './'`). The site is served from the `/html-games/<slug>/` subpath.
- Namespace its `localStorage` keys with its slug (e.g. `behemoth-protocol/run`). Every game shares the `toddharrison.github.io` origin.
- Be an original game. Homages are fine; recreating a specific existing game's name, characters, art, or terminology isn't.
- Roll its sound's randomness through one `dice()` from `@html-games/sound`, never `Math.random` directly, so its offline renders are seeded and repeat (see [packages/sound/CLAUDE.md](packages/sound/CLAUDE.md)). The sim's own seeded randomness is a separate thing.

## Adding a game
Create `games/<slug>/` with the scripts and fields above, run `npm install` at the root, and add it to the list here and in [README.md](README.md). The landing page and the deploy pick it up automatically.

## Workflow
- Leave changes **uncommitted** so the user can review diffs in VS Code. Commit only when asked.
- **Version numbers are semantic, and change only at a release.** Each game's `package.json` `version` follows semver: **patch** for fixes, tuning, and polish; **minor** for new features or content (a mode, a unit, a weapon, a system); **major** for a change that breaks saves or remakes how the game plays. Before 1.0 a breaking change is a minor bump. **Don't bump it with ordinary work or commits.** Bump it once when getting ready to push a release (a push to `main` deploys): the largest kind of change since the last released version decides. Run `npm install` at the root so the lockfile follows.
- When asked to commit while on `main`: create a branch, commit, then fast-forward merge to `main` and delete the branch if the user asks. Pushing to `main` deploys the public site.
