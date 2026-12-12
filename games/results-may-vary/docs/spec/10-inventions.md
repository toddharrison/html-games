# 10. Inventions

A device is a **form** around one **core** component, with **modifier** components. What a core and a modifier do is dealt by the seed and found out by trying (SPEC 2.1); how they combine is fixed and the same in every run, so what is learned transfers and the next device can be predicted. That arc, from tinkering blind to engineering on purpose, is the game.

## 10.1 The fever
> **The user's call, 2026-12-11 (first playtest): building a device is something the player does with their hands, not a bar that fills.** Parts to handle, ways of attaching them, pieces turned to fit, tools that read a component, tape for what won't hold, and a build wired wrong may go up. Splicing gets the same (SPEC 9.6). The rules below stand until the design pass (TODO, M0 item 13; Q66) rewrites them; what must survive it: components are known only by look, hum, smell, and what an instrument reads of them (SPEC 2.1); how parts combine is fixed in every run (10.3); flaws only add or stop (10.8); the clock runs while the scientist works (SPEC 7.3).

- **At the workbench** (SPEC 7.3), the scientist chooses a form (10.6), one core, up to two modifiers (three for a machine), and the parts the form takes, all from the stores (SPEC 6.6). Components are chosen by look. Order doesn't matter.
- **The fever:** the build takes its time on the clock with the scientist standing there. What comes out is **Device N**, numbered in the order made and never reused *(provisional)*, lying on the bench, with its components and parts used up. Its flaws are made in the fever (10.8), from the `fever` stream, and hidden.
- **The notes can't be read.** The device's blueprint goes into the notebook in the scientist's fever hand: every line illegible. A line becomes legible when the part it describes is established (SPEC 11.4, 11.5). The scientist knows which components went in, by look, and nothing else.
- **The workbench sheet** shows, for a device being planned, what the notebook can predict of it from what is inked (SPEC 11.4), and nothing more; pencilled guesses show in pencil. **Taking a device apart** gives back its core and modifiers, never its parts or its flaws. Built again from the same components it is a new device, with new flaws.

## 10.2 Components
- Each component is of a **kind**, named only by look, hum, and smell: "a violet crystal; hums low; smells of pennies". `content/` holds at least 16 core looks and 12 modifier looks *(provisional)*; a seed draws the looks it uses, so the violet crystal is not in every run. Components come from the starting stock (SPEC 4.5), the catalogue (SPEC 13.5), and outings (SPEC 14.4); they are never made, and nothing copies one (10.4, duplicate).
- **Cores hum; modifiers are silent.** So the role of a component is always known, and the hum (low, high, in pulses, rising, a whine, a purr) tells one core kind from another.
- **The smell follows the principle's group** (10.4), a fixed rule: body principles smell of pennies, wet fur, or warm milk; matter principles of struck matches, ozone, or hot iron; mind principles of cloves, old paper, or violets *(provisional)*. A smell narrows a core to a group; it never names the principle. Modifiers' smells are dealt with their looks and say nothing.

