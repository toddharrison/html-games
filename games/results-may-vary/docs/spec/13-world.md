# 13. The world

The region across the water is never played. It is sent to (SPEC 14) and read about (13.7). It keeps its own accounts: each institution and government knows only what its evidence tells it, and answers in kind and in order (SPEC 2.5).

## 13.1 Across the water (how the region is made)
Made from the seed on its own named stream (SPEC 18.3), after the island, by these steps *(provisional)*:
1. **The coast.** A strip of mainland facing the island across a strait of 12–20 sea miles *(tuning)*: headlands, one deep bay, a river down from hills inland.
2. **Places**, each where a cause puts it. **The port** at the deepest sheltered water in the bay (the naval base and the aquarium stand on it; the supply boat sails from it). **The capital** upriver at the first point the river can be bridged, or the port itself if the river is too short (the bank, the university, the zoo, the museum, the broadcaster, the government). **A fishing town** at the cove nearest the fishing grounds on the island's side (its boats are out at night and see boats). **A mill town** where the river leaves the hills (the power station, which feeds the capital). **The lighthouse** on the headland nearest the island (its keeper sees light and smoke there). **Farms** on the flat between (livestock).
3. **A short history**: 40 years in yearly steps, Deadhead's history simulation in miniature (`../deadhead/docs/spec/05-history.md`). Each institution is founded by a named person, in a year, for a reason (the naval base after a war scare; the power station when the mill town grew; the museum from an expedition, whose curios are its components). People of note are born, take office, marry, feud, and die. The university's academy expelled the scientist in the last year (SPEC 4.4). Every fact in the present cites the entries behind it.
4. **The present**: each town's **wealth** from its trades; guards and takings follow wealth (13.2). 40–80 named people alive *(tuning)*: heads, staff, guards, officers, and their kin, the people heroes are made from (SPEC 15.1).
5. **Governments**: one **national government** in the capital (the coast patrol, the soldiers, the navy; it owns the naval base, the power station, and the broadcaster), and a **council** in each town (its police). No neighbouring states *(provisional)*.
- Names come from SPEC 3.4: no real place, firm, or person. A region where any institution is missing or can't be reached by sea is made again from the next sub-seed, deterministically.

## 13.2 Institutions
What each holds is real stock: robbing it takes what is there, and it is not there tomorrow. *(tuning)* throughout.

