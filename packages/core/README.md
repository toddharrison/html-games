# @html-games/core

What the core of every game in this repository needs, written once: seeded random streams that each system rolls on its own, integer maths that gives the same answer on every machine, a hash of a game's state for checking that two runs went the same way, a fixed-tick frame loop, key and pointer handling, a small store over the browser's local storage, and the checks a game's tests run to keep its simulation deterministic.

It is built from the versions [Deadhead](../../games/deadhead/) and [Snowline](../../games/snowline/) each wrote for themselves, and gives the same numbers theirs do. [Results May Vary](../../games/results-may-vary/) is the first game built on it.

- `@html-games/core`: the streams, the maths, and the hash. Pure, safe in a game's simulation.
- `@html-games/core/platform`: the loop, keys, pointer, and store, for the page.
- `@html-games/core/guard`: the determinism and layer checks, for a game's tests (Node).

Rules, and what goes here versus in a game, are in [CLAUDE.md](CLAUDE.md); what each game could take from it is in [docs/REVIEW.md](docs/REVIEW.md).
