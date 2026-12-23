# TODO

Open work on the scripts' tools and the hand-off between sessions. See [../CLAUDE.md](../CLAUDE.md) for the rules. **Only open items live here:** what is built is in [FEATURES.md](FEATURES.md).

## Hand-off notes
- **Made 2026-12-23** in Behemoth's cleanup, step 4a ([its cleanup.md](../../../games/behemoth-protocol/docs/cleanup.md), step 4): the browser, `sleep`, and `serve` moved out of the sound package, and every script that took them from there takes them from here. Committed as `7ccc9a1`. Nothing any script prints or does changed.
- **The docs outside this package name it** (the root `CLAUDE.md`'s headless-browser rule and its Packages list, the games' and the sound package's docs), written the same day.

## Open work
- [ ] **`close()` takes its full 2 s, and a browser killed at exit leaves its profile behind** (FEATURES 2's gotchas): kept as they were in the move. A fix changes how long every script takes to end, so it is its own change, on the user's word.
- [ ] **Step 4b** (on the user's go; the brief is at `~/.claude/projects/-Users-todd-Projects-html-games/behemoth-cleanup/step4/briefs/4b-loader-and-printer.md`): a Node loader for a game's TypeScript (the stand-ins for what can't load in Node the game's to give) and the markdown table printer, in this entry beside what is here, and Behemoth's scripts on them.
