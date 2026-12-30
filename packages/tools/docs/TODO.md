# TODO

Open work on the scripts' tools and the hand-off between sessions. See [../CLAUDE.md](../CLAUDE.md) for the rules. **Only open items live here:** what is built is in [FEATURES.md](FEATURES.md).

## Hand-off notes
- **Made 2026-12-23** in Behemoth's cleanup, step 4a (its `docs/cleanup.md`, step 4; the file was deleted on 2026-12-29 with every step done, and is in git at `c999333`): the browser, `sleep`, and `serve` moved out of the sound package, and every script that took them from there takes them from here. Committed as `7ccc9a1`. Nothing any script prints or does changed.
- **The docs outside this package name it** (the root `CLAUDE.md`'s headless-browser rule and its Packages list, the games' and the sound package's docs), written the same day.
- **Step 4b, Dec 23 (`26bb353`):** the loader (`loadGame`) and the table printers (`printTable`, `printColumns`) added beside them (FEATURES 4 and 5), and Behemoth's measuring scripts, benches, and text audit on them and on `serve`, every one printing what it printed before but its timings and the weapon lab's stray `WebSocket server error` line, gone (FEATURES 4's gotcha). The docs outside this package follow (the root `CLAUDE.md`'s line, Behemoth's features entries and SPEC §12).

## Open work
- [ ] **`close()` takes its full 2 s, and a browser killed at exit leaves its profile behind** (FEATURES 2's gotchas): kept as they were in the move. A fix changes how long every script takes to end, so it is its own change, on the user's word.
