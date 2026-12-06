# 11. People

What the captain and crew share. Crew-only matters are in SPEC 12.

## 11.1 Skills
Seven skills, each a level 0–5.

| Skill | Used for |
|---|---|
| Piloting | Helm, manoeuvres, reading the sensors |
| Mechanics | Repair, maintenance, the engine console |
| Medicine | Treating wounds and sickness |
| Fighting | Personal combat (SPEC 15.1, 15.3) |
| Gunnery | Ship's guns (phase 2) |
| Talking | Haggling, bluffing, bribing, calming people down |
| Cooking | Meals; making rations last |

Level 0 is untrained, 2 is a working hand, 4 is the best in most ports, 5 is rare.

## 11.2 The check
One rule for every uncertain action:

**chance = 50% + 20% × (skill − difficulty) + modifiers, kept between 5% and 95%.**

- Difficulty is 0–5. Modifiers are named and shown: gear (SPEC 11.6), fatigue (SPEC 10.6), wounds, help from a second person (+10%), bad conditions.
- Every check is rolled on the stream of the system that asked (SPEC 17.3).
- The player sees the chance before choosing, as a number.
- Events say who rolls: the captain, the best aboard, or someone the player picks (SPEC 14.1).

## 11.3 Improvement
- Each skill has experience, gained by using it: per hour of work at a station or task, and a lump per check, larger for a hard check and for a failure.
- Each level costs more than the last *(tuning: a working hand reaches 3 in a skill they use daily in about six months)*.
- **Training** in the planner (SPEC 10.3) earns experience without the work, faster when taught by someone at least a level better.

## 11.4 The captain
The player's character: a name, a background, skills, a past, and a body. The captain has fatigue and wounds but no mood or loyalty.

Backgrounds available from the first run:

| Background | Starts with | Edge | First contact |
|---|---|---|---|
| Ex-soldier | Fighting 3, Gunnery 2, Piloting 1 | Crew hold their nerve longer in a fight | A quartermaster |
| Ex-smuggler | Piloting 3, Talking 2, Mechanics 1 | Starts with a grade 1 hidden compartment | A fence |
| Mechanic | Mechanics 3, Piloting 1, Cooking 1 | Jury-rigs last longer | A shipwright |
| Purser | Talking 3, Medicine 1, Piloting 1 | Better prices and freight rates | A broker |

- The background also gives the captain a **past**, drawn from the chronicle like a crew member's (SPEC 12.2): which war, which side, who remembers.
- More backgrounds are unlocked through the legacy (SPEC 16) and added in phase 2.

## 11.5 Wounds and death
| State | Effect | Mends |
|---|---|---|
| Grazed | −1 to physical skills | In days, by itself |
| Wounded | Can't work; walks slowly | In the medbay or at a doctor's, over days; a Medicine check sets how long |
| Grave | Down; dies within hours | Only with treatment, soon; a hard Medicine check |
| Dead | Permanent | |

- **Treating** takes a pack of medical stores from the cabinet (SPEC 8.7), taken or not; with none aboard, the chance is lower.
- Sickness uses the same states.
- Crew death is permanent and is felt by those bonded to them (SPEC 12.3).
- **The captain's death ends the run** in every mode.

## 11.6 Gear
> **Built at M4b (2026-11-30):** seven kinds at two qualities, the outfitter's, arms under the carry rule, a find in an event: as built in [15-trouble-built.md](15-trouble-built.md).

Phase 1 gear is a simple bonus, worn or carried by one person.

| Kind | Examples | Bonus |
|---|---|---|
| Sidearm, long gun, blade | | + to Fighting checks; long guns are forbidden where arms must be concealed (SPEC 13.2) |
| Vest | | A wound taken is one step lighter |
| Tool roll | | + to Mechanics checks |
| Medical kit | | + to Medicine checks away from the cot |
| Good clothes, forged credentials | | + to Talking checks in the right company |

