# 4. Structure

## 4.1 The loop
- **A day:** read the paper; set the plan; watch the specimens carry it out while the scientist splices, builds, and tests; meddle when something goes wrong; send tonight's outing; sleep; read what came back.
- **A run:** learn the seed's laws (SPEC 10.3) and gene deal (SPEC 9.3) by testing; dig and fit the base (SPEC 6); work through the plot's stages (SPEC 17.2) while the world's answer climbs (SPEC 13.4); send the invitation (SPEC 17.4); hold the base until the day; throw the switch (SPEC 17.3).
- **Between runs:** the abstract and the record of programmes (SPEC 17.6, 17.7); a new application, with a new reference number or a shared one.

## 4.2 A day
The phases and times are the shared ones *(tuning)*:

| Phase | When | What happens | The clock |
|---|---|---|---|
| **Dawn** | 06:00 | Last night's outings return (SPEC 14.4). The morning paper arrives (SPEC 13.7), and the supply boat on its days (SPEC 13.5). The run is saved (4.7) | — |
| **Morning** | 06:00, time stopped | The player reads the paper; sets the roster, the dig and build orders, and the drills (SPEC 12.1, 12.4, 12.5); fills in the order form | Stopped |
| **Day** | 06:00 to 18:00 | Specimens carry out the roster (SPEC 12.3). The player drives the scientist | 1×, 2×, or 4×; drops to 1× on any alarm (4.3) |
| **Evening** | 18:00 | Tonight's outings leave from the dock (SPEC 14.1) | — |
| **Night** | 18:00 to 06:00 | The scientist sleeps unless something wakes them. Raids can come by day or night (SPEC 15.4) | Fast while the scientist sleeps; as by day once woken |

- **The morning** stands for the scientist's rounds before work. Everything that sets the plan opens from anywhere without walking: the chalkboard, the dig and build orders, the IN CASE OF cards, the fuse board, the order form, the alarm clock, the typewriter (SPEC 19.5). This is the one time the plan changes without the scientist standing there (SPEC 2.3) *(provisional, Q8)*. Nothing else is done: no station is worked, nothing moves.
- **The shift bell** ends the morning: the player rings it (on the chalkboard's frame, or Enter) and the day starts at 06:00 with every specimen walking to its job.
- **By day** the plan changes only by being there (SPEC 7.5, 12.6). The order form can still be filled in standing at the desk *(provisional)*.
- **At 18:00** the outing gathers at the dock and leaves; specimens on day jobs stop and go to their cells, pens, or quarters, except those the roster keeps on a night post (SPEC 12.2). The scientist does not stop: they work on until the player sends them to bed.
- **Working late** runs the clock as by day, and the scientist is unrested the next day (SPEC 7.6). The lamps in lit rooms show at the openings at night: light is a giveaway (SPEC 6.9) *(provisional)*.
- **To bed:** the scientist walks to the bed in the quarters and lies down (use the bed, SPEC 7.6). The night pace runs from then until something wakes them.
- **The morning waits for trouble:** at 06:00, if an incident is still running, the day's rules go on until it ends, and the morning starts then *(provisional)*.

## 4.3 Time
**The clock** *(tuning, Q5)*: at 1×, one real second is 4 game minutes, so the day's twelve hours take 3 real minutes. The sim moves in fixed ticks of 12 game seconds, 20 a real second at 1×; faster speeds run more ticks, never longer ones (SPEC 18.4).

**Two kinds of time** *(provisional)*, the rule every section's times follow: what a body does in sight (a step, a blow, a lever, a test's flash) is timed in real seconds at 1×; work, needs, growth, and travel are timed in game hours on the day's clock. So a walk is a few real seconds and costs game minutes: 100 cells is 50 s at 1×, over 3 game hours (SPEC 7.2).

| Speed | Game time a real second | Ticks a real second | When |
|---|---|---|---|
| Paused | none | none | Space, at any time but the morning |
| 1× | 4 min | 20 | The default, and on any alarm |
| 2× | 8 min | 40 | Key 2 |
| 4× | 16 min | 80 | Key 3 |
| Night | 64 min (16×) | 320 | Only while the scientist sleeps: a whole night in about 11 s *(tuning, Q6)* |

