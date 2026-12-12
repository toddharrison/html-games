# 20. Milestones

Each milestone ends playable, tested, and deployable. "Done" means: its list works in the browser, `npm test` and `npm run typecheck` pass from the repo root, FEATURES.md has its entries, MAP.md its files, and the user has playtested it or it is in the playtest queue. The order is *(provisional, Q61)*: the hook is proved on its own, in a small lab, before the island is dug.

## 20.0 The early look (an MVP, before M0)
Asked for by the user on 2026-12-11 *(the cut is provisional, Q62)*: something to look at and walk about in, with the hook once through. It makes the workspace (M0's first item) and leaves M0–M5 to finish what it stands in for.

| Built for real | A placeholder, marked as one | Left out |
|---|---|---|
| The workspace; layers, named streams, the tick, commands and replay; the guards and the originality test | **The island**: laid down cheaply in SPEC 5.2's order (seafloor, flows and ash, the crater, the reef, sand and soil, a tube and a sea cave), drawn as SPEC 19.1 says. No water, heat, or ore in the sim; M1 replaces it | Saves; sound; the morning; the bot, goldens, pins, the dev panel |
| The whole cutaway in the window; zoom, scroll, follow; the top strip; the sky by the hour; lit rooms | **The starting base** (SPEC 6.8) placed by a simple rule, every fixture drawn and named; only the workbench, the console, the rat rack, the holding pen, and the bed do anything | Digging, power, water, air, fire; specimens at work; splicing; the world; heroes |
| The scientist: walking by keys and by click, ladders, no jumping, falls; pause and the three speeds; the day's clock and the night asleep | **The deal**: SPEC 10.3's rule over only the principles and modifiers the early look can enact and show; **one form**, the ray; **flaws** from the few that need nothing unbuilt | Carried devices used from the hand; every other form; effects on cells |
| The fever at the workbench; a trial at the console with the eye and the scale; the notebook with Method, component and device pages, tallies, guesses, and ink by SPEC 11.5 | **A test gone wrong**: only the subject that outgrows the chamber and breaks out; it wanders. **The grant application**: applicant, reference number, the stamp, and comments from a short table | Harm to the scientist, fights, death, endings |

Scenes (`/?scene=`) and a screenshot tour come with it, as SPEC 18.10 asks of every feature.

## 20.1 Phase 1: the island laboratory

| | Name | Done when | SPEC |
|---|---|---|---|
| **M0** | **The bench** | The workspace meets the repo's rules: `package.json` (scripts `build`, `test`, `typecheck`; `name`, `title`, `description`, `"license": "UNLICENSED"`), `base: './'`, an in-development notice on the page, the version stamp; the root `CLAUDE.md` and `README.md` entries say it is a workspace. Layers, the named streams, the tick and the frame loop, commands and replays, the save envelope (one slot) are in place, with the determinism guard, the known guard, one golden replay, and the originality test with its deny list. The grant application's first fields (applicant, reference number) and its REJECTED stamp start a run in **the bench lab**: lab rats and one caught island animal of another kind. The scientist walks, climbs ladders, never jumps, falls, and works the workbench, the console, and the bed; pause and the three speeds. Components hum and smell; the laws are dealt; the fever makes Device N with hidden flaws; a device is carried and used, tested or not; trials at the console with the scale; the notebook with Method, component and device pages, tallies, pencilled guesses, and ink by the rule. A test can go wrong: out through the wall, a subject loose, a subject turning on the scientist by the fight rule, the scientist changed or killed. The bot's learning and told modes ink the laws on pinned seeds. **At least one principle is established in a played session.** Scenes, the dev panel, and the tour from the start. | 3.5, 4.3, 4.4, 4.7, 7.1–7.4, 7.7, 8.1–8.3, 8.8, 10, 11.1–11.5, 11.8, 16.1, 18.1–18.10, 19.2, 19.3, 19.6 (hums and captions) |
| **M1** | **The island** | An island is made from the seed by its geology and passes SPEC 5.8's checks over a sweep of 1,000 seeds; the whole cutaway fits the window and zooms; rock, water, the lens, heat, and ore drawn from the cells; the habitats and their animals. The starting base is placed in its lava tube and fitted, and the scientist lives in it: the day's phases, the morning with time stopped and the shift bell, the night's fast pace, the bed, the alarm clock and what wakes them, saved each dawn. The base's physics run: seepage and flooding, pumps, air and stale air, heat, fire, smoke, spans and cave-ins, power and the fuse board, blackouts. The dev panel digs and floods; specimens don't yet. | 4.1–4.3, 4.5, 4.7, 5, 6.1–6.8, 7.5 (doors and switches), 7.6, 19.1, 19.2, 19.5 (the sign, the alarm clock, the fuse board) |
| **M2** | **The plan** | Specimens are whole bodies with needs, temperament, wits, loyalty, and memory, shown on cage tags and in the register. The chalkboard roster and its jobs; dig and build orders as chalk; spoil hauled and dumped; fixtures fitted by builders; the IN CASE OF cards, levers, bells, and drills; the intercom; meddling by day at the board; refusal, turning, and revolt; live and fish traps; giveaways counted each day. The plan, watched, holds or fails on its own. | 6.1, 6.7, 6.9, 7.5, 8, 12, 16.2, 16.3 |
| **M3** | **The vats** | The stock and the gene deal; samples by swab; the splicing bench and the sequencer's blocks; stability; the vats and hatching; block pages ink by SPEC 9.3's rule; the scientist's own genes and ambition; vat labels. A spliced specimen does what its numbers say (SPEC 9.9 as a test). | 8.2, 8.7, 9, 11.4 |
| **M4** | **The world** | The region and its history; the eight institutions; files, leads, grievance, where and who; the answer in order; the supply boat, the catalogue and order form, money, and the trail; the morning paper and the wireless; outings sent and resolved off screen, the chart of the strait, the dock slip, the front page; specimens lost or taken. Police, the reporter, patrols, soldiers, and the navy move, and the paper shows it. | 13, 14, 16.7, 19.5 (the paper, the catalogue, the chart, the slip, the corkboard) |
| **M5** | **Heroes and the Demonstration** | Heroes with reasons and methods arrive, search, get in, and end killed, driven off, or taken; Reviewer 2; captives as hostages, samples, and subjects; heroes with powers; traps, doors, the layout, the bolt-hole, the escape craft; breaches; the base lost. The plots and their stages, the programme of work, the invitation, the Demonstration; every ending, the final front page, the abstract; the record of programmes, disciplines, budgets, and unlocks. The bot plays whole runs on each budget and its report says how long they last. | 4.4–4.8, 11.6, 11.7, 15, 16, 17, 18.9 |

**From the first playtest (2026-12-11):** the hands-on workbench (SPEC 10.1) is designed with the user and built inside M0, with the other forms; the scientist's panel (SPEC 19.2) too. Splicing's hands-on bench is M3's. Weather (SPEC 5.9) comes in two parts, M1 and M4.

The grant application (SPEC 4.4) starts at M0 with the applicant and the reference number, and each later milestone adds the fields for what it builds. Sound (SPEC 19.6) grows the same way: each milestone adds what its systems make heard.

## 20.2 Phase 2 frames
Each starts with a design pass with the user. Nothing in phase 1 depends on them.

| Frame | Adds | SPEC |
|---|---|---|
| **Playable outings** | The target drawn as a cutaway like the base; the team carrying out an outing plan of its own, by the same fight and noticing rules, on screen | 14 |
| **A waking volcano** | The magma rising over a run: hotter rock, the crater smoking, an eruption the base must live through | 5.5 |
| **The sea and the lens moving** | Tides and storm surge; the freshwater lens drawn down by pumping | 5.1, 5.4 |
| **Breeding** | Specimens that breed, from the catalogue's sexed rats up | 8.7 |
| **Music** | A small mid-century studio band of the game's own, seldom and hushed for anything to listen for | 19.6 |
| **Drawn art** | Art beyond what code draws, if code falls short | 19.1 |

## 20.3 Working through a milestone
The user clears context often. Whatever is not in the docs is lost, so the docs are kept current **as the work goes**, and kept small so a fresh session reads little.

**[TODO.md](../TODO.md) is the hand-off and the checklist.**
- **Hand-off notes** at the top, ten lines at most: what was just finished, what is half-done and in what state, and the exact next step. **Update them after every task**, not only at the end of a session.
- **The current milestone is a checklist** (`- [ ]`), written before any of its code. Each item is something one session can finish and test, with the SPEC sections it needs. Tick an item (`- [x]`) when it works and is tested. Mark the one in progress.
- Ticked items stay until the milestone is done; then the milestone collapses to one line with its date. Later milestones stay one line each until they are current.
- A **playtest queue** lists what needs the user's eyes, with how to see it. New tasks found along the way go on the list at once.

**`docs/FEATURES.md` is what has been built** (started at M0), filed by game system. Each entry: a tag line (milestone · commit or `uncommitted` · `playtest: pending/approved/n/a` · SPEC sections), two or three lines on what it does, the key files and symbols, tuning values, and anything that bit (**Gotcha:**). Written in the same session the item is ticked.

**`docs/MAP.md` is where it lives** (started at M0): one entry a milestone or item, in the order built, with its files and its FEATURES entries. `CLAUDE.md` keeps the rules and a few lines of status; a thing built adds an entry to the map, and to `CLAUDE.md` only a rule the code now relies on.

**Keep every doc small.** Notes, not narrative: no history of how something came to be, no restating the spec, no code the file itself shows. A doc past about 120 lines is split by topic, with an index, as the spec is.

**A session starts** with the hand-off notes, then only the spec sections and FEATURES entries the next item names.
