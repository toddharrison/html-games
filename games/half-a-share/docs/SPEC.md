# Half a Share — Game Specification (index)

Status: **draft 3, 2026-12-17. M0 is in progress** ([TODO.md](TODO.md)). Every question (Q1–Q30) has been answered by the user; what is still marked *provisional* or *(tuning)* in a section is a smaller working call ([spec/15-decisions.md](spec/15-decisions.md), [spec/16-questions.md](spec/16-questions.md); Q32 and Q33 are open). The build order is in [spec/14-milestones.md](spec/14-milestones.md); the next step is in [TODO.md](TODO.md).

The spec is split **one file per section** in [spec/](spec/), so a session reads only what its task needs. Section numbers (`SPEC 9.3`, `Q14`) are what code comments and the other docs cite. Paths are relative to `games/half-a-share/`. The repo-wide rules are in the root [CLAUDE.md](../../../CLAUDE.md).

## Where to look

| § | File | What it covers | Read it when |
|---|---|---|---|
| 1 | [spec/01-summary.md](spec/01-summary.md) | The pitch, the facts table, inspirations | Once |
| 2 | [spec/02-pillars.md](spec/02-pillars.md) | The nine pillars and what each rules out | Settling a design argument |
| 3 | [spec/03-originality.md](spec/03-originality.md) | The nearest works and what stays theirs; words | Writing any text, names, or content |
| 4 | [spec/04-structure.md](spec/04-structure.md) | World, hireling, expedition; an expedition step by step; endings; careers; the long aim; length | Run structure, saves, endings |
| 4.8 | [spec/04-game.md](spec/04-game.md) | **The game in the hireling's hands** (a draft from the user's calls of 2026-12-18): what there is to spend, the mission, what the hireling may take, where the decisions are, the count | Deciding what to build next, anything about what the player is actually playing |
| 5 | [spec/05-time.md](spec/05-time.md) | The turn, **turns and running and the switch (5.2)** | Anything timed, input, the clock |
| 6 | [spec/06-hireling.md](spec/06-hireling.md) | Who they are, the body, **hands and load (6.3)**, actions, **stats and growth (6.5)**, standing, guides | Driving the hireling |
| 7 | [spec/07-party.md](spec/07-party.md) | Callings, minds, how a party decides, **orders (7.4)**, goals, loot, the fence, and payday, other parties, from the town and the road | Adventurers |
| 7.9 | [spec/07-party-m0.md](spec/07-party-m0.md) | M0's party of three: who, where they go, **following the light**, the four orders, opinion | The party in M0 |
| 8 | [spec/08-deep.md](spec/08-deep.md) | **The history laid down (8.1)**, levels, what lasts and the shift, **bad air (8.4)**, creatures, traps, loot, **what it looks like (8.7)** | Generating or changing the Deep, drawing it |
| 9 | [spec/09-light-magic.md](spec/09-light-magic.md) | **Light (9.1)**, **flame to manage (9.2)**, **the draw (9.3)**, hedge knacks, why, magic things | Light, magic |
| 9.7 | [spec/09-draw-m0.md](spec/09-draw-m0.md) | M0's draw: **taking from a flame**, the spill and the pale, when Ivaine casts, calling the flame over | The draw in M0, anything that takes light from a flame |
| 10 | [spec/10-fights.md](spec/10-fights.md) | Whose fight it is, **the one rule (10.2)**, what a hireling can do, death | Any fight |
| 10.5 | [spec/10-fights-m0.md](spec/10-fights-m0.md) | M0's creatures and fights: the tapper and the snuff-moth, the one rule's anchors, how the three fight, strike and bind, down and coming round, **how an expedition ends** | Creatures, fights, and endings in M0 |
| 11 | [spec/11-word.md](spec/11-word.md) | **The Companion (11.1)**, margins and the house copy, the table, marks and soot, the dead, editions, the cant | New game plus, anything passed between hirelings |
| 12 | [spec/12-presentation.md](spec/12-presentation.md) | **The look and the light (12.1)**, the screen, the things in the world, the voice, sound, controls | Drawing, UI, text, sound |
| 12.7 | [spec/12-screen-m0.md](spec/12-screen-m0.md) | M0's screen: **the bearer (the hands strip)**, the party's faces, the clock and settings, a button for every key | The strips, the clock, buttons, settings in M0 |
| 12.8 | [spec/12-faces.md](spec/12-faces.md) | The face-maker: a face from a recipe of parts, **what fits what**, a person from a seed, the three of M0 as the first recipes, the contact sheets, its stages | Faces, anyone generated who has one |
| 13 | [spec/13-technical.md](spec/13-technical.md) | Stack, layers, determinism, turns and the bot, saves, checks, **light in the sim and on screen (13.7)**, **shared packages (13.8)** | Any code change |
| 14 | [spec/14-milestones.md](spec/14-milestones.md) | M0–M6 and what "done" means; how work is tracked | Planning |
| 15 | [spec/15-decisions.md](spec/15-decisions.md) | Every decision, dated, newest first, the user's or provisional | Checking why something is so |
| 16 | [spec/16-questions.md](spec/16-questions.md) | Every provisional call with the option taken for now | Raising or answering a question (the next is Q34) |

## Numbers
Every number marked *(tuning)* is a starting value: build it as written, measure it with the bot (SPEC 13.4), report what it found, and change it only when the user asks.

## Keeping it tidy
- A design decision made in conversation goes into the section file it changes **and** a dated row in [15-decisions.md](spec/15-decisions.md). A new question goes in [16-questions.md](spec/16-questions.md) with the next number.
- **Keep docs small.** A section file past about 120 lines is split into `NN-name-part.md` files listed above.
- Bump the draft number and the status line when a round of decisions lands.

## Draft history
- **Draft 1 (2026-12-17):** the whole design, from the user's pick of the idea and seven calls.
- **Draft 3 (2026-12-17):** the user answered every question one at a time: the title *Half a Share* (the folder renamed), nine pillars, a lasting world, taking up arms earned by coming up, one great expedition to the bottom, wounds with places, nerve and trade skills, the dug works varying by world, the fence with a price, one hireling a party, guides by depth and word, living things and magical beauty.
- **Draft 2 (2026-12-17):** stats; the user's notes (light as the key idea, the draw by distance and strength, the fence, the cant, guides, strangers, a beautiful Deep); WebGL for the light; shared packages; go-ahead on the provisional calls; M0's checklist.