| Institution | Worth taking | Guarded at night by | Door (kg to force) | At night | Knows |
|---|---|---|---|---|---|
| **Bank** | 3,000–6,000 crowns by the capital's wealth; half the notes marked (13.6) | 2 watchmen | Vault 800 | Lobby lit, vault dark | Its notes' serials: traces stolen money spent |
| **University** | 20 parts, 2 samples (its preserved collection, SPEC 9.2), 1 component (its physics cabinet), 1–2 instruments (SPEC 11.2) | 1 porter (a watchman) | 150 | Dark | Reads bodies and devices: can name the work as the scientist's (13.3). Holds the academy's file on the scientist |
| **Zoo** | Live animals and samples of its species (SPEC 9.1); 200 kg feed | 2 keepers, 2 dogs | Gate 200 | Dark | Knows its animals: a sample taken or an animal missing is noticed by morning |
| **Aquarium** | Live marine animals and samples (SPEC 9.1) | 1 keeper | 150 | Dark (tanks dim) | Knows the sea's animals: names a reef species in a body |
| **Naval base** | 60 parts, 1–2 components (a secret project) | 6 sentries (soldiers), 2 dogs | Gate 400 | Lit | The coast watch: boats seen in the strait |
| **Power station** | 40 parts; held, it holds the capital's power | 1 watchman, 2 night workers (keepers' bodies) | 300 | Lit | Knows when it was tampered with |
| **Broadcaster** | 30 parts (valves, wire); held, it puts the scientist's words on the wireless | 1 watchman, 1 announcer | 150 | Lit | What it broadcasts reaches every file, like the front page (13.3) |
| **Museum** | 2–4 components (the expedition's curios, each of a kind, SPEC 10.2), 1–2 samples from mounted animals | 1 watchman | 200 | Dark | Its catalogue: knows exactly what was taken, and prints it |

Places can be targets too: a **farm** (300 kg biomass in livestock; a farmer and a dog), the **fishing town** or any town (to frighten), the **lighthouse** (one keeper; held, it sees nothing).
- A town adds one guard to each of its institutions per 2,000 crowns of wealth over 4,000. An institution robbed adds a guard and a dog before the next night: it answers at its own level first.
- **The mainland's people** (bodies as SPEC 8.2; diet anything, heat 0–40 °C; gear in SPEC 16.1):

| Who | Mass | Strength | Speed | Sight / hearing / smell | Wits | Nerve | Temper | Gear |
|---|---|---|---|---|---|---|---|---|
| Watchman | 80 | 60 | 4 | 5 / 5 / 3 | 5 | 4 | 3 | Lamp, truncheon, whistle |
| Constable | 80 | 70 | 4 | 5 / 5 / 3 | 5 | 6 | 4 | Truncheon, whistle |
| Keeper | 75 | 60 | 4 | 5 / 5 / 4 | 5 | 5 | 2 | Net |
| Soldier | 80 | 80 | 4 | 6 / 5 / 3 | 5 | 7 | 5 | Rifle |
| Dog | 30 | 40 | 6 | 4 / 8 / 9 | 3 | 6 | 6 | Bite |

## 13.3 What the world knows (evidence)
- Each institution, each town's police, and the national government keeps a **file**: the acts against it, each with a severity, and its **leads**. Its **grievance** is the sum of its acts' severities. Severity: frighten 1, sample 2, rob 3, sabotage 4, take over 5; +2 a person killed, +1 a person taken *(tuning)*.
- A lead points at a level of **where**, with a strength. A file's where is the highest level for which its live leads at that level or above sum to 3 or more *(tuning)*:

| Where | They know |
|---|---|
| 0 Nothing | Something happened |
| 1 Linked | It is one culprit ("the creatures") |
| 2 The sea | It came across the strait, on a bearing |
| 3 The island | Which island |
| 4 The openings | A way in (each opening is known on its own) |
| 5 The layout | The rooms behind an opening |

- **Who** is apart from where: a file knows the scientist by name once something tells it (below). It never fades.

| Evidence | Left when | Read by | Lead |
|---|---|---|---|
| **A creature seen** | A team member noticed on an outing (SPEC 14.3); a specimen in sight of the boat's crew | The witness's institution | Linked 1; 2 if the same specimen is seen twice |
| **Traces** | Any outing: tracks, hair, slime, a forced door | Police | Linked 1 |
| **A boat seen** | A crossing seen (SPEC 14.3) | The coast watch, the fishing town, patrols | The sea 2; the island 2 if within 5 sea miles of it |
| **Giveaways** | Spoil, smoke, light at night, as SPEC 6.9 works them out | The lighthouse, the fishing town, patrols | The island 1 each day or night seen; patrols round the island: the openings 2 for each opening in sight |
| **A body or a taken specimen** | SPEC 14.6 | Its institution, then the university | The island 3 if any of its blocks came from an island species (SPEC 9.1); the university's report in 5 days sets who |
| **A device** | Dropped, left with a body, or carried off by a hero | The university, a rival inventor | Sets who |
| **Marked notes** | Spent through the catalogue (13.6) | The bank | The island 3 |
| **Manifests** | Flagged order lines (13.6) | The port's police, once at linked | The island 1 a line |
| **A witness from inside** | A hero driven off or escaped (SPEC 15.6); a taken specimen that leads them (SPEC 14.6) | The file that sent them | The layout 5 for what they saw; sets who if they saw the scientist |
| **A photograph** | The reporter (SPEC 15.2) | The paper, then every file | The layout 4 for the room shown; sets who if the scientist is in it |

- **How it travels**: an institution's file is shared with its town's police at once. A town's police pass it to the national government when its grievance reaches 4 or its where the island. The front page and the wireless put their story's leads in every file at strength −1 (at least 1) the next day. Bodies, devices, and taken specimens go to the university, which reports in 5 days. A hero's leads go to the file that sent them (a reporter's to the paper).
- **Fading**: a lead loses 1 strength every 10 days and goes at 0 *(tuning)*. Grievance and who never fade: a quiet base can sink from *the openings* back to *the sea*, but nothing taken is forgotten.
- No file reads the island's state. A test that comes through the ceiling unseen is unknown to the world.

## 13.4 How the world answers
| Rung | Who | Moves when | What it does |
|---|---|---|---|
| 1 **Police** | Each town's council | Any act in its town | Examines the scene (traces); watches its own shore at night; can't cross the strait |
| 2 **A reporter** | The paper | Any act on the front page | Writes it up, so its leads spread (13.3); once the paper's where is the island, comes in person as a hero (SPEC 15.2) |
| 3 **Patrols** | The coast patrol | National grievance 4+, where the sea+ | Launches cross the strait at night (crossings seen more, SPEC 14.3); search the supply boat (13.6); once where is the island, sail round it by day (giveaways and openings in sight become leads); once where is the openings, land 3 constables at one |
| 4 **Heroes** | People with a reason | National grievance 6+, where the island+ | SPEC 15.1 |
| 5 **Soldiers** | The national government | National grievance 12+, where the openings+ | A platoon of 8 lands at dawn at the known openings and goes in as a squad does (SPEC 15.2); 16 the next time |
| 6 **The navy** | The national government | National grievance 20+ and where the island+; or the naval base robbed, sabotaged, or taken | A blockade: no supply boat, every crossing met at 50%; then shells the island at its giveaways (breaches, SPEC 16.7); then lands 24 marines (soldiers) |

