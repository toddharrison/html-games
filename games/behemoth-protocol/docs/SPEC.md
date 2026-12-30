# Behemoth Protocol — Game Specification (index)

> Status: brainstorm draft, built through M3 with parts of M4 and M5. Items marked **[DECIDE]** are open; see §16. Settled decisions are logged in §15.
> Title: **Behemoth Protocol**. The player's unit is **the Behemoth**; its mission orders are **Directives**.
>
> **Inspiration:** an homage to Steve Jackson Games' *Ogre* (lone cybernetic supertank vs. a combined-arms force). This is our own game: original title, unit names, setting, and art. We don't use *Ogre*'s name, unit designations, factions, or terminology. A credits line can say "Inspired by *Ogre*."

The spec is split into files by topic in [spec/](spec/), so a session reads only what its task needs. **Don't read the whole spec.** Section numbers (`SPEC §4.6`, `§15 "Weapon balance (Dec 6)"`, `§16 Q54`, `§T6`) are what code comments and the other docs cite; this table says which file holds each one. Paths in the spec are relative to `games/behemoth-protocol/`.

## Where to look

| § | File | What it covers |
|---|---|---|
| 1, 2 | [spec/01-pitch.md](spec/01-pitch.md) | The pitch, the design pillars, the platform and tech stack |
| 3 | [spec/03-run.md](spec/03-run.md) | Run structure: sectors, the map, nodes and intel, approaches, the alert clock; route choice (3.1); No extraction, the endless run (3.2) |
| 4–4.3 | [spec/04-battle.md](spec/04-battle.md) | The camera (4.1), movement and scrolling, momentum and collisions (4.2), controls (4.3) |
| 4.4 | [spec/04-modes.md](spec/04-modes.md) | Battle modes (the train's Intercept and Gauntlet are in §T) |
| 4.4 | [spec/04-pursuit.md](spec/04-pursuit.md) | Pursuit and the Monolith (three slices built, in 0.18.0; its entrance and heavy rocket in 0.19.0; Decapitation's last objective): the pursuer, the lead, the command post; the rule that a set piece is written in the hull's own terms |
| 4.5, 4.6 | [spec/04-terrain.md](spec/04-terrain.md) | Destructible terrain, biomes, terrain features, the ground's looks |
| 4.6 | [spec/04-towns.md](spec/04-towns.md) | Settlements, roads, the city, civilian traffic, line of fire through towns; bridges that fall in a city, over its river and over a rail cutting (a draft of Dec 27, 2026, not built) |
| 4.6 | [spec/04-conditions.md](spec/04-conditions.md) | Conditions: night, storms, lightning |
| 5 | [spec/05-behemoth.md](spec/05-behemoth.md) | Components, tread recovery, the reactor, the magazine (5.1), hardpoints and bindings (5.2), mass (5.3), power (5.4), growth and the six hulls (5.5), upgrades (5.6) |
| 5.7 | [spec/05-armor.md](spec/05-armor.md) | Kinds of armor, each best against a kind of damage (a draft of Dec 27, 2026; the kinds of damage, the armors, and the look built) |
| 6 | [spec/06-weapons.md](spec/06-weapons.md) | The weapon table, modifiers (6.1), main-gun shells (6.2), fire (6.3) |
| 7–7.3 | [spec/07-enemies.md](spec/07-enemies.md) | The roster, the Monolith in place of enemy Behemoths (7.1), doctrines and elites (7.2), armored trains (7.3) |
| 7.5–7.15 | [spec/07-enemies-later.md](spec/07-enemies-later.md) | Sappers: boarding, the shield bearer, the charge, the charge laid ahead (7.5); gun trucks on guard over batteries and Breach walls (7.6); jump troops, hit in the air only by point defense and hunter drones (7.7); the mobile radar, a spotter with the convoy's jammer (7.8); the mobile command post, Decapitation's post on treads (7.9); the APC (7.10); the heavy laser tower and its targeting laser (7.11); the infantry regiment, sixteen riflemen (7.12); the command jeep, faster fire near it (7.13); the siege tank that catches a braking hull (7.14); the scrambler, which switches the hull's driving inputs while it holds a lock (7.15, a draft, built) |
| 7.4 | [spec/07-biome-units.md](spec/07-biome-units.md) | Each biome's own unit |
| 8 | [spec/08-between-battles.md](spec/08-between-battles.md) | Resources (8.1), depot actions (8.2), generations of armor, weapons, and enemies (8.2a, a draft being built in sections), events (8.3) |
| 9 | [spec/09-progression.md](spec/09-progression.md) | Permadeath, unlocks, Protocol levels; the service record, its commendations, and what they open (9.1); weapons opened by field trials (9.2) |
| 10 | [spec/10-hud.md](spec/10-hud.md) | UI and HUD |
| 11.1–11.3 | [spec/11-art.md](spec/11-art.md) | Style, modular sprites, status feedback |
| 11.4 | [spec/11-audio.md](spec/11-audio.md) | Audio |
| 11.5 | [spec/11-light.md](spec/11-light.md) | Light: pictures as colour and height, the sun and the battle's lights, shadows, plan view, what light never touches (being built in stages) |
| 12 | [spec/12-architecture.md](spec/12-architecture.md) | Architecture sketch |
| 13, 14 | [spec/13-milestones.md](spec/13-milestones.md) | Milestones, content targets (13.1), out of scope for v1 (14) |
| 15 | [spec/15-decisions-foundations.md](spec/15-decisions-foundations.md) | Decisions: platform, camera, controls, art, power, target classes, difficulty, run length, the playtest batches |
| 15 | [spec/15-decisions-hull.md](spec/15-decisions-hull.md) | Decisions: the Behemoth (deflection, last stand, mass, add-ons, trailer, drones, turrets, steering, upgrades, plows, wrecked treads, hulls) |
| 15 | [spec/15-decisions-weapons.md](spec/15-decisions-weapons.md) | Decisions: weapons (energy, tank staples, new and heavy weapons, fire, the EMP, heavy refits, the balance pass) |
| 15 | [spec/15-decisions-enemies.md](spec/15-decisions-enemies.md) | Decisions: enemies (concealment, cover, artillery, the siege tank, biome units, the Chase convoy, the AI, the Monolith) |
| 15 | [spec/15-decisions-world.md](spec/15-decisions-world.md) | Decisions: the battlefield (rivers, biomes, looks, settlements, cities, conditions, lightning) |
| 15 | [spec/15-decisions-run.md](spec/15-decisions-run.md) | Decisions: the run (run loop, depot, sector map, encounters, callsigns, modes, Directives, discoveries) |
| 15 | [spec/15-decisions-sound.md](spec/15-decisions-sound.md) | Decisions: sound and music |
| 16 | [spec/16-questions.md](spec/16-questions.md) | Open questions, numbered (next: Q110) |
| 17 | [spec/17-ideas.md](spec/17-ideas.md) | Ideas to discuss, not planned |

### The river (§W, a draft apart from the chapters; sections 1 to 4 built: its ground, the boats, the fallen bridge, river battles on the map, the land side and the far bank's guns)
[spec/river.md](spec/river.md): a waterway down the length of the field with crossovers and boats, its build plan in small sections (W7), and its questions (W8). The estuary, the coast, and the navy's boss are held in [coast.md](coast.md).

### The armored train (§T, a draft apart from the chapters until the user signs it off)

| § | File | What it covers |
|---|---|---|
| T1–T5 | [spec/train-1-overview.md](spec/train-1-overview.md) | Status and history of the passes, the summary, where it appears, the rail line, the train, its pace |
| T6–T10 | [spec/train-2-cars.md](spec/train-2-cars.md) | Cars, the railway gun, wrecks and pileups, track and derailment, collisions |
| T11–T17 | [spec/train-3-build.md](spec/train-3-build.md) | Escorts, the objective, HUD and audio, implementation notes, the build order, every number, merging into the chapters |
| T18, T19 | [spec/train-4-questions.md](spec/train-4-questions.md) | The train's open questions and the ideas held back |
| T20, T21 | [spec/train-5-passes.md](spec/train-5-passes.md) | The third pass (crossovers, attack trains, the Gauntlet) and the fourth (close quarters) |

## Keeping it tidy

- A design decision made in conversation goes into the chapter file it changes **and** a row at the end of the matching `15-decisions-*.md` file (newest last, as they always were). A new question goes at the end of [16-questions.md](spec/16-questions.md) with the next number; update "next" in the table above.
- Each file is about one thing. If one grows past about 30 KB, split it and add the parts to the table above. Keep the section numbers.
- Find a decision by its topic: `grep -rn '| Weapon balance' docs/spec/`.
