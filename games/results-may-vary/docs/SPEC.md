# Results May Vary — Game Specification (index)

Status: **draft 1, 2026-12-09. Nothing is built.** The premise and four calls are the user's (2026-12-09); everything else is provisional until the user has read it ([spec/21-decisions.md](spec/21-decisions.md), [spec/22-questions.md](spec/22-questions.md)). The build order is in [spec/20-milestones.md](spec/20-milestones.md); the next step is in [TODO.md](TODO.md).

The spec is split **one file per section** in [spec/](spec/), so a session reads only what its task needs. Section numbers (`SPEC 10.7`, `Q33`) are what code comments and the other docs cite. Paths in the spec are relative to `games/results-may-vary/`. The repo-wide rules are in the root [CLAUDE.md](../../../CLAUDE.md).

**Phase 1** (M0–M5) is the island laboratory played, with the world off the island sent to and reported. **Phase 2** adds playable outings and the frames in SPEC 20.2; each gets a design pass with the user before it starts.

## Where to look

| § | File | What it covers | Read it when |
|---|---|---|---|
| 1 | [spec/01-summary.md](spec/01-summary.md) | The pitch, the facts table, inspirations | Once |
| 2 | [spec/02-pillars.md](spec/02-pillars.md) | The eight pillars and what each rules out | Settling a design argument |
| 3 | [spec/03-originality.md](spec/03-originality.md) | The nearest works, what may not be taken, **the deny list (3.5)** | Writing any text, names, or content |
| 4 | [spec/04-structure.md](spec/04-structure.md) | The loop, a day, **time: the clock, speeds, the pause, the night (4.3)**, the grant application, the start, endings, saving, run length | The clock, the day, run setup, endings, saves |
| 5 | [spec/05-island.md](spec/05-island.md) | The cross-section, the geology step by step, rock, water, heat and ore, habitats, openings and giveaways, the checks | Island generation, rock, water, heat |
| 6 | [spec/06-base.md](spec/06-base.md) | Digging, rooms, **every fixture (6.3)**, power, water, air, heat, fire, resources, doors and levers, the starting base, giveaways worked out | Anything dug, fitted, or powered |
| 7 | [spec/07-scientist.md](spec/07-scientist.md) | The scientist's body, moving, stations, carrying a device, meddling, sleep, harm and death | Driving the scientist |
| 8 | [spec/08-specimens.md](spec/08-specimens.md) | What a specimen is, **the body (8.2)**, what a body can do, needs, temperament, loyalty and revolt, age, lab rats | Any body: specimens, people, the scientist |
| 9 | [spec/09-splicing.md](spec/09-splicing.md) | The stock, samples, **the gene deal (9.3)**, the tree, stability, the bench and vats, the scientist's genes, a worked splice | Splicing, species, vats |
| 10 | [spec/10-inventions.md](spec/10-inventions.md) | The bench (10.1), components, **the laws (10.3)**, principles, modifiers, forms, **the effect engine (10.7)**, flaws, spread | Devices |
| 11 | [spec/11-testing.md](spec/11-testing.md) | A test, instruments, signs, **the notebook (11.4)**, **established (11.5)**, trials outside, heroes as subjects, a test gone wrong | Testing, the notebook |
| 12 | [spec/12-roster.md](spec/12-roster.md) | The chalkboard, jobs, how work is done, dig and build orders, alarms and drills, changing the plan by day, refusal | The plan, specimens at work |
| 13 | [spec/13-world.md](spec/13-world.md) | The region, institutions, **evidence (13.3)**, the world's answer, the boat and catalogue, the trail, the paper | The mainland, attention, the paper |
| 14 | [spec/14-outings.md](spec/14-outings.md) | An outing, aims, **how it resolves (14.3)**, what comes back, the report, specimens lost | Outings |
| 15 | [spec/15-heroes.md](spec/15-heroes.md) | Who comes and why, methods, Reviewer 2, getting in, inside, how it ends, heroes with powers | Heroes |
| 16 | [spec/16-fights.md](spec/16-fights.md) | **The fight rule (16.1)**, posts, drills, doors and layout, traps, the scientist in a fight, breaches and blackouts, the base lost | Any fight, the defence |
| 17 | [spec/17-plots.md](spec/17-plots.md) | Plots and stages, the Demonstration, the invitation, disciplines, the final page and abstract, the record | Winning, run setup choices, between runs |
| 18 | [spec/18-technical.md](spec/18-technical.md) | Stack, **layers (18.2)**, **determinism and streams (18.3)**, the tick, commands, dealt and known, saves, testing, the bot, the playtest kit, performance, what is reused | Any code change (CLAUDE.md has the short form) |
| 19 | [spec/19-presentation.md](spec/19-presentation.md) | The look, the screen, controls, the voice, **the in-world things (19.5)**, sound | Drawing, UI, text, sound, designing any screen |
| 20 | [spec/20-milestones.md](spec/20-milestones.md) | Phase 1 (M0–M5) and what "done" means, phase 2 frames, **how work is tracked (20.3)** | Planning |
| 21 | [spec/21-decisions.md](spec/21-decisions.md); parts [frame](spec/21-decisions-frame.md), [systems](spec/21-decisions-systems.md), [founding](spec/21-decisions-founding.md) | Every decision, dated, newest first, each marked the user's or provisional; the premise as the origin | Checking why something is the way it is |
| 22 | [spec/22-questions.md](spec/22-questions.md); parts [science](spec/22-questions-science.md), [world](spec/22-questions-world.md) | Every provisional call, with the option taken for now | Raising a question (the next is number 65) or answering one |

## Numbers

Every number marked *(tuning)* is a starting value. Build it as written, measure it with the bot (SPEC 18.9), report what the bot found, and change it only when the user asks.

## Keeping it tidy

- A design decision made in conversation goes into the section file it changes **and** a dated row in [21-decisions.md](spec/21-decisions.md) (newest block first). A new question goes in [22-questions.md](spec/22-questions.md)'s parts under its section, with the next number.
- **Keep docs small.** Each section file is about one thing, in tables and short rules, not essays. One past about 120 lines is split into `NN-name-part.md` files listed in the table above (subsection numbers kept). The same goes for TODO.md, FEATURES.md, and MAP.md (SPEC 20.3).
- Bump the draft number and the status line above when a round of decisions lands.

## Draft history

- **Draft 1 (2026-12-09):** the whole design, from the user's premise and four calls, the director's design core, the lead's shared terms, and four section writers; the director's rulings on where they disagreed; made consistent in a closing pass; then the director's read of the whole.
