# Deadhead — TODO

The hand-off between sessions and the open checklist. Rules: SPEC 19.3. Update the hand-off notes after every task; when an item is done, its FEATURES entry holds it and it leaves this file (finished checklists and old hand-off notes: [features/00-build-log.md](features/00-build-log.md)). Also: [PLAYTEST.md](PLAYTEST.md) (what to look at, by feature), [KNOWN.md](KNOWN.md) (gaps found while building), [MAP.md](MAP.md) (what is built, and its files).

## Hand-off notes
- **Released:** 0.4.0 (2026-12-07, tag `deadhead-v0.4.0`). Save schema 28.
- **Built since, committed and merged to `main`, not pushed** (2026-12-07, the commit after `c2ae37a`, branch `deadhead-bots`): the bots for the ships and refits (item 15, the last of the ships' checklist; FEATURES §166-§169; SPEC 17.7). It holds a fix to the released game: a Mule's tow was never brought in or paid (a patch at the next release).
- **Where the code stands:** typecheck passes; `npm test` 1564 of 1564; the tour's full pass is clean (21 sections, 188 shots). Goldens `0c732ede` / `f8bef6d5`. The five standing bot runs: v2 0/10/10/0; v3 two 0/9/11/0; v4 alone 11/6/3/0 (328); v4 two 6/11/3/0 (401); the smuggler 11/7/2/0 (419).
- **The ships' checklist is finished** (items 1-15; it and the old notes are in the build log). Everything in it is provisional until the user answers Q77-Q104.
- **Measuring:** run what bears on the question in hand. An Open Sky bot run plays every seed to day 1800 (minutes; a class that can't pay, far longer): run one only when Open Sky is what is being asked.

## Next (by what it does to play)
- [ ] 1. **Hulls that can't be won in** (Q101). The keeper clears in a Tun 0 of 15, a Mule 0 of 9, a Mastiff 0 of 12, a Palfrey 0 of 10, a Bullock 1 of 15 (a Dray 6 of 20). Wants the user's word on which should be winnable, then the numbers (fuel burned against freight, a Tun's work, prices by class). SPEC 8.9, 8.9.1, 6; FEATURES §167.
- [ ] 2. **The ship trade's margin** (Q96, Q97, Q100). Trading up for hold ruined every keeper that did it (7 of 20); trading down to be clear came once in 20. SPEC 8.10; FEATURES §168.
- [ ] 3. **What a refit is worth** (Q87, Q104, Q88, Q98). 13 t for 496 marks clears her 50 days sooner; a Mastiff's 15 t becomes 63. SPEC 8.12; FEATURES §168.
- [ ] 4. **A way out when it has gone wrong** (Q103, Q99, Q102). Nobody about to be repossessed could sell up; an Open Sky run with no cash and no credit lies in port for good. SPEC 8.10, 4.5, 4.6.
- [ ] 5. **Two ways the keeper dies that a player would too** (KNOWN.md): casting off with a fault that came in port; rations out on a long leg. Most of the bots' deaths in every class.
- [ ] 6. **The rest of the ships' questions** (Q77-Q86, Q89-Q95), and the seven plans, each waiting on the user's eye (`docs/ships.md`, `/builder.html?ship=<class>`; how a plan is redrawn: the build log's notes of 2026-12-07, "How a plan was drawn").

## Open from earlier lists
- [ ] **More games at the card table** (the user: liar's dice too): liar's dice first (among people, no house), then a house game of pure odds; then cheating, crew gamblers, staking cargo or the ship, sound. SPEC 7.7.
- [ ] *Left of the law at the tables:* an arrest at a raid where she is wanted; the others minding who was there; an informer she knows costing trust; the bots at a table.
- [ ] *Her post, if the playtest asks:* a file of everything sent; a sound when post is picked up; a bill's envelope clearing itself once paid.
- *Left from finished items, one line each* (built when asked or a playtest wants them): more tunes, a volume, tunes for places (§132); a hand asking for a tool, a gift that is theirs (§124, Q75); the chart's layers kept, pinch to zoom (§127); the bots standing drinks, the market report's wrap checked (§130, Q74); masters in the bar, speaking a hull (§108); raiders and cutters as hulls, ransom, bounties, bands ending (§110, §111); a rush drawing hands, a ghost port's look, her lender failing (§112); the course bending to a moving port (§113); comets, a dark beacon, a rough entry (§114); unplanned way-station calls, credit at the pumps (§117).

## Waiting on the user
- The playtest ([PLAYTEST.md](PLAYTEST.md)) and answers to Q64-Q66, Q69, Q70, Q74, Q75, Q77-Q104 (SPEC 21; next question Q105); the band heard (§132).
- When the Mule's fix is released (a push to `main` deploys; a patch bump first).
- Whether the in-development notice comes off (Q13, Q1).