Lines *(tuning)*; the order and its rules *(provisional)*.
- **In order.** No rung moves until every rung below it has moved at least once in the run. A file whose lines are met waits.
- **In kind.** Who answers first follows whose loss it is. The naval base's losses go onto the national file at double severity. A bank's loss posts a reward (a reason for the hunter or the squad); a zoo's or an aquarium's brings a hunter or an activist; a town frightened brings its police and the reporter (SPEC 15.1).
- **Escalation.** Each answer that fails (a landing party lost, soldiers driven off, a hero killed or taken) adds 2 to the national grievance.
- A rung once moved keeps moving while its where holds, and stops when where fades below its need; the paper says so.
- The player never sees these numbers. The paper shows the moves (13.7).

## 13.5 The supply boat, the catalogue, and money
- **The supply boat**: a small coaster, a skipper and two hands (watchmen's bodies), named by SPEC 3.4. It calls at dawn every fourth day *(tuning)* at the dock (SPEC 6.8), or off the beach if there is none. It brings the last order and takes the new form; what is ordered comes on the next call. Its crew see what is in the dock cave: a specimen in sight is *a creature seen* at the port. A patrol may search it (13.6); the navy's blockade stops it.
- **The catalogue** is one mail-order house's, on the desk with its order form (SPEC 19.5). Prices *(tuning)*:

| Line | Brings | Crowns | Flagged |
|---|---|---|---|
| Laboratory rats, box | 10 lab rats (SPEC 8.8) | 40 | Over 2 boxes an order |
| Feed, sack | 50 kg biomass | 25 | — |
| Laboratory sundries | 10 parts | 60 | — |
| Hardware, crate | 30 parts | 150 | — |
| Scientific instrument, by name | 1 instrument for the test chamber (SPEC 11.2) | 200 | — |
| Mineral curios, assorted | 1 component of a kind not chosen (SPEC 10.2) | 300 | Yes |
| Curio, by description | 1 component of a kind already received, named by its look | 600 | Yes |
| Zoological specimen, preserved | 1 sample of a catalogue species (SPEC 9.2) | 150 | Yes |
| Livestock, live | 1 animal of a catalogue species (SPEC 9.2) | 250 | Yes |
| Blasting powder, keg | Digging and breaches (SPEC 6.1) | 120 | Yes |
| Personal notice | A line in the paper's personal column (SPEC 15.6) | 10 | Yes |

- **Money** comes from robbery (13.2), ransom (SPEC 15.6), ore and finds the base digs (SPEC 5.5) sold to the boat at two thirds of the port's price *(tuning)*, and a held institution's daily take (SPEC 14.2). It goes out only by the order form. Starting money is SPEC 4.5's.

## 13.6 The trail
- Every order is written down three times: the address at the mail-order house, the manifest at the port's harbour office, and the notes it was paid in.
- Ordinary lines leave nothing: a recluse on an island buying feed is not news.
- **Flagged lines** are odd. Once the port police are at *linked*, they read the last 20 days' manifests: each flagged line is a lead to the island, strength 1. Sold ore is a line too.
- **Marked notes**: the bank's money is kept apart in the tally and, since the scientist does not sort money, spent first *(provisional)*. Each order paid with marked notes is a lead to the island, strength 3, on the bank's file.
- **A patrol's search** of the boat finds the flagged lines aboard: a lead of strength 2.
- **Ship to another name**: the form's *ship to* line may name a forwarding agent, at 25% extra *(tuning)*; flagged lines then count half (rounded down). Marked notes count in full.

## 13.7 The morning paper
- The region's daily, named by SPEC 3.4, comes at dawn and lies on the desk; its look is SPEC 19.5's. **It prints only what some file knows**, and is wrong where the files are: until *linked*, last night's raid is "an escaped circus animal".
- **Front page**: the lead story is the night's most severe act the world knows of; else the biggest move of an answerer; else the region's own news from its history. An outing's report is SPEC 14.5. The second story is the world's answer.
- **The world's alarm shows as moves, never as a meter.** Police: "Inspector [name] is following several lines of inquiry", rewards offered. A reporter: pieces under their byline, asking what the police don't. Patrols: launches on nightly runs and the supply boat searched, in the shipping column. Heroes: small items. Soldiers: the minister's statement, troops sent to the coast. The navy: a notice to mariners of exercises in the strait, the day before a blockade.
- **The shipping column**: the port's arrivals and departures, the supply boat's next call, patrols, notices to mariners, and tonight's weather in the strait (the moon, fog, the sea), which the crossing reads (SPEC 14.3).
- **Small items**: every hero is foreshadowed by one to three items in the days before they come, the last the day before (SPEC 15.1): *"Noted hunter [name] arrives at the port."* Also rewards posted, public meetings and letters about fear (SPEC 14.2), a taken specimen put on show (SPEC 14.6), and the personal column (SPEC 15.6). On day 1, the academy's notice of the scientist's dismissal (SPEC 4.5); the morning after it is sent, the invitation, printed whole (SPEC 17.4).
- Old papers stack on the desk and can be read again, from anywhere as today's is (SPEC 19.3).
- **The wireless** *(provisional)*: by day, bulletins on the hour from the broadcaster, heard only within earshot of a wireless set (SPEC 19.5), give what tomorrow's paper will print about the island: a boat seen leaving, a landing. Nothing while the broadcaster is off air (SPEC 14.2).
