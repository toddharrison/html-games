# Results May Vary — TODO

The hand-off between sessions and the open checklist. Rules: SPEC 20.3. Update the hand-off notes after every task; when an item is done, its FEATURES entry holds it ([FEATURES.md](FEATURES.md); where it lives: [MAP.md](MAP.md)).

## Hand-off notes
- **M0's first pass is built and committed (`30d1b39`, 2026-12-11), not pushed.** On the early look (`2b25200`): the step up, crawling and stooping, the thing in hand and the ray fired from it, effects on cells and doors, held air, taking apart, the deck at 17 principles, kickback and scald, harm, the fight rule, the bolt, death and the ending's file copy, *Withdraw the application*, the swap driven, the save, sound and captions, cage tags and the hand's tag, pins and the bot, the dev panel, replay, 17 scenes, the goldens; and the first playtest's fixes (item 14). What each is: [FEATURES.md](FEATURES.md) (09–14 are new); where: [MAP.md](MAP.md).
- **Gates at the hand-off, run by the director:** repo `npm run typecheck`, `npm test` (this game: 37 files, 872 tests, about 1.2 s), `npm run build`; this game's `tour` (38 shots, no page error), `bot -- --check`, `repin -- --check` (15 pins), `check:save` (the browser: reload, die, withdraw). The director has looked at the shots (`renders/tour/`, `renders/drawn/`, `renders/page/`, `renders/check/`). Nobody has read the code as a review; nobody has heard the sound.
- **The simplify pass is done** (sonnet, three rounds) over every TypeScript file the build changed; the five CSS files were not read.
- **The exact next step, with the user:** the design pass for the hands-on workbench (item 13, Q66), then the scientist's panel (item 15, Q67). Item 16 (the stapled proposal) when it suits. At the commit: the root `README.md` entry.
- **Small things known and left:** a swap leaves the held device with the mind, drawn on nobody, its hum at the driven body (decide: dropped at the feet, or kept in the scientist's own body's hand); the swapped strip lines sit in `text/papers.ts` and belong in `text/scientist.ts`; a crawling scientist's beam starts at a standing figure's muzzle; `sim/path.ts` names its walk and climb rates the wrong way round (costs are right); [features/05-hook.md](features/05-hook.md) says in one place that fixtures are renumbered after a breakout (they aren't); sound passes through held cells as through air; `?scene=tags` doesn't open a tag itself; the dev panel lacks SPEC 18.10's pass days, spawn a hero, flood a room.
- **For the user's playtest to settle (nothing tuned; `renders/bot/report.txt`, 30 learning runs to day 10, rerun after item 14):** 12 end killed, every one after a breakout: when the bolt's hour is up a loose boar (temper 7) comes back and kills; 2 end stuck (9 before the stoop rule); 16 are still going. A scientist grown three steps is stuck in a two-row lab but not a three-row one. Damp, fix, swap, haste, mend, and kin never inked for the bot.
- **Placeholders** (each marked in its file): the island's geology and the base's layout rule (M1), the deck at 17 of 25 and 7 of 10 with growth always dealt, one form (the ray), six flaws, effects on cells only where M0 has what they need, the ending's file copy for the front page and abstract, Withdraw for the escape craft.
- **Waiting on the user:** a read of the spec; the playtest queue below; Q65–Q69 (SPEC 21's top two blocks).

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
- **The hand:** [?scene=hand](http://localhost:5173/?scene=hand): a ray in hand, dial at 2, facing the rack. Does the tag at the foot of the screen read as a tag? R or the tag's dial; G sets it down and takes it up; F or a click fires at a rat, at rock, at a door; a click on the scientist turns it on themself.
- **A cell changed by a ray:** [?scene=cells](http://localhost:5173/?scene=cells) (opens paused): a cell of air beside the scientist held solid by a set ray, still flashing. Does it read as glassy air? Space: it holds 20 minutes a step, then lets go.
- **Cage tags:** [?scene=tags](http://localhost:5173/?scene=tags): hover and click the rack: the rat weighed after its trial, its line, the others unseen. Then the pen.
- **A fight:** [?scene=fight](http://localhost:5173/?scene=fight) (opens paused on the boar's first blow): the scientist hurt in the figure and the strip's line. Space: the lunges, the flash on a hit. Is it readable? Is the bolt's hour before it ([?scene=wrong](http://localhost:5173/?scene=wrong)) enough?
- **The scientist down:** [?scene=down](http://localhost:5173/?scene=down) (opens paused): lying flat, the strip's line; Space: the next blow.
- **The ending:** [?scene=ending](http://localhost:5173/?scene=ending): the 3-second hold, then the file copy, TERMINATED, the last line; *New application*.
- **Swapped into a rat:** [?scene=rat](http://localhost:5173/?scene=rat): the player drives the rat in the power room (no ladders, no stations, no hands); the scientist's body runs from it. Is it clear which body is the player's? It changes back after 2 hours a step.
- **Grown and stooped:** [?scene=stoop](http://localhost:5173/?scene=stoop): the scientist a cell too tall, kneeling at the workbench, recharging slower; walk off: crawling.
- **The step up:** in any run, walk onto a one-cell ledge by key and by click.
- **Carrying a rat:** click the rack, walk to the console, load it from the hand.
- **Taking apart:** at the workbench sheet.
- **The save:** play, reload: the run is back, paused. The notebook's inside cover: file a fair copy, *Withdraw the application*. The folder on the form's blotter takes a filed copy.
- **Sound:** the hums by the cabinet and in the hand ([?scene=hand](http://localhost:5173/?scene=hand)), the relays, the breakout, the captions, the switch on the strip. Nobody has heard any of it.
- **The bot's report:** `npm run bot -w results-may-vary`, then `renders/bot/report.txt`.

## M0: the bench (SPEC 20.1)
Done when the checklist works in the browser, the repo's `npm test` and `npm run typecheck` pass, and **at least one principle is established in a played session**.
- [x] 1. **The workspace.** `package.json` (`name`, `title`, `description`, `"license": "UNLICENSED"`, scripts `build`, `test`, `typecheck`), Deadhead's tsconfigs, `vite.config.ts` (`base: './'`), `vitest.sweep.config.ts`, `index.html` with an in-development notice, the version stamp; `npm install` at the root; the root `CLAUDE.md` and `README.md` entries say it is a workspace; `docs/FEATURES.md` and `docs/MAP.md` begun. SPEC 18.1, 18.12, 20.3
- [x] 2. **The core.** Layers; `sim/rng.ts` with named streams, `sim/math.ts`, `sim/hash.ts`; `GameState` as plain JSON; commands, `run` and `replay`; the tick and the frame loop; pause and the three speeds; the determinism guard. SPEC 18.2–18.5, 4.3
- [x] 3. **The bench lab and the scientist.** The hand-drawn cross-section in `content/` (lab, test chamber, rat rack, bed, chalkboard, intercom point, lever) drawn as cells; the scientist walking by held keys and by click (`goto`), ladders, no jumping, falls; zoom, scroll, follow. SPEC 18.10, 7.1, 7.2, 18.4, 19.2, 19.3
- [x] 4. **Bodies.** Lab rats and one caught island animal of another kind (from SPEC 9.1's stock), with their stats, size, and cage tags showing only what was seen or measured. SPEC 8.1–8.3, 8.8, 9.1, 18.10
- [x] 5. **Components and the fever.** Looks, hums, and smells; the laws dealt on `laws` (8 of 25, 6 of 10, the fair deal); the workbench, the fever, Device N with hidden flaws from `fever`; taking apart. SPEC 10.1–10.3, 10.6, 10.8, 7.3
- [x] 6. **The effect engine and the carried device.** The nine steps on bodies and cells; spread and flaws rolled on `trials`; picking up, the dial, using a device on what is in front, tested or not; the scientist on themself. SPEC 10.4–10.9, 7.4
- [x] 7. **The test chamber.** Loading, mounting, the dose, a trial at the console; the scale; watchers; each trial's line, signs in words or numbers. SPEC 11.1–11.3, 6.3 (the chamber's fixtures)
- [x] 8. **The notebook.** Method inked from the start; a page for each component kind and each device; tallies; ink by "three sightings, two kinds, one unknown"; blueprints inking line by line; pencilled guesses kept by the UI, outside `GameState`; the known guard. SPEC 11.4, 11.5, 18.6, 19.5 (row 4)
- [x] 9. **A test gone wrong.** Out through the wall (cells to spoil), a subject loose, a subject turning on the scientist by the fight rule, kickback, a swap; harm, down, death, and the run ending as killed. SPEC 11.8, 16.1, 7.7, 4.6
- [x] 10. **The form and the save.** The grant application's first fields (applicant, reference number), its REJECTED stamp and the reviewers' comments; the save envelope, one slot, export and import; the originality test and `src/content/deny.ts`. SPEC 4.4, 4.7, 18.7, 3.5
- [x] 11. **Sound.** The cores' hums and the console's relays through `@html-games/sound`, every roll through `dice()`, with captions. SPEC 19.6, 10.2
- [x] 12. **The playtest kit and the bot.** Scenes reached by commands, pins, the dev panel (reveal the laws, ink a page), `npm run tour`; one golden replay with the scientist driven by held keys; the bot's learning and told modes inking the laws on pinned seeds. SPEC 18.8–18.10
- [ ] 13. **The workbench, hands-on, and the other forms** *(the user's call, first playtest)*. **A design pass with the user first (Q66)**: parts handled, attached, and turned; tools that read a component; tape; a build wired wrong going up; what that does to the fever's flaws and its time on the clock; how the bot builds. Then build it, with the emitter, collar, injector, and trap as things made at it, each mounted, carried, fitted, or set as SPEC 7.4 and 10.6 say; the chamber's arm. SPEC 10.1, 10.6, 10.8, 7.3, 7.4, 11.1
- [x] 14. **The first playtest's fixes.** A grown scientist stoops at stations, slower, and climbs where the shaft fits (SPEC 7.1; today one step of growth is refused every station); a body that outgrows its rack or pen is out of it, and a rack takes back only what shares a cell (SPEC 8.8); no body takes clicks beyond its drawn shape; the signature written a stroke at a time, in order, for a typed name too, and not written again on the stamped copy (SPEC 4.4); the opening: the whole island, a hold, then in on the base, any key ending it (SPEC 19.2); the clock stopped through the ending's hold; the small things in the hand-off notes. SPEC 4.4, 7.1, 8.8, 19.2
- [ ] 15. **The scientist's panel** *(the user's call, first playtest)*. A short design pass (Q67), then build: the foot of the screen, with the face reacting and showing harm, and what is carried; the hand's tag and the strip's health line move into it. SPEC 19.2, 19.5, 7.7
- [ ] 16. **The application's stapled proposal** *(the user's call, first playtest)*: the scientist's own messy sheaf on the academy's form, drawn from the seed. The look now; its pages are where the run's options go as milestones add them (the user's, 2026-12-11), the plots' at M5. SPEC 4.4, 19.5 (row 1)

## Later milestones (SPEC 20.1)
- M1, the island: generated by its geology, the whole cutaway, the base's physics, the day and the night; weather's first part: the sky, rain, lightning, wind, and what rain does to water (SPEC 5.9, the user's ask); the tube's height made readable from its flow.
- M2, the plan: specimens at work by the chalkboard; dig and build orders, drills, the intercom, loyalty and revolt.
- M3, the vats: the gene deal, splicing, stability, hatching; splicing hands-on, designed with the user from what the workbench showed (SPEC 9.6).
- M4, the world: the region, evidence and the answer, the boat and catalogue, the paper, outings; weather's second part: storms and the world's comings and goings, the forecast in the paper (SPEC 5.9).
- M5, heroes and the Demonstration: heroes, fights, plots, endings, the record.

## Waiting on the user
- A read of the spec, from [SPEC.md](SPEC.md).
- **The hands-on workbench (Q66):** the design pass, before item 13. Then the scientist's panel (Q67).
- The questions most worth an answer first (SPEC 22): Q5 (the day's length: 3 or 5 real minutes), Q2 ("specimens", not the user's word for them), Q28 (the player picks a device's parts), Q29 (8 of 25 principles, the deck shown), Q40 (the mid-century world and the lab ahead of it), Q8 (the morning plan set from anywhere), Q61 (the milestone order).
