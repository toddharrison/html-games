# 15. Decisions

Newest block first. **The user's** marks only the user's own calls; everything else is **provisional** until the user rules, with the question that holds it.

## 2026-12-18: what the game is (the user, on the bot's numbers at the playtest's opening)

Direction, drafted together in SPEC 4.8; the older sections these change (4.2, 7.5, 7.6, 13.4, 14) wait for the design pass with the user.

| Decision | Whose | SPEC | Q |
|---|---|---|---|
| Flame and light management are the real core game. Moving and taking actions are needed; missions, personalities, and the rest are flavour on top. It has to be a real game, wrapped in "I'm playing the hireling" | **The user's** | 2.2, 9 | |
| The player is the hireling, and by the light manages the party abstractly | **The user's** | 2.3, 7 | |
| The hireling, as the player, knows and understands the mission and accepts it, unless running a different angle of their own | **The user's** | 4.2, 7.5 | |
| There are things in the Deep the hireling can grab for profit | **The user's** | 7.6, 8 | |
| The bot plays as a player would; a temper like the coward (running off at one wound) is an NPC's and tells nothing | **The user's** | 13.4 | |
| The hireling pays for the light | **The user's** | 4.8, 4.2 | |
| The hireling may take what the party thinks worthless (stones, what a creature leaves, things found below), openly; while it doesn't cross the party's aim they don't much care, unless they realise a thing is valuable | **The user's** | 4.8, 7.6 | Q32 |
| The hireling never has to put the light down, deceive, or leave the party to do well; those belong to a larger, riskier aim the player chooses | **The user's** | 4.8 | |
| What there is to spend: carrying capacity, the party's pay (up front and at the end), light, what else the hireling and the party bring down, and what is found in the Deep | **The user's** | 4.8 | |
| What a thing is worth is what the hireling knows (own trips, the Companion, the margins): the guidebook is part of the profit game. The director's idea; the user: good | **The user's** | 4.8, 11 | |
| The draft that puts these together (the chandler, the light turn by turn, the pack, when to turn back, the count; worth as what the hireling knows) | Director (a draft, not built) | 4.8 | Q32, Q33 |

## 2026-12-18: the face-maker (after M0's item 13)