## 10.3 The laws (the deal)
The seed deals *which* and *what*, never *how* (as Snowline's valley rules do).

| Dealt per seed | From |
|---|---|
| Which 8 principles this seed's cores carry: 3 body, 3 matter, 2 mind *(tuning, Q29)* | The deck of 25 in 10.4 |
| Which core look carries which principle, its hum, and its smell (one of its group's three) | The looks in `content/` |
| Which 6 modifiers exist: amplify and invert always, and 4 of the other 8 | The deck of 10 in 10.5 |
| Which modifier look carries which modifier | The looks in `content/` |

- **Fixed in every seed:** the forms (10.6); the dose dial; how steps are counted and what each step does (10.4, 10.7); what a body's size and wits do to an effect (10.7); the kinds of flaw (10.8); spread (10.9); the base's physics.
- **Dealt from a deck, not rolled:** the `laws` stream shuffles each deck and deals it to the drawn looks. The deal is plain data in `GameState.laws`; systems read a component's principle only through it (SPEC 18.6). **A fair deal:** at least one of the principles the run's plot may be built on (SPEC 17.1) is among the 8, in place of a drawn one of its group *(provisional)*; no two core kinds carry the same principle. A principle and its opposite may both be dealt.
- **Spares:** 8 of 25 and 6 of 10, so the last unknown can't be found by elimination. **The same seed twice** has the same laws: replaying a seed means playing with the answers known (accepted, as in Snowline).

## 10.4 Principles
Each principle moves one thing one way, in **steps** (10.7). Each has an **opposite** (what invert gives); swap is its own. **Passing** effects last 2 game hours a step, then undo *(tuning)*; **lasting** ones stay until something undoes them. Body principles are weaker on big bodies and mind principles on simple minds (10.7); matter principles read nothing. Mind principles do nothing to cells.

| Principle | Group | Opposite | Lasts | On a body, each step *(tuning)* | On the base: rock, water, doors | Useful | A disaster |
|---|---|---|---|---|---|---|---|
| Growth | Body | Shrink | Lasting | Mass and strength × (2 + steps) ÷ 2 | Fills one open cell beside the hit cell a step with the same stuff; a door swells shut | A digger that lifts a ton; a breach plugged with rock | Outgrows its room; through the ceiling |
| Shrink | Body | Growth | Lasting | Mass and strength × 2 ÷ (2 + steps) | Takes away one cell a step along the line, rock or water, with no spoil; a door shrinks to a gap | Fits a vent; a tunnel dug unseen | The ceiling's support goes; the scientist two inches tall |
| Lighten | Body | Weigh | Passing | Counts as mass ÷ (1 + steps) for falling, climbing, floating, carrying; size and strength unchanged | A rock cell holds one more cell of span a step (SPEC 6.1) | Climbs any wall; floats out of a flood | Carried off by the draught from a vent |
| Weigh | Body | Lighten | Passing | Counts as mass × (1 + steps) | A rock cell holds one less cell of span a step: it may fall | A guard nobody can shift | Sinks; through the floor below |
| Haste | Body | Slow | Passing | Speed + 1 a step, to 10 | What the cell is doing (water flowing, fire, a vat growing) runs 1 + steps times as fast | Digs and hauls faster | Fire and flood faster too |
| Slow | Body | Haste | Passing | Speed − 1 a step; at 0 it can't move | What the cell is doing runs 1 + steps times slower | Holds a flood or an intruder | A subject stuck in the doorway |
| Mend | Body | Wither | Lasting | Harm − 15 a step | One cell a step along the line returns to what the island made it: a dug cell refills, a breach closes, a door is whole and shut | Heals the wounded | The tunnel closes behind you |
| Wither | Body | Mend | Lasting | Harm + 15 a step | One cell a step along the line crumbles to spoil; a door rots open | A weapon | Spoil seen from the shore (SPEC 5.7) |
| Duplicate | Body | Fuse | Lasting | Becomes 2 bodies (1–2 steps), 3 (3–4), or 4 (5–6), sharing its mass equally; each new one gets a new number and its loyalty and memories | The hit cell's stuff is copied into as many nearest open cells; a door doubles | More workers from one | More of it than the cells hold; water copied is a flood |
| Fuse | Body | Duplicate | Lasting | Joins the nearest other body within a cell a step: mass summed, each stat the higher, the target's body plan with the other's traits (SPEC 8.2), stability halved (SPEC 9.5); the other's number retires | The hit cell and the next on the line become the hit cell's stuff | One great body from two | A subject fused to its guard, or to the scientist |
| Heat | Matter | Freeze | Passing | Body heat + 10 °C a step; 10 harm at once for each 10 °C past its tolerance | + 100 °C a step: water boils, fittings burn at 300 °C (SPEC 6.5), a metal door scalds | Geothermal heat on demand; a weapon | Fire in the base; steam in the chamber |
| Freeze | Matter | Heat | Passing | Body heat − 10 °C a step, speed − 1 a step; harm as for heat | − 100 °C a step: water to ice, fire out, a door frozen shut | An ice plug in a flood | The pumps freeze; so does the subject |
| Phase | Matter | Set | Passing | Passes through rock and doors; if still inside rock when it ends, pushed to the nearest open cell with 20 harm | The cells hit let bodies and water through | Walks out of any cell; a way in | Below the sea line, the sea comes in (SPEC 5.4) |
| Set | Matter | Phase | Passing | Held where it stands, 20 game minutes a step | Water, air, smoke, or lava hit turns solid: water stops, air can be stood on | A bridge of air; a flood stopped | A subject set in mid-air, then not |
| Spark | Matter | Drain | Passing | 5 harm a step; drops what it holds | Adds 10 kW a step to the nearest circuit (SPEC 6.4); in water, 5 harm a step to all in it; wiring burns at 3+ steps | Power without the plant | Everything in the flooded room |
| Drain | Matter | Spark | Passing | Sleeps 20 game minutes a step | Takes 10 kW a step from the nearest circuit: enough is a blackout (SPEC 16.7) | An intruder asleep | The cells open (SPEC 6.4) |
| Hide | Matter | Beacon | Passing | Unseen: others' sight passes over it (smell and hearing still work) | The cell gives no giveaway for a day a step | A raid unseen; spoil hidden | An escaped subject nobody can find |
| Beacon | Matter | Hide | Passing | Every body within 3 cells a step turns to it; hostile ones go for it | The cell gives off light seen from the mainland for a day a step | A lure for heroes | The island lit up at night (SPEC 13.3) |
| Enrage | Mind | Pacify | Passing | Temper + 2 a step, to 10 | Nothing | A guard that holds | It turns on whoever is nearest |
| Pacify | Mind | Enrage | Passing | Temper − 2 a step, to 0 | Nothing | Calms a revolt; a collar fitted safely | A guard that lets the hero by |
| Sharpen | Mind | Dull | Lasting | Wits + 1 a step, to 10 | Nothing | More jobs for a specimen (SPEC 12.2) | It understands the test chamber (SPEC 8.6) |
| Dull | Mind | Sharpen | Lasting | Wits − 1 a step, to 0 | Nothing | A hero who forgets the way in | The scientist, dulled |
| Devotion | Mind | Spite | Passing | Loyalty + 10 a step, to 100 | Nothing | A hero who opens the door for you | It ends, and it remembers (SPEC 8.6) |
| Spite | Mind | Devotion | Passing | Loyalty − 10 a step | Nothing | Turns a hero's dog on the hero | A revolt (SPEC 8.6) |
| Swap | Mind | Itself | Passing | Its mind (wits, temperament, loyalty, memories) and the nearest other body's, within 3 cells, through walls, change places | Nothing | A captive's mind in a rat | The nearest body was the scientist (SPEC 7.7) |

## 10.5 Modifiers
Each modifier changes how its core acts, the same way whatever the core. Two of the same add up (two amplifies are four steps more; two inverts cancel); fix with fade cancels; living only with matter only acts on nothing.

| Modifier | What it does *(tuning)* | Useful | A disaster |
|---|---|---|---|
| Amplify | Two steps more | Reaches a big body | Reaches the ceiling |
| Damp | Two steps less | A gentle first trial | Does nothing to the hero |
| Invert | The core's opposite principle (10.4) | A second principle from one core | The wrong one, unlabelled |
| Delay | Lands one game hour after use | Set off on an outing, lands at the target | Lands after the scientist forgot it |
| Widen | Reaches beside the target too: a ray's hit and the 4 cells touching it; an emitter's field a cell wider; a trap's cell and those touching it; for a collar or injector, bodies touching the wearer, a step less | Several intruders at once | The console's operator |
| Kin | Also lands on every body of the target's species within 10 cells, a step less | Every rat in the rack at once | Every rat in the rack at once |
| Living only | Acts on bodies only; a ray passes through cells and doors to the first body in range | A ray that ignores the walls | Nothing stops it |
| Matter only | Acts on cells and doors only; a ray passes through bodies | Digging with a subject in the way | |
| Fix | A passing effect becomes lasting | A hero phased for good | A subject phased for good |
| Fade | A lasting effect becomes passing (2 game hours a step) | Growth to try out, safely | A guard who shrinks back mid-fight |

## 10.6 Forms
The forms are fixed rules, known from the start (SPEC 11.4, Method). A use spends charges equal to the dose; the workbench recharges (SPEC 7.3).

| Form | Acts on | Steps | Charges | Parts *(tuning)* | Rules |
|---|---|---|---|---|---|
| **Ray** (hand-held) | The first body or cell on its line, up to 8 cells | dose | 6 | 4 | Used from the hand (SPEC 7.4); a specimen with hands and wits 4+ may carry one on an outing or at a post (SPEC 14.3, 16.2) |
| **Emitter** (a field) | Everything within 2 cells of it, counted along rows and columns: bodies, cells, doors | dose − 1 | 6 | 6 | Pulses when switched on, then every game hour while on |
| **Collar** (worn) | The wearer | dose | none | 3 | Lands when fitted; a passing effect holds while it is worn; a lasting one lands again each dawn while worn |
| **Injector** (worn, one dose) | The body it goes into; never cells | dose + 1 | 1 | 2 | Injected by hand (SPEC 7.4), or fitted to a specimen to fire by itself the first time it is hurt or at an hour set when fitted; refilled at the workbench |
| **Trap** (set in place) | The first body to enter its cell, and the cell | dose | 3 | 4 | Re-arms an hour after it fires; a defence, known or not (SPEC 16.5) |
| **Machine** (room-sized) | Everything in its room and the room's walls; or, built against an opening, along a line out of it (SPEC 17.3) | dose + 2 | none: 50 kW a step for the hour a run takes (SPEC 6.4) | 40 | Up to 3 modifiers; built in its room (SPEC 7.3); run at its panel. The Demonstration is a machine |

## 10.7 How a device works
Worked out the same way for every device, use, and target, in this order:
1. **The principle:** the core's (10.3), or its opposite if the device holds an odd number of inverts.
2. **Steps:** the dose (1, 2, or 3) plus the form's (10.6), plus two for each amplify, less two for each damp.
3. **The target reads it:** a body principle loses one step on a body over 100 kg and two over 1,000 kg; a mind principle loses one on a body of wits 2 or under. Matter principles, and every effect on cells, read nothing.
4. **Spread** (10.9) may move it a step either way.
5. **0 to 6:** fewer than 0 is 0, and at 0 nothing happens; more than 6 is 6.
6. **What it reaches:** the form's targets (10.6), changed by widen, kin, living only, and matter only.
7. **When, and for how long:** at once, or an hour later for each delay; passing or lasting as the principle is (10.4), turned by fix or fade.
8. **Flaws** may show (10.8).
9. **The effect:** each body and cell reached takes the principle's per-step effect (10.4) at that many steps. Lasting effects stack: grown twice is grown twice. Integer maths, rounded down (SPEC 18.3). A fixture other than a door takes only heat, freeze, spark, and wither, as its cell does (it burns, freezes, shorts, or breaks: SPEC 6.3).

**Worked example.** The notebook has inked the violet crystal as growth, the copper coil as invert, and the grey sponge as amplify.
- **Device 12**, a ray of violet and copper, is shrink. At dose 2 on a lab rat of 300 g: 2 steps; the rat is under 100 kg and loses none: 300 × 2 ÷ 4 = 150 g (spread: 200 g at 1 step, 120 g at 3). On Specimen 9, 310 kg: 1 step, 206 kg.
- **Device 13**, an injector of violet, copper, and grey sponge, is shrink, lasting. At dose 1: 1 + 1 + 2 = 4 steps: a 300 g rat becomes 100 g. On Specimen 9: 3 steps, 124 kg.
- **Device 14**, a collar of violet and grey sponge at dose 1: growth at 3 steps, landing each dawn. A 300 g rat is 750 g, then 1,875 g, then 4,687 g, and so on until it passes 100 kg and loses a step.

## 10.8 Flaws
- **How many:** every device has one. One more if the fever was broken off (SPEC 7.3), one more if the scientist was hurt or unrested at the bench (SPEC 7.6, 7.7), one more for a machine: at most four *(provisional)*. A device built rested, whole, and in one sitting has one.
- **Which, and how often:** dealt in the fever from the `fever` stream, among the kinds that fit the form, each with how often it shows: on 1 use in 4, 1 in 6, or 1 in 10 *(tuning)*. These odds are the sim's and are never shown; the notebook tallies only what showed (SPEC 11.4).
- **Found by seeing it:** each use rolls each flaw on the `trials` stream. A flaw that shows is written on the device's page as what happened, if the scientist saw it (SPEC 11.3, 11.6). **A flaw only adds or stops:** it adds the user, the device's own cell, a second landing, a noise, fire, or smoke, or it stops the use. It never changes which principle lands, how many steps, or what the effect reaches, so the notebook's signs never lie (SPEC 11.5).

| Flaw | When it shows | Fits |
|---|---|---|
| Kickback | Whoever used it takes the effect too, at one step (in a trial, the console's operator) | Ray, emitter, trap, machine |
| Spill | The cell the device is in takes it too | All but the injector |
| Misfire | Nothing happens; the charge is spent | All |
| Echo | Lands again, the same, an hour later | All but the machine |
| Bang | A report heard through the base and at every opening (SPEC 19.6): it wakes and frightens | All |
| Flash | The cell in front of it catches fire (SPEC 6.5) | Ray, emitter, machine |
| Hungry | Draws 50 kW from the nearest circuit as it fires: a brownout, or a blackout (SPEC 6.4) | Emitter, trap, machine |
| Burnout | The device breaks after this use; its first modifier (else its core) is ruined, the rest come back | All |
| Clings | A collar won't come off, a trap won't take up, until the device is broken | Collar, trap |
| Smoke | Fills its room with smoke (SPEC 6.5): a giveaway if it reaches a vent | Emitter, machine, trap |
| Stink | A smell through the base: every specimen with smell 5 or more comes to look, and watches (SPEC 8.6) | All |
| Scald | Grows hot as it fires: 10 harm to whoever holds or wears it | Ray, collar, injector |

## 10.9 Spread
- **Between uses:** each use rolls on the `trials` stream: on 1 use in 6 a step weaker, on 1 in 6 a step stronger, otherwise as worked out *(tuning)*. Hidden odds, never shown.
- **Between bodies:** a body's size and wits (10.7, step 3), the same every time, and so learnable. On a spliced body under stability 50 (SPEC 9.5) the spread shows twice as often, 1 use in 3 each way.
- **Never more than a step:** spread changes how strong, by one step, never which principle or what it reaches; a step of spread can't pass for an amplify or a damp (SPEC 11.3). So one trial on a rat can show what a core does; how it lands on 300 kg of crab and boar, and how often Device 12 misbehaves, takes more. How many trials are enough is the player's judgement (SPEC 2.2).