- If a machine cannot run the night's ticks in real time, the night runs as fast as it can (SPEC 18.11). Ticks never grow.
- **An alarm** drops the clock to 1×: any incident starting (a containment breach, a fire, a flood, intruders inside, whether or not a lever is pulled); any alarm lever pulled; a hero or a boat seen by anyone in the base (SPEC 15.4); the scientist harmed; a test gone wrong (SPEC 11.8). The clock does not pause itself *(provisional)*: failure is the show (SPEC 2.6), and the player may pause.
- **At night, asleep:** the same alarms drop the clock from the night pace to 1× so the player sees what happens, but the scientist sleeps on unless woken. The night is the plan's honest test: the drills run when someone pulls the lever (SPEC 12.5), and the guards hold their posts (SPEC 16.2). When no incident has run for 30 game minutes *(tuning)*, the night pace comes back.
- **What wakes the scientist** *(provisional, Q7)*, each a cause in the sim (SPEC 7.6): an alarm lever pulled anywhere (its bell rings through the base); a sound reaching the bed loud enough for the scientist's hearing, worked out as SPEC 19.6 works out what is heard (a fight, a cave-in, a blast, a hero in the next room); anything touching or harming them, or smoke or water in the quarters; the alarm clock's hour (06:00 as printed). Where the bed is placed is a choice: near the lab it hears trouble sooner, far from it sleeps longer.
- **The player cannot wake the scientist by choice** *(provisional)*: they set the alarm clock before bed. Woken, the scientist takes 1 game minute to get up *(tuning)* and is driven as by day; they may go back to bed.
- **The pause** lets the player look but not act *(provisional, Q9)*. **Allowed:** scroll, zoom, follow, and inspect anything (saying no more than the scientist knows, SPEC 2.1); read every paper (the paper, the notebook, cage tags, vat labels, the IN CASE OF cards, the catalogue, the corkboard, the programme of work: SPEC 19.5); pencil a guess in the notebook (a guess is the player's, not the scientist's, and changes nothing known, SPEC 11.4); settings; quitting (the run is saved, 4.7).
- **Not allowed while paused:** any move of the scientist; a station, the chalkboard, a lever, the intercom, the carried device; the order form, the typewriter, the alarm clock. Nothing is queued for later: no command reaches the sim while paused.

## 4.4 The grant application (run setup)
Before a run the player fills in the scientist's **Application for Research Funding**, the academy's form, typed on and signed. **Submit as printed** at its head starts with every field as printed, and is there only while nothing has been changed; otherwise the form is signed at its foot (**Submit**). It comes straight back **stamped REJECTED** in red, at an angle, dated the day before day 1, with the **reviewers' comments** on its last page. Then **Proceed regardless** starts the run, or **Revise and resubmit** returns the form as it was, the reference number kept unless changed. The form's corner carries its edition in small print, the game's version (*Form RF-12. This printing: v0.1.0 abc1234*).

| Field | Options (as printed first) | What it sets |
|---|---|---|
| **1. Applicant** | A name, typed. Left blank, one is generated (SPEC 3.4) and the signature is a scrawl | The name on the paper, the abstract, and Reviewer 2's grudge. The game's text calls the scientist by it or "the applicant"; no pronoun is asked *(provisional)* |
| **2. Discipline** | Those unlocked (SPEC 17.5): Zoology as printed, Physics, Biochemistry from the first run | The starting stock (4.5) and one strength; Reviewer 2's field |
| **3. Proposed research** | The plots unlocked, by their academic titles (SPEC 17.1): the first as printed | The plot: its stages and its Demonstration (SPEC 17.2, 17.3) |
| **4. Budget requested** | Modest, **Standard** (printed), Ambitious; Unconscionable once unlocked (SPEC 17.7) | The difficulty (below) |
| **5. Reference number** | The seed: a new one printed on every form, typeable, shareable | The island, the region, the laws, the gene deal, the reviewers, everything the seed makes (SPEC 18.3) |

**The budget** is the sum the application asks for. It is refused whatever it is; what it changes is how seriously the academy's warning is taken (the rejected application goes round the reviewers' colleagues, and the world starts more alert) and how big a programme was proposed *(tuning, provisional, Q10)*:

