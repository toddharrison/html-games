# 10. Inventions

A device is a **form** around one **core** component, with **modifier** components. What a core and a modifier do is dealt by the seed and found out by trying (SPEC 2.1); how they combine is fixed and the same in every run, so what is learned transfers and the next device can be predicted. That arc, from tinkering blind to engineering on purpose, is the game.

## 10.1 The bench
> **The user's calls, 2026-12-11 (Q66).** Building a device is done with the hands and is meant to be complicated: a key concept of the game, with the feel of mad science, never a checklist of "x does y", and never a real circuit to wire. It is interesting, not hard: the interest is in what can be made, not in a packing puzzle. **The sketch `proto/case.html` is the accepted starting point for building rays and other items;** the rules here are the sketch's.

- **A case.** A device is built in a case at the workbench (SPEC 7.3): cells inside (a ray's case 7 by 3, a long case 9 by 2, a box case 5 by 4 *(tuning)*) and mounts on its outside walls. It is drawn side-on as the device itself, never as a diagram; with the lid on it is the finished thing.
- **Pieces from the bins.** Every component in the stores (SPEC 6.6) is a **piece** with its own size (1 by 1, 1 by 2, 2 by 2, 1 by 3) and its own fittings; pieces of a kind lie in one bin. What a kind does is the kind's (10.3); size and fittings are the piece's. The one way to a different size or different connections is digging through the bin for another piece the scientist has: free, and a piece in use is never changed. Each is drawn as the real component on a plain block (a crystal in its cradle, a coil of wound wire).
- **Fittings are typed,** by how they are made and a stamped letter: galvanic current (a brass lug), pneuma (a glass nipple), caloric (an iron flange), od (a steel pin), and a core's own charge. A point gives; a notch takes. A piece has more fittings than a build needs.
- **Flow goes where fittings meet,** and can be traced by eye through the device. Brass conduit (straight, elbow, tee) is a part placed and turned by hand and carries whatever reaches it. Nothing passes a meeting of the wrong types.
- **Screwed on outside,** on any mount that suits, and any mount may stay bare: sources (the grip's cell and a battery pack give galvanic current; a pneuma bottle; a caloric flask; an odic jar), a trigger, and the **ends** the charge comes out of (one barrel or several, an emitter dish).
- **A core strikes on any one feed it takes;** no inlet must be fed. Its charge leaves by every outlet, through any modifier it meets, to every end it reaches. A device is what its charge comes out of: a ray (a barrel), an emitter (a dish), or both.
- **Tuning changes how much, never what.** The core decides the principle. Each energy a core kind takes raises one of four things, once for each inlet of it fed: the **amount**, how long it **holds**, its **reach**, and whether it **lasts**. Which energy raises which is dealt for each kind. A modifier the charge passes through raises one too. Leaving a line bare is a choice.
- **Cores combine, and each pairing is an effect of its own, dealt.** One core's charge fed into another **drives** it (the second need not be fed); two cores' charges brought to one end are **joined**. A driving B, B driving A, and A joined with B are three discoveries, none the sum of the two.
- **The clock stops at the bench.** The player takes as long as they like; the work's time is summed and put on the clock when the bench is closed (SPEC 7.3 to follow).
- **Closing the case** makes **Device N**, numbered in the order made and never reused *(provisional)*, its pieces used up. Its flaws are made then (10.8), from the `fever` stream, and hidden.
- **The notes can't be read.** The device's blueprint goes into the notebook in the scientist's fever hand: every line illegible. A line becomes legible when the part it describes is established (SPEC 11.4, 11.5). The scientist knows which pieces went in, by look, and nothing else. The bench shows what is fed and where the charge comes out, never what the charge does or how much.
- **Taking a device apart** gives back its pieces, never its flaws. Built again from the same pieces it is a new device, with new flaws.
- **Other things made:** this case makes what is held and fired. The collar and the trap get construction cases of their own, and the injector is biological (made on the splicing side); all three, and the machine, are to be designed, and 10.6's rows stand until then.

**For the first build of it** *(all provisional: the director's, 2026-12-11, Q70, Q71; the user said to build with them)*:
- **At most two cores in a case.** The case closes when a charge reaches an end and a trigger is fitted; a device with a barrel needs a grip too. The bench says what is missing: those are the form's rules, known (SPEC 11.4, Method).
- **A meeting of the wrong types passes nothing, and shows at the bench.** Nothing goes up.
- **Each end carries the charge that reaches it,** so two ends may carry two principles. Every barrel fires along the line the device is aimed on, wherever it is mounted, and each is a landing of its own. A use spends the dose in charges once.
- **A device with a dish and no barrel is an emitter** (10.6): set down and switched on. With both, a use from the hand fires the barrels and pulses the dish once, round whoever holds it.
- **The fever is the work after the case is closed:** the scientist stands at the bench for 10 game minutes for each piece, length of conduit, and fitting in the device *(tuning)*, and Device N is done at the end of it. Broken off, it resumes with one more flaw, as before (10.8).
- **A piece's size and fittings** are rolled when the component enters the stores, on the `pieces` stream, and stay with it through devices and taking apart. A core piece has an outlet and an inlet for one of its kind's energies, then, as its sides allow, an inlet for another core's charge, inlets for its other energies, up to two more outlets, and second inlets; a modifier piece an inlet and an outlet, perhaps a second of each. The case, conduit, and everything screwed on are the bench's own stock; a device still costs its parts (10.6).
- **Not in it:** tools that read a piece, anything going up, three cores, the collar, trap, injector, and machine.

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
| Which 5 modifiers exist: amplify always, and 4 of the other 8 *(provisional, Q70)* | The deck of 9 in 10.5 |
| Which 2 or 3 of the four energies each core kind takes, and which one of amount, holds, reach, and lasts each of those raises (10.7) *(provisional, Q70)* | The four energies (10.1) |
| The principle of every pairing: each core kind driving each (its own kind too), and each two joined; never the principle of either core alone *(provisional, Q70)* | The deck of 25 in 10.4 |
| Which modifier look carries which modifier | The looks in `content/` |

- **Fixed in every seed:** the forms (10.6); the dose dial; how steps are counted and what each step does (10.4, 10.7); what a body's size and wits do to an effect (10.7); the kinds of flaw (10.8); spread (10.9); the base's physics.
- **Dealt from a deck, not rolled:** the `laws` stream shuffles each deck and deals it to the drawn looks. The deal is plain data in `GameState.laws`; systems read a component's principle only through it (SPEC 18.6). **A fair deal:** at least one of the principles the run's plot may be built on (SPEC 17.1) is among the 8, in place of a drawn one of its group *(provisional)*; no two core kinds carry the same principle. A principle and its opposite may both be dealt.
- **Spares:** 8 of 25 and 5 of 9, so the last unknown can't be found by elimination. **The same seed twice** has the same laws: replaying a seed means playing with the answers known (accepted, as in Snowline).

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
Each modifier changes how a charge acts, the same way whatever the core: it acts on the charge that passes through it on the way to an end (10.1). Two of the same add up (two amplifies are four steps more); fix with fade cancels; living only with matter only acts on nothing. **Invert is gone** *(provisional, Q70)*: another principle from a core now comes of a pairing (10.1), and nothing but a pairing changes which principle lands.

| Modifier | What it does *(tuning)* | Useful | A disaster |
|---|---|---|---|
| Amplify | Two steps more | Reaches a big body | Reaches the ceiling |
| Damp | Two steps less | A gentle first trial | Does nothing to the hero |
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
| **Ray** (a barrel) | The first body or cell on its line, up to 8 cells | dose | 6 | 4 | Used from the hand (SPEC 7.4); a specimen with hands and wits 4+ may carry one on an outing or at a post (SPEC 14.3, 16.2) |
| **Emitter** (a dish) | Everything within 2 cells of it, counted along rows and columns: bodies, cells, doors | dose − 1 | 6 | 6 | Pulses when switched on, then every game hour while on |
| **Collar** (worn) | The wearer | dose | none | 3 | Lands when fitted; a passing effect holds while it is worn; a lasting one lands again each dawn while worn |
| **Injector** (worn, one dose) | The body it goes into; never cells | dose + 1 | 1 | 2 | Injected by hand (SPEC 7.4), or fitted to a specimen to fire by itself the first time it is hurt or at an hour set when fitted; refilled at the workbench |
| **Trap** (set in place) | The first body to enter its cell, and the cell | dose | 3 | 4 | Re-arms an hour after it fires; a defence, known or not (SPEC 16.5) |
| **Machine** (room-sized) | Everything in its room and the room's walls; or, built against an opening, along a line out of it (SPEC 17.3) | dose + 2 | none: 50 kW a step for the hour a run takes (SPEC 6.4) | 40 | Up to 3 modifiers; built in its room (SPEC 7.3); run at its panel. The Demonstration is a machine |

## 10.7 How a device works
Worked out the same way for every device, use, and target, in this order:
1. **The principle:** the core's (10.3); the pairing's, if the charge is one core driven by another or two joined (10.1).
2. **Steps:** the dose (1, 2, or 3) plus the form's (10.6), plus two for each fed inlet of an energy that raises the **amount** *(tuning; two, so that a step of spread can't pass for it)*, plus two for each amplify, less two for each damp. A feed counts on every core in the charge.
3. **The target reads it:** a body principle loses one step on a body over 100 kg and two over 1,000 kg; a mind principle loses one on a body of wits 2 or under. Matter principles, and every effect on cells, read nothing.
4. **Spread** (10.9) may move it a step either way.
5. **0 to 6:** fewer than 0 is 0, and at 0 nothing happens; more than 6 is 6.
6. **What it reaches:** the form's targets (10.6), changed by widen, kin, living only, and matter only. Each fed inlet that raises the **reach** adds 2 cells to a ray's line and 1 to an emitter's field *(tuning)*.
7. **When, and for how long:** at once, or an hour later for each delay; passing or lasting as the principle is (10.4), turned by fix or fade. Each fed inlet that raises how long it **holds** adds one game hour a step to a passing effect, two inlets at most *(tuning)*. A feed that makes it **last** turns a passing effect lasting, as a fix does.
8. **Flaws** may show (10.8).
9. **The effect:** each body and cell reached takes the principle's per-step effect (10.4) at that many steps. Lasting effects stack: grown twice is grown twice. Integer maths, rounded down (SPEC 18.3). A fixture other than a door takes only heat, freeze, spark, and wither, as its cell does (it burns, freezes, shorts, or breaks: SPEC 6.3).

**Worked example.** The notebook has inked the violet crystal as growth, galvanic current into it as the amount, and the grey sponge as amplify.
- **Device 12**, a ray of a violet crystal fed pneuma alone, is growth. At dose 2 on a lab rat of 300 g: 2 steps; the rat is under 100 kg and loses none: 300 × 4 ÷ 2 = 600 g (spread: 450 g at 1 step, 750 g at 3). On Specimen 9, 310 kg: 1 step, 465 kg.
- **Device 13**, the same with one galvanic inlet fed and its charge run through a grey sponge, at dose 1: 1 + 2 + 2 = 5 steps: a 300 g rat becomes 1,050 g.
- **Device 14**, a violet crystal driving an amber bulb, is neither's principle but the pairing's own, to be found by trying.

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
