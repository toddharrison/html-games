# 5.2 The history simulation

Part of section 5 ([05-sector.md](05-sector.md)). This is the system the rest of the sector stands on, and **it is worth its time, twice over**: time to build (it is a first-class system, not a setup step), and time to run (generation may take many seconds; see 5.2.7).

## 5.2 The history simulation

### 5.2.1 The aim
The sector should feel alive and as though it has a real past, in the manner of the deepest generated-world games. The test: **point at anything (a port, a law, a border, a wreck, a grudge, a person, a ship) and ask why. The chronicle answers with a chain of causes that goes back to the founding.** Nothing in the present is dealt from a table without a cause (pillar 2.5).

### 5.2.2 What is simulated
Individual things with names and lives, not totals.

| Kind | Has | Examples of what it does |
|---|---|---|
| **Places** | Founding, population, wealth, industries, owner, mood toward its owner, a record of what happened there | Grows, booms, busts, starves, is taken, is renamed, is abandoned |
| **Polities** | Kind, capital, holdings, treasury, navy, temperament, laws, relations | Forms, taxes, expands, legislates, makes war and peace, splits, falls |
| **Organisations** | Companies, lenders, congregations, ruling houses, unions, pirate bands | Founded by a person, grows rich or broke, feuds, buys a government, is outlawed |
| **People of note** | Birth, home, kin, trade, traits, offices held, friends, rivals, grudges, death | Founds a colony, wins a battle, embezzles, deserts, marries into a house, turns pirate, is exiled, dies and is succeeded |
| **Ships of note** | Class, yard and year built, names carried, owners, captains, voyages, damage and refits, fate | Carries the first settlers, runs a blockade, is captured, is sold, is lost |
| **Cultures** | Naming tables, customs, founding myths, holidays | Spread with settlers, diverge with distance |

### 5.2.3 The year
History runs 150–300 years in **one-year steps** from a single founding landing. Each year, in order:
1. **Economy:** each place produces, consumes, and trades at a coarse grain; resources deplete; routes shift; fortunes are made and lost.
2. **People:** the notable are born, come of age, take and leave offices, marry, feud, and die. Offices and organisations pass to successors, who are different people.
3. **Places:** growth and decline; daughter colonies and stations founded where there is a reason (crowding, a resource, a beacon, a crossroads) by a named person or organisation.
4. **Polities and organisations:** each acts on its situation and its leader's temperament: pass a law, raise a tariff, charter a company, press a claim, sue for peace.
5. **Conflict:** quarrels with causes become incidents, then wars; wars are campaigns of named battles at places, with named commanders and ships, losses, and terms.
6. **Chance:** plague, blight, a strike, a find, a wreck, each weighted by the state.
7. **Record:** append to the chronicle.

### 5.2.4 Causes
Every chronicle entry carries the entries that caused it. A ban on private arms points at the rising it followed; the rising points at the tax; the tax at the war debt. Laws, borders, relations, and grudges in the present each cite the entries behind them, and the almanac can walk the chain (SPEC 5.8).

### 5.2.5 What it leaves
- Governments, borders, laws, and relations (SPEC 5.3), each with its reasons, and any wars and feuds still being fought (SPEC 5.9).
- **Living people of note**, who are the sector's cast: contacts (SPEC 7.2), officials, lenders, pirate chiefs, rival captains, and the kin and old comrades in crew pasts (SPEC 12.2). They remember their own histories.
- Places with pasts: founders' names, booms and ruins, abandoned settlements, festivals on real anniversaries.
- **Ships with careers**, including the one the captain starts in (SPEC 8.11), and wrecks where ships were actually lost.
- The material of rumours and stories (SPEC 14.2, 14.3).

### 5.2.6 It never stops
The same model keeps running during play at a monthly grain (SPEC 5.5): people of note age, scheme, and die; ships of note keep working; the captain's deeds enter the chronicle like anyone's. Rolling a sector forward for a later run (SPEC 16.3) is the same model again. Write the rules once, for a step of any length.

### 5.2.7 Scale and time
*(tuning)* A typical sector's history has 8–15 polities over its span (2–4 surviving), 150–400 people of note (40–80 alive), 30–80 ships of note, and 1,500–4,000 chronicle entries.

**Generation may take up to about 20 seconds on a mid-range laptop.** Depth comes before speed here. It runs in slices so the page stays responsive, and is done once per run: the result is saved with the run.

### 5.2.8 Watching it happen
Generation is a screen worth watching, not a progress bar: the map fills in as places are founded and borders move, the year counts up, and headline entries scroll past (a founding, a war, a famous wreck). It ends on the present day and the captain's arrival. **The clerk reads ahead** (the user, 2026-12-05: "why does the map sometimes regenerate after it completes?"): a sector that fails SPEC 5.7 is made again, so a second copy of the history runs ahead of the one on screen in each frame's spare time, and the watched one never passes it. When the copy ahead fails, the watched history is dropped for the next attempt with the reason said in a line; the player never watches to the end a history that is thrown away (`ui/generating.ts`).

### 5.2.9 Checking it
- `npm run sector -- <seed>` prints a sector; `--why <name>` prints the chain of causes behind one thing; `--life <name>` prints one person's or ship's entries.
- Property tests over many seeds: every cause link resolves; nobody acts before birth or after death; every present-day law, border, and relation cites a cause; every office has a holder; ships are in one place.
- **Tests use short histories** (a `years` option, about 30) so `npm test` stays fast; one full-length generation runs with an explicit timeout, and the sweep (SPEC 17.6) covers the rest by hand.
- Read generated chronicles for sameness: if two seeds tell the same story with the names changed, the model needs more causes, not more random events.
