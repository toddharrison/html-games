# Behemoth Protocol

A browser roguelike: the player drives a giant cybernetic war machine (the Behemoth) up a vertically scrolling battlefield against a combined-arms force. It's an homage to Steve Jackson Games' *Ogre*, but an original game. Never use *Ogre*'s name, unit designations (e.g. "Mark III/V", "GEV"), factions, or terminology in code, content, or UI.

This game is one workspace in the html-games monorepo. The repo-wide rules (layout, commands, deploy, commit workflow) are in the root [CLAUDE.md](../../CLAUDE.md). **Paths in this file and in this game's docs are relative to `games/behemoth-protocol/`.** Public build: https://toddharrison.github.io/html-games/behemoth-protocol/

## Source of truth
- **The design spec is split by topic in [docs/spec/](docs/spec/); [docs/SPEC.md](docs/SPEC.md) is a one-screen index** saying which file holds each section (the armored train's §T included). Read the index, then only the files the task needs, never the whole spec. [README.md](README.md) is a short public-facing summary; if they ever disagree, the spec wins. Update the README when a change to the spec affects its summary.
- Settled decisions are logged in SPEC §15 (`spec/15-decisions-*.md`, one file per area); open questions are in §16 (`spec/16-questions.md`). When a design decision is made in conversation, update the spec (the chapter, plus §15/§16) rather than recording it only here.

## Status
- M0–M2 are built and M3 (roguelike structure) is current, with parts of M4 (the armored train) and M5 (music) pulled forward. See docs/TODO.md for current state and docs/FEATURES.md (an index of `docs/features/`) for what's built.
- Versions: Phaser 4 (tint: `setTint(c).setTintMode(Phaser.TintModes.FILL)`; `setTintFill` is a no-op), TypeScript 7, Vite 8, Vitest 5.

## Tech stack and architecture rules (from SPEC §2, §12)
- TypeScript (strict), Vite, Phaser, Vitest. Static hosting; no backend.
- **`src/sim/` is pure TS with no Phaser imports**: deterministic, unit-tested, fixed 60 Hz timestep. Phaser scenes only render sim state and turn input into commands.
- **All randomness goes through the seeded RNG** (`sim/rng.ts`). Never use `Math.random()` in sim code.
- **The layers are a test** (`tests/layers.test.ts`): `content/` imports only itself; `sim/` only `sim/` and `content/`, no package, no clock, no browser; `audio/`, `input/`, and `render/` read the sim and never the scenes or each other. What several of them need sits beside them (`src/viewTransform.ts`, `sim/damageLevel.ts`). To let a layer reach somewhere new, change the table at the top of that test, on purpose.
- **What the game keeps in the browser goes through `gameStore()`** (`src/save/store.ts`, the shared core package's store): every key is `behemoth-protocol/<key>`, and a browser with no storage reads as nothing saved. No bare `localStorage` (the two left are the dev console's tweak store, which has its own interface, and mute moving its setting off a key from before the namespace).
- **Sound rolls `random`, never `Math.random`.** Every roll in `src/audio/` goes through `random` (`src/audio/random.ts`), so offline renders are seeded and repeat. The shared sound tooling and its rules are in [packages/sound](../../packages/sound/CLAUDE.md): read it before working on sound.
- **The orchestra has a second copy.** `band/Band.cpp` is `src/audio/music/orchestra.ts` ported to C++ for the sound package's DAW plugin ([band/README.md](band/README.md)). Change an instrument, a seat, the hall, or `BAND` and the same change is owed there, with the measurement its README names.
- **Sound work has its own page, the sound desk** (`sound.html`; `src/audio/desk.ts` is what is on it; FEATURES §13 "The sound desk"): pick a piece, set the fight by hand, see what the director plays and why, change any number, bring in a MIDI file. The orchestra's numbers are tables (`BUS`, `SEATS`, `BODY`, `HALL`, `PATCH` in `orchestra.ts`, named in `music/tables.ts`): a new number in an instrument goes in its table, not in the code, so the desk shows it. `?desk` plays a battle with the desk's saved session.
- **Content is data-driven:** weapons, enemies, chassis, add-ons, terrain, biomes, etc. are typed tables in `src/content/`. Game-wide tuning knobs (anything not per unit, weapon, chassis, etc.) all live in `src/content/tuning.ts`; don't scatter tuning numbers through sim code. Behaviors and projectile types are reusable pieces combined per unit or weapon.
- Sim code must not assume a camera view (a side-on battle mode may be added later). Hits report an abstract arc (front-left/front-right/rear/left/right/top).
- Chunky pixel art at a low internal resolution with integer scaling (`pixelArt: true`). Placeholder sprites are generated in code. The Behemoth is composed of independent component sprites.
- Saves: versioned JSON in `localStorage`; a run save (deleted on death) and a profile save (unlocks and NG+).
- **Screen text goes through `uiText`** (`src/render/uiText.ts`), never a bare `add.bitmapText`: it fits the string to a box (wraps with a `width`, clips at the screen's edge without one), so text can't run off the screen or out of its panel. Place what follows a paragraph with `below()`. After adding or changing UI text, run `npm run audit:text`. Layout math (wrap, clip, measure) is pure and lives in `src/render/textLayout.ts`.

## Every feature is testable from the dev console (user's rule, Dec 2026)
The dev console's **mission builder** (`Shift+\` in dev mode; FEATURES §1 "Mission builder") sets up any run, battle, loadout, weather, music, and dev switch, and launches it. **When you add a feature, make it reachable there in the same change:**
- Anything a test would want to set up at the start (a mode, a unit, a weapon, a condition, a knob, a state) gets a URL param in `src/params.ts` (`PARAM_DEFS`), parsed in `src/config.ts` and acted on where the game reads it. A plain value gets its builder control for free; a compound one names a `WidgetId` that `src/dev/builder.ts` draws (the typecheck enforces it). Content added to a table (`WEAPONS`, `ENEMIES`, `ADDONS`, `MODES`, …) shows up in the builder by itself, as long as the pickers stay derived from the tables.
- Anything to trigger mid-battle (spawn, damage, switch the weather) gets a lever in the dev console's live sections (`src/dev/console.ts`, `src/sim/dev.ts`).
- Add the param to FEATURES §1 "Practice URL parameters". `tests/dev/params.test.ts` fails when a declared param isn't parsed, or a table's ids aren't all offered.

## Core design rules that are easy to violate
- **Forward momentum:** the Behemoth never stops by choice and never reverses; braking only goes down to minimum speed. Nothing on the battlefield blocks it outright: obstacles are crushed, plowed through (damage scales with obstacle size and is reduced by ram gear), or deflected. There is no auto-scroll; the camera follows the Behemoth and never scrolls backward (sole exception: it eases back to center the Immobilized Behemoth for the last stand). Battles scroll vertically (the Behemoth drives up the screen); the sim stays camera-agnostic (sim +x = forward), and only `src/render/` maps it to screen-up.
- Speed (minimum, cruise, top) scales down with tread integrity, to a floor of half (`DEGRADE.treadSpeedFloor`) while any tread set works. Zero tread integrity = Immobilized = a stop and a doomed last stand.
- No single HP bar: component damage model. Reactor destroyed = a spectacular detonation that damages enemies and counts toward progression.

## Task tracking (docs/TODO.md and docs/FEATURES.md)
The user clears context regularly, so **[docs/TODO.md](docs/TODO.md) is the hand-off between sessions**. Whatever isn't written there is lost. **[docs/FEATURES.md](docs/FEATURES.md)** is the index of everything that's been built; the entries are in [docs/features/](docs/features/), one file per system (big systems in parts).
- **At the start of a session**, read docs/TODO.md to see what's in progress and what's next. Look up existing features, code pointers, and gotchas in the `docs/features/` files for the systems you touch (the index names them; or grep `docs/features/`).
- **TODO.md holds only open work.** Mark a task in progress when you start it. Add new tasks and follow-ups as they come up.
- **When a task is done, move it to FEATURES** in the same session, then delete it from TODO.md. Never leave checked-off items in TODO.md. File it in the `docs/features/` file for its game system (not by milestone), with the standard tag line (milestone · commit or `uncommitted` · `playtest: pending/approved/n/a` · SPEC sections), a short description of what it does, then key files, symbols, tuning, and gotchas (marked **Gotcha:**), and add its title to that file's line in docs/FEATURES.md. If it still needs the user's eyes, also add it to the top of [docs/PLAYTEST.md](docs/PLAYTEST.md) (the playtest queue: read it only when the user playtests). After committing, replace `uncommitted` with the commit hash. (`initial` marks work that landed before the history was flattened into the monorepo's first commit.)
- **Before a natural stopping point** (or whenever the user mentions clearing context), update the *Hand-off notes* in TODO.md: what was just done, what's half-finished, and the exact next step. **Replace, don't append:** the notes hold only the current state (a few bullets), so drop an entry once its work is in FEATURES and its next step is done or lives in a task or PLAYTEST.md. Implementation details go in FEATURES, not in the hand-off notes.
- Keep TODO.md short. Use milestones from SPEC §13 as headings and break the current milestone into concrete tasks; later milestones stay coarse until they're current. Remove stale notes rather than piling them up.

## Workflow
Follow the root [CLAUDE.md](../../CLAUDE.md): leave changes uncommitted and commit only when asked. Pushing to `main` deploys the public build.
