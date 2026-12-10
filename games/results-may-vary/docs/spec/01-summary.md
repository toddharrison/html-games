# 1. Summary

**Results May Vary** is a roguelike about a scientist the academy threw out, living under an island they have hollowed into a laboratory. The scientist splices animals into creatures no one has seen and builds devices in a fever that they cannot afterwards explain. To learn what a device does, they try it on a creature and watch. Some of what they learn is wonderful and some of it comes through the ceiling. With what works they send their specimens out to rob, frighten, and take over the world across the water; the world reads about it in the morning paper and sends people to stop them. One island, one seed, one life.

**The lab is ahead of its world.** Across the water it is the middle of the century: newsprint, the wireless, typewriters, telephones on desks, propeller aircraft. Under the island there is a sequencer that reads an animal's hereditary material as lettered blocks, and the scientist's technique, **directed transposition**, which cuts one block out and sets it into another animal (SPEC 9.6). Nobody on the mainland would know what they were looking at. The academy looked, called the methods unsound, and threw the scientist out. The grant application that starts every run (SPEC 4.4) is stamped REJECTED, and the reviewers' comments are where the player first reads why.

The island is a side-on cutaway, like an ant farm, with every level on screen at once: beach, jungle, and volcano above the sea line, the dug rooms below. Each day is planned in the morning with time stopped, then carried out by the specimens in real time while the player drives the scientist through the rooms and deals with what goes wrong. The outside world is sent and reported: outings leave in the evening and come back at dawn as loot, wounds, and a front page. The base is the one place that is played.

The game's arc is learning the seed's laws. Which component carries which principle, and which gene block carries which trait, is dealt fresh by each seed and learned only by trying. A run starts by tinkering blind and, if it lasts, ends by engineering on purpose: the win is a room-sized machine built on a principle the scientist has established, shown to the world (SPEC 17.3).

## 1.1 Facts

| | |
|---|---|
| Title | Results May Vary (`package.json` `title`) |
| Genre | Roguelike: base building, mad science, and defence, with the world off the island simulated and reported |
| Player | One scientist, driven directly in real time; specimens carry out a plan and are not steered (SPEC 2.4) |
| View | The island in side-on cutaway, every level on screen at once; zoom and scroll, fitting the whole island by default (SPEC 19.2) |
| Pace | Plan, then watch, then meddle (the user's call, in the user's words in SPEC 21): a morning with time stopped, a day in real time at 1×, 2×, or 4× with the player driving the scientist, a night that runs fast while the scientist sleeps (SPEC 4.2, 4.3) |
| The win | The Demonstration: a room-sized machine on an established principle, shown to the world, after which the capital gives in (SPEC 17.3) |
| Endings | The world gives in; the scientist flees in the escape craft (a lesser ending); the scientist is killed or taken; the base is lost (SPEC 4.6) |
| Death | Permanent. One run, one save, deleted at the end (SPEC 4.7) |
| Length | About 40 days and three hours of play *(tuning)*; the budget on the grant application moves it (SPEC 4.8) |
| Island | One island a run, made by simulated geology as a 2D cross-section: flows and ash, erosion, a reef, a freshwater lens, lava tubes, ore, hot rock over magma (SPEC 5) |
| World | A small region across the water: towns, a port, a capital, eight institutions, each knowing only what it has seen (SPEC 13). No real country, city, company, or person |
| Knowledge | Dealt by the seed and learned by trying: the laws of the components (SPEC 10.3) and the gene deal (SPEC 9.3). Nothing unknown is explained by the interface (SPEC 2.1) |
| Randomness | Seeded and deterministic: the same seed and the same inputs give the same run. The seed is the grant application's reference number, and can be shared (SPEC 4.4, 18.3) |
| Tone | Deadpan. The text is a lab report that never winks; B-movie violence, no gore (SPEC 19.4) |
| Look | A mid-century laboratory in an ant farm, drawn in code; creatures drawn from what their bodies express (SPEC 19.1) |
| Platform | Desktop browsers, mouse and keyboard |
| Stack | TypeScript 7, Vite 8, Vitest 5, Canvas 2D, no game framework; `@html-games/sound` (SPEC 18.1) |
| Slug, storage | `results-may-vary`; `localStorage` keys start `results-may-vary/` |
| Phases | Phase 1: the base played, outings sent and reported (SPEC 20.1). Phase 2 frames, playable outings among them (SPEC 20.2) |

## 1.2 Inspirations

The mad-science pictures of the 1950s and their creature features: a laboratory under a lamp, a switch thrown, something on the table that was not there before. Mid-century newspapers and their headlines. The flat voice of a lab report describing something that should not be described flatly.

From the repo's own games: Snowline's knowledge learned by trying, with what things do dealt fresh each seed (an idea Snowline credits to Tom Wham's board game *The Awful Green Things from Outer Space*, and this game takes the same way); Deadhead's interface as paperwork and objects in the world, and its one body doing one job at a time.

The game is an homage to the genre and an original work: its island, region, people, creatures, devices, and words are its own. The works it sits nearest to, and what may not come from each, are in SPEC 3.
