# 5. The sector

A sector is generated from the seed in the order below. Each step reads only its own random stream (SPEC 17.3). The sector should feel alive and as though it has a real past; generation is allowed the time that takes (SPEC 5.2.7).

## 5.1 Geography
- **Systems:** 5–8, placed on a 2D map. **Lanes** join neighbours into one connected graph (1–3 lanes per system). A lane crossing takes 8–20 days at cruise; a lane's two ends are **beacons** at the edge of each system, where customs posts and pirates both wait.
- **Bodies:** each system has 3–7: worlds (fair, marginal, or hostile), moons, and belts, each with resources (arable land, ore, ice, fuel gases, nothing).
- **The sky (5.10, [05-sky.md](05-sky.md)):** each system's star, made first, decides its bodies; nebulae, clouds, dust, remnants, and fields lie between the systems.
- **Distances** inside a system are fixed travel times of 0.5–6 days at cruise (Q2). The map stores one distance per pair of places.

**5.2 The history simulation** has its own file: [05-history.md](05-history.md). In short: the present is the end state of 150–300 simulated years of named places, polities, organisations, people, and ships, recorded in a **chronicle** whose every entry carries its causes.

## 5.3 Governments
2–4 per sector, plus ports that answer to nobody. Each has:

| Property | Values | Comes from |
|---|---|---|
| Kind | Federation, league of free ports, company charter, junta, congregation, ruling house, commune, protectorate | How the polity formed |
| Strictness 0–5 | How often and how hard it inspects | Kind, recent wars, smuggling history |
| Corruption 0–5 | How readily its officers take money | Kind, wealth, distance from the capital |
| Reach (days) | How fast a charge travels up its tiers (SPEC 13.3) | Size and spread |
| Law table | Each good legal, licensed, or banned; personal arms open, concealed, or none; ship guns free, permit, or forbidden; the card tables legal or banned (7.7) | Kind and history: a congregation born of a temperance movement bans liquor; a junta after a rising bans private arms; a charter bans what competes with it. **The card tables' law** (the user, 2026-12-05: "give gaming a law of its own") is shut at their founding by congregations and juntas, then each year, once it has stood eight years: shut where a congregation of strength 30 has had liquor banned four years and the leader leans its way, by a pious leader who isn't greedy, or within three years of a rising put down; opened by a greedy, shrewd, or ambitious leader with the treasury in debt, or by a leader come in since who leans to it. It rolls nothing, in the rule or for its entries' months, so the rest of a sector's history is entry for entry what it was before this law existed (`sim/sector/polities.ts` `gamingLaw`, `POLITICS.gaming`). In play the same yearly rule holds, and a month's politics may turn a law two years old over: a government in debt or trouble lets the tables back; a pious leader new to the chair shuts them (`sim/sector/month.ts`) |
| Relations | With each other government: allied, cordial, cold, hostile, at war | The chronicle |

Unaligned ports have only local law, or none (a **haven**).

## 5.4 Ports
25–40 in a sector: settlements on worlds and moons, and **stations** (trade hubs, fuel depots, customs posts, shipyards, mining platforms, havens). Each port has an owner, a population, industries (SPEC 6.2), a size 1–5 that sets its services (SPEC 6.6), a local authority, and a one-paragraph description drawn from its history.
- **Ships land.** Each port has an **approach** from the body it is on: **entry** (a world with an atmosphere: atmospheric entry and landing, wearing the heat shield, airframe, lift engines, and landing gear), **powered** (an airless moon, world, or belt rock: a powered landing on lift engines, gear, and thrusters), or **dock** (an orbital station or habitat: the docking collar and thrusters). A body's atmosphere comes from its kind, rolled with the geography. The wear and the landing itself are M3; until then docking and undocking take 2 h each (SPEC 4.3). In phase 2, stations are also deck plans (SPEC 15.3).

## 5.5 Politics during play
History doesn't stop when play starts (SPEC 5.2.6). On the 1st of each month the same model takes a monthly step: people of note age and act, relations drift, and 0–2 notable events happen *(tuning)*, each with causes in the current state: an embargo, a new tariff or ban, a crackdown or an amnesty, a strike, a succession or election, a border incident, a war starting or ending, a world changing hands. Effects reach prices and traffic (SPEC 6), law (SPEC 13), jobs (war wants arms and carries refugees), and the chronicle. As built at M5a (provisional): the history's own conflict rules at a twelfth of their yearly odds, and a war economy at a front ([14-living-built.md](14-living-built.md)). The history's last-year entries are dated to the day she signs (month 1), so no entry made in play cites a cause dated after it (`sim/sector/present.ts` `settleDates`).

## 5.6 Names
Each sector has 2–3 naming cultures, each a syllable table for places and people. Governments and companies are named from templates over those names. Ships get names from a word list. The generator obeys SPEC 3.3. The names the spec uses for ship classes and money are proposals (Q12).

## 5.7 Validation
A generated sector must have: a connected lane graph; at least 2 governments and 2 unaligned ports; a yard in at least 3 ports; a lender's port of size 3+ to start in; every good produced somewhere and consumed somewhere. A sector that fails is regenerated from a seed derived from the first, so the result is still a function of the seed. Measured 2026-12-05: 26 of 60 sectors were made again at least once (fewer than two governments 24, a good not made 9, too few free ports 9, no start 8, too few yards 5); what the player sees of it is in SPEC 5.2.8.

## 5.8 The almanac
The player can read what the captain would know: the map, each government's kind and published laws, port descriptions, and the chronicle's well-known entries, browsable by place, polity, person, and ship, with each entry's causes a click away (SPEC 5.2.4). Lesser-known entries are learned through talk, rumours, and events. The whole chronicle opens when the run ends. Strictness, corruption, and patrol habits are learned by experience and rumour. News of political events reaches a port after a delay that grows with distance. As built at M5a: entries learned in play, her notes on each government, and the whole chronicle at the end ([14-living-built.md](14-living-built.md)).

## 5.9 Open hostility
Sides can be openly at each other's throats while the captain works: governments at war, and below that level a company against a union, two houses, a port against a pirate band. Whether a sector starts at peace, in a cold war, or mid-war comes from its history, and it changes in play (SPEC 5.5).

| A live conflict has | For the captain |
|---|---|
| **Fronts:** contested systems, lanes, and ports, moving as the fighting goes | Courses cross them or go round; the course screen says which |
| **Blockades and patrols** by each side | Stopped, searched, turned back, or seized, by who the ship is registered with and what it carries |
| **Battles** at real places, on real dates | Heard of as news, arrived at afterwards (fresh wrecks, survivors), or run from. In phase 2 the ship can be caught in one |
| **Ports changing hands** | Laws, prices, and who is wanted change overnight |
| **A war economy** | Arms, medicine, fuel, and food pay well near a front; refugees want passage; both sides want blockade runners and couriers |
| **The registry's flag** (SPEC 13.7) | Neutral, friendly, or enemy shipping to each side. Trading with a side's enemy is an offence to that side (SPEC 13.3) |
| **People who have a side** | Crew and contacts from either side take it personally: mood, refusals, favours, betrayals (SPEC 12.2, 12.3) |

Staying neutral is possible and profitable, and gets harder the longer a war runs.