Bonuses are +10% or +20% by quality *(tuning)*. Gear is bought at markets and found through events. Richer gear rules wait for phase 2.

**Handed on and sold back** (the user, 2026-12-05: "I should be able to give equipment, like a good tool roll, to someone i hire to work on the engine. I should be able to sell things back to the outfitter, at a discount and if the outfitter wants them"; `sim/gear.ts`):
- **Gear is the ship's.** Anything aboard can be handed from one person to another or put in the **locker** (`GameState.locker`), from the articles or at an outfitter's, when nothing else is going on (`handGear`). One of a kind each: the one they had goes back the way the new one came.
- Something better bought no longer throws the old one away: it goes in the locker.
- **A hand who leaves** on fair terms (paid off, or content) leaves the ship's gear in the locker; one who walks out or is put off owed takes it with them (a line in the log). The dead leave theirs.
- **An outfitter buys back** only what it would sell here (the kind and the quality, so no arms where the law keeps them off the pegs), at **half** its price *(tuning: `OUTFITTER.buyBack`)*; a receipt in the shoebox (`sellGear`).

## 11.7 As built at M2 (provisional, SPEC 20 2026-11-30)
- **Repairs** roll Mechanics when the work is done, on the `faults` stream: difficulty 1 for the coolant line, 2 for an event's fault; fatigue counts; +10% with a second pair of hands. The chance is in the menu. A failure doesn't take: half the work is to do again (no spare lost).
- **Experience** is ds of work: each ds at a station in its skill (helm and console Piloting, engine board Mechanics, stove Cooking, cot Medicine), at a repair (Mechanics), or training at the bench (double beside someone at least a level better, at the bench too); `learn` (curious 150%, lazy 70%, slovenly 90%). A level n → n + 1 costs (n + 1) × 480 h, so 2 → 3 is 1,440 h, six months of 8 h days. A check is (10 + 10 × difficulty) h, double for a failure.
- **Backgrounds:** the past is the first of two templates the sector can fill (mechanic: a wreck, else ex-captain; ex-soldier: veteran, else deserter; ex-smuggler: wanted, else owes; purser: owes, else ex-law), told in the second person on the articles. The first contact (shipwright, quartermaster, fence, broker) is a new person of note at a port in her system, with an entry. The purser's edge is built: a spread 2 points better each way, and 10% on every job's pay. The mechanic's is built at M3: jury-rigs the captain makes hold 50% longer *(tuning)*. The others wait for their systems (fights M4, compartments M4).

## 11.8 As built at M4a (provisional, SPEC 20 2026-11-30 "made while building M4a")
- **Wounds from harm** (0-100, SPEC 8.8): grazed from 1 (a level off Fighting, Gunnery, Piloting, Mechanics), wounded from 30 (a tile takes 160% of the time; work at its harm-slowed rate), grave at 100: down, and **dying** in 6 h unless treated (an alert: action pace, paused). Thin air, fire, hunger, and a slip all harm; nothing else does yet (fights are M4b).
- **Treating**: someone stands beside the patient for 10 minutes and rolls Medicine (difficulty 1 wounded, 3 grave; their own wound at the cot, 2); a failure starts the ten minutes again. Treated: a grave wound is stabilised at 95 (down, not dying, up under 80), and every wound heals at twice the rate (2 an hour, 6 on the cot). **A doctor ashore** (a port of size 2+) treats anyone aboard for 300 marks.
- **Death** (Q29): a hand's is permanent: off the roster, their file kept for the epitaph; everyone aboard loses 10 mood, those bonded 30+ another 25. **The captain's ends the run** (the file stamped DECEASED). The cause is what was round them: thin air, fire, hunger, else wounds.
- The ex-smuggler's edge is built: a grade 1 compartment at the start, +1 concealment for her compartments, +10% on a bluff. The ex-soldier's came with text fights (M4b): her crew's chance to break in a fight is halved (`EDGES.nerve`, SPEC 15a).

