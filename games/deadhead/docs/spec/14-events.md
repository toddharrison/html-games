# 14. Events, rumours, and stories

## 14.1 The event engine
An event is a short piece of text with choices. Events are **data, not code** (`src/content/events/`), so the set can grow without touching the engine and a test can walk every one.

**An event is answered first.** While one waits the sim takes no other command, so its slip lies over everything, and the papers that wait on it (the customs declaration, a notice, a receipt, the collectors, a contact alongside, a way station's chit, the application for an advance) are put by until it is answered. (2026-12-05: a harbour fee's slip lay under the declaration, which then could not be signed.)

An event has:

| Field | Meaning |
|---|---|
| `id` | Unique |
| `where` | `transit`, `arrival`, `port`, `layover`, `adrift`, or `chain` (only started by another event) |
| `when` | Conditions, all of which must hold |
| `cast` | Named roles filled from the people aboard or in the sector, each by a filter (a trait, a skill, a past, a bond) |
| `weight`, `cooldown`, `once` | How often it comes up |
| `text` | A key into the text table, with slots for the cast, places, goods, and sums |
| `choices` | Each: a label, optional requirements, an optional check (skill, difficulty, who rolls: SPEC 11.2), and effects for pass and fail |

- **Conditions** read the whole state: place and its owner, cargo, supplies, component conditions, standings, the date, crew traits, moods, pasts, bonds, contacts, flags, the chronicle.
- **Effects** change it: money, cargo, supplies, condition, wounds, mood, loyalty, bonds, trust, charges, skills, time, a flag, a log entry, a rumour, a job, an incident on the deck, a fight, or the next event in a **chain**.
- Conditions and effects are small tagged records from a fixed vocabulary, never functions. A new kind of either is added to the engine once and then used as data.
- **Drawing.** In transit and on layover the engine rolls for an event at intervals on its own stream (`events.transit`, `events.port`), picking among eligible events by weight; a recently seen event is damped. Arrival events are rolled on docking. An event that fires in the lapse pauses it.
- Every event offers at least two choices that lead somewhere different (pillar 2.6), and shows a check's chance before the player commits.

**How many.** A handful at M1b to prove the engine; each milestone adds the events its systems make possible (crew at M2, breakdowns at M3, law at M4); M5 brings the set to at least 30 in transit and 30 in port, with at least 5 chains.

**The test** (`tests/events.test.ts`) checks every event: text keys exist, slots are filled by the cast, every condition and effect is of a known kind, every chain target exists, and each event is reachable in some state.

## 14.2 Rumours
As built at M5a (provisional): [14-living-built.md](14-living-built.md), with stories (14.3).

A rumour is a claim with a subject, a source, an age, and a truth the player can't see.

| Subject | Example |
|---|---|
| Price | A port is paying double for medicine |
| Patrols and pirates | Customs at a beacon has doubled its searches |
| Wreck | A hull from an old battle, never stripped, with a rough position |
| Job or person | A broker needs something moved quietly; a hand is looking for a berth |
| Politics | An embargo is coming |

- **Truth:** true, stale (was true), exaggerated, or false. The odds follow the source: a trusted contact is mostly right; a stranger at the bar is not.
- **Sources:** the bar (an hour and a drink), contacts, crew with the right past, passengers, the news board, market reports (bought, accurate, dated).
- Rumours are generated from the real state, then aged and distorted. The captain's notebook lists them with source and date; the player learns each source's worth by acting on what it says.

## 14.3 Stories
Tales told in bars and by crew, generated from the chronicle (old wars, lost ships, founders) and from the deeds of captains in earlier runs (SPEC 16). A story grows in the telling: the further in time and distance from what happened, the more it is inflated. Stories are flavour and comedy, and sometimes a clue: a tall tale about a lost payroll ship points, roughly, at a real wreck.

## 14.4 The log and the epitaph
- **The log** records the run's notable moments as they happen: first hire, biggest payout, every charge, every death, narrow escapes, deadhead runs. It is plain data, and it is what the legacy keeps.
- **The epitaph** is shown at every ending: a short, dry obituary of the captain built from the log (what they hauled, whom they owed, how it ended), then one line for each crew member who ever served, saying what became of them, from their want, their money, and how they left. The ship gets a line too.
- **As built at M4a** (provisional): the run keeps its **notable moments** (`GameState.moments`, at most 200, the first 20 always): the first hire, each new best payday, every charge, arrests, impounds, collectors, bribes taken, hands taken off, deaths, being adrift. **The epitaph** (`sim/epitaph.ts`) is on the file closed at every ending: the captain's obituary (how it ended, the year, the day of the command), the trips, jobs, and takings, what was owed, the last of each kind of moment (at most five, in order), a line for every hand who ever served (died aboard, aboard at the end with their savings against their want, or gone ashore: signed off, quit, content, taken off in cuffs, and whether they bear a grudge), and the ship's line.