| Budget | Sum asked (crowns) | Starting money | Plot quantities (SPEC 17.2) | Evidence the world takes (SPEC 13.3) | Reviewer 2's day (SPEC 15.3) | Target length |
|---|---|---|---|---|---|---|
| Modest | 20,000 | ×1.25 | ×0.75 | ×0.75 | ×1.25 | ~30 days |
| **Standard** | 60,000 | ×1 | ×1 | ×1 | ×1 | ~40 days |
| Ambitious | 150,000 | ×0.85 | ×1.25 | ×1.25 | ×0.8 | ~50 days |
| Unconscionable | 2,500,000 | ×0.7 | ×1.5 | ×1.5 | ×0.6 | ~60 days |

**The reviewers' comments**, three, each a short typed paragraph signed with a generated name and field:
- **Reviewer 1** reads the methods and is where the player first learns that the lab is ahead of its world. Its comment is made from the discipline and the plot: *"The applicant proposes to read the hereditary material of an animal directly, as one reads a ledger, and to correct it by what the applicant calls directed transposition. No instrument capable of the first exists. The applicant states that they have built one. I do not doubt it. That is my concern."*
- **Reviewer 2** is made here from the seed (SPEC 15.3 does the rest): a name, a field (the applicant's own discipline: a rival), a method from the seven, and a comment in that method's voice, which hints at the method without naming it. For example *(provisional)*: the infiltrator, *"I should like to examine the applicant's premises. I expect I shall."*; the brawler, *"I would welcome five minutes alone with the applicant to discuss the methods section."*; the rival inventor, *"My own work in this area is further along. I will be happy to show the applicant."*; the squad, *"I have referred this application to the appropriate authorities."*; the hunter, *"The specimens described should be destroyed. I have the equipment."*; the reporter, *"The public has a right to see what is described on page four. I intend that they shall."*; the activist, *"No animal should be kept as the applicant keeps them. Someone should let them out."*
- **Reviewer 3** writes one line, from a short table: *"No."*; *"I have nothing to add to my colleagues' remarks, except no."*

**The proposal** *(the user's call, 2026-12-11; what is on it provisional, Q69)*: the application has the scientist's own proposal stapled to it: a messy sheaf, typed and handwritten, with charts and diagrams, at odds with the academy's tidy form. It is drawn from the seed and says nothing the run hasn't dealt in the open. **The sheaf is where the run's options go** *(the user's, 2026-12-11)*: as the form grows, the choices that set up a run (field 3, *Proposed research*, first, then whatever options later milestones add) are made on the proposal's pages, in the scientist's own hand, and the academy's form stays the short typed sheet on top.

**The signature** *(first playtest)*: written a stroke at a time, in order, as a pen would, for a typed name as for a generated one; once written it stays written, on the stamped copy too.

**Rules of the form:**
- Every field may be left as printed: a blank name is generated, and the reference number is always filled. Each option is a multiplier or a switch on numbers the spec marks *(tuning)*, or a bias in generation; no option adds a rule that exists nowhere else.
- The same reference number and the same form give the same run. The form's choices show as a short code beside the reference, so a whole setup can be shared. The last form used is remembered (the settings key, SPEC 18.7); each new form has a new reference.
- The form grows with the game: a milestone adds the fields for the systems it builds (SPEC 20.1).

## 4.5 The start
The run starts at 06:00 on day 1, the morning, in the starting base: its rooms and fittings are SPEC 6.8's. The notebook is empty: every entry unknown (SPEC 11.4). The first paper carries, among its small items, the academy's notice of the scientist's dismissal (SPEC 13.7) *(provisional)*.

**Starting stock by discipline** *(tuning)*; money is then multiplied by the budget (4.4):

| Discipline | Money (crowns) | Lab rats | Specimens | Components | Samples |
|---|---|---|---|---|---|
| Zoology | 1,500 | 6 | 3 | 2 | 8 |
| Physics | 1,500 | 6 | 1 | 6 | 2 |
| Biochemistry | 1,500 | 12 | 1 | 3 | 4 |
| Psychology | 1,200 | 6 | 2 | 2 | 3 |
| Medicine | 1,200 | 6 | 2 | 3 | 4 |
| Economics | 4,000 | 4 | 1 | 2 | 2 |

- Every discipline also starts with 40 parts and 200 kg of biomass *(tuning)*.
- **Specimens** are plain animals of the island's own stock, unspliced, caught in the habitats nearest the hatch (SPEC 5.6, 9.1): the seed's island decides which. **Samples** are from the island's animals too. **Components** are crated from the old laboratory, of kinds the seed deals (SPEC 10.2), every one unknown.
- Each discipline's strength beyond its stock is in SPEC 17.5.

## 4.6 Endings
| Ending | Cause | What the player sees | The abstract's stamp (SPEC 17.6) |
|---|---|---|---|
| **The world gives in** | The Demonstration succeeds (SPEC 17.3) | The machine at work in the cutaway, then the front page: the capital concedes | ACCEPTED |
| **Fled** (a lesser ending) | The scientist boards the escape craft and launches it (SPEC 6.3, 16.6) | The craft leaving the island, then the front page: the laboratory found abandoned | WITHDRAWN |
| **Taken** | The scientist is captured (SPEC 7.7) | The scientist carried out through an opening, then the front page: the arrest | SUSPENDED |
| **Killed** | The scientist's harm reaches 100 (SPEC 7.7) | The scientist still on the floor, then the front page: the death | TERMINATED |
| **The base lost** | The lab held or ruined (SPEC 16.8), the scientist neither fled nor taken first: in the bolt-hole (SPEC 6.3) or wherever they were found | The base in the world's hands, then the front page: the laboratory seized | RETRACTED |

- Where two happen on the same tick, killed beats taken, and taken beats the base lost *(provisional)*.
- **No other way out:** a run cannot be abandoned from a menu; it ends only as above *(provisional)*. The escape craft is the way to quit early, and it is an ending.
- **Until the escape craft is built** *(provisional, Q65)*: *Withdraw the application*, on the notebook's inside cover, asks once and ends the run as fled. A run that can't go on (the scientist walled in, or grown past every room) is then never the only save.
- **Fast:** the cutaway holds on the cause for 3 real seconds at 1× *(tuning)*, then the final front page drops onto the screen, then the abstract. No confirmation, no summary screens (SPEC 2.6).
- Every ending writes the record of programmes (SPEC 17.7) and deletes the save. **New application** on the abstract opens a fresh form.
- A failed Demonstration does not end a run (SPEC 17.3).
- **Until the paper and the abstract are built (M4, M5)** *(provisional, Q65)*: after the hold, the grant application's file copy drops onto the screen with the ending's stamp struck over REJECTED, the day and hour, and the notebook's last line. **New application** on it opens a fresh form.

## 4.7 Saving
- One run at a time, one slot, autosaved: each dawn after the outings return and the paper arrives, before the morning's plan; when the page is hidden or closed; and on quitting from the pause. A loaded run opens paused, exactly where it was saved.
- **There is one save and it is always the latest.** No older morning can be loaded, and a result cannot be taken back (SPEC 2.6).
- What the save holds, its keys, and its version are SPEC 18.7's; the inputs since the morning and replays are SPEC 18.5's.
- At an ending the record is written, then the save is deleted.

## 4.8 How long a run is
- **Target:** about 40 days and three hours of play at Standard *(tuning)*. At 1× a day is 3 real minutes, a morning about 1 minute of reading and planning, and a night asleep about 11 seconds: some 4.5 minutes a day, 40 days in three hours. Speeding through quiet hours and stopping for crises move it both ways.
- **What sets it:** the plot's stage quantities and how fast the world answers, both scaled by the budget (4.4): Modest about 30 days, Standard 40, Ambitious 50, Unconscionable 60 *(tuning)*.
- **No calendar deadline** *(provisional, Q11)*: the world's answer climbs until something gives (SPEC 13.4).
- **Most runs end early, and that is fine:** a first run should end in a few days, fast and funny (SPEC 2.6). The bot's reports (SPEC 18.9) say how long runs last on each budget.