| Decision | Whose | SPEC | Q |
|---|---|---|---|
| Faces are put together from reusable parts, since many people are coming | **The user's** | 12.8 | |
| Some parts (hair, a nose, and the like) may fit only some face shapes; how is to be worked out with the user | **The user's** | 12.8 | Q31 |
| The first stage is built before the playtest's findings, on the director's provisional design, and draws nothing new: only the parts cut from the three (the user's pick of what to build, 2026-12-18) | **The user's** (the scope); the design provisional | 12.8 | |
| A recipe names a build, nose, brows, eyes, mouth, ears, hair or headgear, dress, and any marks, with skin, hair, and eye colours as ramps the parts are painted in | Provisional | 12.8 | |
| For now a build says where its features sit, a part says which builds it fits, and a part is never stretched or scaled to fit | Provisional | 12.8 | Q31 |
| The outline is worked out from the whole head after its parts are on | Provisional (from the user's ask) | 12.8 | |
| The three of M0 become the first three recipes with no pixel changed, held by a test | Provisional (from the user's ask) | 12.8 | |
| The putting together, the pick, and the sheets are a package, `@html-games/faces`; parts, ramps, recipes, and numbers are the game's | Provisional | 12.8, 13.8 | |
| The seeded pick is safe in the sim, and a recipe is plain data fit for a save | Provisional | 12.8, 13.3 | |
| The face-maker is a library (a package), confirmed | **The user's** | 12.8, 13.8 | |
| After its first iteration the face-maker is worked on round by round with the user: its result is discussed together before feedback goes back | **The user's** | 12.8 | |
| It gets a web interface where the user plays with the options directly (the face desk; in the package, general, a game filling it with its parts) | **The user's** (a page; its place in the package: provisional) | 12.8 | |
| The face desk is built first in the next round, before new parts are drawn | **The user's** | 12.8 | |
| Bare heads, and fit by seam (on seeing the first stage's sheets): a build is a whole head of skin that nose, ears, marks, brows, eyes, and mouth are laid over; hair and headgear fit a crown, dress a jaw | **The user's** | 12.8 | ~~Q31~~ |
| The round after the first stage builds the face desk, with the three's heads made bare, the fit by seam, and the first measures beside it; a first few skin, hair, and eye colours come with it for the user to tune on the desk | **The user's** (the desk, bare heads, seams); the colours and measures now: provisional | 12.8 | |
| Parts may overlap or go behind: they lie in layers; hair has an in-front layer and a behind layer (on using the desk) | **The user's** | 12.8 | |
| Hats are independent of hair: headgear is its own kind, worn over any hair or none | **The user's** (how often the pick gives a hat: provisional) | 12.8 | |
| The head band is gear, not part of the hair | **The user's** | 12.8 | |
| The thick brow is two pixels thick, plainly unlike the others (it looked the same as `level` at rest) | **The user's** | 12.8 | |
| A fourth head, square (wide and angular), built in the round after facial hair | **The user's** (on the director's proposal; its drawing: provisional) | 12.8 | |
| Age lines and sunken cheeks are marks too (age by marks on any head, not by a head) | **The user's** (on the director's proposal) | 12.8 | |
| More hairstyles, and a small button nose; a knot tied back and a single long braid among them | **The user's** (the other four: provisional: cropped, receding, bowl, curly) | 12.8 | |
| A head between the narrow and the normal one: oval (medium and soft), drawn in the same round as the square head, first | **The user's** (its shape and the round: provisional) | 12.8 | |
| A face's picture is 36 by 36, square: four rows of room over the head for a knot, taller hair, or a hat's crown, two columns each side; grown, not moved down (2026-12-19) | **The user's** | 12.8 | |
| Next for the faces: what makes more appealing female faces (2026-12-19) | **The user's** (which parts: the director's, provisional) | 12.8 | |
| Probabilities and gender guidelines for the pick come later, after the base processes work: no weights, no ties (age marks to grey hair, facial hair to a head, a commonest head) until then | **The user's** | 12.8 | |
| Facial hair in degrees: clean, stubble, a beard, a moustache | **The user's** (a kind of its own in the hair's colour, on any head; how often the pick gives each: provisional) | 12.8 | |
| The head is whole with no hair: the skull drawn to its top, not flat; ears on a bare head | **The user's** | 12.8 | |
| The three need not stay exact with how they were: experiment to find what works well; freer than "the same three people": they may be redrawn where the face-maker works better for it. The record is taken again when a round changes them (overturns "no pixel changed") | **The user's** (re-recording: provisional) | 12.8 | |
| The face-maker is to work for other games too, like Deadhead, in the future | **The user's** | 12.8, 13.8 | |
| Marks like the scar and the burn must not assume a skin colour | **The user's** (lips, lids, swelling, and pallor following the skin too: provisional) | 12.8 | |
| On the desk, a person chosen from the seed's row gets a selection box and the row stays as it is | **The user's** | 12.8 | |
| To vary: skin colours, ears, hair, mouths, noses, eyes, how far apart the eyes sit, and so on; so a recipe holds measures as well as parts | **The user's** (the list); measures by whole pixels: provisional | 12.8 | Q31 |
| `sim/` and `content/` may import the root entry of `@html-games/faces`, as they may core's and light's | Provisional | 13.2 | |
| A person from a seed rolls a stream of their own, aside from the game's named streams, so the state and hash are as they were; which stream names people in M1 is M1's | Provisional | 12.8, 13.3 | |

## 2026-12-18: the bot and the tour (M0 item 13)

| Decision | Whose | SPEC | Q |
|---|---|---|---|
| M0's bot is six scripted hirelings: the four measures of obedience it had (the obliging one is 13.4's *loyal*), and two tempers, careful and cowardly; greedy waits for loot (M1) | Provisional | 13.4 | |
| The cowardly one backs off from what is seen and comes back at the all-clear, and runs for good when hurt, when one of the three goes down, or when its last flame is out | Provisional | 13.4 | |
| The bot's minutes are running's, at 1× and 2×, given as the least a player could take, beside the Deep's own time | Provisional | 13.4 | |
| The tour is `npm run tour` (it was `shots`), and it fails on a page error, a scene that never came about, or light that disagrees | Provisional | 13.6 | |

