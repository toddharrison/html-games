# Results May Vary — TODO

The hand-off between sessions and the open checklist. Rules: SPEC 20.3. Update the hand-off notes after every task; when an item is done, its FEATURES entry holds it ([FEATURES.md](FEATURES.md); where it lives: [MAP.md](MAP.md)).

## Hand-off notes
- **The early look (SPEC 20.0) is built and committed (`2b25200`, 2026-12-11), not pushed:** the shared package, a generated island cut through with the base in its lava tube, the scientist walked by keys and click, the day and the night, the hook in the sim (the deal, the fever, Device N, trials, the notebook's rule, the test gone wrong), the jump-to scenes, and the tour. What each is: [FEATURES.md](FEATURES.md); where: [MAP.md](MAP.md). Nothing is saved: a reload returns to the form.
- **All of it is in and looked at (2026-12-11):** the papers (form, sheets, notebook: [features/06-papers.md](features/06-papers.md)) and the drawn bodies and beam ([features/07-bodies-drawn.md](features/07-bodies-drawn.md)) too. `npm run tour -w results-may-vary` takes every shot; the director has looked at them. The user has not played it yet: the playtest queue below.
- **Placeholders** (each marked in its file): the island's geology (M1), the base's layout rule (M1), the deck cut to 13 principles and 7 modifiers with growth always dealt (M5's plots), one form (the ray), four flaws, the first row of SPEC 11.8 only (walls, no ceiling, no spans).
- **Known limits:** a device is swapped by hand (take the mounted one down, set it on the workbench, take the other up); devices can't be taken apart, so the starting stock is all there is; a loose animal can't be loaded again, so after the test goes wrong no further kind can ink (ink first, break out second); kin can't be inked (only rats have others of their kind near); an inverted set, drain, or hide shows nothing; heat and freeze do no harm; the chamber, vestibule, and pen are a sealed run the scientist can't walk into. A fixture's id is its place in the list, and a breakout that takes the window renumbers those after it (features/05, Gotcha).
- **The exact next step:** M0, from what the early look left: the carried device and effects on cells (6), bodies' stats and cage tags (4), taking apart (5), harm, the fight rule, and death (9), the save (10), sound (11), pins, the dev panel, the golden replay, and the bot (12). The root `CLAUDE.md` and `README.md` entries are the director's.
- **Waiting on the user:** a read of the spec and the playtest queue below. Everything but the user's four calls is provisional (SPEC 21), each with a question (SPEC 22).

## The early look (SPEC 20.0): an MVP ahead of M0
Done when it plays in the browser from the form to an inked page, the repo's `npm test`, `npm run typecheck`, and `npm run build` pass, the site lists it, and the tour's screenshots have been looked at.
- [x] E1. **The shared package** for what every game's core needs (SPEC 18.12, Q63), with its own `CLAUDE.md`, docs, and tests. `packages/core/`; the review is its `docs/REVIEW.md`.
- [x] E2. **The workspace and the core**: the repo's fields and scripts, layers, named streams, the tick, commands, `run` and `replay`, pause and speeds, the guards. SPEC 18.1–18.5
- [x] E3. **The placeholder island and the starting base**: laid down in SPEC 5.2's order; the base's rooms and fixtures placed by rule. SPEC 5.1–5.3, 6.2, 6.3, 6.8
- [x] E4. **The cutaway**: the whole island in the window, the look of SPEC 19.1, sky by the hour, lit rooms, zoom, scroll, follow, the top strip, hover names. SPEC 19.1–19.3
- [x] E5. **The scientist**: keys and click, ladders, falls, using what is in front, the bed and the night. SPEC 7.1–7.3, 4.3
- [x] E6. **The hook**: components, the deal, the fever, Device N; a trial with the eye and the scale; the subject that outgrows the chamber. SPEC 10, 11.1–11.3, 11.8 (features/05, features/07)
- [x] E7. **The notebook**: Method, component and device pages, tallies, guesses, ink by the rule; the known guard. SPEC 11.4, 11.5, 18.6 (features/05, features/06)
- [x] E8. **The grant application**: applicant, reference number, the stamp, the comments. SPEC 4.4 (features/06)
- [x] E9. **Scenes and the tour**; the originality test and the deny list. SPEC 18.10, 3.5

### Playtest queue
`npm run dev -w results-may-vary`, then each link (add `&seed=<n>` for another island). Speeds 1/2/3, Space pauses, N the notebook, C follows, Home fits.
- **The form and the first sight:** [/](http://localhost:5173/): the form, its rejection, *Proceed regardless*; the whole island: does it read as a volcanic island cut through?
- **The lab:** [?scene=start](http://localhost:5173/?scene=start): every fixture recognisable at 32 px a cell (wheel in); hover names; walk by A/D and by click; climb by W/S.
- **The ladder:** [?scene=ladder](http://localhost:5173/?scene=ladder): the figure on the rungs.
- **The night:** [?scene=night](http://localhost:5173/?scene=night): the dark surface, the lit rooms; use the bed and watch the night run fast to 06:00.
- **The fever:** [?scene=bench](http://localhost:5173/?scene=bench): pick a core and modifiers by look, start it, walk away (it stops) and back (it resumes).
- **A trial:** [?scene=ready](http://localhost:5173/?scene=ready): run it; the door seals, the beam, the rat changes, the line. [?scene=result](http://localhost:5173/?scene=result): the result already in.
- **The test gone wrong:** [?scene=wrong](http://localhost:5173/?scene=wrong): the hole, the rubble, the loose animal wandering, the clock back to 1×, the notebook's line.
- **The notebook:** [?scene=notebook](http://localhost:5173/?scene=notebook): Method, an inked page, a page of tallies, a blank page, Device 2 part legible; pencil a guess in a margin.
- **The bodies:** [?scene=start](http://localhost:5173/?scene=start): wheel in to 32 px a cell: the scientist's coat and goggles walking and climbing, the rack's rats, the boar pacing in its pen; Home: is the coat still a pale figure at the fitted view?
- **The papers:** the form's register and its reviewers; the workbench sheet ([?scene=bench](http://localhost:5173/?scene=bench)); the console clipboard ([?scene=ready](http://localhost:5173/?scene=ready)); the notebook's tabs, tallies, and the scribbled blueprint line. Do they read as paper, a clipboard, a book?
- **The island's look, over several reference numbers:** the banded cone and its crater, the jungle on the windward side, the magma body (no longer an oval), the staircase of the flanks under the sea (Q13, and the drawing's sub-cell contours if it still reads as blocks).
- **The hook from scratch:** from the form, ink a core: try it on the rats *and* the animal (a dose-1 growth keeps the animal in the chamber). Then a second device with one modifier: take the first down at the console, set it on the workbench, take the other up. Pencil a guess in the notebook before it inks.

## M0: the bench (SPEC 20.1)
Done when the checklist works in the browser, the repo's `npm test` and `npm run typecheck` pass, and **at least one principle is established in a played session**.
- [ ] 1. **The workspace.** `package.json` (`name`, `title`, `description`, `"license": "UNLICENSED"`, scripts `build`, `test`, `typecheck`), Deadhead's tsconfigs, `vite.config.ts` (`base: './'`), `vitest.sweep.config.ts`, `index.html` with an in-development notice, the version stamp; `npm install` at the root; the root `CLAUDE.md` and `README.md` entries say it is a workspace; `docs/FEATURES.md` and `docs/MAP.md` begun. SPEC 18.1, 18.12, 20.3
- [ ] 2. **The core.** Layers; `sim/rng.ts` with named streams, `sim/math.ts`, `sim/hash.ts`; `GameState` as plain JSON; commands, `run` and `replay`; the tick and the frame loop; pause and the three speeds; the determinism guard. SPEC 18.2–18.5, 4.3
- [ ] 3. **The bench lab and the scientist.** The hand-drawn cross-section in `content/` (lab, test chamber, rat rack, bed, chalkboard, intercom point, lever) drawn as cells; the scientist walking by held keys and by click (`goto`), ladders, no jumping, falls; zoom, scroll, follow. SPEC 18.10, 7.1, 7.2, 18.4, 19.2, 19.3
- [ ] 4. **Bodies.** Lab rats and one caught island animal of another kind (from SPEC 9.1's stock), with their stats, size, and cage tags showing only what was seen or measured. SPEC 8.1–8.3, 8.8, 9.1, 18.10
- [ ] 5. **Components and the fever.** Looks, hums, and smells; the laws dealt on `laws` (8 of 25, 6 of 10, the fair deal); the workbench, the fever, Device N with hidden flaws from `fever`; taking apart. SPEC 10.1–10.3, 10.6, 10.8, 7.3
- [ ] 6. **The effect engine and the carried device.** The nine steps on bodies and cells; spread and flaws rolled on `trials`; picking up, the dial, using a device on what is in front, tested or not; the scientist on themself. SPEC 10.4–10.9, 7.4
- [ ] 7. **The test chamber.** Loading, mounting, the dose, a trial at the console; the scale; watchers; each trial's line, signs in words or numbers. SPEC 11.1–11.3, 6.3 (the chamber's fixtures)
- [ ] 8. **The notebook.** Method inked from the start; a page for each component kind and each device; tallies; ink by "three sightings, two kinds, one unknown"; blueprints inking line by line; pencilled guesses kept by the UI, outside `GameState`; the known guard. SPEC 11.4, 11.5, 18.6, 19.5 (row 4)
- [ ] 9. **A test gone wrong.** Out through the wall (cells to spoil), a subject loose, a subject turning on the scientist by the fight rule, kickback, a swap; harm, down, death, and the run ending as killed. SPEC 11.8, 16.1, 7.7, 4.6
- [ ] 10. **The form and the save.** The grant application's first fields (applicant, reference number), its REJECTED stamp and the reviewers' comments; the save envelope, one slot, export and import; the originality test and `src/content/deny.ts`. SPEC 4.4, 4.7, 18.7, 3.5
- [ ] 11. **Sound.** The cores' hums and the console's relays through `@html-games/sound`, every roll through `dice()`, with captions. SPEC 19.6, 10.2
- [ ] 12. **The playtest kit and the bot.** Scenes reached by commands, pins, the dev panel (reveal the laws, ink a page), `npm run tour`; one golden replay with the scientist driven by held keys; the bot's learning and told modes inking the laws on pinned seeds. SPEC 18.8–18.10

## Later milestones (SPEC 20.1)
- M1, the island: generated by its geology, the whole cutaway, the base's physics, the day and the night.
- M2, the plan: specimens at work by the chalkboard; dig and build orders, drills, the intercom, loyalty and revolt.
- M3, the vats: the gene deal, splicing, stability, hatching.
- M4, the world: the region, evidence and the answer, the boat and catalogue, the paper, outings.
- M5, heroes and the Demonstration: heroes, fights, plots, endings, the record.

## Waiting on the user
- A read of the spec, from [SPEC.md](SPEC.md).
- The questions most worth an answer first (SPEC 22): Q5 (the day's length: 3 or 5 real minutes), Q2 ("specimens", not the user's word for them), Q28 (the player picks a device's parts), Q29 (8 of 25 principles, the deck shown), Q40 (the mid-century world and the lab ahead of it), Q8 (the morning plan set from anywhere), Q61 (the milestone order).