## 2026-12-17: the screen (M0 item 12)

| Decision | Whose | SPEC | Q |
|---|---|---|---|
| The foot's lines of words become pictures with a few of the same words under them; no panels or frames, the Deep keeps the window | Provisional | 12.7 | |
| The hands strip is one picture of the bearer seen from behind (their left is the screen's left), a hand's things drawn large either side, hook, belt, and the pack's spare light beside | Provisional | 12.7 | |
| The faces are pixel art like the game's figures, placed a pixel at a time, not shapes | **The user's** | 12.7 | |
| Each face is an artistic portrait of someone who has lived: scars, moles, brow ridges, medieval in dress and cut | **The user's** (who has which: provisional) | 12.7 | |
| The faces are caricatures, their features exaggerated (2026-12-17; withdrawn the next day, the row below) | **The user's** | 12.7 | |
| The faces are drawn near to life, in a real person's proportions, not caricatures (2026-12-18, on seeing them: "too much a caricature") | **The user's** | 12.7 | |
| The faces drawn near to life are good; a little more exaggeration is welcome, never as far as the caricatures, and near to life wins a doubt (2026-12-18) | **The user's** | 12.7 | |
| Steel on a face takes a light's brightness but little of its tint; each open eye has one catchlight pixel on the strongest light's side, in its colour. The simple way, chosen over mirroring the lights in the metal (2026-12-18) | **The user's** | 12.7 | |
| The faces are in the manner of the original Doom's status-bar face: painted, filling the frame, glancing about, flinching, bloodier with hurt (its manner only, no likeness) | **The user's** (32 pixels square, and what each reaction is: provisional) | 12.7, 3 | |
| The faces are lit by the light library, by the light falling on each person in the Deep | **The user's** | 12.7 | |
| That light is a general function in `@html-games/light/webgl` that lights a small picture with relief by the same lights and the field's own rule, on the CPU; the WebGL layer is untouched | Provisional | 12.7, 13.8 | |
| The bearer is not lit by the Deep (a face keeping the light it had when last seen: overturned 2026-12-18, the row below) | Provisional | 12.7 | |
| The party is a face each: mood on the face (hurt only as the hireling has seen it: overturned 2026-12-18, the row below) | Provisional | 12.7 | |
| A face shows its person as they are now, seen or not: the light on them, their wounds and bindings, every state (2026-12-18) | **The user's** | 12.7 | |
| The screen tells nothing the view, the log, and the old foot didn't | Provisional | 12.7 | |
| Every key's button sits with the thing it acts on and shows only while it would be taken | Provisional (from 12.6) | 12.7 | |
| 1 and 2 set running's pace; settings has a button and no key | Provisional | 12.6, 12.7 | |
| Settings in M0: running's three drops to turns, how solid the overhead is over a figure, less motion | Provisional (the drops: from Q7) | 12.7, 5.2 | |

## 2026-12-17: from the user's play of items 10 and 11

| Decision | Whose | SPEC | Q |
|---|---|---|---|
| A flame points the way the air moves, never toward the top of the screen | **The user's** | 12.1 | |
| In still air a flame held still is round, seen from above; carried, it trails behind the step | Provisional | 12.1 | |
| A key to stay and do nothing for a turn, shown at the foot: Space in turns (it pauses when running), `.` either way | **The user's** (the key: provisional, from 12.6) | 12.6 | |
| No key to do an order and none to refuse it (Enter and N are gone): the player acts it out, and an order is done promptly, done slowly, or let pass | **The user's** | 7.4, 7.9, 12.6 | |
| With no spoken no, refusing is not doing it, and costs what letting an order pass costs | Provisional | 7.9 | |
| An order done promptly gets no word from the party: no "Good." | **The user's** | 7.9 | |
| The air in a straight gallery runs straight along it: a flame never leans on a diagonal there | **The user's** | 12.1 | |
| The fallen are drawn under whoever stands; what hangs from a roof (timber caps, soda straws) is drawn over the figures beneath it | **The user's** | 12.1 | |
| An overhead thing is a little see-through where a figure is beneath it | Provisional | 12.1 | |
| Figures have idle movement (breathing, shifting, looking about), so they stand out from the background | **The user's** (what each does: provisional) | 12.1 | |
| Going up is walking out through the mouth; there is no key for it (U is gone). The first push outward only says so; a second, fresh press leaves | **The user's** | 10.5 | |
| Both tiles of the mouth are the way out | **The user's** | 10.5 | |
| A *Wait* is kept by keeping the light with those who wait, not by standing on one spot; kept, it gets no word (from the user's report that Ivaine was upset after every *Wait*) | Provisional | 7.9 | |
| A held wait key keeps waiting, so standing for a *Wait* in turns isn't twenty presses | Provisional | 12.6 | |

## 2026-12-17: the draw, creatures, and fights (M0 items 10 and 11)

| Decision | Whose | SPEC | Q |
|---|---|---|---|
| Items 10 and 11 are built together: the draw has nothing to strike without the creatures | Provisional | 9.7, 10.5 | |
| One rule for anything that takes light from a flame (a wick's draw, a creature that eats flame): it shrinks at once, comes back over a few turns, loses life, and a hard take puts it out | Provisional (from 9.3) | 9.7 | |
| Only flame can be drawn: not glow-worms, daylight, or the light the crystal holds | Provisional | 9.7 | |
| Ivaine's two spells: the bolt, a *spill*, which is light and strikes by the one rule with the light drawn for strength; the ward, a *pale*, a ring that lightens blows | Provisional, until minds (M1) | 9.7 | |
| Ivaine calls the flame over with *Closer with that light!* in her own words, judged like any order | Provisional (from 9.3, 7.4) | 9.7, 7.9 | |
| M0's shy creature is the tapper (a cave whip spider grown large, in the dry tubes); its drawn one the snuff-moth (roosting by the glow-worms, eating flame) | Provisional, until the Deep's ecology (M2) | 10.5 | |
| A snuff-moth that has fed glows faintly | Provisional | 10.5 | |
| A body fights as well as it sees: poorly about half as often, blind about a quarter; the tapper the other way about | Provisional (from 10.2) | 10.5 | |
| How the three fight: Aldith closes and doesn't chase, Bram covers Ivaine, Ivaine casts; they bind their own, leave the dead, and turn for home with two of three down | Provisional, until minds (M1) | 10.5 | |
| Binding needs no bandage in M0; a body bound and down comes round in about twenty turns and walks, but doesn't fight again | Provisional | 10.5 | |
| Whether one of the party comes back to bind a downed hireling is their opinion | Provisional (from 10.4) | 10.5 | |
| Four endings in M0: up with the party, up alone, ran, dead; leaving is a key taken only at the mouth; the party, home first, waits a while | Provisional (from 4.3) | 10.5 | |
| Carrying or dragging a body waits for M1 | Provisional | 10.5 | |

## 2026-12-17: the party of three (M0 item 9)

| Decision | Whose | SPEC | Q |
|---|---|---|---|
| M0's three: Aldith Corrow (blade, leads), Bram Tolley (shield), Ivaine Sedge (wick); to the crystal and back, with two halts | Provisional, until the board (M3) | 7.9 | |
| None of the party carries a light | Provisional (from 7.1) | 7.9 | |
| One measure of how well a body sees (well, poorly, not at all) sets the party's pace, their orders, and later how they fight | Provisional (from 9.1) | 7.9, 10.2 | |
| The party stops at the light's edge, and left in the dark too long gives up the goal and feels its way out | Provisional (from 7.3) | 7.9 | |
| An order is judged by what is done, not by the key pressed: promptly, slowly, refused, or let pass | Provisional (from 7.4) | 7.9 | |
| Enter does an order, N refuses it | Provisional | 12.6 | |
| Opinion is never a number on the page: heard in the voice, read in a few words | Provisional (from 12.2) | 7.9 | |
| Companions squeeze past each other; bodies don't share a tile | Provisional | 7.9 | |

## 2026-12-17: flames (M0 item 8)

| Decision | Whose | SPEC | Q |
|---|---|---|---|
| Ripples show round a body standing in shallow water, so the player knows | The user's ask | 12.1 | |
| Shallow water (rimstone's pools) puts out a torch or candle set down in it | Provisional | 9.2 | |
| Three heights: carried, held high, held low; changing one takes a turn | Provisional | 9.1 | |
| Lighting one flame from another takes 2 turns (9.2 had said one, 5.1 two) | Provisional | 5.1, 9.2 | |
| Striking needs what is being lit in one hand and the other empty, and works blind | Provisional | 9.2 | |
| A flame can be put out and kept; a lantern is filled only when out; a dark lantern still burns | Provisional | 9.2 | |
| A flame shrinks over its last stretch and stops a standing order when it starts to | Provisional (from 5.3) | 9.2 | |
| The dark frightens, and alone takes fear no further than shaking | Provisional (from 6.5) | 9.2 | |
| The hireling's placeholder kit has a lantern and a flask of oil, so all three flames can be played | Provisional, until the chandler (M3) | 9.2 | |

## 2026-12-17: the look

| Decision | Whose | SPEC | Q |
|---|---|---|---|
| Dust, smoke, fog, mist, and poison clouds in the light, and light bent through water and crystals | The user's ask | 12.1 | |
| What is drawn is lit and in the hireling's sight; nothing shows through rock | Provisional (follows from 2.2) | 12.1, 13.7 | |
| Daylight a short way in at the adit's mouth, in the sim's light too | The user's call | 9.1 | |
| Gases needn't all be real ones: some can't be seen, some can | The user's call | 8.4 | |
| Pixel art at 16 pixels a tile, as Snowline's, with the light drawn fine over it | Provisional | 12.1 | |
| Mist, smoke, and dust are drawing only until the sim has air (M2's damps) | Provisional | 8.4, 13.7 | |

## 2026-12-17: the questions, one at a time

| Decision | Whose | SPEC | Q |
|---|---|---|---|
| The title is *Half a Share*; slug `half-a-share` (the folder renamed) | The user's | 1.1 | Q1 |
| Magic drawn from living flame: settled by the user's ruling on the draw | The user's | 9.3 | Q14 |
| Two more pillars: the magic is fire (2.8), the Deep is worth seeing (2.9) | The user's | 2 | Q2 |
| The book is *The Hireling's Companion*, with its long full title; the homage is its voice only | The user's | 3, 11.1 | Q3 |
| A world lasts across runs until the player starts a new one; its upper levels are the same place each expedition | The user's | 4.1, 8.3 | Q4 |
| Taking up arms is earned below and counts only if the hireling reaches the Deep's mouth alive; then they leave the player's hands and live on as an adventurer | The user's | 4.3, 4.5 | Q5 |
| The bottom is reached only by one great expedition the world builds up to (rumour, the house copy's notes past the shift, a famous party's slip); coming back from it ends the world | The user's | 4.6, 11.6 | Q6 |
| Turns by default; running at 3 turns a second and 2×; Tab; running drops to turns on something new seen, an order, or harm, each a setting | The user's | 5 | Q7 |
| A new hireling is picked from two or three waiting at the hirelings' table, each with a background (a knack and a burden), kin, and a want | The user's | 6.1 | Q8 |
| No hunger or thirst inside an expedition; bread and water help bleeding and mending | The user's | 6.2 | Q9 |
| Five callings, with the hirelings' names blade, shield, wick, mender, hand | The user's | 7.1 | Q10 |
| The hireling sways the party only by short spoken choices, weighed by standing and temper; a guide is asked the way | The user's | 7.3 | Q11 |
| The upper levels last across expeditions; below a depth the Deep shifts between expeditions | The user's | 8.3 | Q12 |
| What was dug in from above varies by world: a mine (built first), a quarry turned catacomb, or a swallowed town, each with its real terms | The user's | 8.1, 8.4 | Q13 |
| Wounds (graze, wound, grave) each in a place (head, an arm, the body, a leg) that decides what it costs; no hit points | The user's | 6.2, 10.2 | Q15 |
| The player can write a short line of their own on any page, in the hireling's hand, and it travels like any note | The user's | 11.2 | Q16 |
| Marks are a fixed code of about 12 chalk signs from the Companion's back page | The user's | 11.4 | Q17 |
| Reading the Companion in the Deep costs a turn a page and needs light to read by; free in town | The user's | 11.1 | Q18 |
| Top-down tiles with figures drawn in code; true black outside every light | The user's | 12.1 | Q19 |
| The technical arrangement is Results May Vary's, on the shared packages, with WebGL for the light | The user's | 13 | Q20 |
| M0, hold the light, first, as written | The user's | 14 | Q21 |
| Stats as written, plus six trade skills (flame, rope, packing, stealth, binding, mapping) a hireling can take to expert, and nerve as a fifth attribute: fear in the moment, shown on the body, never taking control | The user's | 6.5, 3.1 | Q22 |
| How many adventurers come, and what kind, follows the Deep's name abroad | The user's | 7.8 | Q24 |
| The fence buys with no questions and sells second-hand gear dear; pays by trust, and may sell your name to kin or the law | The user's | 7.6 | Q25 |
| The cant: a few dozen words of the game's own, learned at the table, shown with the hireling's understanding under it; soot names as a second mark | The user's | 11.4, 11.7 | Q26 |
| A guide is earned by depth (deep and back, more than once) and by word (the town's say); paid a full share; asked the way; still carries the light, since a party only ever hires one hireling | The user's | 6.7, 7.1 | Q27 |
| The Deep's details from its history with real names, plus living things and magical beauty that answers the light; the bullseye lantern | The user's | 8.7, 9.1 | Q29 |
| @html-games/light and the turn clock in core at M0; paths, minds, rumour, and paper as later candidates, each after a look at the other games | The user's | 13.8 | Q30 |

## 2026-12-17: go ahead

| Decision | Whose | SPEC | Q |
|---|---|---|---|
| Go ahead with the provisional calls; write M0's checklist | The user's | all, 14 | every open Q stays open |

## 2026-12-17: the draw, WebGL, shared libraries

| Decision | Whose | SPEC | Q |
|---|---|---|---|
| The draw's rule as written: the light of the flame that falls on the caster, by distance and strength; drawing shrinks it; a hooded flame can't be drawn | The user's | 9.3 | Q23 |
| WebGL for the light from the start | The user's | 13.1, 13.7 | Q28 |
| Make common libraries where needed, for future games | The user's | 13.8 | — |
| The scene in Canvas 2D lit by a WebGL layer; no 2D fallback; agreement with the sim's light tested | Director (provisional) | 13.7 | — |
| `@html-games/light` (the light field and sight, pure; the WebGL layer) and the turn clock in `core/platform` at M0; paths, minds, rumour, and paper as candidates, each after a look at the other games' own | Director (provisional) | 13.8 | Q30 |

## 2026-12-17: the user's notes on draft 1

| Decision | Whose | SPEC | Q |
|---|---|---|---|
| Adventurers come from outside the town too, drawn by the Deep | The user's | 7.1, 7.8 | — |
| A black market for adventurers' gear | The user's | 7.6 | — |
| Hirelings use marks like the travellers' signs, and a secret language | The user's | 7.7, 11.4, 11.7 | — |
| Experienced hirelings have value as guides to the Deep | The user's | 6.7 | — |
| Light is a huge part of the game for the hireling; flame is a resource for the player to manage | The user's | 2.2, 9.1, 9.2 | — |
| Casters don't take the torch; they take the flame to cast, and distance and the light's strength matter | The user's | 9.3 | — |
| How light behaves on screen is a key idea: cast shadows, glow round corners | The user's | 12.1 | — |
| The Deep looks interesting and sometimes beautiful, with details | The user's | 8.7, 12.1 | — |
| The draw is the light of the flame that falls on the caster; drawing shrinks it and burns its life; a hooded flame can't be drawn | Director (provisional) | 9.3 | Q23 |
| How many come and what kind follows the Deep's name abroad; locals have a name at the table, strangers don't | Director (provisional) | 7.8 | Q24 |
| The fence: a back room that buys with no questions, sells dear, and is where hirelings buy gear second-hand | Director (provisional) | 7.6 | Q25 |
| The cant: a few dozen of the game's own words, learned at the table; ex-hirelings among adventurers understand it; soot names on ceilings as a second kind of mark | Director (provisional) | 11.4, 11.7 | Q26 |
| A guide: asked by name on slips, paid a full share, asked the way and followed, blamed for a bad one; a stage of a career | Director (provisional) | 6.7, 7.3 | Q27 |
| Light worked out in the sim per tile with one bounce; drawn finer and in agreement; Canvas 2D first, WebGL for the light as the fallback | Director (provisional) | 12.1, 13.7 | Q28 |
| The Deep's details from its history, with their real names (speleothems, mine works); scale and found moments of beauty; a bullseye lantern | Director (provisional) | 8.7, 9.1 | Q29 |

## 2026-12-17: stats

| Decision | Whose | SPEC | Q |
|---|---|---|---|
| Hirelings have stats that get better, the same set as adventurers' | The user's (asked; the director agreed) | 6.5 | — |
| Four attributes (strength, endurance, agility, wits), 1–10, for every body; training (weapons, the draw) in four steps is what sets adventurers apart; both grow by use, between expeditions, slowly near the body's limit; a hireling never reaches expert; shown on the Companion's flyleaf | Director (provisional) | 6.5, 7.1, 10.2, 12.3 | Q22 |

## 2026-12-17: draft 1

| Decision | Whose | SPEC | Q |
|---|---|---|---|
| The game: *The Hireling*, from the five ideas in the repo's [IDEAS.md](../../../../IDEAS.md) | The user's | 1 | — |
| A roguelike RPG focused on one character the player controls | The user's | 1 | — |
| Combat is dangerous for the hireling, who is not a hero, but may be needed when the heroes aren't defending, or die | The user's | 2.1, 10 | — |
| Fantasy and magic: "welcome, needed even" | The user's | 9 | — |
| Turn-based, with the option to switch | The user's | 5 | — |
| A shorter game: about 30 minutes a run | The user's | 4.7 | — |
| New game plus by rumour, or another way for hirelings to communicate with each other; a guidebook like *The Hitchhiker's Guide to the Galaxy* | The user's | 11 | — |
| Working title *The Hireling*, slug `hireling` | Provisional | 1.1 | Q1 |
| Seven pillars, their order and what each rules out | Provisional | 2 | Q2 |
| The book is *the Companion*; the homage is its voice only | Provisional | 3.2, 11.1 | Q3 |
| World, hireling, and expedition as three lengths of lasting | Provisional | 4.1 | Q4 |
| A hireling who takes up arms lives on in the world as an adventurer | Provisional | 4.5 | Q5 |
| The Deep has a bottom; reaching it ends a world, and its story goes in the next edition | Provisional | 4.6, 11.6 | Q6 |
| A turn is 2 s; running is 3 turns a second; Tab switches; running drops to turns on something new | Provisional | 5 | Q7 |
| Backgrounds with a knack and a burden; two hands; no hunger in an expedition | Provisional | 6 | Q8, Q9 |
| Five callings with hirelings' names for them; minds from Deadhead's crew | Provisional | 7 | Q10, Q11 |
| The Deep laid down as rock, the ones before, the mine, what moved in, people since; upper levels last, lower levels shift | Provisional | 8 | Q12, Q13 |
| Magic drawn from living flame | Provisional | 9.3 | Q14 |
| Wounds, not hit points; two wounds down a hireling | Provisional | 10.2 | Q15 |
| Margins, the house copy, the table, marks, and the dead as the four ways word passes | Provisional | 11 | Q16–Q18 |
